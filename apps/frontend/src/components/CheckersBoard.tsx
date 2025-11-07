"use client";

import { memo, useEffect, useMemo, useState, useCallback } from "react";
import { getPieceAt, MoveValidator, getRuleConfig } from "@onchain-checkers/game-engine";
import {
  BoardState,
  Move,
  PieceType,
  PlayerColor,
  Position,
  RuleType,
} from "@onchain-checkers/shared-types";
import { useHapticFeedback, useSoundEffects } from "@/lib/useSoundEffects";

interface CheckersBoardProps {
  boardState: BoardState;
  ruleType: RuleType;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  pendingMove: Move | null;
  onMoveSelected: (move: Move | null) => void;
  disabled?: boolean;
}

export const CheckersBoard = memo(function CheckersBoard({
  boardState,
  ruleType,
  currentTurn,
  playerColor,
  pendingMove,
  onMoveSelected,
  disabled = false,
}: CheckersBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [legalMovesCache, setLegalMovesCache] = useState<Move[]>([]);

  const { playClickSound, playMoveSound, playCaptureSound, playKingSound } = useSoundEffects();
  const { vibrateLight, vibrateMedium, vibrateHeavy, vibrateError } = useHapticFeedback();

  const validator = useMemo(() => {
    const ruleConfig = getRuleConfig(ruleType);
    return new MoveValidator(ruleConfig);
  }, [ruleType]);

  useEffect(() => {
    if (pendingMove) {
      setSelectedSquare(pendingMove.from);
      setValidMoves([pendingMove.to]);
    } else {
      setValidMoves([]);
    }
  }, [pendingMove]);

  const samePosition = (a: Position | null, b: Position | null) => {
    if (!a || !b) return false;
    return a.row === b.row && a.col === b.col;
  };

  const handleSquareClick = useCallback((position: Position) => {
    if (disabled || currentTurn !== playerColor) {
      vibrateError();
      return;
    }

    const piece = getPieceAt(boardState, position);
    const isSameSquare = samePosition(selectedSquare, position);

    if (piece && piece.color === playerColor) {
      playClickSound();
      vibrateLight();

      if (isSameSquare) {
        setSelectedSquare(null);
        setValidMoves([]);
        setLegalMovesCache([]);
        onMoveSelected(null);
        return;
      }

      setSelectedSquare(position);

      const legalMoves = validator.getAllLegalMoves(boardState, position, playerColor);
      const legalDestinations = legalMoves.map(move => move.to);
      setValidMoves(legalDestinations);
      setLegalMovesCache(legalMoves); // Cache the full moves with captures
      onMoveSelected(null);
      return;
    }

    if (piece && piece.color !== playerColor) {
      vibrateError();
      return;
    }

    if (selectedSquare) {
      const isValidDestination = validMoves.some(
        validMove => validMove.row === position.row && validMove.col === position.col
      );

      if (!isValidDestination) {
        vibrateError();
        return;
      }

      // Find the full move with captures from cache
      const move = legalMovesCache.find(
        m => m.to.row === position.row && m.to.col === position.col
      );

      if (!move) {
        // Fallback: create move without captures (shouldn't happen)
        vibrateError();
        return;
      }

      const isCapture = move.captures && move.captures.length > 0;
      const selectedPiece = getPieceAt(boardState, selectedSquare);

      const willBecomeKing =
        selectedPiece &&
        selectedPiece.type !== PieceType.KING &&
        ((selectedPiece.color === PlayerColor.RED && position.row === 0) ||
          (selectedPiece.color === PlayerColor.BLACK && position.row === boardState.boardSize - 1));

      if (willBecomeKing) {
        playKingSound();
        vibrateHeavy();
      } else if (isCapture) {
        playCaptureSound();
        vibrateMedium();
      } else {
        playMoveSound();
        vibrateMedium();
      }

      setValidMoves([position]);
      onMoveSelected(move);
      return;
    }

    vibrateError();
  }, [
    disabled,
    currentTurn,
    playerColor,
    boardState,
    selectedSquare,
    validMoves,
    legalMovesCache,
    validator,
    onMoveSelected,
    playClickSound,
    vibrateLight,
    vibrateError,
    playKingSound,
    vibrateHeavy,
    playCaptureSound,
    vibrateMedium,
    playMoveSound,
  ]);

  const isValidMoveSquare = (position: Position): boolean => {
    if (pendingMove && pendingMove.to.row === position.row && pendingMove.to.col === position.col) {
      return true;
    }

    return validMoves.some((move) => move.row === position.row && move.col === position.col);
  };

  const isSelectedSquare = (position: Position): boolean => {
    if (pendingMove && pendingMove.from.row === position.row && pendingMove.from.col === position.col) {
      return true;
    }

    return selectedSquare !== null && selectedSquare.row === position.row && selectedSquare.col === position.col;
  };

  const boardSize = boardState.boardSize;

  return (
    <div
      className="checkers-board"
      style={{
        gridTemplateColumns: `repeat(${boardSize}, 1fr)`,
        gridTemplateRows: `repeat(${boardSize}, 1fr)`,
      }}
    >
      {Array.from({ length: boardSize }).map((_, displayRow) =>
        Array.from({ length: boardSize }).map((_, displayCol) => {
          const boardRow = boardSize - 1 - displayRow;
          const boardCol = boardSize - 1 - displayCol;
          const position: Position = { row: boardRow, col: boardCol };
          const piece = getPieceAt(boardState, position);
          const isDark = (position.row + position.col) % 2 === 1;
          const selected = isSelectedSquare(position);
          const valid = isValidMoveSquare(position);

          return (
            <div
              key={`${position.row}-${position.col}`}
              className={`checkers-square ${isDark ? "dark" : "light"} ${
                selected ? "selected" : ""
              } ${valid ? "valid-move" : ""}`}
              onClick={() => handleSquareClick(position)}
            >
              {piece && (
                <div
                  className={`checkers-piece ${piece.color} ${
                    piece.type === PieceType.KING ? "king" : ""
                  } ${
                    pendingMove &&
                    pendingMove.from.row === position.row &&
                    pendingMove.from.col === position.col
                      ? "pending"
                      : ""
                  }`}
                />
              )}
            </div>
          );
        })
      )}
    </div>
  );
});
