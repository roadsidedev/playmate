"use client";

import { usePrivy, useWallets } from "@/lib/privyClient";
import { useCallback, useMemo } from "react";

export interface PrivyAuthUser {
    id: string;
    email?: string;
    name?: string;
    avatar?: string;
    walletAddress?: string;
    loginMethod?: "google" | "twitter" | "discord" | "email" | "farcaster" | "wallet";
}

export interface UsePrivyAuthReturn {
    // State
    isReady: boolean;
    isAuthenticated: boolean;
    isLoading: boolean;
    user: PrivyAuthUser | null;
    walletAddress: string | undefined;

    // Actions
    login: () => void;
    logout: () => Promise<void>;
    connectWallet: () => void;

    // Explore-first helpers
    requireAuth: (callback: () => void) => void;
}

/**
 * Custom hook for Privy authentication with explore-first UX.
 * Users can browse the app without connecting; auth is triggered when needed.
 */
export function usePrivyAuth(): UsePrivyAuthReturn {
    const {
        ready,
        authenticated,
        login,
        logout,
        user,
        connectWallet
    } = usePrivy();

    const { wallets } = useWallets();

    // Get the embedded or connected wallet address
    const walletAddress = useMemo(() => {
        if (!wallets || wallets.length === 0) return undefined;
        // Prefer embedded wallet, fallback to first connected wallet
        const embedded = wallets.find(w => w.walletClientType === "privy");
        return embedded?.address || wallets[0]?.address;
    }, [wallets]);

    // Map Privy user to our user type
    const mappedUser = useMemo((): PrivyAuthUser | null => {
        if (!user) return null;

        // Determine login method
        let loginMethod: PrivyAuthUser["loginMethod"];
        if (user.google) loginMethod = "google";
        else if (user.twitter) loginMethod = "twitter";
        else if (user.discord) loginMethod = "discord";
        else if (user.email) loginMethod = "email";
        else if (user.farcaster) loginMethod = "farcaster";
        else loginMethod = "wallet";

        return {
            id: user.id,
            email: user.email?.address,
            name: user.google?.name || user.twitter?.name || user.farcaster?.displayName || undefined,
            avatar: user.twitter?.profilePictureUrl || user.farcaster?.pfp || undefined,
            walletAddress,
            loginMethod,
        };
    }, [user, walletAddress]);

    // Explore-first: require auth before performing action
    const requireAuth = useCallback((callback: () => void) => {
        if (authenticated) {
            callback();
        } else {
            // Login, then execute callback when authenticated
            login();
            // Note: callback will need to be re-triggered after login completes
            // The calling component should handle this via useEffect
        }
    }, [authenticated, login]);

    return {
        isReady: ready,
        isAuthenticated: authenticated,
        isLoading: !ready,
        user: mappedUser,
        walletAddress,
        login,
        logout,
        connectWallet,
        requireAuth,
    };
}
