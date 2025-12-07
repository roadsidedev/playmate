"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, useAccount, useConnect } from "wagmi";
import { config } from "@/lib/wagmi";
import { useState, useEffect, useMemo, useRef } from "react";
import { ThemeProvider } from "@/lib/ThemeContext";
import { useSocket } from "@/lib/useSocket";
import { BackgroundMusic } from "@/components/BackgroundMusic";
import { useFarcasterContext } from "@/lib/farcaster";
import { PrivyProvider } from "@/lib/privyClient";
import { base, baseSepolia } from "wagmi/chains";

// Determine the chain based on environment
const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 84532;
const defaultChain = chainId === 8453 ? base : baseSepolia;

function SocketInitializer({ children }: { children: React.ReactNode }) {
  const { address, isConnected } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { isFarcaster, user, isReady, hasWalletProvider } = useFarcasterContext();
  const [isMounted, setIsMounted] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const attemptingRef = useRef(false);
  const MAX_AUTO_CONNECT_RETRIES = 5;

  // Ensure client-side only rendering to avoid hydration errors
  useEffect(() => {
    setIsMounted(true);

    // Handle unhandled promise rejections globally
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error("Unhandled promise rejection:", {
        reason: event.reason,
        promise: event.promise,
      });

      // Log detailed error information for debugging
      if (event.reason instanceof Error) {
        console.error("Error details:", {
          name: event.reason.name,
          message: event.reason.message,
          stack: event.reason.stack,
        });
      }
    };

    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  useEffect(() => {
    if (isConnected) {
      attemptingRef.current = false;
      setRetryCount(0);
    }
  }, [isConnected]);

  useEffect(() => {
    if (!isFarcaster || !hasWalletProvider) {
      attemptingRef.current = false;
      setRetryCount(0);
    }
  }, [isFarcaster, hasWalletProvider]);

  // Auto-connect wallet when in Farcaster environment
  useEffect(() => {
    const shouldAttempt =
      isMounted &&
      isReady &&
      hasWalletProvider &&
      isFarcaster &&
      !!user &&
      !isConnected &&
      connectors.length > 0 &&
      retryCount < MAX_AUTO_CONNECT_RETRIES;

    if (!shouldAttempt) {
      return;
    }

    if (attemptingRef.current) {
      return;
    }

    const connector =
      connectors.find((item) => item.id === "farcaster") ?? connectors[0];

    if (!connector) {
      return;
    }

    attemptingRef.current = true;
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (cancelled) {
        return;
      }

      try {
        if (connector.getProvider) {
          const provider = await connector.getProvider();
          if (!provider) {
            throw new Error("Farcaster wallet provider not available");
          }

          const providerAny = provider as any;
          if (typeof providerAny?.request === "function") {
            try {
              const accounts = await providerAny.request({ method: "eth_accounts" });
              if ((!Array.isArray(accounts) || accounts.length === 0) && !cancelled) {
                await providerAny.request({ method: "eth_requestAccounts" });
              }
            } catch (accountError) {
              console.warn("Farcaster provider account warmup failed:", accountError);
            }
          }
        }

        console.log("🎯 Farcaster detected, auto-connecting wallet for FID:", user.fid);
        await connectAsync({ connector });

        if (!cancelled) {
          setRetryCount(0);
        }
      } catch (error) {
        if (!cancelled) {
          console.error(
            `Failed to auto-connect Farcaster wallet (attempt ${retryCount + 1}/${MAX_AUTO_CONNECT_RETRIES}):`,
            error
          );

          if (retryCount + 1 < MAX_AUTO_CONNECT_RETRIES) {
            setRetryCount((prev) => prev + 1);
          } else {
            setRetryCount(MAX_AUTO_CONNECT_RETRIES);
          }
        }
      } finally {
        if (!cancelled) {
          attemptingRef.current = false;
        }
      }
    }, 75);

    return () => {
      cancelled = true;
      attemptingRef.current = false;
      clearTimeout(timer);
    };
  }, [
    connectors,
    connectAsync,
    hasWalletProvider,
    isConnected,
    isFarcaster,
    isMounted,
    isReady,
    retryCount,
    user,
  ]);

  // Memoize auth data to prevent unnecessary re-renders
  const auth = useMemo(() => {
    if (!isMounted || !isConnected || !address) return undefined;
    return {
      farcaster_id: isFarcaster && user ? user.fid.toString() : address,
      wallet_address: address,
      username: isFarcaster && user ? user.username : undefined,
      display_name: isFarcaster && user ? user.displayName : undefined,
      pfp_url: isFarcaster && user ? user.pfpUrl : undefined,
    };
  }, [isMounted, isConnected, address, isFarcaster, user]);

  // Initialize socket when wallet is connected (with optimistic connection)
  useSocket(auth);

  useEffect(() => {
    if (isMounted && isConnected && address) {
      console.log("🔌 Socket connection initiated for wallet:", address);
      if (isFarcaster && user) {
        console.log("📱 Farcaster user:", user.username || user.fid);
      }
    }
  }, [isMounted, isConnected, address, isFarcaster, user]);

  // Don't initialize socket until mounted client-side
  if (!isMounted) {
    return <>{children}</>;
  }

  // Wrap children with BackgroundMusic provider when connected
  if (isConnected) {
    return <BackgroundMusic>{children}</BackgroundMusic>;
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
      <PrivyProvider
          config={{
              // Appearance
              appearance: {

          accentColor: "#6366f1",
          logo: "/logo.png",
        },
        // Login methods
        loginMethods: ["email", "google", "twitter", "discord", "farcaster", "wallet"],
        // Embedded wallet configuration
        embeddedWallets: {
          ethereum: {
            createOnLogin: "users-without-wallets",
          },
        },
        // Default chain
        defaultChain: defaultChain,
        // Supported chains
        supportedChains: [base, baseSepolia],
      }}
    >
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
    </PrivyProvider>
  );
}
