"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BoardState,
  ChessBoardState,
  PokerBoardState,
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

  // Seed from localStorage cache for instant board render on mount.
  // Socket events and HTTP fallback overwrite this once they arrive —
  // game_joined with authoritative:true always wins over stale cache.
  const [game, setGame] = useState<GameWithPlayers | null>(() => {
    const cached = gameStateCache.getState(gameId);
    return (cached?.game as GameWithPlayers) ?? null;
  });

  // Batched move state — all 4 fields update together in one render cycle
  const [moveState, setMoveState] = useState<{
    boardState: BoardState | ChessBoardState | PokerBoardState | null;
    currentTurn: PlayerColor | null;
    lastMove: Move | null;
    moveSequence: number;
  }>(() => {
    const cached = gameStateCache.getState(gameId);
    if (cached) {
      return {
        boardState: cached.boardState,
        currentTurn: cached.currentTurn,
        lastMove: null,
        moveSequence: cached.moveSequence,
      };
    }
    return { boardState: null, currentTurn: null, lastMove: null, moveSequence: 0 };
  });

  // Batched snapshot state — fields that update together on game events
  const [snapshotState, setSnapshotState] = useState<{
    gameStatus: GameStatus;
    winner: string | null;
    activeCapturePosition: Position | null;
  }>(() => {
    const cached = gameStateCache.getState(gameId);
    return {
      gameStatus: (cached?.game?.status as GameStatus) ?? GameStatus.WAITING,
      winner: cached?.game?.winner_id ?? null,
      activeCapturePosition: null,
    };
  });

  const [error, setError] = useState<string>("");
  const [drawOfferedBy, setDrawOfferedBy] = useState<string | null>(null);
  const [opponentConnected, setOpponentConnected] = useState<boolean>(true);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [rematchRequestedBy, setRematchRequestedBy] = useState<string | null>(null);
  const [isNewGameCreated, setIsNewGameCreated] = useState<string | null>(null);

  const gameRef = useRef<GameWithPlayers | null>(null);
  const moveStartTimeRef = useRef<number>(0);
  const hasJoinedGameRef = useRef(false);
  // Stores state before an optimistic move so we can fully rollback on invalid_move
  const preMoveStateRef = useRef<{
    boardState: BoardState | ChessBoardState | PokerBoardState | null;
    currentTurn: PlayerColor | null;
    lastMove: Move | null;
    moveSequence: number;
  } | null>(null);
  // Stores activeCapturePosition before optimistic update for rollback
  const preMoveCapturePositionRef = useRef<Position | null>(null);

  const applyGameSnapshot = useCallback((snapshot: GameWithPlayers, options?: { authoritative?: boolean }) => {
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

    // Batch board/turn/sequence into one render.
    // Guard: once server-confirmed moves exist (moveSequence > 0), the live board is
    // authoritative. Don't overwrite with a potentially-stale snapshot — this prevents
    // reversion caused by socket reconnect game_started, HTTP fetch races, or the brief
    // window during free-play replay before the new GameRoom mounts.
    //
    // Exception: `authoritative` callers (explicit join_game reconnect) always win. After
    // a ping-timeout reconnect the client has likely missed the AI's move_made, so the
    // server snapshot is newer even though the client's moveSequence is > 0.
    setMoveState(prev => ({
      boardState: snapshot.board_state
        ? (prev.moveSequence === 0 || options?.authoritative ? (snapshot.board_state as BoardState) : prev.boardState)
        : prev.boardState,
      currentTurn: snapshot.current_turn
        ? (prev.moveSequence === 0 || options?.authoritative ? (snapshot.current_turn as PlayerColor) : prev.currentTurn)
        : prev.currentTurn,
      lastMove: prev.lastMove,
      moveSequence: prev.moveSequence,
    }));

    // Batch game status fields into one render
    setSnapshotState({
      gameStatus: (snapshot.status as GameStatus) ?? GameStatus.WAITING,
      winner: snapshot.winner_id || null,
      activeCapturePosition: snapshot.active_capture_position || null,
    });

    if (snapshot.board_state && snapshot.current_turn) {
      gameStateCache.saveState(snapshot.id, {
        game: snapshot,
        boardState: snapshot.board_state as BoardState,
        currentTurn: snapshot.current_turn as PlayerColor,
        lastUpdated: Date.now(),
        moveSequence: 0,
      });
    }
  }, []);

  // Apply a move client-side immediately for instant visual feedback.
  // Sets boardState, currentTurn, AND lastMove at T=0ms so the CSS last-move-from/to
  // highlights appear immediately on tap — eliminating the "shadow replay" that
  // previously occurred when the server confirm triggered those highlights 150ms later.
  // On invalid_move, all three fields roll back atomically.
  const applyOptimisticMove = useCallback((
    newBoardState: BoardState | ChessBoardState | PokerBoardState,
    nextTurn: PlayerColor,
    move: Move,
    capturePosition: Position | null = null,
  ) => {
    setMoveState(prev => {
      preMoveStateRef.current = prev;
      return { ...prev, boardState: newBoardState, currentTurn: nextTurn, lastMove: move };
    });
    // Optimistically update activeCapturePosition (relevant for checkers continuation captures)
    setSnapshotState(prev => {
      preMoveCapturePositionRef.current = prev.activeCapturePosition;
      return { ...prev, activeCapturePosition: capturePosition };
    });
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

    const onReconnect = () => {
      hasJoinedGameRef.current = false;
      if (socket.connected) {
        socket.emit("join_game", { game_id: gameId });
        hasJoinedGameRef.current = true;
      }
    };
    socket.on("connect", onReconnect);

    const handlers = {
      // Reconnect/explicit-join always trusts the server snapshot — otherwise a
      // client that missed a move_made during a ping-timeout disconnect stays
      // stuck on its pre-disconnect state and the game appears to freeze.
      game_joined: (incoming: Game) => applyGameSnapshot(incoming as GameWithPlayers, { authoritative: true }),
      game_matched: (incoming: Game) => applyGameSnapshot(incoming as GameWithPlayers),
      game_started: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setSnapshotState(prev => ({ ...prev, gameStatus: GameStatus.PLAYING }));
      },
      move_made: (moveData: MoveData) => {
        if (moveStartTimeRef.current > 0) {
          performanceMonitor.trackMoveLatency(moveStartTimeRef.current, Date.now());
          moveStartTimeRef.current = 0;
        }
        preMoveStateRef.current = null; // optimistic move confirmed — no rollback needed
        // Use server's authoritative current_turn (correct for continuation captures too)
        setMoveState(prev => ({
          boardState: moveData.board_state_after ? (moveData.board_state_after as BoardState) : prev.boardState,
          currentTurn: moveData.current_turn,
          lastMove: moveData.move,
          moveSequence: prev.moveSequence + 1,
        }));
        // Sync activeCapturePosition from server — handles continuation capture position correctly
        setSnapshotState(prev => ({
          ...prev,
          activeCapturePosition: moveData.active_capture_position ?? null,
        }));
      },
      // Poker-specific: server broadcasts board state after each action
      poker_action_applied: (data: { game_id: string; board_state: PokerBoardState; last_action: any }) => {
        preMoveStateRef.current = null;
        setMoveState(prev => ({
          boardState: data.board_state as any,
          currentTurn: prev.currentTurn,
          lastMove: prev.lastMove,
          moveSequence: prev.moveSequence + 1,
        }));
      },
      invalid_move: (reason: string) => {
        setError(`Invalid move: ${reason}`);
        // Rollback both boardState+currentTurn and activeCapturePosition
        const wasInPreMove = !!preMoveStateRef.current;
        if (preMoveStateRef.current) {
          setMoveState(preMoveStateRef.current);
          preMoveStateRef.current = null;
        }
        setSnapshotState(prev => ({
          ...prev,
          activeCapturePosition: preMoveCapturePositionRef.current,
        }));
        preMoveCapturePositionRef.current = null;
        // Request game state resync to ensure client matches server after rollback
        // This handles edge cases where state desync occurs (e.g., reconnection after invalid move)
        if (wasInPreMove && isConnected) {
          socket.emit("join_game", { game_id: gameId });
        }
      },
      move_failed: (data: { game_id: string; reason: string }) => {
        // The move was broadcast optimistically but DB persistence failed.
        // Roll back to the pre-move state so both players are in sync.
        setError(`Move failed: ${data.reason}`);
        if (preMoveStateRef.current) {
          setMoveState(preMoveStateRef.current);
          preMoveStateRef.current = null;
        }
        setSnapshotState(prev => ({
          ...prev,
          activeCapturePosition: preMoveCapturePositionRef.current,
        }));
        preMoveCapturePositionRef.current = null;
      },
      game_ended: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setSnapshotState(prev => ({ ...prev, gameStatus: GameStatus.COMPLETED }));
      },
      game_paused: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setSnapshotState(prev => ({ ...prev, gameStatus: GameStatus.PAUSED }));
      },
      game_resumed: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setSnapshotState(prev => ({ ...prev, gameStatus: GameStatus.PLAYING }));
      },
      draw_offered: (data: { offered_by: string }) => setDrawOfferedBy(data.offered_by),
      draw_accepted: (incoming: Game) => {
        applyGameSnapshot(incoming as GameWithPlayers);
        setSnapshotState(prev => ({ ...prev, gameStatus: GameStatus.COMPLETED, winner: null }));
        setDrawOfferedBy(null);
      },
      draw_declined: () => setDrawOfferedBy(null),
      player_disconnected: () => setOpponentConnected(false),
      player_reconnected: () => setOpponentConnected(true),
      chat_message: (msg: ChatMessage) => setChatMessages(prev => {
        const next = [...prev, msg];
        return next.length > 100 ? next.slice(-100) : next;
      }),
      rematch_requested: (data: { requested_by: string }) => setRematchRequestedBy(data.requested_by),
      // Fires when the server creates a new game (e.g. free-play replay via
      // create_game). Set isNewGameCreated so GameRoom navigates to the new
      // game — without this the old gameId is reused for moves against a
      // reset board, producing "No piece at source position" errors.
      game_created: (newGame: Game) => {
        setIsNewGameCreated(newGame.id);
      },
      rematch_accepted: (newGame: Game) => {
        setRematchRequestedBy(null);
        setIsNewGameCreated(newGame.id);
      },
      rematch_declined: () => {
        setRematchRequestedBy(null);
        setError("Opponent declined the rematch request");
      },
      join_game_on_chain_required: (data: { game_id: string; contract_game_id: string; stake_usdc: number }) => {
        // Auto-matched player 2 must join the game on-chain.
        // Dispatch a custom event so the Lobby/GameRoom component can
        // trigger the approval + joinGame tx flow (see useJoinCompetitiveGame).
        window.dispatchEvent(new CustomEvent('join_game_on_chain_required', {
          detail: data,
        }));
      },
      error: (err: any) => setError(err.message || "An error occurred"),
    };

    Object.entries(handlers).forEach(([evt, h]) => socket.on(evt as any, h));

    return () => {
      socket.off("connect", onReconnect);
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

  const { boardState, currentTurn, lastMove, moveSequence } = moveState;
  const { gameStatus, winner, activeCapturePosition } = snapshotState;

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
