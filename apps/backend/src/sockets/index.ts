import { Server, Socket } from "socket.io";
import { GameService } from "../services/GameService";
import { MatchmakingService } from "../services/MatchmakingService";
import { logger } from "../utils/logger";
import type {
  CreateGameRequest,
  JoinGameRequest,
  Move,
  ServerToClientEvents,
  ClientToServerEvents,
} from "@onchain-checkers/shared-types";

const gameService = new GameService();
const matchmakingService = new MatchmakingService(gameService);

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function setupSocketHandlers(io: Server) {
  io.on("connection", (socket: TypedSocket) => {
    logger.info(`Client connected: ${socket.id}`);

    // Create game
    socket.on("create_game", async (data: CreateGameRequest) => {
      try {
        const userId = (socket as any).userId; // From auth middleware
        if (!userId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.createGame(userId, data);

        socket.join(`game:${game.id}`);
        socket.emit("game_created", game);

        // Handle matchmaking
        if (data.matchmaking_type === "auto") {
          await matchmakingService.addToQueue(game.id, data.rule_type, data.stake);
        }

        logger.info(`Game created: ${game.id} by user ${userId}`);
      } catch (error: any) {
        logger.error("Error creating game:", error);
        socket.emit("error", {
          code: "CREATE_GAME_ERROR",
          message: error.message,
        });
      }
    });

    // Join game
    socket.on("join_game", async (data: JoinGameRequest) => {
      try {
        const userId = (socket as any).userId;
        if (!userId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const game = await gameService.joinGame(userId, data);

        socket.join(`game:${game.id}`);

        // Notify both players
        io.to(`game:${game.id}`).emit("game_matched", game);

        // Start the game
        const startedGame = await gameService.startGame(game.id);
        io.to(`game:${game.id}`).emit("game_started", startedGame);

        logger.info(`Game ${game.id} started with players`);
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
        const userId = (socket as any).userId;
        if (!userId) {
          socket.emit("error", {
            code: "UNAUTHORIZED",
            message: "User not authenticated",
          });
          return;
        }

        const result = await gameService.makeMove(
          data.game_id,
          userId,
          data.move
        );

        if (!result.isValid) {
          socket.emit("invalid_move", result.reason || "Invalid move");
          return;
        }

        // Broadcast move to both players
        io.to(`game:${data.game_id}`).emit("move_made", result.moveData!);

        // Check if game ended
        if (result.gameEnded) {
          const endedGame = await gameService.endGame(
            data.game_id,
            result.winner!
          );
          io.to(`game:${data.game_id}`).emit("game_ended", endedGame);

          logger.info(`Game ${data.game_id} ended. Winner: ${result.winner}`);
        }
      } catch (error: any) {
        logger.error("Error making move:", error);
        socket.emit("error", {
          code: "MOVE_ERROR",
          message: error.message,
        });
      }
    });

    // Leave game
    socket.on("leave_game", async (data: { game_id: string }) => {
      try {
        socket.leave(`game:${data.game_id}`);
        logger.info(`User left game: ${data.game_id}`);
      } catch (error: any) {
        logger.error("Error leaving game:", error);
      }
    });

    // Disconnect
    socket.on("disconnect", () => {
      logger.info(`Client disconnected: ${socket.id}`);
      // TODO: Handle player disconnection and auto-forfeit
    });
  });

  logger.info("Socket.IO handlers initialized");
}
