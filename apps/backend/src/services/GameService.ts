import { db, games, moves, users } from "../db";
import { eq, and } from "drizzle-orm";
import { GameEngine, getRuleConfig } from "@onchain-checkers/game-engine";
import type {
  Game,
  Move,
  CreateGameRequest,
  JoinGameRequest,
  BoardState,
  PlayerColor,
  MoveData,
  RuleType,
} from "@onchain-checkers/shared-types";
import { createLogger } from "../utils/logger";
import { AppError } from "../middleware/errorHandler";

const logger = createLogger("GameService");

interface MoveResult {
  isValid: boolean;
  reason?: string;
  moveData?: MoveData;
  gameEnded?: boolean;
  winner?: string;
}

// Helper function to convert database game record to Game interface
function dbGameToGame(dbGame: any): Game {
  return {
    ...dbGame,
    stake: dbGame.stake.toString(),
  };
}

// Helper function to convert database move record to MoveData interface
function dbMoveToMoveData(dbMove: any): MoveData {
  return {
    id: dbMove.id,
    game_id: dbMove.game_id,
    move_sequence: dbMove.move_sequence,
    player_color: dbMove.player_color,
    move: dbMove.move_data, // Database has move_data, interface expects move
    board_state_after: dbMove.board_state_after,
    timestamp: dbMove.timestamp,
  };
}

export class GameService {
  private gameEngines: Map<string, GameEngine> = new Map();

  /**
   * Convert database game record to Game interface
   */
  private toGame(dbGame: any): Game {
    return {
      ...dbGame,
      stake: dbGame.stake.toString(),
    };
  }

  /**
   * Convert database move record to MoveData interface
   */
  private toMoveData(dbMove: any): MoveData {
    return {
      id: dbMove.id,
      game_id: dbMove.game_id,
      move_sequence: dbMove.move_sequence,
      player_color: dbMove.player_color,
      move: dbMove.move_data as Move,
      board_state_after: dbMove.board_state_after as BoardState,
      timestamp: dbMove.timestamp,
    };
  }

  /**
   * Create a new game
   */
  async createGame(
    userId: string,
    data: CreateGameRequest
  ): Promise<Game> {
    try {
      const ruleConfig = getRuleConfig(data.rule_type);
      const engine = new GameEngine(ruleConfig);
      const initialBoard = engine.initializeGame();

      // Generate invite code if needed
      const inviteCode =
        data.matchmaking_type === "invite"
          ? this.generateInviteCode()
          : null;

      const [game] = await db
        .insert(games)
        .values({
          player1_id: userId,
          rule_type: data.rule_type,
          stake: BigInt(data.stake),
          board_state: initialBoard as any,
          matchmaking_type: data.matchmaking_type,
          invite_code: inviteCode,
          status: "waiting",
          current_turn: "red",
        })
        .returning();

      // Store engine instance
      this.gameEngines.set(game.id, engine);

      logger.info(`Game created: ${game.id}`);

      return this.toGame(game);
    } catch (error) {
      logger.error("Error creating game:", error);
      throw new AppError(500, "Failed to create game");
    }
  }

  /**
   * Join an existing game
   */
  async joinGame(
    userId: string,
    data: JoinGameRequest
  ): Promise<Game> {
    try {
      let game;

      if (data.game_id) {
        // Join by game ID
        [game] = await db
          .select()
          .from(games)
          .where(eq(games.id, data.game_id));
      } else if (data.invite_code) {
        // Join by invite code
        [game] = await db
          .select()
          .from(games)
          .where(eq(games.invite_code, data.invite_code));
      } else {
        throw new AppError(400, "Game ID or invite code required");
      }

      if (!game) {
        throw new AppError(404, "Game not found");
      }

      if (game.status !== "waiting") {
        throw new AppError(400, "Game already started or ended");
      }

      if (game.player1_id === userId) {
        throw new AppError(400, "Cannot join your own game");
      }

      if (game.player2_id) {
        throw new AppError(400, "Game already has two players");
      }

      // Update game with player2
      const [updatedGame] = await db
        .update(games)
        .set({
          player2_id: userId,
          status: "matched",
        })
        .where(eq(games.id, game.id))
        .returning();

      // Initialize game engine if not exists
      if (!this.gameEngines.has(game.id)) {
        const ruleConfig = getRuleConfig(game.rule_type as RuleType);
        this.gameEngines.set(game.id, new GameEngine(ruleConfig));
      }

      logger.info(`Player ${userId} joined game ${game.id}`);

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error joining game:", error);
      throw new AppError(500, "Failed to join game");
    }
  }

  /**
   * Start a game (both players joined)
   */
  async startGame(gameId: string): Promise<Game> {
    const [game] = await db
      .update(games)
      .set({
        status: "playing",
        started_at: new Date(),
      })
      .where(eq(games.id, gameId))
      .returning();

    return this.toGame(game);
  }

  /**
   * Make a move in a game
   */
  async makeMove(
    gameId: string,
    userId: string,
    move: Move
  ): Promise<MoveResult> {
    try {
      // Get game
      const [game] = await db.select().from(games).where(eq(games.id, gameId));

      if (!game) {
        return {
          isValid: false,
          reason: "Game not found",
        };
      }

      if (game.status !== "playing") {
        return {
          isValid: false,
          reason: "Game is not in playing state",
        };
      }

      // Determine player color
      let playerColor: PlayerColor;
      if (game.player1_id === userId) {
        playerColor = "red" as PlayerColor;
      } else if (game.player2_id === userId) {
        playerColor = "black" as PlayerColor;
      } else {
        return {
          isValid: false,
          reason: "User is not a player in this game",
        };
      }

      // Check if it's player's turn
      if (game.current_turn !== playerColor) {
        return {
          isValid: false,
          reason: "Not your turn",
        };
      }

      // Get game engine
      let engine = this.gameEngines.get(gameId);
      if (!engine) {
        const ruleConfig = getRuleConfig(game.rule_type as RuleType);
        engine = new GameEngine(ruleConfig);
        this.gameEngines.set(gameId, engine);
      }

      // Apply move
      const boardState = game.board_state as BoardState;
      const newBoardState = engine.applyMove(boardState, move, playerColor);

      if (!newBoardState) {
        return {
          isValid: false,
          reason: "Invalid move",
        };
      }

      // Get move sequence
      const moveCount = await db
        .select()
        .from(moves)
        .where(eq(moves.game_id, gameId));

      const moveSequence = moveCount.length + 1;

      // Save move
      const [savedMove] = await db
        .insert(moves)
        .values({
          game_id: gameId,
          move_sequence: moveSequence,
          player_color: playerColor,
          move_data: move as any,
          board_state_after: newBoardState as any,
        })
        .returning();

      // Update game state
      const nextTurn = playerColor === "red" ? "black" : "red";
      await db
        .update(games)
        .set({
          board_state: newBoardState as any,
          current_turn: nextTurn as any,
        })
        .where(eq(games.id, gameId));

      // Check for game end
      const gameResult = engine.checkGameEnd(newBoardState, nextTurn as PlayerColor);

      if (gameResult.winner || gameResult.isDraw) {
        return {
          isValid: true,
          moveData: this.toMoveData(savedMove),
          gameEnded: true,
          winner: gameResult.winner
            ? gameResult.winner === "red"
              ? game.player1_id
              : game.player2_id || undefined
            : undefined,
        };
      }

      return {
        isValid: true,
        moveData: this.toMoveData(savedMove),
        gameEnded: false,
      };
    } catch (error) {
      logger.error("Error making move:", error);
      return {
        isValid: false,
        reason: "An error occurred while processing the move",
      };
    }
  }

  /**
   * End a game
   */
  async endGame(gameId: string, winnerId: string): Promise<Game> {
    const [game] = await db
      .update(games)
      .set({
        status: "completed",
        winner_id: winnerId,
        ended_at: new Date(),
      })
      .where(eq(games.id, gameId))
      .returning();

    // Update user stats
    await this.updateUserStats(game.player1_id, winnerId === game.player1_id);
    if (game.player2_id) {
      await this.updateUserStats(game.player2_id, winnerId === game.player2_id);
    }

    // Clean up engine
    this.gameEngines.delete(gameId);

    return this.toGame(game);
  }

  /**
   * Get game by ID
   */
  async getGame(gameId: string): Promise<Game | null> {
    const [game] = await db.select().from(games).where(eq(games.id, gameId));
    return game ? this.toGame(game) : null;
  }

  /**
   * Update user statistics
   */
  private async updateUserStats(userId: string, isWinner: boolean): Promise<void> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));

    if (user) {
      await db
        .update(users)
        .set({
          total_games: user.total_games + 1,
          total_wins: isWinner ? user.total_wins + 1 : user.total_wins,
          updated_at: new Date(),
        })
        .where(eq(users.id, userId));
    }
  }

  /**
   * Cancel a game
   */
  async cancelGame(gameId: string): Promise<Game> {
    const [game] = await db
      .update(games)
      .set({
        status: "cancelled",
        ended_at: new Date(),
      })
      .where(eq(games.id, gameId))
      .returning();

    // Clean up engine
    this.gameEngines.delete(gameId);

    logger.info(`Game cancelled: ${gameId}`);

    return this.toGame(game);
  }

  /**
   * Generate a random invite code
   */
  private generateInviteCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }
}
