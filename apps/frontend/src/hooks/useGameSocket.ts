"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BoardState,
  ChessBoardState,
  Game,
  GameMode,
  GameStatus,
  Move,
  MoveData,
  PlayerColor,
  Position,
} from "@playmate/shared-types";
import { gameStateCache } from "@/lib/gameStateCache";
import { performanceMonitor } from "@/lib/performanceMonitor";
import { useExistingSocket } from "@/lib/useSocket";

export type GameWithPlayers = Game & {
  player1_wallet_address?: string | null;
  player2_wallet_address?: string | null;
  player1_farcaster_id?: string | null;
  player2_farcaster_id?: string | null;
  turn_time_limit_seconds?: number | null;
  turn_time_remaining_seconds?: number | null;
};

interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  message: string;
  timestamp: number;
}

export function useGameSocket(gameId: string) {
  const { socket, isConnected } = useExistingSocket();
  const [game, setGame] = useState<GameWithPlayers | null>(null);
  const [boardState, setBoardState] = useState<BoardState | ChessBoardState | null>(null);
  const [currentTurn, setCurrentTurn] = useState<PlayerColor | null>(null);
  const [gameStatus, setGameStatus] = useState<GameStatus>(GameStatus.WAITING);
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [moveSequence, setMoveSequence] = useState<number>(0);
  const [drawOfferedBy, setDrawOfferedBy] = useState<string | null>(null);
  const [opponentConnected, setOpponentConnected] = useState<boolean>(true);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [activeCapturePosition, setActiveCapturePosition] = useState<Position | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [rematchRequestedBy, setRematchRequestedBy] = useState<string | null>(null);
  const [isNewGameCreated, setIsNewGameCreated] = useState<string | null>(null);

  const gameRef = useRef<GameWithPlayers | null>(null);
  const moveStartTimeRef = useRef<number>(0);
  const hasJoinedGameRef = useRef(false);
  // Optimistic move state: stores the pending move and pre-move board state for rollback
  const preMoveStateRef = useRef<{ boardState: BoardState | ChessBoardState; currentTurn: PlayerColor } | null>(null);
  const optimisticMoveRef = useRef<Move | null>(null);

  const applyGameSnapshot = useCallback((snapshot: GameWithPlayers) => {
    setGame((prev) => {
      const merged: GameWithPlayers = {
        ...(prev ?? {}),
        ...snapshot,
        player1_wallet_address: snapshot.player1_wallet_address ?? prev?.player1_wallet_address ?? null,
        player2_wallet_address: snapshot.player2_wallet_address ?? prev?.player2_wallet_address ?? null,
        player1_farcaster_id: snapshot.player1_farcaster_id ?? prev?.player1_farcaster_id ?? null,
        player2_farcaster_id: snapshot.player2_farcaster_id ?? prev?.player2_farcaster_id ?? null,
      };
      gameRef.current = merged;
      return merged;
    });

    if (snapshot.board_state) setBoardState(snapshot.board_state as BoardState);
    if (snapshot.current_turn) setCurrentTurn(snapshot.current_turn as PlayerColor);
    if (snapshot.status) setGameStatus(snapshot.status as GameStatus);
    setWinner(snapshot.winner_id || null);
    setActiveCapturePosition(snapshot.active_capture_position || null);

    if (snapshot.board_state && snapshot.current_turn) {
      gameStateCache.saveState(snapshot.id, {
        game: snapshot,
        boardState: snapshot.board_state as BoardState,
        currentTurn: snapshot.current_turn as PlayerColor,
        lastUpdated: Date.now(),
        moveSequence: 0, // Simplified
      });
    }
  }, []);

  useEffect(() => {
    if (!socket || !isConnected) {
      hasJoinedGameRef.current = false;
      return;
    }

    if (!hasJoinedGameRef.current) {
      socket.emit("join_game", { game_id: gameId });
      hasJoinedGameRef.current = true;
    }

    const handlers = {
      game_joined: (incoming: Game) => applyGameSnapshot(incoming as GameWithPlayers),
      game_matched: (incoming: Game) => applyGameSnapshot(incoming as GameWithPlayers),
      game_started: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setGameStatus(GameStatus.PLAYING);
      },
      move_made: (moveData: MoveData) => {
        if (moveStartTimeRef.current > 0) {
          performanceMonitor.trackMoveLatency(moveStartTimeRef.current, Date.now());
          moveStartTimeRef.current = 0;
        }
        const isOurOptimisticMove = optimisticMoveRef.current !== null &&
          optimisticMoveRef.current.from?.row === moveData.move?.from?.row &&
          optimisticMoveRef.current.from?.col === moveData.move?.from?.col &&
          optimisticMoveRef.current.to?.row === moveData.move?.to?.row &&
          optimisticMoveRef.current.to?.col === moveData.move?.to?.col;

        if (isOurOptimisticMove) {
          // Board already updated optimistically; apply authoritative state for accuracy
          // (handles activeCapturePosition and other server-computed fields)
          optimisticMoveRef.current = null;
          preMoveStateRef.current = null;
        }
        // Always apply authoritative server state to stay in sync
        if (moveData.board_state_after) setBoardState(moveData.board_state_after as BoardState);
        setCurrentTurn(moveData.player_color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED);
        setLastMove(moveData.move);
        setMoveSequence(prev => prev + 1);
        if (moveData.active_capture_position !== undefined) setActiveCapturePosition(moveData.active_capture_position || null);
      },
      invalid_move: (reason: string) => {
        // Revert optimistic board update if there was one
        if (preMoveStateRef.current) {
          setBoardState(preMoveStateRef.current.boardState);
          setCurrentTurn(preMoveStateRef.current.currentTurn);
          preMoveStateRef.current = null;
          optimisticMoveRef.current = null;
        }
        setError(`Invalid move: ${reason}`);
      },
      game_ended: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setGameStatus(GameStatus.COMPLETED);
      },
      game_paused: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setGameStatus(GameStatus.PAUSED);
      },
      game_resumed: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setGameStatus(GameStatus.PLAYING);
      },
      draw_offered: (data: { offered_by: string }) => setDrawOfferedBy(data.offered_by),
      draw_accepted: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setGameStatus(GameStatus.COMPLETED);
        setWinner(null);
        setDrawOfferedBy(null);
      },
      draw_declined: () => setDrawOfferedBy(null),
      player_disconnected: () => setOpponentConnected(false),
      player_reconnected: () => setOpponentConnected(true),
      chat_message: (msg: ChatMessage) => setChatMessages(prev => [...prev, msg]),
      rematch_requested: (data: { requested_by: string }) => setRematchRequestedBy(data.requested_by),
      rematch_accepted: (newGame: Game) => {
        setRematchRequestedBy(null);
        setIsNewGameCreated(newGame.id);
      },
      rematch_declined: () => {
        setRematchRequestedBy(null);
        setError("Opponent declined the rematch request");
      },
      error: (err: any) => setError(err.message || "An error occurred"),
    };

    Object.entries(handlers).forEach(([evt, h]) => socket.on(evt as any, h));

    return () => {
      if (hasJoinedGameRef.current && socket.connected) {
        socket.emit("leave_game", { game_id: gameId });
      }
      Object.entries(handlers).forEach(([evt, h]) => socket.off(evt as any, h));
    };
  }, [socket, isConnected, gameId, applyGameSnapshot]);

  const emit = useCallback((event: string, data: any) => {
    if (!socket || !isConnected) {
      setError("Not connected to server");
      return;
    }
    if (event === "make_move") moveStartTimeRef.current = Date.now();
    socket.emit(event as any, data);
  }, [socket, isConnected]);

  const applyOptimisticMove = useCallback((move: Move, nextBoardState: BoardState | ChessBoardState, nextTurn: PlayerColor) => {
    // Save current state for rollback
    preMoveStateRef.current = {
      boardState: boardState!,
      currentTurn: currentTurn!,
    };
    optimisticMoveRef.current = move;
    setBoardState(nextBoardState);
    setCurrentTurn(nextTurn);
  }, [boardState, currentTurn]);

  return {
    game,
    boardState,
    currentTurn,
    gameStatus,
    winner,
    error,
    setError,
    moveSequence,
    drawOfferedBy,
    opponentConnected,
    lastMove,
    activeCapturePosition,
    chatMessages,
    rematchRequestedBy,
    setRematchRequestedBy,
    isNewGameCreated,
    setIsNewGameCreated,
    emit,
    applyGameSnapshot,
    applyOptimisticMove,
    isConnected,
  };
}
