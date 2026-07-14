"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAccount } from "wagmi";
import { Loader2, Trophy, Search, ArrowLeft, X, CheckCircle2, Coins, Users } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { useTournamentRegistration } from "@/lib/contracts/useTournamentRegistration";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import confetti from "canvas-confetti";

interface TournamentSummary {
    id: string;
    name: string;
    gameType: string;
    playerCount: number;
    maxPlayers: number;
    entryFee: string;
    prizePool: string;
    is_private?: boolean;
    shortCode?: string;
    contractAddress?: string;
}

interface JoinTournamentModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

type ModalView = "list" | "register" | "processing" | "complete";

export function JoinTournamentModal({ open, onOpenChange }: JoinTournamentModalProps) {
    const { address } = useAccount();
    const { ensureWalletConnected } = usePrivyAuth();

    const [view, setView] = useState<ModalView>("list");
    const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [inviteCode, setInviteCode] = useState("");
    const [inviteError, setInviteError] = useState<string | null>(null);
    const [isLookingUp, setIsLookingUp] = useState(false);

    // Selected tournament for registration
    const [selectedTournament, setSelectedTournament] = useState<TournamentSummary | null>(null);
    const [passcode, setPasscode] = useState("");

    const {
        registerForTournament,
        reset: resetRegistration,
        isRegistering,
        isApproving,
        isSubmittingRegistration,
        isConfirmingRegistration,
        isComplete,
        error: registrationError,
        step,
    } = useTournamentRegistration();

    useEffect(() => {
        if (isComplete) {
            setView("complete");
            confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
        }
    }, [isComplete]);

    // Reset everything when modal opens
    useEffect(() => {
        if (open) {
            setView("list");
            setError(null);
            setInviteCode("");
            setInviteError(null);
            setSelectedTournament(null);
            setPasscode("");
            resetRegistration();
            fetchTournaments();
        }
    }, [open]);

    const fetchTournaments = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
            const res = await fetch(`${apiUrl}/api/tournaments?status=registration&limit=20`);
            const data = await res.json();
            const list: TournamentSummary[] = (data.data || []).filter(
                (t: TournamentSummary) => !t.is_private
            );
            setTournaments(list);
        } catch {
            setError("Couldn't load tournaments. Please try again.");
        } finally {
            setIsLoading(false);
        }
    }, []);

    const handleLookupCode = useCallback(async () => {
        if (!inviteCode.trim()) return;
        setIsLookingUp(true);
        setInviteError(null);
        try {
            const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
            const res = await fetch(`${apiUrl}/api/tournaments/lookup/${inviteCode.trim()}`);
            if (!res.ok) {
                setInviteError("Tournament not found with that invite code.");
                return;
            }
            const data = await res.json();
            if (data.success && data.data) {
                setSelectedTournament(data.data);
                setView("register");
            } else {
                setInviteError("Tournament not found with that invite code.");
            }
        } catch {
            setInviteError("Couldn't look up invite code. Please try again.");
        } finally {
            setIsLookingUp(false);
        }
    }, [inviteCode]);

    const handleSelectTournament = useCallback((t: TournamentSummary) => {
        setSelectedTournament(t);
        setView("register");
    }, []);

    const handleRegister = useCallback(async () => {
        if (!address) {
            ensureWalletConnected();
            return;
        }
        if (!selectedTournament?.contractAddress) {
            setError("Tournament contract address not available.");
            return;
        }

        setView("processing");
        setError(null);

        await registerForTournament({
            tournamentAddress: selectedTournament.contractAddress as `0x${string}`,
            entryFeeUSDC: Number(selectedTournament.entryFee) || 0,
            passcode: passcode || undefined,
        });
    }, [address, ensureWalletConnected, selectedTournament, passcode, registerForTournament]);

    const handleBack = useCallback(() => {
        setView("list");
        setSelectedTournament(null);
        setPasscode("");
        setError(null);
        resetRegistration();
    }, [resetRegistration]);

    const handleClose = useCallback(() => {
        onOpenChange(false);
        resetRegistration();
    }, [onOpenChange, resetRegistration]);

    const entryFeeNum = Number(selectedTournament?.entryFee || 0);
    const isPrivate = selectedTournament?.is_private === true ||
        (selectedTournament as any)?.passcode_hash &&
        (selectedTournament as any)?.passcode_hash !== "0x0000000000000000000000000000000000000000000000000000000000000000";

    const renderProcessing = () => {
        const steps = [
            { key: "approving", label: "Approving USDC...", icon: Coins },
            { key: "registering", label: "Registering on-chain...", icon: Loader2 },
            { key: "confirming", label: "Confirming transaction...", icon: Search },
            { key: "complete", label: "Registered!", icon: CheckCircle2 },
        ];

        const currentStep = step === "idle" ? (entryFeeNum > 0 ? "approving" : "registering") : step;

        return (
            <div className="py-8 space-y-6">
                <div className="text-center">
                    <Loader2 className="h-12 w-12 animate-spin mx-auto text-neo-black/60 mb-3" />
                    <p className="text-lg font-bold font-mono">Joining Tournament</p>
                    <p className="text-sm text-neo-black/60 mt-1">{selectedTournament?.name}</p>
                </div>

                <div className="space-y-3 max-w-xs mx-auto">
                    {steps.map((s, i) => {
                        const isActive = currentStep === s.key;
                        const isDone = steps.findIndex(x => x.key === currentStep) > i;
                        const Icon = s.icon;
                        return (
                            <div key={s.key} className={`flex items-center gap-3 text-sm font-mono ${isDone ? "text-[var(--success)]" : isActive ? "text-neo-black" : "text-neo-black/30"}`}>
                                <div className={`h-6 w-6 rounded-full flex items-center justify-center border-2 ${isDone ? "border-[var(--success)] bg-[var(--success)]/10" : isActive ? "border-neo-black bg-neo-black/5" : "border-neo-black/20"}`}>
                                    {isDone ? (
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                    ) : isActive && s.key !== "complete" ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <div className={`h-2 w-2 rounded-full ${isActive ? "bg-neo-black" : "bg-neo-black/20"}`} />
                                    )}
                                </div>
                                <span>{s.label}</span>
                            </div>
                        );
                    })}
                </div>

                {registrationError && (
                    <div className="text-center">
                        <p className="text-xs text-[var(--error)] font-mono bg-[var(--error)]/5 border border-[var(--error)]/20 rounded-lg p-3">
                            {registrationError}
                        </p>
                        <button
                            onClick={handleBack}
                            className="mt-3 text-xs font-bold uppercase text-neo-black/60 hover:text-neo-black font-mono"
                        >
                            Try Again
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderComplete = () => (
        <div className="py-8 text-center space-y-4">
            <div className="h-16 w-16 rounded-full bg-[var(--success)]/10 border-2 border-[var(--success)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-8 w-8 text-[var(--success)]" />
            </div>
            <div>
                <p className="text-xl font-bold font-mono">You're In!</p>
                <p className="text-sm text-neo-black/60 mt-1">
                    Successfully registered for <span className="font-bold">{selectedTournament?.name}</span>
                </p>
            </div>
            <button
                onClick={handleClose}
                className="h-12 px-8 border-2 border-neo-black bg-neo-black text-neo-white text-xs font-bold font-mono uppercase tracking-wider hover:bg-neo-white hover:text-neo-black transition-all"
            >
                Done
            </button>
        </div>
    );

    const renderRegister = () => (
        <div className="space-y-6">
            <button
                onClick={handleBack}
                className="flex items-center gap-1.5 text-xs font-mono text-neo-black/60 hover:text-neo-black transition-colors"
            >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to list
            </button>

            {selectedTournament && (
                <div className="border-2 border-neo-black/10 rounded-2xl p-5 space-y-3 bg-neo-white/50">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-brand-brown shadow-md flex items-center justify-center">
                            <Trophy className="h-5 w-5 text-white" />
                        </div>
                        <div>
                            <p className="font-bold font-mono text-sm uppercase">{selectedTournament.name}</p>
                            <p className="text-xs text-neo-black/60">
                                {selectedTournament.gameType === "chess" ? "♟️ Chess" : "⚫ Checkers"}
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                        <div className="bg-neo-black/5 rounded-xl p-3">
                            <p className="text-neo-black/50 uppercase">Entry Fee</p>
                            <p className="font-bold text-sm mt-0.5">
                                {entryFeeNum > 0 ? `$${entryFeeNum} USDC` : "FREE"}
                            </p>
                        </div>
                        <div className="bg-neo-black/5 rounded-xl p-3">
                            <p className="text-neo-black/50 uppercase">Prize Pool</p>
                            <p className="font-bold text-sm mt-0.5">
                                ${selectedTournament.prizePool}
                            </p>
                        </div>
                        <div className="bg-neo-black/5 rounded-xl p-3">
                            <p className="text-neo-black/50 uppercase">Players</p>
                            <p className="font-bold text-sm mt-0.5">
                                {selectedTournament.playerCount}/{selectedTournament.maxPlayers}
                            </p>
                        </div>
                        <div className="bg-neo-black/5 rounded-xl p-3">
                            <p className="text-neo-black/50 uppercase">Code</p>
                            <p className="font-bold text-sm mt-0.5 font-mono tracking-wider">
                                {selectedTournament.shortCode || "—"}
                            </p>
                        </div>
                    </div>

                    {isPrivate && (
                        <div>
                            <label className="text-xs font-bold font-mono text-neo-black/60 uppercase block mb-1.5">
                                Passcode <span className="text-[var(--error)]">*</span>
                            </label>
                            <input
                                type="text"
                                placeholder="Enter tournament passcode"
                                className="w-full h-11 px-3 border-2 border-neo-black/30 bg-neo-white text-sm font-mono focus:border-neo-black focus:outline-none uppercase tracking-widest"
                                value={passcode}
                                onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                            />
                        </div>
                    )}

                    {error && (
                        <p className="text-xs text-[var(--error)] font-mono bg-[var(--error)]/5 border border-[var(--error)]/20 rounded-lg p-3">
                            {error}
                        </p>
                    )}

                    {registrationError && (
                        <p className="text-xs text-[var(--error)] font-mono bg-[var(--error)]/5 border border-[var(--error)]/20 rounded-lg p-3">
                            {registrationError}
                        </p>
                    )}

                    <button
                        onClick={handleRegister}
                        disabled={isPrivate && !passcode.trim()}
                        className="w-full h-12 border-2 border-neo-black bg-neo-black text-neo-white text-xs font-bold font-mono uppercase tracking-wider hover:bg-neo-white hover:text-neo-black transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        {isRegistering ? (
                            <span className="flex items-center justify-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Processing...
                            </span>
                        ) : (
                            "Confirm Entry"
                        )}
                    </button>
                </div>
            )}
        </div>
    );

    const renderList = () => (
        <div className="space-y-4">
            {/* Open Tournaments Section */}
            <div>
                <p className="text-xs font-bold font-mono uppercase text-neo-black/50 mb-3 tracking-wider">
                    {isLoading ? "Loading..." : `${tournaments.length} Open Tournament${tournaments.length !== 1 ? "s" : ""}`}
                </p>

                {isLoading ? (
                    <div className="flex items-center justify-center py-8 border-2 border-dashed border-neo-black/10 rounded-2xl">
                        <Loader2 className="h-6 w-6 animate-spin text-neo-black/40" />
                    </div>
                ) : tournaments.length > 0 ? (
                    <div className="space-y-2 max-h-[300px] overflow-y-auto">
                        {tournaments.map((t) => {
                            const spotsLeft = t.maxPlayers - t.playerCount;
                            const isFull = spotsLeft <= 0;
                            return (
                                <div
                                    key={t.id}
                                    className={`flex items-center justify-between border-2 border-neo-black/10 rounded-xl p-3 transition-all ${isFull ? "opacity-50" : "hover:border-neo-black/30 hover:bg-neo-white/60"}`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="h-9 w-9 rounded-lg bg-brand-brown shadow-sm flex items-center justify-center shrink-0">
                                            <Trophy className="h-4 w-4 text-white" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold font-mono uppercase truncate">{t.name}</p>
                                            <p className="text-[10px] text-neo-black/50 font-mono">
                                                {t.gameType === "chess" ? "♟️ Chess" : "⚫ Checkers"} · {t.playerCount}/{t.maxPlayers} · {Number(t.entryFee) > 0 ? `$${t.entryFee}` : "FREE"}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        disabled={isFull}
                                        onClick={() => handleSelectTournament(t)}
                                        className={`shrink-0 h-9 px-4 text-[10px] font-bold font-mono uppercase tracking-wider border-2 transition-all ${isFull ? "border-neo-black/10 text-neo-black/30 cursor-not-allowed" : "border-neo-black bg-neo-black text-neo-white hover:bg-neo-white hover:text-neo-black"}`}
                                    >
                                        {isFull ? "Full" : "Join"}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="border-2 border-dashed border-neo-black/10 rounded-2xl p-6 text-center">
                        <Trophy className="h-6 w-6 mx-auto text-neo-black/30 mb-2" />
                        <p className="text-xs font-bold font-mono text-neo-black/50">No Open Tournaments</p>
                        <p className="text-[10px] text-neo-black/40 mt-0.5">Check back later or create one in Lobby</p>
                    </div>
                )}

                {error && (
                    <p className="text-xs text-[var(--error)] font-mono bg-[var(--error)]/5 rounded-xl p-3 mt-2">{error}</p>
                )}
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-neo-black/10" />
                <span className="text-[10px] font-mono font-bold text-neo-black/30 uppercase tracking-wider">or</span>
                <div className="flex-1 h-px bg-neo-black/10" />
            </div>

            {/* Invite Code Section */}
            <div>
                <p className="text-xs font-bold font-mono uppercase text-neo-black/50 mb-2 tracking-wider">Have an Invite Code?</p>
                <div className="flex gap-2">
                    <input
                        type="text"
                        placeholder="e.g. CK-4A3B2"
                        className="flex-1 h-11 px-3 border-2 border-neo-black/30 bg-neo-white text-sm font-mono focus:border-neo-black focus:outline-none uppercase tracking-widest"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && inviteCode.trim()) {
                                handleLookupCode();
                            }
                        }}
                    />
                    <button
                        onClick={handleLookupCode}
                        disabled={!inviteCode.trim() || isLookingUp}
                        className="h-11 px-5 border-2 border-neo-black bg-neo-black text-neo-white text-xs font-bold font-mono uppercase tracking-wider hover:bg-neo-white hover:text-neo-black transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                        {isLookingUp ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                            <Search className="h-4 w-4" />
                        )}
                        Look Up
                    </button>
                </div>
                {inviteError && (
                    <p className="text-xs text-[var(--error)] font-mono mt-1.5">{inviteError}</p>
                )}
            </div>
        </div>
    );

    const dialogTitle = view === "list" ? "Join Tournament" :
        view === "register" ? "Register" :
            view === "processing" ? "Joining..." : "Registered!";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[480px] rounded-3xl border-2 border-neo-black/10 shadow-[8px_8px_0px_0px_rgba(0,0,0,0.05)]">
                <DialogHeader>
                    <DialogTitle className="font-mono font-bold text-lg">{dialogTitle}</DialogTitle>
                    {view === "list" && (
                        <DialogDescription className="font-mono text-xs">
                            Find an open tournament or enter an invite code to join a private one
                        </DialogDescription>
                    )}
                </DialogHeader>

                <div className="px-1">
                    {view === "list" && renderList()}
                    {view === "register" && renderRegister()}
                    {view === "processing" && renderProcessing()}
                    {view === "complete" && renderComplete()}
                </div>
            </DialogContent>
        </Dialog>
    );
}
