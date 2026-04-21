"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider as PrivyWagmiProvider } from "@privy-io/wagmi";
import { WagmiProvider as WagmiProviderCore, createConfig as createWagmiConfig, http, useAccount, useConnect, useSignMessage } from "wagmi";
import { config as privyWagmiConfig } from "@/lib/wagmi";
import { farcasterWagmiConfig } from "@/lib/farcasterWagmi";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { ThemeProvider } from "@/lib/ThemeContext";
import { useSocket } from "@/lib/useSocket";
import { onSocketStateChange } from "@/lib/socket";
import { BackgroundMusic } from "@/components/BackgroundMusic";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { base, baseSepolia } from "wagmi/chains";
import { Toaster } from "sonner";
import { sdk } from "@farcaster/miniapp-sdk";
import { useTurnstile } from "@/hooks/useTurnstile";
import { useSocketStore } from "@/stores/socketStore";

// Determine the chain based on environment
const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 84532;
const defaultChain = chainId === 8453 ? base : baseSepolia;

/**
 * MiniApp context for sharing state across components
 */
interface MiniAppContextType {
  isMiniApp: boolean;
  isBaseApp: boolean;
  farcasterUser: { fid: number; username?: string; displayName?: string; pfpUrl?: string } | null;
  isReady: boolean;
}

const MiniAppContext = React.createContext<MiniAppContextType>({
  isMiniApp: false,
  isBaseApp: false,
  farcasterUser: null,
  isReady: false,
});

export const useMiniAppContext = () => React.useContext(MiniAppContext);



/**
 * MiniApp Initializer - Handles Farcaster/BaseApp SDK initialization
 * 
 * Key responsibilities:
 * 1. Detect if running in MiniApp context (Farcaster or BaseApp)
 * 2. Call sdk.actions.ready() to dismiss splash screen
 * 3. Extract user context from SDK
 * 4. Auto-connect to Farcaster wallet when in MiniApp
 */
function MiniAppInitializer({ children }: { children: React.ReactNode }) {
  const [isMiniApp, setIsMiniApp] = useState(false);
  const [isBaseApp, setIsBaseApp] = useState(false);
  const [farcasterUser, setFarcasterUser] = useState<MiniAppContextType["farcasterUser"]>(null);
  const [isReady, setIsReady] = useState(false);
  const { connect, connectors } = useConnect();
  const { isConnected } = useAccount();
  const initRef = useRef(false);

  useEffect(() => {
    // Only run once
    if (initRef.current) return;
    initRef.current = true;

    const initMiniApp = async () => {
      try {
        // Check if we're in a MiniApp context
        const inMiniApp = await sdk.isInMiniApp();
        setIsMiniApp(inMiniApp);

        if (inMiniApp) {
          console.log("🎯 Running in Farcaster MiniApp context");

          // Get context from SDK (contains user info) - context is synchronous after SDK init
          // but we check if properties exist to be safe
          const context = sdk.context;
          if (context && typeof context === 'object' && 'user' in context) {
            const user = (context as any).user;
            if (user) {
              console.log("👤 Farcaster user:", user.username || user.fid);
              setFarcasterUser({
                fid: user.fid,
                username: user.username,
                displayName: user.displayName,
                pfpUrl: user.pfpUrl,
              });

              // Detect BaseApp (Base's version of MiniApps)
              // BaseApp context can be detected via client info
              const client = (context as any).client;
              const isBaseAppContext = client?.clientFid === 9152; // Base's FID
              setIsBaseApp(isBaseAppContext);
              if (isBaseAppContext) {
                console.log("📱 Running in BaseApp context");
              }
            }
          }

          // Auto-connect to Farcaster wallet if not already connected
          if (!isConnected && connectors.length > 0) {
            const farcasterConnector = connectors.find(
              (c) => c.id === "farcasterMiniApp" || c.name === "Farcaster"
            );
            if (farcasterConnector) {
              console.log("🔗 Auto-connecting to Farcaster wallet");
              try {
                await connect({ connector: farcasterConnector });
              } catch (err) {
                console.warn("Auto-connect failed, user may need to manually connect:", err);
              }
            }
          }

          // CRITICAL: Signal to Farcaster that app is ready to display
          // This hides the splash screen
          await sdk.actions.ready();
          console.log("✅ MiniApp ready signal sent");
        }

        setIsReady(true);
      } catch (error) {
        console.error("MiniApp initialization error:", error);
        setIsReady(true); // Continue even if detection fails
      }
    };

    initMiniApp();
  }, [connect, connectors, isConnected]);

  const contextValue = useMemo(
    () => ({ isMiniApp, isBaseApp, farcasterUser, isReady }),
    [isMiniApp, isBaseApp, farcasterUser, isReady]
  );

  return (
    <MiniAppContext.Provider value={contextValue}>
      {children}
    </MiniAppContext.Provider>
  );
}

function SocketInitializer({ children }: { children: React.ReactNode }) {
  // isWalletConnected = wagmi wallet address is available (not the socket state)
  const { address, isConnected: isWalletConnected } = useAccount();
  const { user, isAuthenticated, isFarcasterUser } = usePrivyAuth();
  const { getAccessToken } = usePrivy();
  const { signMessageAsync } = useSignMessage();
  const {
    socket: socketInstance,
    isConnected: isSocketConnected,
    setVerified,
    setRequestSignature,
  } = useSocketStore();
  const [isMounted, setIsMounted] = useState(false);
  const [walletSignature, setWalletSignature] = useState<string | undefined>(undefined);
  const [walletSignatureMessage, setWalletSignatureMessage] = useState<string | undefined>(undefined);
  const [isSigning, setIsSigning] = useState(false);
  const [privyAccessToken, setPrivyAccessToken] = useState<string | null>(null);
  const privyTokenRef = useRef<string | null>(null);
  const socketRef = useRef<typeof socketInstance | null>(null);

  // Obtain a Turnstile human-verification token before connecting.
  // `ready` is true immediately when NEXT_PUBLIC_TURNSTILE_SITE_KEY is absent.
  const { token: turnstile_token, ready: turnstileReady } = useTurnstile();

  // Wait for a wallet-connected socket then emit verify_wallet and await backend ACK.
  // Called by requestSignature to guarantee the backend has confirmed verification
  // before game creation proceeds — prevents the anonymous-socket race condition.
  const ensureBackendVerified = useCallback(async (): Promise<void> => {
    const isWalletSocket = (s: any): boolean =>
      !!s?.connected && /^0x[a-fA-F0-9]{40}$/.test(s.auth?.wallet_address ?? '');

    let currentSocket: any = socketRef.current;
    if (!isWalletSocket(currentSocket)) {
      console.log('[SocketInitializer] Waiting for wallet socket reconnect before verifying...');
      currentSocket = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error('Wallet socket reconnect timeout')),
          8000
        );
        const check = () => {
          const s = socketRef.current;
          if (isWalletSocket(s)) {
            clearTimeout(timeout);
            unsubscribe();
            resolve(s);
          }
        };
        const unsubscribe = onSocketStateChange(check);
        check();
      });
    }

    const token = privyTokenRef.current;
    if (!currentSocket || !token) return;

    const verified = await new Promise<boolean>((resolve) => {
      currentSocket.emit(
        'verify_wallet',
        { privy_access_token: token },
        (res: { verified: boolean }) => resolve(res.verified)
      );
    });

    if (verified) {
      setVerified(true);
    } else {
      throw new Error('Backend wallet verification failed');
    }
  }, [setVerified]);

  // Exposed method to trigger signing
  const requestSignature = useCallback(async () => {
    if (!isWalletConnected || !address || isSigning) return;

    try {
      setIsSigning(true);
      const timestamp = new Date().toISOString();
      const farcaster_id = isFarcasterUser && user?.farcasterFid ? user.farcasterFid.toString() : address;
      const message = `playmate:auth:${farcaster_id}:${timestamp}`;
      
      console.log("[SocketInitializer] Requesting wallet verification signature...");
      const signature = await signMessageAsync({ message });
      
      setWalletSignature(signature);
      setWalletSignatureMessage(message);
      
      // Cache for future use (24h validity on backend)
      const cacheKey = `wallet_sig_${address.toLowerCase()}`;
      localStorage.setItem(cacheKey, JSON.stringify({
        signature,
        message,
        timestamp,
        address
      }));
      
      console.log("[SocketInitializer] Wallet verification signature obtained and cached");

      // CRITICAL: Ensure backend confirms wallet verification before returning.
      // The socket may be anonymous and need to reconnect with the new signature first.
      await ensureBackendVerified();

      return signature;
    } catch (err) {
      console.error("[SocketInitializer] Failed to sign auth message:", err);
      throw err;
    } finally {
      setIsSigning(false);
    }
  }, [isWalletConnected, address, isSigning, isFarcasterUser, user, signMessageAsync, ensureBackendVerified]);

  // Sync requestSignature with store
  useEffect(() => {
    setRequestSignature(requestSignature);
    return () => setRequestSignature(null);
  }, [requestSignature, setRequestSignature]);

  // Keep refs current so async callbacks never capture stale closures
  useEffect(() => { privyTokenRef.current = privyAccessToken; }, [privyAccessToken]);
  useEffect(() => { socketRef.current = socketInstance; }, [socketInstance]);

  // Auto-fetch Privy access token when the user is authenticated.
  // Refreshed every 10 min (tokens expire at ~15 min); does NOT trigger a socket
  // reconnect — post-connect verification is done via the verify_wallet event below.
  useEffect(() => {
    if (!isAuthenticated) {
      setPrivyAccessToken(null);
      return;
    }
    let cancelled = false;
    const fetchToken = async () => {
      try {
        const token = await getAccessToken();
        if (!cancelled) setPrivyAccessToken(token);
      } catch (err) {
        console.warn("[SocketInitializer] Could not get Privy access token:", err);
      }
    };
    fetchToken();
    const interval = setInterval(fetchToken, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isAuthenticated, getAccessToken]);

  // Server-confirmed wallet verification via Privy JWT.
  // Emits verify_wallet on the EXISTING socket (no reconnect) whenever the token
  // or socket connection state changes.  isVerified is only set true after the
  // server ACK confirms the wallet, ensuring create_game is never sent prematurely.
  useEffect(() => {
    if (!privyAccessToken || !isSocketConnected || !socketInstance?.connected) return;
    (socketInstance as any).emit(
      "verify_wallet",
      { privy_access_token: privyAccessToken },
      (res: { verified: boolean }) => {
        if (res.verified) setVerified(true);
      }
    );
  }, [privyAccessToken, isSocketConnected, socketInstance, setVerified]);

  // NOTE: isVerified is only set via backend ACK (verify_wallet event above or
  // ensureBackendVerified in requestSignature). The old EIP-191 fallback that
  // set isVerified=true immediately on walletSignature state was removed because
  // it fired before the socket reconnected, causing the WALLET_VERIFICATION_REQUIRED
  // race condition in GuidedLobby.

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

  // Handle wallet verification signature for competitive games
  useEffect(() => {
    const signAuthMessage = async () => {
      if (!isMounted || !isWalletConnected || !address || walletSignature || isSigning) return;

      try {
        // Try to recover signature from localStorage first to avoid double sign-in
        const cacheKey = `wallet_sig_${address.toLowerCase()}`;
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const { signature, message, timestamp } = JSON.parse(cached);
          const msgAge = Date.now() - new Date(timestamp).getTime();
          
          // If cached signature is less than 23 hours old (leaving buffer), use it
          if (msgAge < 23 * 60 * 60 * 1000) {
            console.log("[SocketInitializer] Using cached wallet verification signature");
            setWalletSignature(signature);
            setWalletSignatureMessage(message);
            return;
          }
        }

        // Only auto-sign if we are in a Farcaster environment (where it's often silent)
        // or if we have no signature and the user is on a page that might need it.
        // For now, let's keep it manual-only or triggered by specific actions
        // to avoid friction on the home page.
        // We'll just return here and let components like Lobby trigger it.
        console.log("[SocketInitializer] Skipping automatic signature request to avoid friction");
      } catch (err) {
        console.warn("[SocketInitializer] Failed to check cached signature:", err);
      }
    };

    signAuthMessage();
  }, [isMounted, isWalletConnected, address, walletSignature]);

  // Memoize auth data - allow anonymous connections for explore mode
  const auth = useMemo(() => {
    if (!isMounted || !turnstileReady) return undefined;

    let baseAuth: any;

    // For connected users (via Privy/Wallet)
    if (isWalletConnected && address && user) {
      baseAuth = {
        // Use Farcaster FID if available, otherwise wallet address
        farcaster_id: isFarcasterUser && user.farcasterFid ? user.farcasterFid.toString() : address,
        wallet_address: address,
        username: user.name,
        display_name: user.name,
        pfp_url: user.avatar,
      };
    } else if (isWalletConnected && address) {
      // Fallback if Privy user object isn't fully ready but Wagmi is connected
      baseAuth = {
        farcaster_id: address,
        wallet_address: address,
        username: undefined,
        display_name: undefined,
        pfp_url: undefined,
      };
    } else if (typeof window !== 'undefined') {
      // For anonymous users (explore mode), generate a session-based ID
      let sessionId = sessionStorage.getItem('anonymous_session_id');
      if (!sessionId) {
        sessionId = `anon_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        sessionStorage.setItem('anonymous_session_id', sessionId);
      }
      baseAuth = {
        farcaster_id: sessionId,
        wallet_address: sessionId, // Use session ID as placeholder
        username: 'Guest',
        display_name: 'Guest Player',
        pfp_url: undefined,
      };
    }

    if (baseAuth) {
      return {
        ...baseAuth,
        turnstile_token,
        privy_access_token: privyAccessToken ?? undefined,
        wallet_signature: walletSignature,
        wallet_signature_message: walletSignatureMessage,
      };
    }

    return undefined;
  }, [isMounted, turnstileReady, isWalletConnected, address, user, isFarcasterUser, turnstile_token, privyAccessToken, walletSignature, walletSignatureMessage]);

  // Initialize socket for all users (connected or anonymous)
  useSocket(auth);

  useEffect(() => {
    if (isMounted && isWalletConnected && address) {
      console.log("🔌 Socket connection initiated for wallet:", address);
      if (isFarcasterUser && user) {
        console.log("📱 Farcaster user:", user.name || user.farcasterFid);
      }
    } else if (isMounted && auth) {
      console.log("🔌 Socket connection initiated for anonymous user");
    }
  }, [isMounted, isWalletConnected, address, isFarcasterUser, user, auth]);

  // Don't initialize socket until mounted client-side
  if (!isMounted) {
    return <>{children}</>;
  }

  // Always enable BackgroundMusic for explore-first UX
  return <BackgroundMusic>{children}</BackgroundMusic>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15 * 1000, // 15 seconds - faster updates for responsive UX
        gcTime: 5 * 60 * 1000, // 5 minutes garbage collection
        retry: 2,
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
        refetchOnWindowFocus: false, // Prevent refetch when switching tabs
        refetchOnReconnect: 'always', // Always refetch on reconnect for data freshness
        networkMode: 'offlineFirst', // Better offline resilience
        structuralSharing: true, // Enable memo optimization
        },
      mutations: {
        retry: 1,
        networkMode: 'offlineFirst',
      },
    },
  }));
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const privyAppId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

  const fallbackWagmiConfig = useMemo(() => {
    const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || "https://sepolia.base.org";

    return createWagmiConfig({
      chains: [base, baseSepolia],
      transports: {
        [base.id]: http(rpcUrl, { timeout: 60_000 }),
        [baseSepolia.id]: http(rpcUrl, { timeout: 60_000 }),
      },
      ssr: true,
    });
  }, []);

  const SelectedWagmiProvider = privyAppId ? (PrivyWagmiProvider as any) : (WagmiProviderCore as any);
  const selectedWagmiConfig = privyAppId ? privyWagmiConfig : fallbackWagmiConfig;

  const appProviders = (
    <QueryClientProvider client={queryClient}>
      <SelectedWagmiProvider config={selectedWagmiConfig}>
        <ThemeProvider>
          {isMounted ? (
            <MiniAppInitializer>
              <SocketInitializer>
                {children}
                <Toaster position="top-center" richColors />
              </SocketInitializer>
            </MiniAppInitializer>
          ) : (
            children
          )}
        </ThemeProvider>
      </SelectedWagmiProvider>
    </QueryClientProvider>
  );

  // Allow builds (and local dev) to succeed even when Privy isn't configured.
  if (!privyAppId) {
    return appProviders;
  }

  return (
    <PrivyProvider
      appId={privyAppId}
      config={{
        // Appearance
        appearance: {
          theme: "dark",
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
      {appProviders}
    </PrivyProvider>
  );
}
