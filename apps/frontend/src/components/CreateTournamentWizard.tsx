"use client";

import { useState, useEffect } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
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
import { z } from "zod";
import { useFactoryUSDCApproval } from "@/lib/useFactoryUSDCApproval";
import { parseTransactionError } from "@/lib/parseTransactionError";
import confetti from "canvas-confetti";

// Zod Schema Definition (Same as before)
const tournamentSchema = z.object({
    name: z.string().min(1, "Tournament name is required"),
    description: z.string().optional(),
    tournamentType: z.enum(["0", "1"]),
    gameType: z.enum(["checkers", "chess"]),
    maxPlayers: z.string(),
    minPlayers: z.string(),
    registrationMode: z.enum(["0", "1"]),
    entryFee: z.string().superRefine((val, ctx) => {
        if (val === "" || val === "0") return;
        const parsed = parseFloat(val);
        if (isNaN(parsed) || parsed < 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Entry fee must be a valid positive number",
            });
        }
    }),
    prizePool: z.string().superRefine((val, ctx) => {
        if (val === "" || val === "0") {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Prize pool is required and must be greater than 0 USDC",
            });
            return;
        }
        const parsed = parseFloat(val);
        if (isNaN(parsed) || parsed <= 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Prize pool must be a valid positive number greater than 0",
            });
        }
    }),
    startDate: z.string().optional(),
    startTime24h: z.string().optional(),
    autoStart: z.boolean(),
    isPrivate: z.boolean(),
    passcode: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.registrationMode === "1") {
        const fee = parseFloat(data.entryFee);
        if (isNaN(fee) || fee <= 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Paid tournaments must have an entry fee greater than 0 USDC",
                path: ["entryFee"],
            });
        }
    }
    if (data.isPrivate && (!data.passcode || data.passcode.length < 4)) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Private tournaments must have a passcode (min 4 chars)",
            path: ["passcode"],
        });
    }
    const hasStartDate = !!(data.startDate && data.startDate.trim() !== "");
    const hasStartTime = !!(data.startTime24h && data.startTime24h.trim() !== "");

    if (hasStartDate || hasStartTime) {
        if (!hasStartDate) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start date is required when a start time is set",
                path: ["startDate"],
            });
        }
        if (!hasStartTime) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start time (HH:MM, 24h) is required when a start date is set",
                path: ["startTime24h"],
            });
        }

        const dateIsValid = !hasStartDate || /^\\d{4}-\\d{2}-\\d{2}$/.test(data.startDate!.trim());
        const timeIsValid =
            !hasStartTime || /^([01]\\d|2[0-3]):[0-5]\\d$/.test(data.startTime24h!.trim());

        if (hasStartDate && !dateIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start date must be in YYYY-MM-DD format",
                path: ["startDate"],
            });
        }

        if (hasStartTime && !timeIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start time must be in HH:MM 24-hour format",
                path: ["startTime24h"],
            });
        }

        if (hasStartDate && hasStartTime && dateIsValid && timeIsValid) {
            const startDateTime = new Date(`${data.startDate!.trim()}T${data.startTime24h!.trim()}:00`);
            const now = new Date();

            if (isNaN(startDateTime.getTime())) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "Invalid date/time",
                    path: ["startTime24h"],
                });
            } else if (startDateTime <= now) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "Start time must be in the future",
                    path: ["startTime24h"],
                });
            }
        }
    }
    const minPlayers = parseInt(data.minPlayers);
    const maxPlayers = parseInt(data.maxPlayers);
    if (!isNaN(minPlayers) && !isNaN(maxPlayers) && minPlayers > maxPlayers) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Minimum players cannot exceed maximum players",
            path: ["minPlayers"],
        });
    }
});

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
    const [formData, setFormData] = useState({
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
        autoStart: false,
        isPrivate: false,
        passcode: "",
    });

    // Local input states for debounced text fields (prevents re-rendering 887-line component on every keystroke)
    const [nameInput, setNameInput] = useState(formData.name);
    const [descriptionInput, setDescriptionInput] = useState(formData.description);
    const [passcodeInput, setPasscodeInput] = useState(formData.passcode);
    const debouncedName = useDebouncedValue(nameInput, 250);
    const debouncedDescription = useDebouncedValue(descriptionInput, 250);
    const debouncedPasscode = useDebouncedValue(passcodeInput, 250);

    // Sync debounced values back to formData
    useEffect(() => { setFormData(prev => ({ ...prev, name: debouncedName })); }, [debouncedName]);
    useEffect(() => { setFormData(prev => ({ ...prev, description: debouncedDescription })); }, [debouncedDescription]);
    useEffect(() => { setFormData(prev => ({ ...prev, passcode: debouncedPasscode })); }, [debouncedPasscode]);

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
        // Flush debounced text fields before validation so "type then click Next" works correctly
        const flushedFormData = { ...formData, name: nameInput, description: descriptionInput, passcode: passcodeInput };
        setFormData(flushedFormData);
        try {
            if (step === 2) {
                if (!nameInput) {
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

        // Flush debounced fields before final validation
        const flushedData = { ...formData, name: nameInput, description: descriptionInput, passcode: passcodeInput };
        setFormData(flushedData);
        const validationResult = tournamentSchema.safeParse(flushedData);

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

            const config = {
                tournamentType: parseInt(data.tournamentType),
                name: data.name,
                description: data.description || "",
                maxPlayers: BigInt(data.maxPlayers),
                registrationMode: parseInt(data.registrationMode),
                entryFee: entryFeeWei,
                startTime: startTimeUnix,
                endTime: 0n,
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
            <BrutalistButton
                onClick={handleOpenDialog}
                className="h-10 px-4 text-xs bg-green-400 text-neo-black border-green-900 hover:bg-green-300"
            >
                CREATE
            </BrutalistButton>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-[600px] border-4 border-neo-black bg-neo-white shadow-neo-lg p-0 overflow-hidden">
                    <DialogHeader className="border-b-4 border-neo-black p-4 bg-neo-platinum flex flex-row items-center justify-between">
                        <DialogTitle className="font-mono text-xl font-bold uppercase text-neo-black tracking-tighter">
                            New Tournament
                        </DialogTitle>
                    </DialogHeader>

                    <div className="p-6 overflow-y-auto max-h-[70vh]">
                        {/* Progress Steps */}
                        <div className="flex items-center justify-between mb-8 px-2 relative">
                             {/* Connecting Line */}
                             <div className="absolute left-0 right-0 top-5 h-1 bg-gray-300 dark:bg-gray-600 -z-0 mx-6 hidden md:block" />
                             
                            {[1, 2, 3, 4].map((i) => (
                                <div key={i} className="flex flex-col items-center gap-2 relative z-10">
                                    <div className={cn(
                                        "w-10 h-10 flex items-center justify-center font-mono text-lg font-bold border-2 transition-all duration-200",
                                        step >= i
                                            ? "bg-neo-black text-neo-white border-neo-black shadow-neo-sm"
                                            : "bg-neo-white border-gray-400 text-gray-400 dark:border-gray-600 dark:text-gray-600"
                                    )}>
                                        {step > i ? <CheckCircle2 className="h-5 w-5" /> : i}
                                    </div>
                                    <span className={cn(
                                        "font-mono text-[10px] font-bold uppercase tracking-wider",
                                        step >= i ? "text-neo-black" : "text-gray-400 dark:text-gray-600"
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
                                                "cursor-pointer transition-all duration-200 border-2 p-2 text-center hover:-translate-y-0.5",
                                                formData.tournamentType === "0"
                                                    ? "border-neo-black bg-yellow-100 dark:bg-yellow-900 shadow-neo-sm"
                                                    : "border-gray-300 bg-neo-white hover:border-gray-500 dark:border-gray-600"
                                            )}
                                            onClick={() => setFormData({ ...formData, tournamentType: "0" })}
                                        >
                                            <Trophy className="h-5 w-5 mb-1 mx-auto text-neo-black" />
                                            <h3 className="font-mono text-xs font-bold text-neo-black uppercase">Swiss</h3>
                                            <p className="font-mono text-[8px] text-gray-600 dark:text-gray-400">All rounds.</p>
                                        </div>
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-200 border-2 p-2 text-center hover:-translate-y-0.5",
                                                formData.tournamentType === "1"
                                                    ? "border-neo-black bg-blue-100 dark:bg-blue-900 shadow-neo-sm"
                                                    : "border-gray-300 bg-neo-white hover:border-gray-500 dark:border-gray-600"
                                            )}
                                            onClick={() => setFormData({ ...formData, tournamentType: "1" })}
                                        >
                                            <Users className="h-5 w-5 mb-1 mx-auto text-neo-black" />
                                            <h3 className="font-mono text-xs font-bold text-neo-black uppercase">Single Elim</h3>
                                            <p className="font-mono text-[8px] text-gray-600 dark:text-gray-400">Bracket style.</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="font-mono text-[10px] font-bold uppercase tracking-wider text-neo-black">Game</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-200 border-2 p-2 text-center hover:-translate-y-0.5",
                                                formData.gameType === "checkers"
                                                    ? "border-neo-black bg-[#8B4513] text-white shadow-neo-sm"
                                                    : "border-gray-300 bg-neo-white hover:border-gray-500 dark:border-gray-600"
                                            )}
                                            onClick={() => setFormData({ ...formData, gameType: "checkers" })}
                                        >
                                            <Disc className={cn("h-5 w-5 mb-1 mx-auto", formData.gameType === "checkers" ? "text-white" : "text-neo-black")} />
                                            <h3 className={cn("font-mono text-xs font-bold uppercase", formData.gameType === "checkers" ? "text-white" : "text-neo-black")}>Checkers</h3>
                                        </div>
                                        <div
                                            className={cn(
                                                "cursor-pointer transition-all duration-200 border-2 p-2 text-center hover:-translate-y-0.5",
                                                formData.gameType === "chess"
                                                    ? "border-neo-black bg-[#22c55e] text-white shadow-neo-sm"
                                                    : "border-gray-300 bg-neo-white hover:border-gray-500 dark:border-gray-600"
                                            )}
                                            onClick={() => setFormData({ ...formData, gameType: "chess" })}
                                        >
                                            <Crown className={cn("h-5 w-5 mb-1 mx-auto", formData.gameType === "chess" ? "text-white" : "text-neo-black")} />
                                            <h3 className={cn("font-mono text-xs font-bold uppercase", formData.gameType === "chess" ? "text-white" : "text-neo-black")}>Chess</h3>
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
                                    <BrutalistInput
                                        placeholder="e.g. Saturday Checkers Clash"
                                        value={nameInput}
                                        onChange={(e) => setNameInput(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Description</Label>
                                    <Textarea
                                        className="rounded-none border-2 border-neo-black bg-neo-white text-neo-black focus:ring-0 focus:border-neo-black focus:shadow-neo transition-all p-3 font-mono text-sm min-h-[100px]"
                                        placeholder="Describe your tournament..."
                                        value={descriptionInput}
                                        onChange={(e) => setDescriptionInput(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Start Date & Time (Optional)</Label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Date</Label>
                                            <BrutalistInput
                                                type="date"
                                                value={formData.startDate}
                                                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="font-mono text-[10px] text-gray-500 dark:text-gray-400 uppercase">Time (24h)</Label>
                                            <BrutalistInput
                                                type="time"
                                                lang="en-GB"
                                                step={60}
                                                value={formData.startTime24h}
                                                onChange={(e) => setFormData({ ...formData, startTime24h: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                    <p className="font-mono text-[10px] text-gray-500 dark:text-gray-400">Leave both empty for immediate start</p>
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
                                            <SelectTrigger className="h-12 border-2 border-neo-black bg-neo-white text-neo-black rounded-none font-mono focus:ring-0 focus:shadow-neo">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-none border-2 border-neo-black bg-neo-white shadow-neo">
                                                <SelectItem value="4" className="font-mono text-neo-black">4 Players</SelectItem>
                                                <SelectItem value="8" className="font-mono text-neo-black">8 Players</SelectItem>
                                                <SelectItem value="16" className="font-mono text-neo-black">16 Players</SelectItem>
                                                <SelectItem value="32" className="font-mono text-neo-black">32 Players</SelectItem>
                                                <SelectItem value="64" className="font-mono text-neo-black">64 Players</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Min Players</Label>
                                        <Select
                                            value={formData.minPlayers}
                                            onValueChange={(v) => setFormData({ ...formData, minPlayers: v })}
                                        >
                                            <SelectTrigger className="h-12 border-2 border-neo-black bg-neo-white text-neo-black rounded-none font-mono focus:ring-0 focus:shadow-neo">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-none border-2 border-neo-black bg-neo-white shadow-neo">
                                                <SelectItem value="2" className="font-mono text-neo-black">2 Players</SelectItem>
                                                <SelectItem value="4" className="font-mono text-neo-black">4 Players</SelectItem>
                                                <SelectItem value="8" className="font-mono text-neo-black">8 Players</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Entry Fee</Label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <BrutalistButton
                                            active={formData.registrationMode === "0"}
                                            onClick={() => setFormData({ ...formData, registrationMode: "0", entryFee: "0" })}
                                            className="h-12 text-sm"
                                        >
                                            FREE ENTRY
                                        </BrutalistButton>
                                        <BrutalistButton
                                            active={formData.registrationMode === "1"}
                                            onClick={() => setFormData({ ...formData, registrationMode: "1", entryFee: formData.entryFee === "0" ? "" : formData.entryFee })}
                                            className="h-12 text-sm"
                                        >
                                            PAID ENTRY
                                        </BrutalistButton>
                                    </div>
                                </div>

                                {formData.registrationMode === "1" && (
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Entry Fee (USDC)</Label>
                                        <BrutalistInput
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
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Prize Pool (USDC) <span className="text-red-500">*</span></Label>
                                    <BrutalistInput
                                        type="number"
                                        step="0.01"
                                        placeholder="e.g. 100"
                                        value={formData.prizePool}
                                        onChange={(e) => setFormData({ ...formData, prizePool: e.target.value })}
                                        className={cn(
                                            (formData.prizePool === "" || formData.prizePool === "0" || parseFloat(formData.prizePool) <= 0)
                                                ? "border-red-500"
                                                : ""
                                        )}
                                    />
                                    <p className="font-mono text-[10px] text-gray-500 dark:text-gray-400">Required. You must fund this.</p>
                                </div>

                                {/* Tournament Access */}
                                <div className="space-y-2">
                                    <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Access</Label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <BrutalistButton
                                            active={!formData.isPrivate}
                                            onClick={() => setFormData({ ...formData, isPrivate: false, passcode: "" })}
                                            className="h-12 text-sm gap-2"
                                        >
                                            <Unlock className="h-4 w-4" />
                                            PUBLIC
                                        </BrutalistButton>
                                        <BrutalistButton
                                            active={formData.isPrivate}
                                            onClick={() => setFormData({ ...formData, isPrivate: true })}
                                            className="h-12 text-sm gap-2"
                                        >
                                            <Lock className="h-4 w-4" />
                                            PRIVATE
                                        </BrutalistButton>
                                    </div>
                                </div>

                                {formData.isPrivate && (
                                    <div className="space-y-2">
                                        <Label className="font-mono text-xs font-bold uppercase tracking-wider text-neo-black">Access Passcode</Label>
                                        <div className="flex gap-2">
                                            <BrutalistInput
                                                placeholder="ENTER CODE"
                                                value={passcodeInput}
                                                onChange={(e) => setPasscodeInput(e.target.value.toUpperCase())}
                                                className="tracking-widest"
                                            />
                                            <BrutalistButton
                                                onClick={() => setPasscodeInput(generatePasscode())}
                                                className="w-12 px-0 bg-neo-white"
                                            >
                                                <RefreshCw className="h-4 w-4 text-neo-black" />
                                            </BrutalistButton>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Step 4: Review */}
                        {step === 4 && (
                            <div className="space-y-6">
                                <div className="border-2 border-neo-black bg-neo-white p-6 shadow-neo space-y-3 font-mono text-sm text-neo-black">
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Name</span>
                                        <span className="font-bold text-right">{formData.name}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Game</span>
                                        <span className="font-bold flex items-center gap-1">
                                            {formData.gameType === "chess" ? (
                                                <><Crown className="h-4 w-4 text-green-600 dark:text-green-400" /> CHESS</>
                                            ) : (
                                                <><Disc className="h-4 w-4 text-red-600 dark:text-red-400" /> CHECKERS</>
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Format</span>
                                        <span className="font-bold">{formData.tournamentType === "0" ? "SWISS SYSTEM" : "SINGLE ELIM"}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Players</span>
                                        <span className="font-bold">{formData.minPlayers} - {formData.maxPlayers}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Entry Fee</span>
                                        <span className="font-bold">{formData.registrationMode === "0" ? "FREE" : `${formData.entryFee} USDC`}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Prize Pool</span>
                                        <span className="font-bold text-green-600 dark:text-green-400">{formData.prizePool} USDC</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 dark:border-gray-700 pb-2">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Start</span>
                                        <span className="font-bold text-right">
                                            {(() => {
                                                const startDateValue = formData.startDate.trim();
                                                const startTimeValue = formData.startTime24h.trim();
                                                if (!startDateValue || !startTimeValue) return "IMMEDIATE";
                                                const startDateTime = new Date(`${startDateValue}T${startTimeValue}:00`);
                                                if (Number.isNaN(startDateTime.getTime())) return "IMMEDIATE";
                                                return formatDateTime24h(startDateTime.toISOString());
                                            })()}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-gray-500 dark:text-gray-400 uppercase">Access</span>
                                        <span className="font-bold flex items-center gap-1">
                                            {formData.isPrivate ? (
                                                <><Lock className="h-3 w-3" /> PRIVATE</>
                                            ) : (
                                                <><Unlock className="h-3 w-3" /> PUBLIC</>
                                            )}
                                        </span>
                                    </div>
                                    {formData.isPrivate && formData.passcode && (
                                        <div className="flex justify-between items-center pt-2">
                                            <span className="text-gray-500 dark:text-gray-400 uppercase">Passcode</span>
                                            <span className="font-mono tracking-widest bg-yellow-100 dark:bg-yellow-900/50 px-2 py-1 border border-neo-black">{formData.passcode}</span>
                                        </div>
                                    )}
                                </div>

                                {isSuccess ? (
                                    <div className="text-center py-6 border-2 border-green-500 bg-green-50 dark:bg-green-900/20 shadow-neo">
                                        <CheckCircle2 className="h-16 w-16 mx-auto mb-4 text-green-500" />
                                        <h3 className="font-mono text-xl font-bold uppercase text-green-700 dark:text-green-400">Tournament Created!</h3>
                                        <p className="font-mono text-sm text-green-600 dark:text-green-500 mb-6">Your tournament is now live on the blockchain.</p>
                                        <BrutalistButton onClick={() => setOpen(false)} className="bg-neo-white text-neo-black">CLOSE</BrutalistButton>
                                    </div>
                                ) : (
                                    <BrutalistButton
                                        className="w-full h-16 text-lg bg-green-500 text-neo-black border-green-900 hover:bg-green-400 mt-6 shadow-neo"
                                        onClick={handleDeploy}
                                        disabled={isPending || isConfirming || isApprovingFactory || isConfirmingApproval}
                                    >
                                        {isApprovingFactory ? (
                                            <>
                                                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                                APPROVING USDC...
                                            </>
                                        ) : isConfirmingApproval ? (
                                            <>
                                                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                                CONFIRMING APPROVAL...
                                            </>
                                        ) : isPending || isConfirming ? (
                                            <>
                                                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                                DEPLOYING...
                                            </>
                                        ) : needsApproval && prizePoolAmount > 0 ? (
                                            "APPROVE & CREATE"
                                        ) : (
                                            "CREATE TOURNAMENT"
                                        )}
                                    </BrutalistButton>
                                )}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="flex justify-between p-4 border-t-4 border-neo-black bg-neo-platinum">
                        {step > 1 && !isSuccess && (
                            <BrutalistButton onClick={handleBack} className="bg-neo-white border-gray-400 text-gray-600 dark:text-gray-400 dark:border-gray-600">
                                <ArrowLeft className="mr-2 h-4 w-4" /> BACK
                            </BrutalistButton>
                        )}
                        {step < 4 && (
                            <BrutalistButton onClick={handleNext}
                                className="bg-neo-black text-neo-white hover:bg-gray-800 ml-auto"
                                disabled={
                                    (!formData.name && step === 2) ||
                                    (step === 3 && (
                                        (formData.registrationMode === "1" && (formData.entryFee === "" || formData.entryFee === "0" || parseFloat(formData.entryFee) <= 0)) ||
                                        (formData.prizePool === "" || formData.prizePool === "0" || parseFloat(formData.prizePool) <= 0)
                                    ))
                                }>
                                NEXT <ArrowRight className="ml-2 h-4 w-4" />
                            </BrutalistButton>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
