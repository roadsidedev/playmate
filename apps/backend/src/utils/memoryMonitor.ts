import { createLogger } from "./logger";
import { aiMoveQueue } from "./AIMoveQueue";

const logger = createLogger("MemoryMonitor");

/**
 * Memory Pressure Monitor - Enhanced for 1000+ Player Support
 * 
 * Tracks memory usage and provides circuit breaker functionality
 * to prevent server crashes from memory exhaustion.
 * 
 * ADAPTIVE SCALING: Automatically adjusts AI concurrency based on system load
 * PERFORMANCE MONITORING: Tracks metrics for 1000+ player scenarios
 */
export class MemoryMonitor {
  private checkInterval: NodeJS.Timeout | null = null;
  private readonly CHECK_INTERVAL_MS = 15000; // Check every 15 seconds (more frequent)
  
  // Memory thresholds optimized for 8GB RAM server
  private readonly WARNING_THRESHOLD = 65;  // Earlier warning for large scale
  private readonly CRITICAL_THRESHOLD = 75; // Lower threshold for proactive management
  private readonly EMERGENCY_THRESHOLD = 85; // Emergency at 85% instead of 90%
  
  private isUnderPressure = false;
  private lastGCTime = 0;
  private readonly MIN_GC_INTERVAL_MS = 5000; // Reduced to 5 seconds for faster response
  
  // Adaptive scaling configuration
  private currentAIConcurrency = 20; // Default for 8GB server
  private readonly MIN_AI_CONCURRENCY = 5; // Minimum when under heavy load
  private readonly MAX_AI_CONCURRENCY = 30; // Maximum when system is healthy
  
  // Performance metrics for 1000+ player monitoring
  private performanceMetrics = {
    avgResponseTime: 0,
    peakResponseTime: 0,
    totalRequests: 0,
    errorRate: 0,
    activeConnections: 0,
    aiQueueLength: 0,
    memoryPressureEvents: 0
  };

  constructor() {
    this.startMonitoring();
  }

  /**
   * Start periodic memory monitoring
   */
  private startMonitoring(): void {
    this.checkInterval = setInterval(() => {
      this.checkMemoryPressure();
    }, this.CHECK_INTERVAL_MS);

    // Ensure cleanup on process termination (SIGTERM fires on Heroku/Railway/Docker; beforeExit does not)
    const stopMonitor = () => {
      if (this.checkInterval) {
        clearInterval(this.checkInterval);
        this.checkInterval = null;
      }
    };
    process.once('SIGTERM', stopMonitor);
    process.once('SIGINT', stopMonitor);

    logger.info('🔍 Memory monitoring started');
  }

  /**
   * Check current memory pressure and take adaptive action if needed
   */
  private checkMemoryPressure(): void {
    const memUsage = process.memoryUsage();
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;
    
    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    const heapLimitMB = Math.round(heapLimit / 1024 / 1024);
    const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);

    // Update pressure state
    const wasUnderPressure = this.isUnderPressure;
    this.isUnderPressure = heapPercentage >= this.WARNING_THRESHOLD;

    // Log state changes
    if (this.isUnderPressure && !wasUnderPressure) {
      logger.warn(`⚠️ Memory pressure detected: ${heapUsedMB}MB / ${heapLimitMB}MB (${heapPercentage}%)`);
      this.performanceMetrics.memoryPressureEvents++;
      this.adaptAIConcurrency(heapPercentage); // ADAPTIVE SCALING
    } else if (!this.isUnderPressure && wasUnderPressure) {
      logger.info(`✅ Memory pressure relieved: ${heapUsedMB}MB / ${heapLimitMB}MB (${heapPercentage}%)`);
      this.adaptAIConcurrency(heapPercentage); // ADAPTIVE SCALING
    } else if (this.isUnderPressure) {
      // Still under pressure, check if we need to scale down more
      this.adaptAIConcurrency(heapPercentage);
    }

    // Take action based on severity
    if (heapPercentage >= this.EMERGENCY_THRESHOLD) {
      logger.error(`🚨 EMERGENCY: Memory usage at ${heapPercentage}% - forcing immediate GC and reducing load`);
      this.forceGarbageCollection();
      this.adaptAIConcurrency(heapPercentage);
    } else if (heapPercentage >= this.CRITICAL_THRESHOLD) {
      logger.warn(`⚠️ CRITICAL: Memory usage at ${heapPercentage}% - triggering GC and scaling down`);
      this.forceGarbageCollection();
      this.adaptAIConcurrency(heapPercentage);
    } else if (heapPercentage >= this.WARNING_THRESHOLD) {
      logger.warn(`⚠️ WARNING: Memory usage at ${heapPercentage}%`);
      this.adaptAIConcurrency(heapPercentage);
    }

    // Log performance metrics periodically (every 6 checks = 90 seconds)
    if (this.performanceMetrics.totalRequests % 6 === 0) {
      this.logPerformanceMetrics();
    }
  }

  /**
   * ADAPTIVE SCALING: Adjust AI concurrency based on memory pressure
   * This automatically scales the system to handle 1000+ players efficiently
   */
  private adaptAIConcurrency(heapPercentage: number): void {
    let targetConcurrency = this.currentAIConcurrency;

    if (heapPercentage >= 80) {
      targetConcurrency = Math.max(this.MIN_AI_CONCURRENCY, Math.floor(this.currentAIConcurrency * 0.7));
    } else if (heapPercentage >= 75) {
      targetConcurrency = Math.max(this.MIN_AI_CONCURRENCY + 2, Math.floor(this.currentAIConcurrency * 0.8));
    } else if (heapPercentage <= 50) {
      targetConcurrency = Math.min(this.MAX_AI_CONCURRENCY, Math.floor(this.currentAIConcurrency * 1.2));
    } else if (heapPercentage <= 60) {
      targetConcurrency = Math.min(this.MAX_AI_CONCURRENCY - 5, Math.floor(this.currentAIConcurrency * 1.1));
    }

    if (targetConcurrency !== this.currentAIConcurrency) {
      this.currentAIConcurrency = targetConcurrency;
      logger.info(`🔧 ADAPTIVE SCALING: AI concurrency adjusted to ${targetConcurrency} (memory: ${heapPercentage}%)`);

      // Live-update the queue — this actually takes effect immediately
      aiMoveQueue.updateConcurrency(targetConcurrency);
    }
  }

  /**
   * Force garbage collection if available and not done recently
   */
  private forceGarbageCollection(): void {
    const now = Date.now();
    
    // Rate limit forced GCs to prevent performance degradation
    if (now - this.lastGCTime < this.MIN_GC_INTERVAL_MS) {
      return;
    }

    if (global.gc) {
      const beforeGC = process.memoryUsage().heapUsed;
      global.gc();
      const afterGC = process.memoryUsage().heapUsed;
      const freed = (beforeGC - afterGC) / 1024 / 1024;
      
      this.lastGCTime = now;
      
      if (freed > 10) {
        logger.info(`🗑️ Forced GC freed ${freed.toFixed(1)}MB`);
      }
    }
  }

  /**
   * Check if system is under memory pressure
   * Used by services to decide whether to accept new work
   */
  public isMemoryPressureHigh(): boolean {
    return this.isUnderPressure;
  }

  /**
   * Get current memory usage percentage
   */
  public getMemoryUsagePercentage(): number {
    const memUsage = process.memoryUsage();
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;
    
    return Math.round((memUsage.heapUsed / heapLimit) * 100);
  }

  /**
   * Get detailed memory statistics
   */
  public getMemoryStats(): {
    heapUsedMB: number;
    heapTotalMB: number;
    heapLimitMB: number;
    heapPercentage: number;
    isUnderPressure: boolean;
  } {
    const memUsage = process.memoryUsage();
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;
    
    return {
      heapUsedMB: Math.round(memUsage.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(memUsage.heapTotal / 1024 / 1024),
      heapLimitMB: Math.round(heapLimit / 1024 / 1024),
      heapPercentage: Math.round((memUsage.heapUsed / heapLimit) * 100),
      isUnderPressure: this.isUnderPressure,
    };
  }

  /**
   * Get current AI concurrency setting (for adaptive scaling)
   */
  public getCurrentAIConcurrency(): number {
    return this.currentAIConcurrency;
  }

  /**
   * Update performance metrics (for 1000+ player monitoring)
   */
  public updatePerformanceMetrics(metrics: Partial<typeof this.performanceMetrics>): void {
    Object.assign(this.performanceMetrics, metrics);
  }

  /**
   * Get performance metrics for monitoring endpoints
   */
  public getPerformanceMetrics(): typeof this.performanceMetrics {
    return { ...this.performanceMetrics };
  }

  /**
   * Log current performance metrics
   */
  private logPerformanceMetrics(): void {
    const metrics = this.performanceMetrics;
    const memStats = this.getMemoryStats();
    
    logger.info(`📊 PERFORMANCE METRICS:`, {
      memory: `${memStats.heapPercentage}% (${memStats.heapUsedMB}MB)`,
      aiConcurrency: this.currentAIConcurrency,
      requests: metrics.totalRequests,
      avgResponseTime: `${metrics.avgResponseTime.toFixed(0)}ms`,
      peakResponseTime: `${metrics.peakResponseTime.toFixed(0)}ms`,
      errorRate: `${metrics.errorRate.toFixed(2)}%`,
      activeConnections: metrics.activeConnections,
      aiQueueLength: metrics.aiQueueLength,
      pressureEvents: metrics.memoryPressureEvents
    });
  }

  /**
   * Record API request for performance tracking
   */
  public recordRequest(responseTime: number, errorOccurred: boolean = false): void {
    this.performanceMetrics.totalRequests++;
    
    // Update average response time (exponential moving average)
    const alpha = 0.1;
    if (this.performanceMetrics.avgResponseTime === 0) {
      this.performanceMetrics.avgResponseTime = responseTime;
    } else {
      this.performanceMetrics.avgResponseTime = 
        alpha * responseTime + (1 - alpha) * this.performanceMetrics.avgResponseTime;
    }
    
    // Update peak response time
    if (responseTime > this.performanceMetrics.peakResponseTime) {
      this.performanceMetrics.peakResponseTime = responseTime;
    }
    
    // Update error rate (exponential moving average)
    const errorRateAlpha = 0.05;
    const currentError = errorOccurred ? 1 : 0;
    if (this.performanceMetrics.errorRate === 0) {
      this.performanceMetrics.errorRate = currentError * 100;
    } else {
      this.performanceMetrics.errorRate = 
        errorRateAlpha * currentError * 100 + (1 - errorRateAlpha) * this.performanceMetrics.errorRate;
    }
  }

  /**
   * Manually trigger memory check (useful for testing or on-demand checks)
   */
  public checkNow(): void {
    this.checkMemoryPressure();
  }

  /**
   * Stop monitoring
   */
  public stop(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      logger.info('🛑 Memory monitoring stopped');
    }
  }
}

// Export singleton instance
export const memoryMonitor = new MemoryMonitor();
