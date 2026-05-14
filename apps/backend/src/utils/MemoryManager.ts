import { createLogger } from "./logger";
import { memoryMonitor } from "./memoryMonitor";

const logger = createLogger("MemoryManager");

/**
 * Production-grade memory management utilities.
 * Delegates to memoryMonitor (the more sophisticated monitor with adaptive AI concurrency).
 * This class exists as a backward-compatible API surface to avoid breaking imports.
 *
 * PERF: Consolidated from two competing monitors (MemoryManager + memoryMonitor) into
 * a thin facade. The memoryMonitor runs at 15s intervals with adaptive AI scaling;
 * MemoryManager's 60s GC loop was redundant and caused duplicate global.gc() calls.
 */
export class MemoryManager {
  private static instance: MemoryManager;

  private constructor() {}

  static getInstance(): MemoryManager {
    if (!MemoryManager.instance) {
      MemoryManager.instance = new MemoryManager();
    }
    return MemoryManager.instance;
  }

  stopMemoryMonitoring(): void {
    memoryMonitor.stop();
  }

  forceGC(): { freed: number; duration: number } {
    if (!global.gc) {
      logger.warn("Garbage collection not exposed. Start Node with --expose-gc flag");
      return { freed: 0, duration: 0 };
    }

    const startTime = Date.now();
    const beforeGC = process.memoryUsage().heapUsed;
    global.gc();
    const afterGC = process.memoryUsage().heapUsed;
    const freedMB = (beforeGC - afterGC) / 1024 / 1024;

    if (freedMB > 10) {
      logger.info(`♻️  GC freed ${freedMB.toFixed(1)}MB in ${Date.now() - startTime}ms`);
    }

    return { freed: freedMB, duration: Date.now() - startTime };
  }

  getMemoryStatus(): {
    heapUsed: number;
    heapTotal: number;
    heapPercentage: number;
    status: "OK" | "WARNING" | "CRITICAL";
  } {
    const stats = memoryMonitor.getMemoryStats();
    const pct = stats.heapPercentage;
    let status: "OK" | "WARNING" | "CRITICAL" = "OK";
    if (pct >= 85) status = "CRITICAL";
    else if (pct >= 70) status = "WARNING";
    return {
      heapUsed: stats.heapUsedMB,
      heapTotal: stats.heapTotalMB,
      heapPercentage: pct,
      status,
    };
  }

  isSafeToAllocate(estimatedMB: number = 50): boolean {
    const memUsage = process.memoryUsage();
    const availableMB = (memUsage.heapTotal - memUsage.heapUsed) / 1024 / 1024;
    return availableMB > estimatedMB * 2;
  }
}

// Export singleton instance
export const memoryManager = MemoryManager.getInstance();
