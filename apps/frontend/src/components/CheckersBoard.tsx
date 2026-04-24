"use client";

import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react";
import { getPieceAt, MoveValidator, getRuleConfig } from "@playmate/game-engine";
import {
  BoardState,
  Move,
  PieceType,
  PlayerColor,
  Position,
  RuleType,
} from "@playmate/shared-types";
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
  /** Server move sequence number — used as O(1) cache invalidation key */
  moveSequence?: number;
}

function Checker3D({
  color,
  isKing,
  isPending,
  mustCapture,
}: {
  color: PlayerColor;
  isKing: boolean;
  isPending: boolean;
  mustCapture: boolean;
}) {
  const colorClass = color === PlayerColor.RED ? "red" : "black";
  return (
    <div
      className={`checker-3d ${colorClass} ${isKing ? "king" : ""} ${isPending ? "pending" : ""} ${mustCapture ? "must-capture" : ""}`}
    >
      <div className="checker-body" />
    </div>
  );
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
  moveSequence = 0,
}: CheckersBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [legalMovesCache, setLegalMovesCache] = useState<Move[]>([]);

  const sounds = useSoundEffects();
  const haptics = useHapticFeedback();

  // ── Stable refs for sound/haptic functions ─────────────────────────────────
  // Storing these in refs means they never appear in useCallback dependency arrays,
  // eliminating the 8 extra deps that previously caused the handler to recreate on
  // every sound-function reference change.
  const soundsRef = useRef(sounds);
  const hapticsRef = useRef(haptics);
  useEffect(() => {
    soundsRef.current = sounds;
    hapticsRef.current = haptics;
  });

  // PERFORMANCE: Cache validator instance — only recreates when rule type changes
  const validator = useMemo(() => {
    const ruleConfig = getRuleConfig(ruleType);
    return new MoveValidator(ruleConfig);
  }, [ruleType]);

  // PERFORMANCE: Cache legal moves per piece to avoid re-computation
  const legalMovesMap = useRef<Map<string, Move[]>>(new Map());
  const prevMoveSequence = useRef<number>(-1);

  // O(1) cache invalidation: compare integer sequence instead of hashing piece array
  useEffect(() => {
    if (moveSequence !== prevMoveSequence.current) {
      prevMoveSequence.current = moveSequence;
      legalMovesMap.current.clear();
    }
  }, [moveSequence]);

  useEffect(() => {
    if (pendingMove) {
      setSelectedSquare(pendingMove.from);
      setValidMoves([pendingMove.to]);
    } else {
      // Clear stale selection when move is confirmed — prevents the "selected" highlight
      // lingering on the empty source square after the piece has moved
      setSelectedSquare(null);
      setValidMoves([]);
      setLegalMovesCache([]);
    }
  }, [pendingMove]);

  const samePosition = (a: Position | null, b: Position | null) => {
    if (!a || !b) return false;
    return a.row === b.row && a.col === b.col;
  };

  // ── Reduced from 19 deps → 9 deps ─────────────────────────────────────────
  // Sound/haptic functions moved to stable refs (soundsRef, hapticsRef) so they
  // never invalidate this callback.
  const handleSquareClick = useCallback((position: Position) => {
    if (disabled || currentTurn !== playerColor) {
      hapticsRef.current.vibrateError();
      return;
    }

    const piece = getPieceAt(boardState, position);
    const isSameSquare = samePosition(selectedSquare, position);

    if (piece && piece.color === playerColor) {
      // If there's an active capture position, only allow selecting that piece
      if (activeCapturePosition && !samePosition(position, activeCapturePosition)) {
        hapticsRef.current.vibrateError();
        return;
      }

      soundsRef.current.playClickSound();
      hapticsRef.current.vibrateLight();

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
        legalMoves = validator.getAllLegalMoves(boardState, position, playerColor);
        legalMovesMap.current.set(posKey, legalMoves);
      }

      const legalDestinations = legalMoves.map(move => move.to);
      setValidMoves(legalDestinations);
      setLegalMovesCache(legalMoves);
      onMoveSelected(null);
      return;
    }

    if (piece && piece.color !== playerColor) {
      hapticsRef.current.vibrateError();
      return;
    }

    if (selectedSquare) {
      const isValidDestination = validMoves.some(
        validMove => validMove.row === position.row && validMove.col === position.col
      );

      if (!isValidDestination) {
        hapticsRef.current.vibrateError();
        return;
      }

      const move = legalMovesCache.find(
        m => m.to.row === position.row && m.to.col === position.col
      );

      if (!move) {
        hapticsRef.current.vibrateError();
        return;
      }

      const isCapture = move.captures && move.captures.length > 0;
      const selectedPiece = getPieceAt(boardState, selectedSquare);

      const willBecomeKing =
        selectedPiece &&
        selectedPiece.type !== PieceType.KING &&
        ((selectedPiece.color === PlayerColor.RED && position.row === boardState.boardSize - 1) ||
          (selectedPiece.color === PlayerColor.BLACK && position.row === 0));

      if (willBecomeKing) {
        soundsRef.current.playKingSound();
        hapticsRef.current.vibrateHeavy();
      } else if (isCapture) {
        soundsRef.current.playCaptureSound();
        hapticsRef.current.vibrateMedium();
      } else {
        soundsRef.current.playMoveSound();
        hapticsRef.current.vibrateMedium();
      }

      setValidMoves([position]);
      onMoveSelected(move);
      return;
    }

    hapticsRef.current.vibrateError();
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
    activeCapturePosition,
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

  const isLastMoveFrom = (position: Position): boolean => {
    return lastMove !== null && lastMove.from.row === position.row && lastMove.from.col === position.col;
  };

  const isLastMoveTo = (position: Position): boolean => {
    return lastMove !== null && lastMove.to.row === position.row && lastMove.to.col === position.col;
  };

  const boardSize = boardState.boardSize;

  return (
    <div className="board-3d-scene">
      <div className="board-3d-frame">
        <div
          className="board-3d-surface"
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
                  className={`board-square-3d ${isDark ? "dark" : "light"} ${
                    selected ? "selected" : ""
                  } ${valid ? "valid-move" : ""} ${
                    lastFrom ? "last-move-from" : ""
                  } ${lastTo ? "last-move-to" : ""}`}
                  onClick={() => handleSquareClick(position)}
                >
                  {piece && (
                    <Checker3D
                      color={piece.color}
                      isKing={piece.type === PieceType.KING}
                      isPending={
                        pendingMove !== null &&
                        pendingMove.from.row === position.row &&
                        pendingMove.from.col === position.col
                      }
                      mustCapture={
                        activeCapturePosition !== null &&
                        activeCapturePosition.row === position.row &&
                        activeCapturePosition.col === position.col
                      }
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
