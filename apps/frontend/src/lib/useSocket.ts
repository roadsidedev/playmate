"use client";

import { useEffect, useState } from "react";
import { Socket } from "socket.io-client";
import {
  initializeSocket,
  getSocket,
  disconnectSocket,
  isSocketConnected,
  SocketAuthData,
} from "./socket";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@onchain-checkers/shared-types";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function useSocket(auth?: SocketAuthData) {
  const [socket, setSocket] = useState<TypedSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    // Only initialize if we have auth data
    if (!auth) {
      return;
    }

    const socketInstance = initializeSocket(auth);
    setSocket(socketInstance);

    // Update connection state
    const updateConnectionState = () => {
      setIsConnected(isSocketConnected());
    };

    socketInstance.on("connect", updateConnectionState);
    socketInstance.on("disconnect", updateConnectionState);

    // Initial state
    updateConnectionState();

    // Cleanup on unmount
    return () => {
      socketInstance.off("connect", updateConnectionState);
      socketInstance.off("disconnect", updateConnectionState);
      // Don't disconnect here - let the socket persist across component remounts
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.farcaster_id, auth?.wallet_address]);

  return {
    socket,
    isConnected,
    disconnect: disconnectSocket,
  };
}

/**
 * Hook to get socket without initializing (for components that need access but not ownership)
 */
export function useExistingSocket() {
  const [socket, setSocket] = useState<TypedSocket | null>(getSocket());
  const [isConnected, setIsConnected] = useState(isSocketConnected());

  useEffect(() => {
    const updateConnectionState = () => {
      setIsConnected(isSocketConnected());
    };

    // Poll for socket initialization with faster interval for better responsiveness
    const checkSocketInterval = setInterval(() => {
      const currentSocket = getSocket();
      if (currentSocket && currentSocket !== socket) {
        setSocket(currentSocket);
        updateConnectionState();
      }
    }, 50); // Check every 50ms (reduced from 100ms)

    // Set up listeners if socket exists
    if (socket) {
      updateConnectionState();
      socket.on("connect", updateConnectionState);
      socket.on("disconnect", updateConnectionState);
    }

    return () => {
      clearInterval(checkSocketInterval);
      if (socket) {
        socket.off("connect", updateConnectionState);
        socket.off("disconnect", updateConnectionState);
      }
    };
  }, [socket]);

  return {
    socket,
    isConnected,
  };
}
