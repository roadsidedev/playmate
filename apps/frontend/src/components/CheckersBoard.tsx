"use client";

import { BoardState, Position, Move, PlayerColor, PieceType } from "@onchain-checkers/shared-types";
import { getPieceAt } from "@onchain-checkers/game-engine";
import { useState } from "react";
import { useSoundEffects, useHapticFeedback } from "@/lib/useSoundEffects";

interface CheckersBoardProps {
  boardState: BoardState;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  onMove: (move: Move) => void;
  disabled?: boolean;
}

export function CheckersBoard({
  boardState,
  currentTurn,
  playerColor,
  onMove,
  disabled = false,
}: CheckersBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);

  // Sound effects and haptic feedback
  const { playClickSound, playMoveSound, playCaptureSound, playKingSound } = useSoundEffects();
  const { vibrateLight, vibrateMedium, vibrateHeavy } = useHapticFeedback();

  const handleSquareClick = (position: Position) => {
    if (disabled || currentTurn !== playerColor) return;

    const piece = getPieceAt(boardState, position);

    // If clicking on own piece, select it
    if (piece && piece.color === playerColor) {
      playClickSound();
      vibrateLight();
      setSelectedSquare(position);
      // TODO: Get valid moves for this piece from game engine
      setValidMoves([]);
      return;
    }

    // If a piece is selected, try to move it
    if (selectedSquare) {
      const move: Move = {
        from: selectedSquare,
        to: position,
      };

      // Check if this is a capture move (jump over opponent piece)
      const isCapture = Math.abs(position.row - selectedSquare.row) === 2;

      // Check if piece will become a king
      const selectedPiece = getPieceAt(boardState, selectedSquare);
      const willBecomeKing = selectedPiece &&
        selectedPiece.type !== PieceType.KING &&
        ((selectedPiece.color === PlayerColor.RED && position.row === 0) ||
         (selectedPiece.color === PlayerColor.BLACK && position.row === 7));

      // Play appropriate sound and haptic
      if (willBecomeKing) {
        playKingSound();
        vibrateHeavy();
      } else if (isCapture) {
        playCaptureSound();
        vibrateMedium();
      } else {
        playMoveSound();
        vibrateLight();
      }

      onMove(move);
      setSelectedSquare(null);
      setValidMoves([]);
    }
  };

  const isValidMoveSquare = (position: Position): boolean => {
    return validMoves.some(
      (m) => m.row === position.row && m.col === position.col
    );
  };

  const isSelected = (position: Position): boolean => {
    return (
      selectedSquare !== null &&
      selectedSquare.row === position.row &&
      selectedSquare.col === position.col
    );
  };

  return (
    <div
      className="checkers-board"
      style={{
        gridTemplateColumns: `repeat(${boardState.boardSize}, 1fr)`,
        gridTemplateRows: `repeat(${boardState.boardSize}, 1fr)`,
      }}
    >
      {Array.from({ length: boardState.boardSize }).map((_, row) =>
        Array.from({ length: boardState.boardSize }).map((_, col) => {
          const position: Position = { row, col };
          const piece = getPieceAt(boardState, position);
          const isDark = (row + col) % 2 === 1;

          return (
            <div
              key={`${row}-${col}`}
              className={`checkers-square ${isDark ? "dark" : "light"} ${
                isSelected(position) ? "selected" : ""
              } ${isValidMoveSquare(position) ? "valid-move" : ""}`}
              onClick={() => handleSquareClick(position)}
            >
              {piece && (
                <div
                  className={`checkers-piece ${piece.color} ${
                    piece.type === PieceType.KING ? "king" : ""
                  }`}
                >
                  {piece.type === PieceType.KING && (
                    <span className="text-white text-2xl">♔</span>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
