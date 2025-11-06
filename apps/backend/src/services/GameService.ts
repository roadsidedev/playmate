import { db, games, moves, users } from "../db";
import { desc, eq, or, sql } from "drizzle-orm";
import { GameEngine, getRuleConfig } from "@onchain-checkers/game-engine";
import { GameMode } from "@onchain-checkers/shared-types";
import type {
  Game,
  Move,
  CreateGameRequest,
  JoinGameRequest,
  BoardState,
  PlayerColor,
  MoveData,
  RuleType,
  AIDifficulty,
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

export class GameService {
  private gameEngines: Map<string, GameEngine> = new Map();
  private hasEnsuredFreePlayColumns = false;
  private ensuringFreePlaySchema: Promise<void> | null = null;

  /**
   * Convert database game record to Game interface
   */
  private toGame(dbGame: any): Game {
    return {
      ...dbGame,
      stake: dbGame.stake.toString(),
      game_mode: dbGame.game_mode || "competitive",
      ai_difficulty: dbGame.ai_difficulty || null,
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

  private async ensureFreePlaySchema(): Promise<void> {
    if (this.hasEnsuredFreePlayColumns) {
      return;
    }

    if (this.ensuringFreePlaySchema) {
      return this.ensuringFreePlaySchema;
    }

    this.ensuringFreePlaySchema = (async () => {
      try {
        const result = await db.execute<{ column_name: string }>(
          sql`
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'games'
              AND column_name IN ('game_mode', 'ai_difficulty')
          `
        );

        const columnRows: { column_name: string }[] = Array.isArray(result)
          ? result
          : ((result as { rows?: { column_name: string }[] }).rows ?? []);

        const columnNames = new Set(
          columnRows.map((row: { column_name: string }) => row.column_name)
        );
        const missingGameMode = !columnNames.has("game_mode");
        const missingAIDifficulty = !columnNames.has("ai_difficulty");

        if (!missingGameMode && !missingAIDifficulty) {
          this.hasEnsuredFreePlayColumns = true;
          return;
        }

        logger.warn("Detected missing free play columns - applying fallback migration", {
          missingGameMode,
          missingAIDifficulty,
        });

        const dollar = "$" + "$";

        await db.execute(
          sql.raw(`DO ${dollar} BEGIN
            CREATE TYPE "game_mode" AS ENUM('competitive', 'free_play');
          EXCEPTION
            WHEN duplicate_object THEN null;
          END ${dollar};`)
        );

        await db.execute(
          sql.raw(`DO ${dollar} BEGIN
            CREATE TYPE "ai_difficulty" AS ENUM('easy', 'medium', 'hard');
          EXCEPTION
            WHEN duplicate_object THEN null;
          END ${dollar};`)
        );

        if (missingGameMode) {
          await db.execute(
            sql.raw(
              `ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "game_mode" "game_mode" DEFAULT 'competitive' NOT NULL;`
            )
          );
        }

        if (missingAIDifficulty) {
          await db.execute(
            sql.raw(
              `ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "ai_difficulty" "ai_difficulty";`
            )
          );
        }

        this.hasEnsuredFreePlayColumns = true;
        logger.info("Successfully ensured free play columns exist");
      } catch (error: any) {
        logger.error("Failed to ensure free play columns", {
          error: error.message,
          stack: error.stack,
        });
        throw error;
      }
    })();

    try {
      await this.ensuringFreePlaySchema;
    } finally {
      this.ensuringFreePlaySchema = null;
    }
  }

  private isFreePlaySchemaError(error: any): boolean {
    if (!error) return false;
    const code = error.code;
    const message = String(error.message || "").toLowerCase();

    if (
      (code === "42703" || code === "42704") &&
      (message.includes("game_mode") || message.includes("ai_difficulty"))
    ) {
      return true;
    }

    if (message.includes("does not exist")) {
      if (message.includes("game_mode") || message.includes("ai_difficulty")) {
        return true;
      }
    }

    return false;
  }

  /**
   * Create a new game
   */
  async createGame(
    userId: string,
    data: CreateGameRequest
  ): Promise<Game> {
    return this.createGameInternal(userId, data, true);
  }

  private async createGameInternal(
    userId: string,
    data: CreateGameRequest,
    allowRetry: boolean
  ): Promise<Game> {
    try {
      if (!this.hasEnsuredFreePlayColumns) {
        try {
          await this.ensureFreePlaySchema();
        } catch (schemaError: any) {
          logger.warn("Unable to verify free play columns before game creation", {
            error: schemaError.message,
            code: schemaError.code,
          });
        }
      }

      logger.info(`Creating game for user ${userId}`, { data });

      const ruleConfig = getRuleConfig(data.rule_type);
      const engine = new GameEngine(ruleConfig);
      const initialBoard = engine.initializeGame();

      const gameMode = data.game_mode || "competitive";
      const isFreePlay = gameMode === "free_play";

      const inviteCode =
        !isFreePlay && data.matchmaking_type === "invite"
          ? this.generateInviteCode()
          : null;

      const player2Id = isFreePlay ? userId : null;

      const status = isFreePlay ? "playing" : "waiting";
      const startedAt = isFreePlay ? new Date() : null;

      logger.info("Inserting game into database", {
        player1_id: userId,
        player2_id: player2Id,
        rule_type: data.rule_type,
        stake: data.stake,
        status,
        game_mode: gameMode,
        ai_difficulty: isFreePlay ? data.ai_difficulty : null,
      });

      const [game] = await db
        .insert(games)
        .values({
          player1_id: userId,
          player2_id: player2Id,
          rule_type: data.rule_type,
          stake: BigInt(data.stake),
          board_state: initialBoard as any,
          matchmaking_type: data.matchmaking_type,
          invite_code: inviteCode,
          status: status as any,
          current_turn: "red",
          game_mode: gameMode as any,
          ai_difficulty: isFreePlay ? (data.ai_difficulty as any) : null,
          started_at: startedAt,
        })
        .returning();

      this.gameEngines.set(game.id, engine);

      logger.info(`Game created successfully: ${game.id} (${gameMode})`);

      return this.toGame(game);
    } catch (error: any) {
      if (allowRetry && this.isFreePlaySchemaError(error)) {
        logger.warn(
          "Encountered missing free play schema during game creation - attempting automatic remediation",
          {
            error: error.message,
            code: error.code,
          }
        );

        try {
          await this.ensureFreePlaySchema();
          return this.createGameInternal(userId, data, false);
        } catch (schemaError: any) {
          logger.error("Automatic remediation for free play schema failed", {
            error: schemaError.message,
            stack: schemaError.stack,
            code: schemaError.code,
          });
        }
      }

      logger.error("Error creating game:", {
        error: error.message,
        stack: error.stack,
        code: error.code,
        userId,
        data,
      });
      throw new AppError(500, `Failed to create game: ${error.message}`);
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
      const moveCountResult = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(moves)
        .where(eq(moves.game_id, gameId));

      const moveSequence = Number(moveCountResult[0]?.count ?? 0) + 1;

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

    // Update user stats only for competitive games
    const isFreePlay = this.isFreePlayGame(game);
    if (!isFreePlay) {
      await this.updateUserStats(game.player1_id, winnerId === game.player1_id);
      if (game.player2_id && game.player2_id !== game.player1_id) {
        await this.updateUserStats(game.player2_id, winnerId === game.player2_id);
      }
    }

    // Clean up engine
    this.gameEngines.delete(gameId);

    return this.toGame(game);
  }

  /**
   * Get a snapshot of active competitive games for lobby/active views.
   */
  async getActiveCompetitiveGames(limit = 50): Promise<Game[]> {
    const activeGames = await db
      .select()
      .from(games)
      .where(
        or(
          eq(games.status, "waiting"),
          eq(games.status, "matched"),
          eq(games.status, "playing")
        )
      )
      .orderBy(desc(games.created_at))
      .limit(limit);

    return activeGames
      .filter((game) => game.game_mode !== GameMode.FREE_PLAY)
      .map((game) => this.toGame(game));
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
   * Pause a game
   */
  async pauseGame(gameId: string, userId: string): Promise<Game> {
    try {
      const [game] = await db.select().from(games).where(eq(games.id, gameId));

      if (!game) {
        throw new AppError(404, "Game not found");
      }

      if (game.status !== "playing") {
        throw new AppError(400, "Game is not in playing state");
      }

      // Verify user is a player in this game
      if (game.player1_id !== userId && game.player2_id !== userId) {
        throw new AppError(403, "User is not a player in this game");
      }

      const [updatedGame] = await db
        .update(games)
        .set({
          status: "paused",
          paused_by: userId,
          paused_at: new Date(),
        })
        .where(eq(games.id, gameId))
        .returning();

      logger.info(`Game paused: ${gameId} by user ${userId}`);

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error pausing game:", error);
      throw new AppError(500, "Failed to pause game");
    }
  }

  /**
   * Resume a game
   */
  async resumeGame(gameId: string, userId: string): Promise<Game> {
    try {
      const [game] = await db.select().from(games).where(eq(games.id, gameId));

      if (!game) {
        throw new AppError(404, "Game not found");
      }

      if (game.status !== "paused") {
        throw new AppError(400, "Game is not paused");
      }

      // Verify user is a player in this game
      if (game.player1_id !== userId && game.player2_id !== userId) {
        throw new AppError(403, "User is not a player in this game");
      }

      const [updatedGame] = await db
        .update(games)
        .set({
          status: "playing",
          paused_by: null,
          paused_at: null,
        })
        .where(eq(games.id, gameId))
        .returning();

      logger.info(`Game resumed: ${gameId} by user ${userId}`);

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error resuming game:", error);
      throw new AppError(500, "Failed to resume game");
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
   * Make an AI move in a game
   */
  async makeAIMove(
    gameId: string,
    move: Move,
    aiColor: PlayerColor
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

      // Check if it's AI's turn
      if (game.current_turn !== aiColor) {
        return {
          isValid: false,
          reason: "Not AI's turn",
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
      const newBoardState = engine.applyMove(boardState, move, aiColor);

      if (!newBoardState) {
        return {
          isValid: false,
          reason: "Invalid move",
        };
      }

      // Get move sequence
      const moveCountResult = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(moves)
        .where(eq(moves.game_id, gameId));

      const moveSequence = Number(moveCountResult[0]?.count ?? 0) + 1;

      // Save move
      const [savedMove] = await db
        .insert(moves)
        .values({
          game_id: gameId,
          move_sequence: moveSequence,
          player_color: aiColor as any,
          move_data: move as any,
          board_state_after: newBoardState as any,
        })
        .returning();

      // Update game state
      const nextTurn = aiColor === "red" ? "black" : "red";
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
      logger.error("Error making AI move:", error);
      return {
        isValid: false,
        reason: "An error occurred while processing the AI move",
      };
    }
  }

  /**
   * Check if a game is free play mode
   */
  isFreePlayGame(game: any): boolean {
    return game.game_mode === "free_play";
  }

  /**
   * Get game engine for a game
   */
  getGameEngine(gameId: string, ruleType: RuleType): GameEngine {
    let engine = this.gameEngines.get(gameId);
    if (!engine) {
      const ruleConfig = getRuleConfig(ruleType);
      engine = new GameEngine(ruleConfig);
      this.gameEngines.set(gameId, engine);
    }
    return engine;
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
