"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { useUserProfile, AvatarDisplay } from "@/lib/useUserProfile";
import { PerformanceStats } from "./account/PerformanceStats";
import { PlayHistory } from "./account/PlayHistory";
import { WalletManagement } from "./account/WalletManagement";
import { Settings } from "./account/Settings";
import {
    History,
    Copy,
    Check,
} from "lucide-react";

export function AccountPage() {
    const { address, isConnected } = useAccount();
    const { displayName, avatarUrl, loginMethod } = useUserProfile();
    const [copied, setCopied] = useState(false);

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

    return (
        <div className="mx-auto w-full max-w-4xl px-4 space-y-4 pb-32">
            {/* Profile Header */}
            <section
                aria-labelledby="profile-heading"
                className="bg-neo-white/40 p-4 rounded-[1.5rem] shadow-soft border border-neo-black-solid/5 backdrop-blur-sm"
            >
                <div className="flex items-center gap-4">
                    <AvatarDisplay
                        src={avatarUrl}
                        name={displayName || truncatedAddress}
                        size={64}
                        className="rounded-2xl flex-shrink-0 shadow-sm ring-2 ring-white"
                    />
                    <div className="flex-1 min-w-0">
                        <h1
                            id="profile-heading"
                            className="text-xl font-black tracking-tight text-neo-black-solid truncate"
                        >
                            {displayName || "Player"}
                        </h1>
                        <div className="flex flex-col gap-0.5">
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
            </section>

            {/* Performance Stats */}
            <section
                aria-labelledby="stats-heading"
                className="bg-neo-white/40 p-4 rounded-[1.5rem] shadow-soft border border-neo-black-solid/5"
            >
                <h2
                    id="stats-heading"
                    className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50 mb-3"
                >
                    Your Performance
                </h2>
                <PerformanceStats />
            </section>

            {/* Wallet */}
            <section
                aria-labelledby="wallet-heading"
                className="bg-neo-white/40 p-4 rounded-[1.5rem] shadow-soft border border-neo-black-solid/5"
            >
                <h2
                    id="wallet-heading"
                    className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50 mb-3"
                >
                    Wallet
                </h2>
                <WalletManagement />
            </section>

            {/* Play History */}
            <section aria-labelledby="history-heading" className="space-y-2">
                <h2
                    id="history-heading"
                    className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50 px-1"
                >
                    Play History
                </h2>
                <PlayHistory />
            </section>

            {/* Settings */}
            <section
                aria-labelledby="settings-heading"
                className="bg-neo-white/40 p-4 rounded-[1.5rem] shadow-soft border border-neo-black-solid/5"
            >
                <h2
                    id="settings-heading"
                    className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50 mb-3"
                >
                    Settings
                </h2>
                <Settings />
            </section>
        </div>
    );
}
