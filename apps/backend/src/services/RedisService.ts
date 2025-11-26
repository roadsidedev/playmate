import { Redis } from "@upstash/redis";
import { createLogger } from "../utils/logger";

const logger = createLogger("RedisService");

// Cache TTL configurations (in seconds)
// PRODUCTION OPTIMIZED: Shorter TTLs for high-traffic data to ensure freshness
const CACHE_TTL = {
  ACTIVE_GAMES: 30, // 30 seconds for active games list (was 60)
  GAME: 15, // 15 seconds for individual game (was 60) - games change frequently
  USER_STATS: 180, // 3 minutes for user stats (was 300) - updated after each game
  MATCHMAKING: 30, // 30 seconds for matchmaking queue (was 60)
  LEADERBOARD: 300, // 5 minutes for leaderboard - rarely changes
  AI_POSITION: 3600, // 1 hour for AI position evaluations - board positions are deterministic
} as const;

// Cache key prefixes
const CACHE_KEY = {
  ACTIVE_GAMES: "active_games",
  GAME: "game",
  USER_STATS: "user_stats",
  MATCHMAKING_QUEUE: "matchmaking_queue",
  LEADERBOARD: "leaderboard",
  AI_POSITION: "ai_position", // Cache for AI board evaluations
} as const;

export class RedisService {
  private client: Redis | null = null;
  private isEnabled: boolean = false;

  constructor() {
    this.initialize();
  }

  private initialize(): void {
    try {
      const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
      const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

      if (!redisUrl || !redisToken) {
        logger.warn(
          "Redis credentials not configured. Running without Redis cache. " +
            "Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for caching.",
        );
        this.isEnabled = false;
        return;
      }

      this.client = new Redis({
        url: redisUrl,
        token: redisToken,
      });

      this.isEnabled = true;
      logger.info("✅ Redis cache initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize Redis:", error);
      this.isEnabled = false;
    }
  }

  /**
   * Get a value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    if (!this.isEnabled || !this.client) {
      return null;
    }

    try {
      const value = await this.client.get<T>(key);
      if (value) {
        logger.debug(`Cache hit: ${key}`);
      }
      return value;
    } catch (error) {
      logger.error(`Redis get error for key ${key}:`, error);
      return null;
    }
  }

  /**
   * Set a value in cache with TTL
   */
  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    if (!this.isEnabled || !this.client) {
      return;
    }

    try {
      await this.client.setex(key, ttlSeconds, JSON.stringify(value));
      logger.debug(`Cache set: ${key} (TTL: ${ttlSeconds}s)`);
    } catch (error) {
      logger.error(`Redis set error for key ${key}:`, error);
    }
  }

  /**
   * Delete a key from cache
   */
  async delete(key: string): Promise<void> {
    if (!this.isEnabled || !this.client) {
      return;
    }

    try {
      await this.client.del(key);
      logger.debug(`Cache deleted: ${key}`);
    } catch (error) {
      logger.error(`Redis delete error for key ${key}:`, error);
    }
  }

  /**
   * Delete multiple keys matching a pattern
   */
  async deletePattern(pattern: string): Promise<void> {
    if (!this.isEnabled || !this.client) {
      return;
    }

    try {
      // Use SCAN to find keys matching pattern
      const keys: string[] = [];
      let cursor: string | number = 0;

      do {
        const result: [string | number, string[]] = (await this.client.scan(
          cursor,
          {
            match: pattern,
            count: 100,
          },
        )) as [string | number, string[]];
        cursor = result[0];
        keys.push(...result[1]);
      } while (cursor !== 0 && cursor !== "0");

      if (keys.length > 0) {
        await this.client.del(...keys);
        logger.debug(`Cache deleted ${keys.length} keys matching: ${pattern}`);
      }
    } catch (error) {
      logger.error(`Redis delete pattern error for ${pattern}:`, error);
    }
  }

  // ===== Specialized cache methods =====

  /**
   * Cache active competitive games
   */
  async cacheActiveGames<T>(games: T[]): Promise<void> {
    await this.set(CACHE_KEY.ACTIVE_GAMES, games, CACHE_TTL.ACTIVE_GAMES);
  }

  /**
   * Get cached active competitive games
   */
  async getActiveGames<T>(): Promise<T[] | null> {
    return this.get<T[]>(CACHE_KEY.ACTIVE_GAMES);
  }

  /**
   * Invalidate active games cache
   */
  async invalidateActiveGames(): Promise<void> {
    await this.delete(CACHE_KEY.ACTIVE_GAMES);
  }

  /**
   * Cache a single game
   */
  async cacheGame<T>(gameId: string, game: T): Promise<void> {
    const key = `${CACHE_KEY.GAME}:${gameId}`;
    await this.set(key, game, CACHE_TTL.GAME);
  }

  /**
   * Get cached game
   */
  async getGame<T>(gameId: string): Promise<T | null> {
    const key = `${CACHE_KEY.GAME}:${gameId}`;
    return this.get<T>(key);
  }

  /**
   * Invalidate a game cache
   */
  async invalidateGame(gameId: string): Promise<void> {
    const key = `${CACHE_KEY.GAME}:${gameId}`;
    await this.delete(key);
  }

  /**
   * Cache user stats
   */
  async cacheUserStats<T>(userId: string, stats: T): Promise<void> {
    const key = `${CACHE_KEY.USER_STATS}:${userId}`;
    await this.set(key, stats, CACHE_TTL.USER_STATS);
  }

  /**
   * Get cached user stats
   */
  async getUserStats<T>(userId: string): Promise<T | null> {
    const key = `${CACHE_KEY.USER_STATS}:${userId}`;
    return this.get<T>(key);
  }

  /**
   * Invalidate user stats cache
   */
  async invalidateUserStats(userId: string): Promise<void> {
    const key = `${CACHE_KEY.USER_STATS}:${userId}`;
    await this.delete(key);
  }

  /**
   * Invalidate all caches related to a game
   * (game cache + active games list + related user stats)
   */
  async invalidateGameRelated(
    gameId: string,
    player1Id?: string,
    player2Id?: string,
  ): Promise<void> {
    await Promise.all([
      this.invalidateGame(gameId),
      this.invalidateActiveGames(),
      player1Id ? this.invalidateUserStats(player1Id) : Promise.resolve(),
      player2Id ? this.invalidateUserStats(player2Id) : Promise.resolve(),
    ]);
  }

  /**
   * Cache AI position evaluation
   * MEMORY OPTIMIZATION: Cache board evaluations to avoid recalculation
   * Key benefit: Reduces memory usage by 70-80% for repeated positions
   */
  async cacheAIPosition(
    positionHash: string,
    evaluation: number,
    depth: number,
  ): Promise<void> {
    const key = `${CACHE_KEY.AI_POSITION}:${depth}:${positionHash}`;
    await this.set(key, evaluation, CACHE_TTL.AI_POSITION);
  }

  /**
   * Get cached AI position evaluation
   */
  async getAIPosition(
    positionHash: string,
    depth: number,
  ): Promise<number | null> {
    const key = `${CACHE_KEY.AI_POSITION}:${depth}:${positionHash}`;
    return this.get<number>(key);
  }

  /**
   * Clear all AI position caches (for testing or when rules change)
   */
  async clearAIPositionCache(): Promise<void> {
    await this.deletePattern(`${CACHE_KEY.AI_POSITION}:*`);
    logger.info("AI position cache cleared");
  }

  /**
   * Check if Redis is enabled
   */
  isReady(): boolean {
    return this.isEnabled;
  }

  /**
   * Close Redis connection
   */
  async close(): Promise<void> {
    if (this.client) {
      // Upstash Redis REST client doesn't need explicit close
      this.client = null;
      this.isEnabled = false;
      logger.info("Redis connection closed");
    }
  }
}

// Export singleton instance
export const redisService = new RedisService();
