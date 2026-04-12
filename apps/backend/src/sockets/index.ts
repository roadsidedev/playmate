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
import { getGameTypeFromRule, GameType } from "@playmate/shared-types";
import {
  registerGameManagementHandlers,
  registerGameplayHandlers,
  registerControlHandlers,
  registerSocialHandlers
} from "./gameHandlers";
import { userSocketMap } from "./socketMaps";
export { userSocketMap };

const gameService = new GameService();
const aiService = new AIService();
const chessAIService = new ChessAIService();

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

    try {
      await aiMoveQueue.enqueue(gameId, 0);
    } catch (error) {
      activeAIMoves.delete(gameId);
      io.to(`game:${gameId}`).emit("error", { code: "AI_QUEUE_ERROR", message: "Queue error" });
      return;
    }

    try {
      // Single DB fetch — we own the lock for this gameId now
      const game = await gameService.getGame(gameId);
      if (!game || !game.board_state || game.status !== "playing" || game.current_turn !== "black") return;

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

      const engine = gameService.getGameEngine(gameId, game.rule_type as RuleType, game.game_mode as GameMode);
      const isChess = getGameTypeFromRule(game.rule_type as RuleType) === GameType.CHESS;
      let aiMove: Move | ChessMove | null = null;

      if (isChess) {
        aiMove = chessAIService.getAIMove(engine as ChessEngine, game.board_state as ChessBoardState, "black" as PlayerColor, aiDifficulty);
      } else {
        aiMove = aiService.getAIMove(engine as GameEngine, game.board_state as BoardState, "black" as PlayerColor, aiDifficulty);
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
async function attemptAutoSettlement(game: Game, io: Server) {
  if (game.game_mode !== 'competitive' || !game.contract_game_id || !autoSettlementService.isEnabled()) return;

  try {
    let outcome: 'host' | 'opponent' | 'draw';
    if (game.winner_id === null) outcome = 'draw';
    else if (game.winner_id === game.player1_id) outcome = 'host';
    else if (game.winner_id === game.player2_id) outcome = 'opponent';
    else return;

    const result = await autoSettlementService.settleGameAutomatically(game.contract_game_id, outcome);
    io.to(`game:${game.id}`).emit('game_settled_automatically', {
      success: result.success,
      txHash: result.txHash,
      error: result.error
    });
  } catch (error) {
    logger.error('❌ Auto settlement error:', error);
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
   * 2. Only broadcasts to lobby sockets (not players already in a game room)
   *    — eliminates ~50KB × (active players) data per broadcast
   */
  const emitActiveGamesSnapshot = async (target?: AuthenticatedSocket) => {
    try {
      const activeGames = await gameService.getActiveCompetitiveGames();

      // Strip heavy board_state from lobby snapshot — UI only needs metadata
      const snapshot = activeGames.map(({ board_state, ...rest }: any) => rest);

      if (target) {
        target.emit("active_games_snapshot", { games: snapshot });
      } else {
        // Only send to sockets that are NOT in any active game room (lobby users)
        for (const [, sock] of io.sockets.sockets) {
          const inGame = [...sock.rooms].some(r => r.startsWith('game:'));
          if (!inGame) {
            (sock as any).emit("active_games_snapshot", { games: snapshot });
          }
        }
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

  io.on("connection", (socketConnection: TypedSocket) => {
    const socket = socketConnection as AuthenticatedSocket;
    const userId = socket.userId;

    // Register in O(1) lookup map
    if (userId) {
      userSocketMap.set(userId, socket.id);
    }

    socket.emit("session", { userId, walletAddress: socket.walletAddress, farcasterId: socket.farcasterID });
    emitActiveGamesSnapshot(socket);

    // Register modular handlers
    registerGameManagementHandlers(io, socket, gameService, matchmakingService, scheduleActiveGamesBroadcast, emitActiveGamesSnapshot, makeAIMove);
    registerGameplayHandlers(io, socket, gameService, makeAIMove, attemptAutoSettlement);
    registerControlHandlers(io, socket, gameService, scheduleActiveGamesBroadcast);
    registerSocialHandlers(io, socket, gameService, scheduleActiveGamesBroadcast, attemptAutoSettlement);

    socket.on("disconnect", async (reason) => {
      // Remove from O(1) lookup map
      if (userId) {
        userSocketMap.delete(userId);
      }

      matchmakingService.removeEntriesForSocket(socket.id);
      scheduleActiveGamesBroadcast();
      logger.info(`Client disconnected: ${socket.id} | Reason: ${reason}`);

      const gameRooms = Array.from(socket.rooms).filter(room => room.startsWith("game:"));
      for (const room of gameRooms) {
        const gameId = room.replace("game:", "");
        try {
          const game = await gameService.getGame(gameId);
          if (game && game.game_mode === "competitive" && (game.status === "playing" || game.status === "matched")) {
            socket.to(room).emit("player_disconnected", userId);
          }
        } catch (e) {
          logger.warn('Error handling disconnect for game room', { gameId, error: e });
        }
      }
      socket.removeAllListeners();
    });
  });

  logger.info("Socket.IO handlers initialized");
}
