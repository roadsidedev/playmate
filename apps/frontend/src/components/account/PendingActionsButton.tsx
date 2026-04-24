"use client";

import { useState, useEffect } from "react";
import { useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { TOURNAMENT_VAULT_ABI } from "@playmate/shared-types";
import { usePendingActions, type PendingAction } from "@/hooks/usePendingActions";
import { cn } from "@/lib/utils";
import { AlertCircle, ChevronDown, ChevronUp, Check, Loader2, ExternalLink, Trophy, AlertTriangle } from "lucide-react";

export function PendingActionsButton() {
    const { actions, isLoading, refetch } = usePendingActions();
    const [expanded, setExpanded] = useState(false);
    const [activeActionIndex, setActiveActionIndex] = useState<number | null>(null);

    const hasActions = actions.length > 0;

    if (isLoading && !hasActions) {
        return (
            <div className="px-3 pb-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/40 mb-3">
                    Pending Actions
                </p>
                <div className="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-neo-black/10 bg-neo-white/50">
                    <Loader2 className="w-4 h-4 animate-spin text-neo-black/30" />
                    <span className="font-mono text-[10px] font-bold uppercase text-neo-black/30">Checking for actions…</span>
                </div>
            </div>
        );
    }

    const totalAmount = actions.reduce((sum, a) => {
        const num = parseFloat(a.amount);
        return sum + (isNaN(num) ? 0 : num);
    }, 0);

    return (
        <div className="px-3 pb-6">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neo-black/40 mb-3">
                Pending Actions
            </p>

            {!hasActions ? (
                <div className="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-neo-black/10 bg-neo-white/50">
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span className="font-mono text-[10px] font-bold uppercase text-neo-black/40">
                        No pending actions
                    </span>
                </div>
            ) : (
                <>
                    {/* Main CTA Button */}
                    <button
                        onClick={() => setExpanded(!expanded)}
                        className={cn(
                            "w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 transition-all font-mono",
                            expanded
                                ? "bg-neo-black text-white border-neo-black"
                                : "bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/30 hover:bg-[var(--warning)]/20"
                        )}
                    >
                        <div className="flex items-center gap-3">
                            <AlertCircle className="w-5 h-5" />
                            <div className="text-left">
                                <span className="text-xs font-black uppercase tracking-wider">
                                    {actions.length} Action{actions.length > 1 ? "s" : ""} Available
                                </span>
                                <p className={cn(
                                    "text-[10px] font-bold mt-0.5",
                                    expanded ? "text-white/60" : "text-[var(--warning)]/70"
                                )}>
                                    {totalAmount.toFixed(2)} USDC total
                                </p>
                            </div>
                        </div>
                        {expanded ? (
                            <ChevronUp className="w-4 h-4" />
                        ) : (
                            <ChevronDown className="w-4 h-4" />
                        )}
                    </button>

                    {/* Expanded Action List */}
                    {expanded && (
                        <div className="mt-3 space-y-2">
                            {actions.map((action, index) => (
                                <ActionItem
                                    key={`${action.vaultAddress}-${action.type}-${index}`}
                                    action={action}
                                    isExecuting={activeActionIndex === index}
                                    onExecute={() => setActiveActionIndex(index)}
                                    onComplete={() => {
                                        setActiveActionIndex(null);
                                        refetch();
                                    }}
                                />
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

function ActionItem({
    action,
    isExecuting,
    onExecute,
    onComplete,
}: {
    action: PendingAction;
    isExecuting: boolean;
    onExecute: () => void;
    onComplete: () => void;
}) {
    const [txHash, setTxHash] = useState<`0x${string}` | null>(null);
    const [error, setError] = useState<string | null>(null);

    const { writeContractAsync, isPending: isWriting } = useWriteContract();
    const { isSuccess, isPending: isConfirming } = useWaitForTransactionReceipt({
        hash: txHash || undefined,
        confirmations: 1,
        query: { enabled: !!txHash },
    });

    const handleExecute = async () => {
        try {
            setError(null);
            onExecute();

            const hash = await writeContractAsync({
                address: action.vaultAddress,
                abi: TOURNAMENT_VAULT_ABI,
                functionName: action.type === "claim_tournament_prize" ? "claimPrize" : "emergencyRefund",
            });

            setTxHash(hash);
        } catch (err) {
            console.error("Action failed:", err);
            setError(err instanceof Error ? err.message : "Transaction failed");
        }
    };

    useEffect(() => {
        if (isSuccess) {
            onComplete();
        }
    }, [isSuccess, onComplete]);

    const isProcessing = isWriting || isConfirming;
    const isConfirmed = isSuccess;

    return (
        <div className="p-3 rounded-lg border border-neo-black/10 bg-neo-white/50">
            <div className="flex items-start gap-3">
                <div className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                    action.type === "claim_tournament_prize"
                        ? "bg-[var(--success)]/10"
                        : "bg-[var(--warning)]/10"
                )}>
                    {action.type === "claim_tournament_prize" ? (
                        <Trophy className="w-4 h-4 text-[var(--success)]" />
                    ) : (
                        <AlertTriangle className="w-4 h-4 text-[var(--warning)]" />
                    )}
                </div>

                <div className="flex-1 min-w-0">
                    <p className="font-mono text-xs font-black text-neo-black truncate">
                        {action.label}
                    </p>
                    <p className="font-mono text-[10px] text-neo-black/50 mt-0.5 truncate">
                        {action.description}
                    </p>

                    {error && (
                        <p className="font-mono text-[10px] text-[var(--error)] mt-1">
                            {error}
                        </p>
                    )}

                    {txHash && (
                        <a
                            href={`https://sepolia.basescan.org/tx/${txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-blue-600 hover:text-blue-700 mt-1"
                        >
                            View tx <ExternalLink className="w-3 h-3" />
                        </a>
                    )}
                </div>

                <button
                    onClick={handleExecute}
                    disabled={isProcessing || isConfirmed}
                    className={cn(
                        "px-3 py-1.5 rounded-lg font-mono text-[10px] font-black uppercase tracking-wider transition-all shrink-0",
                        isConfirmed
                            ? "bg-[var(--success)]/20 text-[var(--success)]"
                            : isProcessing
                                ? "bg-neo-black/20 text-neo-black/40"
                                : "bg-neo-black text-white hover:bg-neo-black/90"
                    )}
                >
                    {isConfirmed ? (
                        <span className="flex items-center gap-1">
                            <Check className="w-3 h-3" /> Done
                        </span>
                    ) : isProcessing ? (
                        <span className="flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {isWriting ? "Signing..." : "Confirming..."}
                        </span>
                    ) : (
                        "Claim"
                    )}
                </button>
            </div>
        </div>
    );
}
