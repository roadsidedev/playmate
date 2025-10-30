"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, useAccount } from "wagmi";
import { config } from "@/lib/wagmi";
import { useState, useEffect, useMemo } from "react";
import { ThemeProvider } from "@/lib/ThemeContext";
import { useSocket } from "@/lib/useSocket";

function SocketInitializer({ children }: { children: React.ReactNode }) {
  const { address, isConnected } = useAccount();
  const [isMounted, setIsMounted] = useState(false);

  // Ensure client-side only rendering to avoid hydration errors
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Memoize auth data to prevent unnecessary re-renders
  const auth = useMemo(() => {
    if (!isMounted || !isConnected || !address) return undefined;
    return {
      farcaster_id: address, // Using wallet address as farcaster_id for now
      wallet_address: address,
    };
  }, [isMounted, isConnected, address]);

  // Initialize socket when wallet is connected
  useSocket(auth);

  useEffect(() => {
    if (isMounted && isConnected && address) {
      console.log("🔌 Initializing socket for wallet:", address);
    }
  }, [isMounted, isConnected, address]);

  // Don't initialize socket until mounted client-side
  if (!isMounted) {
    return <>{children}</>;
  }

  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          {isMounted ? (
            <SocketInitializer>
              {children}
            </SocketInitializer>
          ) : (
            children
          )}
        </ThemeProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
