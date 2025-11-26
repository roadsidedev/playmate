"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { useAccount } from "wagmi";
import { Game, GameStatus, GameType } from "@onchain-checkers/shared-types";
import { useExistingSocket } from "../lib/useSocket";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useVirtualizer } from "@tanstack/react-virtual";

interface ActiveGamesProps {
  onGameJoined: (gameId: string) => void;
}

export function ActiveGames({ onGameJoined }: ActiveGamesProps) {
  const { address } = useAccount();
  const { socket, isConnected } = useExistingSocket();
  const socketRef = useRef(socket);
  const [games, setGames] = useState<Game[]>([]);
  const [stats, setStats] = useState({
    activeGames: 0,
    waitingCheckers: 0,
    waitingChess: 0,
    totalStaked: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const checkersParentRef = useRef<HTMLDivElement>(null);
  const chessParentRef = useRef<HTMLDivElement>(null);

  const updateGames = useCallback((gamesList: Game[]) => {
    // Filter to only show live games (PLAYING or WAITING status)
    const liveGames = gamesList.filter(
      (g) => g.status === GameStatus.PLAYING || g.status === GameStatus.WAITING,
    );
    setGames(liveGames);

    const active = liveGames.filter(
      (g) => g.status === GameStatus.PLAYING,
    ).length;

    // Count joinable games by type
    const waitingCheckers = liveGames.filter(
      (g) =>
        g.status === GameStatus.WAITING &&
        g.matchmaking_type === "auto" &&
        !g.player2_id &&
        g.game_type === GameType.CHECKERS,
    ).length;

    const waitingChess = liveGames.filter(
      (g) =>
        g.status === GameStatus.WAITING &&
        g.matchmaking_type === "auto" &&
        !g.player2_id &&
        g.game_type === GameType.CHESS,
    ).length;

    const totalStaked = liveGames.reduce(
      (sum, gameItem) => sum + Number(gameItem.stake),
      0,
    );

    setStats({
      activeGames: active,
      waitingCheckers,
      waitingChess,
      totalStaked,
    });
  }, []);

  useEffect(() => {
    if (!address) {
      updateGames([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const fetchGames = async () => {
      try {
        setIsLoading(true);
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/api/games/active`,
        );

        if (!response.ok) {
          return;
        }

        const data = await response.json();
        const payload = data?.data ?? data;
        const gamesList: Game[] = payload?.games ?? [];
        if (!cancelled) {
          updateGames(gamesList);
        }
      } catch (error) {
        console.error("Error fetching active games:", error);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    fetchGames();

    return () => {
      cancelled = true;
    };
  }, [address, updateGames]);

  // Update socket ref when socket changes
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) {
      return;
    }

    const handleSnapshot = (payload: { games: Game[] }) => {
      updateGames(payload?.games ?? []);
      setIsLoading(false);
    };

    currentSocket.on("active_games_snapshot", handleSnapshot);

    return () => {
      currentSocket.off("active_games_snapshot", handleSnapshot);
    };
  }, [isConnected, updateGames]);

  const getTimeSince = (timestamp: string | Date) => {
    try {
      const date = new Date(timestamp);
      if (isNaN(date.getTime())) {
        return "Just now";
      }

      const now = Date.now();
      const then = date.getTime();
      const diff = now - then;

      // If less than 1 minute
      if (diff < 60000) return "Just now";

      const minutes = Math.floor(diff / 60000);
      if (minutes < 60) return `${minutes} min ago`;

      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;

      const days = Math.floor(hours / 24);
      if (days < 7) return `${days} day${days > 1 ? "s" : ""} ago`;

      // For older dates, show the actual date
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    } catch (error) {
      return "Just now";
    }
  };

  const handleJoinGame = (gameId: string) => {
    onGameJoined(gameId);
  };

  // Filter joinable games by game type
  const joinableCheckersGames = games.filter(
    (g) =>
      g.status === GameStatus.WAITING &&
      !g.player2_id &&
      g.matchmaking_type === "auto" &&
      g.game_type === GameType.CHECKERS,
  );

  const joinableChessGames = games.filter(
    (g) =>
      g.status === GameStatus.WAITING &&
      !g.player2_id &&
      g.matchmaking_type === "auto" &&
      g.game_type === GameType.CHESS,
  );

  // Virtual scrolling for game lists
  const checkersVirtualizer = useVirtualizer({
    count: joinableCheckersGames.length,
    getScrollElement: () => checkersParentRef.current,
    estimateSize: () => 120,
    overscan: 5,
  });

  const chessVirtualizer = useVirtualizer({
    count: joinableChessGames.length,
    getScrollElement: () => chessParentRef.current,
    estimateSize: () => 120,
    overscan: 5,
  });

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[color:var(--divider)] border-t-[color:var(--text-accent)] rounded-full animate-spin mx-auto mb-4"></div>
          <p className="font-medium text-[color:var(--text-primary)]">
            Loading active games...
          </p>
        </div>
      </div>
    );
  }

  const renderJoinableGameCard = (game: Game) => {
    const player1Short = game.player1_id
      ? `${game.player1_id.slice(0, 6)}...${game.player1_id.slice(-4)}`
      : "Unknown";

    return (
      <Card
        key={game.id}
        className="p-4 sm:p-5 transition-all hover:border-[color:var(--text-accent)]/30 hover:shadow-lg"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center md:gap-6">
            <div className="flex-shrink-0 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide bg-[color:var(--text-accent)]/18 text-[color:var(--text-accent)] border border-[color:var(--text-accent)]/30">
              Open to Join
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-rose-200/70 to-rose-500/60 shadow-soft">
                  <div className="h-3 w-3 rounded-full bg-rose-500 shadow-glow" />
                </div>
                <span className="max-w-[120px] truncate text-sm font-medium text-[color:var(--text-primary)] sm:max-w-none">
                  {player1Short}
                </span>
              </div>

              <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--text-muted)]">
                vs
              </span>

              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-200/70 to-sky-400/60 shadow-soft">
                  <div className="h-3 w-3 rounded-full bg-indigo-500 shadow-glow" />
                </div>
                <span className="max-w-[120px] truncate text-sm font-medium italic text-[color:var(--text-muted)] sm:max-w-none">
                  Waiting for opponent...
                </span>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4 md:w-auto">
            <div className="text-left sm:text-right">
              <p className="text-lg font-semibold text-[color:var(--text-primary)] sm:text-xl">
                ${(Number(game.stake) / 1_000_000).toFixed(2)}
              </p>
              <p className="text-xs uppercase tracking-wide text-[color:var(--text-muted)]">
                {game.rule_type}
              </p>
            </div>

            <Button
              variant="primary"
              size="sm"
              className="w-full px-5 sm:w-auto"
              onClick={() => handleJoinGame(game.id)}
            >
              Join Game
            </Button>

            <span className="text-xs text-[color:var(--text-muted)] sm:w-20 sm:text-right">
              {getTimeSince(game.created_at)}
            </span>
          </div>
        </div>
      </Card>
    );
  };

  const refreshGames = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/games/active`,
      );
      if (response.ok) {
        const data = await response.json();
        const payload = data?.data ?? data;
        const gamesList: Game[] = payload?.games ?? [];
        updateGames(gamesList);
      }
    } catch (error) {
      console.error("Error refreshing games:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-3 sm:px-4 md:px-6 lg:px-8">
      {/* Stats Summary */}
      <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:gap-4 lg:overflow-visible">
        <Card
          className={cn("p-4 sm:p-5 flex-shrink-0 min-w-[180px] lg:min-w-0")}
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--text-muted)] sm:text-sm">
                Active
              </p>
              <p className="text-2xl font-semibold text-[color:var(--text-primary)] sm:text-3xl">
                {stats.activeGames}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color:var(--success)]/18 text-[color:var(--success)] shadow-soft sm:h-12 sm:w-12">
              <svg
                className="h-5 w-5 sm:h-6 sm:w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[color:var(--success)]" />
            In progress
          </div>
        </Card>

        <Card
          className={cn("p-4 sm:p-5 flex-shrink-0 min-w-[180px] lg:min-w-0")}
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--text-muted)] sm:text-sm">
                Checkers
              </p>
              <p className="text-2xl font-semibold text-[color:var(--text-primary)] sm:text-3xl">
                {stats.waitingCheckers}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color:var(--text-accent)]/18 shadow-soft sm:h-12 sm:w-12">
              <span className="text-lg">⚫</span>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
            <span className="h-2 w-2 rounded-full bg-[color:var(--text-accent)]" />
            Joinable
          </div>
        </Card>

        <Card
          className={cn("p-4 sm:p-5 flex-shrink-0 min-w-[180px] lg:min-w-0")}
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--text-muted)] sm:text-sm">
                Chess
              </p>
              <p className="text-2xl font-semibold text-[color:var(--text-primary)] sm:text-3xl">
                {stats.waitingChess}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color:var(--text-accent)]/18 shadow-soft sm:h-12 sm:w-12">
              <span className="text-lg">♟️</span>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
            <span className="h-2 w-2 rounded-full bg-[color:var(--text-accent)]" />
            Joinable
          </div>
        </Card>

        <Card
          className={cn("p-4 sm:p-5 flex-shrink-0 min-w-[180px] lg:min-w-0")}
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--text-muted)] sm:text-sm">
                Total Staked
              </p>
              <p className="text-2xl font-semibold text-[color:var(--text-primary)] sm:text-3xl">
                ${(stats.totalStaked / 1_000_000).toFixed(0)}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--btn-primary-bg)] text-[color:var(--surface-contrast)] shadow-soft sm:h-12 sm:w-12">
              <svg
                className="h-5 w-5 sm:h-6 sm:w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 text-xs uppercase tracking-wide text-[color:var(--text-muted)]">
            USDC
          </div>
        </Card>
      </div>

      {/* Tabbed Content */}
      <Tabs defaultValue="checkers" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="checkers" className="gap-2">
            <span>⚫</span>
            Active Checkers
          </TabsTrigger>
          <TabsTrigger value="chess" className="gap-2">
            <span>♟️</span>
            Active Chess
          </TabsTrigger>
        </TabsList>

        <TabsContent value="checkers" className="mt-6 space-y-3">
          <div className="flex items-center justify-between px-2">
            <p className="text-sm text-[color:var(--text-muted)]">
              {joinableCheckersGames.length > 0
                ? `${joinableCheckersGames.length} checkers game${joinableCheckersGames.length > 1 ? "s" : ""} available to join`
                : "No joinable checkers games right now"}
            </p>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={refreshGames}
                disabled={isLoading}
              >
                <svg
                  className={cn("h-3 w-3 mr-1", isLoading && "animate-spin")}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Refresh
              </Button>
              <div className="flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isConnected
                      ? "bg-[color:var(--success)] animate-pulse"
                      : "bg-[color:var(--warning)]",
                  )}
                />
                {isConnected ? "Live" : "Syncing..."}
              </div>
            </div>
          </div>

          {joinableCheckersGames.length > 0 ? (
            <div className="space-y-3">
              <div className="bg-[color:var(--surface-muted)]/50 border border-[color:var(--card-border)] rounded-lg p-3">
                <p className="text-xs text-[color:var(--text-secondary)]">
                  ⚫ <strong>Checkers Discovery:</strong> Join any game below to
                  accept their stake amount and rule type. Perfect for quick
                  matches!
                </p>
              </div>
              <div
                ref={checkersParentRef}
                className="max-h-[600px] overflow-auto"
                style={{
                  contain: "strict",
                }}
              >
                <div
                  style={{
                    height: `${checkersVirtualizer.getTotalSize()}px`,
                    width: "100%",
                    position: "relative",
                  }}
                >
                  {checkersVirtualizer.getVirtualItems().map((virtualItem) => (
                    <div
                      key={virtualItem.key}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${virtualItem.start}px)`,
                      }}
                    >
                      <div className="pb-3">
                        {renderJoinableGameCard(
                          joinableCheckersGames[virtualItem.index],
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <Card className="p-8 text-center sm:p-10">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[color:var(--btn-secondary-bg)]">
                <span className="text-3xl">⚫</span>
              </div>
              <p className="mb-1 text-lg font-semibold text-[color:var(--text-primary)]">
                No joinable checkers games
              </p>
              <p className="text-sm text-[color:var(--text-muted)]">
                Create a new checkers game to add it to the pool, or check back
                soon!
              </p>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="chess" className="mt-6 space-y-3">
          <div className="flex items-center justify-between px-2">
            <p className="text-sm text-[color:var(--text-muted)]">
              {joinableChessGames.length > 0
                ? `${joinableChessGames.length} chess game${joinableChessGames.length > 1 ? "s" : ""} available to join`
                : "No joinable chess games right now"}
            </p>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={refreshGames}
                disabled={isLoading}
              >
                <svg
                  className={cn("h-3 w-3 mr-1", isLoading && "animate-spin")}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Refresh
              </Button>
              <div className="flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isConnected
                      ? "bg-[color:var(--success)] animate-pulse"
                      : "bg-[color:var(--warning)]",
                  )}
                />
                {isConnected ? "Live" : "Syncing..."}
              </div>
            </div>
          </div>

          {joinableChessGames.length > 0 ? (
            <div className="space-y-3">
              <div className="bg-[color:var(--surface-muted)]/50 border border-[color:var(--card-border)] rounded-lg p-3">
                <p className="text-xs text-[color:var(--text-secondary)]">
                  ♟️ <strong>Chess Discovery:</strong> Join any game below to
                  accept their stake amount. All games use FIDE standard rules.
                </p>
              </div>
              <div
                ref={chessParentRef}
                className="max-h-[600px] overflow-auto"
                style={{
                  contain: "strict",
                }}
              >
                <div
                  style={{
                    height: `${chessVirtualizer.getTotalSize()}px`,
                    width: "100%",
                    position: "relative",
                  }}
                >
                  {chessVirtualizer.getVirtualItems().map((virtualItem) => (
                    <div
                      key={virtualItem.key}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${virtualItem.start}px)`,
                      }}
                    >
                      <div className="pb-3">
                        {renderJoinableGameCard(
                          joinableChessGames[virtualItem.index],
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <Card className="p-8 text-center sm:p-10">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[color:var(--btn-secondary-bg)]">
                <span className="text-3xl">♟️</span>
              </div>
              <p className="mb-1 text-lg font-semibold text-[color:var(--text-primary)]">
                No joinable chess games
              </p>
              <p className="text-sm text-[color:var(--text-muted)]">
                Create a new chess game to add it to the pool, or check back
                soon!
              </p>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
