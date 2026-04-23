/**
 * Connection Quality Monitor
 * 
 * Proactively monitors WebSocket connection health and triggers recovery
 * before the connection fully fails. Handles network state changes and
 * provides connection quality metrics.
 */

interface ConnectionMetrics {
  connected: boolean;
  lastConnectedAt: number | null;
  lastDisconnectedAt: number | null;
  reconnectAttempts: number;
  totalDowntime: number;
  averageLatency: number;
  quality: 'excellent' | 'good' | 'fair' | 'poor' | 'disconnected';
  uptime: number; // percentage (0-100)
}

type ConnectionQualityListener = (metrics: ConnectionMetrics) => void;
type NetworkStateListener = (online: boolean) => void;

class ConnectionMonitor {
  private metrics: ConnectionMetrics = {
    connected: false,
    lastConnectedAt: null,
    lastDisconnectedAt: null,
    reconnectAttempts: 0,
    totalDowntime: 0,
    averageLatency: 0,
    quality: 'disconnected',
    uptime: 100,
  };

  private qualityListeners: Set<ConnectionQualityListener> = new Set();
  private networkListeners: Set<NetworkStateListener> = new Set();
  private latencySamples: number[] = [];
  private connectionStartTime: number | null = null;
  private downtimeStartTime: number | null = null;
  private totalUptime: number = 0;
  private lastQualityCheck: number = Date.now();
  private networkOnline: boolean = true;
  private isMonitoring: boolean = false;

  constructor() {
    // Set initial online state
    if (typeof window !== 'undefined') {
      this.networkOnline = navigator.onLine;
    }
  }

  /**
   * Start monitoring connection quality
   */
  start(): void {
    if (this.isMonitoring) return;
    this.isMonitoring = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }

    // Periodic quality check
    this.startQualityCheckInterval();
  }

  /**
   * Stop monitoring
   */
  stop(): void {
    this.isMonitoring = false;

    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }

    this.stopQualityCheckInterval();
  }

  /**
   * Record connection established
   */
  recordConnected(): void {
    const now = Date.now();
    
    if (!this.metrics.connected && this.downtimeStartTime) {
      const downtime = now - this.downtimeStartTime;
      this.metrics.totalDowntime += downtime;
      this.downtimeStartTime = null;
    }

    this.metrics.connected = true;
    this.metrics.lastConnectedAt = now;
    this.metrics.lastDisconnectedAt = null;
    this.connectionStartTime = now;
    
    this.updateQuality();
    this.notifyListeners();
  }

  /**
   * Record connection lost
   */
  recordDisconnected(): void {
    const now = Date.now();
    
    if (this.metrics.connected && this.connectionStartTime) {
      const uptime = now - this.connectionStartTime;
      this.totalUptime += uptime;
      this.connectionStartTime = null;
    }

    this.metrics.connected = false;
    this.metrics.lastDisconnectedAt = now;
    this.downtimeStartTime = now;
    
    this.updateQuality();
    this.notifyListeners();
  }

  /**
   * Record reconnection attempt
   */
  recordReconnectAttempt(attempt: number): void {
    this.metrics.reconnectAttempts = attempt;
    this.notifyListeners();
  }

  /**
   * Record successful reconnection
   */
  recordReconnectSuccess(): void {
    this.metrics.reconnectAttempts = 0;
    this.recordConnected();
  }

  /**
   * Record latency measurement (e.g., from ping/pong)
   */
  recordLatency(latencyMs: number): void {
    this.latencySamples.push(latencyMs);
    
    // Keep only last 20 samples for rolling average
    if (this.latencySamples.length > 20) {
      this.latencySamples = this.latencySamples.slice(-20);
    }

    this.metrics.averageLatency = Math.round(
      this.latencySamples.reduce((sum, val) => sum + val, 0) / this.latencySamples.length
    );

    this.updateQuality();
    this.notifyListeners();
  }

  /**
   * Get current connection metrics
   */
  getMetrics(): Readonly<ConnectionMetrics> {
    return { ...this.metrics };
  }

  /**
   * Check if connection quality is degrading
   */
  isDegrading(): boolean {
    return this.metrics.quality === 'poor' || 
           this.metrics.quality === 'fair' ||
           (this.metrics.averageLatency > 500 && this.metrics.connected);
  }

  /**
   * Check if proactive reconnection is recommended
   */
  shouldReconnect(): boolean {
    const { quality, averageLatency, reconnectAttempts } = this.metrics;
    
    // Reconnect if quality is poor or latency is very high
    if (quality === 'poor' || averageLatency > 1000) {
      return true;
    }

    // Don't recommend if already reconnecting many times
    if (reconnectAttempts > 5) {
      return false;
    }

    return false;
  }

  /**
   * Subscribe to connection quality changes
   */
  onQualityChange(listener: ConnectionQualityListener): () => void {
    this.qualityListeners.add(listener);
    listener(this.getMetrics());
    
    return () => {
      this.qualityListeners.delete(listener);
    };
  }

  /**
   * Subscribe to network state changes
   */
  onNetworkStateChange(listener: NetworkStateListener): () => void {
    this.networkListeners.add(listener);
    listener(this.networkOnline);
    
    return () => {
      this.networkListeners.delete(listener);
    };
  }

  /**
   * Get network online status
   */
  isOnline(): boolean {
    return this.networkOnline;
  }

  private handleOnline = (): void => {
    this.networkOnline = true;
    this.networkListeners.forEach(listener => listener(true));
    console.log('[ConnectionMonitor] Network online');
  };

  private handleOffline = (): void => {
    this.networkOnline = false;
    this.networkListeners.forEach(listener => listener(false));
    console.log('[ConnectionMonitor] Network offline');
    this.recordDisconnected();
  };

  private updateQuality(): void {
    const { connected, averageLatency, reconnectAttempts } = this.metrics;

    if (!connected) {
      this.metrics.quality = 'disconnected';
      return;
    }

    // Calculate quality based on latency and reconnect attempts
    if (averageLatency < 100 && reconnectAttempts === 0) {
      this.metrics.quality = 'excellent';
    } else if (averageLatency < 300 && reconnectAttempts <= 1) {
      this.metrics.quality = 'good';
    } else if (averageLatency < 600 && reconnectAttempts <= 3) {
      this.metrics.quality = 'fair';
    } else {
      this.metrics.quality = 'poor';
    }
  }

  private notifyListeners(): void {
    const snapshot = this.getMetrics();
    this.qualityListeners.forEach(listener => {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('[ConnectionMonitor] Error in quality listener:', error);
      }
    });
  }

  private qualityCheckInterval: NodeJS.Timeout | null = null;

  private startQualityCheckInterval(): void {
    this.qualityCheckInterval = setInterval(() => {
      this.performQualityCheck();
    }, 5000); // Check every 5 seconds
  }

  private stopQualityCheckInterval(): void {
    if (this.qualityCheckInterval) {
      clearInterval(this.qualityCheckInterval);
      this.qualityCheckInterval = null;
    }
  }

  private performQualityCheck(): void {
    const now = Date.now();
    
    // Update uptime percentage
    if (this.metrics.connected && this.connectionStartTime) {
      this.totalUptime += now - this.lastQualityCheck;
    }
    
    const totalTime = now - (this.metrics.lastConnectedAt || now);
    if (totalTime > 0) {
      this.metrics.uptime = Math.min(
        100,
        Math.round((this.totalUptime / totalTime) * 100)
      );
    }

    this.lastQualityCheck = now;
    this.updateQuality();
  }
}

// Singleton instance
export const connectionMonitor = new ConnectionMonitor();
