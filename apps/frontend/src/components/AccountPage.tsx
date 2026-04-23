"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { usePrivy } from "@privy-io/react-auth";
import { useUserProfile, AvatarDisplay } from "@/lib/useUserProfile";
import { PerformanceStats } from "./account/PerformanceStats";
import { PlayHistory } from "./account/PlayHistory";
import { WalletManagement } from "./account/WalletManagement";
import { PendingActionsButton } from "./account/PendingActionsButton";
import { Copy, Check, LogOut } from "lucide-react";

export function AccountPage() {
    const { address } = useAccount();
    const { displayName, avatarUrl, loginMethod } = useUserProfile();
    const { logout, authenticated } = usePrivy();
    const [copied, setCopied] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const truncatedAddress = address
        ? `${address.slice(0, 6)}...${address.slice(-4)}`
        : null;

    const handleCopyAddress = async () => {
        if (!address) return;
        try {
            await navigator.clipboard.writeText(address);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (error) {
            console.error("Failed to copy:", error);
        }
    };

    const handleLogout = async () => {
        try {
            setIsLoggingOut(true);
            await logout();
            window.location.reload();
        } catch (error) {
            console.error("Logout failed:", error);
        } finally {
            setIsLoggingOut(false);
        }
    };

    return (
        <div className="flex flex-col w-full min-h-full pb-6">
            {/* Profile Header */}
            <div className="px-3 pt-4 pb-5">
                <div className="flex items-center gap-4">
                    <AvatarDisplay
                        src={avatarUrl}
                        name={displayName || truncatedAddress}
                        size={64}
                        className="rounded-2xl flex-shrink-0 shadow-sm ring-2 ring-white"
                    />
                    <div className="flex-1 min-w-0">
                        <h1 className="text-xl font-black tracking-tight text-neo-black-solid truncate">
                            {displayName || "Player"}
                        </h1>
                        <div className="flex flex-col gap-0.5 mt-0.5">
                            {address && (
                                <button
                                    onClick={handleCopyAddress}
                                    className="flex items-center gap-1.5 text-xs font-mono text-neo-black/60 hover:text-neo-black transition-colors w-fit"
                                    aria-label="Copy wallet address"
                                >
                                    <span className="font-mono">{truncatedAddress}</span>
                                    {copied ? (
                                        <Check className="h-3 w-3 text-[var(--success)]" />
                                    ) : (
                                        <Copy className="h-3 w-3" />
                                    )}
                                </button>
                            )}
                            {loginMethod && (
                                <p className="text-[10px] font-mono text-neo-black/40 uppercase tracking-tight">
                                    Connected via {loginMethod}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Performance Stats */}
            <div className="px-3 pb-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/40 mb-3">
                    Your Performance
                </p>
                <PerformanceStats />
            </div>

            {/* Wallet */}
            <div className="px-3 pb-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/40 mb-3">
                    Wallet
                </p>
                <WalletManagement />
            </div>

            {/* Pending Actions */}
            <PendingActionsButton />

            {/* Play History */}
            <div className="flex-1 px-3 pb-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/40 mb-3">
                    Play History
                </p>
                <PlayHistory />
            </div>

            {/* Logout */}
            {authenticated && (
                <div className="mt-auto px-3 pb-2">
                    <button
                        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[var(--error)]/5 hover:bg-[var(--error)]/10 text-[var(--error)] transition-all border border-[var(--error)]/10 disabled:opacity-50"
                        onClick={handleLogout}
                        disabled={isLoggingOut}
                    >
                        <LogOut className="w-4 h-4" />
                        <span className="font-mono text-xs font-black uppercase tracking-widest">
                            {isLoggingOut ? "Exiting..." : "Log out"}
                        </span>
                    </button>
                </div>
            )}
        </div>
    );
}
