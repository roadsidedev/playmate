import { createLogger } from "./logger";

const logger = createLogger("CircuitBreaker");

export enum CircuitState {
  CLOSED = "CLOSED", // Normal operation
  OPEN = "OPEN", // Failing - reject requests
  HALF_OPEN = "HALF_OPEN", // Testing - allow limited requests
}

interface CircuitBreakerOptions {
  failureThreshold: number; // Number of failures before opening
  successThreshold: number; // Number of successes in half-open before closing
  timeout: number; // ms to wait before trying half-open
  monitoringPeriod: number; // ms window for failure counting
}

/**
 * Circuit Breaker Pattern - Prevents cascading failures
 *
 * Usage: Wrap external service calls (database, Redis, etc.) to:
 * - Fail fast when service is down (instead of timing out)
 * - Give failing service time to recover
 * - Automatically retry when service might be healthy
 *
 * For 1000 concurrent users:
 * - Database failure could cascade to all requests
 * - Circuit breaker prevents resource exhaustion
 * - Returns cached data or graceful error instead of hanging
 */
export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime = 0;
  private nextAttemptTime = 0;

  constructor(
    private name: string,
    private options: CircuitBreakerOptions = {
      failureThreshold: 5,
      successThreshold: 2,
      timeout: 60000, // 1 minute
      monitoringPeriod: 120000, // 2 minutes
    },
  ) {}

  async execute<T>(
    operation: () => Promise<T>,
    fallback?: () => T,
  ): Promise<T> {
    // Check circuit state
    if (this.state === CircuitState.OPEN) {
      const now = Date.now();

      if (now < this.nextAttemptTime) {
        logger.debug(
          `Circuit breaker ${this.name} is OPEN - rejecting request`,
        );

        if (fallback) {
          logger.debug(`Using fallback for ${this.name}`);
          return fallback();
        }

        throw new Error(
          `Circuit breaker ${this.name} is OPEN - service unavailable`,
        );
      }

      // Transition to half-open
      this.state = CircuitState.HALF_OPEN;
      this.successCount = 0;
      logger.info(`Circuit breaker ${this.name} transitioning to HALF_OPEN`);
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();

      if (fallback) {
        logger.warn(`Operation failed in ${this.name}, using fallback`);
        return fallback();
      }

      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;

    if (this.state === CircuitState.HALF_OPEN) {
      this.successCount++;

      if (this.successCount >= this.options.successThreshold) {
        this.state = CircuitState.CLOSED;
        logger.info(`Circuit breaker ${this.name} CLOSED - service recovered`);
      }
    }
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === CircuitState.HALF_OPEN) {
      this.state = CircuitState.OPEN;
      this.nextAttemptTime = Date.now() + this.options.timeout;
      logger.warn(
        `Circuit breaker ${this.name} reopened during half-open test`,
      );
      return;
    }

    if (this.failureCount >= this.options.failureThreshold) {
      this.state = CircuitState.OPEN;
      this.nextAttemptTime = Date.now() + this.options.timeout;
      logger.error(
        `Circuit breaker ${this.name} OPENED after ${this.failureCount} failures`,
      );
    }
  }

  getState(): CircuitState {
    return this.state;
  }

  getStats() {
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastFailureTime: this.lastFailureTime,
      nextAttemptTime: this.nextAttemptTime,
    };
  }

  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = 0;
    this.nextAttemptTime = 0;
    logger.info(`Circuit breaker ${this.name} manually reset`);
  }
}

// Export pre-configured circuit breakers for common services
export const databaseCircuitBreaker = new CircuitBreaker("Database", {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000, // 30 seconds
  monitoringPeriod: 60000,
});

export const redisCircuitBreaker = new CircuitBreaker("Redis", {
  failureThreshold: 3,
  successThreshold: 2,
  timeout: 20000, // 20 seconds
  monitoringPeriod: 40000,
});
