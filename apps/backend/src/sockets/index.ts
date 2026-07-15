import { Server, Socket } from "socket.io";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { AIService, ChessAIService } from "../services/AIService";
import { autoSettlementService } from "../services/AutoSettlementService";
import { logger } from "../utils/logger";
import { AuthenticatedSocket } from "../middleware/socketAuth";
import { setupTournamentSocketHandlers, gameEngine as tournamentGameEngine } from "./tournamentHandlers";
import { GameEngine } from "@playmate/game-engine";
import { ChessEngine } from "@playmate/chess-engine";
import { aiMoveQueue } from "../utils/AIMoveQueue";
import { memoryMonitor } from "../utils/memoryMonitor";
import { getErrorMessage } from "../utils/errors";
import { getAiWorkerPool } from "../utils/AiWorkerPool";

import type {
  Move,
  ChessMove,
  ServerToClientEvents,
  ClientToServerEvents,
  Game,
  PlayerColor,
  AIDifficulty,
  BoardState,
  ChessBoardState,
  RuleType,
  GameMode,
} from "@playmate/shared-types";
import { getGameTypeFromRule, GameType, GameState as OnChainGameState, CHECKERS_ESCROW_V4_ABI } from "@playmate/shared-types";
import {
  registerGameManagementHandlers,
  registerGameplayHandlers,
  registerControlHandlers,
  registerSocialHandlers
} from "./gameHandlers";
import { clearSocketRateLimit } from "../middleware/socketRateLimiter";
import { userSocketMap } from "./socketMaps";
import { db, transactions } from "../db";
export { userSocketMap };

const gameService = new GameService();
const aiService = new AIService();
const chessAIService = new ChessAIService();

// Exposed so the SIGTERM handler in index.ts can cleanly stop the interval
let _matchmakingService: MatchmakingService | null = null;
export function shutdownMatchmaking(): void {
  _matchmakingService?.stop();
}

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

// Store active AI move promises to prevent duplicate moves
const activeAIMoves = new Map<string, Promise<void>>();

/**
 * Helper function to calculate piece count for complexity factor
 */
function countPieces(game: any): number {
  if (!game.board_state || !game.board_state.pieces) return 0;
  return game.board_state.pieces.length;
}

/**
 * Make AI move after a short think delay.
 *
 * PERFORMANCE IMPROVEMENTS vs original:
 * 1. Memory pressure: non-blocking immediate skip (was: 2s sleep + retry)
 * 2. Think delay: 50–150ms (was: 300–900ms)
 * 3. Single DB fetch after queue resolves (was: two fetches)
 */
async function makeAIMove(io: Server, gameId: string) {
  if (!gameId || typeof gameId !== 'string') {
    logger.error('❌ Invalid gameId provided to makeAIMove:', { gameId });
    return;
  }

  if (activeAIMoves.has(gameId)) return activeAIMoves.get(gameId);

  const movePromise = (async () => {
    // Non-blocking memory pressure check — skip immediately instead of sleeping
    if (memoryMonitor.isMemoryPressureHigh()) {
      activeAIMoves.delete(gameId);
      io.to(`game:${gameId}`).emit("error", { code: "AI_BUSY", message: "Server busy, try again shortly" });
      return;
    }

    // Peek at the hot cache (O(1), no I/O) to determine priority before we queue.
    // The cache is always warm here — it was just written by the player's move handler.
    const gameHint = gameService.getGameFast(gameId);
    const isFreePlay = gameHint?.game_mode === "free_play";

    // Free-play games get higher queue priority (lower number) so they jump ahead of
    // background competitive-game AI moves when the server is busy.
    try {
      await aiMoveQueue.enqueue(gameId, isFreePlay ? -1 : 0);
    } catch (error) {
      activeAIMoves.delete(gameId);
      io.to(`game:${gameId}`).emit("error", { code: "AI_QUEUE_ERROR", message: "Queue error" });
      return;
    }

    try {
      // Use the hot cache when available (post-move it's always fresh) — falls back
      // to getGame() only on a cold start or after a server restart.
      const game = gameHint ?? await gameService.getGame(gameId);
      if (!game || !game.board_state || game.status !== "playing") return;

      const aiDifficulty = (game.ai_difficulty || "medium") as AIDifficulty;

      // Free-play (practice) mode uses near-instant delays — player is waiting for the AI
      // so every millisecond counts. Competitive spectators don't see AI moves directly.
      // A tiny delay keeps the response from feeling robotic while staying snappy.
      const isFreePlay = game.game_mode === "free_play";
      const delays: Record<string, number> = isFreePlay
        ? { easy: 10, medium: 30, hard: 80 }    // ~40–90ms total in free-play
        : { easy: 50, medium: 80, hard: 150 };   // ~80–200ms in competitive (spectator feel)
      const baseDelay = delays[aiDifficulty as string] ?? (isFreePlay ? 30 : 80);
      const finalDelay = Math.floor(baseDelay + (Math.random() * 20 - 10)); // ±10ms jitter
      if (finalDelay > 0) await new Promise(resolve => setTimeout(resolve, finalDelay));

      if (game.current_turn !== "black") return;

      const isChess = getGameTypeFromRule(game.rule_type as RuleType) === GameType.CHESS;
      let aiMove: Move | ChessMove | null = null;

      // Yield to the event loop so Socket.IO can flush the player's move_made
      // broadcast and send any pending ping/pong before we enter the synchronous
      // minimax search. Without this, every AI turn back-to-back blocks the loop
      // and long practice games eventually trip the client ping timeout.
      await new Promise<void>(resolve => setImmediate(resolve));

      // Delegate AI computation to the worker pool when available —
      // keeps the main event loop responsive for socket I/O and DB queries.
      // Free-play gets a shorter timeout (2s) since the player is actively waiting;
      // competitive gets 8s because there's no human waiting on the other end.
      // Falls back to main-thread synchronous execution if workers are unavailable.
      try {
        const workerTimeoutMs = isFreePlay ? 2000 : 8000;
        const poolResult = await getAiWorkerPool().execute({
          engineType: isChess ? "chess" : "checkers",
          ruleType: game.rule_type,
          boardState: game.board_state,
          aiColor: "black" as "red" | "black",
          aiDifficulty,
          isFreePlay,
        }, workerTimeoutMs);
        if (poolResult.error) {
          logger.warn(`AI worker error for ${gameId}, falling back to main thread: ${poolResult.error}`);
          throw new Error(poolResult.error);
        }
        aiMove = poolResult.move as Move | ChessMove | null;
      } catch {
        // Fallback: run on main thread. The AI service uses a tight deadline
        // internally (AI_TIME_LIMIT_FREE_PLAY_MS = 200ms / AI_TIME_LIMIT_MS = 800ms)
        // so this is bounded even though it blocks the event loop briefly.
        logger.warn(`AI worker fallback (main thread) for ${gameId}`);
        const engine = gameService.getGameEngine(gameId, game.rule_type as RuleType, game.game_mode as GameMode);
        if (isChess) {
          aiMove = chessAIService.getAIMove(engine as ChessEngine, game.board_state as ChessBoardState, "black" as PlayerColor, aiDifficulty, isFreePlay);
        } else {
          aiMove = aiService.getAIMove(engine as GameEngine, game.board_state as BoardState, "black" as PlayerColor, aiDifficulty, isFreePlay);
        }
      }

      if (!aiMove) {
        const endedGame = await gameService.endGame(gameId, game.player1_id);
        io.to(`game:${gameId}`).emit("game_ended", endedGame);
        return;
      }

      const result = await gameService.makeAIMove(gameId, aiMove, "black" as PlayerColor);
      if (!result.isValid) return;

      io.to(`game:${gameId}`).emit("move_made", result.moveData!);
      if (result.gameEnded) {
        const endedGame = await gameService.endGame(gameId, result.winner!);
        io.to(`game:${gameId}`).emit("game_ended", endedGame);
      }
    } catch (error) {
      logger.error(`❌ AI move error for ${gameId}:`, error);
      // End the game as a draw so it doesn't stay stuck in "AI THINKING..."
      try {
        const humanPlayerId = gameHint?.player1_id ?? "";
        const endedGame = await gameService.endGame(gameId, humanPlayerId);
        io.to(`game:${gameId}`).emit("game_ended", {
          ...endedGame,
          winner_id: null,
          status: "completed",
        });
      } catch (endError) {
        logger.error(`Failed to end stuck game ${gameId}:`, endError);
      }
    } finally {
      aiMoveQueue.complete(gameId);
      activeAIMoves.delete(gameId);
    }
  })();

  activeAIMoves.set(gameId, movePromise);
  return movePromise;
}

/**
 * Helper function to attempt automatic settlement after game ends
 */
// Minimum game duration (ms) before auto-settlement is permitted.
// Games that finish in under 60s are flagged as suspected collusion and held
// for admin review rather than being settled immediately.
const MIN_AUTO_SETTLE_DURATION_MS = 60_000;

async function attemptAutoSettlement(game: Game, io: Server) {
  // Practice/solo games have nothing to settle on-chain — silently return.
  if (game.game_mode !== 'competitive') {
    return;
  }

  const isEnabled = autoSettlementService.isEnabled();
  logger.info('Attempting auto-settlement', {
    gameId: game.id,
    contractGameId: game.contract_game_id,
    gameMode: game.game_mode,
    isEnabled,
    relayerAddress: autoSettlementService.getRelayerAddress(),
  });

  // Relayer not configured on this server — tell the client immediately so the
  // 30s timeout in SettlementButton doesn't stall the manual fallback UI.
  if (!isEnabled) {
    logger.warn('Auto-settlement disabled on server — emitting failure for manual fallback', {
      gameId: game.id,
      contractGameId: game.contract_game_id,
    });
    io.to(`game:${game.id}`).emit('game_settled_automatically', {
      success: false,
      error: 'Automatic settlement unavailable. Please settle manually.',
    });
    return;
  }

  // Competitive game should always have a contract_game_id; if not, surface it.
  if (!game.contract_game_id) {
    logger.warn('Auto-settlement skipped: competitive game missing contract_game_id', { gameId: game.id });
    io.to(`game:${game.id}`).emit('game_settled_automatically', {
      success: false,
      error: 'Automatic settlement unavailable. Please settle manually.',
    });
    return;
  }

  // Collusion guard: very fast competitive games are suspicious.
  // Hold settlement and alert; admin can manually trigger settlement later.
  if (game.started_at) {
    const durationMs = (game.ended_at ? new Date(game.ended_at).getTime() : Date.now()) - new Date(game.started_at).getTime();
    if (durationMs < MIN_AUTO_SETTLE_DURATION_MS) {
      logger.warn(`AUTO_SETTLEMENT_HELD: game ${game.id} ended after only ${durationMs}ms — below minimum ${MIN_AUTO_SETTLE_DURATION_MS}ms threshold`, {
        gameId: game.id,
        contractGameId: game.contract_game_id,
        durationMs,
        player1Id: game.player1_id,
        player2Id: game.player2_id,
        winnerId: game.winner_id,
      });
      io.to(`game:${game.id}`).emit('game_settled_automatically', {
        success: false,
        error: 'Settlement held for review — game ended unusually quickly. Contact support.',
      });
      return;
    }
  }

  // Pre-check: verify on-chain state is PLAYING before attempting settlement.
  // If the opponent never joined on-chain (state = PENDING), settlement would
  // revert with GameNotPlaying. Catching this early avoids the 25s timeout and
  // gives the user a meaningful error immediately.
  try {
    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    if (contractAddress && rpcUrl) {
      const { createPublicClient, http } = await import("viem");
      const { baseSepolia } = await import("viem/chains");

      const client = createPublicClient({
        chain: baseSepolia,
        transport: http(rpcUrl),
      });

      const onChainGame = (await client.readContract({
        address: contractAddress as `0x${string}`,
        abi: CHECKERS_ESCROW_V4_ABI,
        functionName: "getGame",
        args: [BigInt(game.contract_game_id)],
      })) as any;

      const onChainState = Number(onChainGame.state);

      if (onChainState !== OnChainGameState.PLAYING) {
        logger.warn('Auto-settlement skipped: on-chain game not in PLAYING state', {
          gameId: game.id,
          contractGameId: game.contract_game_id,
          onChainState,
          stateName: OnChainGameState[onChainState] ?? 'UNKNOWN',
        });

        const userMessage = onChainState === OnChainGameState.PENDING
          ? 'Opponent did not join on-chain. Game cannot be settled automatically. Contact support for a refund.'
          : `Game is not in a settleable state (state: ${onChainState} = ${OnChainGameState[onChainState] ?? 'UNKNOWN'}). Contact support.`;

        io.to(`game:${game.id}`).emit('game_settled_automatically', {
          success: false,
          error: userMessage,
        });
        return;
      }

      logger.info('On-chain state pre-check passed: PLAYING', {
        gameId: game.id,
        contractGameId: game.contract_game_id,
      });
    }
  } catch (preCheckError) {
    // Non-blocking: if the pre-check RPC call fails, proceed with the actual
    // settlement attempt (which will do its own simulation). Log for diagnostics.
    logger.warn('On-chain state pre-check failed (proceeding with settlement attempt)', {
      gameId: game.id,
      contractGameId: game.contract_game_id,
      error: preCheckError instanceof Error ? preCheckError.message : 'Unknown error',
    });
  }

  try {
    let outcome: 'host' | 'opponent' | 'draw';
    if (game.winner_id === null) {
      outcome = 'draw';
      logger.info('Auto-settlement for DRAW detected', {
        gameId: game.id,
        contractGameId: game.contract_game_id,
        winnerId: game.winner_id,
        endedAt: game.ended_at,
      });
    }
    else if (game.winner_id === game.player1_id) outcome = 'host';
    else if (game.winner_id === game.player2_id) outcome = 'opponent';
    else {
      logger.error('Auto-settlement: unknown winner', {
        gameId: game.id,
        contractGameId: game.contract_game_id,
        winnerId: game.winner_id,
        player1Id: game.player1_id,
        player2Id: game.player2_id,
      });
      return;
    }

    logger.info('Submitting auto-settlement to blockchain', {
      gameId: game.id,
      contractGameId: game.contract_game_id,
      outcome,
    });

    // Race against a 25-second server-side deadline so the socket event always
    // arrives before the frontend's 30-second timeout timer fires.
    const AUTO_SETTLE_TIMEOUT_MS = 25_000;
    const settlementTimeout = new Promise<{ success: false; error: string }>((resolve) =>
      setTimeout(() => resolve({ success: false, error: 'Auto-settlement timed out — please settle manually.' }), AUTO_SETTLE_TIMEOUT_MS)
    );
    const result = await Promise.race([
      autoSettlementService.settleGameAutomatically(game.contract_game_id, outcome),
      settlementTimeout,
    ]);

    const txHash = 'txHash' in result ? result.txHash : undefined;

    logger.info('Auto-settlement result received', {
      gameId: game.id,
      contractGameId: game.contract_game_id,
      outcome,
      success: result.success,
      txHash,
      error: result.error,
    });

    // Record refund transactions for draws so both players see it in their history
    if (result.success && txHash && outcome === 'draw' && game.player2_id) {
      await Promise.allSettled([
        db.insert(transactions).values({
          game_id: game.id,
          user_id: game.player1_id,
          tx_hash: txHash,
          type: 'refund',
          amount: BigInt(game.stake),
          status: 'confirmed',
          confirmed_at: new Date(),
        }),
        db.insert(transactions).values({
          game_id: game.id,
          user_id: game.player2_id,
          tx_hash: txHash,
          type: 'refund',
          amount: BigInt(game.stake),
          status: 'confirmed',
          confirmed_at: new Date(),
        }),
      ]);
    }

    io.to(`game:${game.id}`).emit('game_settled_automatically', {
      success: result.success,
      txHash,
      error: result.error
    });
  } catch (error) {
    logger.error('❌ Auto settlement error:', error, {
      gameId: game.id,
      contractGameId: game.contract_game_id,
    });
    io.to(`game:${game.id}`).emit('game_settled_automatically', { success: false, error: 'Settlement failed' });
  }
}

export function setupSocketHandlers(io: Server) {
  let activeGamesBroadcastTimeout: NodeJS.Timeout | null = null;
  const tournamentEmitters = setupTournamentSocketHandlers(io);

  // Wire the timer broadcaster so TournamentGameEngine can push periodic updates
  // to connected match rooms without HTTP polling
  tournamentGameEngine.setTimerBroadcaster(tournamentEmitters.emitMatchTimerUpdate);

  /**
   * Emit active games snapshot.
   *
   * PERFORMANCE IMPROVEMENTS:
   * 1. Strips board_state from payload — lobby only needs metadata, not board positions
   * 2. Broadcasts via the dedicated "lobby" room — O(1) instead of iterating all sockets
   */
  const emitActiveGamesSnapshot = async (target?: AuthenticatedSocket) => {
    try {
      const activeGames = await gameService.getActiveCompetitiveGames();

      // Strip heavy board_state from lobby snapshot — UI only needs metadata
      const snapshot = activeGames.map(({ board_state, ...rest }: any) => rest);

      if (target) {
        target.emit("active_games_snapshot", { games: snapshot });
      } else {
        // Broadcast only to sockets in the "lobby" room — O(1) via Socket.IO room map
        io.to("lobby").emit("active_games_snapshot", { games: snapshot });
      }
    } catch (error: unknown) {
      logger.warn("Failed to emit active games snapshot", { error: getErrorMessage(error) });
    }
  };

  /**
   * Debounced active games broadcast.
   * 500ms debounce (was 50ms) — prevents a burst of moves from hammering all clients.
   */
  const scheduleActiveGamesBroadcast = () => {
    if (activeGamesBroadcastTimeout) return;
    activeGamesBroadcastTimeout = setTimeout(async () => {
      activeGamesBroadcastTimeout = null;
      await emitActiveGamesSnapshot();
    }, 500);
  };

  const matchmakingService = new MatchmakingService(gameService, io, scheduleActiveGamesBroadcast);
  _matchmakingService = matchmakingService;

  io.on("connection", (socketConnection: TypedSocket) => {
    const socket = socketConnection as AuthenticatedSocket;
    const userId = socket.userId;

    // Register in O(1) lookup map
    if (userId) {
      userSocketMap.set(userId, socket.id);
    }

    // Every new connection starts in the lobby room so active-games broadcasts
    // reach them without iterating all sockets. Joining a game moves them out.
    socket.join("lobby");

    socket.emit("session", { userId, walletAddress: socket.walletAddress, farcasterId: socket.farcasterID });
    emitActiveGamesSnapshot(socket);

    // Register modular handlers
    registerGameManagementHandlers(io, socket, gameService, matchmakingService, scheduleActiveGamesBroadcast, emitActiveGamesSnapshot, makeAIMove);
    registerGameplayHandlers(io, socket, gameService, makeAIMove, attemptAutoSettlement);
    registerControlHandlers(io, socket, gameService, scheduleActiveGamesBroadcast, attemptAutoSettlement);
    registerSocialHandlers(io, socket, gameService, scheduleActiveGamesBroadcast, attemptAutoSettlement);

    socket.on("disconnect", async (reason) => {
      // Only remove from the lookup map if this socket is still the registered one.
      // If the user opened a second tab, the newer socket overwrote the entry —
      // deleting it here would break lookups for the still-connected newer socket.
      if (userId && userSocketMap.get(userId) === socket.id) {
        userSocketMap.delete(userId);
      }

      // Clean up per-socket move rate-limit state
      clearSocketRateLimit(socket.id);

      matchmakingService.removeEntriesForSocket(socket.id);
      scheduleActiveGamesBroadcast();
      logger.info(`Client disconnected: ${socket.id} | Reason: ${reason}`);

      const gameRooms = Array.from(socket.rooms).filter(room => room.startsWith("game:"));
      await Promise.allSettled(gameRooms.map(async (room) => {
        const gameId = room.replace("game:", "");
        try {
          const game = await gameService.getGame(gameId);
          if (game && game.game_mode === "competitive" && (game.status === "playing" || game.status === "matched")) {
            socket.to(room).emit("player_disconnected", userId);
          }
        } catch (e) {
          logger.warn('Error handling disconnect for game room', { gameId, error: e });
        }
      }));
      socket.removeAllListeners();
    });
  });

  logger.info("Socket.IO handlers initialized");
}
