"use client";

import { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus } from "@playmate/shared-types";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { cn, getTimeSince } from "@/lib/utils";
import {
    Trophy,
    X,
    Clock,
    ArrowUpRight,
    ArrowDownLeft,
    Gamepad2,
    Wallet,
    Loader2
} from "lucide-react";

interface Transaction {
    id: string;
    type: "deposit" | "withdrawal";
    amount: string;
    status: "pending" | "completed" | "failed";
    txHash?: string;
    createdAt: string;
}

export function PlayHistory() {
    const { address } = useAccount();
    const [games, setGames] = useState<Game[]>([]);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [isLoadingGames, setIsLoadingGames] = useState(true);
    const [isLoadingTransactions, setIsLoadingTransactions] = useState(true);
    const [userId, setUserId] = useState<string | null>(null);

    const fetchGames = useCallback(async () => {
        if (!address) return;

        try {
            setIsLoadingGames(true);
            const response = await fetch(
                `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/stats`
            );

            if (response.ok) {
                const result = await response.json();
                const data = result.data || {};
                setGames(data.recentGames || []);
                setUserId(data.userId || null);
            }
        } catch (error) {
            console.error("Error fetching games:", error);
        } finally {
            setIsLoadingGames(false);
        }
    }, [address]);

    const fetchTransactions = useCallback(async () => {
        if (!address) return;

        try {
            setIsLoadingTransactions(true);
            const response = await fetch(
                `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/transactions`
            );

            if (response.ok) {
                const result = await response.json();
                setTransactions(result.data || []);
            }
        } catch (error) {
            console.log("Transactions not available:", error);
            setTransactions([]);
        } finally {
            setIsLoadingTransactions(false);
        }
    }, [address]);

    useEffect(() => {
        fetchGames();
        fetchTransactions();
    }, [fetchGames, fetchTransactions]);

    const renderGameCard = (game: Game) => {
        const isWin = game.winner_id === userId || game.winner_id === address;
        const isDraw = !game.winner_id && game.status === GameStatus.COMPLETED;
        const opponent = game.player1_id === userId || game.player1_id === address
            ? game.player2_id
            : game.player1_id;
        const stakeAmount = Number(game.stake) / 1_000_000;

        return (
            <div
                key={game.id}
                className="flex items-center justify-between py-4 px-2 hover:bg-neo-white/20 transition-colors rounded-xl"
            >
                <div className="flex items-center gap-3.5">
                    <div className={cn(
                        "w-11 h-11 rounded-xl flex items-center justify-center border border-neo-black/5 shrink-0",
                        isDraw ? "bg-neo-platinum/50 text-neo-black/40" : isWin ? "bg-[var(--success)]/10 text-[var(--success)]" : "bg-[var(--error)]/10 text-[var(--error)]"
                    )}>
                        {isDraw ? (
                            <div className="w-4 h-4 border-2 border-current rounded-sm" />
                        ) : isWin ? (
                            <Trophy className="w-5 h-5" />
                        ) : (
                            <X className="w-5 h-5" />
                        )}
                    </div>
                    <div>
                        <p className="font-sans font-bold text-sm text-neo-black">
                            vs {opponent ? `${opponent.slice(0, 6)}...` : "Unknown"}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1">
                            <span className="font-mono text-[10px] text-neo-black/50 uppercase font-black">
                                {game.game_type || "Checkers"}
                            </span>
                            <span className="text-[10px] text-neo-black/20">•</span>
                            <span className="font-mono text-[10px] text-neo-black/50">
                                {getTimeSince(game.created_at)}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="text-right">
                    <p className={cn(
                        "font-mono font-black text-sm",
                        isDraw ? "text-neo-black/30" : isWin ? "text-[var(--success)]" : "text-[var(--error)]"
                    )}>
                        {isDraw ? "$0" : isWin ? `+$${stakeAmount.toFixed(0)}` : `-$${stakeAmount.toFixed(0)}`}
                    </p>
                    <div className="mt-1 text-[9px] font-black uppercase text-neo-black/40 tracking-widest">
                        {isDraw ? "Draw" : isWin ? "Won" : "Lost"}
                    </div>
                </div>
            </div>
        );
    };

    const renderTransactionCard = (tx: Transaction) => {
        const isDeposit = tx.type === "deposit";
        const amount = Number(tx.amount) / 1_000_000;

        return (
            <div
                key={tx.id}
                className="flex items-center justify-between py-4 px-2 hover:bg-neo-white/20 transition-colors rounded-xl"
            >
                <div className="flex items-center gap-3.5">
                    <div className={cn(
                        "w-11 h-11 rounded-xl flex items-center justify-center border border-neo-black/5 shrink-0",
                        isDeposit ? "bg-[var(--success)]/10 text-[var(--success)]" : "bg-[var(--warning)]/10 text-[var(--warning)]"
                    )}>
                        {isDeposit ? (
                            <ArrowDownLeft className="w-5 h-5" />
                        ) : (
                            <ArrowUpRight className="w-5 h-5" />
                        )}
                    </div>
                    <div>
                        <p className="font-sans font-bold text-sm text-neo-black">
                            {isDeposit ? "Deposit" : "Withdrawal"}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1">
                            <span className={cn(
                                "font-mono text-[9px] uppercase font-black tracking-widest",
                                tx.status === "completed" ? "text-[var(--success)]" : tx.status === "pending" ? "text-[var(--warning)]" : "text-[var(--error)]"
                            )}>
                                {tx.status}
                            </span>
                            <span className="text-[10px] text-neo-black/20">•</span>
                            <span className="font-mono text-[10px] text-neo-black/50">
                                {getTimeSince(tx.createdAt)}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="text-right">
                    <p className={cn(
                        "font-mono font-black text-sm",
                        isDeposit ? "text-[var(--success)]" : "text-[var(--warning)]"
                    )}>
                        {isDeposit ? "+" : "-"}${amount.toFixed(2)}
                    </p>
                    {tx.txHash && (
                        <a
                            href={`https://basescan.org/tx/${tx.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[9px] font-mono font-black underline hover:no-underline text-neo-black/40 block mt-1"
                        >
                            VIEW TX
                        </a>
                    )}
                </div>
            </div>
        );
    };

    // Combine and sort activities
    const activities = [
        ...games.map(g => ({ ...g, activityType: "game" as const })),
        ...transactions.map(t => ({ ...t, activityType: "transaction" as const }))
    ].sort((a, b) => {
        const dateA = new Date(a.activityType === "game" ? (a as any).created_at : (a as any).createdAt).getTime();
        const dateB = new Date(b.activityType === "game" ? (b as any).created_at : (b as any).createdAt).getTime();
        return dateB - dateA;
    }).slice(0, 10); // Show up to 10 recent activities

    const isLoading = isLoadingGames || isLoadingTransactions;

    return (
        <div className="overflow-hidden">
            <div className="divide-y divide-neo-black/5">
                {isLoading ? (
                    <div className="flex items-center justify-center py-10">
                        <Loader2 className="w-5 h-5 animate-spin text-neo-black/30" />
                    </div>
                ) : activities.length === 0 ? (
                    <div className="text-center py-10 px-4">
                        <div className="w-8 h-8 rounded-lg bg-neo-platinum/50 flex items-center justify-center mx-auto mb-2">
                            <Clock className="w-4 h-4 text-neo-black/30" />
                        </div>
                        <p className="font-mono text-[10px] uppercase font-bold text-neo-black/30">No recent activity</p>
                    </div>
                ) : (
                    activities.map((activity) => {
                        if (activity.activityType === "game") {
                            return renderGameCard(activity as unknown as Game);
                        } else {
                            return renderTransactionCard(activity as unknown as Transaction);
                        }
                    })
                )}
            </div>
        </div>
    );
}