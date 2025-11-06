"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "wagmi";
import {
  BoardState,
  Game,
  GameMode,
  GameStatus,
  Move,
  MoveData,
  PlayerColor,
  Position,
} from "@onchain-checkers/shared-types";

import { CheckersBoard } from "./CheckersBoard";
import { useExistingSocket } from "@/lib/useSocket";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertCircle, Crown, DoorOpen, Loader2, Pause, Play, Trophy, WifiOff } from "lucide-react";
import { gameStateCache } from "@/lib/gameStateCache";

interface GameRoomProps {
  gameId: string;
  onBack: () => void;
}

type GameWithPlayers = Game & {
  player1_wallet_address?: string | null;
  player2_wallet_address?: string | null;
  player1_farcaster_id?: string | null;
  player2_farcaster_id?: string | null;
  turn_time_limit_seconds?: number | null;
  turn_time_remaining_seconds?: number | null;
};

export function GameRoom({ gameId, onBack }: GameRoomProps) {
  const { socket, isConnected } = useExistingSocket();
  const { address } = useAccount();
  const [game, setGame] = useState<GameWithPlayers | null>(null);
  const [boardState, setBoardState] = useState<BoardState | null>(null);
  const [currentTurn, setCurrentTurn] = useState<PlayerColor | null>(null);
  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [gameStatus, setGameStatus] = useState<GameStatus>(GameStatus.WAITING);
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [moveSequence, setMoveSequence] = useState<number>(0);

  const gameRef = useRef<GameWithPlayers | null>(null);

  const applyGameSnapshot = useCallback((snapshot: GameWithPlayers) => {
    setGame((prev) => {
      const merged: GameWithPlayers = {
        ...(prev ?? {}),
        ...snapshot,
        player1_wallet_address:
          snapshot.player1_wallet_address ?? prev?.player1_wallet_address ?? null,
        player2_wallet_address:
          snapshot.player2_wallet_address ?? prev?.player2_wallet_address ?? null,
        player1_farcaster_id:
          snapshot.player1_farcaster_id ?? prev?.player1_farcaster_id ?? null,
        player2_farcaster_id:
          snapshot.player2_farcaster_id ?? prev?.player2_farcaster_id ?? null,
        turn_time_limit_seconds:
          snapshot.turn_time_limit_seconds ?? prev?.turn_time_limit_seconds ?? null,
        turn_time_remaining_seconds:
          snapshot.turn_time_remaining_seconds ?? prev?.turn_time_remaining_seconds ?? null,
      };

      gameRef.current = merged;
      return merged;
    });

    if (snapshot.board_state) {
      setBoardState(snapshot.board_state as BoardState);
    }

    if (snapshot.current_turn) {
      setCurrentTurn(snapshot.current_turn as PlayerColor);
    }

    if (snapshot.status) {
      setGameStatus(snapshot.status as GameStatus);
    }

    setWinner(snapshot.winner_id || null);

    // Cache game state for network resilience
    if (snapshot.board_state && snapshot.current_turn) {
      gameStateCache.saveState(snapshot.id, {
        game: snapshot,
        boardState: snapshot.board_state as BoardState,
        currentTurn: snapshot.current_turn as PlayerColor,
        lastUpdated: Date.now(),
        moveSequence: moveSequence,
      });
    }
  }, [moveSequence]);

  const fetchGame = useCallback(async () => {
    if (!gameId) return;

    try {
      // Try to load from cache first
      const cached = gameStateCache.getState(gameId);
      if (cached) {
        applyGameSnapshot(cached.game as GameWithPlayers);
        setBoardState(cached.boardState);
        setCurrentTurn(cached.currentTurn);
        setMoveSequence(cached.moveSequence);
      }

      const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
      const response = await fetch(`${baseUrl}/api/games/${gameId}`);
      if (!response.ok) {
        throw new Error("Failed to fetch game");
      }

      const result = await response.json();
      const rawData = (result?.data ?? result) as GameWithPlayers;

      applyGameSnapshot(rawData);
      setError("");
    } catch (err) {
      console.error("Error fetching game:", err);
      setError("Failed to load game");
      
      // If network fails, rely on cached state
      const cached = gameStateCache.getState(gameId);
      if (cached && !boardState) {
        console.log("Using cached game state due to network failure");
        applyGameSnapshot(cached.game as GameWithPlayers);
        setBoardState(cached.boardState);
        setCurrentTurn(cached.currentTurn);
        setMoveSequence(cached.moveSequence);
      }
    }
  }, [gameId, applyGameSnapshot, boardState]);

  useEffect(() => {
    fetchGame();
  }, [fetchGame]);

  useEffect(() => {
    if (!game || !address) {
      setPlayerColor(null);
      return;
    }

    const normalizedAddress = address.toLowerCase();
    const player1Wallet = game.player1_wallet_address?.toLowerCase() ?? null;
    const player2Wallet = game.player2_wallet_address?.toLowerCase() ?? null;

    if (player1Wallet === normalizedAddress) {
      setPlayerColor(PlayerColor.RED);
    } else if (player2Wallet === normalizedAddress) {
      setPlayerColor(PlayerColor.BLACK);
    } else {
      setPlayerColor(null);
    }
  }, [address, game]);

  useEffect(() => {
    if (!socket || !isConnected) return;

    socket.emit("join_game", { game_id: gameId });

    const mergeWithSnapshot = (incoming: Game) => {
      const current = gameRef.current;
      const incomingWithExtras = incoming as GameWithPlayers;
      const snapshot: GameWithPlayers = {
        ...incomingWithExtras,
        player1_wallet_address:
          incomingWithExtras.player1_wallet_address ?? current?.player1_wallet_address ?? null,
        player2_wallet_address:
          incomingWithExtras.player2_wallet_address ?? current?.player2_wallet_address ?? null,
        player1_farcaster_id:
          incomingWithExtras.player1_farcaster_id ?? current?.player1_farcaster_id ?? null,
        player2_farcaster_id:
          incomingWithExtras.player2_farcaster_id ?? current?.player2_farcaster_id ?? null,
        turn_time_limit_seconds:
          incomingWithExtras.turn_time_limit_seconds ?? current?.turn_time_limit_seconds ?? null,
        turn_time_remaining_seconds:
          incomingWithExtras.turn_time_remaining_seconds ?? current?.turn_time_remaining_seconds ?? null,
      };

      applyGameSnapshot(snapshot);
    };

    const handleGameJoined = (incoming: Game) => {
      mergeWithSnapshot(incoming);
    };

    const handleGameMatched = (incoming: Game) => {
      mergeWithSnapshot(incoming);
    };

    const handleGameStarted = (incoming: Game) => {
      mergeWithSnapshot(incoming);
      setGameStatus(GameStatus.PLAYING);
      setError("");
    };

    const handleMoveMade = (moveData: MoveData) => {
      if (moveData.board_state_after) {
        setBoardState(moveData.board_state_after as BoardState);
        setGame((prev) =>
          prev
            ? {
                ...prev,
                board_state: moveData.board_state_after as BoardState,
                current_turn:
                  moveData.player_color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED,
              }
            : prev
        );
        if (gameRef.current) {
          gameRef.current = {
            ...gameRef.current,
            board_state: moveData.board_state_after as BoardState,
            current_turn:
              moveData.player_color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED,
          };
        }
      }
      setCurrentTurn(
        moveData.player_color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED
      );
      setMoveSequence(prev => prev + 1);

      setPendingMove(null);
      setError("");
    };

    const handleInvalidMove = (reason: string) => {
      console.error("Invalid move:", reason);
      setError(`Invalid move: ${reason}`);
      setPendingMove(null);
    };

    const handleGameEnded = (incoming: Game) => {
      mergeWithSnapshot(incoming);
      setGameStatus(GameStatus.COMPLETED);
      setWinner(incoming.winner_id || null);
      setPendingMove(null);
    };

    const handleGamePaused = (incoming: Game) => {
      mergeWithSnapshot(incoming);
      setGameStatus(GameStatus.PAUSED);
    };

    const handleGameResumed = (incoming: Game) => {
      mergeWithSnapshot(incoming);
      setGameStatus(GameStatus.PLAYING);
    };

    const handleSocketError = (err: any) => {
      console.error("Socket error:", err);
      setError(err.message || "An error occurred");
    };

    socket.on("game_joined", handleGameJoined);
    socket.on("game_matched", handleGameMatched);
    socket.on("game_started", handleGameStarted);
    socket.on("move_made", handleMoveMade);
    socket.on("invalid_move", handleInvalidMove);
    socket.on("game_ended", handleGameEnded);
    socket.on("game_paused", handleGamePaused);
    socket.on("game_resumed", handleGameResumed);
    socket.on("error", handleSocketError);

    return () => {
      socket.emit("leave_game", { game_id: gameId });
      socket.off("game_joined", handleGameJoined);
      socket.off("game_matched", handleGameMatched);
      socket.off("game_started", handleGameStarted);
      socket.off("move_made", handleMoveMade);
      socket.off("invalid_move", handleInvalidMove);
      socket.off("game_ended", handleGameEnded);
      socket.off("game_paused", handleGamePaused);
      socket.off("game_resumed", handleGameResumed);
      socket.off("error", handleSocketError);
    };
  }, [socket, isConnected, gameId, applyGameSnapshot]);

  useEffect(() => {
    if (currentTurn !== playerColor) {
      setPendingMove(null);
    }
  }, [currentTurn, playerColor]);

  const commitMove = useCallback(
    (move: Move) => {
      if (!socket || !isConnected || !playerColor) {
        setError("Not connected to server");
        return false;
      }

      if (pendingMove) {
        return false;
      }

      setError("");

      socket.emit("make_move", {
        game_id: gameId,
        move,
      });

      return true;
    },
    [socket, isConnected, playerColor, pendingMove, gameId]
  );

  const handlePauseGame = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("pause_game", { game_id: gameId });
  }, [socket, isConnected, gameId]);

  const handleResumeGame = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("resume_game", { game_id: gameId });
  }, [socket, isConnected, gameId]);

  const handleExitMatch = () => {
    if (socket) {
      socket.emit("leave_game", { game_id: gameId });
    }
    onBack();
  };

  if (!game || !boardState || !playerColor) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[color:var(--bg-primary)] px-4">
        <div className="w-full max-w-sm rounded-3xl border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_25px_60px_rgba(0,0,0,0.15)]">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-[color:var(--primary)]" />
            <div className="space-y-1">
              <p className="text-xl font-semibold text-[color:var(--text-primary)]">Loading match</p>
              <p className="text-sm text-[color:var(--text-muted)]">Fetching the latest board state…</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isMyTurn = currentTurn === playerColor;
  const playerUserId = playerColor === PlayerColor.RED ? game.player1_id : game.player2_id;
  const didIWin = playerUserId ? winner === playerUserId : false;

  const isRedPlayer = playerColor === PlayerColor.RED;

  const isFreePlay = game.game_mode === GameMode.FREE_PLAY;
  const isAIOpponent = isFreePlay && playerColor === PlayerColor.RED;

  const myColorLabel = isRedPlayer ? "Red" : "Blue";

  const rawStake = Number(game.stake);
  const prizeAmount = Number.isFinite(rawStake) ? (rawStake * 2 * 0.995) / 1_000_000 : 0;

  const turnIndicatorText = gameStatus === GameStatus.COMPLETED
    ? didIWin
      ? "Match complete — You won!"
      : "Match complete — Opponent takes it"
    : isMyTurn
    ? `Your move (${myColorLabel})`
    : isAIOpponent && gameStatus === GameStatus.PLAYING
    ? "AI is planning its move"
    : "Opponent's move";

  return (
    <div className="min-h-screen bg-[color:var(--bg-primary)] pb-24 md:pb-20">
      <div className="mx-auto flex h-[calc(100vh-8rem)] w-full max-w-6xl flex-col items-center justify-center gap-4 px-4 md:h-[calc(100vh-10rem)] md:gap-6">
        {error && (
          <div className="w-full max-w-2xl rounded-2xl border border-[color:var(--destructive)]/40 bg-[color:var(--card)] px-4 py-3 text-sm font-medium text-[color:var(--destructive)]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              <span>{error}</span>
            </div>
          </div>
        )}

        {!isConnected && (
          <div className="w-full max-w-2xl rounded-2xl border border-[color:var(--warning)]/40 bg-[color:var(--card)] px-4 py-3 text-sm font-medium text-[color:var(--warning)]">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4" />
              <span>Reconnecting…</span>
            </div>
          </div>
        )}

        {/* Desktop: Buttons side by side */}
        <div className="hidden md:flex w-full max-w-2xl items-center justify-between gap-3">
          <button
            type="button"
            className={cn(
              "flex-1 rounded-2xl px-6 py-4 text-center text-sm font-semibold uppercase tracking-wider transition-all",
              "border shadow-lg",
              gameStatus === GameStatus.PAUSED
                ? "border-[color:var(--warning)]/50 bg-[color:var(--warning)]/20 text-[color:var(--warning)]"
                : isMyTurn && gameStatus === GameStatus.PLAYING
                ? "border-[color:var(--primary)]/50 bg-[color:var(--primary)]/20 text-[color:var(--primary)] animate-pulse shadow-[color:var(--primary)]/30"
                : isAIOpponent && !isMyTurn && gameStatus === GameStatus.PLAYING
                ? "border-[color:var(--secondary)]/50 bg-[color:var(--secondary)]/20 text-[color:var(--secondary)] animate-pulse shadow-[color:var(--secondary)]/30"
                : "border-[color:var(--border)] bg-[color:var(--muted)]/30 text-[color:var(--muted-foreground)]"
            )}
            disabled
            title={turnIndicatorText}
          >
            {gameStatus === GameStatus.PAUSED
              ? "Game Paused"
              : gameStatus === GameStatus.COMPLETED
              ? didIWin
                ? "Victory"
                : "Defeated"
              : isMyTurn
              ? `Your Turn (${myColorLabel})`
              : isAIOpponent && gameStatus === GameStatus.PLAYING
              ? "AI Thinking"
              : `Opponent's Turn`}
          </button>

          {gameStatus === GameStatus.PAUSED ? (
            <Button
              type="button"
              variant="ghost"
              className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--success)] shadow-lg transition hover:bg-[color:var(--success)]/10 min-w-[160px]"
              onClick={handleResumeGame}
              title="Resume game"
              aria-label="Resume game"
            >
              <Play className="h-5 w-5" />
              <span>Resume</span>
            </Button>
          ) : gameStatus === GameStatus.PLAYING ? (
            <Button
              type="button"
              variant="ghost"
              className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--warning)] shadow-lg transition hover:bg-[color:var(--warning)]/10 min-w-[160px]"
              onClick={handlePauseGame}
              title="Pause game"
              aria-label="Pause game"
            >
              <Pause className="h-5 w-5" />
              <span>Pause</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--destructive)] shadow-lg transition hover:bg-[color:var(--destructive)]/10 min-w-[160px]"
            onClick={handleExitMatch}
            title="Leave game"
            aria-label="Leave game"
          >
            <DoorOpen className="h-5 w-5" />
            <span>Exit Match</span>
          </Button>
        </div>

        {/* Mobile: Turn indicator at top */}
        <div className="w-full max-w-2xl md:hidden">
          <button
            type="button"
            className={cn(
              "w-full rounded-2xl px-6 py-4 text-center text-sm font-semibold uppercase tracking-wider transition-all",
              "border shadow-lg",
              gameStatus === GameStatus.PAUSED
                ? "border-[color:var(--warning)]/50 bg-[color:var(--warning)]/20 text-[color:var(--warning)]"
                : isMyTurn && gameStatus === GameStatus.PLAYING
                ? "border-[color:var(--primary)]/50 bg-[color:var(--primary)]/20 text-[color:var(--primary)] animate-pulse shadow-[color:var(--primary)]/30"
                : isAIOpponent && !isMyTurn && gameStatus === GameStatus.PLAYING
                ? "border-[color:var(--secondary)]/50 bg-[color:var(--secondary)]/20 text-[color:var(--secondary)] animate-pulse shadow-[color:var(--secondary)]/30"
                : "border-[color:var(--border)] bg-[color:var(--muted)]/30 text-[color:var(--muted-foreground)]"
            )}
            disabled
            title={turnIndicatorText}
          >
            {gameStatus === GameStatus.PAUSED
              ? "Game Paused"
              : gameStatus === GameStatus.COMPLETED
              ? didIWin
                ? "Victory"
                : "Defeated"
              : isMyTurn
              ? `Your Turn (${myColorLabel})`
              : isAIOpponent && gameStatus === GameStatus.PLAYING
              ? "AI Thinking"
              : `Opponent's Turn`}
          </button>
        </div>

        <div className="w-full max-w-2xl rounded-3xl border border-[color:var(--card-border)] bg-[color:var(--card)] p-3 shadow-[0_25px_60px_rgba(0,0,0,0.15)] md:p-6">
          <CheckersBoard
            boardState={boardState}
            ruleType={game.rule_type}
            currentTurn={currentTurn}
            playerColor={playerColor}
            disabled={
              gameStatus === GameStatus.PAUSED ||
              !isMyTurn ||
              gameStatus !== GameStatus.PLAYING ||
              Boolean(pendingMove)
            }
            pendingMove={pendingMove}
            onMoveSelected={(move) => {
              if (!move) {
                setPendingMove(null);
                setError("");
                return;
              }

              setError("");
              const accepted = commitMove(move);
              if (accepted) {
                setPendingMove(move);
              }
            }}
          />
        </div>

        {/* Mobile: Pause/Resume and Exit buttons at bottom */}
        <div className="w-full max-w-2xl md:hidden flex gap-3">
          {gameStatus === GameStatus.PAUSED ? (
            <Button
              type="button"
              variant="ghost"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--success)] shadow-lg transition hover:bg-[color:var(--success)]/10"
              onClick={handleResumeGame}
              title="Resume game"
              aria-label="Resume game"
            >
              <Play className="h-5 w-5" />
              <span>Resume</span>
            </Button>
          ) : gameStatus === GameStatus.PLAYING ? (
            <Button
              type="button"
              variant="ghost"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--warning)] shadow-lg transition hover:bg-[color:var(--warning)]/10"
              onClick={handlePauseGame}
              title="Pause game"
              aria-label="Pause game"
            >
              <Pause className="h-5 w-5" />
              <span>Pause</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--destructive)] shadow-lg transition hover:bg-[color:var(--destructive)]/10"
            onClick={handleExitMatch}
            title="Leave game"
            aria-label="Leave game"
          >
            <DoorOpen className="h-5 w-5" />
            <span>Exit Match</span>
          </Button>
        </div>
      </div>

      {gameStatus === GameStatus.COMPLETED && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[32px] border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--text-primary)]">
                {didIWin ? (
                  <Trophy className="h-7 w-7 text-[color:var(--warning)]" />
                ) : (
                  <Crown className="h-7 w-7 text-[color:var(--primary)]" />
                )}
                <span>{didIWin ? "Victory" : "Good Game"}</span>
              </div>
              <p className="text-sm text-[color:var(--text-secondary)]">
                {didIWin
                  ? isFreePlay
                    ? "You outplayed your opponent."
                    : `You won ${prizeAmount.toFixed(2)} USDC!`
                  : isFreePlay
                  ? "Practice makes perfect—try another match."
                  : "Your opponent takes the prize this time."}
              </p>
              <Button
                className="w-full rounded-3xl py-4 text-base font-semibold"
                onClick={handleExitMatch}
              >
                Return to Lobby
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
