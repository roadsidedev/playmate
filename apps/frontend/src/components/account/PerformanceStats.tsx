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
            <div className="flex items-center justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-neo-black" />
            </div>
        );
    }

    return (
        <div className="space-y-6 font-mono">
            {/* Horizontally Scrollable Stats Cards */}
            <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible">
                {/* Wins */}
                <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm flex-shrink-0 min-w-[180px] lg:min-w-0 transition-all hover:shadow-neo hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50">
                                Total Wins
                            </p>
                            <p className="text-2xl font-bold font-mono tabular-nums text-neo-black">
                                {stats.totalWins}
                            </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-[var(--success)]/30 text-neo-black">
                            <Trophy className="h-5 w-5" />
                        </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-xs font-bold text-[var(--success)] uppercase">
                        <TrendingUp className="h-3 w-3" />
                        Victory count
                    </div>
                </div>

                {/* Losses */}
                <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm flex-shrink-0 min-w-[180px] lg:min-w-0 transition-all hover:shadow-neo hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50">
                                Total Losses
                            </p>
                            <p className="text-2xl font-bold font-mono tabular-nums text-neo-black">
                                {stats.totalLosses}
                            </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-[var(--error)]/20 text-neo-black">
                            <Target className="h-5 w-5" />
                        </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-xs font-bold text-[var(--error)] uppercase">
                        <TrendingDown className="h-3 w-3" />
                        Defeat count
                    </div>
                </div>

                {/* Win Rate */}
                <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm flex-shrink-0 min-w-[180px] lg:min-w-0 transition-all hover:shadow-neo hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50">
                                Win Rate
                            </p>
                            <p className="text-2xl font-bold font-mono tabular-nums text-neo-black">
                                {winRate}%
                            </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-[var(--info)]/20 text-neo-black">
                            <Target className="h-5 w-5" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="h-2 w-full border-2 border-neo-black bg-neo-platinum">
                            <div
                                className="h-full bg-[var(--info)]"
                                style={{ width: `${winRate}%` }}
                            />
                        </div>
                    </div>
                </div>

                {/* Current Streak */}
                <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm flex-shrink-0 min-w-[180px] lg:min-w-0 transition-all hover:shadow-neo hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50">
                                Current Streak
                            </p>
                            <p className="text-2xl font-bold font-mono tabular-nums text-neo-black">
                                {stats.currentStreak}
                            </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-[var(--warning)]/40 text-neo-black">
                            <Flame className="h-5 w-5" />
                        </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-xs font-bold text-[var(--warning)] uppercase">
                        <span className="h-2 w-2 bg-[var(--warning)] border border-neo-black" />
                        Win streak
                    </div>
                </div>

                {/* Total Earnings */}
                <div className="border-2 border-neo-black bg-neo-white p-4 shadow-neo-sm flex-shrink-0 min-w-[180px] lg:min-w-0 transition-all hover:shadow-neo hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/50">
                                Total Earnings
                            </p>
                            <p className="text-2xl font-bold font-mono tabular-nums text-neo-black">
                                ${(stats.totalEarned / 1_000_000).toFixed(2)}
                            </p>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-neo-black bg-[var(--brown-primary)] text-white">
                            <DollarSign className="h-5 w-5" />
                        </div>
                    </div>
                    <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-neo-black/50">
                        USDC
                    </div>
                </div>
            </div>
        </div>
    );
}
