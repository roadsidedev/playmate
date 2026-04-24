"use client";

import { create } from "zustand";
import type {
  BoardState,
  ChessBoardState,
  PokerBoardState,
  GameStatus,
  PlayerColor,
  Position,
  Move,
  ChessMove,
} from "@playmate/shared-types";
import type { GameWithPlayers } from "@/hooks/useGameSocket";

interface GameStore {
  /** The game ID currently being played, or null when not in a game */
  activeGameId: string | null;
  game: GameWithPlayers | null;
  playerColor: PlayerColor | null;
  boardState: BoardState | ChessBoardState | PokerBoardState | null;
  currentTurn: PlayerColor | null;
  gameStatus: GameStatus | null;
  winner: string | null;
  lastMove: Move | ChessMove | null;
  activeCapturePosition: Position | null;
  drawOfferedBy: string | null;
  opponentConnected: boolean;

  setActiveGameId: (gameId: string | null) => void;
  setGame: (game: GameWithPlayers | null) => void;
  setPlayerColor: (color: PlayerColor | null) => void;
  setBoardState: (boardState: BoardState | ChessBoardState | PokerBoardState | null) => void;
  setCurrentTurn: (turn: PlayerColor | null) => void;
  setGameStatus: (status: GameStatus | null) => void;
  setWinner: (winner: string | null) => void;
  setLastMove: (move: Move | ChessMove | null) => void;
  setActiveCapturePosition: (position: Position | null) => void;
  setDrawOfferedBy: (playerId: string | null) => void;
  setOpponentConnected: (connected: boolean) => void;
  resetGame: () => void;
}

const initialState = {
  activeGameId: null,
  game: null,
  playerColor: null,
  boardState: null,
  currentTurn: null,
  gameStatus: null,
  winner: null,
  lastMove: null,
  activeCapturePosition: null,
  drawOfferedBy: null,
  opponentConnected: true,
};

export const useGameStore = create<GameStore>((set) => ({
  ...initialState,

  setActiveGameId: (activeGameId) => set({ activeGameId }),
  setGame: (game) => set({ game }),
  setPlayerColor: (playerColor) => set({ playerColor }),
  setBoardState: (boardState) => set({ boardState }),
  setCurrentTurn: (currentTurn) => set({ currentTurn }),
  setGameStatus: (gameStatus) => set({ gameStatus }),
  setWinner: (winner) => set({ winner }),
  setLastMove: (lastMove) => set({ lastMove }),
  setActiveCapturePosition: (activeCapturePosition) => set({ activeCapturePosition }),
  setDrawOfferedBy: (drawOfferedBy) => set({ drawOfferedBy }),
  setOpponentConnected: (opponentConnected) => set({ opponentConnected }),
  resetGame: () => set(initialState),
}));
