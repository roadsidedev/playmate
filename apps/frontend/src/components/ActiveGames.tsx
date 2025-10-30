"use client";

import { useState, useEffect } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "../lib/useSocket";

interface ActiveGamesProps {
  onGameJoined: (gameId: string) => void;
}

export function ActiveGames({ onGameJoined }: ActiveGamesProps) {
  const { address } = useAccount();
  const { socket, isConnected } = useExistingSocket();
  const [games, setGames] = useState<Game[]>([]);
  const [stats, setStats] = useState({
    activeGames: 0,
    waiting: 0,
    totalStaked: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchGames = async () => {
      if (!address) return;

      try {
        setIsLoading(true);
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/api/games/active`
        );

        if (response.ok) {
          const data = await response.json();
          setGames(data.games || []);

          // Calculate stats
          const active = data.games.filter((g: Game) => g.status === GameStatus.PLAYING).length;
          const waiting = data.games.filter((g: Game) => g.status === GameStatus.WAITING).length;
          const totalStaked = data.games.reduce((sum: number, g: Game) => sum + Number(g.stake), 0);

          setStats({
            activeGames: active,
            waiting,
            totalStaked,
          });
        }
      } catch (error) {
        console.error("Error fetching active games:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchGames();

    // Poll for updates every 5 seconds
    const interval = setInterval(fetchGames, 5000);

    return () => clearInterval(interval);
  }, [address]);

  const getTimeSince = (timestamp: string | Date) => {
    const now = Date.now();
    const then = new Date(timestamp).getTime();
    const diff = now - then;

    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes} min ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;

    const days = Math.floor(hours / 24);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  };

  const handleJoinGame = (gameId: string) => {
    onGameJoined(gameId);
  };

  const handleWatchGame = (gameId: string) => {
    onGameJoined(gameId);
  };

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-white/20 border-t-white rounded-full animate-spin mx-auto mb-4"></div>
          <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
            Loading active games...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Active Games
              </p>
              <p className="text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {stats.activeGames}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--success)' }}>
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></div>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>In Progress</span>
          </div>
        </div>

        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Waiting
              </p>
              <p className="text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {stats.waiting}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--warning)' }}>
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-yellow-400"></div>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Looking for opponent</span>
          </div>
        </div>

        <div className="glass rounded-2xl p-6 hover:scale-105 transition-transform">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Total Staked
              </p>
              <p className="text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
                ${(stats.totalStaked / 1_000_000).toFixed(0)}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--btn-primary-bg)' }}>
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>USDC</span>
          </div>
        </div>
      </div>

      {/* Available Games List */}
      <div className="glass rounded-2xl p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-display font-bold" style={{ color: 'var(--text-primary)' }}>
            Available Games
          </h2>
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></div>
            Live updates
          </div>
        </div>

        {games.length > 0 ? (
          <div className="space-y-3">
            {games.map((game) => {
              const isWaiting = game.status === GameStatus.WAITING;
              const isInProgress = game.status === GameStatus.PLAYING;
              const canJoin = isWaiting && !game.player2_id;

              const player1Short = game.player1_id
                ? `${game.player1_id.slice(0, 6)}...${game.player1_id.slice(-4)}`
                : "Unknown";
              const player2Short = game.player2_id
                ? `${game.player2_id.slice(0, 6)}...${game.player2_id.slice(-4)}`
                : "Waiting for opponent...";

              return (
                <div
                  key={game.id}
                  className="card p-5 transition-all"
                >
                  <div className="flex items-center justify-between">
                    {/* Left side - Players */}
                    <div className="flex items-center gap-6 flex-1">
                      {/* Status Badge */}
                      <div className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        isInProgress
                          ? 'bg-green-500/20 text-green-300 border border-green-500/30'
                          : 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30'
                      }`}>
                        {isInProgress ? 'In Progress' : 'Waiting'}
                      </div>

                      {/* Players */}
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-red-500/20 flex items-center justify-center">
                            <div className="w-4 h-4 rounded-full bg-red-500"></div>
                          </div>
                          <span className="font-medium text-sm" style={{ color: 'var(--text-primary)' }}>
                            {player1Short}
                          </span>
                        </div>

                        <span className="text-sm" style={{ color: 'var(--text-muted)' }}>vs</span>

                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center">
                            <div className="w-4 h-4 rounded-full bg-blue-500"></div>
                          </div>
                          <span className={`font-medium text-sm ${canJoin ? 'italic' : ''}`}
                            style={{ color: canJoin ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                            {player2Short}
                          </span>
                        </div>
                      </div>

                      {/* Current Turn Indicator */}
                      {isInProgress && (
                        <div className="flex items-center gap-2 px-3 py-1 rounded-lg"
                          style={{ background: 'var(--card-bg)' }}>
                          <div className={`w-2 h-2 rounded-full ${
                            game.current_turn === 'red' ? 'bg-red-500' : 'bg-blue-500'
                          }`}></div>
                          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {game.current_turn === 'red' ? 'Red' : 'Black'}'s turn
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right side - Stake and Actions */}
                    <div className="flex items-center gap-4">
                      {/* Stake Amount */}
                      <div className="text-right">
                        <p className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                          ${(Number(game.stake) / 1_000_000).toFixed(2)}
                        </p>
                        <p className="text-xs capitalize" style={{ color: 'var(--text-muted)' }}>
                          {game.rule_type}
                        </p>
                      </div>

                      {/* Action Button */}
                      {canJoin ? (
                        <button
                          onClick={() => handleJoinGame(game.id)}
                          className="btn-primary px-6 py-3"
                        >
                          Join Game
                        </button>
                      ) : isInProgress ? (
                        <button
                          onClick={() => handleWatchGame(game.id)}
                          className="btn-secondary px-6 py-3"
                        >
                          Watch
                        </button>
                      ) : null}

                      {/* Time */}
                      <span className="text-xs w-20 text-right" style={{ color: 'var(--text-muted)' }}>
                        {getTimeSince(game.created_at)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-16">
            <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8" style={{ color: 'var(--text-muted)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <p className="font-medium text-lg mb-2" style={{ color: 'var(--text-primary)' }}>
              No active games
            </p>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Create a new game to get started!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
