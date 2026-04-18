"use client";

import { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { usePrivy } from "@privy-io/react-auth";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { BrutalistInput } from "@/components/ui/neo/BrutalistInput";
import { cn } from "@/lib/utils";
import {
    Wallet,
    Copy,
    Check,
    ArrowDownLeft,
    ArrowUpRight,
    ExternalLink,
    Shield,
    Key,
    AlertCircle,
    RefreshCw,
    Loader2
} from "lucide-react";

export function WalletManagement() {
    const { address } = useAccount();
    const { user, exportWallet } = usePrivy();
    const [balance, setBalance] = useState<number>(0);
    const [isLoadingBalance, setIsLoadingBalance] = useState(true);
    const [copied, setCopied] = useState(false);
    const [withdrawAmount, setWithdrawAmount] = useState("");
    const [withdrawAddress, setWithdrawAddress] = useState("");
    const [showExportWarning, setShowExportWarning] = useState(false);

    // Check if user logged in via social (has embedded wallet)
    const isSocialLogin = user && (user.google || user.twitter || user.discord || user.email);

    const fetchBalance = useCallback(async () => {
        if (!address) return;

        try {
            setIsLoadingBalance(true);
            const response = await fetch(
                `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/balance`
            );

            if (response.ok) {
                const result = await response.json();
                setBalance(result.data?.balance || 0);
            }
        } catch (error) {
            console.error("Error fetching balance:", error);
        } finally {
            setIsLoadingBalance(false);
        }
    }, [address]);

    useEffect(() => {
        fetchBalance();
    }, [fetchBalance]);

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

    const handleExportWallet = async () => {
        if (!isSocialLogin) return;
        try {
            await exportWallet();
        } catch (error) {
            console.error("Failed to export wallet:", error);
        }
    };

    const handleWithdraw = async () => {
        // TODO: Implement withdrawal logic
        console.log("Withdraw:", { amount: withdrawAmount, to: withdrawAddress });
    };

    const balanceUSDC = balance / 1_000_000;

    const [activeAction, setActiveAction] = useState<"deposit" | "withdraw" | null>(null);

    return (
        <div className="border border-neo-black/20 bg-neo-white rounded-lg shadow-sm font-sans">
            {/* Balance Card */}
            <div className="p-6 border-b border-neo-black/10">
                <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded bg-blue-500/10 flex items-center justify-center">
                                <Wallet className="w-5 h-5 text-blue-600" />
                            </div>
                            <div>
                                <p className="font-mono text-[10px] uppercase tracking-wider text-neo-black/50">Available Balance</p>
                                <div className="flex items-center gap-2">
                                    <p className="font-mono text-2xl font-bold text-neo-black">
                                        {isLoadingBalance ? (
                                            <Loader2 className="w-5 h-5 animate-spin text-neo-black/40 mt-1" />
                                        ) : (
                                            `$${balanceUSDC.toFixed(2)}`
                                        )}
                                    </p>
                                    <button onClick={fetchBalance} className="text-neo-black/40 hover:text-neo-black">
                                        <RefreshCw className={cn("w-3 h-3", isLoadingBalance && "animate-spin")} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between px-3 py-2 bg-neo-platinum/50 rounded-md">
                        <p className="font-mono text-xs text-neo-black/60 truncate mr-2">
                            {address || "Not connected"}
                        </p>
                        <button onClick={handleCopyAddress} className="text-neo-black/60 hover:text-neo-black shrink-0 flex items-center gap-1">
                            {copied ? <span className="font-mono text-[10px]">COPIED</span> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                    </div>

                    <div className="flex gap-2 mt-2">
                        <button 
                            className={cn(
                                "flex-1 py-2 rounded text-xs font-mono font-bold transition-colors border",
                                activeAction === "deposit" ? "bg-neo-black text-white border-neo-black" : "bg-neo-white text-neo-black border-neo-black/20 hover:bg-neo-platinum"
                            )}
                            onClick={() => setActiveAction(prev => prev === "deposit" ? null : "deposit")}
                        >
                            DEPOSIT
                        </button>
                        <button 
                            className={cn(
                                "flex-1 py-2 rounded text-xs font-mono font-bold transition-colors border",
                                activeAction === "withdraw" ? "bg-neo-black text-white border-neo-black" : "bg-neo-white text-neo-black border-neo-black/20 hover:bg-neo-platinum"
                            )}
                            onClick={() => setActiveAction(prev => prev === "withdraw" ? null : "withdraw")}
                        >
                            WITHDRAW
                        </button>
                    </div>
                </div>
            </div>

            {/* Action Sections */}
            {activeAction === "deposit" && (
                <div className="p-6 bg-neo-platinum/20 border-b border-neo-black/10">
                    <h4 className="font-mono text-sm font-bold uppercase text-neo-black mb-4 flex items-center gap-2">
                        <ArrowDownLeft className="w-4 h-4 text-[var(--success)]" /> Deposit funds
                    </h4>
                    <p className="text-sm text-neo-black/70 mb-4">
                        Send USDC on the <b>Base network</b> to your wallet address below:
                    </p>
                    <div className="flex items-center justify-between px-3 py-2 bg-neo-white border border-neo-black/20 rounded mb-4">
                        <p className="font-mono text-xs text-neo-black truncate">
                            {address}
                        </p>
                    </div>
                    <button 
                        className="w-full py-2.5 rounded bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 font-mono text-xs font-bold transition-colors flex items-center justify-center gap-2"
                        onClick={() => window.open("https://bridge.base.org", "_blank")}
                    >
                        BRIDGE FROM ETHEREUM <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {activeAction === "withdraw" && (
                <div className="p-6 bg-neo-platinum/20 border-b border-neo-black/10">
                    <h4 className="font-mono text-sm font-bold uppercase text-neo-black mb-4 flex items-center gap-2">
                        <ArrowUpRight className="w-4 h-4 text-[var(--warning)]" /> Withdraw funds
                    </h4>
                    <div className="space-y-4">
                        <div>
                            <label className="font-mono text-[10px] uppercase font-bold text-neo-black/60 mb-1 block">Amount (USDC)</label>
                            <div className="relative">
                                <input
                                    type="number"
                                    value={withdrawAmount}
                                    onChange={(e) => setWithdrawAmount(e.target.value)}
                                    placeholder="0.00"
                                    className="w-full px-3 py-2 bg-neo-white border border-neo-black/20 rounded font-mono text-sm"
                                />
                                <button
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold font-mono text-neo-black/50 hover:text-neo-black"
                                    onClick={() => setWithdrawAmount(balanceUSDC.toString())}
                                >
                                    MAX
                                </button>
                            </div>
                        </div>
                        <div>
                            <label className="font-mono text-[10px] uppercase font-bold text-neo-black/60 mb-1 block">Destination Address</label>
                            <input
                                type="text"
                                value={withdrawAddress}
                                onChange={(e) => setWithdrawAddress(e.target.value)}
                                placeholder="0x..."
                                className="w-full px-3 py-2 bg-neo-white border border-neo-black/20 rounded font-mono text-sm"
                            />
                        </div>
                        <button
                            className="w-full py-2.5 rounded bg-neo-black hover:bg-neo-black/90 text-white font-mono text-xs font-bold transition-colors disabled:opacity-50"
                            disabled={!withdrawAmount || !withdrawAddress || Number(withdrawAmount) > balanceUSDC}
                            onClick={handleWithdraw}
                        >
                            CONFIRM WITHDRAWAL
                        </button>
                    </div>
                </div>
            )}

            {/* Privy Social Login Export Options */}
            {isSocialLogin && (
                <div className="p-6 bg-amber-50/50">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Key className="w-4 h-4 text-amber-600" />
                            <h4 className="font-mono text-sm font-bold uppercase text-amber-900">Wallet Backup</h4>
                        </div>
                        <button
                            className="text-xs font-mono font-bold text-amber-700 hover:text-amber-900 px-3 py-1.5 border border-amber-500/30 rounded bg-white"
                            onClick={() => setShowExportWarning(true)}
                        >
                            EXPORT KEY
                        </button>
                    </div>

                    {/* Export Warning Modal */}
                    {showExportWarning && (
                        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neo-black/60 p-4 backdrop-blur-sm">
                            <div className="w-full max-w-sm bg-neo-white rounded-lg shadow-xl overflow-hidden font-sans border border-neo-black/10">
                                <div className="bg-[var(--error)] px-6 py-4 flex items-center gap-3">
                                    <AlertCircle className="w-5 h-5 text-white shrink-0" />
                                    <h3 className="font-mono font-bold text-sm uppercase text-white">
                                        Security Warning
                                    </h3>
                                </div>
                                <div className="p-6">
                                    <p className="text-sm text-neo-black/80 mb-6 leading-relaxed">
                                        Your private key gives full access to your wallet. Anyone with this key
                                        can transfer all your funds. Never share it with anyone.
                                    </p>
                                    <div className="flex gap-3">
                                        <button
                                            className="flex-1 py-2 rounded border border-neo-black/20 text-sm font-mono font-bold hover:bg-neo-platinum transition-colors"
                                            onClick={() => setShowExportWarning(false)}
                                        >
                                            CANCEL
                                        </button>
                                        <button
                                            className="flex-1 py-2 rounded bg-[var(--error)] text-white text-sm font-mono font-bold hover:opacity-90 transition-opacity"
                                            onClick={() => {
                                                setShowExportWarning(false);
                                                handleExportWallet();
                                            }}
                                        >
                                            EXPORT
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
