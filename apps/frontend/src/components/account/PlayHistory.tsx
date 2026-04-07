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
} from "lucide-react";
import { NeoSkeleton } from "@/components/ui/neo/NeoSkeleton";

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
    const [activeTab, setActiveTab] = useState<"all" | "games" | "transactions">("all");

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
                className="flex items-center justify-between p-4 border-b-2 border-neo-black last:border-0 hover:bg-neo-platinum transition-colors"
            >
                <div className="flex items-center gap-3">
                    <div className={cn(
                        "w-10 h-10 border-2 border-neo-black flex items-center justify-center shadow-neo-sm",
                        isDraw ? "bg-gray-200 dark:bg-gray-700" : isWin ? "bg-green-200 dark:bg-green-900" : "bg-red-200 dark:bg-red-900"
                    )}>
                        {isDraw ? (
                            <div className="w-4 h-4 rounded-full border-2 border-neo-black bg-gray-400" />
                        ) : isWin ? (
                            <Trophy className="w-5 h-5 text-neo-black" />
                        ) : (
                            <X className="w-5 h-5 text-neo-black" />
                        )}
                    </div>
                    <div>
                        <p className="font-mono font-bold text-sm text-neo-black uppercase">
                            vs {opponent ? `${opponent.slice(0, 6)}...` : "Unknown"}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                            <Gamepad2 className="w-3 h-3 text-neo-black" />
                            <span className="font-mono text-xs text-gray-600 dark:text-gray-400 uppercase">
                                {game.game_type || "Checkers"}
                            </span>
                            <span className="text-xs text-neo-black">•</span>
                            <Clock className="w-3 h-3 text-neo-black" />
                            <span className="font-mono text-xs text-gray-600 dark:text-gray-400">
                                {getTimeSince(game.created_at)}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="text-right">
                    <p className={cn(
                        "font-mono font-bold",
                        isDraw ? "text-gray-500 dark:text-gray-400" : isWin ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"
                    )}>
                        {isDraw ? "$0" : isWin ? `+$${stakeAmount.toFixed(0)}` : `-$${stakeAmount.toFixed(0)}`}
                    </p>
                    <div className="inline-block px-1.5 py-0.5 border border-neo-black text-[10px] font-bold uppercase bg-neo-white text-neo-black">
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
                className="flex items-center justify-between p-4 border-b-2 border-neo-black last:border-0 hover:bg-neo-platinum transition-colors"
            >
                <div className="flex items-center gap-3">
                    <div className={cn(
                        "w-10 h-10 border-2 border-neo-black flex items-center justify-center shadow-neo-sm",
                        isDeposit ? "bg-green-200 dark:bg-green-900" : "bg-orange-200 dark:bg-orange-900"
                    )}>
                        {isDeposit ? (
                            <ArrowDownLeft className="w-5 h-5 text-neo-black" />
                        ) : (
                            <ArrowUpRight className="w-5 h-5 text-neo-black" />
                        )}
                    </div>
                    <div>
                        <p className="font-mono font-bold text-sm text-neo-black uppercase">
                            {isDeposit ? "Deposit" : "Withdrawal"}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                            <span className={cn(
                                "font-mono text-[10px] px-1 border border-neo-black uppercase text-neo-black",
                                tx.status === "completed" ? "bg-green-200 dark:bg-green-900" : tx.status === "pending" ? "bg-yellow-200 dark:bg-yellow-900" : "bg-red-200 dark:bg-red-900"
                            )}>
                                {tx.status}
                            </span>
                            <span className="font-mono text-xs text-gray-600 dark:text-gray-400">
                                {getTimeSince(tx.createdAt)}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="text-right">
                    <p className={cn(
                        "font-mono font-bold",
                        isDeposit ? "text-green-600 dark:text-green-400" : "text-orange-600 dark:text-orange-400"
                    )}>
                        {isDeposit ? "+" : "-"}${amount.toFixed(2)}
                    </p>
                    {tx.txHash && (
                        <a
                            href={`https://basescan.org/tx/${tx.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-mono underline hover:no-underline text-neo-black"
                        >
                            VIEW TX
                        </a>
                    )}
                </div>
            </div>
        );
    };

    const isLoading = isLoadingGames || isLoadingTransactions;

    return (
        <div className="border-2 border-neo-black bg-neo-white shadow-neo">
            {/* Header / Tabs */}
            <div className="flex border-b-2 border-neo-black bg-neo-platinum p-2 gap-2">
                <BrutalistButton 
                    active={activeTab === "all"} 
                    onClick={() => setActiveTab("all")}
                    className="h-8 text-xs flex-1"
                >
                    ALL
                </BrutalistButton>
                <BrutalistButton 
                    active={activeTab === "games"} 
                    onClick={() => setActiveTab("games")}
                    className="h-8 text-xs flex-1 gap-1"
                >
                    <Gamepad2 className="w-3 h-3" /> GAMES
                </BrutalistButton>
                <BrutalistButton 
                    active={activeTab === "transactions"} 
                    onClick={() => setActiveTab("transactions")}
                    className="h-8 text-xs flex-1 gap-1"
                >
                    <Wallet className="w-3 h-3" /> WALLET
                </BrutalistButton>
            </div>

            {/* Content */}
            <div className="min-h-[200px]">
                {activeTab === "all" && (
                    <div className="divide-y-0">
                        {isLoading ? (
                            <div className="divide-y-0">
                                {[...Array(5)].map((_, i) => (
                                    <NeoSkeleton key={i} className="h-[72px] border-b-2 border-neo-black/10" />
                                ))}
                            </div>
                        ) : games.length === 0 && transactions.length === 0 ? (
                            <div className="text-center py-12">
                                <div className="w-12 h-12 border-2 border-neo-black bg-neo-platinum flex items-center justify-center mx-auto mb-3 shadow-neo-sm">
                                    <Clock className="w-6 h-6 text-neo-black" />
                                </div>
                                <p className="font-mono font-bold text-neo-black uppercase">No history yet</p>
                            </div>
                        ) : (
                            <>
                                {games.slice(0, 5).map(renderGameCard)}
                                {transactions.slice(0, 3).map(renderTransactionCard)}
                            </>
                        )}
                    </div>
                )}

                {activeTab === "games" && (
                    <div className="divide-y-0">
                        {isLoadingGames ? (
                            <div className="divide-y-0">
                                {[...Array(5)].map((_, i) => (
                                    <NeoSkeleton key={i} className="h-[72px] border-b-2 border-neo-black/10" />
                                ))}
                            </div>
                        ) : games.length === 0 ? (
                            <div className="text-center py-12">
                                <div className="w-12 h-12 border-2 border-neo-black bg-neo-platinum flex items-center justify-center mx-auto mb-3 shadow-neo-sm">
                                    <Gamepad2 className="w-6 h-6 text-neo-black" />
                                </div>
                                <p className="font-mono font-bold text-neo-black uppercase">No games played</p>
                            </div>
                        ) : (
                            games.map(renderGameCard)
                        )}
                    </div>
                )}

                {activeTab === "transactions" && (
                    <div className="divide-y-0">
                        {isLoadingTransactions ? (
                            <div className="divide-y-0">
                                {[...Array(5)].map((_, i) => (
                                    <NeoSkeleton key={i} className="h-[72px] border-b-2 border-neo-black/10" />
                                ))}
                            </div>
                        ) : transactions.length === 0 ? (
                            <div className="text-center py-12">
                                <div className="w-12 h-12 border-2 border-neo-black bg-neo-platinum flex items-center justify-center mx-auto mb-3 shadow-neo-sm">
                                    <Wallet className="w-6 h-6 text-neo-black" />
                                </div>
                                <p className="font-mono font-bold text-neo-black uppercase">No transactions</p>
                            </div>
                        ) : (
                            transactions.map(renderTransactionCard)
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}