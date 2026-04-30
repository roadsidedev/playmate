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
  // pingInterval / pongTimeout kept in the interface for backwards compatibility
  // but are no longer used — Socket.IO's native heartbeat handles keepalive.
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
  // Tracks cleanup functions for internal socket listeners so they can be
  // removed when the socket is replaced or disconnected.
  private internalCleanups: Array<() => void> = [];
  private lastHeartbeatAt: number = Date.now();
  private transportCloseCount = 0;
  private transportCloseWindowStart = 0;
  private beforeUnloadBound = false;

  constructor(config: SocketManagerConfig = {}) {
    this.config = {
      maxReconnectAttempts: config.maxReconnectAttempts ?? 15,
      initialReconnectDelay: config.initialReconnectDelay ?? 500,
      maxReconnectDelay: config.maxReconnectDelay ?? 30000,
      reconnectJitter: config.reconnectJitter ?? 0.3,
      pingInterval: config.pingInterval ?? 10000,
      pongTimeout: config.pongTimeout ?? 5000,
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
        this.removeInternalListeners();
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
        timeout: 30000, // Increased timeout for slow connections and GC pauses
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

      if (!this.beforeUnloadBound) {
        this.beforeUnloadBound = true;
        window.addEventListener("beforeunload", () => {
          if (this.socket?.connected) {
            this.socket.disconnect();
          }
        });
      }

      // Wait for connection with timeout
      return await this.waitForConnection(30000);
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
   * Setup all event handlers, storing cleanup callbacks so they can be
   * removed when the socket is replaced (avoids dangling listeners).
   */
  private setupEventHandlers(): void {
    if (!this.socket) return;

    const socket = this.socket;

    // Connection successful
    const onConnect = () => {
      console.log("✅ Socket connected:", socket.id);
      this.state.socket = socket;
      this.state.connected = true;
      this.state.reconnectAttempts = 0;
      this.state.isReconnecting = false;
      this.state.lastError = null;
      connectionMonitor.recordConnected();
      this.notifyListeners();
    };
    socket.on("connect", onConnect);
    this.internalCleanups.push(() => socket.off("connect", onConnect));

    // Connection lost
    const onDisconnect = (reason: string) => {
      console.log("❌ Socket disconnected:", reason);
      this.state.connected = false;
      connectionMonitor.recordDisconnected();
      this.notifyListeners();

      if (reason === "io client disconnect" ||
          reason === "io client namespace disconnect" ||
          reason === "namespace disconnect") {
        console.log("[SocketManager] Intentional disconnect, not reconnecting");
        return;
      }

      if (reason === "transport close" || reason === "transport error") {
        const now = Date.now();
        if (now - this.transportCloseWindowStart > 30000) {
          this.transportCloseCount = 0;
          this.transportCloseWindowStart = now;
        }
        this.transportCloseCount++;

        if (this.transportCloseCount >= 3) {
          console.warn("[SocketManager] Circuit breaker: 3+ transport closes in 30s, switching to polling-only");
          this.transportCloseCount = 0;
          this.transportCloseWindowStart = now;
          if (this.socket) {
            this.removeInternalListeners();
            this.socket.disconnect();
            this.socket.io.opts.transports = ["polling"];
            this.socket.io.opts.upgrade = false;
            this.socket.connect();
          }
        } else {
          console.log("[SocketManager] Transport error, Socket.IO will auto-reconnect");
        }
      }
    };
    socket.on("disconnect", onDisconnect);
    this.internalCleanups.push(() => socket.off("disconnect", onDisconnect));

    // Connection error
    const onConnectError = (error: Error) => {
      console.error("🔴 Socket connection error:", error.message);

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
      connectionMonitor.recordReconnectAttempt(this.state.reconnectAttempts);
      this.notifyListeners();
    };
    socket.on("connect_error", onConnectError);
    this.internalCleanups.push(() => socket.off("connect_error", onConnectError));

    // Socket-level error
    const onError = (error: any) => {
      console.error("🔴 Socket error:", error);
      this.state.lastError = error instanceof Error ? error : new Error(String(error));
      this.notifyListeners();
    };
    socket.on("error", onError);
    this.internalCleanups.push(() => socket.off("error", onError));

    // Track Socket.IO protocol heartbeat for latency monitoring.
    // This is the engine-level ping/pong — no custom ping event needed.
    const engine = (socket as any).io?.engine;
    if (engine) {
      const onHeartbeat = () => {
        const latency = Date.now() - this.lastHeartbeatAt;
        this.lastHeartbeatAt = Date.now();
        connectionMonitor.recordLatency(latency);
      };
      engine.on("heartbeat", onHeartbeat);
      this.internalCleanups.push(() => engine.off("heartbeat", onHeartbeat));
    }

    // Handle reconnection success
    const onReconnect = (attemptNumber: number) => {
      console.log(`✅ Socket reconnected after ${attemptNumber} attempts`);
      connectionMonitor.recordReconnectSuccess();
      this.state.reconnectAttempts = 0;
      this.state.isReconnecting = false;
      this.notifyListeners();
    };
    (socket as any).on("reconnect", onReconnect);
    this.internalCleanups.push(() => (socket as any).off("reconnect", onReconnect));

    // Handle reconnection attempt
    const onReconnectAttempt = (attemptNumber: number) => {
      console.log(`🔄 Reconnection attempt ${attemptNumber}`);
      this.state.isReconnecting = true;
      connectionMonitor.recordReconnectAttempt(attemptNumber);
      this.notifyListeners();
    };
    (socket as any).on("reconnect_attempt", onReconnectAttempt);
    this.internalCleanups.push(() => (socket as any).off("reconnect_attempt", onReconnectAttempt));

    // Handle reconnection error
    const onReconnectError = (error: Error) => {
      console.error("🔴 Reconnection error:", error.message);
      this.state.lastError = error;
      this.notifyListeners();
    };
    (socket as any).on("reconnect_error", onReconnectError);
    this.internalCleanups.push(() => (socket as any).off("reconnect_error", onReconnectError));

    // Handle reconnection failed
    const onReconnectFailed = () => {
      console.error("🚫 Reconnection failed after all attempts");
      this.state.isReconnecting = false;
      this.state.lastError = new Error("Reconnection failed after all attempts");
      this.notifyListeners();
    };
    (socket as any).on("reconnect_failed", onReconnectFailed);
    this.internalCleanups.push(() => (socket as any).off("reconnect_failed", onReconnectFailed));
  }

  /**
   * Remove all internal listeners registered by setupEventHandlers.
   * Called before replacing the socket to prevent dangling listeners.
   */
  private removeInternalListeners(): void {
    this.internalCleanups.forEach(fn => fn());
    this.internalCleanups = [];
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
      this.removeInternalListeners();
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
