import { Request, Response, NextFunction } from "express";
import { createLogger } from "../utils/logger";
import { redisService } from "../services/RedisService";

const logger = createLogger("RateLimiter");

// ─────────────────────────────────────────────────────────────────────────────
// In-memory fallback store
// Used when Redis is not configured or temporarily unavailable.
// Resets on process restart — acceptable for single-instance deployments.
// ─────────────────────────────────────────────────────────────────────────────

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

class InMemoryStore {
  private store: Map<string, RateLimitEntry> = new Map();
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    this.cleanupInterval = setInterval(() => this.cleanup(), 60_000);
  }

  private cleanup(): void {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (now > entry.resetTime) {
        this.store.delete(key);
        removed++;
      }
    }
    if (removed > 0) logger.debug(`Cleaned up ${removed} expired in-memory rate-limit entries`);
  }

  check(key: string, limit: number, windowMs: number): { allowed: boolean; remaining: number; resetTime: number } {
    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || now > entry.resetTime) {
      this.store.set(key, { count: 1, resetTime: now + windowMs });
      return { allowed: true, remaining: limit - 1, resetTime: now + windowMs };
    }

    if (entry.count >= limit) {
      return { allowed: false, remaining: 0, resetTime: entry.resetTime };
    }

    entry.count++;
    return { allowed: true, remaining: limit - entry.count, resetTime: entry.resetTime };
  }

  destroy(): void {
    clearInterval(this.cleanupInterval);
    this.store.clear();
  }
}

const inMemoryStore = new InMemoryStore();

// ─────────────────────────────────────────────────────────────────────────────
// Core helpers — Redis-primary, in-memory fallback
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Check a rate-limit bucket.  Tries Redis first (distributed, survives restarts);
 * falls back to the in-memory store when Redis is unavailable.
 *
 * Returns true if the request is allowed, false if it exceeds the limit.
 * Non-async callers (socketAuth) may use the exported sync wrapper below.
 */
export async function checkRateLimitAsync(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; resetTime: number }> {
  const windowSeconds = Math.ceil(windowMs / 1000);

  if (redisService.isReady()) {
    const count = await redisService.incrementWithTTL(key, windowSeconds);
    if (count > 0) {
      // Redis responded — use its count
      const ttlSeconds = await redisService.ttl(key);
      const resetTime = Date.now() + (ttlSeconds > 0 ? ttlSeconds * 1000 : windowMs);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetTime,
      };
    }
    // count === 0 means Redis threw an error → fall through to in-memory
    logger.warn("Redis rate-limit failed, falling back to in-memory store");
  }

  return inMemoryStore.check(key, limit, windowMs);
}

// ─────────────────────────────────────────────────────────────────────────────
// Express middleware factory
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Rate-limiting middleware.
 *
 * Uses Redis when available (distributed across pods) with automatic fallback
 * to the in-memory store.  Set DISABLE_RATE_LIMIT=true to skip entirely
 * (never bypass based on NODE_ENV — bots don't check that).
 *
 * Default limits:
 *   - 100 requests / minute per IP for general API routes
 *   - 500 requests / minute for health / metrics
 */
export function rateLimitMiddleware(options?: {
  windowMs?: number;
  max?: number;
  skipSuccessfulRequests?: boolean;
}) {
  const windowMs = options?.windowMs ?? 60_000;
  const max = options?.max ?? 100;
  const skipSuccessful = options?.skipSuccessfulRequests ?? false;

  return async (req: Request, res: Response, next: NextFunction) => {
    if (process.env.DISABLE_RATE_LIMIT === "true") return next();

    try {
      const clientIp =
        (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        (req.headers["x-real-ip"] as string) ||
        req.socket.remoteAddress ||
        "unknown";

      const key = `ratelimit:${clientIp}`;
      const { allowed, remaining, resetTime } = await checkRateLimitAsync(key, max, windowMs);

      res.setHeader("X-RateLimit-Limit", max.toString());
      res.setHeader("X-RateLimit-Remaining", remaining.toString());
      res.setHeader("X-RateLimit-Reset", new Date(resetTime).toISOString());

      if (!allowed) {
        logger.warn(`Rate limit exceeded`, { ip: clientIp, path: req.path });
        return res.status(429).json({
          success: false,
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Too many requests. Please try again later.",
            retryAfter: Math.ceil((resetTime - Date.now()) / 1000),
          },
        });
      }

      if (skipSuccessful) {
        // Decrement the counter on success (only in-memory path for now)
        const originalJson = res.json.bind(res);
        res.json = function (data: any) {
          if (res.statusCode < 400) {
            // Best-effort decrement — not applied to Redis counter
            const entry = (inMemoryStore as any).store?.get(key);
            if (entry && entry.count > 0) entry.count--;
          }
          return originalJson(data);
        };
      }

      next();
    } catch (error) {
      logger.error("Rate limiter error:", error);
      next(); // fail-open so a rate-limiter bug never takes the app down
    }
  };
}

/** 20 req/min — for expensive endpoints (AI games, matchmaking, settlement signing) */
export const strictRateLimitMiddleware = rateLimitMiddleware({
  windowMs: 60_000,
  max: 20,
  skipSuccessfulRequests: true,
});

/** 500 req/min — for health/metrics endpoints used by monitoring systems */
export const healthRateLimitMiddleware = rateLimitMiddleware({
  windowMs: 60_000,
  max: 500,
});

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────────────────────────────────────────

const shutdown = () => inMemoryStore.destroy();
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
