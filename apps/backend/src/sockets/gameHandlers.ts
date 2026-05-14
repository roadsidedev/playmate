import { Server } from "socket.io";
import { AuthenticatedSocket } from "../middleware/socketAuth";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { logger } from "../utils/logger";
import { getErrorMessage } from "../utils/errors";
import { userSocketMap } from "./socketMaps";
import { verifyPrivyToken } from "../services/PrivyVerificationService";
import {
  CreateGameRequest,
  JoinGameRequest,
  Move,
  RuleType,
  MatchmakingType,
  Game,
  GameType,
  GameState as OnChainGameState,
  getGameTypeFromRule,
} from "@playmate/shared-types";
import { pokerAutoSettlementService } from "../services/PokerAutoSettlementService";
import { checkMoveRateLimit } from "../middleware/socketRateLimiter";
import { db, users, game_players } from "../db";
import { eq, and } from "drizzle-orm";
import { serializeBigInts } from "../utils/serialization";

// Minimum game duration (ms) before a competitive forfeit can be auto-settled.
// Games that end faster than this are flagged as suspected collusion / match-fixing.
const MIN_COMPETITIVE_GAME_DURATION_MS = 30_000; // 30 seconds

// Maximum age difference (ms) between two user accounts before flagging as
// potential Sybil pair (same operator created both accounts in the same script run).
const MAX_ACCOUNT_CREATION_DELTA_MS = 60_000; // 60 seconds

/**
 * Verify on-chain game state for competitive games.
 * Returns PLAYING status only when both players have deposited.
 */
async function verifyOnChainGameState(contractGameId: string): Promise<{
  isPlaying: boolean;
  state?: number;
  host?: string;
  error?: string;
}> {
  try {
    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    if (!contractAddress || !rpcUrl) {
      return { isPlaying: false, error: "Contract or RPC not configured" };
    }

    const { createPublicClient, http } = await import("viem");
    const { baseSepolia } = await import("viem/chains");
    const { CHECKERS_ESCROW_V4_ABI } = await import("@playmate/shared-types");

    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(rpcUrl),
    });

    const onChainGame = (await client.readContract({
      address: contractAddress as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "getGame",
      args: [BigInt(contractGameId)],
    })) as any;

    const state = Number(onChainGame.state);
    return {
      isPlaying: state === OnChainGameState.PLAYING,
      state,
      host: onChainGame.host,
    };
  } catch (error) {
    return {
      isPlaying: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Verify on-chain poker table state (PokerEscrowV1).
 * Returns ACTIVE status and seated player addresses when the table is live.
 */
async function verifyOnChainPokerTable(contractGameId: string): Promise<{
  isActive: boolean;
  state?: number;
  host?: string;
  players?: string[];
  error?: string;
}> {
  try {
    const contractAddress = process.env.POKER_ESCROW_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    if (!contractAddress || !rpcUrl) {
      return { isActive: false, error: "Poker escrow contract or RPC not configured" };
    }

    const { createPublicClient, http } = await import("viem");
    const { baseSepolia } = await import("viem/chains");
    const { POKER_ESCROW_V1_ABI } = await import("@playmate/shared-types");

    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(rpcUrl),
    });

    const onChainGame = (await client.readContract({
      address: contractAddress as `0x${string}`,
      abi: POKER_ESCROW_V1_ABI,
      functionName: "getGame",
      args: [BigInt(contractGameId)],
    })) as any;

    const state = Number(onChainGame.state);
    const PokerGameState = { NON_EXISTENT: 0, WAITING: 1, ACTIVE: 2, COMPLETED: 3, CANCELLED: 4 };

    if (state !== PokerGameState.ACTIVE && state !== PokerGameState.WAITING) {
      return { isActive: state === PokerGameState.ACTIVE, state };
    }

    const players = (await client.readContract({
      address: contractAddress as `0x${string}`,
      abi: POKER_ESCROW_V1_ABI,
      functionName: "getPlayers",
      args: [BigInt(contractGameId)],
    })) as string[];

    return {
      isActive: state === PokerGameState.ACTIVE,
      state,
      host: onChainGame.host?.toLowerCase(),
      players: players.map((p: string) => p.toLowerCase()),
    };
  } catch (error) {
    return {
      isActive: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Register handlers for game lifecycle management
 */
export function registerGameManagementHandlers(
  io: Server,
  socket: AuthenticatedSocket,
  gameService: GameService,
  matchmakingService: MatchmakingService,
  scheduleActiveGamesBroadcast: () => void,
  emitActiveGamesSnapshot: (target?: AuthenticatedSocket) => Promise<void>,
  makeAIMove: (io: Server, gameId: string) => Promise<void>
) {
  // Post-connection wallet verification via Privy JWT.
  // Called by the frontend after the socket is already connected and the Privy
  // access token becomes available.  Avoids a full socket reconnect.
  socket.on("verify_wallet", async (
    data: { privy_access_token?: string },
    callback?: (res: { verified: boolean }) => void
  ) => {
    try {
      const addr = socket.walletAddress?.toLowerCase();
      const isRealWallet = addr && /^0x[a-fA-F0-9]{40}$/.test(addr);
      let verified = false;

      if (isRealWallet && data.privy_access_token) {
        verified = await verifyPrivyToken(data.privy_access_token, addr!);
        if (verified) socket.walletVerified = true;
      }

      if (callback) callback({ verified });
    } catch (err) {
      logger.warn("verify_wallet handler threw", { userId: socket.userId, error: err });
      if (callback) callback({ verified: false });
    }
  });

  socket.on("create_game", async (data: CreateGameRequest, callback?: (response: any) => void) => {
    try {
      const userId = socket.userId;
      if (!userId) {
        socket.emit("error", { code: "UNAUTHORIZED", message: "User not authenticated" });
        return;
      }

      // Competitive games with a stake require a verified wallet.
      // Anonymous sessions and unproven wallets cannot put real money at risk.
      const isStakedCompetitive = data.game_mode === "competitive" && data.stake && data.stake !== "0";
      if (isStakedCompetitive && !socket.walletVerified) {
        socket.emit("error", {
          code: "WALLET_VERIFICATION_REQUIRED",
          message: "Please sign the wallet verification message before starting a staked game.",
        });
        if (callback) callback({ success: false, error: "WALLET_VERIFICATION_REQUIRED" });
        return;
      }

      logger.info(`Creating game for user ${userId}:`, data);
      const game = await gameService.createGame(userId, data);

      await socket.join(`game:${game.id}`);
      socket.leave("lobby");
      socket.emit("game_created", game);

      if (callback) callback({ success: true, data: game });

      if (game.game_mode !== "free_play") {
        scheduleActiveGamesBroadcast();
      } else {
        socket.emit("game_started", game);
      }
    } catch (error: unknown) {
      logger.error("Error creating game:", error);
      socket.emit("error", { code: "CREATE_GAME_ERROR", message: getErrorMessage(error) || "Failed to create game" });
      if (callback) callback({ success: false, error: getErrorMessage(error) });
    }
  });

  socket.on("game_created_on_chain", async (data) => {
    try {
      const userId = socket.userId;
      if (!userId) return;

      const game = await gameService.getGame(data.game_id);
      if (!game || game.player1_id !== userId) {
        socket.emit("error", { code: "UNAUTHORIZED", message: "Not authorized" });
        return;
      }

      const updatedGame = await gameService.updateContractGameId(data.game_id, data.contract_game_id);
      socket.emit("game_updated", updatedGame);

      if (game.matchmaking_type === MatchmakingType.AUTO) {
        await matchmakingService.addToQueue(game.id, game.rule_type as RuleType, game.stake, socket.id, userId);
      }
      scheduleActiveGamesBroadcast();
    } catch (error: unknown) {
      logger.error("Error handling game_created_on_chain:", error);
    }
  });

  socket.on("join_game", async (data: JoinGameRequest) => {
    try {
      const userId = socket.userId;
      if (!userId) return;

      if (data.invite_code) {
        // Collusion check before joining: compare account creation times.
        const pendingGame = await gameService.getGameByInviteCode(data.invite_code.trim().toUpperCase());
        if (pendingGame && pendingGame.game_mode === "competitive" && pendingGame.player1_id) {
          const [host] = await db.select({ created_at: users.created_at })
            .from(users).where(eq(users.id, pendingGame.player1_id));
          const [joiner] = await db.select({ created_at: users.created_at })
            .from(users).where(eq(users.id, userId));
          if (host && joiner) {
            const delta = Math.abs(host.created_at.getTime() - joiner.created_at.getTime());
            if (delta < MAX_ACCOUNT_CREATION_DELTA_MS) {
              logger.warn(`SUSPECTED_COLLUSION: accounts created within ${delta}ms of each other joining same competitive game`, {
                gameId: pendingGame.id, hostId: pendingGame.player1_id, joinerId: userId, deltaMs: delta,
              });
            }
          }
        }

        const game = await gameService.joinGame(userId, { invite_code: data.invite_code.trim().toUpperCase() });
        matchmakingService.removeFromQueue(game.id);
        await socket.join(`game:${game.id}`);
        socket.leave("lobby");

        // For competitive games, do NOT start yet — wait for on-chain joinGame tx confirmation.
        // The frontend will emit game_joined_on_chain once the tx is confirmed.
        // For free_play games, start immediately since there's no on-chain component.
        if (game.game_mode === "free_play" || !game.contract_game_id) {
          const [, startedGame, wallets] = await Promise.all([
            Promise.resolve(),
            gameService.startGame(game.id),
            gameService.getPlayerWalletAddresses(game.player1_id, game.player2_id),
          ]);

          io.to(`game:${game.id}`).emit("game_matched", { ...game, ...wallets });
          io.to(`game:${game.id}`).emit("game_started", { ...startedGame, ...wallets });
          emitActiveGamesSnapshot().catch(() => {});

          if (startedGame.game_mode === "free_play" && startedGame.current_turn === "black") {
            makeAIMove(io, startedGame.id);
          }
        } else {
          // Competitive game — emit matched but NOT started.
          // game_started will be emitted by game_joined_on_chain handler
          // after on-chain confirmation that both players deposited.
          const wallets = await gameService.getPlayerWalletAddresses(game.player1_id, game.player2_id);
          io.to(`game:${game.id}`).emit("game_matched", { ...game, ...wallets });
          logger.info("Competitive game joined — waiting for on-chain joinGame confirmation", {
            gameId: game.id,
            contractGameId: game.contract_game_id,
          });
        }
        return;
      }

      if (!data.game_id) return;
      // Always use getGame() here — it returns a properly serialized Game object
      // (BigInt → string via toGame()).  getGameFast() returns raw DB rows with
      // native BigInt fields that crash Socket.IO's internal JSON.stringify().
      const existingGame = await gameService.getGame(data.game_id);
      if (!existingGame) return;

      const isPlayer = existingGame.player1_id === userId || existingGame.player2_id === userId;
      if (!isPlayer && existingGame.status !== "waiting") return;

      if (!isPlayer) {
        const game = await gameService.joinGame(userId, { game_id: data.game_id });
        matchmakingService.removeFromQueue(game.id);
        await socket.join(`game:${game.id}`);
        socket.leave("lobby");

        // Same fork as invite path above: competitive games wait for on-chain confirmation.
        if (game.game_mode === "free_play" || !game.contract_game_id) {
          const [, startedGame, wallets] = await Promise.all([
            Promise.resolve(),
            gameService.startGame(game.id),
            gameService.getPlayerWalletAddresses(game.player1_id, game.player2_id),
          ]);

          io.to(`game:${game.id}`).emit("game_matched", { ...game, ...wallets });
          io.to(`game:${game.id}`).emit("game_started", { ...startedGame, ...wallets });
          emitActiveGamesSnapshot().catch(() => {});
        } else {
          const wallets = await gameService.getPlayerWalletAddresses(game.player1_id, game.player2_id);
          io.to(`game:${game.id}`).emit("game_matched", { ...game, ...wallets });
          logger.info("Competitive game joined — waiting for on-chain joinGame confirmation", {
            gameId: game.id,
            contractGameId: game.contract_game_id,
          });
        }
      } else {
        await socket.join(`game:${existingGame.id}`);
        socket.leave("lobby");
        socket.emit("game_joined", existingGame);
        if (existingGame.status === "playing" || existingGame.status === "paused") {
          socket.to(`game:${existingGame.id}`).emit("player_reconnected", userId);
        }
        if (existingGame.status === "playing") {
          socket.emit("game_started", existingGame as Game);
          if (existingGame.game_mode === "free_play" && existingGame.current_turn === "black") {
            makeAIMove(io, existingGame.id);
          }
        }
      }
    } catch (error: unknown) {
      logger.error("Error joining game:", error);
      socket.emit("error", { code: "JOIN_GAME_ERROR", message: getErrorMessage(error) });
    }
  });

  // Emitted by frontend after the joinGame on-chain tx is confirmed.
  // For competitive games we defer startGame until this point so the DB
  // never gets ahead of the contract — this prevents settlement failures.
  socket.on("game_joined_on_chain", async (data: { game_id: string; tx_hash: string; contract_game_id: string }) => {
    try {
      const userId = socket.userId;
      if (!userId) return;

      const game = await gameService.getGame(data.game_id);
      if (!game) {
        socket.emit("error", { code: "NOT_FOUND", message: "Game not found" });
        return;
      }

      // For auto-matched games the game may already be in "playing" state because
      // the matchmaker started it immediately. In that case we just confirm on-chain
      // state — no DB update needed.
      if (game.game_mode !== "competitive") {
        logger.info("game_joined_on_chain ignored — not a competitive game", {
          gameId: game.id,
          gameMode: game.game_mode,
        });
        return;
      }

      if (game.status === "completed") {
        logger.info("game_joined_on_chain ignored — game already completed", {
          gameId: game.id,
          status: game.status,
        });
        return;
      }

      // If the game is still "waiting" (no player2 yet), the join_game event
      // hasn't been processed. This can happen in invite flow where both
      // events fire at similar times. Join the game first.
      if (game.status === "waiting") {
        logger.info("game_joined_on_chain arrived before join_game — joining game now", {
          gameId: game.id,
          userId,
        });
        await gameService.joinGame(userId, { game_id: game.id });
      }

      // Verify on-chain state is PLAYING before transitioning DB status
      const contractId = game.contract_game_id || data.contract_game_id;
      if (contractId) {
        const onChainCheck = await verifyOnChainGameState(contractId);

        if (onChainCheck.error) {
          logger.error("Failed to verify on-chain game state for game_joined_on_chain", {
            gameId: game.id,
            contractGameId: contractId,
            error: onChainCheck.error,
          });
          // Continue optimistically for on-chain check failures (RPC issues, etc.)
        } else if (!onChainCheck.isPlaying) {
          logger.error("On-chain game not PLAYING when game_joined_on_chain fired", {
            gameId: game.id,
            contractGameId: contractId,
            onChainState: onChainCheck.state,
          });
          socket.emit("error", {
            code: "ON_CHAIN_STATE_ERROR",
            message: `Game is not in PLAYING state on-chain (state: ${onChainCheck.state}). Please try again or contact support.`,
          });
          return;
        }

        logger.info("On-chain game state verified PLAYING", {
          gameId: game.id,
          contractGameId: contractId,
        });
      }

      // If game is already "matched", start it in DB and emit game_started.
      // If already "playing" (auto-match already started it), just log confirmation.
      if (game.status === "matched" || game.status === "waiting") {
        const startedGame = await gameService.startGame(data.game_id);
        const wallets = await gameService.getPlayerWalletAddresses(startedGame.player1_id, startedGame.player2_id);
        io.to(`game:${data.game_id}`).emit("game_started", { ...startedGame, ...wallets });
        emitActiveGamesSnapshot().catch(() => {});

        // Clear the 60s join timeout that MatchmakingService started
        // This prevents the match cancellation after player 2 successfully joins on-chain
        const gameRoom = io.sockets.adapter.rooms.get(`game:${data.game_id}`);
        if (gameRoom) {
          for (const socketId of gameRoom) {
            const socket = io.sockets.sockets.get(socketId);
            if (socket && (socket as any).__joinTimeout) {
              clearTimeout((socket as any).__joinTimeout);
              delete (socket as any).__joinTimeout;
              logger.info("Cleared join_on_chain timeout after successful on-chain join", {
                gameId: data.game_id,
                socketId: socket.id,
              });
            }
          }
        }

        if (startedGame.game_mode === "free_play" && startedGame.current_turn === "black") {
          makeAIMove(io, startedGame.id);
        }

        logger.info("Game started after on-chain joinGame confirmation", { gameId: data.game_id });
      } else if (game.status === "playing") {
        logger.info("On-chain joinGame confirmed for already-playing game", { gameId: data.game_id });
      }
} catch (error: unknown) {
      logger.error("Error handling game_joined_on_chain:", error);
      socket.emit("error", { code: "JOIN_ON_CHAIN_ERROR", message: getErrorMessage(error) });
    }
  });

  // Emitted by the poker table host after calling startGame() on-chain.
  // Verifies PokerEscrowV1 reports the table as ACTIVE before allowing
  // the backend poker engine to begin dealing.
  socket.on("poker_table_started_on_chain", async (data: { game_id: string; tx_hash: string; contract_game_id: string }) => {
    try {
      const userId = socket.userId;
      if (!userId) return;

      const game = await gameService.getGame(data.game_id);
      if (!game) {
        socket.emit("error", { code: "NOT_FOUND", message: "Game not found" });
        return;
      }

      if (getGameTypeFromRule(game.rule_type as RuleType) !== GameType.POKER) {
        logger.info("poker_table_started_on_chain ignored — not a poker game", { gameId: game.id });
        return;
      }

      if (game.status === "completed") {
        logger.info("poker_table_started_on_chain ignored — game already completed", { gameId: game.id });
        return;
      }

      const contractId = game.contract_game_id || data.contract_game_id;
      if (!contractId) {
        logger.error("poker_table_started_on_chain — no contract_game_id", { gameId: game.id });
        socket.emit("error", { code: "NO_CONTRACT_ID", message: "No on-chain table ID associated with this game." });
        return;
      }

      const onChainCheck = await verifyOnChainPokerTable(contractId);

      if (onChainCheck.error) {
        logger.error("Failed to verify on-chain poker table state", {
          gameId: game.id,
          contractGameId: contractId,
          error: onChainCheck.error,
        });
      } else if (!onChainCheck.isActive) {
        logger.error("On-chain poker table not ACTIVE when poker_table_started_on_chain fired", {
          gameId: game.id,
          contractGameId: contractId,
          onChainState: onChainCheck.state,
        });
        socket.emit("error", {
          code: "ON_CHAIN_STATE_ERROR",
          message: `Poker table is not in ACTIVE state on-chain (state: ${onChainCheck.state}). The host must call startGame() first.`,
        });
        return;
      }

      if (onChainCheck.isActive) {
        logger.info("On-chain poker table state verified ACTIVE", {
          gameId: game.id,
          contractGameId: contractId,
          players: onChainCheck.players,
        });

        // Verify on-chain players match DB game_players
        if (onChainCheck.players && onChainCheck.players.length > 0) {
          const dbPlayers = await db
            .select({ wallet_address: game_players.wallet_address })
            .from(game_players)
            .where(eq(game_players.game_id, game.id));

          const dbWallets = new Set(dbPlayers.map(p => p.wallet_address.toLowerCase()));
          for (const onChainPlayer of onChainCheck.players) {
            if (!dbWallets.has(onChainPlayer)) {
              logger.warn("On-chain player not found in DB game_players", {
                gameId: game.id,
                onChainPlayer,
              });
            }
          }
        }

        // Update game with contract_game_id if not already set
        if (!game.contract_game_id) {
          await gameService.updateContractGameId(data.game_id, data.contract_game_id);
        }

        // Mark all game_players as deposited
        await db
          .update(game_players)
          .set({ has_deposited: true })
          .where(eq(game_players.game_id, game.id));
      }

      // Transition game to playing if not already
      if (game.status === "matched" || game.status === "waiting") {
        const startedGame = await gameService.startGame(data.game_id);
        io.to(`game:${data.game_id}`).emit("game_started", startedGame);
        emitActiveGamesSnapshot().catch(() => {});
        logger.info("Poker game started after on-chain startGame confirmation", { gameId: data.game_id });
      } else if (game.status === "playing") {
        logger.info("On-chain startGame confirmed for already-playing poker game", { gameId: data.game_id });
      }
    } catch (error: unknown) {
      logger.error("Error handling poker_table_started_on_chain:", error);
      socket.emit("error", { code: "POKER_START_ON_CHAIN_ERROR", message: getErrorMessage(error) });
    }
});
}

/**
 * Register handlers for gameplay moves
 */
export function registerGameplayHandlers(
  io: Server,
  socket: AuthenticatedSocket,
  gameService: GameService,
  makeAIMove: (io: Server, gameId: string) => Promise<void>,
  attemptAutoSettlement: (game: Game, io: Server) => Promise<void>
) {
  socket.on("make_move", async (data: { game_id: string; move: Move | { action: string; amount?: string } }) => {
    try {
      const userId = socket.userId;
      if (!userId) return;

      // SAFETY: cachedGame is a raw DB row (BigInt stake). Use only for internal
      // lookups (rate-limit, game-type routing) — never pass to socket.emit().
      const cachedGame = gameService.getGameFast(data.game_id);
      const isCompetitive = !cachedGame || cachedGame.game_mode !== "free_play";
      if (!checkMoveRateLimit(socket.id, isCompetitive)) {
        socket.emit("error", { code: "MOVE_RATE_LIMIT", message: "Moves are being submitted too quickly. Slow down." });
        return;
      }

      // Route poker actions separately — they use a different engine path.
      const ruleType = cachedGame?.rule_type as RuleType | undefined;
      if (ruleType && getGameTypeFromRule(ruleType) === GameType.POKER) {
        const pokerMove = data.move as { action: string; amount?: string };
        const result = await gameService.makePokerAction(data.game_id, userId, pokerMove);

        if (!result.isValid) {
          socket.emit("invalid_move", result.reason || "Invalid poker action");
          return;
        }

        const actionData = { game_id: data.game_id, player_id: userId, action: pokerMove.action as any, amount: pokerMove.amount };

        if (result.phaseChanged) {
          io.to(`game:${data.game_id}`).emit("poker_phase_changed", {
            game_id: data.game_id,
            phase: result.newBoardState!.phase,
            community_cards: result.newBoardState!.community_cards,
          });
        }

        if (result.gameEnded && result.gameResult) {
          io.to(`game:${data.game_id}`).emit("poker_showdown", {
            game_id: data.game_id,
            board_state: serializeBigInts(result.newBoardState!),
            winners: result.gameResult.winners,
          });

          // End the game in DB and attempt on-chain settlement
          const primaryWinnerId = result.gameResult.winners[0]?.player_id ?? "";
          const endedGame = await gameService.endGame(data.game_id, primaryWinnerId);
          io.to(`game:${data.game_id}`).emit("game_ended", endedGame);

          if (endedGame.contract_game_id && pokerAutoSettlementService.isEnabled()) {
            const winnerIds = result.gameResult.winners.map(w => w.player_id);
            const winnerRows = await db
              .select({ user_id: game_players.user_id, wallet_address: game_players.wallet_address })
              .from(game_players)
              .where(and(
                eq(game_players.game_id, data.game_id),
              ));

            const winners = result.gameResult.winners.map(w => {
              const row = winnerRows.find(r => r.user_id === w.player_id);
              return {
                walletAddress: row?.wallet_address ?? w.player_id,
                grossAmount: BigInt(w.amount),
              };
            });
            pokerAutoSettlementService
              .settlePokerGameAutomatically(endedGame.contract_game_id, winners)
              .then(settlement => {
                io.to(`game:${data.game_id}`).emit("game_settled_automatically", settlement);
              })
              .catch(() => {});
          }
          return;
        }

        // Broadcast updated board state (deck stripped server-side by PokerEngine)
        const publicBoard = serializeBigInts({ ...result.newBoardState!, deck: undefined });
        io.to(`game:${data.game_id}`).emit("poker_action_applied", {
          game_id: data.game_id,
          board_state: publicBoard as any,
          last_action: actionData,
        });

        // Trigger AI response in free-play mode
        if (cachedGame?.game_mode === "free_play") {
          makeAIMove(io, data.game_id).catch((err: unknown) => {
            logger.error("Poker AI move error:", err);
          });
        }
        return;
      }

      // ── Non-poker (checkers / chess) path ────────────────────────────────────
      // Per-game mutex: serializes validate → emit → persist for each game,
      // preventing the race where concurrent moves read stale optimistic cache.
      const processResult = await gameService.withMoveLock(data.game_id, async () => {
        const result = await gameService.validateAndComputeMove(data.game_id, userId, data.move as Move);
        if (!result.isValid) return { result };

        io.to(`game:${data.game_id}`).emit("move_made", result.moveData!);

        if (result.gameEnded) {
          await gameService.persistMove(data.game_id, data.move as Move, result);
          const endedGame = await gameService.endGame(data.game_id, result.winner!);
          io.to(`game:${data.game_id}`).emit("game_ended", endedGame);
          attemptAutoSettlement(endedGame, io);
          return { result, endedGame };
        }

        await gameService.persistMove(data.game_id, data.move as Move, result).catch((err) => {
          logger.error("Move persist failed after broadcast — rolling back clients:", err);
          io.to(`game:${data.game_id}`).emit("move_failed", {
            game_id: data.game_id,
            reason: "Server error: move could not be saved. Please retry.",
          });
        });

        return { result };
      });

      if (!processResult || !processResult.result?.isValid) {
        const reason = !processResult?.result?.isValid
          ? (processResult?.result as any)?.reason || "Invalid move"
          : "Invalid move";
        socket.emit("invalid_move", reason);
        return;
      }

      if (processResult.result.gameMode === "free_play" && !processResult.endedGame) {
        makeAIMove(io, data.game_id);
      }
    } catch (error: unknown) {
      logger.error("Error making move:", error);
      socket.emit("error", { code: "MOVE_ERROR", message: getErrorMessage(error) });
    }
  });
}

/**
 * Register handlers for game controls (pause, resume, draw)
 */
export function registerControlHandlers(
  io: Server,
  socket: AuthenticatedSocket,
  gameService: GameService,
  scheduleActiveGamesBroadcast: () => void,
  attemptAutoSettlement: (game: Game, io: Server) => Promise<void>
) {
  const userId = socket.userId;

  socket.on("pause_game", async (data: { game_id: string }) => {
    try {
      const pausedGame = await gameService.pauseGame(data.game_id, userId!);
      io.to(`game:${data.game_id}`).emit("game_paused", pausedGame);
      scheduleActiveGamesBroadcast();
    } catch (error: unknown) {
      socket.emit("error", { code: "PAUSE_GAME_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("resume_game", async (data: { game_id: string }) => {
    try {
      const resumedGame = await gameService.resumeGame(data.game_id, userId!);
      io.to(`game:${data.game_id}`).emit("game_resumed", resumedGame);
      scheduleActiveGamesBroadcast();
    } catch (error: unknown) {
      socket.emit("error", { code: "RESUME_GAME_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("offer_draw", async (data: { game_id: string }) => {
    try {
      await gameService.offerDraw(data.game_id, userId!);
      io.to(`game:${data.game_id}`).emit("draw_offered", { game_id: data.game_id, offered_by: userId });
    } catch (error: unknown) {
      socket.emit("error", { code: "OFFER_DRAW_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("accept_draw", async (data: { game_id: string }) => {
    try {
      const game = await gameService.acceptDraw(data.game_id, userId!);
      io.to(`game:${data.game_id}`).emit("draw_accepted", game);
      scheduleActiveGamesBroadcast();
      attemptAutoSettlement(game, io);
    } catch (error: unknown) {
      socket.emit("error", { code: "ACCEPT_DRAW_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("decline_draw", async (data: { game_id: string }) => {
    try {
      await gameService.declineDraw(data.game_id, userId!);
      io.to(`game:${data.game_id}`).emit("draw_declined", { game_id: data.game_id });
    } catch (error: unknown) {
      socket.emit("error", { code: "DECLINE_DRAW_ERROR", message: getErrorMessage(error) });
    }
  });
}

/**
 * Register social and metadata handlers (chat, forfeit, rematch)
 */
export function registerSocialHandlers(
  io: Server,
  socket: AuthenticatedSocket,
  gameService: GameService,
  scheduleActiveGamesBroadcast: () => void,
  attemptAutoSettlement: (game: Game, io: Server) => Promise<void>
) {
  const userId = socket.userId;

  socket.on("request_rematch", async (data: { game_id: string }) => {
    try {
      const game = await gameService.getGame(data.game_id);
      if (!game || game.game_mode !== "competitive" || game.status !== "completed") return;
      if (game.player1_id !== userId && game.player2_id !== userId) return;

      io.to(`game:${data.game_id}`).emit("rematch_requested", {
        game_id: data.game_id,
        requested_by: userId,
        rule_type: game.rule_type,
        stake: game.stake,
      });
    } catch (error: unknown) {
      socket.emit("error", { code: "REMATCH_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("accept_rematch", async (data: { game_id: string }) => {
    try {
      const oldGame = await gameService.getGame(data.game_id);
      if (!oldGame) return;

      const opponentId = oldGame.player1_id === userId ? oldGame.player2_id : oldGame.player1_id;
      if (!opponentId) return;

      const newGame = await gameService.createGame(oldGame.player1_id, {
        rule_type: oldGame.rule_type,
        stake: oldGame.stake,
        matchmaking_type: "invite" as any,
        game_mode: "competitive" as any,
      });

      const matchedGame = await gameService.joinGame(opponentId, { game_id: newGame.id });

      // O(1) lookup via userSocketMap instead of O(N) io.fetchSockets() scan
      const p1SocketId = userSocketMap.get(oldGame.player1_id);
      const p2SocketId = userSocketMap.get(opponentId);
      const p1Socket = p1SocketId ? io.sockets.sockets.get(p1SocketId) : undefined;
      const p2Socket = p2SocketId ? io.sockets.sockets.get(p2SocketId) : undefined;

      if (p1Socket) { await p1Socket.join(`game:${matchedGame.id}`); p1Socket.leave(`game:${data.game_id}`); }
      if (p2Socket) { await p2Socket.join(`game:${matchedGame.id}`); p2Socket.leave(`game:${data.game_id}`); }

      io.to(`game:${matchedGame.id}`).emit("rematch_accepted", matchedGame);

      // For competitive rematch, the new game has no contract_game_id yet.
      // The host must still send the on-chain createGame tx, then the opponent
      // must send joinGame, and game_joined_on_chain will fire startGame.
      // Do NOT call startGame here for competitive games.
      if (matchedGame.game_mode === "free_play" || !matchedGame.contract_game_id) {
        const startedGame = await gameService.startGame(matchedGame.id);
        io.to(`game:${matchedGame.id}`).emit("game_started", startedGame);
      } else {
        logger.info("Competitive rematch joined — waiting for on-chain confirmation before startGame", {
          gameId: matchedGame.id,
          contractGameId: matchedGame.contract_game_id,
        });
      }
      scheduleActiveGamesBroadcast();
    } catch (error: unknown) {
      socket.emit("error", { code: "REMATCH_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("forfeit_game", async (data: { game_id: string }) => {
    try {
      const game = await gameService.getGame(data.game_id);
      if (!game || game.game_mode !== "competitive" || (game.status !== "playing" && game.status !== "paused")) return;

      // Fast-forfeit collusion detection: if the game started less than 30 seconds ago,
      // log a strong warning. Settlement is still permitted but the anomaly is flagged
      // for admin review via structured log alerting.
      if (game.started_at) {
        const gameDurationMs = Date.now() - new Date(game.started_at).getTime();
        if (gameDurationMs < MIN_COMPETITIVE_GAME_DURATION_MS) {
          logger.warn(`SUSPECTED_MATCH_FIX: competitive game forfeited after only ${gameDurationMs}ms`, {
            gameId: game.id,
            player1Id: game.player1_id,
            player2Id: game.player2_id,
            forfeitedBy: userId,
            durationMs: gameDurationMs,
          });
        }
      }

      const winnerId = game.player1_id === userId ? game.player2_id! : game.player1_id;
      const updatedGame = await gameService.endGame(data.game_id, winnerId);
      io.to(`game:${data.game_id}`).emit("game_ended", updatedGame);
      attemptAutoSettlement(updatedGame, io);
      socket.leave(`game:${data.game_id}`);
      socket.join("lobby");
    } catch (error: unknown) {
      socket.emit("error", { code: "FORFEIT_ERROR", message: getErrorMessage(error) });
    }
  });

  socket.on("chat_message", async (data: { game_id: string; message: string }) => {
    try {
      const game = await gameService.getGame(data.game_id);
      if (!game || game.game_mode !== "competitive") return;
      if (game.player1_id !== userId && game.player2_id !== userId) return;

      const sanitized = data.message.trim().substring(0, 500);
      if (!sanitized) return;

      io.to(`game:${data.game_id}`).emit("chat_message", {
        id: `${Date.now()}-${userId}`,
        sender_id: userId,
        sender_name: (socket as AuthenticatedSocket).displayName ?? userId!.substring(0, 8),
        message: sanitized,
        timestamp: Date.now(),
      });
    } catch (error: unknown) {
      logger.error("Chat error:", error);
    }
  });

  socket.on("leave_game", async (data: { game_id: string }) => {
    socket.leave(`game:${data.game_id}`);
    socket.join("lobby");
  });
}
