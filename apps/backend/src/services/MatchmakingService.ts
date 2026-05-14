import { RuleType } from "@playmate/shared-types";
import { Server } from "socket.io";
import { GameService } from "./GameService";
import { autoSettlementService } from "./AutoSettlementService";
import { db, transactions } from "../db";
import { createLogger } from "../utils/logger";

const logger = createLogger("MatchmakingService");

interface QueueEntry {
  gameId: string;
  ruleType: RuleType;
  stake: string;
  timestamp: number;
  socketId: string;
  userId: string;
}

export class MatchmakingService {
  private queue: Map<string, QueueEntry[]> = new Map();
  private matchingInterval: NodeJS.Timeout | null = null;
  private readonly STAKE_TOLERANCE = 0.1; // ±10%
  private readonly CLEANUP_INTERVAL = 60_000; // 1 minute
  private readonly MATCHING_INTERVAL = 1_000; // 1 second — halves worst-case wait for periodic batch

  // Per-queue mutex to prevent duplicate matches when tryMatchInQueue is called
  // concurrently from addToQueue and the periodic matching loop.
  private queueLocks: Map<string, Promise<void>> = new Map();

  private async withQueueLock<T>(queueKey: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queueLocks.get(queueKey) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.queueLocks.set(queueKey, next.then(() => {}, () => {}));
    return next;
  }

  constructor(
    private readonly gameService: GameService,
    private readonly io: Server,
    private readonly onActiveGamesChange?: () => void
  ) {
    this.startPeriodicProcessing();
  }

  private notifyActiveGamesChange(): void {
    if (this.onActiveGamesChange) {
      this.onActiveGamesChange();
    }
  }

  /**
   * Add a game to the matchmaking queue
   */
  async addToQueue(
    gameId: string,
    ruleType: RuleType,
    stake: string,
    socketId: string,
    userId: string
  ): Promise<void> {
    const queueKey = ruleType;

    if (!this.queue.has(queueKey)) {
      this.queue.set(queueKey, []);
    }

    const entry: QueueEntry = {
      gameId,
      ruleType,
      stake,
      timestamp: Date.now(),
      socketId,
      userId,
    };

    const queue = this.queue.get(queueKey)!;
    queue.push(entry);

    logger.info(
      `Game ${gameId} added to queue. Rule: ${queueKey}, Stake: ${stake}, Queue size: ${queue.length}`
    );

    await this.withQueueLock(queueKey, () => this.tryMatchInQueue(queueKey));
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
   * Remove all queue entries for a disconnected socket
   */
  removeEntriesForSocket(socketId: string): void {
    for (const [key, queue] of this.queue.entries()) {
      const removedEntries = queue.filter((entry) => entry.socketId === socketId);
      if (removedEntries.length === 0) {
        continue;
      }

      const filtered = queue.filter((entry) => entry.socketId !== socketId);
      this.queue.set(key, filtered);

      logger.info(
        `Removed ${removedEntries.length} queue entries for socket ${socketId} (queue ${key})`
      );

      for (const entry of removedEntries) {
        this.gameService
          .cancelGame(entry.gameId)
          .then(() => {
            logger.info(`Cancelled queued game ${entry.gameId} after disconnect`);
            this.notifyActiveGamesChange();
          })
          .catch((err) =>
            logger.warn(`Failed to cancel queued game ${entry.gameId} after disconnect:`, err)
          );
      }
    }
  }

  /**
   * Calculate if two stakes are within acceptable range (±10%)
   */
  private isStakeCompatible(stake1Str: string, stake2Str: string): boolean {
    const stake1 = BigInt(stake1Str);
    const stake2 = BigInt(stake2Str);

    const minStake = stake1 < stake2 ? stake1 : stake2;
    const maxStake = stake1 > stake2 ? stake1 : stake2;

    const tolerance = (minStake * BigInt(Math.floor(this.STAKE_TOLERANCE * 100))) / BigInt(100);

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
      return;
    }

    queue.sort((a, b) => a.timestamp - b.timestamp);

    for (let i = 0; i < queue.length; i++) {
      const primaryEntry = queue[i];
      let bestMatchIndex = -1;
      let bestMatchDifference = BigInt(Number.MAX_SAFE_INTEGER);

      for (let j = i + 1; j < queue.length; j++) {
        const candidateEntry = queue[j];

        if (this.isStakeCompatible(primaryEntry.stake, candidateEntry.stake)) {
          const difference = this.getStakeDifference(primaryEntry.stake, candidateEntry.stake);

          if (difference < bestMatchDifference) {
            bestMatchIndex = j;
            bestMatchDifference = difference;
          }
        }
      }

      if (bestMatchIndex !== -1) {
        const matchEntry = queue[bestMatchIndex];

        queue.splice(bestMatchIndex, 1);
        queue.splice(i, 1);

        await this.performMatch(primaryEntry, matchEntry);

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
      const [game1, game2] = await Promise.all([
        this.gameService.getGame(game1Entry.gameId),
        this.gameService.getGame(game2Entry.gameId),
      ]);

      if (!game1 || game1.status !== "waiting") {
        logger.warn(`Game ${game1Entry.gameId} is no longer available for matching`);
        await this.handleStaleEntry(game2Entry, game2);
        return;
      }

      if (!game2 || game2.status !== "waiting") {
        logger.warn(`Game ${game2Entry.gameId} is no longer available for matching`);
        await this.handleStaleEntry(game1Entry, game1);
        return;
      }

      const player1Socket = this.io.sockets.sockets.get(game1Entry.socketId);
      const player2Socket = this.io.sockets.sockets.get(game2Entry.socketId);

      if (!player1Socket || !player2Socket) {
        logger.warn(
          `Unable to complete match. Missing sockets - player1: ${!!player1Socket}, player2: ${!!player2Socket}`
        );

        if (!player1Socket) {
          await this.handleDisconnectedPlayer(game1Entry, game1);
        } else {
          this.requeueEntry({ ...game1Entry, timestamp: Date.now() });
        }

        if (!player2Socket) {
          await this.handleDisconnectedPlayer(game2Entry, game2);
        } else {
          this.requeueEntry({ ...game2Entry, timestamp: Date.now() });
        }

        return;
      }

      logger.info(
        `Matching games: ${game1.id} (stake: ${game1Entry.stake}) and ${game2.id} (stake: ${game2Entry.stake})`
      );

      const matchedGame = await this.gameService.joinGame(game2Entry.userId, {
        game_id: game1.id,
      });

      // Parallelize socket room transitions:
      // - player1 joins the canonical room and leaves lobby
      // - player2 leaves its old room, joins the canonical room, and leaves lobby
      await Promise.all([
        (async () => {
          await player1Socket.join(`game:${matchedGame.id}`);
          player1Socket.leave("lobby");
        })(),
        (async () => {
          await player2Socket.leave(`game:${game2.id}`);
          await player2Socket.join(`game:${matchedGame.id}`);
          player2Socket.leave("lobby");
        })(),
      ]);

      this.removeFromQueue(matchedGame.id);

      // For competitive games with a contract_game_id, we MUST wait for player 2
      // to join on-chain before starting the game. If we start immediately,
      // settlement will fail because the on-chain state remains PENDING.
      // We emit game_matched first (with wallets), then join_game_on_chain_required,
      // then wait for game_joined_on_chain event before calling startGame().
      const wallets = await this.gameService.getPlayerWalletAddresses(
        matchedGame.player1_id,
        matchedGame.player2_id
      );

      player1Socket.emit("game_matched", { ...matchedGame, ...wallets });
      player2Socket.emit("game_matched", { ...matchedGame, ...wallets });

      // For competitive games with a contract_game_id, player 2 must also
      // join on-chain for settlement to work. Emit a directive so the
      // frontend can send the joinGame tx (USDC approval + contract call).
      // Also start a 60s timeout — if player 2 doesn't join on-chain,
      // we cancel the match and re-queue both players.
      if (matchedGame.game_mode === "competitive" && matchedGame.contract_game_id) {
        const stakeUSDC = Number(matchedGame.stake) / 1_000_000;
        logger.info("Emitting join_game_on_chain_required to player 2 (60s timeout started)", {
          gameId: matchedGame.id,
          contractGameId: matchedGame.contract_game_id,
          stakeUSDC,
        });

        player2Socket.emit("join_game_on_chain_required", {
          game_id: matchedGame.id,
          contract_game_id: matchedGame.contract_game_id,
          stake_usdc: stakeUSDC,
        });

        // 60s timeout: if player 2 doesn't join on-chain, cancel the match
        const timeoutHandle = setTimeout(async () => {
          logger.warn(`Player 2 did not join on-chain within 60s — cancelling match ${matchedGame.id}`);

          try {
            await this.gameService.cancelGame(matchedGame.id);
            await this.gameService.cancelGame(game2.id);

            player1Socket.emit("match_cancelled", {
              reason: "opponent_did_not_join_on_chain",
              message: "Opponent did not join the game on-chain within 60 seconds. Your stake has been refunded.",
            });
            player2Socket.emit("match_cancelled", {
              reason: "opponent_did_not_join_on_chain",
              message: "You did not join the game on-chain within 60 seconds. Your stake has been refunded.",
            });

            // Re-queue both players so they can find new matches
            this.requeueEntry({ ...game1Entry, timestamp: Date.now() });
            this.requeueEntry({ ...game2Entry, timestamp: Date.now() });

            this.notifyActiveGamesChange();
          } catch (err) {
            logger.error(`Failed to cancel match ${matchedGame.id} after timeout:`, err);
          }
        }, 60_000);

        // Store timeout handle on the socket so it can be cleared when player 2 joins
        (player2Socket as any).__joinTimeout = timeoutHandle;
        (player1Socket as any).__joinTimeout = timeoutHandle;
      } else {
        // Non-competitive or no contract — start immediately (existing behavior)
        const startedGame = await this.gameService.startGame(matchedGame.id);
        this.io.to(`game:${matchedGame.id}`).emit("game_started", { ...startedGame, ...wallets });
        this.notifyActiveGamesChange();
      }

      // Fire-and-forget: cancel the now-redundant game2 record without blocking the match path
      this.gameService.cancelGame(game2.id)
        .then(() => logger.info(`Cancelled merged game ${game2.id}`))
        .catch((err) => logger.warn(`Failed to cancel merged game ${game2.id}:`, err));

      logger.info(
        `Match completed: Player ${game2.player1_id} joined game ${matchedGame.id}, game ${game2.id} cancelled`
      );
    } catch (error) {
      logger.error("Error during matchmaking:", error);
      this.requeueEntry({ ...game1Entry, timestamp: Date.now() });
      this.requeueEntry({ ...game2Entry, timestamp: Date.now() });
    }
  }

  private async handleStaleEntry(entry: QueueEntry, game: any | null): Promise<void> {
    if (game && game.status === "waiting") {
      this.requeueEntry({ ...entry, timestamp: Date.now() });
    } else {
      try {
        await this.gameService.cancelGame(entry.gameId);
        this.notifyActiveGamesChange();
      } catch (err) {
        logger.warn(`Failed to cancel stale game ${entry.gameId}:`, err);
      }
    }
  }

  private async handleDisconnectedPlayer(entry: QueueEntry, game: any | null): Promise<void> {
    if (game) {
      try {
        await this.gameService.cancelGame(entry.gameId);
        this.notifyActiveGamesChange();
      } catch (err) {
        logger.warn(`Failed to cancel game ${entry.gameId} after disconnect:`, err);
      }
    }
  }

  private requeueEntry(entry: QueueEntry): void {
    const queue = this.queue.get(entry.ruleType);
    if (!queue) {
      this.queue.set(entry.ruleType, [entry]);
      return;
    }
    queue.push(entry);
  }

  /**
   * Start periodic matching and cleanup processes
   */
  private startPeriodicProcessing(): void {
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
   * Process all queues for potential matches.
   * Queues for different rule types are independent — run them in parallel.
   */
  private async processAllQueues(): Promise<void> {
    const matchPromises: Promise<void>[] = [];
    for (const [queueKey, queue] of this.queue.entries()) {
      if (queue.length >= 2) {
        matchPromises.push(this.withQueueLock(queueKey, () => this.tryMatchInQueue(queueKey)));
      }
    }
    if (matchPromises.length > 0) {
      await Promise.allSettled(matchPromises);
    }
  }

  /**
   * Clean up old entries from the queue
   */
  cleanupOldEntries(maxAgeMs: number = 300_000): void {
    const now = Date.now();

    for (const [key, queue] of this.queue.entries()) {
      const expiredEntries = queue.filter((entry) => now - entry.timestamp >= maxAgeMs);
      if (expiredEntries.length === 0) {
        continue;
      }

      const filtered = queue.filter((entry) => now - entry.timestamp < maxAgeMs);
      this.queue.set(key, filtered);

      logger.info(
        `Cleaned up ${expiredEntries.length} old entries from queue ${key}`
      );

      // Cancel all expired games in parallel — each is independent
      Promise.allSettled(
        expiredEntries.map(async (entry) => {
          try {
            const cancelledGame = await this.gameService.cancelGame(entry.gameId);
            logger.info(`Cancelled stale queued game ${entry.gameId}`);
            this.notifyActiveGamesChange();

            // Trigger on-chain refund if the game was funded (has a contract_game_id)
            if (cancelledGame.contract_game_id && cancelledGame.game_mode === "competitive") {
              const result = await autoSettlementService.refundCancelledGame(cancelledGame.contract_game_id);

              if (result.success && result.txHash) {
                await db.insert(transactions).values({
                  game_id: cancelledGame.id,
                  user_id: cancelledGame.player1_id,
                  tx_hash: result.txHash,
                  type: "refund",
                  amount: BigInt(cancelledGame.stake),
                  status: "confirmed",
                  confirmed_at: new Date(),
                });
              } else {
                logger.warn(`On-chain refund failed for cancelled game ${entry.gameId}`, { error: result.error });
              }

              // Notify the player regardless of on-chain outcome
              const playerSocket = this.io.sockets.sockets.get(entry.socketId);
              if (playerSocket) {
                playerSocket.emit("game_cancelled", {
                  game_id: entry.gameId,
                  contract_game_id: cancelledGame.contract_game_id,
                  tx_hash: result.txHash,
                  refund_error: result.success ? undefined : result.error,
                  reason: "matchmaking_timeout",
                });
              }
            }
          } catch (err) {
            logger.warn(`Failed to cancel stale queued game ${entry.gameId}:`, err);
          }
        })
      );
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
