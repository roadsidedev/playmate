"use client";

import { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { Game } from "@playmate/shared-types";
import { useExistingSocket } from "@/lib/useSocket";
import {
    TrendingUp,
    Trophy,
    Target,
    Flame,
    DollarSign,
    Loader2
} from "lucide-react";

interface UserStats {
    userId?: string;
    totalGames: number;
    totalWins: number;
    totalLosses: number;
    winRate: number;
    totalEarned: number;
    currentStreak: number;
    longestStreak: number;
    recentGames: Game[];
}

export function PerformanceStats() {
    const { address } = useAccount();
    const { socket, isConnected } = useExistingSocket();
    const [stats, setStats] = useState<UserStats>({
        totalGames: 0,
        totalWins: 0,
        totalLosses: 0,
        winRate: 0,
        totalEarned: 0,
        currentStreak: 0,
        longestStreak: 0,
        recentGames: [],
    });
    const [isLoading, setIsLoading] = useState(true);

    const fetchStats = useCallback(async () => {
        if (!address) return;

        try {
            setIsLoading(true);
            const response = await fetch(
                `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/stats`
            );

            if (response.ok) {
                const result = await response.json();
                const data = result.data || {};
                setStats((prevStats) => ({
                    ...prevStats,
                    ...data,
                    recentGames: data.recentGames || [],
                }));
            }
        } catch (error) {
            console.error("Error fetching stats:", error);
        } finally {
            setIsLoading(false);
        }
    }, [address]);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    useEffect(() => {
        if (!socket || !isConnected) return;
        const handleGameEnded = () => { fetchStats(); };
        socket.on("game_ended", handleGameEnded);
        return () => { socket.off("game_ended", handleGameEnded); };
    }, [socket, isConnected, fetchStats]);

    const winRate = stats.totalGames > 0
        ? Math.round((stats.totalWins / stats.totalGames) * 100)
        : 0;

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-neo-black/30" />
            </div>
        );
    }

    return (
        <div className="flex overflow-x-auto gap-3 pb-1 no-scrollbar snap-x snap-mandatory font-mono">
            {/* Wins */}
            <div className="min-w-[112px] flex-shrink-0 snap-start rounded-xl p-3 border border-neo-black/8 bg-neo-black/[0.02] transition-all">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase font-bold tracking-wider text-neo-black/40">
                            Wins
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--success)]/10 text-[var(--success)]">
                            <Trophy className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black tabular-nums text-neo-black">
                        {stats.totalWins}
                    </p>
                </div>
            </div>

            {/* Losses */}
            <div className="min-w-[112px] flex-shrink-0 snap-start rounded-xl p-3 border border-neo-black/8 bg-neo-black/[0.02] transition-all">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase font-bold tracking-wider text-neo-black/40">
                            Losses
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--error)]/10 text-[var(--error)]">
                            <Target className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black tabular-nums text-neo-black">
                        {stats.totalLosses}
                    </p>
                </div>
            </div>

            {/* Win Rate — secondary emphasis */}
            <div className="min-w-[136px] flex-shrink-0 snap-start rounded-xl p-3 border border-[var(--info)]/25 bg-[var(--info)]/[0.04] transition-all">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase font-bold tracking-wider text-[var(--info)]/70">
                            Win Rate
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--info)]/10 text-[var(--info)]">
                            <TrendingUp className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black tabular-nums text-neo-black">
                        {winRate}%
                    </p>
                    <div className="w-full bg-[var(--info)]/15 rounded-full h-1.5 overflow-hidden">
                        <div
                            className="h-full bg-[var(--info)] rounded-full transition-all duration-500"
                            style={{ width: `${winRate}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* Current Streak */}
            <div className="min-w-[112px] flex-shrink-0 snap-start rounded-xl p-3 border border-neo-black/8 bg-neo-black/[0.02] transition-all">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase font-bold tracking-wider text-neo-black/40">
                            Streak
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--warning)]/10 text-[var(--warning)]">
                            <Flame className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black tabular-nums text-neo-black">
                        {stats.currentStreak}
                    </p>
                </div>
            </div>

            {/* Total Earnings — hero card */}
            <div className="min-w-[136px] flex-shrink-0 snap-start rounded-xl p-3 border-2 border-[var(--brown-primary)]/25 bg-[var(--brown-primary)]/[0.05] transition-all">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase font-bold tracking-wider text-[var(--brown-primary)]/70">
                            Earnings
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--brown-primary)]/10 text-[var(--brown-primary)]">
                            <DollarSign className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-2xl font-black tabular-nums text-[var(--brown-primary)]">
                        ${(stats.totalEarned / 1_000_000).toFixed(2)}
                    </p>
                </div>
            </div>
        </div>
    );
}
