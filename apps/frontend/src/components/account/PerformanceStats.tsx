"use client";

import { useState, useEffect, useCallback, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useAccount } from "wagmi";
import { Game } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "@/lib/useSocket";
import { Card } from "@/components/ui/card";
import {
    Carousel,
    CarouselContent,
    CarouselItem,
    CarouselNext,
    CarouselPrevious,
} from "@/components/ui/carousel";
import { cn } from "@/lib/utils";
import {
    TrendingUp,
    TrendingDown,
    Trophy,
    Target,
    Flame,
    Coins,
    Activity,
    XCircle,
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

interface StatCardConfig {
    id: string;
    label: string;
    value: string;
    icon: LucideIcon;
    accentBg: string;
    iconColor: string;
    trendIcon?: LucideIcon;
    trendColor?: string;
    description?: string;
    footer?: ReactNode;
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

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
        if (!address) {
            setIsLoading(false);
            return;
        }

        try {
            setIsLoading(true);
            const response = await fetch(
                `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/stats`
            );

            if (response.ok) {
                const result = await response.json();
                const data = result.data || {};
                setStats((prev) => ({
                    ...prev,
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

    const winRateProgress = Math.min(100, Math.max(0, winRate));
    const formattedEarnings = currencyFormatter.format((stats.totalEarned || 0) / 1_000_000);

    const statCards: StatCardConfig[] = [
        {
            id: "wins",
            label: "Total Wins",
            value: stats.totalWins.toLocaleString(),
            icon: Trophy,
            accentBg: "bg-green-500/15",
            iconColor: "text-green-500",
            trendIcon: TrendingUp,
            trendColor: "text-green-500",
            description: stats.totalGames
                ? `${stats.totalWins.toLocaleString()} of ${stats.totalGames.toLocaleString()} games`
                : "Play a match to get started",
        },
        {
            id: "losses",
            label: "Total Losses",
            value: stats.totalLosses.toLocaleString(),
            icon: XCircle,
            accentBg: "bg-red-500/15",
            iconColor: "text-red-400",
            trendIcon: TrendingDown,
            trendColor: "text-red-400",
            description: stats.totalLosses
                ? `${stats.totalLosses.toLocaleString()} defeats recorded`
                : "No losses logged",
        },
        {
            id: "winRate",
            label: "Win Rate",
            value: `${winRate}%`,
            icon: Target,
            accentBg: "bg-blue-500/15",
            iconColor: "text-blue-400",
            description: stats.totalGames
                ? `${stats.totalGames.toLocaleString()} games tracked`
                : "Awaiting your first result",
            footer: (
                <div className="mt-2">
                    <div className="h-1.5 rounded-full bg-[color:var(--surface-muted)]/60 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500"
                            style={{ width: `${winRateProgress}%` }}
                        />
                    </div>
                </div>
            ),
        },
        {
            id: "streak",
            label: "Current Streak",
            value: stats.currentStreak.toLocaleString(),
            icon: Flame,
            accentBg: "bg-orange-500/15",
            iconColor: "text-orange-500",
            description: `Longest streak: ${stats.longestStreak.toLocaleString()}`,
        },
        {
            id: "earnings",
            label: "Total Earnings",
            value: formattedEarnings,
            icon: Coins,
            accentBg: "bg-purple-500/15",
            iconColor: "text-purple-500",
            description: "USDC secured from competitive play",
        },
        {
            id: "games",
            label: "Games Played",
            value: stats.totalGames.toLocaleString(),
            icon: Activity,
            accentBg: "bg-slate-500/15",
            iconColor: "text-slate-200",
            description: `${stats.totalWins.toLocaleString()}W · ${stats.totalLosses.toLocaleString()}L`,
        },
    ];

    if (isLoading) {
        return (
            <Card className="p-6">
                <div className="flex items-center justify-center py-8">
                    <div className="w-8 h-8 border-4 border-[color:var(--divider)] border-t-[color:var(--text-accent)] rounded-full animate-spin" />
                </div>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-1">
                <p className="text-xs uppercase tracking-[0.2em] text-[color:var(--text-muted)]">
                    Performance snapshot
                </p>
                <p className="text-sm text-[color:var(--text-muted)]">
                    Swipe through your personalized stats cards
                </p>
            </div>

            <div className="relative">
                <Carousel
                    className="w-full"
                    opts={{ align: "start", containScroll: "trimSnaps", dragFree: true }}
                >
                    <CarouselContent className="-ml-4 sm:-ml-6 lg:-ml-8 pb-1">
                        {statCards.map((card) => {
                            const Icon = card.icon;
                            const TrendIcon = card.trendIcon;

                            return (
                                <CarouselItem
                                    key={card.id}
                                    className="pl-4 sm:pl-6 lg:pl-8 basis-[85%] sm:basis-1/2 lg:basis-1/3 xl:basis-1/4"
                                >
                                    <Card className="h-full p-5 flex flex-col gap-4 border border-[color:var(--divider)]/80 bg-[color:var(--surface)]/80 backdrop-blur-sm shadow-sm hover:border-[color:var(--text-accent)]/40 transition-colors">
                                        <div className="flex items-center justify-between">
                                            <div className={cn(
                                                "w-12 h-12 rounded-2xl flex items-center justify-center",
                                                card.accentBg
                                            )}>
                                                <Icon className={cn("w-5 h-5", card.iconColor)} />
                                            </div>
                                            {TrendIcon ? (
                                                <div className="rounded-full bg-[color:var(--surface-muted)]/60 p-2">
                                                    <TrendIcon className={cn("w-4 h-4", card.trendColor)} />
                                                </div>
                                            ) : null}
                                        </div>

                                        <div className="space-y-1">
                                            <p className="text-3xl font-semibold text-[color:var(--text-primary)]">
                                                {card.value}
                                            </p>
                                            <p className="text-xs uppercase tracking-wide text-[color:var(--text-muted)]">
                                                {card.label}
                                            </p>
                                            {card.description ? (
                                                <p className="text-xs text-[color:var(--text-muted)]/90">
                                                    {card.description}
                                                </p>
                                            ) : null}
                                        </div>

                                        {card.footer}
                                    </Card>
                                </CarouselItem>
                            );
                        })}
                    </CarouselContent>

                    <CarouselPrevious className="hidden lg:flex border-[color:var(--divider)] bg-[color:var(--background)] text-[color:var(--text-primary)]/80 hover:text-[color:var(--text-primary)]" />
                    <CarouselNext className="hidden lg:flex border-[color:var(--divider)] bg-[color:var(--background)] text-[color:var(--text-primary)]/80 hover:text-[color:var(--text-primary)]" />
                </Carousel>

                <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[color:var(--background)] via-[color:var(--background)]/80 to-transparent lg:hidden" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[color:var(--background)] via-[color:var(--background)]/80 to-transparent lg:hidden" />
            </div>
        </div>
    );
}
