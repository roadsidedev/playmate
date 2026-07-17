"use client";

import { useCallback, useEffect, useState, memo, useMemo } from "react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trophy, Users, Clock, Coins, Loader2, ArrowLeft, Calendar, Target, Crown, Disc } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAccount } from "wagmi";
import { usePrivyAuth } from "@/lib/usePrivyAuth";
import { StandingsTable } from "./StandingsTable";
import { PairingsView } from "./PairingsView";
import { TournamentChessBoard } from "./TournamentChessBoard";
import { HostDashboard } from "./HostDashboard";
import { WallpaperWrapper } from "./ui/WallpaperWrapper";
import { useTournamentRegistration } from "@/lib/contracts/useTournamentRegistration";
import { useQuery } from "@tanstack/react-query";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

import { AlertCircle } from "lucide-react";

interface Tournament {
    id: string;
    name: string;
    status: "registration" | "running" | "finalized" | "completed" | "cancelled";
    maxPlayers: number;
    playerCount: number;
    entryFee: string;
    prizePool: string;
    currentRound: number;
    totalRounds: number;
    tournamentType: number;
    registrationMode?: number; // 0=Free, 1=Paid
    registration_mode?: number; // snake_case from backend
    startTime: string | null;
    createdAt: string;
    host: string;
    contract_address?: string;
    contractAddress?: string;
    entry_fee?: string; // snake_case from backend
    is_private?: boolean; // Whether tournament requires passcode
    passcode_hash?: string; // Passcode hash from contract (non-zero = private)
    gameType?: "chess" | "checkers";
    game_type?: "chess" | "checkers"; // snake_case from backend
}

interface TournamentDetailsProps {
    tournamentId: string;
    onBack: () => void;
    onMatchSelected: (matchId: string) => void;
}

export const TournamentDetails = memo(function TournamentDetails({ tournamentId, onBack, onMatchSelected }: TournamentDetailsProps) {
    const { address } = useAccount();
    const { ensureWalletConnected } = usePrivyAuth();
    const [activeTab, setActiveTab] = useState<"info" | "standings" | "matches">("info");
    const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

    // Fetch tournament details using React Query
    const { data: tournament, isLoading: loading, error: queryError, refetch: loadTournamentDetails } = useQuery({
        queryKey: ['tournament', tournamentId],
        queryFn: async () => {
            const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
            const response = await fetch(`${apiUrl}/api/tournaments/${tournamentId}`);

            if (!response.ok) {
                throw new Error("Failed to load tournament details");
            }

            const data = await response.json();
            return data.data as Tournament;
        },
        enabled: !!tournamentId,
        staleTime: 10000, // 10 seconds
    });

    // Registration hook
    const {
        registerForTournament,
        isRegistering,
        isApproving,
        isSubmittingRegistration,
        isConfirmingRegistration,
        isComplete,
        error: registrationError,
        step,
        reset: resetRegistration
    } = useTournamentRegistration();

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [passcodeInput, setPasscodeInput] = useState("");
    const [viewError, setViewError] = useState<string | null>(null);

    // Reload when registration completes
    useEffect(() => {
        if (isComplete) {
            toast.success("Successfully registered for the tournament!");
            // Data refresh is handled automatically by useQuery due to invalidation in useTournamentRegistration
            setIsDialogOpen(false);
            setViewError(null);
            resetRegistration();
        }
    }, [isComplete, resetRegistration]);

    const handleRegisterClick = () => {
        if (!address) {
            ensureWalletConnected();
            return;
        }
        setViewError(null);
        setIsDialogOpen(true);
    };

    const confirmRegistration = async () => {
        if (!tournament) return;
        setViewError(null);

        // Use contract address from backend (support both snake_case and camelCase)
        const contractAddr = (tournament as any).contract_address || (tournament as any).contractAddress;

        if (!contractAddr) {
            setViewError("Tournament contract address validation failed");
            return;
        }

        const regMode = tournament.registrationMode ?? (tournament as any).registration_mode ?? 0;
        // Handle both camelCase and snake_case field names for entry fee
        const feeValue = tournament.entryFee || (tournament as any).entry_fee || "0";
        const entryFeeValue = parseFloat(feeValue);

        // Validate: if registration mode is Paid (1), entry fee must be > 0
        if (regMode === 1 && entryFeeValue <= 0) {
            setViewError("Invalid tournament configuration: Paid tournament must have entry fee > 0");
            return;
        }

        await registerForTournament({
            tournamentAddress: contractAddr as `0x${string}`,
            entryFeeUSDC: isNaN(entryFeeValue) ? 0 : entryFeeValue,
            passcode: passcodeInput || undefined
        });
    };

    // Memoize status badge variants to prevent recreation on each render
    const statusVariants = useMemo(() => ({
        registration: { label: "OPEN", className: "bg-[var(--success)] text-white" },
        running: { label: "LIVE", className: "bg-[var(--info)] text-white" },
        finalized: { label: "ENDED", className: "bg-neo-platinum text-neo-black/60" },
        completed: { label: "DONE", className: "bg-neo-platinum text-neo-black/60" },
        cancelled: { label: "VOID", className: "bg-[var(--error)] text-white" },
    }), []);

    const getStatusBadge = useCallback((status: Tournament["status"]) => {
        const variant = statusVariants[status];
        return (
            <span className={cn("px-3 py-1 font-sans text-[10px] font-bold uppercase rounded-full tracking-wider shadow-sm", variant.className)}>
                {variant.label}
            </span>
        );
    }, [statusVariants]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12 border border-neo-black/5 bg-white/40 backdrop-blur-sm rounded-2xl">
                <Loader2 className="h-8 w-8 animate-spin text-neo-black/60" />
            </div>
        );
    }

    if (queryError || !tournament) {
        const errorMessage = queryError instanceof Error ? queryError.message : "Tournament not found";
        return (
            <div className="space-y-4 font-sans">
                <button onClick={onBack} className="flex items-center gap-2 h-10 px-4 text-xs font-bold uppercase tracking-wider rounded-xl bg-white/50 text-neo-black hover:bg-white transition-colors shadow-sm">
                    <ArrowLeft className="h-4 w-4" />
                    BACK
                </button>
                <div className="border border-[var(--error)]/20 bg-[var(--error)]/5 rounded-xl p-4 text-sm font-bold text-[var(--error)] shadow-sm">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4" />
                        <span>{errorMessage}</span>
                    </div>
                </div>
            </div>
        );
    }

    if (selectedMatchId) {
        return (
            <div className="space-y-4">
                <TournamentChessBoard
                    matchId={selectedMatchId}
                    onBack={() => setSelectedMatchId(null)}
                />
            </div>
        );
    }

    return (
        <div className="space-y-4 font-sans h-full flex flex-col">
            {/* Back Button */}
            <div className="flex-shrink-0">
                <button onClick={onBack} className="flex items-center gap-2 h-10 px-4 text-xs font-bold uppercase tracking-wider rounded-xl bg-white/50 text-neo-black hover:bg-white transition-colors shadow-sm">
                    <ArrowLeft className="h-4 w-4" />
                    BACK TO LIST
                </button>
            </div>

            <WallpaperWrapper showChatWallpaper className="bg-[color:var(--surface-elevated)]/60 backdrop-blur-sm rounded-3xl border border-[color:var(--divider)] shadow-[0_20px_80px_rgba(0,0,0,0.12)] dark:shadow-[0_20px_80px_rgba(0,0,0,0.4)] overflow-hidden flex flex-col flex-1">
                <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
                    {/* Host Dashboard */}
                    <HostDashboard tournament={tournament} onRefresh={loadTournamentDetails} />

                    {/* Tournament Header */}
                    <div className="border border-neo-black/5 bg-white/40 backdrop-blur-sm p-6 rounded-3xl shadow-soft flex-shrink-0">
                <div className="flex items-start justify-between border-b border-neo-black/10 pb-4 mb-4">
                    <div className="flex-1">
                        <div className="flex items-center gap-3 mb-1">
                            <Trophy className="h-6 w-6 text-neo-black" />
                            <h1 className="text-xl font-bold uppercase">{tournament.name}</h1>
                            {getStatusBadge(tournament.status)}
                        </div>
                        <p className="text-xs text-neo-black/60 uppercase tracking-wide">
                            {tournament.status === "running" && (
                                <span>Round {tournament.currentRound} of {tournament.totalRounds}</span>
                            )}
                            {tournament.status === "registration" && (
                                <span>Registration open • {tournament.playerCount}/{tournament.maxPlayers} players</span>
                            )}
                        </p>
                    </div>
                    <button
                        className="flex items-center gap-2 hidden md:flex h-10 px-4 text-xs font-bold uppercase tracking-wider rounded-xl bg-neo-black text-white hover:bg-neo-black/80 transition-colors shadow-sm"
                        onClick={() => window.open(`/tournaments/${tournamentId}/broadcast`, '_blank')}
                    >
                        <Trophy className="h-4 w-4" />
                        STREAM
                    </button>
                </div>
                
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase text-neo-black/50">Game</span>
                        <div className="flex items-center gap-1.5 font-bold uppercase">
                            {(tournament.gameType || tournament.game_type) === "chess" ? (
                                <>
                                    <Crown className="h-4 w-4" />
                                    <span>Chess</span>
                                </>
                            ) : (
                                <>
                                    <Disc className="h-4 w-4" />
                                    <span>Checkers</span>
                                </>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase text-neo-black/50">Entry Fee</span>
                        <div className="flex items-center gap-1.5 font-bold">
                            <Coins className="h-4 w-4" />
                            <span>{Number(tournament.entryFee) > 0 ? `${tournament.entryFee}` : "FREE"}</span>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase text-neo-black/50">Prize Pool</span>
                        <div className="flex items-center gap-1.5 font-bold">
                            <Trophy className="h-4 w-4" />
                            <span>${tournament.prizePool}</span>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase text-neo-black/50">Players</span>
                        <div className="flex items-center gap-1.5 font-bold">
                            <Users className="h-4 w-4" />
                            <span>{tournament.playerCount}/{tournament.maxPlayers}</span>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold uppercase text-neo-black/50">Format</span>
                        <div className="flex items-center gap-1.5 font-bold uppercase">
                            <Target className="h-4 w-4" />
                            <span>{tournament.tournamentType === 1 ? "Elimination" : "Swiss"}</span>
                        </div>
                    </div>
                </div>

                {tournament.status === "registration" && (
                    <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                        <DialogTrigger asChild>
                            <button
                                className="w-full mt-6 h-14 text-lg font-bold uppercase tracking-wider rounded-xl bg-neo-black text-white hover:bg-neo-black/80 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                                disabled={isRegistering || isApproving}
                                onClick={handleRegisterClick}
                            >
                                REGISTER NOW
                            </button>
                        </DialogTrigger>
                        <DialogContent className="border border-white/20 bg-white/60 backdrop-blur-xl shadow-2xl p-0 sm:max-w-[425px] rounded-3xl overflow-hidden">
                            <DialogHeader className="border-b border-neo-black/5 p-6 bg-white/40 backdrop-blur-md">
                                <DialogTitle className="text-xl font-bold uppercase tracking-wider">Tournament Registration</DialogTitle>
                                <DialogDescription className="text-xs font-sans text-neo-black mt-1">
                                    Join {tournament.name}
                                </DialogDescription>
                            </DialogHeader>

                            { (registrationError || viewError) && (
                                <div className="mx-4 mt-4 p-4 text-sm border border-[var(--error)]/20 bg-[var(--error)]/5 rounded-xl text-[var(--error)] font-bold shadow-sm">
                                    <div className="flex items-center gap-2 mb-1">
                                        <AlertCircle className="h-4 w-4" />
                                        <span>ERROR</span>
                                    </div>
                                    <div className="text-xs font-sans opacity-90">{registrationError || viewError}</div>
                                </div>
                            )}

                            <div className="grid gap-4 p-6">
                                <div className="flex flex-col gap-2 border border-neo-black/5 p-4 rounded-2xl bg-white/50 backdrop-blur-sm">
                                    <Label className="text-xs font-bold uppercase tracking-wider text-neo-black/60">Entry Fee</Label>
                                    <div className="text-2xl font-bold flex items-center gap-2">
                                        <Coins className="h-6 w-6" />
                                        {Number(tournament.entryFee) > 0 ? (
                                            <div className="flex flex-col">
                                                <span>${tournament.entryFee} USDC</span>
                                                <span className="text-xs font-normal text-neo-black/50 uppercase">Approval required</span>
                                            </div>
                                        ) : (
                                            <span>FREE</span>
                                        )}
                                    </div>
                                </div>

                                {/* Only show passcode field for private tournaments */}
                                {((tournament as any).is_private ||
                                    ((tournament as any).passcode_hash &&
                                        (tournament as any).passcode_hash !== "0x0000000000000000000000000000000000000000000000000000000000000000")) && (
                                        <div className="flex flex-col gap-2">
                                            <Label htmlFor="passcode" className="text-xs font-bold uppercase tracking-wider text-neo-black/60">
                                                Passcode <span className="text-[var(--error)]">*</span>
                                            </Label>
                                            <input
                                                id="passcode"
                                                className="flex h-12 w-full rounded-xl border border-neo-black/10 bg-white/50 px-4 py-2 text-sm placeholder:text-neo-black/40 focus:outline-none focus:ring-2 focus:ring-neo-black/20 focus:bg-white transition-all font-sans"
                                                placeholder="ENTER PASSCODE"
                                                value={passcodeInput}
                                                onChange={(e) => setPasscodeInput(e.target.value)}
                                            />
                                        </div>
                                    )}
                            </div>

                            <DialogFooter className="p-6 border-t border-neo-black/5 bg-white/40 backdrop-blur-md">
                                <button
                                    onClick={confirmRegistration}
                                    disabled={isRegistering || isApproving || isSubmittingRegistration || isConfirmingRegistration}
                                    className="flex items-center justify-center w-full h-12 px-4 font-bold uppercase tracking-wider rounded-xl transition-all shadow-sm bg-neo-black text-white hover:bg-neo-black/80 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isApproving ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            APPROVING USDC...
                                        </>
                                    ) : isSubmittingRegistration ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            SUBMITTING...
                                        </>
                                    ) : isConfirmingRegistration ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            CONFIRMING...
                                        </>
                                    ) : (
                                        "CONFIRM ENTRY"
                                    )}
                                </button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                )}
            </div>

            {/* Tabs */}
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="w-full">
                <TabsList className="grid w-full grid-cols-3 bg-neo-black/[0.03] p-1 h-12 rounded-2xl border border-neo-black/5">
                    <TabsTrigger value="info" className="text-xs font-bold uppercase tracking-wider h-full data-[state=active]:bg-white data-[state=active]:text-neo-black data-[state=active]:shadow-sm rounded-xl transition-all border-none">Info</TabsTrigger>
                    <TabsTrigger value="standings" className="text-xs font-bold uppercase tracking-wider h-full data-[state=active]:bg-white data-[state=active]:text-neo-black data-[state=active]:shadow-sm rounded-xl transition-all border-none">Standings</TabsTrigger>
                    <TabsTrigger value="matches" className="text-xs font-bold uppercase tracking-wider h-full data-[state=active]:bg-white data-[state=active]:text-neo-black data-[state=active]:shadow-sm rounded-xl transition-all border-none">Matches</TabsTrigger>
                </TabsList>

                <TabsContent value="info" className="mt-4">
                    <div className="border border-neo-black/5 bg-white/40 backdrop-blur-sm p-6 rounded-3xl shadow-soft">
                        <h3 className="font-bold uppercase tracking-wider text-sm mb-4 border-b border-neo-black/10 pb-4">Tournament Rules</h3>
                        <div className="text-xs font-sans space-y-3 text-neo-black/80">
                            <p className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-neo-black/40" /> {tournament.tournamentType === 1 ? "Single Elimination bracket" : `Swiss system format with ${tournament.totalRounds} rounds`}</p>
                            <p className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-neo-black/40" /> 5-minute time limit per move</p>
                            <p className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-neo-black/40" /> {tournament.tournamentType === 1 ? "Winner advances" : "Buchholz tiebreak system"}</p>
                            <p className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-neo-black/40" /> Prize distribution: 1st (55%), 2nd (20%), 3rd (10%)</p>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="standings" className="mt-4">
                    <StandingsTable tournamentId={tournamentId} />
                </TabsContent>

                <TabsContent value="matches" className="mt-4">
                    <PairingsView tournamentId={tournamentId} onMatchSelected={setSelectedMatchId} />
                </TabsContent>
                </Tabs>
                </div>
            </WallpaperWrapper>
        </div>
    );
});