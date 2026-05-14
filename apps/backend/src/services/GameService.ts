import { db, games, moves, users, type Game as DBGame, type Move as DBMove } from "../db";
import {
  ENGINE_CLEANUP_INTERVAL_MS,
  ENGINE_IDLE_TIMEOUT_MS,
  MAX_ENGINES_IN_MEMORY,
} from "../config/constants";
import { and, desc, eq, inArray, max, or, sql } from "drizzle-orm";
import { GameEngine, getRuleConfig } from "@playmate/game-engine";
import { ChessEngine } from "@playmate/chess-engine";
import { PokerEngine } from "@playmate/poker-engine";
import { GameMode, GameType, PokerAction, PokerPhase, getGameTypeFromRule } from "@playmate/shared-types";
import type {
  Game,
  Move,
  ChessMove,
  CreateGameRequest,
  JoinGameRequest,
  BoardState,
  ChessBoardState,
  PokerBoardState,
  PokerBettingLimit,
  PlayerColor,
  MoveData,
  RuleType,
  AIDifficulty,
  Position,
} from "@playmate/shared-types";
import { createLogger } from "../utils/logger";
import { AppError } from "../middleware/errorHandler";
import crypto from "crypto";
import { withTimeoutAndRetry } from "../utils/db-helpers";
import { redisService } from "./RedisService";
import { ethers } from "ethers";
import { CheckersEscrowV4Helper, GameState } from "../utils/contractHelpers";
import { getErrorMessage, getErrorProperties } from "../utils/errors";
import { serializeBigInts } from "../utils/serialization";

const logger = createLogger("GameService");

interface MoveResult {
  isValid: boolean;
  reason?: string;
  moveData?: MoveData;
  gameEnded?: boolean;
  winner?: string;
  nextTurn?: PlayerColor;
  capturePosition?: Position | null;
}

// Extended result returned by validateAndComputeMove — carries internal context
// needed by persistMove so the handler doesn't need a second lookup.
interface OptimisticMoveResult extends MoveResult {
  gameMode?: GameMode;
  _playerColor?: PlayerColor;
  _outcome?: any;
  _previousCacheEntry?: { game: any; cachedAt: number } | null;
}

// Track game engine usage for memory management
interface EngineEntry {
  engine: GameEngine | ChessEngine | PokerEngine;
  lastAccessed: number;
  gameType: GameType;
}

// Lightweight in-process cache for hot game state used during move validation.
// Avoids a DB SELECT on every move for active competitive games.
// Entries are evicted on game end, forfeit, or after the TTL expires.
interface HotGameEntry {
  game: any; // raw DB row
  cachedAt: number;
  lastMoveAt?: number;       // timestamp of the most recent move — used for bot latency detection
  fastMoveStreak?: number;   // consecutive sub-threshold moves — triggers bot flag at threshold
}

export class GameService {
  private gameEngines: Map<string, EngineEntry> = new Map();
  private hasEnsuredFreePlayColumns = false;
  private ensuringFreePlaySchema: Promise<void> | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  // Per-game mutex to serialize move processing — prevents the race condition where
  // concurrent validateAndComputeMove calls read optimistic hot cache state that may
  // be reverted by a failing persistMove.
  private moveLocks: Map<string, Promise<void>> = new Map();
  private readonly MOVE_LOCK_TIMEOUT_MS = 15_000;

  async withMoveLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.moveLocks.get(gameId) ?? Promise.resolve();
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Move lock timeout for game ${gameId}`)), this.MOVE_LOCK_TIMEOUT_MS)
    );
    const next = prev.then(() => Promise.race([fn(), timeout]));
    this.moveLocks.set(
      gameId,
      next.then(() => {}, () => {})
    );
    return next;
  }

  // In-process hot cache: game state for active competitive games
  private hotGameCache: Map<string, HotGameEntry> = new Map();
  private readonly HOT_GAME_CACHE_TTL = 120_000; // 2 min — active games are continuously updated
  private readonly HOT_GAME_CACHE_MAX_SIZE = 500; // cap to prevent unbounded memory growth

  // Bot detection: minimum time (ms) between consecutive competitive moves.
  // Even the fastest human players need ~300ms to perceive the board and respond.
  // Consecutive violations accumulate; at threshold the game is flagged for review.
  private readonly MIN_HUMAN_LATENCY_MS = 300;
  private readonly BOT_FAST_MOVE_THRESHOLD = 3; // flag after this many consecutive sub-threshold moves

  // Memory management configuration — see config/constants.ts for tuning

  constructor() {
    // Start periodic cleanup to prevent memory leaks
    this.startEngineCleanup();
  }

  /**
   * Start periodic cleanup of idle game engines to prevent memory leaks
   */
  private startEngineCleanup(): void {
    // Clean up idle engines every minute for aggressive memory management
    this.cleanupInterval = setInterval(() => {
      this.cleanupIdleEngines();
    }, ENGINE_CLEANUP_INTERVAL_MS);

    // Ensure cleanup stops on process termination (SIGTERM fires on Heroku/Railway/Docker; beforeExit does not)
    const stopCleanup = () => {
      if (this.cleanupInterval) {
        clearInterval(this.cleanupInterval);
        this.cleanupInterval = null;
      }
    };
    process.once('SIGTERM', stopCleanup);
    process.once('SIGINT', stopCleanup);
  }

  /**
   * Clean up game engines that haven't been used recently
   * Prevents memory leaks from accumulating engine instances
   */
  private cleanupIdleEngines(): void {
    const now = Date.now();
    const beforeCount = this.gameEngines.size;
    let removedCount = 0;

    // Remove engines idle for more than 2 minutes (aggressive cleanup)
    for (const [gameId, entry] of this.gameEngines.entries()) {
      const idleTime = now - entry.lastAccessed;
      if (idleTime > ENGINE_IDLE_TIMEOUT_MS) {
        this.gameEngines.delete(gameId);
        removedCount++;
      }
    }

    // Aggressive cleanup if we have too many engines (LRU eviction)
    if (this.gameEngines.size > MAX_ENGINES_IN_MEMORY) {
      const sortedEntries = Array.from(this.gameEngines.entries())
        .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);

      const toRemove = this.gameEngines.size - MAX_ENGINES_IN_MEMORY;
      for (let i = 0; i < toRemove; i++) {
        this.gameEngines.delete(sortedEntries[i][0]);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      logger.info(`🧹 Cleaned up ${removedCount} idle game engines (${beforeCount} -> ${this.gameEngines.size})`);
    }

    // Always log memory usage to track patterns
    const memUsage = process.memoryUsage();
    // Use v8.getHeapStatistics() for accurate limit if available, otherwise fallback to 1GB or configured limit
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;

    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);
    const heapLimitMB = Math.round(heapLimit / 1024 / 1024);

    // Calculate percentage against the ACTUAL limit, not the current allocated heap
    const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);

    logger.info(`💾 Memory: ${heapUsedMB}MB / ${heapLimitMB}MB (${heapPercentage}%) [Allocated: ${heapTotalMB}MB] | Engines: ${this.gameEngines.size}`);

    // WARNING: If heap usage is above 75% of the LIMIT, trigger aggressive cleanup (reduced from 85%)
    if (heapPercentage > 75) {
      logger.warn(`⚠️ HIGH MEMORY USAGE (${heapPercentage}%) - Triggering aggressive cleanup`);

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        logger.info('🗑️ Forced garbage collection');
      }

      // Remove 50% of engines immediately (LRU eviction)
      const toRemove = Math.ceil(this.gameEngines.size / 2);
      if (toRemove > 0) {
        const sortedEntries = Array.from(this.gameEngines.entries())
          .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);

        for (let i = 0; i < toRemove; i++) {
          this.gameEngines.delete(sortedEntries[i][0]);
        }

        logger.warn(`🚨 Emergency cleanup: Removed ${toRemove} engines due to memory pressure`);
      }
    }
  }

  // DEPRECATED: checkGameExistsOnChain and generateUniqueContractGameId methods removed
  // V4 contract uses nonce-based game IDs, so these methods are no longer needed

  /**
   * Get or create a game engine with proper caching and memory management
   */
  /**
   * Create a new game engine instance
   */
  private createEngine(ruleType: RuleType): GameEngine | ChessEngine | PokerEngine {
    const gameType = getGameTypeFromRule(ruleType);
    if (gameType === GameType.CHESS) {
      return new ChessEngine();
    } else if (gameType === GameType.POKER) {
      return new PokerEngine();
    } else {
      const ruleConfig = getRuleConfig(ruleType);
      return new GameEngine(ruleConfig);
    }
  }

  /**
   * Get or create a game engine with proper caching and memory management
   */
  private getOrCreateEngine(gameId: string, ruleType: RuleType, gameMode: GameMode = GameMode.COMPETITIVE): GameEngine | ChessEngine | PokerEngine {
    // Engine instances are stateless — they receive board state as a parameter on each
    // call and do not store game state internally.  Caching them for competitive games
    // avoids the allocation cost on every move while the existing LRU cap
    // (MAX_ENGINES_IN_MEMORY) and idle-cleanup interval keep memory bounded.
    const entry = this.gameEngines.get(gameId);

    if (entry) {
      // Update last accessed time
      entry.lastAccessed = Date.now();
      return entry.engine;
    }

    // Enforce strict memory limit BEFORE creating new cached engine
    if (this.gameEngines.size >= MAX_ENGINES_IN_MEMORY) {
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

  private isPokerRuleType(ruleType: RuleType): boolean {
    return getGameTypeFromRule(ruleType) === GameType.POKER;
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
      status: dbGame.status as Game['status'],
      player1_id: dbGame.player1_id,
      player2_id: dbGame.player2_id,
      winner_id: dbGame.winner_id,
      current_turn: dbGame.current_turn as Game['current_turn'],
      board_state: serializeBigInts(dbGame.board_state) as Game['board_state'],
      active_capture_position: (dbGame.active_capture_position as Position) || null,
      must_continue_capture: dbGame.must_continue_capture === 1,
      contract_game_id: dbGame.contract_game_id,
      invite_code: dbGame.invite_code,
      matchmaking_type: dbGame.matchmaking_type as Game['matchmaking_type'],
      game_mode: (dbGame.game_mode || "competitive") as GameMode,
      ai_difficulty: (dbGame.ai_difficulty || null) as AIDifficulty | null,
      paused_by: dbGame.paused_by,
      paused_at: dbGame.paused_at,
      draw_offered_by: dbGame.draw_offered_by,
      draw_offered_at: dbGame.draw_offered_at,
      created_at: dbGame.created_at,
      started_at: dbGame.started_at,
      ended_at: dbGame.ended_at,
      chess_end_reason: (dbGame as any).chess_end_reason ?? null,
      last_move: (dbGame as any).last_move ?? null,
    };
  }

  /**
   * Fetch wallet addresses for both players in a single query.
   * Used to enrich socket event payloads so the frontend can resolve
   * playerColor without a round-trip HTTP fallback.
   */
  async getPlayerWalletAddresses(
    player1Id: string,
    player2Id: string | null
  ): Promise<{ player1_wallet_address: string | null; player2_wallet_address: string | null }> {
    const ids = player2Id ? [player1Id, player2Id] : [player1Id];
    const rows = await db
      .select({ id: users.id, wallet_address: users.wallet_address })
      .from(users)
      .where(inArray(users.id, ids));
    const walletMap = new Map(rows.map(r => [r.id, r.wallet_address]));
    return {
      player1_wallet_address: walletMap.get(player1Id) ?? null,
      player2_wallet_address: player2Id ? (walletMap.get(player2Id) ?? null) : null,
    };
  }

  /**
   * Convert database move record to MoveData interface
   */
  private toMoveData(dbMove: DBMove, nextTurn: PlayerColor, capturePosition: Position | null): MoveData {
    return {
      id: dbMove.id,
      game_id: dbMove.game_id,
      move_sequence: dbMove.move_sequence,
      player_color: dbMove.player_color as PlayerColor,
      move: serializeBigInts(dbMove.move_data) as Move,
      board_state_after: serializeBigInts(dbMove.board_state_after) as BoardState,
      timestamp: dbMove.timestamp,
      current_turn: nextTurn,
      active_capture_position: capturePosition,
    };
  }

  /** Compute whose turn is next, accounting for checkers multi-capture continuation. */
  private computeNextTurn(outcome: any, playerColor: PlayerColor): PlayerColor {
    return (outcome.capturesAvailable
      ? playerColor
      : playerColor === "red" ? "black" : "red") as PlayerColor;
  }

  /**
   * Build a MoveData object optimistically — before the DB write completes.
   * The id and move_sequence fields use placeholder values because the frontend
   * does not rely on them for gameplay (it maintains its own sequence counter).
   */
  private buildOptimisticMoveData(
    gameId: string,
    move: Move,
    playerColor: PlayerColor,
    outcome: any,
    nextTurn: PlayerColor,
    capturePosition: Position | null
  ): MoveData {
    return {
      id: crypto.randomUUID(),
      game_id: gameId,
      move_sequence: 0, // frontend uses prev.moveSequence + 1
      player_color: playerColor,
      move,
      board_state_after: outcome.newBoardState as BoardState,
      timestamp: new Date(),
      current_turn: nextTurn,
      active_capture_position: capturePosition,
    };
  }

  /**
   * Phase 1 — validate and compute move outcome in memory.
   *
   * Reads game state from the hot cache (O(1), zero DB I/O for warm cache),
   * runs the engine to validate legality and compute the new board state, then
   * updates the hot cache optimistically so any immediately-following request
   * already sees the post-move state.  Returns a fully-populated
   * OptimisticMoveResult so the caller can broadcast move_made before
   * hitting the database.
   */
  async validateAndComputeMove(
    gameId: string,
    userId: string,
    move: Move
  ): Promise<OptimisticMoveResult> {
    try {
      const game = await this.fetchGameForMove(gameId);
      if (!game) return { isValid: false, reason: "Game not found" };

      const validation = this.validateMoveContext(game, userId);
      if (!validation.isValid) return validation;

      // Bot-speed detection: check elapsed time since the previous move for competitive games.
      // Free-play is exempt because AI responses can be near-instant.
      if (game.game_mode === "competitive") {
        const cacheEntry = this.hotGameCache.get(gameId);
        const now = Date.now();
        if (cacheEntry?.lastMoveAt !== undefined) {
          const elapsed = now - cacheEntry.lastMoveAt;
          if (elapsed < this.MIN_HUMAN_LATENCY_MS) {
            const streak = (cacheEntry.fastMoveStreak ?? 0) + 1;
            cacheEntry.fastMoveStreak = streak;
            logger.warn(`Bot-speed move detected`, { gameId, userId, elapsedMs: elapsed, streak });
            if (streak >= this.BOT_FAST_MOVE_THRESHOLD) {
              // Emit a structured warning that monitoring systems can alert on.
              // We do NOT auto-forfeit here — that decision belongs to a human admin.
              logger.error(`SUSPECTED_BOT: game ${gameId} user ${userId} made ${streak} consecutive sub-${this.MIN_HUMAN_LATENCY_MS}ms moves`);
            }
          } else {
            cacheEntry.fastMoveStreak = 0;
          }
        }
      }

      const playerColor = validation.playerColor!;
      const engine = this.getOrCreateEngine(gameId, game.rule_type as RuleType, game.game_mode as GameMode);
      const isChess = this.isChessRuleType(game.rule_type as RuleType);

      const outcome = this.calculateMoveOutcome(game, engine, move, playerColor, isChess);
      if (!outcome.isValid) return { isValid: false, reason: outcome.reason };

      // Bot-cheat mitigation: for checkers moves with captures, independently derive
      // the available capture sequences from the engine and verify the client's
      // capture count satisfies mandatory-maximum-capture rules.  The engine's
      // getAvailableCaptures already filters to longest sequences when that rule
      // applies, so simply comparing counts is sufficient.
      if (!isChess && move.captures && move.captures.length > 0) {
        const boardState = game.board_state as BoardState;
        const checkersEngine = engine as GameEngine;
        const ruleConfig = checkersEngine.getRuleConfig();
        if (ruleConfig.mandatoryMaximumCapture) {
          const validSequences = checkersEngine.getAvailableCapturesFromPosition(boardState, move.from);
          if (validSequences.length > 0) {
            const maxCaptures = Math.max(...validSequences.map((s: any) => s.captures?.length ?? 0));
            if ((move.captures.length) < maxCaptures) {
              logger.warn(`Mandatory-maximum-capture violation`, {
                gameId,
                userId,
                provided: move.captures.length,
                required: maxCaptures,
              });
              return { isValid: false, reason: "Must take the maximum available captures" };
            }
          }
        }
      }

      const nextTurn = this.computeNextTurn(outcome, playerColor);
      const capturePosition = (outcome.capturePosition as Position | null | undefined) ?? null;

      // Detect game end for checkers (chess sets outcome.gameEnded inside the engine call)
      let gameEnded = outcome.gameEnded ?? false;
      let winnerId = outcome.winnerId as string | undefined;
      if (!isChess && !outcome.capturesAvailable) {
        const checkersEngine = engine as GameEngine;
        const gameResult = checkersEngine.checkGameEnd(outcome.newBoardState as BoardState, nextTurn);
        if (gameResult.winner || gameResult.isDraw) {
          gameEnded = true;
          winnerId = gameResult.winner
            ? gameResult.winner === "red" ? game.player1_id : game.player2_id
            : undefined;
        }
      }

      // Snapshot the current hot-cache entry so persistMove can revert on failure
      const previousCacheEntry = this.hotGameCache.get(gameId) ?? null;

      // Update hot cache optimistically — next move validation sees the post-move state
      // immediately, even before the DB write lands.
      if (this.hotGameCache.size >= this.HOT_GAME_CACHE_MAX_SIZE && !this.hotGameCache.has(gameId)) {
        const oldestKey = this.hotGameCache.keys().next().value;
        if (oldestKey) this.hotGameCache.delete(oldestKey);
      }
      this.hotGameCache.set(gameId, {
        game: {
          ...(previousCacheEntry?.game ?? game),
          board_state: outcome.newBoardState,
          current_turn: nextTurn,
          active_capture_position: capturePosition,
          must_continue_capture: outcome.capturesAvailable ? 1 : 0,
        },
        cachedAt: Date.now(),
        lastMoveAt: Date.now(),
        fastMoveStreak: previousCacheEntry?.fastMoveStreak ?? 0,
      });

      const moveData = this.buildOptimisticMoveData(gameId, move, playerColor, outcome, nextTurn, capturePosition);

      return {
        isValid: true,
        moveData,
        gameEnded,
        winner: winnerId,
        nextTurn,
        capturePosition,
        gameMode: game.game_mode as GameMode,
        _playerColor: playerColor,
        _outcome: outcome,
        _previousCacheEntry: previousCacheEntry,
      };
    } catch (error) {
      logger.error("Error validating move:", error);
      return { isValid: false, reason: "An error occurred while validating the move" };
    }
  }

  /**
   * Phase 2 — persist the move to the database asynchronously.
   *
   * Should be called after broadcasting move_made to the room.  On failure the
   * hot cache is reverted to its pre-move snapshot so subsequent validation
   * sees the correct authoritative state, and the error is re-thrown so the
   * caller can emit move_failed to both clients.
   */
  async persistMove(
    gameId: string,
    move: Move,
    result: OptimisticMoveResult
  ): Promise<void> {
    try {
      await this.executeMoveTransaction(gameId, move, result._playerColor!, result._outcome!);
      // executeMoveTransaction already re-writes the hot cache with the committed
      // state, so no additional cache work is needed here.
      redisService.invalidateGame(gameId).catch((err) =>
        logger.warn("Failed to invalidate game cache after move:", err)
      );
    } catch (error) {
      // Revert the optimistic hot-cache update so the game can be replayed correctly
      if (result._previousCacheEntry) {
        this.hotGameCache.set(gameId, result._previousCacheEntry);
      } else {
        this.hotGameCache.delete(gameId);
      }
      throw error;
    }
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
              AND column_name IN ('game_mode', 'ai_difficulty', 'max_players', 'poker_phase', 'betting_limit', 'community_cards', 'side_pots')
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
        const missingPokerColumns = !columnNames.has("max_players");

        if (!missingGameMode && !missingAIDifficulty && !missingPokerColumns) {
          this.hasEnsuredFreePlayColumns = true;
          return;
        }

        logger.warn("Detected missing columns - applying fallback migration", {
          missingGameMode,
          missingAIDifficulty,
          missingPokerColumns,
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

        if (missingPokerColumns) {
          await db.execute(
            sql.raw(`DO ${dollar} BEGIN
              ALTER TYPE "game_type" ADD VALUE IF NOT EXISTS 'poker';
            EXCEPTION
              WHEN duplicate_object THEN null;
            END ${dollar};`)
          );

          await db.execute(
            sql.raw(`DO ${dollar} BEGIN
              ALTER TYPE "rule_type" ADD VALUE IF NOT EXISTS 'texas_holdem';
              ALTER TYPE "rule_type" ADD VALUE IF NOT EXISTS 'omaha';
              ALTER TYPE "rule_type" ADD VALUE IF NOT EXISTS 'seven_card_stud';
            EXCEPTION
              WHEN duplicate_object THEN null;
            END ${dollar};`)
          );

          await db.execute(
            sql.raw(`DO ${dollar} BEGIN
              CREATE TYPE "poker_phase" AS ENUM('waiting', 'pre_flop', 'flop', 'turn', 'river', 'showdown');
            EXCEPTION
              WHEN duplicate_object THEN null;
            END ${dollar};`)
          );

          await db.execute(
            sql.raw(`DO ${dollar} BEGIN
              CREATE TYPE "poker_betting_limit" AS ENUM('no_limit', 'pot_limit', 'fixed_limit');
            EXCEPTION
              WHEN duplicate_object THEN null;
            END ${dollar};`)
          );

          await db.execute(
            sql.raw(`ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "max_players" integer;`)
          );
          await db.execute(
            sql.raw(`ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "poker_phase" "poker_phase";`)
          );
          await db.execute(
            sql.raw(`ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "betting_limit" "poker_betting_limit";`)
          );
          await db.execute(
            sql.raw(`ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "community_cards" jsonb;`)
          );
          await db.execute(
            sql.raw(`ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "side_pots" jsonb;`)
          );

          await db.execute(
            sql.raw(`CREATE TABLE IF NOT EXISTS "game_players" (
              "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              "game_id" uuid NOT NULL REFERENCES "games"("id") ON DELETE CASCADE,
              "user_id" uuid NOT NULL REFERENCES "users"("id"),
              "wallet_address" varchar(42) NOT NULL,
              "seat_index" integer NOT NULL,
              "has_deposited" boolean NOT NULL DEFAULT FALSE,
              "has_folded" boolean NOT NULL DEFAULT FALSE,
              "is_all_in" boolean NOT NULL DEFAULT FALSE,
              "stack" bigint NOT NULL DEFAULT 0,
              "total_bet" bigint NOT NULL DEFAULT 0,
              "joined_at" timestamptz NOT NULL DEFAULT NOW(),
              UNIQUE ("game_id", "user_id"),
              UNIQUE ("game_id", "seat_index")
            );`)
          );

          await db.execute(
            sql.raw(`CREATE INDEX IF NOT EXISTS "game_players_game_id_idx" ON "game_players"("game_id");`)
          );
          await db.execute(
            sql.raw(`CREATE INDEX IF NOT EXISTS "game_players_user_id_idx" ON "game_players"("user_id");`)
          );

          await db.execute(
            sql.raw(`DO ${dollar} BEGIN
              CREATE TYPE "poker_action_type" AS ENUM('fold', 'check', 'call', 'raise', 'all_in');
            EXCEPTION
              WHEN duplicate_object THEN null;
            END ${dollar};`)
          );

          await db.execute(
            sql.raw(`CREATE TABLE IF NOT EXISTS "poker_actions" (
              "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              "game_id" uuid NOT NULL REFERENCES "games"("id") ON DELETE CASCADE,
              "user_id" uuid NOT NULL REFERENCES "users"("id"),
              "phase" "poker_phase" NOT NULL,
              "action" "poker_action_type" NOT NULL,
              "amount" bigint,
              "sequence" integer NOT NULL,
              "created_at" timestamptz NOT NULL DEFAULT NOW()
            );`)
          );

          await db.execute(
            sql.raw(`CREATE INDEX IF NOT EXISTS "poker_actions_game_id_idx" ON "poker_actions"("game_id");`)
          );
          await db.execute(
            sql.raw(`CREATE INDEX IF NOT EXISTS "poker_actions_game_id_sequence_idx" ON "poker_actions"("game_id","sequence");`)
          );
        }

        this.hasEnsuredFreePlayColumns = true;
        logger.info("Successfully ensured all columns exist");
      } catch (error: unknown) {
        logger.error("Failed to ensure columns", getErrorProperties(error));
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
    if (!error || typeof error !== 'object') return false;
    const code = 'code' in error ? error.code : undefined;
    const message = String('message' in error ? error.message : "").toLowerCase();

    const schemaColumns = [
      "game_mode", "ai_difficulty",
      "max_players", "poker_phase", "betting_limit", "community_cards", "side_pots",
    ];

    if (code === "42703" || code === "42704") {
      if (schemaColumns.some(col => message.includes(col))) {
        return true;
      }
    }

    if (message.includes("does not exist")) {
      if (schemaColumns.some(col => message.includes(col))) {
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
        } catch (schemaError: unknown) {
          logger.warn("Unable to verify free play columns before game creation", getErrorProperties(schemaError));
        }
      }

      logger.info(`Creating game for user ${userId}`, { data });

      // Determine game mode before engine initialization (needed by poker)
      const gameMode = data.game_mode || "competitive";
      const isFreePlay = gameMode === "free_play";

      // Determine game type and create appropriate engine
      const gameType = getGameTypeFromRule(data.rule_type);
      let engine: GameEngine | ChessEngine | PokerEngine;
      let initialBoard: BoardState | ChessBoardState | PokerBoardState;

      if (gameType === GameType.CHESS) {
        engine = new ChessEngine();
        initialBoard = engine.initializeGame();
      } else if (gameType === GameType.POKER) {
        const pokerEngine = new PokerEngine();
        const bettingLimit = (data.betting_limit as PokerBettingLimit | undefined) ?? ('no_limit' as PokerBettingLimit);

        if (isFreePlay) {
          // Practice mode: use PokerEngine to initialize a full table
          // with human + AI player, proper cards, blinds, and seating.
          const defaultStack = "1000000000"; // $1000 play money (6 decimal places)
          const seed = Date.now() + Math.floor(Math.random() * 10000);
          initialBoard = pokerEngine.initializeGame(
            [userId, "ai"],
            defaultStack,
            bettingLimit,
            data.rule_type,
            seed,
          ) satisfies PokerBoardState;
          engine = pokerEngine;
        } else {
          // Competitive mode: game starts in 'waiting' phase — the engine
          // is initialized when the second player joins on-chain.
          engine = pokerEngine;
          initialBoard = {
            phase: PokerPhase.WAITING,
            rule_type: data.rule_type,
            community_cards: [],
            pot: '0',
            side_pots: [],
            current_bet: '0',
            players: [{
              player_id: userId,
              seat_index: 0,
              stack: data.stake ?? '0',
              bet: '0',
              has_folded: false,
              is_all_in: false,
              has_acted: false,
            }],
            dealer_seat: 0,
            small_blind_seat: 0,
            big_blind_seat: 1,
            small_blind: '0',
            big_blind: '0',
            active_seat: -1,
            betting_limit: bettingLimit,
          } satisfies PokerBoardState;
        }
      } else {
        const ruleConfig = getRuleConfig(data.rule_type);
        engine = new GameEngine(ruleConfig);
        initialBoard = engine.initializeGame();
      }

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

      // Contract game ID handling for V4 (nonce-based)
      // For competitive games, contract_game_id will be set after on-chain creation
      // The contract auto-generates IDs, so we don't pre-generate them
      let contractGameId: string | null = null;
      if (data.contract_game_id) {
        // If provided (e.g., from game_created_on_chain event), use it
        contractGameId = data.contract_game_id;
      }
      // For new games without contract_game_id, it will be null initially
      // Frontend will update it via game_created_on_chain socket event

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
          ...(gameType === GameType.POKER ? {
            max_players: data.max_players ?? null,
            poker_phase: PokerPhase.WAITING,
            betting_limit: (data.betting_limit as PokerBettingLimit | undefined) ?? null,
            community_cards: [],
            side_pots: [],
          } : {}),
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
          getErrorProperties(error)
        );

        try {
          await this.ensureFreePlaySchema();
          return this.createGameInternal(userId, data, false);
        } catch (schemaError: unknown) {
          logger.error("Automatic remediation for free play schema failed", getErrorProperties(schemaError));
        }
      }

      logger.error("Error creating game:", {
        ...getErrorProperties(error),
        userId,
        data,
      });
      throw new AppError(500, `Failed to create game: ${getErrorMessage(error)}`);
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
        // Join by game ID with retry
        [game] = await withTimeoutAndRetry(
          async () =>
            db
              .select()
              .from(games)
              .where(eq(games.id, data.game_id!)),
          5000,
          { maxAttempts: 3 },
          "Join game by ID"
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
          "Join game by invite code"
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
        "Update game with player2"
      );

      // Initialize game engine if not exists - use helper for proper memory management
      if (!this.gameEngines.has(game.id)) {
        this.getOrCreateEngine(game.id, game.rule_type as RuleType, game.game_mode as GameMode);
      }

      logger.info(`Player ${userId} joined game ${game.id}`);

      // Fire-and-forget cache invalidation — DB is source of truth; doesn't block join path
      redisService.invalidateGameRelated(game.id).catch((err) =>
        logger.warn("Failed to invalidate cache after joinGame:", err)
      );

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
      "Start game"
    );

    // Fire-and-forget cache invalidation — doesn't block the match-start critical path
    redisService.invalidateGameRelated(gameId).catch((err) =>
      logger.warn("Failed to invalidate cache after startGame:", err)
    );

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
      const game = await this.fetchGameForMove(gameId);
      if (!game) return { isValid: false, reason: "Game not found" };

      const validation = this.validateMoveContext(game, userId);
      if (!validation.isValid) return validation;

      const playerColor = validation.playerColor!;
      const engine = this.getOrCreateEngine(gameId, game.rule_type as RuleType, game.game_mode as GameMode);
      const isChess = this.isChessRuleType(game.rule_type as RuleType);

      const moveOutcome = this.calculateMoveOutcome(game, engine, move, playerColor, isChess);
      if (!moveOutcome.isValid) return moveOutcome;

      const result = await this.executeMoveTransaction(gameId, move, playerColor, moveOutcome);

      return this.finalizeMove(game, engine, playerColor, isChess, moveOutcome, result.savedMove, result.nextTurn);
    } catch (error) {
      logger.error("Error making move:", error);
      return {
        isValid: false,
        reason: "An error occurred while processing the move",
      };
    }
  }

  /**
   * Process a poker action (fold/check/call/raise/all-in).
   * Returns the updated board state and any game-end result.
   */
  async makePokerAction(
    gameId: string,
    userId: string,
    actionData: { action: string; amount?: string }
  ): Promise<{
    isValid: boolean;
    reason?: string;
    newBoardState?: PokerBoardState;
    phaseChanged?: boolean;
    gameEnded?: boolean;
    gameResult?: { isGameOver: boolean; winners: { player_id: string; amount: string }[]; reason: string };
  }> {
    try {
      const game = await this.fetchGameForMove(gameId);
      if (!game) return { isValid: false, reason: "Game not found" };
      if (game.status !== "playing") return { isValid: false, reason: "Game is not in playing state" };
      if (!this.isPokerRuleType(game.rule_type as RuleType)) {
        return { isValid: false, reason: "Not a poker game" };
      }

      const board = game.board_state as PokerBoardState;
      const activeSeat = board.active_seat;
      if (activeSeat < 0) return { isValid: false, reason: "No active seat" };

      const activePlayer = board.players[activeSeat];
      if (!activePlayer || activePlayer.player_id !== userId) {
        return { isValid: false, reason: "Not your turn" };
      }

      const engine = new PokerEngine();
      const action = actionData.action as PokerAction;
      const result = engine.applyActionWithContinuation(board, action, activeSeat, actionData.amount);

      if (!result.success) return { isValid: false, reason: result.error };

      const newBoard = result.newBoardState;

      await withTimeoutAndRetry(
        async () =>
          db
            .update(games)
            .set({ board_state: newBoard as unknown })
            .where(eq(games.id, gameId)),
        5000,
        { maxAttempts: 2 },
        "Save poker action"
      );

      const cached = this.hotGameCache.get(gameId);
      if (cached) {
        this.hotGameCache.set(gameId, {
          game: { ...cached.game, board_state: newBoard },
          cachedAt: Date.now(),
        });
      }

      redisService.invalidateGame(gameId).catch(() => {});

      return {
        isValid: true,
        newBoardState: newBoard,
        phaseChanged: result.phaseChanged,
        gameEnded: result.gameEnded,
        gameResult: result.gameResult,
      };
    } catch (error) {
      logger.error("Error processing poker action:", error);
      return { isValid: false, reason: "An error occurred while processing the poker action" };
    }
  }

  private async fetchGameForMove(gameId: string) {
    // Serve from hot cache when available — eliminates the DB read round-trip for
    // every move in an active competitive game.
    const cached = this.hotGameCache.get(gameId);
    if (cached && Date.now() - cached.cachedAt < this.HOT_GAME_CACHE_TTL) {
      return cached.game;
    }

    const [game] = await withTimeoutAndRetry(
      async () => db.select().from(games).where(eq(games.id, gameId)),
      1500, // Fail fast on cache miss — hot cache should serve most requests
      { maxAttempts: 2 },
      "Get game for move"
    );

    if (game) {
      // Enforce size cap: evict the oldest entry (Map preserves insertion order)
      if (this.hotGameCache.size >= this.HOT_GAME_CACHE_MAX_SIZE) {
        const oldestKey = this.hotGameCache.keys().next().value;
        if (oldestKey) this.hotGameCache.delete(oldestKey);
      }
      this.hotGameCache.set(gameId, { game, cachedAt: Date.now() });
    }
    return game;
  }

  /**
   * Synchronous hot-cache lookup — O(1), zero I/O.
   *
   * Use this when you need basic game metadata immediately after processing a
   * player's move (e.g. to decide AI priority before enqueueing).  The hot
   * cache is always warm at that point because executeMoveTransaction writes it.
   * Returns null on cache miss so callers can fall back to getGame().
   */
  getGameFast(gameId: string): any | null {
    const cached = this.hotGameCache.get(gameId);
    if (cached && Date.now() - cached.cachedAt < this.HOT_GAME_CACHE_TTL) {
      return cached.game;
    }
    return null;
  }

  /** Evict a game from the hot cache (on end, forfeit, pause, or external mutation). */
  private evictHotGameCache(gameId: string): void {
    this.hotGameCache.delete(gameId);
  }

  private validateMoveContext(game: any, userId: string): { isValid: boolean; reason?: string; playerColor?: PlayerColor } {
    if (game.status !== "playing") {
      return { isValid: false, reason: "Game is not in playing state" };
    }

    let playerColor: PlayerColor;
    if (game.player1_id === userId) {
      playerColor = "red" as PlayerColor;
    } else if (game.player2_id === userId) {
      playerColor = "black" as PlayerColor;
    } else {
      return { isValid: false, reason: "User is not a player in this game" };
    }

    if (game.current_turn !== playerColor) {
      return { isValid: false, reason: "Not your turn" };
    }

    return { isValid: true, playerColor };
  }

  private calculateMoveOutcome(
    game: any,
    engine: GameEngine | ChessEngine | PokerEngine,
    move: Move,
    playerColor: PlayerColor,
    isChess: boolean
  ): {
    isValid: boolean; 
    reason?: string; 
    newBoardState?: BoardState | ChessBoardState; 
    capturesAvailable?: boolean; 
    capturePosition?: Position | null; 
    gameEnded?: boolean; 
    winnerId?: string;
  } {
    const boardState = game.board_state as BoardState | ChessBoardState;
    const activeCapturePosition = game.active_capture_position as Position | null;

    if (isChess) {
      const chessEngine = engine as ChessEngine;
      const result = chessEngine.applyMoveWithContinuation(
        boardState as ChessBoardState, 
        move, 
        playerColor, 
        activeCapturePosition
      );
      
      if (!result.success) return { isValid: false, reason: result.error };
      
      let winnerId: string | undefined;
      if (result.gameResult?.isGameOver && result.gameResult.winner) {
        winnerId = result.gameResult.winner === "red" ? game.player1_id : game.player2_id;
      }
      return { 
        isValid: true, 
        newBoardState: result.newBoardState, 
        gameEnded: result.gameResult?.isGameOver, 
        winnerId 
      };
    } else {
      const checkersEngine = engine as GameEngine;
      const result = checkersEngine.applyMoveWithContinuation(
        boardState as BoardState, 
        move, 
        playerColor, 
        activeCapturePosition
      );
      
      if (!result.isValid) return { isValid: false, reason: result.reason };
      
      return { 
        isValid: true, 
        newBoardState: result.newBoard, 
        capturesAvailable: result.capturesAvailable, 
        capturePosition: result.capturePosition 
      };
    }
  }

  private async executeMoveTransaction(
    gameId: string,
    move: Move,
    playerColor: PlayerColor,
    outcome: any
  ) {
    const nextTurn = (outcome.capturesAvailable ? playerColor : (playerColor === "red" ? "black" : "red")) as PlayerColor;

    const result = await withTimeoutAndRetry(
      async () =>
        db.transaction(async (tx) => {
          // Inline the move-sequence subquery — eliminates a separate SELECT round-trip
          // that previously added an extra DB hop before every move.
          const [savedMove] = await tx
            .insert(moves)
            .values({
              game_id: gameId,
              // Compute next sequence atomically inside the transaction
              move_sequence: sql<number>`COALESCE((SELECT MAX(${moves.move_sequence}) FROM ${moves} WHERE ${moves.game_id} = ${gameId}), 0) + 1`,
              player_color: playerColor,
              move_data: move as unknown,
              board_state_after: outcome.newBoardState as unknown,
            })
            .returning();

          await tx
            .update(games)
            .set({
              board_state: outcome.newBoardState as unknown,
              current_turn: nextTurn,
              active_capture_position: outcome.capturePosition as unknown,
              must_continue_capture: outcome.capturesAvailable ? 1 : 0,
            })
            .where(eq(games.id, gameId));

          return { savedMove, nextTurn };
        }),
      5000,
      { maxAttempts: 2 },
      "Save move transaction"
    );

    // Always update hot cache after a successful write — ensures the cache is always
    // warm for the next move regardless of whether there was a previous cache entry.
    const existing = this.hotGameCache.get(gameId);
    if (existing) {
      this.hotGameCache.set(gameId, {
        game: {
          ...existing.game,
          board_state: outcome.newBoardState,
          current_turn: nextTurn,
          active_capture_position: outcome.capturePosition ?? null,
          must_continue_capture: outcome.capturesAvailable ? 1 : 0,
        },
        cachedAt: Date.now(),
      });
    }

    return result;
  }

  private async finalizeMove(
    game: any,
    engine: any,
    playerColor: PlayerColor,
    isChess: boolean,
    outcome: any,
    savedMove: DBMove,
    nextTurn: PlayerColor
  ): Promise<MoveResult> {
    // Fire-and-forget: hot cache is already updated with the new board state above.
    // Redis staleness is bounded by its 15 s TTL — no need to block the move response.
    redisService.invalidateGame(game.id).catch((err) =>
      logger.warn("Failed to invalidate game cache after move:", err)
    );

    const capturePosition = (outcome.capturePosition as Position | null | undefined) ?? null;

    if (isChess && outcome.gameEnded) {
      return {
        isValid: true,
        moveData: this.toMoveData(savedMove, nextTurn, capturePosition),
        gameEnded: true,
        winner: outcome.winnerId,
        nextTurn,
        capturePosition,
      };
    }

    if (!isChess) {
      const checkersEngine = engine as GameEngine;
      const gameResult = checkersEngine.checkGameEnd(outcome.newBoardState as BoardState, nextTurn as PlayerColor);

      if (gameResult.winner || gameResult.isDraw) {
        return {
          isValid: true,
          moveData: this.toMoveData(savedMove, nextTurn, capturePosition),
          gameEnded: true,
          winner: gameResult.winner
            ? gameResult.winner === "red"
              ? game.player1_id
              : game.player2_id || undefined
            : undefined,
          nextTurn,
          capturePosition,
        };
      }
    }

    return {
      isValid: true,
      moveData: this.toMoveData(savedMove, nextTurn, capturePosition),
      gameEnded: false,
      nextTurn,
      capturePosition,
    };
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
            const platformFee = totalStakes * BigInt(5) / BigInt(1000); // 0.5% fee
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
            if (updatedGame.player2_id && updatedGame.player2_id !== updatedGame.player1_id) {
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
      "End game transaction"
    );

    // Clean up engine and hot game cache from memory
    this.removeEngine(gameId);
    this.evictHotGameCache(gameId);

    // Invalidate all caches related to this game (game, active games, and user stats)
    await redisService.invalidateGameRelated(gameId, game.player1_id, game.player2_id || undefined);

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
                eq(games.status, "playing")
              )
            )
          )
          .orderBy(desc(games.created_at))
          .limit(limit),
      10000, // Increased from 5s to 10s - can be called during reconnection storms
      { maxAttempts: 3 },
      "Get active competitive games"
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
      "Get game by ID"
    );

    const result = game ? this.toGame(game) : null;

    // Cache the result
    if (result) {
      await redisService.cacheGame(gameId, result);
    }

    return result;
  }

  /**
   * Look up a waiting game by invite code without joining it.
   * Used for collusion pre-checks before the join is committed.
   */
  async getGameByInviteCode(inviteCode: string): Promise<Game | null> {
    const [game] = await db
      .select()
      .from(games)
      .where(eq(games.invite_code, inviteCode));
    return game ? this.toGame(game) : null;
  }

  /**
   * Update contract game ID after on-chain creation
   */
  async updateContractGameId(gameId: string, contractGameId: string): Promise<Game> {
    logger.info(`Updating contract_game_id for game ${gameId}`, { contractGameId });

    await db
      .update(games)
      .set({ contract_game_id: contractGameId })
      .where(eq(games.id, gameId));

    // Invalidate cache
    await redisService.invalidateGame(gameId);

    // Fetch and return updated game
    const updatedGame = await this.getGame(gameId);
    if (!updatedGame) {
      throw new AppError(404, "Game not found after update");
    }

    return updatedGame;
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
      this.evictHotGameCache(gameId);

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
      this.evictHotGameCache(gameId);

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
        throw new AppError(400, "Draw offers are not available in practice mode");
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
        throw new AppError(400, "Draw acceptance is not available in practice mode");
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
      "Cancel game"
    );

    // Clean up engine from memory
    this.removeEngine(gameId);

    logger.info(`Game cancelled: ${gameId}`);

    return this.toGame(game);
  }

  /**
   * Make an AI move in a game.
   *
   * PERFORMANCE: Consolidated from 3–8 separate DB round-trips into a single
   * atomic transaction — eliminates the separate MAX(move_sequence) SELECT that
   * previously preceded every INSERT, and merges the UPDATE games into the same
   * transaction. Same COALESCE inline-sequence pattern used by executeMoveTransaction.
   */
  async makeAIMove(
    gameId: string,
    move: Move,
    aiColor: PlayerColor
  ): Promise<MoveResult> {
    try {
      // Use hot cache first to avoid a cold DB read on the AI's turn
      const cachedGame = this.hotGameCache.get(gameId);
      let game: any;

      if (cachedGame && Date.now() - cachedGame.cachedAt < this.HOT_GAME_CACHE_TTL) {
        game = cachedGame.game;
      } else {
        // Hot cache miss (rare — should be warm right after player's move).
        // Fail fast: 3 s, 1 attempt. A slow DB here blocks the entire AI response.
        const [dbGame] = await withTimeoutAndRetry(
          async () => db.select().from(games).where(eq(games.id, gameId)),
          3000,
          { maxAttempts: 1 },
          "Get game for AI move"
        );
        game = dbGame;
        if (game) {
          this.hotGameCache.set(gameId, { game, cachedAt: Date.now() });
        }
      }

      if (!game) return { isValid: false, reason: "Game not found" };
      if (game.status !== "playing") return { isValid: false, reason: "Game is not in playing state" };
      if (game.current_turn !== aiColor) return { isValid: false, reason: "Not AI's turn" };

      const engine = this.getOrCreateEngine(gameId, game.rule_type as RuleType, game.game_mode as GameMode);
      const isChess = this.isChessRuleType(game.rule_type as RuleType);

      // ── Compute new board state ──────────────────────────────────────────────
      let newBoardState: BoardState | ChessBoardState;
      let chessGameOver = false;
      let chessWinnerId: string | undefined;

      if (isChess) {
        const chessEngine = engine as ChessEngine;
        const result = chessEngine.applyMoveWithContinuation(
          game.board_state as ChessBoardState,
          move as ChessMove,
          aiColor,
          null
        );
        if (!result.success) return { isValid: false, reason: result.error || "Invalid chess move" };
        newBoardState = result.newBoardState;

        if (result.gameResult?.isGameOver) {
          chessGameOver = true;
          if (result.gameResult.winner) {
            chessWinnerId = result.gameResult.winner === "red"
              ? game.player1_id
              : game.player2_id || undefined;
          }
        }
      } else {
        const checkersEngine = engine as GameEngine;
        const next = checkersEngine.applyMove(game.board_state as BoardState, move, aiColor);
        if (!next) return { isValid: false, reason: "Invalid move" };
        newBoardState = next;
      }

      const nextTurn = (aiColor === "red" ? "black" : "red") as PlayerColor;

      // ── Check non-chess game end ─────────────────────────────────────────────
      let nonChessGameOver = false;
      let nonChessWinnerId: string | undefined;

      if (!isChess) {
        const checkersEngine = engine as GameEngine;
        const gameResult = checkersEngine.checkGameEnd(newBoardState as BoardState, nextTurn);
        if (gameResult.winner || gameResult.isDraw) {
          nonChessGameOver = true;
          if (gameResult.winner) {
            nonChessWinnerId = gameResult.winner === "red"
              ? game.player1_id
              : game.player2_id || undefined;
          }
        }
      }

      const gameOver = chessGameOver || nonChessGameOver;
      const winnerId = chessWinnerId ?? nonChessWinnerId;

      // ── Single atomic transaction: insert move + update game ─────────────────
      // Eliminates 2 extra round-trips vs the previous SELECT MAX + INSERT + UPDATE pattern.
      const { savedMove } = await withTimeoutAndRetry(
        async () =>
          db.transaction(async (tx) => {
            const [saved] = await tx
              .insert(moves)
              .values({
                game_id: gameId,
                // Inline COALESCE avoids a separate MAX(move_sequence) round-trip
                move_sequence: sql<number>`COALESCE((SELECT MAX(${moves.move_sequence}) FROM ${moves} WHERE ${moves.game_id} = ${gameId}), 0) + 1`,
                player_color: aiColor,
                move_data: move as any,
                board_state_after: newBoardState as any,
              })
              .returning();

            await tx
              .update(games)
              .set({
                board_state: newBoardState as any,
                current_turn: gameOver ? (game.current_turn as any) : (nextTurn as any),
                ...(gameOver ? { status: "completed", winner_id: winnerId ?? null } : {}),
              })
              .where(eq(games.id, gameId));

            return { savedMove: saved };
          }),
        // Fail fast: a single 5-second window is the maximum acceptable wait for an
        // AI move commit. Retrying a timed-out transaction risks duplicate writes and
        // extends player-perceived latency by up to 45 s (15 s × 3 old config).
        5000,
        { maxAttempts: 1 },
        "AI move transaction"
      );

      // Update hot cache with fresh state — always keep it warm
      this.hotGameCache.set(gameId, {
        game: {
          ...game,
          board_state: newBoardState,
          current_turn: gameOver ? game.current_turn : nextTurn,
          ...(gameOver ? { status: "completed", winner_id: winnerId ?? null } : {}),
        },
        cachedAt: Date.now(),
      });

      // Fire-and-forget: Redis invalidation is best-effort and must not block the emit.
      // The hot cache above is the source of truth for the next request.
      redisService.invalidateGame(gameId).catch(err =>
        logger.warn("Redis invalidation failed after AI move:", err)
      );

      // AI never produces continuation captures, so capturePosition is always null
      return {
        isValid: true,
        moveData: this.toMoveData(savedMove, nextTurn, null),
        gameEnded: gameOver,
        winner: winnerId,
        nextTurn,
        capturePosition: null,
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
  getGameEngine(gameId: string, ruleType: RuleType, gameMode: GameMode = GameMode.COMPETITIVE): GameEngine | ChessEngine | PokerEngine {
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

  /**
   * Get engine statistics for monitoring (1000+ player support)
   */
  public getEngineStats(): {
    cachedEngines: number;
    maxEngines: number;
    cleanupIntervalMs: number;
    idleTimeoutMs: number;
  } {
    return {
      cachedEngines: this.gameEngines.size,
      maxEngines: MAX_ENGINES_IN_MEMORY,
      cleanupIntervalMs: ENGINE_CLEANUP_INTERVAL_MS,
      idleTimeoutMs: ENGINE_IDLE_TIMEOUT_MS,
    };
  }
}
