"use client";

import { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { usePrivy } from "@/lib/privyClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
    Wallet,
    Copy,
    Check,
    ArrowDownLeft,
    ArrowUpRight,
    ExternalLink,
    QrCode,
    Shield,
    Key,
    AlertCircle
} from "lucide-react";

export function WalletManagement() {
    const { address } = useAccount();
    const { user, exportWallet, authenticated } = usePrivy();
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

    return (
        <div className="space-y-6">
            {/* Balance Card */}
            <Card className="p-6 bg-gradient-to-br from-[color:var(--card-bg)] to-[color:var(--surface-elevated)]">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500/20 to-purple-500/20 flex items-center justify-center">
                            <Wallet className="w-6 h-6 text-blue-500" />
                        </div>
                        <div>
                            <p className="text-sm text-[color:var(--text-muted)]">Available Balance</p>
                            <p className="text-3xl font-bold text-[color:var(--text-primary)]">
                                {isLoadingBalance ? (
                                    <span className="text-lg text-[color:var(--text-muted)]">Loading...</span>
                                ) : (
                                    `$${balanceUSDC.toFixed(2)}`
                                )}
                            </p>
                        </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={fetchBalance}>
                        Refresh
                    </Button>
                </div>

                {/* Wallet Address */}
                <div className="p-4 rounded-xl bg-[color:var(--surface-muted)]/50 border border-[color:var(--card-border)]">
                    <p className="text-xs text-[color:var(--text-muted)] mb-2">Wallet Address</p>
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-mono text-[color:var(--text-primary)] truncate">
                            {address || "Not connected"}
                        </p>
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={handleCopyAddress}
                        >
                            {copied ? (
                                <Check className="w-4 h-4 text-green-500" />
                            ) : (
                                <Copy className="w-4 h-4" />
                            )}
                        </Button>
                    </div>
                </div>
            </Card>

            {/* Deposit Section */}
            <Card className="p-6">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
                        <ArrowDownLeft className="w-5 h-5 text-green-500" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">Deposit</h3>
                        <p className="text-sm text-[color:var(--text-muted)]">Add USDC to your account</p>
                    </div>
                </div>

                <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[color:var(--surface-muted)]/50 border border-[color:var(--card-border)]">
                        <p className="text-xs text-[color:var(--text-muted)] mb-2">Send USDC to this address</p>
                        <div className="flex items-center gap-2">
                            <p className="text-sm font-mono text-[color:var(--text-primary)] flex-1 truncate">
                                {address}
                            </p>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={handleCopyAddress}
                            >
                                {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                            </Button>
                        </div>
                    </div>

                    <div className="flex gap-3">
                        <Button variant="secondary" className="flex-1 gap-2" asChild>
                            <a
                                href="https://bridge.base.org"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink className="w-4 h-4" />
                                Bridge from Ethereum
                            </a>
                        </Button>
                    </div>

                    <p className="text-xs text-[color:var(--text-muted)] text-center">
                        Only send USDC on Base network. Other tokens will be lost.
                    </p>
                </div>
            </Card>

            {/* Withdrawal Section */}
            <Card className="p-6">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl bg-orange-500/20 flex items-center justify-center">
                        <ArrowUpRight className="w-5 h-5 text-orange-500" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">Withdraw</h3>
                        <p className="text-sm text-[color:var(--text-muted)]">Send USDC to another wallet</p>
                    </div>
                </div>

                <div className="space-y-4">
                    <div>
                        <label className="text-xs text-[color:var(--text-muted)] mb-1 block">Amount (USDC)</label>
                        <div className="relative">
                            <input
                                type="number"
                                value={withdrawAmount}
                                onChange={(e) => setWithdrawAmount(e.target.value)}
                                placeholder="0.00"
                                className="w-full px-4 py-3 rounded-xl bg-[color:var(--surface-muted)] border border-[color:var(--card-border)] text-[color:var(--text-primary)] placeholder:text-[color:var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--text-accent)]/50"
                            />
                            <Button
                                variant="ghost"
                                size="sm"
                                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 text-xs"
                                onClick={() => setWithdrawAmount(balanceUSDC.toString())}
                            >
                                MAX
                            </Button>
                        </div>
                    </div>

                    <div>
                        <label className="text-xs text-[color:var(--text-muted)] mb-1 block">Destination Address</label>
                        <input
                            type="text"
                            value={withdrawAddress}
                            onChange={(e) => setWithdrawAddress(e.target.value)}
                            placeholder="0x..."
                            className="w-full px-4 py-3 rounded-xl bg-[color:var(--surface-muted)] border border-[color:var(--card-border)] text-[color:var(--text-primary)] placeholder:text-[color:var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--text-accent)]/50 font-mono text-sm"
                        />
                    </div>

                    <Button
                        variant="primary"
                        className="w-full"
                        disabled={!withdrawAmount || !withdrawAddress || Number(withdrawAmount) > balanceUSDC}
                        onClick={handleWithdraw}
                    >
                        Withdraw USDC
                    </Button>
                </div>
            </Card>

            {/* Privy Social Login Export Options */}
            {isSocialLogin && (
                <Card className="p-6 border-amber-500/30">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                            <Key className="w-5 h-5 text-amber-500" />
                        </div>
                        <div>
                            <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">Wallet Backup</h3>
                            <p className="text-sm text-[color:var(--text-muted)]">Export your embedded wallet</p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                            <div className="flex items-start gap-3">
                                <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5" />
                                <div>
                                    <p className="text-sm font-medium text-[color:var(--text-primary)]">
                                        Your wallet was created via social login
                                    </p>
                                    <p className="text-xs text-[color:var(--text-muted)] mt-1">
                                        Export your private key to use with other wallets or for backup.
                                        Keep your private key safe and never share it.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <Button
                            variant="secondary"
                            className="w-full gap-2"
                            onClick={() => setShowExportWarning(true)}
                        >
                            <Shield className="w-4 h-4" />
                            Export Private Key
                        </Button>
                    </div>

                    {/* Export Warning Modal */}
                    {showExportWarning && (
                        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                            <Card className="w-full max-w-md p-6">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center">
                                        <AlertCircle className="w-5 h-5 text-red-500" />
                                    </div>
                                    <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">
                                        Security Warning
                                    </h3>
                                </div>

                                <p className="text-sm text-[color:var(--text-secondary)] mb-4">
                                    Your private key gives full access to your wallet. Anyone with this key
                                    can transfer all your funds. Never share it with anyone.
                                </p>

                                <div className="flex gap-3">
                                    <Button
                                        variant="ghost"
                                        className="flex-1"
                                        onClick={() => setShowExportWarning(false)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        variant="destructive"
                                        className="flex-1"
                                        onClick={() => {
                                            setShowExportWarning(false);
                                            handleExportWallet();
                                        }}
                                    >
                                        I Understand, Export
                                    </Button>
                                </div>
                            </Card>
                        </div>
                    )}
                </Card>
            )}
        </div>
    );
}
