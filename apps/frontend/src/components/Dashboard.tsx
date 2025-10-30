"use client";

import { useState, useEffect } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "../lib/useSocket";

interface UserStats {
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
  const [stats, setStats] = useState<UserStats>({
    totalGames: 0,
    totalWins: 0,
    totalLosses: 0,
    winRate: 0,
    totalEarned: 0,
    recentGames: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      if (!address) return;

      try {
        setIsLoading(true);
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/api/users/${address}/stats`
        );

        if (response.ok) {
          const data = await response.json();
          setStats(data);
        }
      } catch (error) {
        console.error("Error fetching stats:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchStats();
  }, [address]);

  const getUnlockedAchievements = () => {
    return ACHIEVEMENT_BADGES.filter((badge) => {
      switch (badge.type) {
        case "wins":
          return stats.totalWins >= badge.requirement;
        case "games":
          return stats.totalGames >= badge.requirement;
        case "earned":
          return stats.totalEarned >= badge.requirement * 1_000_000;
        case "streak":
        case "perfect":
          return false; // TODO: Implement tracking
        default:
          return false;
      }
    });
  };

  const unlockedAchievements = getUnlockedAchievements();

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-white/20 border-t-white rounded-full animate-spin mx-auto mb-4"></div>
          <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Loading your stats...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Hero Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Wins */}
        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--success)' }}>
              <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M2,12V20A2,2 0 0,0 4,22H20A2,2 0 0,0 22,20V12A1,1 0 0,0 21,11H3A1,1 0 0,0 2,12M6,14H18V17H6V14M7,2H9V5H15V2H17V5A2,2 0 0,1 15,7H9A2,2 0 0,1 7,5V2M11,8H13A1,1 0 0,1 14,9V10H10V9A1,1 0 0,1 11,8Z" />
              </svg>
            </div>
          </div>
          <p className="text-3xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
            {stats.totalWins}
          </p>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Total Wins
          </p>
        </div>

        {/* Total Losses */}
        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--error)' }}>
              <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,4A8,8 0 0,1 20,12A8,8 0 0,1 12,20A8,8 0 0,1 4,12A8,8 0 0,1 12,4M12,6A6,6 0 0,0 6,12A6,6 0 0,0 12,18A6,6 0 0,0 18,12A6,6 0 0,0 12,6M12,8A4,4 0 0,1 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12A4,4 0 0,1 12,8M12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10Z" />
              </svg>
            </div>
          </div>
          <p className="text-3xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
            {stats.totalLosses}
          </p>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Total Losses
          </p>
        </div>

        {/* Win Rate */}
        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--info)' }}>
              <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M16,6L18.29,8.29L13.41,13.17L9.41,9.17L2,16.59L3.41,18L9.41,12L13.41,16L19.71,9.71L22,12V6H16Z" />
              </svg>
            </div>
          </div>
          <p className="text-3xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
            {stats.totalGames > 0 ? Math.round((stats.totalWins / stats.totalGames) * 100) : 0}%
          </p>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Win Rate
          </p>
        </div>

        {/* Total Earnings */}
        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--btn-primary-bg)' }}>
              <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M5,16L3,5L8.5,10L12,4L15.5,10L21,5L19,16H5M19,19A1,1 0 0,1 18,20H6A1,1 0 0,1 5,19V18H19V19Z" />
              </svg>
            </div>
          </div>
          <p className="text-3xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
            ${(stats.totalEarned / 1_000_000).toFixed(1)}K
          </p>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Total Earnings
          </p>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Achievement Badges */}
        <div className="glass rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Achievements
            </h2>
            <div className="px-3 py-1 rounded-lg" style={{ background: 'var(--card-bg)' }}>
              <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                {unlockedAchievements.length} / {ACHIEVEMENT_BADGES.length}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {ACHIEVEMENT_BADGES.map((badge) => {
              const isUnlocked = unlockedAchievements.some((a) => a.id === badge.id);
              return (
                <div
                  key={badge.id}
                  className={`p-4 rounded-xl border transition-all ${
                    isUnlocked ? "hover:scale-102" : "opacity-50"
                  }`}
                  style={{
                    background: isUnlocked ? 'var(--card-bg)' : 'transparent',
                    borderColor: isUnlocked ? 'var(--card-border)' : 'rgba(255,255,255,0.05)',
                  }}
                >
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                      isUnlocked ? '' : 'grayscale'
                    }`}
                      style={{ background: isUnlocked ? 'var(--btn-primary-bg)' : 'var(--card-bg)' }}>
                      <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                      </svg>
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold mb-1"
                        style={{ color: isUnlocked ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                        {badge.name}
                      </p>
                      <p className="text-xs"
                        style={{ color: 'var(--text-secondary)' }}>
                        {badge.description}
                      </p>
                    </div>
                    {isUnlocked && (
                      <div className="w-8 h-8 rounded-full bg-green-500 flex items-center justify-center">
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Matches */}
        <div className="glass rounded-2xl p-6">
          <h2 className="text-2xl font-display font-bold mb-6" style={{ color: 'var(--text-primary)' }}>
            Recent Matches
          </h2>

          {stats.recentGames.length > 0 ? (
            <div className="space-y-3">
              {stats.recentGames.slice(0, 5).map((game, index) => {
                const isWin = game.winner_id === address;
                const opponent = game.player1_id === address ? game.player2_id : game.player1_id;

                return (
                  <div
                    key={game.id}
                    className="card p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          isWin ? 'bg-green-500/20' : 'bg-red-500/20'
                        }`}>
                          {isWin ? (
                            <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                            </svg>
                          ) : (
                            <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-sm" style={{ color: 'var(--text-primary)' }}>
                            vs {opponent?.slice(0, 6)}...{opponent?.slice(-4)}
                          </p>
                          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            2 hours ago
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className={`font-bold text-lg ${
                          isWin ? 'text-green-400' : 'text-red-400'
                        }`}>
                          {isWin ? "+" : "-"}${(Number(game.stake) / 1_000_000).toFixed(0)}
                        </p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {isWin ? "Win" : "Loss"}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8" style={{ color: 'var(--text-muted)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="font-medium text-lg mb-2" style={{ color: 'var(--text-primary)' }}>
                No games yet!
              </p>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Start playing to see your game history
              </p>
            </div>
          )}

          {/* Current Streak Card */}
          {stats.recentGames.length > 0 && (
            <div className="mt-6 p-5 rounded-xl text-center"
              style={{ background: 'var(--btn-primary-bg)' }}>
              <p className="text-sm font-medium mb-2 text-white/80">
                Current Streak
              </p>
              <p className="text-4xl font-bold text-white">
                5 Wins
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
