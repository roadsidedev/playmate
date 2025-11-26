/**
 * Game State Cache for network resilience
 * Implements LRU cache with localStorage persistence
 */

import {
  BoardState,
  Game,
  GameStatus,
  PlayerColor,
} from "@onchain-checkers/shared-types";

interface CachedGameState {
  game: Game;
  boardState: BoardState;
  currentTurn: PlayerColor;
  lastUpdated: number;
  moveSequence: number;
}

interface CacheEntry {
  data: CachedGameState;
  accessCount: number;
  lastAccessed: number;
}

class GameStateCache {
  private cache: Map<string, CacheEntry> = new Map();
  private readonly maxEntries = 10; // Keep only 10 most recent games in memory
  private readonly storageKey = "onchain_checkers_cache";
  private readonly maxStorageAge = 24 * 60 * 60 * 1000; // 24 hours
  private isClient: boolean = false;

  constructor() {
    // Check if we're running in the browser
    this.isClient = typeof window !== "undefined";

    if (this.isClient) {
      this.loadFromStorage();
      this.startCleanupInterval();
    }
  }

  /**
   * Save game state to cache
   */
  saveState(gameId: string, state: CachedGameState): void {
    const now = Date.now();

    // Update or create cache entry
    const entry: CacheEntry = {
      data: {
        ...state,
        lastUpdated: now,
      },
      accessCount: this.cache.get(gameId)?.accessCount || 0,
      lastAccessed: now,
    };

    this.cache.set(gameId, entry);

    // Enforce LRU eviction if cache is too large
    this.evictIfNeeded();

    // Persist to localStorage (async, non-blocking)
    this.persistToStorage();
  }

  /**
   * Get game state from cache
   */
  getState(gameId: string): CachedGameState | null {
    const entry = this.cache.get(gameId);

    if (!entry) {
      return null;
    }

    // Update access metadata for LRU
    entry.accessCount++;
    entry.lastAccessed = Date.now();

    return entry.data;
  }

  /**
   * Clear specific game from cache
   */
  clearGame(gameId: string): void {
    this.cache.delete(gameId);
    this.persistToStorage();
  }

  /**
   * Clear all cache
   */
  clearAll(): void {
    this.cache.clear();
    this.clearStorage();
  }

  /**
   * Check if game is cached
   */
  hasCache(gameId: string): boolean {
    return this.cache.has(gameId);
  }

  /**
   * Get all cached game IDs
   */
  getCachedGameIds(): string[] {
    return Array.from(this.cache.keys());
  }

  /**
   * Evict least recently used entries if cache exceeds max size
   */
  private evictIfNeeded(): void {
    if (this.cache.size <= this.maxEntries) {
      return;
    }

    // Sort by last accessed time and access count (LRU strategy)
    const entries = Array.from(this.cache.entries()).sort((a, b) => {
      const [, entryA] = a;
      const [, entryB] = b;

      // Prioritize by last accessed time, then by access count
      if (entryA.lastAccessed !== entryB.lastAccessed) {
        return entryA.lastAccessed - entryB.lastAccessed;
      }
      return entryA.accessCount - entryB.accessCount;
    });

    // Remove the least recently used entry
    const [oldestGameId] = entries[0];
    this.cache.delete(oldestGameId);
  }

  /**
   * Load cache from localStorage
   */
  private loadFromStorage(): void {
    if (!this.isClient) return;

    try {
      const stored = localStorage.getItem(this.storageKey);
      if (!stored) return;

      const parsed = JSON.parse(stored);
      const now = Date.now();

      // Only restore entries that are not too old
      Object.entries(parsed).forEach(([gameId, data]: [string, any]) => {
        const age = now - data.data.lastUpdated;
        if (age < this.maxStorageAge) {
          this.cache.set(gameId, data as CacheEntry);
        }
      });

      // Evict old entries
      this.evictIfNeeded();
    } catch (error) {
      console.warn("Failed to load game cache from storage:", error);
      this.clearStorage();
    }
  }

  /**
   * Persist cache to localStorage (throttled)
   */
  private persistToStorage = this.throttle(() => {
    if (!this.isClient) return;

    try {
      const serializable: Record<string, CacheEntry> = {};

      // Only persist games that are still active
      this.cache.forEach((entry, gameId) => {
        const status = entry.data.game.status;
        if (status === GameStatus.PLAYING || status === GameStatus.PAUSED) {
          serializable[gameId] = entry;
        }
      });

      localStorage.setItem(this.storageKey, JSON.stringify(serializable));
    } catch (error) {
      console.warn("Failed to persist game cache to storage:", error);

      // If quota exceeded, use LRU eviction instead of clearing everything
      if (error instanceof Error && error.name === "QuotaExceededError") {
        this.evictOldestGames(5); // Remove 5 oldest games

        // Retry save after eviction
        try {
          // Rebuild serializable after eviction
          const retrySerializable: Record<string, CacheEntry> = {};
          this.cache.forEach((entry, gameId) => {
            const status = entry.data.game.status;
            if (status === GameStatus.PLAYING || status === GameStatus.PAUSED) {
              retrySerializable[gameId] = entry;
            }
          });
          localStorage.setItem(
            this.storageKey,
            JSON.stringify(retrySerializable),
          );
        } catch (retryError) {
          console.error(
            "Storage still full after eviction. Clearing all cache.",
          );
          this.clearStorage();
        }
      }
    }
  }, 1000); // Throttle to once per second

  /**
   * Evict oldest games using LRU (Least Recently Used) strategy
   */
  private evictOldestGames(count: number): void {
    if (!this.isClient || this.cache.size === 0) return;

    // Sort games by last accessed time (oldest first)
    const sortedGames = Array.from(this.cache.entries())
      .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed)
      .slice(0, count);

    console.warn(
      `Evicting ${sortedGames.length} oldest games due to storage quota`,
      {
        evicted: sortedGames.map(([id]) => id),
      },
    );

    sortedGames.forEach(([gameId]) => {
      this.cache.delete(gameId);
    });
  }

  /**
   * Clear localStorage
   */
  private clearStorage(): void {
    if (!this.isClient) return;

    try {
      localStorage.removeItem(this.storageKey);
      console.warn("Cleared all game cache from storage");
    } catch (error) {
      console.warn("Failed to clear storage:", error);
    }
  }

  /**
   * Periodically clean up old cached entries
   */
  private startCleanupInterval(): void {
    if (!this.isClient) return;

    setInterval(
      () => {
        const now = Date.now();
        const idsToRemove: string[] = [];

        this.cache.forEach((entry, gameId) => {
          const age = now - entry.data.lastUpdated;
          const status = entry.data.game.status;

          // Remove completed games older than 1 hour
          if (status === GameStatus.COMPLETED && age > 60 * 60 * 1000) {
            idsToRemove.push(gameId);
          }

          // Remove stale games older than maxStorageAge
          if (age > this.maxStorageAge) {
            idsToRemove.push(gameId);
          }
        });

        idsToRemove.forEach((id) => this.cache.delete(id));

        if (idsToRemove.length > 0) {
          this.persistToStorage();
        }
      },
      5 * 60 * 1000,
    ); // Run every 5 minutes
  }

  /**
   * Throttle function execution
   */
  private throttle<T extends (...args: any[]) => void>(
    func: T,
    delay: number,
  ): (...args: Parameters<T>) => void {
    let timeoutId: NodeJS.Timeout | null = null;
    let lastArgs: Parameters<T> | null = null;

    return (...args: Parameters<T>) => {
      lastArgs = args;

      if (!timeoutId) {
        timeoutId = setTimeout(() => {
          if (lastArgs) {
            func(...lastArgs);
          }
          timeoutId = null;
          lastArgs = null;
        }, delay);
      }
    };
  }
}

// Export singleton instance
export const gameStateCache = new GameStateCache();
