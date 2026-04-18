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
        <div className="border border-neo-black/10 bg-neo-white/20 backdrop-blur-sm rounded-2xl shadow-soft font-sans overflow-hidden">
            {/* Balance Card */}
            <div className="p-4 border-b border-neo-black/5">
                <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                                <Wallet className="w-4 h-4 text-blue-600" />
                            </div>
                            <div>
                                <p className="font-mono text-[9px] uppercase font-black tracking-widest text-neo-black/30">Balance</p>
                                <div className="flex items-center gap-1.5">
                                    <p className="font-mono text-xl font-black text-neo-black">
                                        {isLoadingBalance ? (
                                            <Loader2 className="w-4 h-4 animate-spin text-neo-black/20 mt-1" />
                                        ) : (
                                            `$${balanceUSDC.toFixed(2)}`
                                        )}
                                    </p>
                                    <button onClick={fetchBalance} className="text-neo-black/30 hover:text-neo-black transition-colors">
                                        <RefreshCw className={cn("w-2.5 h-2.5", isLoadingBalance && "animate-spin")} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between px-2.5 py-1.5 bg-neo-platinum/30 rounded-lg">
                        <p className="font-mono text-[10px] text-neo-black/40 truncate mr-2">
                            {address || "Not connected"}
                        </p>
                        <button onClick={handleCopyAddress} className="text-neo-black/40 hover:text-neo-black shrink-0 flex items-center gap-1">
                            {copied ? <span className="font-mono text-[8px] font-black">COPIED</span> : <Copy className="w-3 h-3" />}
                        </button>
                    </div>

                    <div className="flex gap-2">
                        <button 
                            className={cn(
                                "flex-1 py-1.5 rounded-lg text-[10px] font-mono font-black transition-all border",
                                activeAction === "deposit" ? "bg-neo-black text-white border-neo-black" : "bg-neo-white/50 text-neo-black border-neo-black/5 hover:bg-neo-platinum/50"
                            )}
                            onClick={() => setActiveAction(prev => prev === "deposit" ? null : "deposit")}
                        >
                            DEPOSIT
                        </button>
                        <button 
                            className={cn(
                                "flex-1 py-1.5 rounded-lg text-[10px] font-mono font-black transition-all border",
                                activeAction === "withdraw" ? "bg-neo-black text-white border-neo-black" : "bg-neo-white/50 text-neo-black border-neo-black/5 hover:bg-neo-platinum/50"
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
                <div className="p-4 bg-neo-platinum/10 border-b border-neo-black/5">
                    <h4 className="font-mono text-[10px] font-black uppercase text-neo-black mb-2 flex items-center gap-2">
                        <ArrowDownLeft className="w-3 h-3 text-[var(--success)]" /> Deposit funds
                    </h4>
                    <p className="text-[11px] text-neo-black/60 mb-3 leading-relaxed">
                        Send USDC on <b>Base</b> to your address:
                    </p>
                    <div className="flex items-center justify-between px-2.5 py-1.5 bg-neo-white/50 border border-neo-black/5 rounded-lg mb-3">
                        <p className="font-mono text-[10px] text-neo-black truncate">
                            {address}
                        </p>
                    </div>
                    <button 
                        className="w-full py-2 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 font-mono text-[10px] font-black transition-all flex items-center justify-center gap-2"
                        onClick={() => window.open("https://bridge.base.org", "_blank")}
                    >
                        BRIDGE FROM ETHEREUM <ExternalLink className="w-3 h-3" />
                    </button>
                </div>
            )}

            {activeAction === "withdraw" && (
                <div className="p-4 bg-neo-platinum/10 border-b border-neo-black/5">
                    <h4 className="font-mono text-[10px] font-black uppercase text-neo-black mb-3 flex items-center gap-2">
                        <ArrowUpRight className="w-3 h-3 text-[var(--warning)]" /> Withdraw funds
                    </h4>
                    <div className="space-y-3">
                        <div>
                            <label className="font-mono text-[8px] uppercase font-black text-neo-black/30 mb-1 block">Amount (USDC)</label>
                            <div className="relative">
                                <input
                                    type="number"
                                    value={withdrawAmount}
                                    onChange={(e) => setWithdrawAmount(e.target.value)}
                                    placeholder="0.00"
                                    className="w-full px-2.5 py-1.5 bg-neo-white/50 border border-neo-black/5 rounded-lg font-mono text-xs focus:ring-1 focus:ring-neo-black/10 outline-none"
                                />
                                <button
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] font-black font-mono text-neo-black/30 hover:text-neo-black"
                                    onClick={() => setWithdrawAmount(balanceUSDC.toString())}
                                >
                                    MAX
                                </button>
                            </div>
                        </div>
                        <div>
                            <label className="font-mono text-[8px] uppercase font-black text-neo-black/30 mb-1 block">To Address</label>
                            <input
                                type="text"
                                value={withdrawAddress}
                                onChange={(e) => setWithdrawAddress(e.target.value)}
                                placeholder="0x..."
                                className="w-full px-2.5 py-1.5 bg-neo-white/50 border border-neo-black/5 rounded-lg font-mono text-xs focus:ring-1 focus:ring-neo-black/10 outline-none"
                            />
                        </div>
                        <button
                            className="w-full py-2 rounded-lg bg-neo-black hover:opacity-90 text-white font-mono text-[10px] font-black transition-all disabled:opacity-30"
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
