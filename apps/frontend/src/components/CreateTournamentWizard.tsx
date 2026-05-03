"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { BrutalistButton } from "@/components/ui/neo/BrutalistButton";
import { BrutalistInput } from "@/components/ui/neo/BrutalistInput";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trophy, Users, CheckCircle2, ArrowRight, ArrowLeft, Loader2, Crown, Disc, Lock, Unlock, RefreshCw } from "lucide-react";
import { useWriteContract, useWaitForTransactionReceipt, useAccount, usePublicClient } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { parseUnits, keccak256, toBytes, decodeEventLog } from "viem";
import { cn } from "@/lib/utils";
import { formatDateTime24h } from "@/lib/dateTime";
import { toast } from "sonner";
import { useFactoryUSDCApproval } from "@/lib/useFactoryUSDCApproval";
import { parseTransactionError } from "@/lib/parseTransactionError";
import confetti from "canvas-confetti";
import { tournamentSchema } from "@/schemas/tournamentSchema";
import type { TournamentFormData } from "@/schemas/tournamentSchema";

const FACTORY_ABI = [
    {
        inputs: [
            {
                components: [
                    { name: "tournamentType", type: "uint8" },
                    { name: "name", type: "string" },
                    { name: "description", type: "string" },
                    { name: "maxPlayers", type: "uint256" },
                    { name: "registrationMode", type: "uint8" },
                    { name: "entryFee", type: "uint256" },
                    { name: "startTime", type: "uint256" },
                    { name: "endTime", type: "uint256" },
                    { name: "host", type: "address" },
                    { name: "gameAddress", type: "address" },
                    { name: "seedingMode", type: "uint8" },
                    { name: "whitelist", type: "address[]" },
                    { name: "passcodeHash", type: "bytes32" },
                    {
                        components: [
                            { name: "firstPlaceBps", type: "uint256" },
                            { name: "secondPlaceBps", type: "uint256" },
                            { name: "thirdPlaceBps", type: "uint256" },
                            { name: "fourthPlaceBps", type: "uint256" },
                            { name: "platformFeeBps", type: "uint256" }
                        ],
                        name: "prizes",
                        type: "tuple"
                    },
                    { name: "autoStart", type: "bool" },
                    { name: "minPlayers", type: "uint256" },
                    { name: "seedList", type: "address[]" },
                    { name: "bracketSize", type: "uint256" }
                ],
                name: "params",
                type: "tuple"
            },
            { name: "initialPrizePool", type: "uint256" }
        ],
        name: "createTournament",
        outputs: [{ name: "", type: "uint256" }],
        stateMutability: "payable",
        type: "function"
    }
] as const;

const FACTORY_ADDRESS = process.env.NEXT_PUBLIC_TOURNAMENT_FACTORY_ADDRESS as `0x${string}`;

export function CreateTournamentWizard() {
    const [open, setOpen] = useState(false);
    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState<TournamentFormData>({
        name: "",
        description: "",
        tournamentType: "0" as "0" | "1",
        gameType: "checkers" as "checkers" | "chess",
        maxPlayers: "16",
        minPlayers: "4",
        registrationMode: "0" as "0" | "1",
        entryFee: "0",
        prizePool: "",
        startDate: "", 
        startTime24h: "", 
        endDate: "",
        endTime24h: "", 
        autoStart: false,
        isPrivate: false,
        passcode: "",
    });

    const generatePasscode = () => {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let code = "";
        for (let i = 0; i < 8; i++) {
            code += chars[Math.floor(Math.random() * chars.length)];
        }
        return code;
    };

    const { address } = useAccount();
    const { ensureWalletConnected } = usePrivyAuth();
    const publicClient = usePublicClient();
    const { writeContract, data: hash, isPending, error: writeError, isError: isWriteError } = useWriteContract();
    const { isLoading: isConfirming, isSuccess, isError: isTxError, error: txReceiptError } = useWaitForTransactionReceipt({
        hash,
    });

    const prizePoolAmount = parseFloat(formData.prizePool) || 0;
    const {
        needsApproval,
        approveAsync,
        isApproving: isApprovingFactory,
        isConfirming: isConfirmingApproval,
        isApprovalConfirmed,
        refetchAllowance,
    } = useFactoryUSDCApproval({ amountUSDC: prizePoolAmount });

    const TOURNAMENT_CREATED_EVENT = {
        type: 'event' as const,
        name: 'TournamentCreated',
        inputs: [
            { name: 'tournamentId', type: 'uint256', indexed: true },
            { name: 'tournamentAddress', type: 'address', indexed: true },
            { name: 'vaultAddress', type: 'address', indexed: true },
            { name: 'tournamentType', type: 'uint8', indexed: false },
            { name: 'creator', type: 'address', indexed: false },
        ],
    };

    useEffect(() => {
        if (isWriteError && writeError) {
            const parsedError = parseTransactionError(writeError);
            toast.error(parsedError.title, {
                description: parsedError.message + (parsedError.suggestion ? `\n${parsedError.suggestion}` : "")
            });
        }
    }, [isWriteError, writeError]);

    useEffect(() => {
        if (isTxError && txReceiptError) {
            const parsedError = parseTransactionError(txReceiptError);
            toast.error(parsedError.title, {
                description: parsedError.message + (parsedError.suggestion ? `\n${parsedError.suggestion}` : "")
            });
        }
    }, [isTxError, txReceiptError]);

    useEffect(() => {
        if (isSuccess) {
            confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 }
            });
        }
    }, [isSuccess]);

    useEffect(() => {
        if (!isSuccess || !hash || !publicClient) return;

        const syncTournament = async () => {
            try {
                const receipt = await publicClient.getTransactionReceipt({ hash });
                for (const log of receipt.logs) {
                    try {
                        const decoded = decodeEventLog({
                            abi: [TOURNAMENT_CREATED_EVENT],
                            data: log.data,
                            topics: log.topics,
                        });

                        if (decoded.eventName === 'TournamentCreated') {
                            const args = decoded.args as {
                                tournamentId: bigint;
                                tournamentAddress: `0x${string}`;
                                vaultAddress: `0x${string}`;
                                tournamentType: number;
                                creator: `0x${string}`;
                            };

                            const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
                            await fetch(`${apiUrl}/api/tournaments/sync`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    contractTournamentId: args.tournamentId.toString(),
                                    contractAddress: args.tournamentAddress,
                                    creatorAddress: args.creator,
                                    tournamentType: args.tournamentType,
                                    gameType: formData.gameType,
                                }),
                            });

                            toast.success("Tournament created and synced successfully!");
                            break;
                        }
                    } catch {
                        // continue
                    }
                }
            } catch (err) {
                console.error('❌ Error syncing tournament:', err);
                toast.error("Error syncing tournament details.");
            }
        };

        syncTournament();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isSuccess, hash, publicClient, formData.gameType]);


    const handleOpenDialog = () => {
        if (!address) {
            ensureWalletConnected();
            return;
        }
        setOpen(true);
    };

    const handleNext = () => {
        try {
            if (step === 2) {
                if (!formData.name) {
                    toast.error("Please enter a tournament name");
                    return;
                }
            } else if (step === 3) {
                if (formData.registrationMode === "1") {
                    const fee = parseFloat(formData.entryFee);
                    if (isNaN(fee) || fee <= 0) {
                        toast.error("Paid tournaments must have an entry fee greater than 0 USDC");
                        return;
                    }
                }
                if (formData.isPrivate && !formData.passcode) {
                    toast.error("Private tournaments require a passcode");
                    return;
                }
                const prizePool = parseFloat(formData.prizePool);
                if (!formData.prizePool || isNaN(prizePool) || prizePool <= 0) {
                    toast.error("Prize pool is required and must be greater than 0 USDC");
                    return;
                }
            }
            setStep(step + 1);
        } catch (error) {
            console.error("Validation error:", error);
            toast.error("Please check your inputs.");
        }
    };
    const handleBack = () => setStep(step - 1);

    const handleDeploy = async () => {
        if (!FACTORY_ADDRESS) {
            toast.error("System error: Factory address not configured");
            return;
        }

        const validationResult = tournamentSchema.safeParse(formData);

        if (!validationResult.success) {
            const firstError = validationResult.error.issues[0];
            toast.error(firstError.message);
            return;
        }

        const data = validationResult.data;

        try {
            const entryFeeWei = parseUnits(data.entryFee, 6);
            const prizePoolWei = parseUnits(data.prizePool, 6);

            if (prizePoolWei > 0n && needsApproval) {
                toast.info("USDC approval required. Please approve the transaction in your wallet.");

                try {
                    await approveAsync();
                    toast.success("USDC approved! Now creating tournament...");
                    await refetchAllowance();
                    await new Promise(resolve => setTimeout(resolve, 1000));
                } catch (approvalError) {
                    toast.error("USDC approval failed. Please try again.");
                    return;
                }
            }

            let startTimeUnix = 0n;
            const startDateValue = data.startDate?.trim();
            const startTimeValue = data.startTime24h?.trim();

            if (startDateValue && startTimeValue) {
                const startDateTime = new Date(`${startDateValue}T${startTimeValue}:00`);
                if (!isNaN(startDateTime.getTime())) {
                    startTimeUnix = BigInt(Math.floor(startDateTime.getTime() / 1000));
                }
            }

            let endTimeUnix = 0n;
            const endDateValue = data.endDate?.trim();
            const endTimeValue = data.endTime24h?.trim();

            if (endDateValue && endTimeValue) {
                const endDateTime = new Date(`${endDateValue}T${endTimeValue}:00`);
                if (!isNaN(endDateTime.getTime())) {
                    endTimeUnix = BigInt(Math.floor(endDateTime.getTime() / 1000));
                }
            }

            const config = {
                tournamentType: parseInt(data.tournamentType),
                name: data.name,
                description: data.description || "",
                maxPlayers: BigInt(data.maxPlayers),
                registrationMode: parseInt(data.registrationMode),
                entryFee: entryFeeWei,
                startTime: startTimeUnix,
                endTime: endTimeUnix,
                host: address || "0x0000000000000000000000000000000000000000",
                gameAddress: (data.gameType === "checkers"
                    ? process.env.NEXT_PUBLIC_CHECKERS_GAME_ADDRESS
                    : process.env.NEXT_PUBLIC_CHESS_GAME_ADDRESS) as `0x${string}` || "0x0000000000000000000000000000000000000000",
                seedingMode: 0,
                whitelist: [],
                passcodeHash: data.isPrivate && data.passcode
                    ? keccak256(toBytes(data.passcode))
                    : "0x0000000000000000000000000000000000000000000000000000000000000000" as `0x${string}`,
                prizes: {
                    firstPlaceBps: 5000n,
                    secondPlaceBps: 2500n,
                    thirdPlaceBps: 1500n,
                    fourthPlaceBps: 0n,
                    platformFeeBps: 1000n
                },
                autoStart: data.autoStart,
                minPlayers: BigInt(data.minPlayers),
                seedList: [],
                bracketSize: BigInt(data.maxPlayers)
            };

            writeContract({
                address: FACTORY_ADDRESS,
                abi: FACTORY_ABI,
                functionName: "createTournament",
                args: [config, prizePoolWei],
            });
        } catch (error) {
            console.error("Error preparing transaction:", error);
            toast.error("Failed to prepare transaction.");
        }
    };

    return (
        <>
            <button
                onClick={handleOpenDialog}
                className="h-10 px-6 text-xs font-bold uppercase tracking-wider text-neo-black rounded-xl bg-[var(--success)] shadow-sm border border-[var(--success)] hover:brightness-110 transition-all font-mono"
            >
                CREATE
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-[600px] border border-white/20 bg-neo-white/90 backdrop-blur-xl shadow-2xl p-0 overflow-hidden rounded-3xl">
                    <DialogHeader className="border-b border-neo-black/5 p-5 bg-white/40 flex flex-row items-center justify-between">
                        <DialogTitle className="font-mono text-xl font-bold uppercase text-neo-black tracking-tighter">
                            New Tournament
                        </DialogTitle>
                    </DialogHeader>

                    <div className="p-6 overflow-y-auto max-h-[70vh]">
                        {/* Progress Steps */}
                        <div className="flex items-center justify-between mb-8 px-2 relative">
                             {/* Connecting Line */}
                             <div className="absolute left-0 right-0 top-5 h-px bg-neo-black/10 -z-0 mx-6 hidden md:block" />
                             
                            {[1, 2, 3, 4].map((i) => (
                                <div key={i} className="flex flex-col items-center gap-2 relative z-10">
                                    <div className={cn(
                                        "w-10 h-10 flex items-center justify-center font-mono text-lg font-bold rounded-2xl transition-all duration-300",
                                        step >= i
                                            ? "bg-neo-black text-neo-white shadow-md ring-2 ring-white/50"
                                            : "bg-white/60 border border-neo-black/10 text-neo-black/40 backdrop-blur-sm"
                                    )}>
                                        {step > i ? <CheckCircle2 className="h-5 w-5" /> : i}
                                    </div>
                                    <span className={cn(
                                        "font-mono text-[10px] font-bold uppercase tracking-wider",
                                        step >= i ? "text-neo-black" : "text-neo-black/40"
                                    )}>
                                        {i === 1 ? "FORMAT" : i === 2 ? "DETAILS" : i === 3 ? "RULES" : "DEPLOY"}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {/* Step 1: Type & Game */}
                        {step === 1 && (
                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <Label className="font-mono text-[10px] font-bold uppercase tracking-wider text-neo-black">Tournament Format</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-300 border p-4 text-center hover:-translate-y-0.5 rounded-2xl backdrop-blur-sm",
                                                formData.tournamentType === "0"
                                                    ? "border-[var(--warning)]/30 bg-[var(--warning)]/10 shadow-sm ring-1 ring-[var(--warning)]/20"
                                                    : "border-neo-black/5 bg-white/40 hover:bg-white/60"
                                            )}
                                            onClick={() => setFormData({ ...formData, tournamentType: "0" })}
                                        >
                                            <Trophy className="h-5 w-5 mb-1 mx-auto text-neo-black" />
                                            <h3 className="font-mono text-xs font-bold text-neo-black uppercase">Swiss</h3>
                                            <p className="font-mono text-[10px] text-neo-black/50">All rounds.</p>
                                        </div>
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-300 border p-4 text-center hover:-translate-y-0.5 rounded-2xl backdrop-blur-sm",
                                                formData.tournamentType === "1"
                                                    ? "border-[var(--info)]/30 bg-[var(--info)]/10 shadow-sm ring-1 ring-[var(--info)]/20"
                                                    : "border-neo-black/5 bg-white/40 hover:bg-white/60"
                                            )}
                                            onClick={() => setFormData({ ...formData, tournamentType: "1" })}
                                        >
                                            <Users className="h-5 w-5 mb-1 mx-auto text-neo-black" />
                                            <h3 className="font-mono text-xs font-bold text-neo-black uppercase">Single Elim</h3>
                                            <p className="font-mono text-[10px] text-neo-black/50">Bracket style.</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="font-mono text-[10px] font-bold uppercase tracking-wider text-neo-black">Game</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-300 border p-4 text-center hover:-translate-y-0.5 rounded-2xl backdrop-blur-sm",
                                                formData.gameType === "checkers"
                                                    ? "border-amber-700/30 bg-amber-600/10 shadow-sm ring-1 ring-amber-700/20"
                                                    : "border-neo-black/5 bg-white/40 hover:bg-white/60"
                                            )}
                                            onClick={() => setFormData({ ...formData, gameType: "checkers" })}
                                        >
                                            <Disc className={cn("h-5 w-5 mb-1 mx-auto", formData.gameType === "checkers" ? "text-amber-700" : "text-neo-black")} />
                                            <h3 className={cn("font-mono text-xs font-bold uppercase", formData.gameType === "checkers" ? "text-amber-700" : "text-neo-black")}>Checkers</h3>
                                        </div>
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-300 border p-4 text-center hover:-translate-y-0.5 rounded-2xl backdrop-blur-sm",
                                                formData.gameType === "chess"
                                                    ? "border-[var(--success)]/30 bg-[var(--success)]/10 shadow-sm ring-1 ring-[var(--success)]/20"
                                                    : "border-neo-black/5 bg-white/40 hover:bg-white/60"
                                            )}
                                            onClick={() => setFormData({ ...formData, gameType: "chess" })}
                                        >
                                            <Crown className={cn("h-5 w-5 mb-1 mx-auto", formData.gameType === "chess" ? "text-[var(--success)]" : "text-neo-black")} />
                                            <h3 className={cn("font-mono text-xs font-bold uppercase", formData.gameType === "chess" ? "text-[var(--success)]" : "text-neo-black")}>Chess</h3>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Step 2: Details */}
                        {step === 2 && (
                            <div className="space-y-6">
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Tournament Name</Label>
                                    <input
                                        className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 uppercase tracking-widest"
                                        placeholder="e.g. Saturday Checkers Clash"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Description</Label>
                                    <Textarea
                                        className="w-full bg-white/50 border border-neo-black/10 rounded-xl px-4 py-3 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 min-h-[100px] font-mono resize-none focus:border-transparent"
                                        placeholder="Describe your tournament..."
                                        value={formData.description}
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Start Date & Time (Optional)</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Date</Label>
                                            <input
                                                className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono text-neo-black uppercase"
                                                type="date"
                                                value={formData.startDate}
                                                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Time (24h)</Label>
                                            <input
                                                className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono text-neo-black uppercase"
                                                type="time"
                                                lang="en-GB"
                                                step={60}
                                                value={formData.startTime24h}
                                                onChange={(e) => setFormData({ ...formData, startTime24h: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                    <p className="font-mono text-[10px] text-neo-black/50">Leave both empty for immediate start</p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">End Date & Time (Optional)</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Date</Label>
                                            <input
                                                className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono text-neo-black uppercase"
                                                type="date"
                                                value={formData.endDate}
                                                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Time (24h)</Label>
                                            <input
                                                className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono text-neo-black uppercase"
                                                type="time"
                                                lang="en-GB"
                                                step={60}
                                                value={formData.endTime24h}
                                                onChange={(e) => setFormData({ ...formData, endTime24h: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                    <p className="font-mono text-[10px] text-neo-black/50">Leave empty if no specific end time</p>
                                </div>
                            </div>
                        )}

                        {/* Step 3: Settings */}
                        {step === 3 && (
                            <div className="space-y-6">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Max Players</Label>
                                        <Select
                                            value={formData.maxPlayers}
                                            onValueChange={(v) => setFormData({ ...formData, maxPlayers: v })}
                                        >
                                            <SelectTrigger className="h-12 border border-neo-black/10 bg-white/50 text-neo-black rounded-xl font-mono focus:ring-2 focus:ring-neo-black/20 focus:outline-none shadow-sm backdrop-blur-sm transition-all text-sm font-bold uppercase">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl border border-neo-black/5 bg-white/90 backdrop-blur-xl shadow-lg">
                                                <SelectItem value="4" className="font-mono text-neo-black cursor-pointer rounded-lg">4 Players</SelectItem>
                                                <SelectItem value="8" className="font-mono text-neo-black cursor-pointer rounded-lg">8 Players</SelectItem>
                                                <SelectItem value="16" className="font-mono text-neo-black cursor-pointer rounded-lg">16 Players</SelectItem>
                                                <SelectItem value="32" className="font-mono text-neo-black cursor-pointer rounded-lg">32 Players</SelectItem>
                                                <SelectItem value="64" className="font-mono text-neo-black cursor-pointer rounded-lg">64 Players</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Min Players</Label>
                                        <Select
                                            value={formData.minPlayers}
                                            onValueChange={(v) => setFormData({ ...formData, minPlayers: v })}
                                        >
                                            <SelectTrigger className="h-12 border border-neo-black/10 bg-white/50 text-neo-black rounded-xl font-mono focus:ring-2 focus:ring-neo-black/20 focus:outline-none shadow-sm backdrop-blur-sm transition-all text-sm font-bold uppercase">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl border border-neo-black/5 bg-white/90 backdrop-blur-xl shadow-lg">
                                                <SelectItem value="2" className="font-mono text-neo-black cursor-pointer rounded-lg">2 Players</SelectItem>
                                                <SelectItem value="4" className="font-mono text-neo-black cursor-pointer rounded-lg">4 Players</SelectItem>
                                                <SelectItem value="8" className="font-mono text-neo-black cursor-pointer rounded-lg">8 Players</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Entry Fee</Label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <button
                                            onClick={() => setFormData({ ...formData, registrationMode: "0", entryFee: "0" })}
                                            className={cn("h-12 text-sm font-bold uppercase rounded-xl transition-all font-mono", formData.registrationMode === "0" ? "bg-[var(--info)] text-white shadow-md border border-[var(--info)]" : "bg-white/50 text-neo-black/60 border border-neo-black/10 hover:bg-white/80")}
                                        >
                                            Free Entry
                                        </button>
                                        <button
                                            onClick={() => setFormData({ ...formData, registrationMode: "1", entryFee: formData.entryFee === "0" ? "" : formData.entryFee })}
                                            className={cn("h-12 text-sm font-bold uppercase rounded-xl transition-all font-mono", formData.registrationMode === "1" ? "bg-[var(--info)] text-white shadow-md border border-[var(--info)]" : "bg-white/50 text-neo-black/60 border border-neo-black/10 hover:bg-white/80")}
                                        >
                                            Paid Entry
                                        </button>
                                    </div>
                                </div>

                                {formData.registrationMode === "1" && (
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Entry Fee (USDC)</Label>
                                        <input
                                            className="w-full h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono tracking-widest text-neo-black"
                                            type="number"
                                            step="0.001"
                                            value={formData.entryFee}
                                            onChange={(e) => setFormData({ ...formData, entryFee: e.target.value })}
                                            placeholder="0.00"
                                        />
                                    </div>
                                )}

                                {/* Prize Pool - Mandatory */}
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Prize Pool (USDC) <span className="text-[var(--error)]">*</span></Label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="e.g. 100"
                                        value={formData.prizePool}
                                        onChange={(e) => setFormData({ ...formData, prizePool: e.target.value })}
                                        className={cn(
                                            "w-full h-12 bg-white/50 border rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono tracking-widest text-neo-black",
                                            (formData.prizePool === "" || formData.prizePool === "0" || parseFloat(formData.prizePool) <= 0)
                                                ? "border-[var(--error)]/50 focus:ring-[var(--error)]/20"
                                                : "border-neo-black/10 focus:ring-neo-black/20"
                                        )}
                                    />
                                    <p className="font-mono text-[10px] text-neo-black/50">Required. You must fund this.</p>
                                </div>

                                {/* Tournament Access */}
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Access</Label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <button
                                            onClick={() => setFormData({ ...formData, isPrivate: false, passcode: "" })}
                                            className={cn("h-12 text-sm font-bold uppercase flex items-center justify-center gap-2 rounded-xl transition-all font-mono", !formData.isPrivate ? "bg-neo-black text-white shadow-md border border-neo-black" : "bg-white/50 text-neo-black/60 border border-neo-black/10 hover:bg-white/80")}
                                        >
                                            <Unlock className="h-4 w-4" />
                                            Public
                                        </button>
                                        <button
                                            onClick={() => setFormData({ ...formData, isPrivate: true })}
                                            className={cn("h-12 text-sm font-bold uppercase flex items-center justify-center gap-2 rounded-xl transition-all font-mono", formData.isPrivate ? "bg-[var(--warning)] text-white shadow-md border border-[var(--warning)]" : "bg-white/50 text-neo-black/60 border border-neo-black/10 hover:bg-white/80")}
                                        >
                                            <Lock className="h-4 w-4" />
                                            Private
                                        </button>
                                    </div>
                                </div>

                                {formData.isPrivate && (
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Access Passcode</Label>
                                        <div className="flex gap-2">
                                            <input
                                                className="flex-1 h-12 bg-white/50 border border-neo-black/10 rounded-xl px-4 text-sm font-bold shadow-sm backdrop-blur-sm focus:ring-2 focus:ring-neo-black/20 focus:outline-none transition-all placeholder:text-neo-black/30 font-mono tracking-widest text-neo-black"
                                                placeholder="ENTER CODE"
                                                value={formData.passcode}
                                                onChange={(e) => setFormData({ ...formData, passcode: e.target.value.toUpperCase() })}
                                            />
                                            <button
                                                onClick={() => setFormData({ ...formData, passcode: generatePasscode() })}
                                                className="w-12 h-12 flex items-center justify-center bg-white/80 border border-neo-black/10 rounded-xl hover:bg-white transition-all shadow-sm group"
                                            >
                                                <RefreshCw className="h-4 w-4 text-neo-black group-hover:rotate-180 transition-transform duration-500" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Step 4: Review */}
                        {step === 4 && (
                            <div className="space-y-6">
                                <div className="border border-neo-black/10 bg-white/50 backdrop-blur-sm p-6 rounded-2xl shadow-sm space-y-3 font-mono text-sm text-neo-black">
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Name</span>
                                        <span className="font-bold text-right">{formData.name}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Game</span>
                                        <span className="font-bold flex items-center gap-1">
                                            {formData.gameType === "chess" ? (
                                                <><Crown className="h-4 w-4 text-[var(--success)]" /> CHESS</>
                                            ) : (
                                                <><Disc className="h-4 w-4 text-amber-700" /> CHECKERS</>
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Format</span>
                                        <span className="font-bold">{formData.tournamentType === "0" ? "SWISS SYSTEM" : "SINGLE ELIM"}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Players</span>
                                        <span className="font-bold">{formData.minPlayers} - {formData.maxPlayers}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Entry Fee</span>
                                        <span className="font-bold">{formData.registrationMode === "0" ? "FREE" : `${formData.entryFee} USDC`}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Prize Pool</span>
                                        <span className="font-bold text-[var(--success)]">{formData.prizePool} USDC</span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Start</span>
                                        <span className="font-bold text-right">
                                            {(() => {
                                                const startDateValue = formData.startDate?.trim();
                                                const startTimeValue = formData.startTime24h?.trim();
                                                if (!startDateValue || !startTimeValue) return "IMMEDIATE";
                                                const startDateTime = new Date(`${startDateValue}T${startTimeValue}:00`);
                                                if (Number.isNaN(startDateTime.getTime())) return "IMMEDIATE";
                                                return formatDateTime24h(startDateTime.toISOString());
                                            })()}
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">End</span>
                                        <span className="font-bold text-right">
                                            {(() => {
                                                const endDateValue = formData.endDate?.trim();
                                                const endTimeValue = formData.endTime24h?.trim();
                                                if (!endDateValue || !endTimeValue) return "NOT SET";
                                                const endDateTime = new Date(`${endDateValue}T${endTimeValue}:00`);
                                                if (Number.isNaN(endDateTime.getTime())) return "NOT SET";
                                                return formatDateTime24h(endDateTime.toISOString());
                                            })()}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center border-b border-neo-black/5 pb-2">
                                        <span className="text-neo-black/50 uppercase">Access</span>
                                        <span className="font-bold flex items-center gap-1">
                                            {formData.isPrivate ? (
                                                <><Lock className="h-3 w-3 text-[var(--warning)]" /> PRIVATE</>
                                            ) : (
                                                <><Unlock className="h-3 w-3" /> PUBLIC</>
                                            )}
                                        </span>
                                    </div>
                                    {formData.isPrivate && formData.passcode && (
                                        <div className="flex justify-between items-center pt-2">
                                            <span className="text-neo-black/50 uppercase">Passcode</span>
                                            <span className="font-mono tracking-widest bg-[var(--warning)]/10 px-2 py-1 border border-[var(--warning)]/30 rounded-lg text-[var(--warning)]">{formData.passcode}</span>
                                        </div>
                                    )}
                                </div>

                                {isSuccess ? (
                                    <div className="text-center py-8 px-4 border border-[var(--success)]/20 bg-[var(--success)]/5 rounded-2xl backdrop-blur-sm shadow-sm relative overflow-hidden">
                                        <div className="absolute top-0 left-0 right-0 h-1 bg-[var(--success)]/30"></div>
                                        <CheckCircle2 className="h-16 w-16 mx-auto mb-4 text-[var(--success)]" />
                                        <h3 className="font-mono text-xl font-bold uppercase text-[var(--success)] tracking-tighter">Tournament Created!</h3>
                                        <p className="font-mono text-xs text-[var(--success)]/70 mb-6 uppercase tracking-widest">Live on the blockchain</p>
                                        <button onClick={() => setOpen(false)} className="h-12 px-8 text-sm font-bold uppercase tracking-wider text-[var(--success)] rounded-xl bg-white shadow-sm border border-[var(--success)]/20 hover:bg-[var(--success)]/5 transition-all font-mono">CLOSE</button>
                                    </div>
                                ) : (
                                    <button
                                        className="w-full h-14 text-sm font-bold tracking-widest uppercase rounded-xl bg-[var(--success)] text-white shadow-sm border border-[var(--success)] hover:brightness-110 transition-all font-mono mt-6 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                                        onClick={handleDeploy}
                                        disabled={isPending || isConfirming || isApprovingFactory || isConfirmingApproval}
                                    >
                                        {isApprovingFactory ? (
                                            <>
                                                <Loader2 className="mr-3 h-5 w-5 animate-spin" />
                                                APPROVING USDC...
                                            </>
                                        ) : isConfirmingApproval ? (
                                            <>
                                                <Loader2 className="mr-3 h-5 w-5 animate-spin" />
                                                CONFIRMING APPROVAL...
                                            </>
                                        ) : isPending || isConfirming ? (
                                            <>
                                                <Loader2 className="mr-3 h-5 w-5 animate-spin" />
                                                DEPLOYING...
                                            </>
                                        ) : needsApproval && prizePoolAmount > 0 ? (
                                            "APPROVE & CREATE"
                                        ) : (
                                            "CREATE TOURNAMENT"
                                        )}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="flex justify-between p-5 border-t border-neo-black/10 bg-white/40 backdrop-blur-md rounded-b-3xl">
                        {step > 1 && !isSuccess && (
                            <button onClick={handleBack} className="h-10 px-4 text-xs font-bold uppercase tracking-wider text-neo-black/60 bg-white/50 rounded-xl border border-neo-black/10 hover:bg-white/80 hover:text-neo-black transition-all font-mono shadow-sm flex items-center">
                                <ArrowLeft className="mr-2 h-4 w-4" /> BACK
                            </button>
                        )}
                        {step < 4 && (
                            <button onClick={handleNext}
                                className="h-10 px-6 text-xs font-bold uppercase tracking-wider text-white bg-neo-black rounded-xl border border-neo-black hover:bg-neo-black/80 transition-all font-mono shadow-md flex items-center ml-auto disabled:opacity-50 disabled:cursor-not-allowed"
                                disabled={
                                    (!formData.name && step === 2) ||
                                    (step === 3 && (
                                        (formData.registrationMode === "1" && (formData.entryFee === "" || formData.entryFee === "0" || parseFloat(formData.entryFee) <= 0)) ||
                                        (formData.prizePool === "" || formData.prizePool === "0" || parseFloat(formData.prizePool) <= 0)
                                    ))
                                }>
                                NEXT <ArrowRight className="ml-2 h-4 w-4" />
                            </button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
