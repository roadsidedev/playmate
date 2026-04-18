"use client";

import { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { Game } from "@playmate/shared-types";
import { useExistingSocket } from "@/lib/useSocket";
import { cn } from "@/lib/utils";
import {
    TrendingUp,
    TrendingDown,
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

    // Refresh stats on game_ended
    useEffect(() => {
        if (!socket || !isConnected) return;

        const handleGameEnded = () => {
            fetchStats();
        };

        socket.on("game_ended", handleGameEnded);
        return () => {
            socket.off("game_ended", handleGameEnded);
        };
    }, [socket, isConnected, fetchStats]);

    const winRate = stats.totalGames > 0
        ? Math.round((stats.totalWins / stats.totalGames) * 100)
        : 0;

    if (isLoading) {
        return (
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-6 shadow-sm">
                <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-neo-black/50" />
                </div>
            </div>
        );
    }

    return (
        <div className="flex overflow-x-auto gap-3 pb-2 no-scrollbar snap-x snap-mandatory font-mono">
            {/* Wins */}
            <div className="min-w-[130px] flex-shrink-0 snap-start border border-neo-black/10 bg-neo-white/50 rounded-xl p-3 shadow-sm transition-all backdrop-blur-sm">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-[9px] uppercase font-bold tracking-wider text-neo-black/40">
                            Wins
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--success)]/10 text-[var(--success)]">
                            <Trophy className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black font-mono tabular-nums text-neo-black">
                        {stats.totalWins}
                    </p>
                </div>
            </div>

            {/* Losses */}
            <div className="min-w-[130px] flex-shrink-0 snap-start border border-neo-black/10 bg-neo-white/50 rounded-xl p-3 shadow-sm transition-all backdrop-blur-sm">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-[9px] uppercase font-bold tracking-wider text-neo-black/40">
                            Losses
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--error)]/10 text-[var(--error)]">
                            <Target className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black font-mono tabular-nums text-neo-black">
                        {stats.totalLosses}
                    </p>
                </div>
            </div>

            {/* Win Rate */}
            <div className="min-w-[150px] flex-shrink-0 snap-start border border-neo-black/10 bg-neo-white/50 rounded-xl p-3 shadow-sm transition-all backdrop-blur-sm">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-[9px] uppercase font-bold tracking-wider text-neo-black/40">
                            Win Rate
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--info)]/10 text-[var(--info)]">
                            <TrendingUp className="h-3 w-3" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <p className="text-xl font-black font-mono tabular-nums text-neo-black">
                            {winRate}%
                        </p>
                    </div>
                    <div className="w-full bg-neo-platinum/50 rounded-full h-1 overflow-hidden">
                        <div
                            className="h-full bg-[var(--info)] rounded-full transition-all duration-500"
                            style={{ width: `${winRate}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* Current Streak */}
            <div className="min-w-[130px] flex-shrink-0 snap-start border border-neo-black/10 bg-neo-white/50 rounded-xl p-3 shadow-sm transition-all backdrop-blur-sm">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-[9px] uppercase font-bold tracking-wider text-neo-black/40">
                            Streak
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--warning)]/10 text-[var(--warning)]">
                            <Flame className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black font-mono tabular-nums text-neo-black">
                        {stats.currentStreak}
                    </p>
                </div>
            </div>

            {/* Total Earnings */}
            <div className="min-w-[150px] flex-shrink-0 snap-start border border-neo-black/20 bg-neo-white/50 rounded-xl p-3 shadow-sm transition-all backdrop-blur-sm">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-[9px] uppercase font-bold tracking-wider text-neo-black/40">
                            Earnings
                        </p>
                        <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--brown-primary)]/10 text-[var(--brown-primary)]">
                            <DollarSign className="h-3 w-3" />
                        </div>
                    </div>
                    <p className="text-xl font-black font-mono tabular-nums text-[var(--brown-primary)]">
                        ${(stats.totalEarned / 1_000_000).toFixed(2)}
                    </p>
                </div>
            </div>
        </div>
    );
}
