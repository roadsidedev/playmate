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
        <div className="mx-auto w-full max-w-4xl px-2 space-y-6">
            {/* Profile Header */}
            <section
                aria-labelledby="profile-heading"
                className="border-2 border-neo-black bg-neo-white p-6"
            >
                <div className="flex items-start gap-6">
                    <AvatarDisplay
                        src={avatarUrl}
                        name={displayName || truncatedAddress}
                        size={80}
                        className="rounded-none flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                        <h1
                            id="profile-heading"
                            className="text-xl md:text-2xl font-black uppercase tracking-tight text-neo-black"
                        >
                            {displayName || "Player"}
                        </h1>
                        {address && (
                            <div className="mt-2 flex items-center gap-2">
                                <button
                                    onClick={handleCopyAddress}
                                    className="flex items-center gap-1.5 text-sm font-mono text-neo-black/60 hover:text-neo-black transition-colors"
                                    aria-label="Copy wallet address"
                                >
                                    <span className="font-mono">{truncatedAddress}</span>
                                    {copied ? (
                                        <Check className="h-4 w-4 text-[var(--success)]" />
                                    ) : (
                                        <Copy className="h-4 w-4" />
                                    )}
                                </button>
                            </div>
                        )}
                        {loginMethod && (
                            <p className="mt-1 text-xs font-mono text-neo-black/50 uppercase">
                                Connected via {loginMethod}
                            </p>
                        )}
                    </div>
                </div>
            </section>

            {/* Performance Stats */}
            <section
                aria-labelledby="stats-heading"
                className="border-2 border-neo-black bg-neo-white p-4"
            >
                <h2
                    id="stats-heading"
                    className="text-sm font-bold uppercase tracking-wider text-neo-black/70 mb-4"
                >
                    Your Performance
                </h2>
                <PerformanceStats />
            </section>

            {/* Wallet */}
            <section
                aria-labelledby="wallet-heading"
                className="border-2 border-neo-black bg-neo-white p-4"
            >
                <h2
                    id="wallet-heading"
                    className="text-sm font-bold uppercase tracking-wider text-neo-black/70 mb-4"
                >
                    Wallet
                </h2>
                <WalletManagement />
            </section>

            {/* Play History */}
            <section
                aria-labelledby="history-heading"
                className="border-2 border-neo-black bg-neo-white p-4"
            >
                <h2
                    id="history-heading"
                    className="text-sm font-bold uppercase tracking-wider text-neo-black/70 mb-4"
                >
                    Play History
                </h2>
                <PlayHistory />
            </section>

            {/* Settings */}
            <section
                aria-labelledby="settings-heading"
                className="border-2 border-neo-black bg-neo-white p-4"
            >
                <h2
                    id="settings-heading"
                    className="text-sm font-bold uppercase tracking-wider text-neo-black/70 mb-4"
                >
                    Settings
                </h2>
                <Settings />
            </section>
        </div>
    );
}
