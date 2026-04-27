/**
 * Per-socket move rate limiter for bot detection.
 *
 * Tracks how many moves each socket submits within a rolling time window and
 * rejects moves that exceed the threshold. Competitive and free-play games
 * have different limits because AI-assisted free-play is faster by design.
 *
 * Why per-socket (not per-userId)?
 * A bot that opens multiple sockets would still be caught because each socket
 * is limited independently. Using userId would require a cross-socket store.
 */

import { createLogger } from "../utils/logger";

const logger = createLogger("SocketRateLimiter");

interface MoveWindow {
  count: number;
  windowStart: number;
}

// Limits intentionally conservative — a human playing quickly makes ~1 move/2s
const COMPETITIVE_MAX_MOVES_PER_WINDOW = 3;   // max 3 moves per 3-second window
const COMPETITIVE_WINDOW_MS = 3_000;

const FREE_PLAY_MAX_MOVES_PER_WINDOW = 10;    // free-play is faster (AI responds quickly)
const FREE_PLAY_WINDOW_MS = 3_000;

// Global store: socketId → {count, windowStart}
const moveWindows: Map<string, MoveWindow> = new Map();

// Evict stale entries every 60 seconds — matches the 60s eviction threshold so entries
// are purged within one cycle rather than lingering for up to 3 minutes.
setInterval(() => {
  const now = Date.now();
  let evicted = 0;
  for (const [key, entry] of moveWindows.entries()) {
    if (now - entry.windowStart > 60_000) {
      moveWindows.delete(key);
      evicted++;
    }
  }
  if (evicted > 0) logger.debug(`Evicted ${evicted} stale socket rate-limit entries`);
}, 60_000);

/**
 * Check whether the given socket is allowed to submit a move.
 *
 * @param socketId - The Socket.IO socket ID.
 * @param isCompetitive - true for staked competitive games, false for free-play.
 * @returns true if the move is allowed, false if it should be rejected.
 */
export function checkMoveRateLimit(socketId: string, isCompetitive: boolean): boolean {
  const maxMoves = isCompetitive ? COMPETITIVE_MAX_MOVES_PER_WINDOW : FREE_PLAY_MAX_MOVES_PER_WINDOW;
  const windowMs = isCompetitive ? COMPETITIVE_WINDOW_MS : FREE_PLAY_WINDOW_MS;

  const now = Date.now();
  const entry = moveWindows.get(socketId);

  if (!entry || now - entry.windowStart >= windowMs) {
    // Start a new window
    moveWindows.set(socketId, { count: 1, windowStart: now });
    return true;
  }

  if (entry.count >= maxMoves) {
    logger.warn(`Socket move rate limit exceeded`, { socketId, count: entry.count, windowMs, isCompetitive });
    return false;
  }

  entry.count++;
  return true;
}

/**
 * Remove the rate-limit state for a socket when it disconnects.
 * Call this from the socket 'disconnect' event.
 */
export function clearSocketRateLimit(socketId: string): void {
  moveWindows.delete(socketId);
}
