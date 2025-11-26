import { io, Socket } from "socket.io-client";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@onchain-checkers/shared-types";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface SocketManagerConfig {
  maxReconnectAttempts?: number;
  initialReconnectDelay?: number;
  maxReconnectDelay?: number;
  reconnectJitter?: number;
}

interface ConnectionState {
  socket: TypedSocket | null;
  connected: boolean;
  reconnectAttempts: number;
  isReconnecting: boolean;
  lastError: Error | null;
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
  };
  private listeners: Set<(state: ConnectionState) => void> = new Set();
  private eventListeners: Map<string, Set<Function>> = new Map();
  private disconnectTimeout: NodeJS.Timeout | null = null;
  private reconnectPromise: Promise<TypedSocket | null> | null = null;

  constructor(config: SocketManagerConfig = {}) {
    this.config = {
      maxReconnectAttempts: config.maxReconnectAttempts ?? 15,
      initialReconnectDelay: config.initialReconnectDelay ?? 500,
      maxReconnectDelay: config.maxReconnectDelay ?? 30000,
      reconnectJitter: config.reconnectJitter ?? 0.3,
    };
  }

  /**
   * Initialize socket connection with auth
   */
  async initialize(
    auth: any,
    socketUrl: string = "http://localhost:3001",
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
    socketUrl: string,
  ): Promise<TypedSocket | null> {
    try {
      // Disconnect existing socket if any
      if (this.socket) {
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
        timeout: 10000,
        randomizationFactor: this.config.reconnectJitter,
      });

      // CRITICAL FIX: Update state immediately so hooks get the socket instance
      this.state.socket = this.socket;

      this.setupEventHandlers();

      // Wait for connection with timeout
      return await this.waitForConnection(10000);
    } catch (error) {
      console.error("Failed to create socket connection:", error);
      this.state.lastError =
        error instanceof Error ? error : new Error(String(error));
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
      this.notifyListeners();
    });

    // Connection lost
    this.socket.on("disconnect", (reason: string) => {
      console.log("❌ Socket disconnected:", reason);
      this.state.connected = false;
      this.notifyListeners();

      // Don't reconnect if disconnect was intentional
      if (
        reason === "io client namespace disconnect" ||
        reason === "namespace disconnect"
      ) {
        return;
      }

      // Schedule auto-reconnect with exponential backoff
      this.scheduleReconnect();
    });

    // Connection error
    this.socket.on("connect_error", (error) => {
      console.error("🔴 Socket connection error:", error.message);

      // Distinguish error types for better logging
      const errorMessage = error.message.toLowerCase();
      if (errorMessage.includes("cors")) {
        console.error("CORS Error: Check backend CORS configuration");
      } else if (
        errorMessage.includes("unauthorized") ||
        errorMessage.includes("auth")
      ) {
        console.error("Authentication Error: Check credentials");
      } else if (
        errorMessage.includes("database") ||
        errorMessage.includes("timeout")
      ) {
        console.warn("Server temporarily unavailable, retrying...");
      }

      this.state.lastError = error;
      this.state.reconnectAttempts++;
      this.notifyListeners();
    });

    // Socket-level error
    this.socket.on("error", (error) => {
      console.error("🔴 Socket error:", error);
      this.state.lastError =
        error instanceof Error ? error : new Error(String(error));
      this.notifyListeners();
    });

    // Heartbeat - respond to server pings
    this.socket.on("ping" as any, () => {
      if (this.socket) {
        this.socket.emit("pong" as any);
      }
    });
  }

  /**
   * Schedule reconnection with exponential backoff
   */
  private scheduleReconnect(): void {
    if (this.disconnectTimeout) {
      return; // Already scheduled
    }

    if (this.state.reconnectAttempts >= this.config.maxReconnectAttempts) {
      console.error("🚫 Max reconnection attempts exceeded");
      this.state.lastError = new Error("Max reconnection attempts exceeded");
      this.notifyListeners();
      return;
    }

    this.state.isReconnecting = true;
    this.notifyListeners();

    // Exponential backoff with jitter
    const baseDelay = Math.min(
      this.config.initialReconnectDelay *
        Math.pow(2, this.state.reconnectAttempts),
      this.config.maxReconnectDelay,
    );

    const jitter = baseDelay * this.config.reconnectJitter * Math.random();
    const delay = Math.floor(baseDelay + jitter);

    console.log(
      `Reconnecting in ${delay}ms (attempt ${this.state.reconnectAttempts + 1}/${this.config.maxReconnectAttempts})`,
    );

    this.disconnectTimeout = setTimeout(() => {
      this.disconnectTimeout = null;
      if (this.socket) {
        this.state.isReconnecting = true;
        this.socket.connect();
        this.notifyListeners();
      }
    }, delay);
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

    this.state = {
      socket: null,
      connected: false,
      reconnectAttempts: 0,
      isReconnecting: false,
      lastError: null,
    };

    // Clear event listeners
    this.eventListeners.clear();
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
    handler: (...args: any[]) => void,
  ): () => void {
    if (!this.socket) {
      console.warn(
        `Cannot register listener for "${String(event)}" - no socket`,
      );
      return () => {};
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
      console.error(
        `Error registering listener for "${String(event)}":`,
        error,
      );
      return () => {};
    }
  }

  /**
   * Register one-time event listener
   */
  once<T extends keyof ServerToClientEvents>(
    event: T,
    handler: (...args: any[]) => void,
  ): () => void {
    if (!this.socket) {
      return () => {};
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
