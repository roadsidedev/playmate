import { RuleType } from "@onchain-checkers/shared-types";
import { GameService } from "./GameService";
import { createLogger } from "../utils/logger";

const logger = createLogger("MatchmakingService");

interface QueueEntry {
  gameId: string;
  ruleType: RuleType;
  stake: string;
  timestamp: number;
}

export class MatchmakingService {
  private queue: Map<string, QueueEntry[]> = new Map();
  private matchingInterval: NodeJS.Timeout | null = null;
  private readonly STAKE_TOLERANCE = 0.1; // ±10%
  private readonly CLEANUP_INTERVAL = 60000; // 1 minute
  private readonly MATCHING_INTERVAL = 5000; // 5 seconds

  constructor(private gameService: GameService) {
    // Start periodic matching and cleanup
    this.startPeriodicProcessing();
  }

  /**
   * Add a game to the matchmaking queue
   */
  async addToQueue(
    gameId: string,
    ruleType: RuleType,
    stake: string
  ): Promise<void> {
    // Use rule type as the primary queue key (stake-agnostic)
    const queueKey = ruleType;

    if (!this.queue.has(queueKey)) {
      this.queue.set(queueKey, []);
    }

    const entry: QueueEntry = {
      gameId,
      ruleType,
      stake,
      timestamp: Date.now(),
    };

    const queue = this.queue.get(queueKey)!;
    queue.push(entry);

    logger.info(
      `Game ${gameId} added to queue. Rule: ${ruleType}, Stake: ${stake}, Queue size: ${queue.length}`
    );

    // Try to match immediately
    await this.tryMatchInQueue(queueKey);
  }

  /**
   * Remove a game from the matchmaking queue
   */
  removeFromQueue(gameId: string): void {
    for (const [key, queue] of this.queue.entries()) {
      const index = queue.findIndex((entry) => entry.gameId === gameId);
      if (index !== -1) {
        queue.splice(index, 1);
        logger.info(`Game ${gameId} removed from queue. Key: ${key}`);
        return;
      }
    }
  }

  /**
   * Calculate if two stakes are within acceptable range (±10%)
   */
  private isStakeCompatible(stake1Str: string, stake2Str: string): boolean {
    const stake1 = BigInt(stake1Str);
    const stake2 = BigInt(stake2Str);

    // Calculate the tolerance (10% of the smaller stake)
    const minStake = stake1 < stake2 ? stake1 : stake2;
    const maxStake = stake1 > stake2 ? stake1 : stake2;

    // Calculate 10% tolerance
    const tolerance = (minStake * BigInt(Math.floor(this.STAKE_TOLERANCE * 100))) / BigInt(100);

    // Check if difference is within tolerance
    const difference = maxStake - minStake;
    return difference <= tolerance;
  }

  /**
   * Calculate stake difference for prioritizing closer matches
   */
  private getStakeDifference(stake1Str: string, stake2Str: string): bigint {
    const stake1 = BigInt(stake1Str);
    const stake2 = BigInt(stake2Str);
    return stake1 > stake2 ? stake1 - stake2 : stake2 - stake1;
  }

  /**
   * Try to match games in a specific queue
   */
  private async tryMatchInQueue(queueKey: string): Promise<void> {
    const queue = this.queue.get(queueKey);

    if (!queue || queue.length < 2) {
      return; // Need at least 2 games to match
    }

    // Sort queue by timestamp (FIFO)
    queue.sort((a, b) => a.timestamp - b.timestamp);

    // Try to find compatible matches
    for (let i = 0; i < queue.length; i++) {
      const game1Entry = queue[i];

      // Find best compatible match for this game
      let bestMatchIndex = -1;
      let bestMatchDifference = BigInt(Number.MAX_SAFE_INTEGER);

      for (let j = i + 1; j < queue.length; j++) {
        const game2Entry = queue[j];

        // Check if stakes are compatible
        if (this.isStakeCompatible(game1Entry.stake, game2Entry.stake)) {
          const difference = this.getStakeDifference(game1Entry.stake, game2Entry.stake);

          // Prefer closer stake matches
          if (difference < bestMatchDifference) {
            bestMatchIndex = j;
            bestMatchDifference = difference;
          }
        }
      }

      // If we found a compatible match, perform the matching
      if (bestMatchIndex !== -1) {
        const game2Entry = queue[bestMatchIndex];

        // Remove both entries from queue
        queue.splice(bestMatchIndex, 1); // Remove game2 first (higher index)
        queue.splice(i, 1); // Then remove game1

        // Perform the actual match
        await this.performMatch(game1Entry, game2Entry);

        // Recursively try to match remaining games
        if (queue.length >= 2) {
          await this.tryMatchInQueue(queueKey);
        }
        return;
      }
    }

    logger.info(`No compatible matches found in queue ${queueKey}`);
  }

  /**
   * Perform the actual matching logic
   */
  private async performMatch(game1Entry: QueueEntry, game2Entry: QueueEntry): Promise<void> {
    try {
      // Get both games from database to verify they're still waiting
      const game1 = await this.gameService.getGame(game1Entry.gameId);
      const game2 = await this.gameService.getGame(game2Entry.gameId);

      // Verify both games exist and are still waiting
      if (!game1 || game1.status !== "waiting") {
        logger.warn(`Game ${game1Entry.gameId} is no longer available for matching`);
        // Re-add game2 to queue since it's still valid
        if (game2 && game2.status === "waiting") {
          const queue = this.queue.get(game2Entry.ruleType)!;
          queue.push(game2Entry);
        }
        return;
      }

      if (!game2 || game2.status !== "waiting") {
        logger.warn(`Game ${game2Entry.gameId} is no longer available for matching`);
        // Re-add game1 to queue since it's still valid
        const queue = this.queue.get(game1Entry.ruleType)!;
        queue.push(game1Entry);
        return;
      }

      // Perform the match: player1 from game2 joins game1
      logger.info(
        `Matching games: ${game1.id} (stake: ${game1Entry.stake}) and ${game2.id} (stake: ${game2Entry.stake})`
      );

      // Join player1 of game2 to game1
      await this.gameService.joinGame(game2.player1_id, {
        game_id: game1.id,
      });

      // Cancel game2 since its player joined game1
      await this.gameService.cancelGame(game2.id);

      logger.info(
        `Match completed: Player ${game2.player1_id} joined game ${game1.id}, game ${game2.id} cancelled`
      );
    } catch (error) {
      logger.error("Error during matchmaking:", error);
      // Re-add both games to queue if matching failed
      const queue1 = this.queue.get(game1Entry.ruleType);
      const queue2 = this.queue.get(game2Entry.ruleType);

      if (queue1) queue1.push(game1Entry);
      if (queue2 && queue1 !== queue2) queue2.push(game2Entry);
    }
  }

  /**
   * Start periodic matching and cleanup processes
   */
  private startPeriodicProcessing(): void {
    // Periodic matching attempt (every 5 seconds)
    this.matchingInterval = setInterval(async () => {
      try {
        await this.processAllQueues();
        this.cleanupOldEntries();
      } catch (error) {
        logger.error("Error in periodic processing:", error);
      }
    }, this.MATCHING_INTERVAL);

    logger.info(
      `Started periodic queue processing (matching: ${this.MATCHING_INTERVAL}ms, cleanup: ${this.CLEANUP_INTERVAL}ms)`
    );
  }

  /**
   * Process all queues for potential matches
   */
  private async processAllQueues(): Promise<void> {
    for (const [queueKey, queue] of this.queue.entries()) {
      if (queue.length >= 2) {
        await this.tryMatchInQueue(queueKey);
      }
    }
  }

  /**
   * Clean up old entries from the queue
   */
  cleanupOldEntries(maxAgeMs: number = 300000): void {
    const now = Date.now();

    for (const [key, queue] of this.queue.entries()) {
      const originalLength = queue.length;
      const filtered = queue.filter(
        (entry) => now - entry.timestamp < maxAgeMs
      );

      if (filtered.length !== originalLength) {
        this.queue.set(key, filtered);
        logger.info(
          `Cleaned up ${originalLength - filtered.length} old entries from queue ${key}`
        );
      }
    }
  }

  /**
   * Stop periodic processing (cleanup on shutdown)
   */
  stop(): void {
    if (this.matchingInterval) {
      clearInterval(this.matchingInterval);
      this.matchingInterval = null;
      logger.info("Stopped periodic queue processing");
    }
  }

  /**
   * Get current queue status
   */
  getQueueStatus(): Record<string, number> {
    const status: Record<string, number> = {};

    for (const [key, queue] of this.queue.entries()) {
      status[key] = queue.length;
    }

    return status;
  }
}
