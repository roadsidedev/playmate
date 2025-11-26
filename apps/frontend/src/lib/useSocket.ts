"use client";

import { useEffect, useState, useRef } from "react";
import { Socket } from "socket.io-client";
import {
  initializeSocket,
  getSocket,
  disconnectSocket,
  isSocketConnected,
  onSocketStateChange,
  SocketAuthData,
  getSocketManagerInstance,
} from "./socket";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@onchain-checkers/shared-types";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function useSocket(auth?: SocketAuthData) {
  const [socket, setSocket] = useState<TypedSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Only initialize if we have auth data
    if (!auth) {
      return;
    }

    let isMounted = true;
    let socketInstance: TypedSocket | null = null;

    const setupSocket = async () => {
      try {
        // Check if auth credentials changed - if so, disconnect old socket
        const currentSocket = getSocket();
        if (currentSocket) {
          const currentAuth = currentSocket.auth as SocketAuthData;
          if (
            currentAuth.farcaster_id !== auth.farcaster_id ||
            currentAuth.wallet_address !== auth.wallet_address
          ) {
            console.log("Auth credentials changed, disconnecting old socket");
            disconnectSocket();
          }
        }

        // Initialize new socket
        socketInstance = await initializeSocket(auth);
        if (!isMounted) return;

        if (socketInstance) {
          setSocket(socketInstance);
          setIsConnected(isSocketConnected());
          setError(null);
        } else {
          setSocket(null);
          setIsConnected(false);
          setError(new Error("Failed to initialize socket connection"));
        }

        // Subscribe to manager state changes for real-time updates
        if (unsubscribeRef.current) {
          unsubscribeRef.current();
        }

        unsubscribeRef.current = onSocketStateChange((state) => {
          if (isMounted) {
            setIsConnected(state.connected);
            if (state.lastError) {
              setError(state.lastError);
            }
          }
        });
      } catch (err) {
        if (isMounted) {
          const error = err instanceof Error ? err : new Error(String(err));
          setError(error);
          console.error("Failed to initialize socket:", error);
        }
      }
    };

    setupSocket();

    // Cleanup on unmount
    return () => {
      isMounted = false;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
      // Don't disconnect here - let the socket persist across component remounts
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.farcaster_id, auth?.wallet_address]);

  return {
    socket,
    isConnected,
    error,
    disconnect: disconnectSocket,
  };
}

/**
 * Hook to get socket without initializing (for components that need access but not ownership)
 */
export function useExistingSocket() {
  const [socket, setSocket] = useState<TypedSocket | null>(getSocket());
  const [isConnected, setIsConnected] = useState(isSocketConnected());
  const [error, setError] = useState<Error | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Event-based socket updates (no polling!)
    unsubscribeRef.current = onSocketStateChange((state) => {
      setSocket(state.socket);
      setIsConnected(state.connected);
      if (state.lastError) {
        setError(state.lastError);
      }
    });

    // Initial sync
    const currentSocket = getSocket();
    setSocket(currentSocket);
    setIsConnected(isSocketConnected());

    const manager = getSocketManagerInstance();
    if (manager && "getState" in manager) {
      const state = (manager as any).getState();
      if (state?.lastError) {
        setError(state.lastError);
      }
    }

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
    };
  }, []);

  return {
    socket,
    isConnected,
    error,
  };
}
