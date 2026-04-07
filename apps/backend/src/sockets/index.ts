import { Server, Socket } from "socket.io";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { AIService, ChessAIService } from "../services/AIService";
import { autoSettlementService } from "../services/AutoSettlementService";
import { logger } from "../utils/logger";
import { AuthenticatedSocket } from "../middleware/socketAuth";
import { setupTournamentSocketHandlers } from "./tournamentHandlers";
import { GameEngine } from "@playmate/game-engine";
import { ChessEngine } from "@playmate/chess-engine";
import { aiMoveQueue } from "../utils/AIMoveQueue";
import { memoryMonitor } from "../utils/memoryMonitor";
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
 * Helper function to make AI move after a delay
 */
async function makeAIMove(io: Server, gameId: string) {
  if (!gameId || typeof gameId !== 'string') {
    logger.error('❌ Invalid gameId provided to makeAIMove:', { gameId });
    return;
  }

  if (activeAIMoves.has(gameId)) return activeAIMoves.get(gameId);

  const movePromise = (async () => {
    const startTime = Date.now();
    try {
      if (memoryMonitor.isMemoryPressureHigh()) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (memoryMonitor.isMemoryPressureHigh()) {
          activeAIMoves.delete(gameId);
          io.to(`game:${gameId}`).emit("error", { code: "AI_BUSY", message: "Server busy" });
          return;
        }
      }
      await aiMoveQueue.enqueue(gameId, 0);
    } catch (error) {
      activeAIMoves.delete(gameId);
      io.to(`game:${gameId}`).emit("error", { code: "AI_QUEUE_ERROR", message: "Queue error" });
      return;
    }

    try {
      const game = await gameService.getGame(gameId);
      if (!game || !game.board_state || game.status !== "playing" || game.current_turn !== "black") return;

      const aiDifficulty = (game.ai_difficulty || "medium") as AIDifficulty;
      const pieceCount = countPieces(game);
      const delays: Record<string, number> = { 'easy': 150, 'medium': 300, 'hard': 500 };
      const baseDelay = delays[aiDifficulty as string] || 600;
      const finalDelay = Math.floor((baseDelay + (Math.random() * baseDelay * 0.4 - baseDelay * 0.2)) * (pieceCount > 20 ? 1.2 : 1.0));

      await new Promise(resolve => setTimeout(resolve, finalDelay));

      const currentGame = await gameService.getGame(gameId);
      if (!currentGame || currentGame.status !== "playing" || currentGame.current_turn !== "black") return;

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

// Module-level cache for delta computation
let lastActiveGamesSnapshot: Game[] = [];

function computeActiveGamesDelta(
  prev: Game[],
  next: Game[]
): { added: Game[]; removed: string[]; updated: Game[] } {
  const prevMap = new Map(prev.map(g => [g.id, g]));
  const nextMap = new Map(next.map(g => [g.id, g]));

  const added = next.filter(g => !prevMap.has(g.id));
  const removed = prev.filter(g => !nextMap.has(g.id)).map(g => g.id);
  const updated = next.filter(g => {
    const old = prevMap.get(g.id);
    if (!old) return false;
    return old.status !== g.status || old.player2_id !== g.player2_id || old.stake !== g.stake;
  });

  return { added, removed, updated };
}

export function setupSocketHandlers(io: Server) {
  let activeGamesBroadcastTimeout: NodeJS.Timeout | null = null;
  setupTournamentSocketHandlers(io);

  const emitActiveGamesSnapshot = async (target?: AuthenticatedSocket) => {
    try {
      const activeGames = await gameService.getActiveCompetitiveGames();
      if (target) {
        // New connection: send full snapshot
        target.emit("active_games_snapshot", { games: activeGames });
      } else {
        // Broadcast to all: send delta to save bandwidth
        const delta = computeActiveGamesDelta(lastActiveGamesSnapshot, activeGames);
        lastActiveGamesSnapshot = activeGames;
        // Only broadcast if something changed
        if (delta.added.length > 0 || delta.removed.length > 0 || delta.updated.length > 0) {
          io.emit("active_games_delta", delta);
        }
      }
    } catch (error: any) {
      logger.warn("Failed to emit active games snapshot", { error: error?.message });
    }
  };

  const scheduleActiveGamesBroadcast = () => {
    if (activeGamesBroadcastTimeout) return;
    activeGamesBroadcastTimeout = setTimeout(async () => {
      activeGamesBroadcastTimeout = null;
      await emitActiveGamesSnapshot();
    }, 50);
  };

  const matchmakingService = new MatchmakingService(gameService, io, scheduleActiveGamesBroadcast);

  io.on("connection", (socketConnection: TypedSocket) => {
    const socket = socketConnection as AuthenticatedSocket;
    const userId = socket.userId;

    socket.emit("session", { userId, walletAddress: socket.walletAddress, farcasterId: socket.farcasterID });
    emitActiveGamesSnapshot(socket);

    // Register modular handlers
    registerGameManagementHandlers(io, socket, gameService, matchmakingService, scheduleActiveGamesBroadcast, emitActiveGamesSnapshot, makeAIMove);
    registerGameplayHandlers(io, socket, gameService, makeAIMove, attemptAutoSettlement);
    registerControlHandlers(io, socket, gameService, scheduleActiveGamesBroadcast);
    registerSocialHandlers(io, socket, gameService, scheduleActiveGamesBroadcast, attemptAutoSettlement);

    socket.on("disconnect", async (reason) => {
      matchmakingService.removeEntriesForSocket(socket.id);
      scheduleActiveGamesBroadcast();
      logger.info(`Client disconnected: \${socket.id} | Reason: \${reason}`);

      const gameRooms = Array.from(socket.rooms).filter(room => room.startsWith("game:"));
      for (const room of gameRooms) {
        const gameId = room.replace("game:", "");
        try {
          const game = await gameService.getGame(gameId);
          if (game && game.game_mode === "competitive" && (game.status === "playing" || game.status === "matched")) {
            socket.to(room).emit("player_disconnected", userId);
          }
        } catch (e) {}
      }
      socket.removeAllListeners();
    });
  });

  logger.info("Socket.IO handlers initialized");
}