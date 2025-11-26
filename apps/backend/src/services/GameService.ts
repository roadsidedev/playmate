import {
  db,
  games,
  moves,
  users,
  type Game as DBGame,
  type Move as DBMove,
} from "../db";
import { desc, eq, or, sql, max } from "drizzle-orm";
import { GameEngine, getRuleConfig } from "@onchain-checkers/game-engine";
import { ChessEngine } from "@onchain-checkers/chess-engine";
import {
  GameMode,
  GameType,
  getGameTypeFromRule,
} from "@onchain-checkers/shared-types";
import type {
  Game,
  Move,
  ChessMove,
  CreateGameRequest,
  JoinGameRequest,
  BoardState,
  ChessBoardState,
  PlayerColor,
  MoveData,
  RuleType,
  AIDifficulty,
  Position,
} from "@onchain-checkers/shared-types";
import { createLogger } from "../utils/logger";
import { AppError } from "../middleware/errorHandler";
import crypto from "crypto";
import { withTimeoutAndRetry } from "../utils/db-helpers";
import { redisService } from "./RedisService";

const logger = createLogger("GameService");

// Helper to safely get error message
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

// Helper to safely get error properties
function getErrorProperties(error: unknown): {
  message: string;
  code?: string;
  stack?: string;
} {
  if (error instanceof Error) {
    return {
      message: error.message,
      code: "code" in error ? String(error.code) : undefined,
      stack: error.stack,
    };
  }
  return { message: String(error) };
}

interface MoveResult {
  isValid: boolean;
  reason?: string;
  moveData?: MoveData;
  gameEnded?: boolean;
  winner?: string;
}

// Track game engine usage for memory management
interface EngineEntry {
  engine: GameEngine | ChessEngine;
  lastAccessed: number;
  gameType: GameType;
}

export class GameService {
  private gameEngines: Map<string, EngineEntry> = new Map();
  private hasEnsuredFreePlayColumns = false;
  private ensuringFreePlaySchema: Promise<void> | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  // Memory management configuration
  // CRITICAL FIX: Reduced limits to prevent memory exhaustion
  private readonly ENGINE_CLEANUP_INTERVAL_MS = 1 * 60 * 1000; // 1 minute (was 2)
  private readonly ENGINE_IDLE_TIMEOUT_MS = 1 * 60 * 1000; // 1 minute (was 3)
  private readonly MAX_ENGINES_IN_MEMORY = 10; // Reduced from 25 to 10

  constructor() {
    // Start periodic cleanup to prevent memory leaks
    this.startEngineCleanup();
  }

  /**
   * Start periodic cleanup of idle game engines to prevent memory leaks
   */
  private startEngineCleanup(): void {
    // Clean up idle engines every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupIdleEngines();
    }, this.ENGINE_CLEANUP_INTERVAL_MS);

    // Ensure cleanup stops on process exit
    process.on("beforeExit", () => {
      if (this.cleanupInterval) {
        clearInterval(this.cleanupInterval);
      }
    });
  }

  /**
   * Clean up game engines that haven't been used recently
   * Prevents memory leaks from accumulating engine instances
   */
  private cleanupIdleEngines(): void {
    const now = Date.now();
    const beforeCount = this.gameEngines.size;
    let removedCount = 0;

    // Remove engines idle for more than 10 minutes
    for (const [gameId, entry] of this.gameEngines.entries()) {
      const idleTime = now - entry.lastAccessed;
      if (idleTime > this.ENGINE_IDLE_TIMEOUT_MS) {
        this.gameEngines.delete(gameId);
        removedCount++;
      }
    }

    // Aggressive cleanup if we have too many engines (LRU eviction)
    if (this.gameEngines.size > this.MAX_ENGINES_IN_MEMORY) {
      const sortedEntries = Array.from(this.gameEngines.entries()).sort(
        (a, b) => a[1].lastAccessed - b[1].lastAccessed,
      );

      const toRemove = this.gameEngines.size - this.MAX_ENGINES_IN_MEMORY;
      for (let i = 0; i < toRemove; i++) {
        this.gameEngines.delete(sortedEntries[i][0]);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      logger.info(
        `🧹 Cleaned up ${removedCount} idle game engines (${beforeCount} -> ${this.gameEngines.size})`,
      );
    }

    // Always log memory usage to track patterns
    const memUsage = process.memoryUsage();
    // Use v8.getHeapStatistics() for accurate limit if available, otherwise fallback to 1GB or configured limit
    const v8 = require("v8");
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;

    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);
    const heapLimitMB = Math.round(heapLimit / 1024 / 1024);

    // Calculate percentage against the ACTUAL limit, not the current allocated heap
    const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);

    logger.info(
      `💾 Memory: ${heapUsedMB}MB / ${heapLimitMB}MB (${heapPercentage}%) [Allocated: ${heapTotalMB}MB] | Engines: ${this.gameEngines.size}`,
    );

    // WARNING: If heap usage is above 85% of the LIMIT, trigger aggressive cleanup
    if (heapPercentage > 85) {
      logger.warn(
        `⚠️ HIGH MEMORY USAGE (${heapPercentage}%) - Triggering aggressive cleanup`,
      );

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        logger.info("🗑️ Forced garbage collection");
      }

      // Remove 50% of engines immediately (LRU eviction)
      const toRemove = Math.ceil(this.gameEngines.size / 2);
      if (toRemove > 0) {
        const sortedEntries = Array.from(this.gameEngines.entries()).sort(
          (a, b) => a[1].lastAccessed - b[1].lastAccessed,
        );

        for (let i = 0; i < toRemove; i++) {
          this.gameEngines.delete(sortedEntries[i][0]);
        }

        logger.warn(
          `🚨 Emergency cleanup: Removed ${toRemove} engines due to memory pressure`,
        );
      }
    }
  }

  /**
   * Get or create a game engine with proper caching and memory management
   */
  /**
   * Create a new game engine instance
   */
  private createEngine(ruleType: RuleType): GameEngine | ChessEngine {
    const gameType = getGameTypeFromRule(ruleType);
    if (gameType === GameType.CHESS) {
      return new ChessEngine();
    } else {
      const ruleConfig = getRuleConfig(ruleType);
      return new GameEngine(ruleConfig);
    }
  }

  /**
   * Get or create a game engine with proper caching and memory management
   */
  private getOrCreateEngine(
    gameId: string,
    ruleType: RuleType,
    gameMode: GameMode = GameMode.COMPETITIVE,
  ): GameEngine | ChessEngine {
    // OPTIMIZATION: For competitive games (stateless moves), do NOT cache the engine
    // This prevents memory leaks and heap exhaustion during high load
    if (gameMode === GameMode.COMPETITIVE) {
      return this.createEngine(ruleType);
    }

    const entry = this.gameEngines.get(gameId);

    if (entry) {
      // Update last accessed time
      entry.lastAccessed = Date.now();
      return entry.engine;
    }

    // Enforce strict memory limit BEFORE creating new cached engine
    if (this.gameEngines.size >= this.MAX_ENGINES_IN_MEMORY) {
      // Evict least recently used engine
      let oldestId: string | null = null;
      let oldestTime = Infinity;

      for (const [id, e] of this.gameEngines.entries()) {
        if (e.lastAccessed < oldestTime) {
          oldestTime = e.lastAccessed;
          oldestId = id;
        }
      }

      if (oldestId) {
        this.gameEngines.delete(oldestId);
        logger.debug(`Evicted engine ${oldestId} to make room for ${gameId}`);
      }
    }

    // Create new engine for caching
    const engine = this.createEngine(ruleType);
    const gameType = getGameTypeFromRule(ruleType);

    this.gameEngines.set(gameId, {
      engine,
      lastAccessed: Date.now(),
      gameType,
    });

    return engine;
  }

  /**
   * Check if a rule type is for chess
   */
  private isChessRuleType(ruleType: RuleType): boolean {
    return getGameTypeFromRule(ruleType) === GameType.CHESS;
  }

  /**
   * Remove a game engine from memory
   */
  private removeEngine(gameId: string): void {
    this.gameEngines.delete(gameId);
  }

  /**
   * Convert database game record to Game interface
   */
  private toGame(dbGame: DBGame): Game {
    const ruleType = dbGame.rule_type as RuleType;
    return {
      id: dbGame.id,
      rule_type: ruleType,
      game_type: getGameTypeFromRule(ruleType),
      stake: dbGame.stake.toString(),
      status: dbGame.status as Game["status"],
      player1_id: dbGame.player1_id,
      player2_id: dbGame.player2_id,
      winner_id: dbGame.winner_id,
      current_turn: dbGame.current_turn as Game["current_turn"],
      board_state: dbGame.board_state as Game["board_state"],
      active_capture_position:
        (dbGame.active_capture_position as Position) || null,
      must_continue_capture: dbGame.must_continue_capture === 1,
      contract_game_id: dbGame.contract_game_id,
      invite_code: dbGame.invite_code,
      matchmaking_type: dbGame.matchmaking_type as Game["matchmaking_type"],
      game_mode: (dbGame.game_mode || "competitive") as GameMode,
      ai_difficulty: (dbGame.ai_difficulty || null) as AIDifficulty | null,
      paused_by: dbGame.paused_by,
      paused_at: dbGame.paused_at,
      draw_offered_by: dbGame.draw_offered_by,
      draw_offered_at: dbGame.draw_offered_at,
      created_at: dbGame.created_at,
      started_at: dbGame.started_at,
      ended_at: dbGame.ended_at,
    };
  }

  /**
   * Convert database move record to MoveData interface
   */
  private toMoveData(dbMove: DBMove): MoveData {
    return {
      id: dbMove.id,
      game_id: dbMove.game_id,
      move_sequence: dbMove.move_sequence,
      player_color: dbMove.player_color as PlayerColor,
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
          `,
        );

        const columnRows: { column_name: string }[] = Array.isArray(result)
          ? result
          : ((result as { rows?: { column_name: string }[] }).rows ?? []);

        const columnNames = new Set(
          columnRows.map((row: { column_name: string }) => row.column_name),
        );
        const missingGameMode = !columnNames.has("game_mode");
        const missingAIDifficulty = !columnNames.has("ai_difficulty");

        if (!missingGameMode && !missingAIDifficulty) {
          this.hasEnsuredFreePlayColumns = true;
          return;
        }

        logger.warn(
          "Detected missing free play columns - applying fallback migration",
          {
            missingGameMode,
            missingAIDifficulty,
          },
        );

        const dollar = "$" + "$";

        await db.execute(
          sql.raw(`DO ${dollar} BEGIN
            CREATE TYPE "game_mode" AS ENUM('competitive', 'free_play');
          EXCEPTION
            WHEN duplicate_object THEN null;
          END ${dollar};`),
        );

        await db.execute(
          sql.raw(`DO ${dollar} BEGIN
            CREATE TYPE "ai_difficulty" AS ENUM('easy', 'medium', 'hard');
          EXCEPTION
            WHEN duplicate_object THEN null;
          END ${dollar};`),
        );

        if (missingGameMode) {
          await db.execute(
            sql.raw(
              `ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "game_mode" "game_mode" DEFAULT 'competitive' NOT NULL;`,
            ),
          );
        }

        if (missingAIDifficulty) {
          await db.execute(
            sql.raw(
              `ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "ai_difficulty" "ai_difficulty";`,
            ),
          );
        }

        this.hasEnsuredFreePlayColumns = true;
        logger.info("Successfully ensured free play columns exist");
      } catch (error: unknown) {
        logger.error(
          "Failed to ensure free play columns",
          getErrorProperties(error),
        );
        throw error;
      }
    })();

    try {
      await this.ensuringFreePlaySchema;
    } finally {
      this.ensuringFreePlaySchema = null;
    }
  }

  private isFreePlaySchemaError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const code = "code" in error ? error.code : undefined;
    const message = String(
      "message" in error ? error.message : "",
    ).toLowerCase();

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
  async createGame(userId: string, data: CreateGameRequest): Promise<Game> {
    return this.createGameInternal(userId, data, true);
  }

  private async createGameInternal(
    userId: string,
    data: CreateGameRequest,
    allowRetry: boolean,
  ): Promise<Game> {
    try {
      if (!this.hasEnsuredFreePlayColumns) {
        try {
          await this.ensureFreePlaySchema();
        } catch (schemaError: unknown) {
          logger.warn(
            "Unable to verify free play columns before game creation",
            getErrorProperties(schemaError),
          );
        }
      }

      logger.info(`Creating game for user ${userId}`, { data });

      // Determine game type and create appropriate engine
      const gameType = getGameTypeFromRule(data.rule_type);
      let engine: GameEngine | ChessEngine;
      let initialBoard: BoardState | ChessBoardState;

      if (gameType === GameType.CHESS) {
        engine = new ChessEngine();
        initialBoard = engine.initializeGame();
      } else {
        const ruleConfig = getRuleConfig(data.rule_type);
        engine = new GameEngine(ruleConfig);
        initialBoard = engine.initializeGame();
      }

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

      // Generate contract game ID if not provided (for competitive games)
      let contractGameId: string | null = null;
      if (!isFreePlay && !data.contract_game_id) {
        // Generate unique contract game ID: timestamp (ms) + random component
        const timestampMs = Date.now();
        const randomComponent = Math.floor(Math.random() * 1_000_000);
        contractGameId = (
          BigInt(timestampMs) * 1_000_000n +
          BigInt(randomComponent)
        ).toString();
      } else if (data.contract_game_id) {
        contractGameId = data.contract_game_id;
      }

      const [game] = await db
        .insert(games)
        .values({
          player1_id: userId,
          player2_id: player2Id,
          rule_type: data.rule_type,
          stake: BigInt(data.stake),
          board_state: initialBoard as unknown,
          matchmaking_type: data.matchmaking_type,
          invite_code: inviteCode,
          status: status,
          current_turn: "red",
          game_mode: gameMode,
          ai_difficulty: isFreePlay ? data.ai_difficulty : null,
          contract_game_id: contractGameId,
          started_at: startedAt,
        })
        .returning();

      // Store engine with timestamp for memory management
      this.gameEngines.set(game.id, {
        engine,
        lastAccessed: Date.now(),
        gameType,
      });

      logger.info(`Game created successfully: ${game.id} (${gameMode})`);

      // Invalidate active games cache since a new game was created
      await redisService.invalidateActiveGames();

      return this.toGame(game);
    } catch (error: unknown) {
      if (allowRetry && this.isFreePlaySchemaError(error)) {
        logger.warn(
          "Encountered missing free play schema during game creation - attempting automatic remediation",
          getErrorProperties(error),
        );

        try {
          await this.ensureFreePlaySchema();
          return this.createGameInternal(userId, data, false);
        } catch (schemaError: unknown) {
          logger.error(
            "Automatic remediation for free play schema failed",
            getErrorProperties(schemaError),
          );
        }
      }

      logger.error("Error creating game:", {
        ...getErrorProperties(error),
        userId,
        data,
      });
      throw new AppError(
        500,
        `Failed to create game: ${getErrorMessage(error)}`,
      );
    }
  }

  /**
   * Join an existing game
   */
  async joinGame(userId: string, data: JoinGameRequest): Promise<Game> {
    try {
      let game;

      if (data.game_id) {
        // Join by game ID with retry
        [game] = await withTimeoutAndRetry(
          async () =>
            db.select().from(games).where(eq(games.id, data.game_id!)),
          5000,
          { maxAttempts: 3 },
          "Join game by ID",
        );
      } else if (data.invite_code) {
        // Join by invite code with retry
        [game] = await withTimeoutAndRetry(
          async () =>
            db
              .select()
              .from(games)
              .where(eq(games.invite_code, data.invite_code!)),
          5000,
          { maxAttempts: 3 },
          "Join game by invite code",
        );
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

      // Update game with player2 with retry
      const [updatedGame] = await withTimeoutAndRetry(
        async () =>
          db
            .update(games)
            .set({
              player2_id: userId,
              status: "matched",
            })
            .where(eq(games.id, game.id))
            .returning(),
        5000,
        { maxAttempts: 3 },
        "Update game with player2",
      );

      // Initialize game engine if not exists - use helper for proper memory management
      if (!this.gameEngines.has(game.id)) {
        this.getOrCreateEngine(
          game.id,
          game.rule_type as RuleType,
          game.game_mode as GameMode,
        );
      }

      logger.info(`Player ${userId} joined game ${game.id}`);

      // Invalidate caches since game state changed
      await redisService.invalidateGameRelated(game.id);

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
    const [game] = await withTimeoutAndRetry(
      async () =>
        db
          .update(games)
          .set({
            status: "playing",
            started_at: new Date(),
          })
          .where(eq(games.id, gameId))
          .returning(),
      5000,
      { maxAttempts: 3 },
      "Start game",
    );

    // Invalidate caches since game state changed
    await redisService.invalidateGameRelated(gameId);

    return this.toGame(game);
  }

  /**
   * Make a move in a game
   */
  async makeMove(
    gameId: string,
    userId: string,
    move: Move,
  ): Promise<MoveResult> {
    try {
      // Get game with retry - increased timeout for network latency
      const [game] = await withTimeoutAndRetry(
        async () => db.select().from(games).where(eq(games.id, gameId)),
        10000, // Increased from 5s to 10s
        { maxAttempts: 3 },
        "Get game for move",
      );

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

      // Get game engine with proper memory management
      const engine = this.getOrCreateEngine(
        gameId,
        game.rule_type as RuleType,
        game.game_mode as GameMode,
      );
      const isChess = this.isChessRuleType(game.rule_type as RuleType);

      // Apply move with continuation tracking
      const boardState = game.board_state as BoardState | ChessBoardState;
      const activeCapturePosition =
        game.active_capture_position as Position | null;

      // Reduced logging to prevent memory pressure (was 500 logs/sec)
      // Only log in development or on errors
      if (process.env.NODE_ENV === "development") {
        logger.debug(`[GameService] Making move for game ${gameId}`, {
          activeCapturePosition,
          from: move.from,
          to: move.to,
          isChess,
        });
      }

      let newBoardState: BoardState | ChessBoardState;
      let capturesAvailable = false;
      let capturePosition: Position | null = null;
      let gameEnded = false;
      let winnerId: string | undefined;

      if (isChess) {
        // Chess move handling
        const chessEngine = engine as ChessEngine;
        const chessMoveResult = chessEngine.applyMoveWithContinuation(
          boardState as ChessBoardState,
          move,
          playerColor,
          activeCapturePosition,
        );

        if (!chessMoveResult.success) {
          logger.warn(
            `[GameService] Chess move validation failed: ${chessMoveResult.error}`,
            {
              gameId,
              playerColor,
              move,
            },
          );
          return {
            isValid: false,
            reason: chessMoveResult.error,
          };
        }

        newBoardState = chessMoveResult.newBoardState;

        // Check if game ended
        if (chessMoveResult.gameResult?.isGameOver) {
          gameEnded = true;
          if (chessMoveResult.gameResult.winner) {
            winnerId =
              chessMoveResult.gameResult.winner === "red"
                ? game.player1_id
                : game.player2_id || undefined;
          }
        }
      } else {
        // Checkers move handling
        const checkersEngine = engine as GameEngine;
        const moveResult = checkersEngine.applyMoveWithContinuation(
          boardState as BoardState,
          move,
          playerColor,
          activeCapturePosition,
        );

        if (!moveResult.isValid) {
          logger.warn(
            `[GameService] Move validation failed: ${moveResult.reason}`,
            {
              gameId,
              playerColor,
              move,
            },
          );
          return {
            isValid: false,
            reason: moveResult.reason,
          };
        }

        newBoardState = moveResult.newBoard;
        capturesAvailable = moveResult.capturesAvailable;
        capturePosition = moveResult.capturePosition;
      }

      // Get move sequence using MAX instead of COUNT for better performance with index
      // The new composite index on (game_id, move_sequence) makes this very fast
      const maxSequenceResult = await withTimeoutAndRetry(
        async () =>
          db
            .select({ maxSeq: max(moves.move_sequence) })
            .from(moves)
            .where(eq(moves.game_id, gameId)),
        10000, // Increased from 3s to 10s for network latency
        { maxAttempts: 3 }, // Increased retries from 2 to 3
        "Get move sequence",
      );

      const moveSequence = (maxSequenceResult[0]?.maxSeq ?? 0) + 1;

      // Atomic transaction: Save move + Update game state together with retry
      const result = await withTimeoutAndRetry(
        async () =>
          db.transaction(async (tx) => {
            // Save move
            const [savedMove] = await tx
              .insert(moves)
              .values({
                game_id: gameId,
                move_sequence: moveSequence,
                player_color: playerColor,
                move_data: move as unknown,
                board_state_after: newBoardState as unknown,
              })
              .returning();

            // Update game state
            // Only switch turns if there are no continuation captures
            const nextTurn = capturesAvailable
              ? playerColor
              : playerColor === "red"
                ? "black"
                : "red";

            // Reduced logging - only in development
            if (process.env.NODE_ENV === "development") {
              logger.debug(`[GameService] Updating game state`, {
                gameId,
                nextTurn,
                capturesAvailable,
              });
            }

            await tx
              .update(games)
              .set({
                board_state: newBoardState as unknown,
                current_turn: nextTurn,
                active_capture_position: capturePosition as unknown,
                must_continue_capture: capturesAvailable ? 1 : 0,
              })
              .where(eq(games.id, gameId));

            return { savedMove, nextTurn };
          }),
        15000, // Increased from 8s to 15s - critical gameplay transaction needs more time
        { maxAttempts: 3 },
        "Save move transaction",
      );

      const { savedMove, nextTurn } = result;

      // Invalidate game cache since board state changed
      await redisService.invalidateGame(gameId);

      // For chess games, we already checked game end above
      if (isChess && gameEnded) {
        return {
          isValid: true,
          moveData: this.toMoveData(savedMove),
          gameEnded: true,
          winner: winnerId,
        };
      }

      // Check for game end (checkers only - chess is checked above)
      if (!isChess) {
        const checkersEngine = engine as GameEngine;
        const gameResult = checkersEngine.checkGameEnd(
          newBoardState as BoardState,
          nextTurn as PlayerColor,
        );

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
    // Atomic transaction: End game + Update user stats together with retry
    const game = await withTimeoutAndRetry(
      async () =>
        db.transaction(async (tx) => {
          const [updatedGame] = await tx
            .update(games)
            .set({
              status: "completed",
              winner_id: winnerId,
              ended_at: new Date(),
            })
            .where(eq(games.id, gameId))
            .returning();

          // Update user stats only for competitive games
          const isFreePlay = this.isFreePlayGame(updatedGame);
          if (!isFreePlay) {
            // Calculate winner's earnings: total stakes (stake * 2) minus 0.5% platform fee
            const totalStakes = updatedGame.stake * BigInt(2);
            const platformFee = (totalStakes * BigInt(5)) / BigInt(1000); // 0.5% fee
            const winnerEarnings = totalStakes - platformFee;

            // Update player1's stats
            const isPlayer1Winner = winnerId === updatedGame.player1_id;
            await tx
              .update(users)
              .set({
                total_games: sql`${users.total_games} + 1`,
                total_wins: sql`${users.total_wins} + ${isPlayer1Winner ? 1 : 0}`,
                total_earned: isPlayer1Winner
                  ? sql`${users.total_earned} + ${winnerEarnings}`
                  : sql`${users.total_earned}`,
                updated_at: new Date(),
              })
              .where(eq(users.id, updatedGame.player1_id));

            // Update player2's stats
            if (
              updatedGame.player2_id &&
              updatedGame.player2_id !== updatedGame.player1_id
            ) {
              const isPlayer2Winner = winnerId === updatedGame.player2_id;
              await tx
                .update(users)
                .set({
                  total_games: sql`${users.total_games} + 1`,
                  total_wins: sql`${users.total_wins} + ${isPlayer2Winner ? 1 : 0}`,
                  total_earned: isPlayer2Winner
                    ? sql`${users.total_earned} + ${winnerEarnings}`
                    : sql`${users.total_earned}`,
                  updated_at: new Date(),
                })
                .where(eq(users.id, updatedGame.player2_id));
            }
          }

          return updatedGame;
        }),
      15000, // Increased from 8s to 15s - end game has multiple updates
      { maxAttempts: 3 },
      "End game transaction",
    );

    // Clean up engine from memory
    this.removeEngine(gameId);

    // Invalidate all caches related to this game (game, active games, and user stats)
    await redisService.invalidateGameRelated(
      gameId,
      game.player1_id,
      game.player2_id || undefined,
    );

    return this.toGame(game);
  }

  /**
   * Get a snapshot of active competitive games for lobby/active views.
   * Optimized: Filter at database level instead of in JavaScript
   * Cached: Uses Redis cache with 60s TTL to reduce database load
   */
  async getActiveCompetitiveGames(limit = 50): Promise<Game[]> {
    // Try to get from cache first
    const cached = await redisService.getActiveGames<Game>();
    if (cached) {
      return cached;
    }

    const { and } = await import("drizzle-orm");

    const activeGames = await withTimeoutAndRetry(
      async () =>
        db
          .select()
          .from(games)
          .where(
            and(
              // Filter for competitive mode at database level
              eq(games.game_mode, GameMode.COMPETITIVE),
              or(
                eq(games.status, "waiting"),
                eq(games.status, "matched"),
                eq(games.status, "playing"),
              ),
            ),
          )
          .orderBy(desc(games.created_at))
          .limit(limit),
      10000, // Increased from 5s to 10s - can be called during reconnection storms
      { maxAttempts: 3 },
      "Get active competitive games",
    );

    // No need to filter in JavaScript anymore - done at DB level
    const result = activeGames.map((game) => this.toGame(game));

    // Cache the result
    await redisService.cacheActiveGames(result);

    return result;
  }

  /**
   * Get game by ID
   * Cached: Uses Redis cache with 60s TTL to reduce database load
   */
  async getGame(gameId: string): Promise<Game | null> {
    // Try to get from cache first
    const cached = await redisService.getGame<Game>(gameId);
    if (cached) {
      return cached;
    }

    const [game] = await withTimeoutAndRetry(
      async () => db.select().from(games).where(eq(games.id, gameId)),
      5000,
      { maxAttempts: 3 },
      "Get game by ID",
    );

    const result = game ? this.toGame(game) : null;

    // Cache the result
    if (result) {
      await redisService.cacheGame(gameId, result);
    }

    return result;
  }

  /**
   * Update user statistics
   */
  private async updateUserStats(
    userId: string,
    isWinner: boolean,
  ): Promise<void> {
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
   * Offer a draw
   */
  async offerDraw(gameId: string, userId: string): Promise<Game> {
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

      // Check if this is practice mode
      if (game.game_mode === "free_play") {
        throw new AppError(
          400,
          "Draw offers are not available in practice mode",
        );
      }

      // Check if a draw is already offered
      if (game.draw_offered_by) {
        throw new AppError(400, "A draw offer is already pending");
      }

      const [updatedGame] = await db
        .update(games)
        .set({
          draw_offered_by: userId,
          draw_offered_at: new Date(),
        })
        .where(eq(games.id, gameId))
        .returning();

      logger.info(`Draw offered in game: ${gameId} by user ${userId}`);

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error offering draw:", error);
      throw new AppError(500, "Failed to offer draw");
    }
  }

  /**
   * Accept a draw offer
   */
  async acceptDraw(gameId: string, userId: string): Promise<Game> {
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

      // Check if this is practice mode
      if (game.game_mode === "free_play") {
        throw new AppError(
          400,
          "Draw acceptance is not available in practice mode",
        );
      }

      // Check if a draw was offered
      if (!game.draw_offered_by) {
        throw new AppError(400, "No draw offer is pending");
      }

      // User cannot accept their own draw offer
      if (game.draw_offered_by === userId) {
        throw new AppError(400, "You cannot accept your own draw offer");
      }

      // End the game as a draw (winner_id = null)
      const [updatedGame] = await db
        .update(games)
        .set({
          status: "completed",
          winner_id: null, // null means draw
          ended_at: new Date(),
          draw_offered_by: null,
          draw_offered_at: null,
        })
        .where(eq(games.id, gameId))
        .returning();

      logger.info(`Draw accepted in game: ${gameId} by user ${userId}`);

      // Return stakes to both players would be handled by smart contract or payment service
      // For now, just end the game

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error accepting draw:", error);
      throw new AppError(500, "Failed to accept draw");
    }
  }

  /**
   * Decline a draw offer
   */
  async declineDraw(gameId: string, userId: string): Promise<Game> {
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

      // Check if a draw was offered
      if (!game.draw_offered_by) {
        throw new AppError(400, "No draw offer is pending");
      }

      // User cannot decline their own draw offer
      if (game.draw_offered_by === userId) {
        throw new AppError(400, "You cannot decline your own draw offer");
      }

      const [updatedGame] = await db
        .update(games)
        .set({
          draw_offered_by: null,
          draw_offered_at: null,
        })
        .where(eq(games.id, gameId))
        .returning();

      logger.info(`Draw declined in game: ${gameId} by user ${userId}`);

      return this.toGame(updatedGame);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error("Error declining draw:", error);
      throw new AppError(500, "Failed to decline draw");
    }
  }

  /**
   * Cancel a game
   */
  async cancelGame(gameId: string): Promise<Game> {
    const [game] = await withTimeoutAndRetry(
      async () =>
        db
          .update(games)
          .set({
            status: "cancelled",
            ended_at: new Date(),
          })
          .where(eq(games.id, gameId))
          .returning(),
      5000,
      { maxAttempts: 3 },
      "Cancel game",
    );

    // Clean up engine from memory
    this.removeEngine(gameId);

    logger.info(`Game cancelled: ${gameId}`);

    return this.toGame(game);
  }

  /**
   * Make an AI move in a game
   */
  async makeAIMove(
    gameId: string,
    move: Move,
    aiColor: PlayerColor,
  ): Promise<MoveResult> {
    try {
      // Get game with retry
      const [game] = await withTimeoutAndRetry(
        async () => db.select().from(games).where(eq(games.id, gameId)),
        10000, // Increased from 5s to 10s
        { maxAttempts: 3 },
        "Get game for AI move",
      );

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

      // Get game engine with proper memory management
      const engine = this.getOrCreateEngine(
        gameId,
        game.rule_type as RuleType,
        game.game_mode as GameMode,
      );
      const isChess = this.isChessRuleType(game.rule_type as RuleType);

      let newBoardState: BoardState | ChessBoardState;

      if (isChess) {
        // Chess AI move
        const chessEngine = engine as ChessEngine;
        const boardState = game.board_state as ChessBoardState;
        const chessMove = move as ChessMove;

        const result = chessEngine.applyMoveWithContinuation(
          boardState,
          chessMove,
          aiColor,
          null,
        );

        if (!result.success) {
          return {
            isValid: false,
            reason: result.error || "Invalid chess move",
          };
        }

        newBoardState = result.newBoardState;

        // Check for game end conditions
        if (result.gameResult && result.gameResult.isGameOver) {
          // Get move sequence for saving the move
          const maxSequenceResult = await withTimeoutAndRetry(
            async () =>
              db
                .select({ maxSeq: max(moves.move_sequence) })
                .from(moves)
                .where(eq(moves.game_id, gameId)),
            10000,
            { maxAttempts: 3 },
            "Get AI move sequence",
          );

          const moveSequence = (maxSequenceResult[0]?.maxSeq ?? 0) + 1;

          // Save move
          const [savedMove] = await withTimeoutAndRetry(
            async () =>
              db
                .insert(moves)
                .values({
                  game_id: gameId,
                  move_sequence: moveSequence,
                  player_color: aiColor,
                  move_data: move as any,
                  board_state_after: newBoardState as any,
                })
                .returning(),
            10000,
            { maxAttempts: 3 },
            "Save AI chess move",
          );

          // Determine winner
          let winnerId: string | undefined;
          if (result.gameResult.winner) {
            winnerId =
              result.gameResult.winner === "red"
                ? game.player1_id
                : game.player2_id || undefined;
          }

          // Update game status
          await withTimeoutAndRetry(
            async () =>
              db
                .update(games)
                .set({
                  board_state: newBoardState as any,
                  status: "completed",
                  winner_id: winnerId || null,
                })
                .where(eq(games.id, gameId)),
            10000,
            { maxAttempts: 3 },
            "Update game state after AI chess move",
          );

          return {
            isValid: true,
            moveData: this.toMoveData(savedMove),
            gameEnded: true,
            winner: winnerId,
          };
        }
      } else {
        // Checkers AI move
        const checkersEngine = engine as GameEngine;
        const boardState = game.board_state as BoardState;
        const checkersBoardState = checkersEngine.applyMove(
          boardState,
          move,
          aiColor,
        );

        if (!checkersBoardState) {
          return {
            isValid: false,
            reason: "Invalid move",
          };
        }

        newBoardState = checkersBoardState;
      }

      // Get move sequence using MAX instead of COUNT for better performance with index
      // The new composite index on (game_id, move_sequence) makes this very fast
      const maxSequenceResult = await withTimeoutAndRetry(
        async () =>
          db
            .select({ maxSeq: max(moves.move_sequence) })
            .from(moves)
            .where(eq(moves.game_id, gameId)),
        10000, // Increased from 3s to 10s
        { maxAttempts: 3 }, // Increased from 2 to 3
        "Get AI move sequence",
      );

      const moveSequence = (maxSequenceResult[0]?.maxSeq ?? 0) + 1;

      // Save move with retry
      const [savedMove] = await withTimeoutAndRetry(
        async () =>
          db
            .insert(moves)
            .values({
              game_id: gameId,
              move_sequence: moveSequence,
              player_color: aiColor,
              move_data: move as any,
              board_state_after: newBoardState as any,
            })
            .returning(),
        10000, // Increased from 5s to 10s
        { maxAttempts: 3 },
        "Save AI move",
      );

      // Update game state with retry
      const nextTurn = aiColor === "red" ? "black" : "red";
      await withTimeoutAndRetry(
        async () =>
          db
            .update(games)
            .set({
              board_state: newBoardState as any,
              current_turn: nextTurn as any,
            })
            .where(eq(games.id, gameId)),
        10000, // Increased from 5s to 10s
        { maxAttempts: 3 },
        "Update game state after AI move",
      );

      // Check for game end
      let gameResult;
      if (isChess) {
        const chessEngine = engine as ChessEngine;
        gameResult = chessEngine.checkGameEnd(
          newBoardState as ChessBoardState,
          nextTurn as PlayerColor,
        );
      } else {
        const checkersEngine = engine as GameEngine;
        gameResult = checkersEngine.checkGameEnd(
          newBoardState as BoardState,
          nextTurn as PlayerColor,
        );
      }

      if (gameResult.winner || gameResult.isDraw) {
        // Update game status for completed game
        await withTimeoutAndRetry(
          async () =>
            db
              .update(games)
              .set({
                status: "completed",
                winner_id: gameResult.winner
                  ? gameResult.winner === "red"
                    ? game.player1_id
                    : game.player2_id || null
                  : null,
              })
              .where(eq(games.id, gameId)),
          10000,
          { maxAttempts: 3 },
          "Update game status after AI move",
        );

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
  getGameEngine(
    gameId: string,
    ruleType: RuleType,
    gameMode: GameMode = GameMode.COMPETITIVE,
  ): GameEngine | ChessEngine {
    return this.getOrCreateEngine(gameId, ruleType, gameMode);
  }

  /**
   * Generate a cryptographically secure random invite code
   * Uses crypto.randomBytes() instead of Math.random() for security
   */
  private generateInviteCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const randomBytes = crypto.randomBytes(8);
    let code = "";
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(randomBytes[i] % chars.length);
    }
    return code;
  }
}
