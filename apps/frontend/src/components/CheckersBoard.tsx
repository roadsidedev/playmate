"use client";

import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  getPieceAt,
  MoveValidator,
  getRuleConfig,
} from "@onchain-checkers/game-engine";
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
  lastMove: Move | null;
  onMoveSelected: (move: Move | null) => void;
  disabled?: boolean;
  activeCapturePosition?: Position | null;
}

export const CheckersBoard = memo(function CheckersBoard({
  boardState,
  ruleType,
  currentTurn,
  playerColor,
  pendingMove,
  lastMove,
  onMoveSelected,
  disabled = false,
  activeCapturePosition = null,
}: CheckersBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [legalMovesCache, setLegalMovesCache] = useState<Move[]>([]);

  const { playClickSound, playMoveSound, playCaptureSound, playKingSound } =
    useSoundEffects();
  const { vibrateLight, vibrateMedium, vibrateHeavy, vibrateError } =
    useHapticFeedback();

  // PERFORMANCE: Cache validator instance
  const validator = useMemo(() => {
    const ruleConfig = getRuleConfig(ruleType);
    return new MoveValidator(ruleConfig);
  }, [ruleType]);

  // PERFORMANCE: Cache legal moves per piece to avoid re-computation
  const legalMovesMap = useRef<Map<string, Move[]>>(new Map());
  const boardStateHash = useRef<string>("");

  // Clear cache when board state changes
  useEffect(() => {
    const newHash = JSON.stringify(
      boardState.pieces.map(
        (p) => `${p.position.row},${p.position.col},${p.color},${p.type}`,
      ),
    );
    if (newHash !== boardStateHash.current) {
      boardStateHash.current = newHash;
      legalMovesMap.current.clear();
    }
  }, [boardState]);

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

  const handleSquareClick = useCallback(
    (position: Position) => {
      if (disabled || currentTurn !== playerColor) {
        vibrateError();
        return;
      }

      console.log(
        `[CheckersBoard] Square clicked at internal position: (${position.row},${position.col})`,
      );

      const piece = getPieceAt(boardState, position);
      const isSameSquare = samePosition(selectedSquare, position);

      if (piece && piece.color === playerColor) {
        // If there's an active capture position, only allow selecting that piece
        if (
          activeCapturePosition &&
          !samePosition(position, activeCapturePosition)
        ) {
          console.log(
            `[CheckersBoard] Cannot select this piece - must continue capture from (${activeCapturePosition.row},${activeCapturePosition.col})`,
          );
          vibrateError();
          return;
        }

        playClickSound();
        vibrateLight();

        console.log(
          `[CheckersBoard] Selected ${piece.color} ${piece.type} at (${position.row},${position.col})`,
        );

        if (isSameSquare) {
          setSelectedSquare(null);
          setValidMoves([]);
          setLegalMovesCache([]);
          onMoveSelected(null);
          return;
        }

        setSelectedSquare(position);

        // PERFORMANCE: Use cached legal moves if available
        const posKey = `${position.row},${position.col}`;
        let legalMoves = legalMovesMap.current.get(posKey);

        if (!legalMoves) {
          legalMoves = validator.getAllLegalMoves(
            boardState,
            position,
            playerColor,
          );
          legalMovesMap.current.set(posKey, legalMoves);
          console.log(
            `[CheckersBoard] Computed and cached ${legalMoves.length} legal moves for position ${posKey}`,
          );
        } else {
          console.log(
            `[CheckersBoard] Using cached ${legalMoves.length} legal moves for position ${posKey}`,
          );
        }

        const legalDestinations = legalMoves.map((move) => move.to);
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
          (validMove) =>
            validMove.row === position.row && validMove.col === position.col,
        );

        if (!isValidDestination) {
          vibrateError();
          return;
        }

        // Find the full move with captures from cache
        const move = legalMovesCache.find(
          (m) => m.to.row === position.row && m.to.col === position.col,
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
          ((selectedPiece.color === PlayerColor.RED &&
            position.row === boardState.boardSize - 1) ||
            (selectedPiece.color === PlayerColor.BLACK && position.row === 0));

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
    },
    [
      disabled,
      currentTurn,
      playerColor,
      boardState,
      selectedSquare,
      validMoves,
      legalMovesCache,
      validator,
      onMoveSelected,
      activeCapturePosition,
      playClickSound,
      vibrateLight,
      vibrateError,
      playKingSound,
      vibrateHeavy,
      playCaptureSound,
      vibrateMedium,
      playMoveSound,
    ],
  );

  const isValidMoveSquare = (position: Position): boolean => {
    if (
      pendingMove &&
      pendingMove.to.row === position.row &&
      pendingMove.to.col === position.col
    ) {
      return true;
    }

    return validMoves.some(
      (move) => move.row === position.row && move.col === position.col,
    );
  };

  const isSelectedSquare = (position: Position): boolean => {
    if (
      pendingMove &&
      pendingMove.from.row === position.row &&
      pendingMove.from.col === position.col
    ) {
      return true;
    }

    return (
      selectedSquare !== null &&
      selectedSquare.row === position.row &&
      selectedSquare.col === position.col
    );
  };

  const isLastMoveFrom = (position: Position): boolean => {
    return (
      lastMove !== null &&
      lastMove.from.row === position.row &&
      lastMove.from.col === position.col
    );
  };

  const isLastMoveTo = (position: Position): boolean => {
    return (
      lastMove !== null &&
      lastMove.to.row === position.row &&
      lastMove.to.col === position.col
    );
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
          // DYNAMIC COORDINATE TRANSFORMATION: Each player sees their pieces at bottom
          // RED player: Display bottom → Internal rows 0-3 (RED pieces)
          // BLACK player: Display bottom → Internal rows 6-9 (BLACK pieces) via 180° rotation
          let boardRow: number;
          let boardCol: number;

          if (playerColor === PlayerColor.BLACK) {
            // BLACK player: Apply 180° rotation (flip both rows AND columns)
            boardRow = displayRow; // Don't flip rows
            boardCol = boardSize - 1 - displayCol; // Flip columns
          } else {
            // RED player: Traditional orientation (flip rows only)
            boardRow = boardSize - 1 - displayRow; // Flip rows
            boardCol = displayCol; // Don't flip columns
          }
          const position: Position = { row: boardRow, col: boardCol };
          const piece = getPieceAt(boardState, position);
          const isDark = (position.row + position.col) % 2 === 1;
          const selected = isSelectedSquare(position);
          const valid = isValidMoveSquare(position);
          const lastFrom = isLastMoveFrom(position);
          const lastTo = isLastMoveTo(position);

          return (
            <div
              key={`${position.row}-${position.col}`}
              className={`checkers-square ${isDark ? "dark" : "light"} ${
                selected ? "selected" : ""
              } ${valid ? "valid-move" : ""} ${
                lastFrom ? "last-move-from" : ""
              } ${lastTo ? "last-move-to" : ""}`}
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
                  } ${
                    activeCapturePosition &&
                    activeCapturePosition.row === position.row &&
                    activeCapturePosition.col === position.col
                      ? "must-capture"
                      : ""
                  }`}
                />
              )}
            </div>
          );
        }),
      )}
    </div>
  );
});
