"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus } from "@playmate/shared-types";
import { useIsMobile } from "../hooks/useMediaQuery";
import { useExistingSocket } from "@/lib/useSocket";
import { cn, getTimeSince } from "@/lib/utils";
import { Loader2, Trophy, Star } from "lucide-react";

interface UserStats {
  userId?: string;
  totalGames: number;
  totalWins: number;
  totalLosses: number;
  winRate: number;
  totalEarned: number;
  recentGames: Game[];
}

const ACHIEVEMENT_BADGES = [
  { id: "first_win", name: "First Victory", description: "Win your first game", requirement: 1, type: "wins" },
  { id: "winning_streak", name: "Hot Streak", description: "Win 3 in a row", requirement: 3, type: "streak" },
  { id: "veteran", name: "Veteran Player", description: "Play 10 games", requirement: 10, type: "games" },
  { id: "champion", name: "Champion", description: "Win 20 games", requirement: 20, type: "wins" },
  { id: "high_roller", name: "High Roller", description: "Earn $100 USDC", requirement: 100, type: "earned" },
  { id: "perfect_game", name: "Perfect Game", description: "Win without losing a piece", requirement: 1, type: "perfect" },
];

export function Dashboard() {
  const { address } = useAccount();
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);
  const isMobile = useIsMobile();
  const [stats, setStats] = useState<UserStats>({
    totalGames: 0,
    totalWins: 0,
    totalLosses: 0,
    winRate: 0,
    totalEarned: 0,
    recentGames: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [activeMobileTab, setActiveMobileTab] = useState<"achievements" | "recent">("achievements");

  const fetchStats = useCallback(async () => {
    if (!address) return;
    try {
      setIsLoading(true);
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/stats`
      );
      if (response.ok) {
        const result = await response.json();
        const data = result.data || {
          totalGames: 0, totalWins: 0, totalLosses: 0,
          winRate: 0, totalEarned: 0, recentGames: [],
        };
        setStats({ ...data, recentGames: data.recentGames || [] });
      }
    } catch (error) {
      console.error("Error fetching stats:", error);
    } finally {
      setIsLoading(false);
    }
  }, [address]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  useEffect(() => { socketRef.current = socket; }, [socket]);

  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) return;
    const handleGameEnded = () => fetchStats();
    currentSocket.on("game_ended", handleGameEnded);
    return () => { currentSocket.off("game_ended", handleGameEnded); };
  }, [isConnected, fetchStats]);

  const winRate = stats.totalGames > 0 ? Math.round((stats.totalWins / stats.totalGames) * 100) : 0;
  const totalEarnedAmount = stats.totalEarned / 1_000_000;
  const formattedTotalEarned =
    totalEarnedAmount >= 1000
      ? "$" + (totalEarnedAmount / 1000).toFixed(1) + "K"
      : "$" + totalEarnedAmount.toFixed(totalEarnedAmount >= 10 ? 0 : 1);

  const getAchievementProgressValue = (badge: (typeof ACHIEVEMENT_BADGES)[number]) => {
    switch (badge.type) {
      case "wins": return stats.totalWins;
      case "games": return stats.totalGames;
      case "earned": return Math.floor(stats.totalEarned / 1_000_000);
      default: return 0;
    }
  };

  const getUnlockedAchievements = () => {
    return ACHIEVEMENT_BADGES.filter((badge) => {
      switch (badge.type) {
        case "wins": return stats.totalWins >= badge.requirement;
        case "games": return stats.totalGames >= badge.requirement;
        case "earned": return stats.totalEarned >= badge.requirement * 1_000_000;
        default: return false;
      }
    });
  };

  const unlockedAchievements = getUnlockedAchievements();

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
      <div className="bg-neo-white/60 p-10 text-center rounded-[2.5rem] shadow-continuous border border-neo-black-solid/5 backdrop-blur-md">
          <Loader2 className="w-12 h-12 animate-spin mx-auto mb-6 text-brand-brown" />
          <p className="font-sans font-bold text-neo-black-solid uppercase text-xs tracking-[0.2em]">Authenticating Registry...</p>
        </div>
      </div>
    );
  }

  const achievementsPanel = (
    <div className="bg-neo-white/40 rounded-[2rem] shadow-soft border border-neo-black-solid/5 overflow-hidden backdrop-blur-sm">
      <div className="border-b border-neo-black-solid/5 bg-neo-white/20 px-8 py-5 flex items-center justify-between">
        <h2 className="font-sans font-bold text-base uppercase tracking-[0.15em] text-neo-black-solid/70">Achievements</h2>
        <span className="px-3 py-1 font-sans text-xs font-bold text-neo-black-solid bg-neo-white/80 rounded-full border border-neo-black-solid/5">
          {unlockedAchievements.length}/{ACHIEVEMENT_BADGES.length}
        </span>
      </div>
      <div className="divide-y border-neo-black-solid/5">
        {ACHIEVEMENT_BADGES.map((badge) => {
          const isUnlocked = unlockedAchievements.some((a) => a.id === badge.id);
          const progressValue = getAchievementProgressValue(badge);
          const progressLabel = `${Math.min(progressValue, badge.requirement)}/${badge.requirement}`;
          return (
            <div
              key={badge.id}
              className={cn(
                "flex items-center gap-4 p-4 transition-colors",
                isUnlocked ? "bg-neo-white hover:bg-neo-platinum" : "bg-neo-platinum/50 opacity-60"
              )}
            >
              <div className={cn(
                "w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 transition-transform duration-300",
                isUnlocked ? "bg-brand-brown shadow-lg scale-110" : "bg-neo-black-solid/5"
              )}>
                <Star className={cn("w-6 h-6", isUnlocked ? "text-white" : "text-neo-black-solid/20")} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-mono font-bold text-sm text-neo-black uppercase truncate">{badge.name}</p>
                <p className="font-sans text-xs text-neo-black/60 mt-0.5">{badge.description}</p>
              </div>
              {isUnlocked ? (
                <div className="w-8 h-8 rounded-full bg-success text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              ) : (
                <span className="font-mono text-xs font-bold text-neo-black/50 flex-shrink-0">{progressLabel}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const recentMatchesPanel = (
    <div className="bg-neo-white/40 rounded-[2rem] shadow-soft border border-neo-black-solid/5 overflow-hidden backdrop-blur-sm">
      <div className="border-b border-neo-black-solid/5 bg-neo-white/20 px-8 py-5">
        <h2 className="font-sans font-bold text-base uppercase tracking-[0.15em] text-neo-black-solid/70">Recent Matches</h2>
      </div>
      {stats.recentGames.length > 0 ? (
        <div className="divide-y border-neo-black-solid/5">
          {stats.recentGames.slice(0, 5).map((game) => {
            const isWin = game.winner_id === stats.userId || game.winner_id === address;
            const isDraw = !game.winner_id && game.status === GameStatus.COMPLETED;
            const opponent = game.player1_id === stats.userId || game.player1_id === address
              ? game.player2_id : game.player1_id;
            const stakeAmount = Number(game.stake) / 1_000_000;
            return (
              <div key={game.id} className="flex items-center gap-3 p-4 hover:bg-neo-platinum transition-colors">
                <div className={cn(
                  "w-10 h-10 border-2 border-neo-black flex items-center justify-center flex-shrink-0",
                  isDraw ? "bg-neo-platinum" : isWin ? "bg-[var(--success)]/20" : "bg-[var(--error)]/20"
                )}>
                  {isDraw ? (
                    <div className="w-3 h-3 border-2 border-neo-black bg-neo-black/30" />
                  ) : isWin ? (
                    <Trophy className="w-5 h-5 text-neo-black" />
                  ) : (
                    <svg className="w-5 h-5 text-neo-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-mono font-bold text-sm text-neo-black uppercase truncate">
                    vs {opponent ? `${opponent.slice(0, 6)}...` : "Unknown"}
                  </p>
                  <p className="font-sans text-xs text-neo-black/60 mt-0.5">
                    {getTimeSince(game.created_at)}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className={cn(
                    "font-mono font-bold text-sm",
                    isDraw ? "text-neo-black/50" : isWin ? "text-[var(--success)]" : "text-[var(--error)]"
                  )}>
                    {isDraw ? "$0" : isWin ? `+$${stakeAmount.toFixed(0)}` : `-$${stakeAmount.toFixed(0)}`}
                  </p>
                  <div className={cn(
                    "inline-block px-1 py-0.5 border border-neo-black text-[10px] font-bold uppercase",
                    isDraw ? "bg-neo-platinum text-neo-black" :
                    isWin ? "bg-[var(--success)]/20 text-neo-black" : "bg-[var(--error)]/20 text-neo-black"
                  )}>
                    {isDraw ? "Draw" : isWin ? "Won" : "Lost"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="w-12 h-12 border-2 border-neo-black bg-neo-platinum flex items-center justify-center mx-auto mb-3 shadow-neo-sm">
            <Trophy className="w-6 h-6 text-neo-black/40" />
          </div>
          <p className="font-mono font-bold text-neo-black uppercase text-sm">No games yet</p>
          <p className="font-sans text-xs text-neo-black/60 mt-1">Play a match to see your history</p>
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div className="space-y-4">
        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-4">
          <div className="p-6 bg-neo-white/40 rounded-3xl border border-neo-black-solid/5 shadow-sm">
            <p className="font-sans text-[10px] font-bold uppercase tracking-wider text-neo-black-solid/40 mb-1">Wins</p>
            <p className="text-3xl font-black font-sans tabular-nums text-neo-black-solid">{stats.totalWins}</p>
          </div>
          <div className="p-6 bg-neo-white/40 rounded-3xl border border-neo-black-solid/5 shadow-sm">
            <p className="font-sans text-[10px] font-bold uppercase tracking-wider text-neo-black-solid/40 mb-1">Losses</p>
            <p className="text-3xl font-black font-sans tabular-nums text-neo-black-solid">{stats.totalLosses}</p>
          </div>
          <div className="p-6 bg-neo-white/40 rounded-3xl border border-neo-black-solid/5 shadow-sm">
            <p className="font-sans text-[10px] font-bold uppercase tracking-wider text-neo-black-solid/40 mb-1">Win Rate</p>
            <p className="text-3xl font-black font-sans tabular-nums text-neo-black-solid">{winRate}%</p>
          </div>
          <div className="p-6 bg-brand-brown rounded-3xl shadow-lg">
            <p className="font-sans text-[10px] font-bold uppercase tracking-wider text-white/70 mb-1">Earned</p>
            <p className="text-3xl font-black font-sans tabular-nums text-white">{formattedTotalEarned}</p>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex gap-0 border-2 border-neo-black">
          <button
            type="button"
            className={cn(
              "flex-1 px-4 py-2.5 font-mono text-sm font-bold uppercase tracking-wider border-r-2 border-neo-black transition-all duration-150",
              activeMobileTab === "achievements"
                ? "bg-neo-black text-neo-white"
                : "bg-neo-white text-neo-black hover:bg-neo-platinum"
            )}
            onClick={() => setActiveMobileTab("achievements")}
          >
            Badges
          </button>
          <button
            type="button"
            className={cn(
              "flex-1 px-4 py-2.5 font-mono text-sm font-bold uppercase tracking-wider transition-all duration-150",
              activeMobileTab === "recent"
                ? "bg-neo-black text-neo-white"
                : "bg-neo-white text-neo-black hover:bg-neo-platinum"
            )}
            onClick={() => setActiveMobileTab("recent")}
          >
            Matches
          </button>
        </div>

        {activeMobileTab === "achievements" ? achievementsPanel : recentMatchesPanel}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Hero Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-8 bg-neo-white/40 rounded-[2.5rem] border border-neo-black-solid/5 shadow-soft hover:-translate-y-1 hover:shadow-glow transition-all duration-300">
          <p className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40 mb-4">Total Wins</p>
          <p className="text-5xl font-black font-sans tabular-nums text-neo-black-solid">{stats.totalWins}</p>
        </div>
        <div className="p-8 bg-neo-white/40 rounded-[2.5rem] border border-neo-black-solid/5 shadow-soft hover:-translate-y-1 hover:shadow-glow transition-all duration-300">
          <p className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40 mb-4">Total Losses</p>
          <p className="text-5xl font-black font-sans tabular-nums text-neo-black-solid">{stats.totalLosses}</p>
        </div>
        <div className="p-8 bg-neo-white/40 rounded-[2.5rem] border border-neo-black-solid/5 shadow-soft hover:-translate-y-1 hover:shadow-glow transition-all duration-300">
          <p className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-neo-black-solid/40 mb-4">Win Rate</p>
          <p className="text-5xl font-black font-sans tabular-nums text-neo-black-solid">{winRate}%</p>
        </div>
        <div className="p-8 bg-brand-brown rounded-[2.5rem] shadow-lg hover:-translate-y-1 hover:shadow-glow hover:brightness-110 transition-all duration-300">
          <p className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-white/70 mb-4">Total Earnings</p>
          <p className="text-5xl font-black font-sans tabular-nums text-white">{formattedTotalEarned}</p>
        </div>
      </div>

      {/* Two Column: Achievements + Recent Matches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {achievementsPanel}
        {recentMatchesPanel}
      </div>
    </div>
  );
}
