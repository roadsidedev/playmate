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
<<<<<<< HEAD
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-6 shadow-sm">
                <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-neo-black/50" />
                </div>
=======
            <div className="flex items-center justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-neo-black" />
>>>>>>> ef6435d558a9991759c7fc7077142a97b019574f
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 font-mono">
            {/* Wins */}
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-4 shadow-sm transition-all hover:shadow hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                    <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wider text-neo-black/50">
                            Wins
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums text-neo-black">
                            {stats.totalWins}
                        </p>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded bg-[var(--success)]/10 text-[var(--success)]">
                        <Trophy className="h-4 w-4" />
                    </div>
                </div>
            </div>

            {/* Losses */}
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-4 shadow-sm transition-all hover:shadow hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                    <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wider text-neo-black/50">
                            Losses
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums text-neo-black">
                            {stats.totalLosses}
                        </p>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded bg-[var(--error)]/10 text-[var(--error)]">
                        <Target className="h-4 w-4" />
                    </div>
                </div>
            </div>

            {/* Win Rate */}
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-4 shadow-sm transition-all hover:shadow hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                    <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wider text-neo-black/50">
                            Win Rate
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums text-neo-black">
                            {winRate}%
                        </p>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded bg-[var(--info)]/10 text-[var(--info)]">
                        <TrendingUp className="h-4 w-4" />
                    </div>
                </div>
                <div className="mt-3">
                    <div className="h-1.5 w-full bg-neo-platinum rounded-full overflow-hidden">
                        <div
                            className="h-full bg-[var(--info)] rounded-full"
                            style={{ width: `${winRate}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* Current Streak */}
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-4 shadow-sm transition-all hover:shadow hover:-translate-y-0.5">
                <div className="flex items-center justify-between">
                    <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wider text-neo-black/50">
                            Streak
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums text-neo-black">
                            {stats.currentStreak}
                        </p>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded bg-[var(--warning)]/10 text-[var(--warning)]">
                        <Flame className="h-4 w-4" />
                    </div>
                </div>
            </div>

            {/* Total Earnings */}
            <div className="border border-neo-black/20 bg-neo-white rounded-lg p-4 shadow-sm transition-all hover:shadow hover:-translate-y-0.5 col-span-2 md:col-span-1">
                <div className="flex items-center justify-between">
                    <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wider text-neo-black/50">
                            Total Earnings
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums text-[var(--brown-primary)]">
                            ${(stats.totalEarned / 1_000_000).toFixed(2)}
                        </p>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded bg-[var(--brown-primary)]/10 text-[var(--brown-primary)]">
                        <DollarSign className="h-4 w-4" />
                    </div>
                </div>
            </div>
        </div>
    );
}
