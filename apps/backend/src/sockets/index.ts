import { Server, Socket } from "socket.io";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { AIService } from "../services/AIService";
import { logger } from "../utils/logger";
import { AuthenticatedSocket } from "../middleware/socketAuth";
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

// Store active AI move promises to prevent duplicate moves
const activeAIMoves = new Map<string, Promise<void>>();

/**
 * Helper function to calculate piece count for complexity factor
 */
function countPieces(game: any): number {
  if (!game.board_state || !game.board_state.pieces) {
    return 0;
  }
  return game.board_state.pieces.length;
}

/**
 * Helper function to make AI move after a delay
 * Dynamic delay based on difficulty and board complexity
 */
async function makeAIMove(io: Server, gameId: string) {
  // Prevent duplicate AI moves for same game
  if (activeAIMoves.has(gameId)) {
    logger.warn(`⚠️ DUPLICATE AI MOVE ATTEMPT BLOCKED for game ${gameId} - already in progress`);
    return activeAIMoves.get(gameId);
  }

  logger.info(`🤖 Starting AI move for game ${gameId}`);
  const movePromise = (async () => {
  try {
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

    // Dynamic delay calculation based on difficulty
    const baseDelay = {
      'easy': 300,
      'medium': 600,
      'hard': 900
    }[aiDifficulty] || 600;

    // Add random variation (±20%) for more natural feel
    const variation = baseDelay * 0.2;
    const randomDelay = baseDelay + (Math.random() * variation * 2 - variation);

    // Add complexity factor (more pieces = longer thinking)
    const pieceCount = countPieces(game);
    const complexityMultiplier = pieceCount > 20 ? 1.2 : 1.0;

    const finalDelay = Math.floor(randomDelay * complexityMultiplier);

    // Wait before making the AI move
    await new Promise((resolve) => setTimeout(resolve, finalDelay));

    // Re-fetch game to ensure it's still in valid state after delay
    const currentGame = await gameService.getGame(gameId);
    if (!currentGame || currentGame.status !== "playing" || currentGame.current_turn !== "black") {
      return;
    }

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
    logger.info(`✅ AI move completed for game ${gameId}`);

    // Check if game ended
    if (result.gameEnded) {
      const endedGame = await gameService.endGame(gameId, result.winner!);
      io.to(`game:${gameId}`).emit("game_ended", endedGame);
      logger.info(`🏁 Free play game ${gameId} ended. Winner: ${result.winner}`);
    }
  } catch (error) {
    logger.error(`❌ Error making AI move for game ${gameId}:`, error);
  } finally {
    // Clean up active move tracking
    activeAIMoves.delete(gameId);
    logger.info(`🧹 Cleaned up AI move tracking for game ${gameId}`);
  }
  })();

  activeAIMoves.set(gameId, movePromise);
  return movePromise;
}

export function setupSocketHandlers(io: Server) {
  let activeGamesBroadcastTimeout: NodeJS.Timeout | null = null;

  // Note: Socket.IO has built-in ping/pong heartbeat mechanism configured in index.ts
  // No need for custom heartbeat - Socket.IO will handle connection health automatically

  const emitActiveGamesSnapshot = async (target?: AuthenticatedSocket) => {
    try {
      const activeGames = await gameService.getActiveCompetitiveGames();
      if (target) {
        target.emit("active_games_snapshot", { games: activeGames });
      } else {
        io.emit("active_games_snapshot", { games: activeGames });
      }
    } catch (error: any) {
      // Non-fatal error - active games broadcast is not critical for gameplay
      // During reconnection storms or database issues, this may fail but shouldn't crash the server
      logger.warn("Failed to emit active games snapshot (non-fatal)", {
        error: error?.message,
        target: target ? "single client" : "all clients",
      });
      // Don't rethrow - let the server continue operating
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

  io.on("connection", (socketConnection: TypedSocket) => {
    // Cast to AuthenticatedSocket after socketAuth middleware has attached user data
    const socket = socketConnection as AuthenticatedSocket;

    // Type-safe access to authenticated user data
    const userId = socket.userId;
    const walletAddress = socket.walletAddress;
    const farcasterId = socket.farcasterID;

    logger.info(`✅ Client connected: ${socket.id} | User: ${userId} | Wallet: ${walletAddress?.slice(0, 8)}...`);

    socket.emit("session", {
      userId,
      walletAddress,
      farcasterId,
    });

    emitActiveGamesSnapshot(socket);

    // Create game
    socket.on("create_game", async (data: CreateGameRequest) => {
      try {
        const sessionUserId = socket.userId;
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
          userId: socket.userId,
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
        const sessionUserId = socket.userId;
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

          // Trigger AI move if it's AI's turn in free play mode
          if (startedGame.game_mode === "free_play" &&
              startedGame.current_turn === "black") {
            logger.info(`Triggering initial AI move for free play game ${startedGame.id}`);
            makeAIMove(io, startedGame.id);
          }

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

        logger.info(`🎮 Player ${sessionUserId} rejoined game ${existingGame.id} | Status: ${existingGame.status} | Turn: ${existingGame.current_turn} | Mode: ${existingGame.game_mode}`);

        // Notify other players in competitive mode that opponent reconnected
        if (existingGame.game_mode === "competitive") {
          // Broadcast to all OTHER players in the room (not the reconnecting player)
          socket.to(`game:${existingGame.id}`).emit("player_reconnected", sessionUserId);
          logger.info(`📡 Notified opponents in game ${existingGame.id} that player ${sessionUserId} reconnected`);
        }

        if (existingGame.status === "playing") {
          socket.emit("game_started", existingGame as Game);

          // Trigger AI move if it's AI's turn and game is free play
          // This handles reconnection cases where AI was mid-turn
          if (existingGame.game_mode === "free_play" &&
              existingGame.current_turn === "black") {
            logger.info(`🎯 Reconnection: Triggering AI move for game ${existingGame.id} (AI's turn)`);
            makeAIMove(io, existingGame.id);
          }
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
        const sessionUserId = socket.userId;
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
        const sessionUserId = socket.userId;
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
        const sessionUserId = socket.userId;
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

    // Offer draw
    socket.on("offer_draw", async (data: { game_id: string }) => {
      try {
        const sessionUserId = socket.userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.offerDraw(data.game_id, sessionUserId);
        io.to(`game:${data.game_id}`).emit("draw_offered", {
          game_id: data.game_id,
          offered_by: sessionUserId,
        });

        logger.info(`Draw offered in game ${data.game_id} by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error offering draw:", error);
        socket.emit("error", {
          code: "OFFER_DRAW_ERROR",
          message: error.message,
        });
      }
    });

    // Accept draw
    socket.on("accept_draw", async (data: { game_id: string }) => {
      try {
        const sessionUserId = socket.userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.acceptDraw(data.game_id, sessionUserId);
        io.to(`game:${data.game_id}`).emit("draw_accepted", game);
        scheduleActiveGamesBroadcast();

        logger.info(`Draw accepted in game ${data.game_id} by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error accepting draw:", error);
        socket.emit("error", {
          code: "ACCEPT_DRAW_ERROR",
          message: error.message,
        });
      }
    });

    // Decline draw
    socket.on("decline_draw", async (data: { game_id: string }) => {
      try {
        const sessionUserId = socket.userId;
        if (!sessionUserId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.declineDraw(data.game_id, sessionUserId);
        io.to(`game:${data.game_id}`).emit("draw_declined", {
          game_id: data.game_id,
        });

        logger.info(`Draw declined in game ${data.game_id} by user ${sessionUserId}`);
      } catch (error: any) {
        logger.error("Error declining draw:", error);
        socket.emit("error", {
          code: "DECLINE_DRAW_ERROR",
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

    // Forfeit game (competitive mode only)
    socket.on("forfeit_game", async (data: { game_id: string }) => {
      try {
        const game = await gameService.getGame(data.game_id);

        if (!game) {
          logger.error(`Forfeit failed: Game ${data.game_id} not found`);
          socket.emit("error", { code: "GAME_NOT_FOUND", message: "Game not found" });
          return;
        }

        // Only allow forfeits for competitive games in playing status
        if (game.game_mode !== "competitive" || game.status !== "playing") {
          logger.warn(`Forfeit rejected: Game ${data.game_id} is not a competitive game in play (mode: ${game.game_mode}, status: ${game.status})`);
          return;
        }

        // Determine the opponent (winner)
        const forfeitingPlayerId = userId;
        let winnerId: string;

        if (game.player1_id === forfeitingPlayerId) {
          winnerId = game.player2_id!;
        } else if (game.player2_id === forfeitingPlayerId) {
          winnerId = game.player1_id;
        } else {
          logger.error(`Forfeit failed: User ${userId} is not a player in game ${data.game_id}`);
          socket.emit("error", { code: "NOT_A_PLAYER", message: "You are not a player in this game" });
          return;
        }

        // End the game with opponent as winner
        const updatedGame = await gameService.endGame(data.game_id, winnerId);
        logger.info(`Game ${data.game_id} forfeited by ${forfeitingPlayerId}, winner: ${winnerId}`);

        // Notify all players in the game room that the game has ended
        io.to(`game:${data.game_id}`).emit("game_ended", updatedGame);

        // Leave the game room
        await socket.leave(`game:${data.game_id}`);

      } catch (error: any) {
        logger.error("Error forfeiting game:", error);
        socket.emit("error", { code: "FORFEIT_ERROR", message: "Failed to forfeit game" });
      }
    });

    // Chat message (competitive mode only)
    socket.on("chat_message", async (data: { game_id: string; message: string }) => {
      try {
        const game = await gameService.getGame(data.game_id);

        if (!game) {
          logger.error(`Chat message failed: Game ${data.game_id} not found`);
          return;
        }

        // Only allow chat in competitive games
        if (game.game_mode !== "competitive") {
          logger.warn(`Chat message rejected: Game ${data.game_id} is not competitive`);
          return;
        }

        // Verify user is a player in this game
        if (game.player1_id !== userId && game.player2_id !== userId) {
          logger.warn(`Chat message rejected: User ${userId} is not a player in game ${data.game_id}`);
          return;
        }

        // Sanitize and validate message
        const sanitizedMessage = data.message.trim().substring(0, 500);
        if (!sanitizedMessage) {
          return;
        }

        // Get sender name (use first 8 chars of user ID as fallback)
        const senderName = userId.substring(0, 8);

        // Broadcast message to all players in the game room
        const chatMessage = {
          id: `${Date.now()}-${userId}`,
          sender_id: userId,
          sender_name: senderName,
          message: sanitizedMessage,
          timestamp: Date.now(),
        };

        io.to(`game:${data.game_id}`).emit("chat_message", chatMessage);
        logger.info(`Chat message sent in game ${data.game_id} by ${userId}`);

      } catch (error: any) {
        logger.error("Error handling chat message:", error);
      }
    });

    // Disconnect
    socket.on("disconnect", async (reason) => {
      matchmakingService.removeEntriesForSocket(socket.id);
      scheduleActiveGamesBroadcast();

      logger.warn(`❌ Client disconnected: ${socket.id} | Reason: ${reason} | User: ${userId}`);

      // Notify other players in competitive games that this player disconnected
      // Socket.rooms contains all rooms this socket is in (including game rooms)
      const gameRooms = Array.from(socket.rooms).filter(room => room.startsWith("game:"));

      for (const room of gameRooms) {
        const gameId = room.replace("game:", "");

        try {
          const game = await gameService.getGame(gameId);

          // Only notify for competitive games that are still active
          if (game && game.game_mode === "competitive" &&
              (game.status === "playing" || game.status === "matched")) {
            // Broadcast to all OTHER players in the room
            socket.to(room).emit("player_disconnected", userId);
            logger.info(`📡 Notified opponents in game ${gameId} that player ${userId} disconnected`);
          }
        } catch (error) {
          logger.error(`Error notifying player disconnect for game ${gameId}:`, error);
        }
      }
    });
  });

  logger.info("Socket.IO handlers initialized");
}
