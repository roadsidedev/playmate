import { io, Socket } from "socket.io-client";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@playmate/shared-types";
import { connectionMonitor } from "./connectionMonitor";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface SocketManagerConfig {
  maxReconnectAttempts?: number;
  initialReconnectDelay?: number;
  maxReconnectDelay?: number;
  reconnectJitter?: number;
  pingInterval?: number;
  pongTimeout?: number;
}

interface ConnectionState {
  socket: TypedSocket | null;
  connected: boolean;
  reconnectAttempts: number;
  isReconnecting: boolean;
  lastError: Error | null;
  connectionQuality: 'excellent' | 'good' | 'fair' | 'poor' | 'disconnected';
}

class SocketManager {
  private socket: TypedSocket | null = null;
  private config: Required<SocketManagerConfig>;
  private state: ConnectionState = {
    socket: null,
    connected: false,
    reconnectAttempts: 0,
    isReconnecting: false,
    lastError: null,
    connectionQuality: 'disconnected',
  };
  private listeners: Set<(state: ConnectionState) => void> = new Set();
  private eventListeners: Map<string, Set<Function>> = new Map();
  private disconnectTimeout: NodeJS.Timeout | null = null;
  private reconnectPromise: Promise<TypedSocket | null> | null = null;
  private pingInterval: NodeJS.Timeout | null = null;
  private pongTimeout: NodeJS.Timeout | null = null;
  private lastPongAt: number = Date.now();
  private pendingPings: number = 0;

  constructor(config: SocketManagerConfig = {}) {
    this.config = {
      maxReconnectAttempts: config.maxReconnectAttempts ?? 15,
      initialReconnectDelay: config.initialReconnectDelay ?? 500,
      maxReconnectDelay: config.maxReconnectDelay ?? 30000,
      reconnectJitter: config.reconnectJitter ?? 0.3,
      pingInterval: config.pingInterval ?? 10000, // Client-side ping every 10s
      pongTimeout: config.pongTimeout ?? 5000,   // Expect pong within 5s
    };
  }

  /**
   * Initialize socket connection with auth
   */
  async initialize(
    auth: any,
    socketUrl: string = "http://localhost:3001"
  ): Promise<TypedSocket | null> {
    // Return existing socket if already connected
    if (this.socket?.connected) {
      return this.socket;
    }

    // Avoid multiple concurrent initialization attempts
    if (this.reconnectPromise) {
      return this.reconnectPromise;
    }

    this.reconnectPromise = this.createConnection(auth, socketUrl);
    const result = await this.reconnectPromise;
    this.reconnectPromise = null;
    return result;
  }

  /**
   * Create a new socket connection
   */
  private async createConnection(
    auth: any,
    socketUrl: string
  ): Promise<TypedSocket | null> {
    try {
      // Disconnect existing socket if any
      if (this.socket) {
        this.stopKeepalive();
        this.socket.disconnect();
        this.cleanup();
      }

      this.socket = io(socketUrl, {
        auth,
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: this.config.maxReconnectAttempts,
        reconnectionDelay: this.config.initialReconnectDelay,
        reconnectionDelayMax: this.config.maxReconnectDelay,
        timeout: 20000, // Increased timeout for slow connections
        randomizationFactor: this.config.reconnectJitter,
        // Prefer WebSocket directly — skips the HTTP polling handshake that adds
        // ~1-3s of initial latency on mobile and slow connections.
        // Falls back to polling only if WebSocket is unavailable.
        transports: ["websocket", "polling"],
        // RESILIENCE: Allow transport upgrades if websocket fails
        upgrade: true,
        forceNew: false, // Reuse existing connection when possible
        // RESILIENCE: Multi-path support - try multiple transports
        rememberUpgrade: true, // Remember if polling worked better
      });

      // CRITICAL FIX: Update state immediately so hooks get the socket instance
      this.state.socket = this.socket;

      this.setupEventHandlers();
      connectionMonitor.start();

      // Wait for connection with timeout
      return await this.waitForConnection(20000);
    } catch (error) {
      console.error("Failed to create socket connection:", error);
      this.state.lastError = error instanceof Error ? error : new Error(String(error));
      this.notifyListeners();
      return null;
    }
  }

  /**
   * Wait for socket connection with timeout
   */
  private waitForConnection(timeoutMs: number): Promise<TypedSocket | null> {
    return new Promise((resolve) => {
      if (!this.socket) {
        resolve(null);
        return;
      }

      if (this.socket.connected) {
        resolve(this.socket);
        return;
      }

      const timeout = setTimeout(() => {
        if (!this.socket?.connected) {
          console.warn("Socket connection timeout");
          resolve(null);
        }
      }, timeoutMs);

      const onConnect = () => {
        clearTimeout(timeout);
        this.socket?.off("connect", onConnect);
        resolve(this.socket);
      };

      this.socket.on("connect", onConnect);
    });
  }

  /**
   * Setup all event handlers
   */
  private setupEventHandlers(): void {
    if (!this.socket) return;

    // Connection successful
    this.socket.on("connect", () => {
      console.log("✅ Socket connected:", this.socket?.id);
      // Ensure state has the socket instance
      this.state.socket = this.socket;
      this.state.connected = true;
      this.state.reconnectAttempts = 0;
      this.state.isReconnecting = false;
      this.state.lastError = null;
      
      // Record connection in monitor
      connectionMonitor.recordConnected();
      
      // Start keepalive mechanism
      this.startKeepalive();
      
      this.notifyListeners();
    });

    // Connection lost
    this.socket.on("disconnect", (reason: string) => {
      console.log("❌ Socket disconnected:", reason);
      this.state.connected = false;
      
      // Stop keepalive on disconnect
      this.stopKeepalive();
      
      // Record disconnection in monitor
      connectionMonitor.recordDisconnected();
      
      this.notifyListeners();

      // Don't reconnect if disconnect was intentional
      if (reason === "io client disconnect" || 
          reason === "io client namespace disconnect" || 
          reason === "namespace disconnect") {
        console.log("[SocketManager] Intentional disconnect, not reconnecting");
        return;
      }

      // For transport errors, Socket.IO will auto-reconnect
      // We just need to track the state
      if (reason === "transport close" || reason === "transport error") {
        console.log("[SocketManager] Transport error, Socket.IO will auto-reconnect");
      }
    });

    // Connection error
    this.socket.on("connect_error", (error) => {
      console.error("🔴 Socket connection error:", error.message);

      // Distinguish error types for better logging
      const errorMessage = error.message.toLowerCase();
      if (errorMessage.includes("cors")) {
        console.error("CORS Error: Check backend CORS configuration");
      } else if (errorMessage.includes("unauthorized") || errorMessage.includes("auth")) {
        console.error("Authentication Error: Check credentials");
      } else if (errorMessage.includes("database") || errorMessage.includes("timeout")) {
        console.warn("Server temporarily unavailable, retrying...");
      }

      this.state.lastError = error;
      this.state.reconnectAttempts++;
      
      // Track in connection monitor
      connectionMonitor.recordReconnectAttempt(this.state.reconnectAttempts);
      
      this.notifyListeners();
    });

    // Socket-level error
    this.socket.on("error", (error) => {
      console.error("🔴 Socket error:", error);
      this.state.lastError = error instanceof Error ? error : new Error(String(error));
      this.notifyListeners();
    });

    // Track pong responses for keepalive monitoring
    (this.socket as any).on("pong", () => {
      const latency = Date.now() - this.lastPongAt;
      this.lastPongAt = Date.now();
      this.pendingPings = Math.max(0, this.pendingPings - 1);
      
      // Record latency in connection monitor
      connectionMonitor.recordLatency(latency);
      
      // Clear pong timeout
      if (this.pongTimeout) {
        clearTimeout(this.pongTimeout);
        this.pongTimeout = null;
      }
    });

    // Handle reconnection success
    (this.socket as any).on("reconnect", (attemptNumber: number) => {
      console.log(`✅ Socket reconnected after ${attemptNumber} attempts`);
      connectionMonitor.recordReconnectSuccess();
      this.state.reconnectAttempts = 0;
      this.state.isReconnecting = false;
      this.startKeepalive();
      this.notifyListeners();
    });

    // Handle reconnection attempt
    (this.socket as any).on("reconnect_attempt", (attemptNumber: number) => {
      console.log(`🔄 Reconnection attempt ${attemptNumber}`);
      this.state.isReconnecting = true;
      connectionMonitor.recordReconnectAttempt(attemptNumber);
      this.notifyListeners();
    });

    // Handle reconnection error
    (this.socket as any).on("reconnect_error", (error: Error) => {
      console.error("🔴 Reconnection error:", error.message);
      this.state.lastError = error;
      this.notifyListeners();
    });

    // Handle reconnection failed
    (this.socket as any).on("reconnect_failed", () => {
      console.error("🚫 Reconnection failed after all attempts");
      this.state.isReconnecting = false;
      this.state.lastError = new Error("Reconnection failed after all attempts");
      this.notifyListeners();
    });
  }

  /**
   * Start keepalive mechanism to prevent idle timeouts
   */
  private startKeepalive(): void {
    this.stopKeepalive(); // Clear any existing interval
    
    this.lastPongAt = Date.now();
    this.pendingPings = 0;
    
    // Send periodic pings to keep connection alive
    this.pingInterval = setInterval(() => {
      if (!this.socket?.connected) {
        this.stopKeepalive();
        return;
      }

      // Check if previous pong was received
      if (this.pendingPings > 0) {
        const timeSinceLastPong = Date.now() - this.lastPongAt;
        if (timeSinceLastPong > this.config.pongTimeout) {
          console.warn('[SocketManager] Pong timeout, connection may be stale');
          // Don't disconnect immediately - let Socket.IO handle it
          // But record it in the monitor
          connectionMonitor.recordLatency(9999); // High latency indicator
        }
      }

      // Send ping
      this.pendingPings++;
      this.lastPongAt = Date.now();
      
      try {
        (this.socket as any).emit("ping");
      } catch (error) {
        console.error('[SocketManager] Failed to send ping:', error);
      }
    }, this.config.pingInterval);
  }

  /**
   * Stop keepalive mechanism
   */
  private stopKeepalive(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
    this.pendingPings = 0;
  }

  /**
   * Subscribe to state changes
   */
  onStateChange(callback: (state: ConnectionState) => void): () => void {
    this.listeners.add(callback);

    // Call immediately with current state
    callback(this.state);

    // Return unsubscribe function
    return () => {
      this.listeners.delete(callback);
    };
  }

  /**
   * Notify all listeners of state change
   */
  private notifyListeners(): void {
    // Update connection quality from monitor
    const monitorMetrics = connectionMonitor.getMetrics();
    this.state.connectionQuality = monitorMetrics.quality;
    
    const snapshot = { ...this.state };
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (error) {
        console.error("Error in state listener:", error);
      }
    });
  }

  /**
   * Get current socket instance
   */
  getSocket(): TypedSocket | null {
    return this.socket?.connected ? this.socket : null;
  }

  /**
   * Get connection state
   */
  getState(): ConnectionState {
    return { ...this.state };
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.state.connected;
  }

  /**
   * Disconnect socket and cleanup
   */
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.cleanup();
  }

  /**
   * Clean up resources
   */
  private cleanup(): void {
    if (this.disconnectTimeout) {
      clearTimeout(this.disconnectTimeout);
      this.disconnectTimeout = null;
    }

    this.stopKeepalive();

    this.state = {
      socket: null,
      connected: false,
      reconnectAttempts: 0,
      isReconnecting: false,
      lastError: null,
      connectionQuality: 'disconnected',
    };

    // Clear event listeners
    this.eventListeners.clear();
    
    // Stop connection monitor
    connectionMonitor.stop();
  }

  /**
   * Emit event with proper error handling
   */
  emit<T extends keyof ClientToServerEvents>(
    event: T,
    ...args: Parameters<ClientToServerEvents[T]>
  ): boolean {
    if (!this.socket?.connected) {
      console.warn(`Cannot emit "${String(event)}" - socket not connected`);
      return false;
    }

    try {
      (this.socket.emit as any)(event, ...args);
      return true;
    } catch (error) {
      console.error(`Error emitting "${String(event)}":`, error);
      return false;
    }
  }

  /**
   * Register event listener with automatic cleanup
   */
  on<T extends keyof ServerToClientEvents>(
    event: T,
    handler: (...args: any[]) => void
  ): () => void {
    if (!this.socket) {
      console.warn(`Cannot register listener for "${String(event)}" - no socket`);
      return () => { };
    }

    try {
      (this.socket.on as any)(event, handler);

      // Track listener for cleanup
      if (!this.eventListeners.has(String(event))) {
        this.eventListeners.set(String(event), new Set());
      }
      this.eventListeners.get(String(event))!.add(handler);

      // Return unsubscribe function
      return () => {
        if (this.socket) {
          (this.socket.off as any)(event, handler);
        }
        const listeners = this.eventListeners.get(String(event));
        if (listeners) {
          listeners.delete(handler);
        }
      };
    } catch (error) {
      console.error(`Error registering listener for "${String(event)}":`, error);
      return () => { };
    }
  }

  /**
   * Register one-time event listener
   */
  once<T extends keyof ServerToClientEvents>(
    event: T,
    handler: (...args: any[]) => void
  ): () => void {
    if (!this.socket) {
      return () => { };
    }

    const wrappedHandler = (...args: any[]) => {
      handler(...args);
    };

    (this.socket.once as any)(event, wrappedHandler);

    return () => {
      if (this.socket) {
        (this.socket.off as any)(event, wrappedHandler);
      }
    };
  }
}

// Create singleton instance
let managerInstance: SocketManager | null = null;

export function getSocketManager(config?: SocketManagerConfig): SocketManager {
  if (!managerInstance) {
    managerInstance = new SocketManager(config);
  }
  return managerInstance;
}

export function resetSocketManager(): void {
  if (managerInstance) {
    managerInstance.disconnect();
  }
  managerInstance = null;
}

export type { SocketManager, ConnectionState };
