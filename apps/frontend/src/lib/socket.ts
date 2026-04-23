import { getSocketManager, type SocketManager } from "./socketManager";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@playmate/shared-types";
import { Socket } from "socket.io-client";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface SocketAuthData {
  farcaster_id?: string | null;
  wallet_address?: string | null;
  username?: string;
  display_name?: string;
  pfp_url?: string;
  /** Privy short-lived access token — verified server-side via PrivyVerificationService. */
  privy_access_token?: string;
  /** Optional EIP-191 wallet ownership proof — fallback for non-Privy flows. */
  wallet_signature?: string;
  wallet_signature_message?: string;
  /** Cloudflare Turnstile challenge token — obtained from useTurnstile() hook. */
  turnstile_token?: string;
}

let socketManager: SocketManager | null = null;

/**
 * Initialize Socket.IO connection with authentication
 */
export async function initializeSocket(auth: SocketAuthData): Promise<TypedSocket | null> {
  const SOCKET_URL =
    process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:3001";

  socketManager = getSocketManager({
    maxReconnectAttempts: 15,
    initialReconnectDelay: 1000, // Start with 1s delay
    maxReconnectDelay: 30000,    // Max 30s delay
    reconnectJitter: 0.3,        // 30% jitter
    pingInterval: 10000,         // Client ping every 10s
    pongTimeout: 5000,           // Expect pong within 5s
  });

  const socket = await socketManager.initialize(auth, SOCKET_URL);
  return socket;
}

/**
 * Get the current socket instance
 */
export function getSocket(): TypedSocket | null {
  if (!socketManager) return null;
  return socketManager.getSocket() as TypedSocket | null;
}

/**
 * Get socket manager instance
 */
export function getSocketManagerInstance(): SocketManager | null {
  return socketManager;
}

/**
 * Disconnect the socket
 */
export function disconnectSocket(): void {
  if (socketManager) {
    socketManager.disconnect();
    socketManager = null;
  }
}

/**
 * Check if socket is connected
 */
export function isSocketConnected(): boolean {
  if (!socketManager) return false;
  return socketManager.isConnected();
}

/**
 * Subscribe to socket state changes
 */
export function onSocketStateChange(callback: (state: any) => void): () => void {
  if (!socketManager) {
    socketManager = getSocketManager();
  }
  return socketManager.onStateChange(callback);
}
