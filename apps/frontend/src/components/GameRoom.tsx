"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "wagmi";
import {
  BoardState,
  ChessBoardState,
  Game,
  GameMode,
  GameStatus,
  GameType,
  MatchmakingType,
  Move,
  MoveData,
  PlayerColor,
  Position,
  RuleType,
  isChessBoardState,
} from "@onchain-checkers/shared-types";

import { CheckersBoard } from "./CheckersBoard";
import { ChessBoard } from "./ChessBoard";
import { ChatPanel } from "./ChatPanel";
import { SettlementButton } from "./SettlementButton";
import { useExistingSocket } from "@/lib/useSocket";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Crown,
  DoorOpen,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Trophy,
  WifiOff,
  X,
  Check,
  Equal,
  RotateCcw,
} from "lucide-react";
import { gameStateCache } from "@/lib/gameStateCache";
import { performanceMonitor } from "@/lib/performanceMonitor";

interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  message: string;
  timestamp: number;
}

interface GameRoomProps {
  gameId: string;
  onBack: () => void;
  onGameCreated?: (gameId: string) => void;
  onCompetitiveGameStateChange?: (isActive: boolean) => void;
}

type GameWithPlayers = Game & {
  player1_wallet_address?: string | null;
  player2_wallet_address?: string | null;
  player1_farcaster_id?: string | null;
  player2_farcaster_id?: string | null;
  turn_time_limit_seconds?: number | null;
  turn_time_remaining_seconds?: number | null;
};

export function GameRoom({
  gameId,
  onBack,
  onGameCreated,
  onCompetitiveGameStateChange,
}: GameRoomProps) {
  const { socket, isConnected } = useExistingSocket();
  const { address } = useAccount();

  // PERFORMANCE: Group related state to reduce re-renders
  const [game, setGame] = useState<GameWithPlayers | null>(null);
  const [boardState, setBoardState] = useState<
    BoardState | ChessBoardState | null
  >(null);

  // Determine if this is a chess game
  const isChessGame = useMemo(() => {
    return game?.rule_type === RuleType.CHESS_STANDARD;
  }, [game?.rule_type]);
  const [currentTurn, setCurrentTurn] = useState<PlayerColor | null>(null);
  const [playerColor, setPlayerColor] = useState<PlayerColor | null>(null);
  const [gameStatus, setGameStatus] = useState<GameStatus>(GameStatus.WAITING);
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [moveSequence, setMoveSequence] = useState<number>(0);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [drawOfferedBy, setDrawOfferedBy] = useState<string | null>(null);
  const [opponentConnected, setOpponentConnected] = useState<boolean>(true);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [showForfeitDialog, setShowForfeitDialog] = useState<boolean>(false);
  const [activeCapturePosition, setActiveCapturePosition] =
    useState<Position | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [rematchRequestedBy, setRematchRequestedBy] = useState<string | null>(
    null,
  );

  const gameRef = useRef<GameWithPlayers | null>(null);
  const fetchAttemptsRef = useRef<number>(0);
  const lastFetchTimeRef = useRef<number>(0);
  const MAX_FETCH_ATTEMPTS = 5;

  // PERFORMANCE: Track move latency for monitoring
  const moveStartTimeRef = useRef<number>(0);

  // Store socket in ref to avoid dependency issues during reconnection
  const socketRef = useRef(socket);
  const hasJoinedGameRef = useRef(false);

  // Use ref for applyGameSnapshot to prevent effect re-runs
  const applyGameSnapshotRef = useRef<(snapshot: GameWithPlayers) => void>();

  const applyGameSnapshot = useCallback(
    (snapshot: GameWithPlayers) => {
      setGame((prev) => {
        const merged: GameWithPlayers = {
          ...(prev ?? {}),
          ...snapshot,
          player1_wallet_address:
            snapshot.player1_wallet_address ??
            prev?.player1_wallet_address ??
            null,
          player2_wallet_address:
            snapshot.player2_wallet_address ??
            prev?.player2_wallet_address ??
            null,
          player1_farcaster_id:
            snapshot.player1_farcaster_id ?? prev?.player1_farcaster_id ?? null,
          player2_farcaster_id:
            snapshot.player2_farcaster_id ?? prev?.player2_farcaster_id ?? null,
          turn_time_limit_seconds:
            snapshot.turn_time_limit_seconds ??
            prev?.turn_time_limit_seconds ??
            null,
          turn_time_remaining_seconds:
            snapshot.turn_time_remaining_seconds ??
            prev?.turn_time_remaining_seconds ??
            null,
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

      // Track active capture position for multi-jump captures
      setActiveCapturePosition(snapshot.active_capture_position || null);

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
    },
    [moveSequence],
  );

  // Update ref when callback changes
  useEffect(() => {
    applyGameSnapshotRef.current = applyGameSnapshot;
  }, [applyGameSnapshot]);

  const fetchGame = useCallback(async () => {
    if (!gameId || isFetching) return;

    // Exponential backoff: prevent rapid retries
    const now = Date.now();
    const timeSinceLastFetch = now - lastFetchTimeRef.current;
    const minDelay = Math.min(
      1000 * Math.pow(2, fetchAttemptsRef.current),
      5000,
    ); // Max 5s - improved responsiveness

    if (timeSinceLastFetch < minDelay && fetchAttemptsRef.current > 0) {
      console.log(
        `Waiting ${minDelay - timeSinceLastFetch}ms before next fetch attempt`,
      );
      return;
    }

    // Stop retrying after max attempts
    if (fetchAttemptsRef.current >= MAX_FETCH_ATTEMPTS) {
      console.error("Max fetch attempts reached. Using cached data only.");
      setError("Unable to connect to server. Using cached game state.");

      // Try to load from cache as fallback
      const cached = gameStateCache.getState(gameId);
      if (cached) {
        applyGameSnapshot(cached.game as GameWithPlayers);
        setBoardState(cached.boardState);
        setCurrentTurn(cached.currentTurn);
        setMoveSequence(cached.moveSequence);
      }
      return;
    }

    setIsFetching(true);
    lastFetchTimeRef.current = now;
    fetchAttemptsRef.current += 1;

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
      const response = await fetch(`${baseUrl}/api/games/${gameId}`, {
        signal: AbortSignal.timeout(30000), // 30 second timeout - accommodates DB pool contention and rate limiting
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      const rawData = (result?.data ?? result) as GameWithPlayers;

      applyGameSnapshot(rawData);
      setError("");

      // Reset fetch attempts on success
      fetchAttemptsRef.current = 0;
    } catch (err) {
      console.error(
        `Error fetching game (attempt ${fetchAttemptsRef.current}/${MAX_FETCH_ATTEMPTS}):`,
        err,
      );

      const cached = gameStateCache.getState(gameId);
      if (cached) {
        console.log("Using cached game state due to fetch failure");
        applyGameSnapshot(cached.game as GameWithPlayers);
        setBoardState(cached.boardState);
        setCurrentTurn(cached.currentTurn);
        setMoveSequence(cached.moveSequence);
        setError(
          `Connection issue (attempt ${fetchAttemptsRef.current}/${MAX_FETCH_ATTEMPTS}). Using cached data.`,
        );
      } else {
        setError(
          `Failed to load game (attempt ${fetchAttemptsRef.current}/${MAX_FETCH_ATTEMPTS})`,
        );
      }
    } finally {
      setIsFetching(false);
    }
  }, [gameId, applyGameSnapshot, isFetching, MAX_FETCH_ATTEMPTS]);

  useEffect(() => {
    // Only fetch on mount and when gameId changes
    // fetchGame is intentionally NOT in dependencies to prevent infinite retry loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
    fetchGame();
  }, [gameId]);

  // Reset fetch attempts when socket reconnects successfully
  useEffect(() => {
    if (isConnected && fetchAttemptsRef.current > 0) {
      console.log(
        `Socket reconnected, resetting fetch attempts (was ${fetchAttemptsRef.current})`,
      );
      fetchAttemptsRef.current = 0;
      lastFetchTimeRef.current = 0;
      setError(""); // Clear any error messages
      // Trigger immediate fetch on reconnection to sync game state
      // eslint-disable-next-line react-hooks/exhaustive-deps
      fetchGame();
    }
  }, [isConnected]);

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

  // Update socket ref when socket changes
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    const currentSocket = socketRef.current;
    if (!currentSocket || !isConnected) {
      hasJoinedGameRef.current = false;
      return;
    }

    // Only emit join_game once per connection session
    if (!hasJoinedGameRef.current) {
      console.log(`🎮 Joining game: ${gameId}`);
      currentSocket.emit("join_game", { game_id: gameId });
      hasJoinedGameRef.current = true;
    }

    const mergeWithSnapshot = (incoming: Game) => {
      const current = gameRef.current;
      const incomingWithExtras = incoming as GameWithPlayers;
      const snapshot: GameWithPlayers = {
        ...incomingWithExtras,
        player1_wallet_address:
          incomingWithExtras.player1_wallet_address ??
          current?.player1_wallet_address ??
          null,
        player2_wallet_address:
          incomingWithExtras.player2_wallet_address ??
          current?.player2_wallet_address ??
          null,
        player1_farcaster_id:
          incomingWithExtras.player1_farcaster_id ??
          current?.player1_farcaster_id ??
          null,
        player2_farcaster_id:
          incomingWithExtras.player2_farcaster_id ??
          current?.player2_farcaster_id ??
          null,
        turn_time_limit_seconds:
          incomingWithExtras.turn_time_limit_seconds ??
          current?.turn_time_limit_seconds ??
          null,
        turn_time_remaining_seconds:
          incomingWithExtras.turn_time_remaining_seconds ??
          current?.turn_time_remaining_seconds ??
          null,
      };

      // Use ref to avoid dependency on applyGameSnapshot
      applyGameSnapshotRef.current?.(snapshot);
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
      console.log(`🎯 Move made by ${moveData.player_color}:`, moveData.move);

      // PERFORMANCE: Track move latency
      if (moveStartTimeRef.current > 0) {
        const latency = Date.now() - moveStartTimeRef.current;
        performanceMonitor.trackMoveLatency(
          moveStartTimeRef.current,
          Date.now(),
        );
        moveStartTimeRef.current = 0;
      }

      if (moveData.board_state_after) {
        setBoardState(moveData.board_state_after as BoardState);
        setGame((prev) =>
          prev
            ? {
                ...prev,
                board_state: moveData.board_state_after as BoardState,
                current_turn:
                  moveData.player_color === PlayerColor.RED
                    ? PlayerColor.BLACK
                    : PlayerColor.RED,
              }
            : prev,
        );
        if (gameRef.current) {
          gameRef.current = {
            ...gameRef.current,
            board_state: moveData.board_state_after as BoardState,
            current_turn:
              moveData.player_color === PlayerColor.RED
                ? PlayerColor.BLACK
                : PlayerColor.RED,
          };
        }
      }
      setCurrentTurn(
        moveData.player_color === PlayerColor.RED
          ? PlayerColor.BLACK
          : PlayerColor.RED,
      );
      setMoveSequence((prev) => prev + 1);

      // Track the last move so both players can see which piece was moved
      setLastMove(moveData.move);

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

    const handleDrawOffered = (data: {
      game_id: string;
      offered_by: string;
    }) => {
      setDrawOfferedBy(data.offered_by);
      console.log(`Draw offered by ${data.offered_by}`);
    };

    const handleDrawAccepted = (incoming: Game) => {
      mergeWithSnapshot(incoming);
      setGameStatus(GameStatus.COMPLETED);
      setWinner(null); // null winner indicates draw
      setDrawOfferedBy(null);
    };

    const handleDrawDeclined = (data: { game_id: string }) => {
      setDrawOfferedBy(null);
      console.log(`Draw offer declined`);
    };

    const handleSocketError = (err: any) => {
      console.error("Socket error:", err);
      setError(err.message || "An error occurred");
    };

    const handlePlayerDisconnected = (playerId: string) => {
      console.log(`🔴 Opponent disconnected: ${playerId}`);
      setOpponentConnected(false);
      // Don't show error - disconnection is expected and player might reconnect
    };

    const handlePlayerReconnected = (playerId: string) => {
      console.log(`🟢 Opponent reconnected: ${playerId}`);
      setOpponentConnected(true);
      setError(""); // Clear any connection errors
    };

    const handleChatMessage = (message: ChatMessage) => {
      console.log(`💬 Chat message received:`, message);
      setChatMessages((prev) => [...prev, message]);
      // Increment unread count if chat is closed
      if (!isChatOpen) {
        setUnreadChatCount((prev) => prev + 1);
      }
    };

    const handleRematchRequested = (data: {
      game_id: string;
      requested_by: string;
      rule_type: string;
      stake: string;
    }) => {
      console.log(`🔄 Rematch requested by ${data.requested_by}`);
      setRematchRequestedBy(data.requested_by);
    };

    const handleRematchAccepted = (newGame: Game) => {
      console.log(`✅ Rematch accepted, new game: ${newGame.id}`);
      setRematchRequestedBy(null);
      // Navigate to new game
      if (onGameCreated) {
        onGameCreated(newGame.id);
      }
    };

    const handleRematchDeclined = (data: { game_id: string }) => {
      console.log(`❌ Rematch declined`);
      setRematchRequestedBy(null);
      setError("Opponent declined the rematch request");
    };

    // Define event-handler mapping
    const eventHandlers: Record<string, (...args: any[]) => void> = {
      game_joined: handleGameJoined,
      game_matched: handleGameMatched,
      game_started: handleGameStarted,
      move_made: handleMoveMade,
      invalid_move: handleInvalidMove,
      game_ended: handleGameEnded,
      game_paused: handleGamePaused,
      game_resumed: handleGameResumed,
      draw_offered: handleDrawOffered,
      draw_accepted: handleDrawAccepted,
      draw_declined: handleDrawDeclined,
      rematch_requested: handleRematchRequested,
      rematch_accepted: handleRematchAccepted,
      rematch_declined: handleRematchDeclined,
      player_disconnected: handlePlayerDisconnected,
      player_reconnected: handlePlayerReconnected,
      chat_message: handleChatMessage,
      error: handleSocketError,
    };

    // Remove existing listeners first to prevent duplicates during rapid reconnection
    Object.entries(eventHandlers).forEach(([event, handler]) => {
      currentSocket.off(event as any, handler);
    });

    // Add fresh listeners
    Object.entries(eventHandlers).forEach(([event, handler]) => {
      currentSocket.on(event as any, handler);
    });

    return () => {
      // Only emit leave_game if we actually joined
      if (hasJoinedGameRef.current && currentSocket.connected) {
        console.log(`🚪 Leaving game: ${gameId}`);
        currentSocket.emit("leave_game", { game_id: gameId });
      }
      // Clean up all listeners
      Object.entries(eventHandlers).forEach(([event, handler]) => {
        currentSocket.off(event as any, handler);
      });
      hasJoinedGameRef.current = false;
    };
  }, [isConnected, gameId]); // Removed socket and applyGameSnapshot from dependencies to prevent reconnection loop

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

      // PERFORMANCE: Start tracking move latency
      moveStartTimeRef.current = Date.now();

      socket.emit("make_move", {
        game_id: gameId,
        move,
      });

      return true;
    },
    [socket, isConnected, playerColor, pendingMove, gameId],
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

  const handleOfferDraw = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("offer_draw", { game_id: gameId });
  }, [socket, isConnected, gameId]);

  const handleAcceptDraw = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("accept_draw", { game_id: gameId });
  }, [socket, isConnected, gameId]);

  const handleDeclineDraw = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("decline_draw", { game_id: gameId });
  }, [socket, isConnected, gameId]);

  const handleExitMatch = () => {
    // For competitive games in active play, show forfeit warning
    if (
      game &&
      game.game_mode === GameMode.COMPETITIVE &&
      gameStatus === GameStatus.PLAYING
    ) {
      setShowForfeitDialog(true);
      return;
    }

    // For other cases (practice, completed games, etc.), exit normally
    if (socket) {
      socket.emit("leave_game", { game_id: gameId });
    }
    onBack();
  };

  const handleConfirmForfeit = () => {
    if (!socket || !isConnected) {
      setError("Cannot forfeit: not connected to server");
      setShowForfeitDialog(false);
      return;
    }

    // Emit forfeit event - server will broadcast game_ended to all players
    socket.emit("forfeit_game", { game_id: gameId });

    // Close the dialog - the game_ended event will show the end game modal
    setShowForfeitDialog(false);
  };

  const handleCancelForfeit = () => {
    setShowForfeitDialog(false);
  };

  const handleSendChatMessage = (message: string) => {
    if (!socket || !isConnected) {
      console.error("Cannot send chat message: not connected");
      return;
    }

    socket.emit("chat_message", {
      game_id: gameId,
      message: message,
    });
  };

  const handleReplay = useCallback(() => {
    if (!socket || !isConnected) {
      setError(
        "Not connected to server. Please check your connection and try again.",
      );
      return;
    }

    if (!game) {
      setError("Game data not available");
      return;
    }

    // Prevent multiple simultaneous replay attempts
    if (pendingMove) {
      return;
    }

    const isPracticeMode = game.game_mode === GameMode.FREE_PLAY;
    const isCompletedCompetitiveGame =
      game.game_mode === GameMode.COMPETITIVE &&
      gameStatus === GameStatus.COMPLETED;

    if (isCompletedCompetitiveGame) {
      // For completed competitive games: request rematch with same opponent
      console.log("🎮 Requesting rematch with same opponent");
      socket.emit("request_rematch", { game_id: gameId });
      // The rematch_requested event will show UI to opponent
      // We'll show "waiting for opponent" state
      setRematchRequestedBy(address || null);
    } else if (isPracticeMode) {
      // For practice mode: restart with same rule type and AI difficulty
      const handleNewGameCreated = (newGame: Game) => {
        if (timeoutId) clearTimeout(timeoutId);
        if (socket) {
          socket.emit("leave_game", { game_id: gameId });
        }
        if (onGameCreated) {
          onGameCreated(newGame.id);
        } else {
          console.warn(
            "No onGameCreated callback provided, returning to lobby",
          );
          onBack();
        }
      };

      const handleReplayError = (err: any) => {
        if (timeoutId) clearTimeout(timeoutId);
        setError(
          err.message || "Failed to create replay game. Please try again.",
        );
        console.error("Replay error:", err);
      };

      const cleanupListeners = () => {
        socket.off("game_created", handleNewGameCreated);
        socket.off("error", handleReplayError);
      };

      socket.once("game_created", handleNewGameCreated);
      socket.once("error", handleReplayError);

      const timeoutId = setTimeout(() => {
        cleanupListeners();
        setError(
          "Server took too long to respond. Please try again or check your connection.",
        );
        console.error("Replay timeout: no response from server");
      }, 30000); // 30 second timeout - accommodates DB pool contention and rate limiting

      console.log("🎮 Restarting practice game with params:", {
        rule_type: game.rule_type,
        stake: "0",
        matchmaking_type: MatchmakingType.AUTO,
        game_mode: GameMode.FREE_PLAY,
        ai_difficulty: game.ai_difficulty || undefined,
      });

      socket.emit("create_game", {
        rule_type: game.rule_type,
        stake: "0",
        matchmaking_type: MatchmakingType.AUTO,
        game_mode: GameMode.FREE_PLAY,
        ai_difficulty: game.ai_difficulty || undefined,
      });
    }
  }, [
    socket,
    isConnected,
    game,
    gameId,
    gameStatus,
    address,
    onGameCreated,
    onBack,
    pendingMove,
  ]);

  // Track active competitive game state for navigation protection
  useEffect(() => {
    if (!onCompetitiveGameStateChange) return;

    const isActiveCompetitiveGame =
      game &&
      game.game_mode === GameMode.COMPETITIVE &&
      gameStatus === GameStatus.PLAYING;

    onCompetitiveGameStateChange(!!isActiveCompetitiveGame);

    // Cleanup: clear active state when component unmounts or game ends
    return () => {
      if (gameStatus !== GameStatus.PLAYING) {
        onCompetitiveGameStateChange(false);
      }
    };
  }, [game, gameStatus, onCompetitiveGameStateChange]);

  const handleAcceptRematch = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("accept_rematch", { game_id: gameId });
    setRematchRequestedBy(null);
  }, [socket, isConnected, gameId]);

  const handleDeclineRematch = useCallback(() => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    socket.emit("decline_rematch", { game_id: gameId });
    setRematchRequestedBy(null);
  }, [socket, isConnected, gameId]);

  // PERFORMANCE: Memoize expensive computations to avoid recalculating on every render
  const gameData = useMemo(() => {
    if (!game || !boardState || !playerColor) return null;

    const isMyTurn = currentTurn === playerColor;
    const playerUserId =
      playerColor === PlayerColor.RED ? game.player1_id : game.player2_id;
    const didIWin = playerUserId ? winner === playerUserId : false;
    const isRedPlayer = playerColor === PlayerColor.RED;
    const isFreePlay = game.game_mode === GameMode.FREE_PLAY;
    const isAIOpponent = isFreePlay && playerColor === PlayerColor.RED;
    const myColorLabel = isRedPlayer ? "Red" : "Blue";
    const rawStake = Number(game.stake);
    const prizeAmount = Number.isFinite(rawStake)
      ? (rawStake * 2 * 0.995) / 1_000_000
      : 0;

    const turnIndicatorText =
      gameStatus === GameStatus.COMPLETED
        ? winner === null
          ? "Match complete — Draw"
          : didIWin
            ? "Match complete — You won!"
            : "Match complete — Opponent takes it"
        : isMyTurn
          ? `Your move (${myColorLabel})`
          : isAIOpponent && gameStatus === GameStatus.PLAYING
            ? "AI is planning its move"
            : "Opponent's move";

    return {
      isMyTurn,
      playerUserId,
      didIWin,
      isRedPlayer,
      isFreePlay,
      isAIOpponent,
      myColorLabel,
      prizeAmount,
      turnIndicatorText,
    };
  }, [game, boardState, playerColor, currentTurn, winner, gameStatus]);

  if (!gameData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[color:var(--bg-primary)] px-4">
        <div className="w-full max-w-sm rounded-3xl border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_25px_60px_rgba(0,0,0,0.15)]">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-[color:var(--primary)]" />
            <div className="space-y-1">
              <p className="text-xl font-semibold text-[color:var(--text-primary)]">
                Loading match
              </p>
              <p className="text-sm text-[color:var(--text-muted)]">
                Fetching the latest board state…
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const {
    isMyTurn,
    playerUserId,
    didIWin,
    isRedPlayer,
    isFreePlay,
    isAIOpponent,
    myColorLabel,
    prizeAmount,
    turnIndicatorText,
  } = gameData;

  return (
    <div className="min-h-screen bg-[color:var(--bg-primary)] pb-20 md:pb-20">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3 px-2 py-4 md:px-4 md:gap-6 md:justify-center md:min-h-[calc(100vh-10rem)]">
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

        {!isFreePlay &&
          !opponentConnected &&
          gameStatus === GameStatus.PLAYING && (
            <div className="w-full max-w-2xl rounded-2xl border border-[color:var(--muted)]/40 bg-[color:var(--card)] px-4 py-3 text-sm font-medium text-[color:var(--text-muted)]">
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4" />
                <span>Opponent disconnected — waiting for reconnection…</span>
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
                  : isAIOpponent &&
                      !isMyTurn &&
                      gameStatus === GameStatus.PLAYING
                    ? "border-[color:var(--secondary)]/50 bg-[color:var(--secondary)]/20 text-[color:var(--secondary)] animate-pulse shadow-[color:var(--secondary)]/30"
                    : "border-[color:var(--border)] bg-[color:var(--muted)]/30 text-[color:var(--muted-foreground)]",
            )}
            disabled
            title={turnIndicatorText}
          >
            {gameStatus === GameStatus.PAUSED
              ? "Game Paused"
              : gameStatus === GameStatus.COMPLETED
                ? winner === null
                  ? "Draw"
                  : didIWin
                    ? "Victory"
                    : "Defeated"
                : isMyTurn
                  ? `Your Turn (${myColorLabel})`
                  : isAIOpponent && gameStatus === GameStatus.PLAYING
                    ? "AI Thinking"
                    : `Opponent's Turn`}
          </button>

          {/* Replay button - only show for practice mode or completed competitive games */}
          {(isFreePlay || gameStatus === GameStatus.COMPLETED) && (
            <Button
              type="button"
              variant="ghost"
              className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--primary)] shadow-lg transition hover:bg-[color:var(--primary)]/10 min-w-[160px]"
              onClick={handleReplay}
              title={
                isFreePlay ? "Restart practice" : "Replay with same settings"
              }
              aria-label={isFreePlay ? "Restart practice" : "Replay match"}
            >
              <RotateCcw className="h-5 w-5" />
              <span>Replay</span>
            </Button>
          )}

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

          {/* Draw Offer UI - Only for competitive mode */}
          {game &&
            game.game_mode !== GameMode.FREE_PLAY &&
            gameStatus === GameStatus.PLAYING && (
              <>
                {drawOfferedBy &&
                drawOfferedBy !== game.player1_id &&
                drawOfferedBy !== game.player2_id ? null : drawOfferedBy &&
                  drawOfferedBy !== address ? (
                  // Opponent offered draw - show accept/decline
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--success)] bg-[color:var(--success)]/10 px-6 py-4 text-sm font-semibold text-[color:var(--success)] shadow-lg transition hover:bg-[color:var(--success)]/20"
                      onClick={handleAcceptDraw}
                      title="Accept draw offer"
                      aria-label="Accept draw offer"
                    >
                      <Check className="h-5 w-5" />
                      <span>Accept Draw</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--destructive)] bg-[color:var(--destructive)]/10 px-6 py-4 text-sm font-semibold text-[color:var(--destructive)] shadow-lg transition hover:bg-[color:var(--destructive)]/20"
                      onClick={handleDeclineDraw}
                      title="Decline draw offer"
                      aria-label="Decline draw offer"
                    >
                      <X className="h-5 w-5" />
                      <span>Decline</span>
                    </Button>
                  </div>
                ) : drawOfferedBy ? (
                  // You offered draw - waiting for response
                  <div className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--muted)] bg-[color:var(--muted)]/20 px-6 py-4 text-sm font-semibold text-[color:var(--muted-foreground)] shadow-lg min-w-[160px]">
                    <Equal className="h-5 w-5" />
                    <span>Draw Offered</span>
                  </div>
                ) : (
                  // No draw offer - show offer button
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-6 py-4 text-sm font-semibold text-[color:var(--text-secondary)] shadow-lg transition hover:bg-[color:var(--muted)]/20 min-w-[160px]"
                    onClick={handleOfferDraw}
                    title="Offer draw"
                    aria-label="Offer draw"
                  >
                    <Equal className="h-5 w-5" />
                    <span>Offer Draw</span>
                  </Button>
                )}
              </>
            )}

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

        {/* Mobile: Turn indicator and replay button at top */}
        <div className="w-full max-w-2xl md:hidden flex gap-3">
          <button
            type="button"
            className={cn(
              "flex-1 rounded-2xl px-6 py-4 text-center text-sm font-semibold uppercase tracking-wider transition-all",
              "border shadow-lg",
              gameStatus === GameStatus.PAUSED
                ? "border-[color:var(--warning)]/50 bg-[color:var(--warning)]/20 text-[color:var(--warning)]"
                : isMyTurn && gameStatus === GameStatus.PLAYING
                  ? "border-[color:var(--primary)]/50 bg-[color:var(--primary)]/20 text-[color:var(--primary)] animate-pulse shadow-[color:var(--primary)]/30"
                  : isAIOpponent &&
                      !isMyTurn &&
                      gameStatus === GameStatus.PLAYING
                    ? "border-[color:var(--secondary)]/50 bg-[color:var(--secondary)]/20 text-[color:var(--secondary)] animate-pulse shadow-[color:var(--secondary)]/30"
                    : "border-[color:var(--border)] bg-[color:var(--muted)]/30 text-[color:var(--muted-foreground)]",
            )}
            disabled
            title={turnIndicatorText}
          >
            {gameStatus === GameStatus.PAUSED
              ? "Game Paused"
              : gameStatus === GameStatus.COMPLETED
                ? winner === null
                  ? "Draw"
                  : didIWin
                    ? "Victory"
                    : "Defeated"
                : isMyTurn
                  ? `Your Turn (${myColorLabel})`
                  : isAIOpponent && gameStatus === GameStatus.PLAYING
                    ? "AI Thinking"
                    : `Opponent's Turn`}
          </button>

          {/* Replay button - only show for practice mode or completed competitive games */}
          {(isFreePlay || gameStatus === GameStatus.COMPLETED) && (
            <Button
              type="button"
              variant="ghost"
              className="flex items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-4 text-sm font-semibold text-[color:var(--primary)] shadow-lg transition hover:bg-[color:var(--primary)]/10"
              onClick={handleReplay}
              title={
                isFreePlay ? "Restart practice" : "Replay with same settings"
              }
              aria-label={isFreePlay ? "Restart practice" : "Replay match"}
            >
              <RotateCcw className="h-5 w-5" />
            </Button>
          )}
        </div>

        {/* Game board container with chat button */}
        <div className="relative w-full max-w-[min(96vw,512px)] md:max-w-2xl overflow-visible">
          <div className="rounded-2xl md:rounded-3xl border border-[color:var(--card-border)]/40 bg-[color:var(--card)] p-1 md:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.12)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
            {boardState &&
              game &&
              currentTurn &&
              playerColor &&
              (isChessGame ? (
                <ChessBoard
                  boardState={boardState as ChessBoardState}
                  currentTurn={currentTurn}
                  playerColor={playerColor}
                  disabled={
                    gameStatus === GameStatus.PAUSED ||
                    !isMyTurn ||
                    gameStatus !== GameStatus.PLAYING ||
                    Boolean(pendingMove)
                  }
                  pendingMove={pendingMove}
                  lastMove={lastMove}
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
              ) : (
                <CheckersBoard
                  boardState={boardState as BoardState}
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
                  lastMove={lastMove}
                  activeCapturePosition={activeCapturePosition}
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
              ))}
          </div>

          {/* Chat Toggle Button - Positioned below mobile control buttons */}
          {game &&
            game.game_mode === GameMode.COMPETITIVE &&
            address &&
            !isChatOpen && (
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  "absolute z-40 flex items-center justify-center rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] shadow-lg transition hover:bg-[color:var(--primary)]/10",
                  "bottom-[-180px] right-4",
                  "h-12 w-12 md:h-auto md:w-auto md:px-6 md:py-4 md:gap-2 md:bottom-[-60px] md:right-0",
                )}
                onClick={() => {
                  setIsChatOpen(true);
                  setUnreadChatCount(0);
                }}
                title="Open chat"
                aria-label="Open chat"
              >
                <MessageCircle className="h-5 w-5 text-[color:var(--primary)]" />
                <span className="hidden md:inline text-sm font-semibold text-[color:var(--primary)]">
                  Chat
                </span>
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs font-bold text-white shadow-lg animate-pulse">
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </span>
                )}
              </Button>
            )}
        </div>

        {/* Mobile: Control buttons at bottom - reorganized for better fit */}
        <div className="w-full max-w-2xl md:hidden space-y-3">
          {/* Row 1: Pause/Resume and Exit buttons */}
          <div className="flex gap-3">
            {gameStatus === GameStatus.PAUSED ? (
              <Button
                type="button"
                variant="ghost"
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-3 text-sm font-semibold text-[color:var(--success)] shadow-lg transition hover:bg-[color:var(--success)]/10"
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
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-3 text-sm font-semibold text-[color:var(--warning)] shadow-lg transition hover:bg-[color:var(--warning)]/10"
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
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-3 text-sm font-semibold text-[color:var(--destructive)] shadow-lg transition hover:bg-[color:var(--destructive)]/10"
              onClick={handleExitMatch}
              title="Leave game"
              aria-label="Leave game"
            >
              <DoorOpen className="h-5 w-5" />
              <span>Exit</span>
            </Button>
          </div>

          {/* Row 2: Draw Offer UI - Only for competitive mode */}
          {game &&
            game.game_mode !== GameMode.FREE_PLAY &&
            gameStatus === GameStatus.PLAYING && (
              <div className="flex gap-3">
                {drawOfferedBy &&
                drawOfferedBy !== game.player1_id &&
                drawOfferedBy !== game.player2_id ? null : drawOfferedBy &&
                  drawOfferedBy !== address ? (
                  // Opponent offered draw - show accept/decline
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--success)] bg-[color:var(--success)]/10 px-4 py-3 text-sm font-semibold text-[color:var(--success)] shadow-lg transition hover:bg-[color:var(--success)]/20"
                      onClick={handleAcceptDraw}
                      title="Accept draw offer"
                      aria-label="Accept draw offer"
                    >
                      <Check className="h-5 w-5" />
                      <span>Accept</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--destructive)] bg-[color:var(--destructive)]/10 px-4 py-3 text-sm font-semibold text-[color:var(--destructive)] shadow-lg transition hover:bg-[color:var(--destructive)]/20"
                      onClick={handleDeclineDraw}
                      title="Decline draw offer"
                      aria-label="Decline draw offer"
                    >
                      <X className="h-5 w-5" />
                      <span>Decline</span>
                    </Button>
                  </>
                ) : drawOfferedBy ? (
                  // You offered draw - waiting for response
                  <div className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--muted)] bg-[color:var(--muted)]/20 px-4 py-3 text-sm font-semibold text-[color:var(--muted-foreground)] shadow-lg">
                    <Equal className="h-5 w-5" />
                    <span>Draw Offered</span>
                  </div>
                ) : (
                  // No draw offer - show offer button
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] px-4 py-3 text-sm font-semibold text-[color:var(--text-secondary)] shadow-lg transition hover:bg-[color:var(--muted)]/20"
                    onClick={handleOfferDraw}
                    title="Offer draw"
                    aria-label="Offer draw"
                  >
                    <Equal className="h-5 w-5" />
                    <span>Draw</span>
                  </Button>
                )}
              </div>
            )}
        </div>
      </div>

      {gameStatus === GameStatus.COMPLETED && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[32px] border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--text-primary)]">
                {winner === null ? (
                  <Equal className="h-7 w-7 text-[color:var(--text-secondary)]" />
                ) : didIWin ? (
                  <Trophy className="h-7 w-7 text-[color:var(--warning)]" />
                ) : (
                  <Crown className="h-7 w-7 text-[color:var(--primary)]" />
                )}
                <span>
                  {winner === null ? "Draw" : didIWin ? "Victory" : "Good Game"}
                </span>
              </div>
              <p className="text-sm text-[color:var(--text-secondary)]">
                {winner === null
                  ? isFreePlay
                    ? "The game ended in a draw."
                    : "Game ended in a draw. Stakes returned to both players."
                  : didIWin
                    ? isFreePlay
                      ? "You outplayed your opponent."
                      : `You won ${prizeAmount.toFixed(2)} USDC!`
                    : isFreePlay
                      ? "Practice makes perfect—try another match."
                      : "Your opponent takes the prize this time."}
              </p>

              {/* Settlement Button for Competitive Games */}
              {!isFreePlay && game?.contract_game_id && (
                <div className="py-2">
                  <SettlementButton
                    gameId={game.contract_game_id}
                    winner={
                      winner === null
                        ? "draw"
                        : didIWin
                          ? playerColor === PlayerColor.RED
                            ? "host"
                            : "opponent"
                          : playerColor === PlayerColor.RED
                            ? "opponent"
                            : "host"
                    }
                    isWinner={didIWin}
                    onSuccess={() => {
                      console.log("Game settled successfully!");
                    }}
                  />
                </div>
              )}

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1 rounded-3xl py-4 text-base font-semibold"
                  onClick={handleReplay}
                >
                  <RotateCcw className="h-5 w-5 mr-2" />
                  {isFreePlay ? "Restart" : "Replay"}
                </Button>
                <Button
                  className="flex-1 rounded-3xl py-4 text-base font-semibold"
                  onClick={handleExitMatch}
                >
                  Lobby
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Forfeit Confirmation Dialog */}
      {showForfeitDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[32px] border border-[color:var(--destructive)]/40 bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--destructive)]">
                <AlertCircle className="h-7 w-7" />
                <span>Forfeit Game?</span>
              </div>
              <p className="text-sm text-[color:var(--text-secondary)]">
                Exiting this competitive game will result in an automatic
                forfeit. Your opponent will be declared the winner and will
                receive your stake.
              </p>
              <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                Are you sure you want to forfeit?
              </p>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1 rounded-3xl py-4 text-base font-semibold"
                  onClick={handleCancelForfeit}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1 rounded-3xl py-4 text-base font-semibold"
                  onClick={handleConfirmForfeit}
                >
                  Forfeit Game
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rematch Request Dialog */}
      {rematchRequestedBy &&
        rematchRequestedBy !== address &&
        gameStatus === GameStatus.COMPLETED && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-[32px] border border-[color:var(--primary)]/40 bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--primary)]">
                  <RotateCcw className="h-7 w-7" />
                  <span>Rematch Request</span>
                </div>
                <p className="text-sm text-[color:var(--text-secondary)]">
                  Your opponent wants a rematch with the same rules and stake.
                  Do you accept?
                </p>
                {game && (
                  <div className="rounded-2xl bg-[color:var(--muted)]/30 p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[color:var(--text-muted)]">
                        Rule Type:
                      </span>
                      <span className="font-semibold text-[color:var(--text-primary)] uppercase">
                        {game.rule_type}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[color:var(--text-muted)]">
                        Stake:
                      </span>
                      <span className="font-semibold text-[color:var(--text-primary)]">
                        ${(Number(game.stake) / 1_000_000).toFixed(2)} USDC
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    className="flex-1 rounded-3xl py-4 text-base font-semibold"
                    onClick={handleDeclineRematch}
                  >
                    Decline
                  </Button>
                  <Button
                    className="flex-1 rounded-3xl py-4 text-base font-semibold"
                    onClick={handleAcceptRematch}
                  >
                    Accept Rematch
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Waiting for Rematch Response */}
      {rematchRequestedBy &&
        rematchRequestedBy === address &&
        gameStatus === GameStatus.COMPLETED && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-[32px] border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--text-primary)]">
                  <Loader2 className="h-7 w-7 animate-spin text-[color:var(--primary)]" />
                  <span>Waiting for Opponent</span>
                </div>
                <p className="text-sm text-[color:var(--text-secondary)]">
                  Rematch request sent. Waiting for your opponent to accept...
                </p>
                <Button
                  variant="outline"
                  className="w-full rounded-3xl py-4 text-base font-semibold"
                  onClick={() => {
                    setRematchRequestedBy(null);
                    handleExitMatch();
                  }}
                >
                  Cancel & Return to Lobby
                </Button>
              </div>
            </div>
          </div>
        )}

      {/* Chat Panel - Only for competitive mode */}
      {game && game.game_mode === GameMode.COMPETITIVE && address && (
        <ChatPanel
          gameId={gameId}
          currentUserId={address}
          isOpen={isChatOpen}
          onToggle={() => {
            setIsChatOpen(!isChatOpen);
            // Reset unread count when opening chat
            if (!isChatOpen) {
              setUnreadChatCount(0);
            }
          }}
          messages={chatMessages}
          onSendMessage={handleSendChatMessage}
          unreadCount={unreadChatCount}
        />
      )}
    </div>
  );
}
