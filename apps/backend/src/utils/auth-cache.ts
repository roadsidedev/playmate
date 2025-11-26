/**
 * In-memory cache for socket authentication
 * Reduces database load during connection spikes
 */

import { createLogger } from "./logger";

const logger = createLogger("AuthCache");

interface CachedUser {
  id: string;
  farcaster_id: string | null;
  wallet_address: string;
  username: string | null;
  display_name: string | null;
  pfp_url: string | null;
  timestamp: number;
}

class AuthCache {
  private cache = new Map<string, CachedUser>();
  private readonly TTL = 5 * 60 * 1000; // 5 minutes
  private readonly MAX_SIZE = 10000; // Prevent memory issues

  /**
   * Get user from cache by key
   */
  get(key: string): CachedUser | null {
    const cached = this.cache.get(key);

    if (!cached) {
      return null;
    }

    // Check if entry is expired
    if (Date.now() - cached.timestamp > this.TTL) {
      this.cache.delete(key);
      logger.debug(`Cache expired for key: ${key}`);
      return null;
    }

    logger.debug(`Cache hit for key: ${key}`);
    return cached;
  }

  /**
   * Set user in cache with multiple keys (farcaster_id and wallet_address)
   */
  set(user: Omit<CachedUser, "timestamp">): void {
    const entry: CachedUser = {
      ...user,
      timestamp: Date.now(),
    };

    // Store by multiple keys for flexible lookup
    if (user.farcaster_id) {
      this.cache.set(`fid:${user.farcaster_id}`, entry);
    }
    if (user.wallet_address) {
      this.cache.set(`wallet:${user.wallet_address.toLowerCase()}`, entry);
    }

    // Prevent unbounded memory growth
    if (this.cache.size > this.MAX_SIZE) {
      this.cleanup();
    }

    logger.debug(`Cached user: ${user.id}`);
  }

  /**
   * Invalidate cache entries for a user
   */
  invalidate(
    farcaster_id?: string | null,
    wallet_address?: string | null,
  ): void {
    if (farcaster_id) {
      this.cache.delete(`fid:${farcaster_id}`);
    }
    if (wallet_address) {
      this.cache.delete(`wallet:${wallet_address.toLowerCase()}`);
    }
  }

  /**
   * Remove oldest 20% of entries
   */
  private cleanup(): void {
    const entries = Array.from(this.cache.entries());

    // Sort by timestamp (oldest first)
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);

    // Remove oldest 20%
    const toRemove = Math.floor(entries.length * 0.2);
    for (let i = 0; i < toRemove; i++) {
      this.cache.delete(entries[i][0]);
    }

    logger.info(`Cache cleanup: removed ${toRemove} entries`);
  }

  /**
   * Get cache stats for monitoring
   */
  getStats() {
    return {
      size: this.cache.size,
      maxSize: this.MAX_SIZE,
      ttl: this.TTL,
    };
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    this.cache.clear();
    logger.info("Cache cleared");
  }
}

export const authCache = new AuthCache();
