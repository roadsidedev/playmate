"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import sdk from "@farcaster/miniapp-sdk";

interface FarcasterUser {
  fid: number;
  username?: string;
  displayName?: string;
  pfpUrl?: string;
}

interface FarcasterContextType {
  isInFarcaster: boolean;
  isReady: boolean;
  user: FarcasterUser | null;
  context: any | null;
  error: string | null;
  signIn: () => Promise<void>;
  signOut: () => void;
}

const FarcasterContext = createContext<FarcasterContextType | undefined>(
  undefined,
);

export function FarcasterProvider({ children }: { children: ReactNode }) {
  const [isInFarcaster, setIsInFarcaster] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [user, setUser] = useState<FarcasterUser | null>(null);
  const [context, setContext] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Check if we're in a Farcaster environment
    const checkFarcasterEnvironment = async () => {
      try {
        // Detect if running inside Farcaster
        const isFC =
          typeof window !== "undefined" &&
          (window.parent !== window ||
            navigator.userAgent.includes("Farcaster"));

        setIsInFarcaster(isFC);

        if (isFC) {
          // CRITICAL: Call ready() immediately to prevent splash screen timeout
          sdk.actions.ready();

          // Initialize Farcaster SDK
          const ctx = await sdk.context;
          setContext(ctx);

          // Get user info from context
          if (ctx.user) {
            setUser({
              fid: ctx.user.fid,
              username: ctx.user.username,
              displayName: ctx.user.displayName,
              pfpUrl: ctx.user.pfpUrl,
            });
          }

          setIsReady(true);
        } else {
          // Not in Farcaster, ready immediately
          setIsReady(true);
        }
      } catch (err) {
        console.error("Error initializing Farcaster:", err);
        setError(
          err instanceof Error ? err.message : "Failed to initialize Farcaster",
        );
        // Call ready even on error to prevent infinite loading
        if (isInFarcaster) {
          try {
            sdk.actions.ready();
          } catch (readyErr) {
            console.error("Failed to call sdk.actions.ready():", readyErr);
          }
        }
        setIsReady(true); // Still mark as ready to not block the app
      }
    };

    checkFarcasterEnvironment();
  }, []);

  const signIn = async () => {
    // For Farcaster, user is already authenticated via the context
    // This is a no-op but kept for API consistency
    if (isInFarcaster && context?.user) {
      setUser({
        fid: context.user.fid,
        username: context.user.username,
        displayName: context.user.displayName,
        pfpUrl: context.user.pfpUrl,
      });
    }
  };

  const signOut = () => {
    // In Farcaster context, we can't really sign out
    // User would need to close the mini app
    if (!isInFarcaster) {
      setUser(null);
    }
  };

  return (
    <FarcasterContext.Provider
      value={{
        isInFarcaster,
        isReady,
        user,
        context,
        error,
        signIn,
        signOut,
      }}
    >
      {children}
    </FarcasterContext.Provider>
  );
}

export function useFarcaster() {
  const context = useContext(FarcasterContext);
  if (context === undefined) {
    throw new Error("useFarcaster must be used within a FarcasterProvider");
  }
  return context;
}
