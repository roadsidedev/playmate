import { logger } from "./logger";

/**
 * Database helper utilities for improved reliability and error handling
 */

/**
 * Wraps a database query with timeout protection and retry logic
 * @param queryFn - The database query function to execute
 * @param timeoutMs - Timeout in milliseconds (default: 5000ms)
 * @param operation - Operation name for logging
 * @returns Promise with query result
 * @throws Error if query times out or fails after retries
 */
export async function withTimeout<T>(
  queryFn: () => Promise<T>,
  timeoutMs: number = 5000,
  operation: string = "Database query",
): Promise<T> {
  return Promise.race([
    queryFn(),
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)),
        timeoutMs,
      ),
    ),
  ]);
}

/**
 * Retry configuration
 */
interface RetryConfig {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  retryableErrors?: string[];
}

const DEFAULT_RETRY_CONFIG: Required<RetryConfig> = {
  maxAttempts: 3,
  initialDelayMs: 100,
  maxDelayMs: 2000,
  backoffMultiplier: 2,
  retryableErrors: [
    "ECONNRESET",
    "ETIMEDOUT",
    "ECONNREFUSED",
    "ENOTFOUND",
    "EPIPE",
    "connection timeout",
    "Connection terminated unexpectedly",
    "Connection terminated",
    "sorry, too many clients already",
    "Query read timeout",
    "timeout",
    "ETIMEDOUT",
  ],
};

/**
 * Checks if an error is retryable
 */
function isRetryableError(error: unknown, retryableErrors: string[]): boolean {
  if (!error) return false;

  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorCode = (error as { code?: string }).code;

  return retryableErrors.some(
    (retryable) => errorMessage.includes(retryable) || errorCode === retryable,
  );
}

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a database operation with exponential backoff retry logic
 * @param queryFn - The database query function to execute
 * @param config - Retry configuration
 * @param operation - Operation name for logging
 * @returns Promise with query result
 * @throws Error if all retry attempts fail
 */
export async function withRetry<T>(
  queryFn: () => Promise<T>,
  config: RetryConfig = {},
  operation: string = "Database query",
): Promise<T> {
  const {
    maxAttempts,
    initialDelayMs,
    maxDelayMs,
    backoffMultiplier,
    retryableErrors,
  } = { ...DEFAULT_RETRY_CONFIG, ...config };

  let lastError: unknown;
  let delayMs = initialDelayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await queryFn();
    } catch (error) {
      lastError = error;

      // Check if error is retryable
      if (!isRetryableError(error, retryableErrors)) {
        logger.error(`${operation} failed with non-retryable error:`, error);
        throw error;
      }

      // Last attempt - throw error
      if (attempt === maxAttempts) {
        logger.error(
          `${operation} failed after ${maxAttempts} attempts:`,
          error,
        );
        throw error;
      }

      // Log retry attempt
      logger.warn(
        `${operation} failed (attempt ${attempt}/${maxAttempts}), retrying in ${delayMs}ms:`,
        error,
      );

      // Wait before retry
      await sleep(delayMs);

      // Exponential backoff with max delay cap
      delayMs = Math.min(delayMs * backoffMultiplier, maxDelayMs);
    }
  }

  // Should never reach here, but TypeScript requires it
  throw lastError;
}

/**
 * Combines timeout and retry logic for maximum reliability
 * @param queryFn - The database query function to execute
 * @param timeoutMs - Timeout in milliseconds (default: 5000ms)
 * @param retryConfig - Retry configuration
 * @param operation - Operation name for logging
 * @returns Promise with query result
 */
export async function withTimeoutAndRetry<T>(
  queryFn: () => Promise<T>,
  timeoutMs: number = 5000,
  retryConfig: RetryConfig = {},
  operation: string = "Database query",
): Promise<T> {
  return withRetry(
    () => withTimeout(queryFn, timeoutMs, operation),
    retryConfig,
    operation,
  );
}

/**
 * Health check for database connection
 * @returns true if database is reachable, false otherwise
 */
export async function checkDatabaseHealth(db: {
  execute: (sql: unknown) => Promise<unknown>;
}): Promise<boolean> {
  try {
    await withTimeout(
      async () => {
        // Simple SELECT 1 query to test connection
        await db.execute({ sql: "SELECT 1" });
      },
      3000,
      "Database health check",
    );
    return true;
  } catch (error) {
    logger.error("Database health check failed:", error);
    return false;
  }
}
