import { Server, Socket } from "socket.io";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { AIService } from "../services/AIService";
import { logger } from "../utils/logger";
import type {
  CreateGameRequest,
  JoinGameRequest,
  Move,
  ServerToClientEvents,
  ClientToServerEvents,
  Game,
  PlayerColor,
  AIDifficulty,
} from "@onchain-checkers/shared-types";

const gameService = new GameService();
const aiService = new AIService();

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/**
 * Helper function to make AI move after a delay
 */
async function makeAIMove(io: Server, gameId: string) {
  try {
    // Add a small delay to make it feel more natural
    await new Promise((resolve) => setTimeout(resolve, 800));

    const game = await gameService.getGame(gameId);
    if (!game) {
      logger.error(`Game ${gameId} not found for AI move`);
      return;
    }

    // Check if game is still in playing state
    if (game.status !== "playing") {
      return;
    }

    // Check if it's the AI's turn (black player)
    if (game.current_turn !== "black") {
      return;
    }

    // Get AI difficulty
    const aiDifficulty = game.ai_difficulty || "medium";
    const engine = gameService.getGameEngine(gameId, game.rule_type);

    // Get AI move
    const aiMove = aiService.getAIMove(
      engine,
      game.board_state,
      "black" as PlayerColor,
      aiDifficulty as AIDifficulty
    );

    if (!aiMove) {
      logger.warn(`AI has no legal moves in game ${gameId}`);
      // End game - player wins
      const endedGame = await gameService.endGame(gameId, game.player1_id);
      io.to(`game:${gameId}`).emit("game_ended", endedGame);
      return;
    }

    // Make the AI move using the special AI move method
    const result = await gameService.makeAIMove(
      gameId,
      aiMove,
      "black" as PlayerColor
    );

    if (!result.isValid) {
      logger.error(`AI move was invalid in game ${gameId}: ${result.reason}`);
      return;
    }

    // Emit the move
    io.to(`game:${gameId}`).emit("move_made", result.moveData!);

    // Check if game ended
    if (result.gameEnded) {
      const endedGame = await gameService.endGame(gameId, result.winner!);
      io.to(`game:${gameId}`).emit("game_ended", endedGame);
      logger.info(`Free play game ${gameId} ended. Winner: ${result.winner}`);
    }
  } catch (error) {
    logger.error(`Error making AI move for game ${gameId}:`, error);
  }
}

export function setupSocketHandlers(io: Server) {
  let activeGamesBroadcastTimeout: NodeJS.Timeout | null = null;

  const emitActiveGamesSnapshot = async (target?: TypedSocket) => {
    try {
      const activeGames = await gameService.getActiveCompetitiveGames();
      if (target) {
        target.emit("active_games_snapshot", { games: activeGames });
      } else {
        io.emit("active_games_snapshot", { games: activeGames });
      }
    } catch (error: any) {
      logger.error("Failed to emit active games snapshot", {
        error: error?.message,
        stack: error?.stack,
      });
    }
  };

  const scheduleActiveGamesBroadcast = () => {
    if (activeGamesBroadcastTimeout) {
      return;
    }

    activeGamesBroadcastTimeout = setTimeout(async () => {
      activeGamesBroadcastTimeout = null;
      await emitActiveGamesSnapshot();
    }, 200);
  };

  const matchmakingService = new MatchmakingService(
    gameService,
    io,
    scheduleActiveGamesBroadcast
  );

  io.on("connection", (socket: TypedSocket) => {
    logger.info(`Client connected: ${socket.id}`);

    const userId = (socket as any).userId;
    const walletAddress = (socket as any).walletAddress;
    const farcasterId = (socket as any).farcasterID;

    socket.emit("session", {
      userId,
      walletAddress,
      farcasterId,
    });

    emitActiveGamesSnapshot(socket);

    // Create game
    socket.on("create_game", async (data: CreateGameRequest) => {
      try {
        const sessionUserId = (socket as any).userId;
        if (!sessionUserId) {
          logger.warn("Create game attempt without authentication");
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        logger.info(`Creating game for user ${sessionUserId}:`, {
          rule_type: data.rule_type,
          game_mode: data.game_mode,
          matchmaking_type: data.matchmaking_type,
          ai_difficulty: data.ai_difficulty,
        });

        const game = await gameService.createGame(sessionUserId, data);

        await socket.join(`game:${game.id}`);
        socket.emit("game_created", game);

        if (game.game_mode !== "free_play") {
          scheduleActiveGamesBroadcast();
        }

        // For free play games, immediately start the game
        if (game.game_mode === "free_play") {
          socket.emit("game_started", game);
          logger.info(`Free play game created and started: ${game.id}`);
        } else if (data.matchmaking_type === "auto") {
          // For competitive games, add to matchmaking queue
          await matchmakingService.addToQueue(
            game.id,
            data.rule_type,
            data.stake,
            socket.id,
            sessionUserId
          );
        }

        logger.info(`Game created: ${game.id} by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error creating game:", {
          error: error.message,
          stack: error.stack,
          userId: (socket as any).userId,
          data,
        });
        socket.emit("error", {
          code: "CREATE_GAME_ERROR",
          message: error.message || "Failed to create game",
        });
      }
    });

    // Join game
    socket.on("join_game", async (data: JoinGameRequest) => {
      try {
        const sessionUserId = (socket as any).userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        if (data.invite_code) {
          const normalizedInvite = data.invite_code.trim().toUpperCase();
          const game = await gameService.joinGame(sessionUserId, {
            invite_code: normalizedInvite,
          });

          await socket.join(`game:${game.id}`);
          matchmakingService.removeFromQueue(game.id);

          io.to(`game:${game.id}`).emit("game_matched", game);

          const startedGame = await gameService.startGame(game.id);
          io.to(`game:${game.id}`).emit("game_started", startedGame);
          scheduleActiveGamesBroadcast();

          logger.info(`Game ${game.id} started via invite code`);
          return;
        }

        if (!data.game_id) {
          socket.emit("error", {
            code: "JOIN_GAME_ERROR",
            message: "Game ID or invite code required",
          });
          return;
        }

        const existingGame = await gameService.getGame(data.game_id);

        if (!existingGame) {
          socket.emit("error", {
            code: "JOIN_GAME_ERROR",
            message: "Game not found",
          });
          return;
        }

        const isPlayer =
          existingGame.player1_id === sessionUserId ||
          existingGame.player2_id === sessionUserId;

        if (!isPlayer && existingGame.status !== "waiting") {
          socket.emit("error", {
            code: "JOIN_GAME_ERROR",
            message: "Game already in progress",
          });
          return;
        }

        if (!isPlayer) {
          const game = await gameService.joinGame(sessionUserId, {
            game_id: existingGame.id,
          });

          await socket.join(`game:${game.id}`);
          matchmakingService.removeFromQueue(game.id);

          io.to(`game:${game.id}`).emit("game_matched", game);

          const startedGame = await gameService.startGame(game.id);
          io.to(`game:${game.id}`).emit("game_started", startedGame);
          scheduleActiveGamesBroadcast();

          logger.info(`Game ${game.id} started with players`);
          return;
        }

        await socket.join(`game:${existingGame.id}`);
        socket.emit("game_joined", existingGame);

        if (existingGame.status === "playing") {
          socket.emit("game_started", existingGame as Game);
        }
      } catch (error: any) {
        logger.error("Error joining game:", error);
        socket.emit("error", {
          code: "JOIN_GAME_ERROR",
          message: error.message,
        });
      }
    });

    // Make move
    socket.on("make_move", async (data: { game_id: string; move: Move }) => {
      try {
        const sessionUserId = (socket as any).userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.getGame(data.game_id);
        if (!game) {
          socket.emit("error", {
            code: "MOVE_ERROR",
            message: "Game not found",
          });
          return;
        }

        const result = await gameService.makeMove(
          data.game_id,
          sessionUserId,
          data.move
        );

        if (!result.isValid) {
          socket.emit("invalid_move", result.reason || "Invalid move");
          return;
        }

        io.to(`game:${data.game_id}`).emit("move_made", result.moveData!);

        if (result.gameEnded) {
          const endedGame = await gameService.endGame(
            data.game_id,
            result.winner!
          );
          io.to(`game:${data.game_id}`).emit("game_ended", endedGame);
          scheduleActiveGamesBroadcast();

          logger.info(`Game ${data.game_id} ended. Winner: ${result.winner}`);
        } else if (game.game_mode === "free_play") {
          // Trigger AI move for free play games
          makeAIMove(io, data.game_id);
        }
      } catch (error: any) {
        logger.error("Error making move:", error);
        socket.emit("error", {
          code: "MOVE_ERROR",
          message: error.message,
        });
      }
    });

    // Pause game
    socket.on("pause_game", async (data: { game_id: string }) => {
      try {
        const sessionUserId = (socket as any).userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const pausedGame = await gameService.pauseGame(data.game_id, sessionUserId);
        io.to(`game:${data.game_id}`).emit("game_paused", pausedGame);
        scheduleActiveGamesBroadcast();

        logger.info(`Game ${data.game_id} paused by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error pausing game:", error);
        socket.emit("error", {
          code: "PAUSE_GAME_ERROR",
          message: error.message,
        });
      }
    });

    // Resume game
    socket.on("resume_game", async (data: { game_id: string }) => {
      try {
        const sessionUserId = (socket as any).userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const resumedGame = await gameService.resumeGame(data.game_id, sessionUserId);
        io.to(`game:${data.game_id}`).emit("game_resumed", resumedGame);
        scheduleActiveGamesBroadcast();

        logger.info(`Game ${data.game_id} resumed by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error resuming game:", error);
        socket.emit("error", {
          code: "RESUME_GAME_ERROR",
          message: error.message,
        });
      }
    });

    // Leave game
    socket.on("leave_game", async (data: { game_id: string }) => {
      try {
        await socket.leave(`game:${data.game_id}`);
        logger.info(`User left game: ${data.game_id}`);
      } catch (error: any) {
        logger.error("Error leaving game:", error);
      }
    });

    // Disconnect
    socket.on("disconnect", () => {
      matchmakingService.removeEntriesForSocket(socket.id);
      scheduleActiveGamesBroadcast();
      logger.info(`Client disconnected: ${socket.id}`);
      // TODO: Handle player disconnection and auto-forfeit
    });
  });

  logger.info("Socket.IO handlers initialized");
}
