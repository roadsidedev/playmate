"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus, GameType } from "@playmate/shared-types";
import { useExistingSocket } from "../lib/useSocket";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn, getTimeSince } from "@/lib/utils";
import { formatDateTime24h } from "@/lib/dateTime";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Trophy, Loader2, Gamepad2, RefreshCw, Users, Coins, Calendar, ChevronDown, ChevronUp, X } from "lucide-react";
import { ErrorBoundary } from "./ErrorBoundary";
import { AnimatePresence, motion } from "framer-motion";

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
    startTime: string | null;
    createdAt: string;
    gameType?: string;
}

interface LiveGamePageProps {
    onGameJoined: (gameId: string) => void;
    onTournamentSelected?: (tournamentId: string) => void;
}

export function LiveGamePage({ onGameJoined, onTournamentSelected }: LiveGamePageProps) {
    const { address } = useAccount();
    const { socket, isConnected } = useExistingSocket();
    const socketRef = useRef(socket);
    const [games, setGames] = useState<Game[]>([]);
    const [tournaments, setTournaments] = useState<Tournament[]>([]);
    const [expandedTournamentId, setExpandedTournamentId] = useState<string | null>(null);
    const [isLoadingGames, setIsLoadingGames] = useState(true);
    const [isLoadingTournaments, setIsLoadingTournaments] = useState(true);
    const gamesParentRef = useRef<HTMLDivElement>(null);

    const updateGames = useCallback((gamesList: Game[]) => {
        const pendingGames = gamesList.filter(
            (g) => g.status === GameStatus.WAITING &&
                g.matchmaking_type === "auto" &&
                !g.player2_id
        );
        setGames(pendingGames);
    }, []);

    useEffect(() => {
        let cancelled = false;
        let timeoutId: NodeJS.Timeout;

        const fetchGames = async () => {
            try {
                setIsLoadingGames(true);
                const controller = new AbortController();
                timeoutId = setTimeout(() => controller.abort(), 10000);

                const response = await fetch(
                    `${process.env.NEXT_PUBLIC_API_URL}/api/games/active`,
                    { signal: controller.signal }
                );

                clearTimeout(timeoutId);

                if (!response.ok) return;

                const data = await response.json();
                const payload = data?.data ?? data;
                const gamesList: Game[] = payload?.games ?? [];

                if (!cancelled) {
                    updateGames(gamesList);
                }
            } catch (error) {
                // ignore
            } finally {
                if (timeoutId) clearTimeout(timeoutId);
                if (!cancelled) setIsLoadingGames(false);
            }
        };

        fetchGames();
        return () => { cancelled = true; if (timeoutId) clearTimeout(timeoutId); };
    }, [updateGames]);

    useEffect(() => {
        let cancelled = false;
        let timeoutId: NodeJS.Timeout;

        const fetchTournaments = async () => {
            try {
                setIsLoadingTournaments(true);
                const controller = new AbortController();
                timeoutId = setTimeout(() => controller.abort(), 10000);

                const response = await fetch(
                    `${process.env.NEXT_PUBLIC_API_URL}/api/tournaments`,
                    { signal: controller.signal }
                );

                clearTimeout(timeoutId);

                if (!response.ok) return;

                const data = await response.json();
                const tournamentsList: Tournament[] = data?.data ?? data ?? [];
                const openTournaments = tournamentsList.filter(t => t.status === "registration");

                if (!cancelled) {
                    setTournaments(openTournaments);
                }
            } catch (error) {
                // ignore
            } finally {
                if (timeoutId) clearTimeout(timeoutId);
                if (!cancelled) setIsLoadingTournaments(false);
            }
        };

        fetchTournaments();
        return () => { cancelled = true; if (timeoutId) clearTimeout(timeoutId); };
    }, []);

    useEffect(() => {
        socketRef.current = socket;
        if (socketRef.current) socketRef.current.removeAllListeners("active_games_snapshot");
    }, [socket]);

    useEffect(() => {
        const currentSocket = socketRef.current;
        if (!currentSocket || !isConnected) return;

        const handleSnapshot = (payload: { games: Game[] }) => {
            try {
                updateGames(payload?.games ?? []);
                setIsLoadingGames(false);
            } catch (error) {
                console.error(error);
            }
        };

        currentSocket.on("active_games_snapshot", handleSnapshot);
        return () => { currentSocket.off("active_games_snapshot", handleSnapshot); };
    }, [isConnected, updateGames]);

    const handleJoinGame = (gameId: string) => onGameJoined(gameId);
    const handleRegisterTournament = (tournamentId: string) => onTournamentSelected?.(tournamentId);

    const gamesVirtualizer = useVirtualizer({
        count: games.length,
        getScrollElement: () => gamesParentRef.current,
        estimateSize: () => 100,
        overscan: 5,
    });

    const virtualItems = gamesVirtualizer.getVirtualItems();

    const refreshData = useCallback(async () => {
        setIsLoadingGames(true);
        setIsLoadingTournaments(true);
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            const [gamesRes, tournamentsRes] = await Promise.all([
                fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/games/active`, { signal: controller.signal }),
                fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/tournaments`, { signal: controller.signal })
            ]);
            clearTimeout(timeoutId);

            if (gamesRes.ok) {
                const data = await gamesRes.json();
                const payload = data?.data ?? data;
                updateGames(payload?.games ?? []);
            }
            if (tournamentsRes.ok) {
                const data = await tournamentsRes.json();
                const tournamentsList: Tournament[] = data?.data ?? data ?? [];
                const openTournaments = tournamentsList.filter(t => t.status === "registration");
                setTournaments(openTournaments);
            }
        } finally {
            setIsLoadingGames(false);
            setIsLoadingTournaments(false);
        }
    }, [updateGames]);

    const renderPvPMatchCard = (game: Game) => {
        const isCheckers = game.game_type === GameType.CHECKERS;

        return (
            <motion.div
                key={game.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-neo-white/40 rounded-2xl shadow-soft border border-neo-black-solid/5 hover:bg-neo-white/60 hover:-translate-y-0.5 transition-all duration-300 backdrop-blur-sm overflow-hidden"
            >
                <div className="flex items-center justify-between gap-2 sm:gap-4 p-2 sm:p-4">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <div className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-xl",
                            isCheckers ? "bg-[var(--warning)]/10 text-[var(--warning)]" : "bg-[var(--info)]/10 text-[var(--info)]"
                        )}>
                            <span className="text-xl">{isCheckers ? "⚫" : "♟️"}</span>
                        </div>
                        <div>
                            <p className="text-xs sm:text-sm font-bold uppercase text-neo-black">{isCheckers ? "Checkers" : "Chess"}</p>
                            {isCheckers && game.rule_type && (
                                <p className="text-[10px] sm:text-xs text-neo-black/60 uppercase hidden sm:block">{game.rule_type}</p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-4">
                        <div className="text-right">
                            <p className="text-sm sm:text-lg font-bold font-mono tabular-nums text-neo-black">
                                ${(Number(game.stake) / 1_000_000).toFixed(2)}
                            </p>
                        </div>
                        <button
                            className="h-10 px-6 text-xs font-bold uppercase rounded-xl bg-neo-black text-white hover:bg-neo-black/80 transition-all font-mono tracking-wider shadow-sm"
                            onClick={() => handleJoinGame(game.id)}
                        >
                            JOIN
                        </button>
                    </div>
                </div>
            </motion.div>
        );
    };

    const renderTournamentCard = (tournament: Tournament) => {
        const spotsLeft = tournament.maxPlayers - tournament.playerCount;
        const isFull = spotsLeft <= 0;
        const isExpanded = expandedTournamentId === tournament.id;

        return (
            <motion.div
                key={tournament.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-neo-white/40 rounded-2xl shadow-soft border border-neo-black-solid/5 overflow-hidden transition-all duration-300 backdrop-blur-sm"
            >
                <div
                    className="flex items-center justify-between p-5 cursor-pointer hover:bg-neo-white/60 transition-colors"
                    onClick={() => setExpandedTournamentId(isExpanded ? null : tournament.id)}
                >
                    <div className="flex items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-brown shadow-md">
                            <Trophy className="h-6 w-6 text-white" />
                        </div>
                        <div>
                            <p className="text-sm font-bold uppercase text-neo-black">{tournament.name}</p>
                            <p className="text-xs text-neo-black/60">
                                {tournament.gameType || "Checkers"} • {tournament.playerCount}/{tournament.maxPlayers} players
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {Number(tournament.entryFee) > 0 ? (
                            <span className="text-sm font-mono font-bold">${tournament.entryFee} entry</span>
                        ) : (
                            <span className="text-sm font-mono font-bold text-[var(--success)]">FREE</span>
                        )}
                        {isExpanded ? (
                            <ChevronUp className="h-5 w-5" />
                        ) : (
                            <ChevronDown className="h-5 w-5" />
                        )}
                    </div>
                </div>

                <AnimatePresence>
                    {isExpanded && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden border-t border-neo-black/5 bg-white/40"
                        >
                            <div className="p-4 space-y-4">
                                <div className="grid grid-cols-2 gap-4 text-sm">
                                    <div className="flex items-center gap-2">
                                        <Coins className="h-4 w-4 text-neo-black/50" />
                                        <span className="text-neo-black/70">Prize pool:</span>
                                        <span className="font-bold">${tournament.prizePool}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Calendar className="h-4 w-4 text-neo-black/50" />
                                        <span className="text-neo-black/70">Starts:</span>
                                        <span className="font-bold">{formatDateTime24h(tournament.startTime, "Immediate")}</span>
                                    </div>
                                </div>

                                <div className="flex gap-4">
                                    <button
                                        className="flex-1 h-12 text-xs font-bold uppercase tracking-wider rounded-xl bg-[var(--success)] text-white shadow-sm border border-[var(--success)] hover:brightness-110 transition-all font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                                        disabled={isFull}
                                        onClick={() => handleRegisterTournament(tournament.id)}
                                    >
                                        {isFull ? "TOURNAMENT FULL" : "REGISTER NOW"}
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedTournamentId(null);
                                        }}
                                        className="flex h-12 w-12 items-center justify-center border border-neo-black/10 bg-white/50 hover:bg-white rounded-xl transition-colors shadow-sm"
                                    >
                                        <X className="h-5 w-5" />
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
        );
    };

    const isLoading = isLoadingGames || isLoadingTournaments;

    return (
        <ErrorBoundary>
            <div className="mx-auto w-full max-w-5xl font-sans">
                <Tabs defaultValue="pvp" className="w-full">
                    <TabsList className="grid w-full grid-cols-2 bg-neo-black-solid/[0.03] border border-neo-black-solid/5 p-1 h-12 rounded-2xl mb-6">
                        <TabsTrigger value="pvp" className="gap-2 text-xs font-bold uppercase h-full data-[state=active]:bg-neo-white data-[state=active]:text-neo-black-solid data-[state=active]:shadow-sm rounded-xl transition-all duration-300 border-none">
                            <Gamepad2 className="h-4 w-4" />
                            PvP Matches
                        </TabsTrigger>
                        <TabsTrigger value="tournaments" className="gap-2 text-xs font-bold uppercase h-full data-[state=active]:bg-neo-white data-[state=active]:text-neo-black-solid data-[state=active]:shadow-sm rounded-xl transition-all duration-300">
                            <Trophy className="h-4 w-4" />
                            Tournaments
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="pvp" className="space-y-3">
                        <div className="flex items-center justify-between">
                            <p className="text-xs uppercase font-bold text-neo-black/50">
                                {games.length > 0 ? `${games.length} MATCH${games.length > 1 ? 'ES' : ''} WAITING` : "NO PENDING MATCHES"}
                            </p>
                            <button
                                onClick={refreshData}
                                disabled={isLoading}
                                className="flex items-center gap-1.5 text-xs font-bold uppercase text-neo-black/60 hover:text-neo-black transition-colors disabled:opacity-40"
                            >
                                <RefreshCw className={cn("h-3 w-3", isLoading && "animate-spin")} />
                                REFRESH
                            </button>
                        </div>

                        {isLoadingGames ? (
                            <div className="flex items-center justify-center py-12 border border-dashed border-neo-black/20 bg-white/40 backdrop-blur-sm rounded-2xl">
                                <Loader2 className="h-8 w-8 animate-spin text-neo-black/60" />
                            </div>
                        ) : games.length > 0 ? (
                            <div ref={gamesParentRef} className="max-h-[500px] overflow-auto" style={{ contain: 'strict' }}>
                                <div style={{ height: `${gamesVirtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
                                    {virtualItems.map((virtualItem) => (
                                        <div key={virtualItem.key} style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${virtualItem.start}px)` }}>
                                            <div className="pb-3">
                                                {games[virtualItem.index]
                                                    ? renderPvPMatchCard(games[virtualItem.index])
                                                    : <div className="text-center p-4 font-bold uppercase text-neo-black">LOADING...</div>
                                                }
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="border border-dashed border-neo-black/20 bg-white/40 backdrop-blur-sm p-8 text-center rounded-2xl">
                                <Gamepad2 className="h-8 w-8 mx-auto text-neo-black/40 mb-2" />
                                <p className="text-sm font-bold uppercase text-neo-black">No Pending Matches</p>
                                <p className="text-xs text-neo-black/50 mt-1">Check back soon or create a match in Lobby</p>
                            </div>
                        )}
                    </TabsContent>

                    <TabsContent value="tournaments" className="space-y-3">
                        <div className="flex items-center justify-between">
                            <p className="text-xs uppercase font-bold text-neo-black/50">
                                {tournaments.length > 0 ? `${tournaments.length} OPEN` : "NO OPEN TOURNAMENTS"}
                            </p>
                            <button
                                onClick={refreshData}
                                disabled={isLoading}
                                className="flex items-center gap-1.5 text-xs font-bold uppercase text-neo-black/60 hover:text-neo-black transition-colors disabled:opacity-40"
                            >
                                <RefreshCw className={cn("h-3 w-3", isLoading && "animate-spin")} />
                                REFRESH
                            </button>
                        </div>

                        {isLoadingTournaments ? (
                            <div className="flex items-center justify-center py-12 border border-dashed border-neo-black/20 bg-white/40 backdrop-blur-sm rounded-2xl">
                                <Loader2 className="h-8 w-8 animate-spin text-neo-black/60" />
                            </div>
                        ) : tournaments.length > 0 ? (
                            <div className="space-y-2">{tournaments.map(renderTournamentCard)}</div>
                        ) : (
                            <div className="border border-dashed border-neo-black/20 bg-white/40 backdrop-blur-sm p-8 text-center rounded-2xl">
                                <Trophy className="h-8 w-8 mx-auto text-neo-black/40 mb-2" />
                                <p className="text-sm font-bold uppercase text-neo-black">No Open Tournaments</p>
                                <p className="text-xs text-neo-black/50 mt-1">Create a tournament in Lobby</p>
                            </div>
                        )}
                    </TabsContent>
                </Tabs>
            </div>
        </ErrorBoundary>
    );
}
