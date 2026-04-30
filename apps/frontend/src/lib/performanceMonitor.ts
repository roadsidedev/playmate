/**
 * Performance Monitoring Utility
 *
 * Tracks Core Web Vitals and custom performance metrics for the game
 * Helps identify bottlenecks and measure optimization impact
 */

interface PerformanceMetric {
  name: string;
  value: number;
  timestamp: number;
  rating: 'good' | 'needs-improvement' | 'poor';
}

interface GamePerformanceMetrics {
  moveLatency: number[];      // Time from click to server response
  renderTime: number[];        // Board render duration
  socketLatency: number[];     // WebSocket round-trip time
  memoryUsage: number[];       // JS heap size samples
}

class PerformanceMonitor {
  private metrics: PerformanceMetric[] = [];
  private gameMetrics: GamePerformanceMetrics = {
    moveLatency: [],
    renderTime: [],
    socketLatency: [],
    memoryUsage: [],
  };
  private readonly MAX_SAMPLES = 100; // Keep last 100 samples
  private isProduction = process.env.NODE_ENV === 'production';

  constructor() {
    // Only run in browser environment
    if (typeof window === 'undefined') return;

    this.initWebVitals();
    this.startMemoryMonitoring();
  }

  /**
   * Initialize Web Vitals tracking (CLS, FID, LCP, FCP, TTFB)
   */
  private initWebVitals() {
    // Dynamic import to avoid SSR issues
    if (typeof window !== 'undefined' && 'PerformanceObserver' in window) {
      // Track Largest Contentful Paint (LCP)
      try {
        const lcpObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const lastEntry = entries[entries.length - 1] as any;
          this.recordMetric('LCP', lastEntry.renderTime || lastEntry.loadTime);
        });
        lcpObserver.observe({ entryTypes: ['largest-contentful-paint'] });
      } catch (e) {
        // Observer not supported
      }

      // Track First Input Delay (FID)
      try {
        const fidObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          entries.forEach((entry: any) => {
            this.recordMetric('FID', entry.processingStart - entry.startTime);
          });
        });
        fidObserver.observe({ entryTypes: ['first-input'] });
      } catch (e) {
        // Observer not supported
      }

      // Track Cumulative Layout Shift (CLS)
      try {
        let clsScore = 0;
        const clsObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          entries.forEach((entry: any) => {
            if (!entry.hadRecentInput) {
              clsScore += entry.value;
            }
          });
          this.recordMetric('CLS', clsScore);
        });
        clsObserver.observe({ entryTypes: ['layout-shift'] });
      } catch (e) {
        // Observer not supported
      }
    }
  }

  /**
   * Start monitoring memory usage
   */
  private startMemoryMonitoring() {
    if (typeof window === 'undefined') return;

    if (!this.isProduction || (window as any).__ENABLE_PERF_MONITOR__) {
      this.memoryIntervalId = setInterval(() => {
        if ((performance as any).memory) {
          const memUsage = (performance as any).memory.usedJSHeapSize / 1048576;
          this.addGameMetric('memoryUsage', memUsage);
        }
      }, 10000);
    }
  }

  /**
   * Record a performance metric with rating
   */
  private recordMetric(name: string, value: number) {
    const rating = this.rateMetric(name, value);
    const metric: PerformanceMetric = {
      name,
      value,
      timestamp: Date.now(),
      rating,
    };

    this.metrics.push(metric);

    // Keep only last 100 metrics
    if (this.metrics.length > this.MAX_SAMPLES) {
      this.metrics.shift();
    }

    // Report to analytics in production (if beacon URL is configured)
    if (this.isProduction && typeof window !== 'undefined' && (window as any).__PERF_BEACON_URL__) {
      this.queueBeacon(name, value, rating);
    } else if (!this.isProduction) {
      console.log(`[Perf] ${name}: ${value.toFixed(2)}ms (${rating})`);
    }
  }

  private beaconQueue: Array<{ name: string; value: number; rating: string; timestamp: number }> = [];
  private beaconTimeout: NodeJS.Timeout | null = null;
  private memoryIntervalId: ReturnType<typeof setInterval> | null = null;

  /**
   * Queue metrics for batched beacon reporting
   * Batches metrics to reduce network requests (sends every 5 seconds max)
   */
  private queueBeacon(name: string, value: number, rating: string) {
    this.beaconQueue.push({ name, value, rating, timestamp: Date.now() });

    // Debounce beacon sending to batch multiple metrics
    if (!this.beaconTimeout) {
      this.beaconTimeout = setTimeout(() => {
        this.flushBeaconQueue();
      }, 5000); // Send after 5 seconds
    }

    // Flush immediately if queue gets too large
    if (this.beaconQueue.length >= 10) {
      this.flushBeaconQueue();
    }
  }

  /**
   * Send queued metrics to beacon endpoint
   */
  private flushBeaconQueue() {
    if (this.beaconTimeout) {
      clearTimeout(this.beaconTimeout);
      this.beaconTimeout = null;
    }

    if (this.beaconQueue.length === 0) return;

    const metricsToSend = [...this.beaconQueue];
    this.beaconQueue = [];

    try {
      const beaconUrl = (window as any).__PERF_BEACON_URL__;
      if (beaconUrl && navigator.sendBeacon) {
        navigator.sendBeacon(
          beaconUrl,
          JSON.stringify({
            metrics: metricsToSend,
            userAgent: navigator.userAgent,
            url: window.location.pathname,
          })
        );
      }
    } catch (e) {
      // Silently fail - performance reporting should never break the app
    }
  }

  /**
   * Rate a metric as good, needs-improvement, or poor based on Web Vitals thresholds
   */
  private rateMetric(name: string, value: number): 'good' | 'needs-improvement' | 'poor' {
    const thresholds: Record<string, [number, number]> = {
      'LCP': [2500, 4000],      // Largest Contentful Paint
      'FID': [100, 300],         // First Input Delay
      'CLS': [0.1, 0.25],        // Cumulative Layout Shift
      'FCP': [1800, 3000],       // First Contentful Paint
      'TTFB': [800, 1800],       // Time to First Byte
      'moveLatency': [100, 300], // Custom: Move response time
      'renderTime': [16, 50],    // Custom: Frame budget (16ms = 60fps)
      'socketLatency': [50, 150],// Custom: WebSocket RTT
    };

    const [good, poor] = thresholds[name] || [100, 300];
    if (value <= good) return 'good';
    if (value <= poor) return 'needs-improvement';
    return 'poor';
  }

  /**
   * Track move latency (time from user action to server confirmation)
   */
  public trackMoveLatency(startTime: number, endTime: number) {
    const latency = endTime - startTime;
    this.addGameMetric('moveLatency', latency);
    this.recordMetric('moveLatency', latency);
  }

  /**
   * Track board render time
   */
  public trackRenderTime(duration: number) {
    this.addGameMetric('renderTime', duration);
    this.recordMetric('renderTime', duration);
  }

  /**
   * Track WebSocket latency
   */
  public trackSocketLatency(latency: number) {
    this.addGameMetric('socketLatency', latency);
    this.recordMetric('socketLatency', latency);
  }

  /**
   * Add a game-specific metric sample
   */
  private addGameMetric(key: keyof GamePerformanceMetrics, value: number) {
    this.gameMetrics[key].push(value);
    if (this.gameMetrics[key].length > this.MAX_SAMPLES) {
      this.gameMetrics[key].shift();
    }
  }

  /**
   * Get performance statistics
   */
  public getStats() {
    const calculateStats = (values: number[]) => {
      if (values.length === 0) return { avg: 0, min: 0, max: 0, p95: 0 };

      const sorted = [...values].sort((a, b) => a - b);
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      const min = sorted[0];
      const max = sorted[sorted.length - 1];
      const p95Index = Math.floor(sorted.length * 0.95);
      const p95 = sorted[p95Index];

      return { avg, min, max, p95 };
    };

    return {
      moveLatency: calculateStats(this.gameMetrics.moveLatency),
      renderTime: calculateStats(this.gameMetrics.renderTime),
      socketLatency: calculateStats(this.gameMetrics.socketLatency),
      memoryUsage: calculateStats(this.gameMetrics.memoryUsage),
      webVitals: this.metrics.reduce((acc, m) => {
        if (!acc[m.name]) acc[m.name] = [];
        acc[m.name].push(m.value);
        return acc;
      }, {} as Record<string, number[]>),
    };
  }

  /**
   * Log performance report to console
   */
  public logReport() {
    if (this.isProduction) return;

    const stats = this.getStats();
    console.group('🎮 Game Performance Report');
    console.log('Move Latency:', `${stats.moveLatency.avg.toFixed(2)}ms avg, ${stats.moveLatency.p95.toFixed(2)}ms p95`);
    console.log('Render Time:', `${stats.renderTime.avg.toFixed(2)}ms avg, ${stats.renderTime.p95.toFixed(2)}ms p95`);
    console.log('Socket Latency:', `${stats.socketLatency.avg.toFixed(2)}ms avg, ${stats.socketLatency.p95.toFixed(2)}ms p95`);
    console.log('Memory Usage:', `${stats.memoryUsage.avg.toFixed(2)}MB avg, ${stats.memoryUsage.max.toFixed(2)}MB max`);
    console.groupEnd();
  }

  /**
   * Stop all monitoring and clear resources
   */
  public stop() {
    if (this.memoryIntervalId) {
      clearInterval(this.memoryIntervalId);
      this.memoryIntervalId = null;
    }
    if (this.beaconTimeout) {
      clearTimeout(this.beaconTimeout);
      this.beaconTimeout = null;
    }
  }

  /**
   * Reset all metrics
   */
  public reset() {
    this.metrics = [];
    this.gameMetrics = {
      moveLatency: [],
      renderTime: [],
      socketLatency: [],
      memoryUsage: [],
    };
  }
}

// Export singleton instance
export const performanceMonitor = new PerformanceMonitor();

// Expose to window for debugging
if (typeof window !== 'undefined') {
  (window as any).__perfMonitor__ = performanceMonitor;
}
