"use client";

import type { PrivyInterface, PrivyProviderProps, UseWalletsInterface } from "@privy-io/react-auth";
import {
    PrivyProvider as BasePrivyProvider,
    usePrivy as usePrivyInternal,
    useWallets as useWalletsInternal,
} from "@privy-io/react-auth";
import type { ReactNode } from "react";

const configuredAppId = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim();
const hasPrivyAppId = Boolean(configuredAppId);
let hasLoggedMissingPrivyWarning = false;

const warnMissingPrivy = (context?: string) => {
    if (process.env.NODE_ENV === "production") {
        return;
    }

    if (hasLoggedMissingPrivyWarning) {
        return;
    }

    const suffix = context ? ` (${context})` : "";
    console.warn(
        `Privy features are disabled because NEXT_PUBLIC_PRIVY_APP_ID is not configured${suffix}. ` +
        "Wallet and social login actions will be skipped in this environment."
    );
    hasLoggedMissingPrivyWarning = true;
};

const fallbackPrivy = new Proxy({}, {
    get: (_target, property: PropertyKey) => {
        switch (property) {
            case "ready":
            case "authenticated":
                return false;
            case "user":
                return null;
            case "wallets":
                return [];
            case "mfaMethods":
                return [];
            case Symbol.toStringTag:
                return "FallbackPrivy";
            default:
                return (..._args: unknown[]) => {
                    warnMissingPrivy(typeof property === "string" ? property : undefined);
                    return undefined;
                };
        }
    },
}) as PrivyInterface;

const fallbackWallets: UseWalletsInterface = {
    wallets: [],
    ready: false,
};

const usePrivyBase: () => PrivyInterface = hasPrivyAppId ? usePrivyInternal : () => fallbackPrivy;
const useWalletsBase: () => UseWalletsInterface = hasPrivyAppId ? useWalletsInternal : () => fallbackWallets;

type SafePrivyProviderProps = Omit<PrivyProviderProps, "appId"> & { appId?: string; children: ReactNode };

export const isPrivyEnabled = hasPrivyAppId;

export function PrivyProvider({ appId, children, ...rest }: SafePrivyProviderProps) {
    const resolvedAppId = (appId ?? configuredAppId)?.trim();

    if (!resolvedAppId) {
        warnMissingPrivy("PrivyProvider");
        return <>{children}</>;
    }

    return (
        <BasePrivyProvider appId={resolvedAppId} {...rest}>
            {children}
        </BasePrivyProvider>
    );
}

export function usePrivy(): PrivyInterface {
    return usePrivyBase();
}

export function useWallets(): UseWalletsInterface {
    return useWalletsBase();
}
