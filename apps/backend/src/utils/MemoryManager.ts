import { createLogger } from "./logger";

const logger = createLogger("MemoryManager");

/**
 * Production-grade memory management utilities
 * Implements industry-standard techniques for Node.js memory optimization
 */
export class MemoryManager {
  private static instance: MemoryManager;
  private gcIntervalId: NodeJS.Timeout | null = null;
  private memoryCheckIntervalId: NodeJS.Timeout | null = null;
  private lastGCTime = 0;
  private readonly MIN_GC_INTERVAL_MS = 30000; // Minimum 30 seconds between forced GCs
  private readonly MEMORY_CHECK_INTERVAL_MS = 60000; // Check memory every minute
  private readonly CRITICAL_MEMORY_THRESHOLD = 0.85; // 85% heap usage is critical
  private readonly WARNING_MEMORY_THRESHOLD = 0.7; // 70% heap usage is warning

  private constructor() {
    this.startMemoryMonitoring();
  }

  static getInstance(): MemoryManager {
    if (!MemoryManager.instance) {
      MemoryManager.instance = new MemoryManager();
    }
    return MemoryManager.instance;
  }

  /**
   * Start periodic memory monitoring and cleanup
   * Industry standard: Regular memory checks prevent sudden OOM crashes
   */
  private startMemoryMonitoring(): void {
    if (this.memoryCheckIntervalId) return;

    this.memoryCheckIntervalId = setInterval(() => {
      const memUsage = process.memoryUsage();
      const heapPercentage = (memUsage.heapUsed / memUsage.heapTotal) * 100;
      const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
      const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);

      if (heapPercentage > this.CRITICAL_MEMORY_THRESHOLD * 100) {
        logger.warn(
          `🚨 CRITICAL memory usage: ${heapUsedMB}MB / ${heapTotalMB}MB (${Math.round(heapPercentage)}%)`,
        );
        this.emergencyCleanup();
      } else if (heapPercentage > this.WARNING_MEMORY_THRESHOLD * 100) {
        logger.warn(
          `⚠️  High memory usage: ${heapUsedMB}MB / ${heapTotalMB}MB (${Math.round(heapPercentage)}%)`,
        );
      } else {
        logger.debug(
          `✅ Memory usage OK: ${heapUsedMB}MB / ${heapTotalMB}MB (${Math.round(heapPercentage)}%)`,
        );
      }
    }, this.MEMORY_CHECK_INTERVAL_MS);

    logger.info("Memory monitoring started");
  }

  /**
   * Stop memory monitoring (for graceful shutdown)
   */
  stopMemoryMonitoring(): void {
    if (this.gcIntervalId) {
      clearInterval(this.gcIntervalId);
      this.gcIntervalId = null;
    }
    if (this.memoryCheckIntervalId) {
      clearInterval(this.memoryCheckIntervalId);
      this.memoryCheckIntervalId = null;
    }
    logger.info("Memory monitoring stopped");
  }

  /**
   * Force garbage collection (if available)
   * Industry standard: Explicit GC after heavy operations prevents memory buildup
   */
  forceGC(): { freed: number; duration: number } {
    if (!global.gc) {
      logger.warn(
        "Garbage collection not exposed. Start Node with --expose-gc flag",
      );
      return { freed: 0, duration: 0 };
    }

    const now = Date.now();
    if (now - this.lastGCTime < this.MIN_GC_INTERVAL_MS) {
      // Don't GC too frequently - it's expensive
      return { freed: 0, duration: 0 };
    }

    const startTime = Date.now();
    const beforeGC = process.memoryUsage().heapUsed;

    global.gc();

    const afterGC = process.memoryUsage().heapUsed;
    const freedMB = (beforeGC - afterGC) / 1024 / 1024;
    const duration = Date.now() - startTime;

    this.lastGCTime = now;

    if (freedMB > 10) {
      logger.info(`♻️  GC freed ${freedMB.toFixed(1)}MB in ${duration}ms`);
    }

    return { freed: freedMB, duration };
  }

  /**
   * Emergency cleanup when memory is critically high
   * Industry standard: Aggressive cleanup prevents OOM crashes
   */
  private async emergencyCleanup(): Promise<void> {
    logger.warn("🚨 Initiating emergency memory cleanup...");

    // Force immediate garbage collection
    if (global.gc) {
      const before = process.memoryUsage().heapUsed;
      global.gc();
      const after = process.memoryUsage().heapUsed;
      const freed = (before - after) / 1024 / 1024;
      logger.info(`Emergency GC freed ${freed.toFixed(1)}MB`);
    }

    // Check memory after cleanup
    const memUsage = process.memoryUsage();
    const heapPercentage = (memUsage.heapUsed / memUsage.heapTotal) * 100;
    logger.info(
      `Memory after emergency cleanup: ${Math.round(heapPercentage)}%`,
    );
  }

  /**
   * Get current memory status
   */
  getMemoryStatus(): {
    heapUsed: number;
    heapTotal: number;
    heapPercentage: number;
    status: "OK" | "WARNING" | "CRITICAL";
  } {
    const memUsage = process.memoryUsage();
    const heapPercentage = (memUsage.heapUsed / memUsage.heapTotal) * 100;
    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);

    let status: "OK" | "WARNING" | "CRITICAL" = "OK";
    if (heapPercentage > this.CRITICAL_MEMORY_THRESHOLD * 100) {
      status = "CRITICAL";
    } else if (heapPercentage > this.WARNING_MEMORY_THRESHOLD * 100) {
      status = "WARNING";
    }

    return {
      heapUsed: heapUsedMB,
      heapTotal: heapTotalMB,
      heapPercentage: Math.round(heapPercentage),
      status,
    };
  }

  /**
   * Check if it's safe to perform a memory-intensive operation
   */
  isSafeToAllocate(estimatedMB: number = 50): boolean {
    const memUsage = process.memoryUsage();
    const availableMB = (memUsage.heapTotal - memUsage.heapUsed) / 1024 / 1024;
    return availableMB > estimatedMB * 2; // 2x safety margin
  }
}

// Export singleton instance
export const memoryManager = MemoryManager.getInstance();
