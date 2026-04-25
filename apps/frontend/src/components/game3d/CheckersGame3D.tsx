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
import { GameCanvas } from "./GameCanvas";
import { Board3D } from "./Board3D";
import { CheckerDisc3D } from "./pieces/CheckerDisc3D";

interface CheckersGame3DProps {
  boardState: BoardState;
  ruleType: RuleType;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  pendingMove: Move | null;
  lastMove: Move | null;
  onMoveSelected: (move: Move | null) => void;
  disabled?: boolean;
  activeCapturePosition?: Position | null;
  moveSequence?: number;
}

export const CheckersGame3D = memo(function CheckersGame3D({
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
}: CheckersGame3DProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [legalMovesCache, setLegalMovesCache] = useState<Move[]>([]);

  const sounds = useSoundEffects();
  const haptics = useHapticFeedback();

  const soundsRef = useRef(sounds);
  const hapticsRef = useRef(haptics);
  useEffect(() => {
    soundsRef.current = sounds;
    hapticsRef.current = haptics;
  });

  const validator = useMemo(() => {
    const ruleConfig = getRuleConfig(ruleType);
    return new MoveValidator(ruleConfig);
  }, [ruleType]);

  const legalMovesMap = useRef<Map<string, Move[]>>(new Map());
  const prevMoveSequence = useRef<number>(-1);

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
      setSelectedSquare(null);
      setValidMoves([]);
      setLegalMovesCache([]);
    }
  }, [pendingMove]);

  const samePos = (a: Position | null, b: Position | null) =>
    !!a && !!b && a.row === b.row && a.col === b.col;

  const handleSquareClick = useCallback(
    (position: Position) => {
      if (disabled || currentTurn !== playerColor) {
        hapticsRef.current.vibrateError();
        return;
      }

      const piece = getPieceAt(boardState, position);
      const isSameSquare = samePos(selectedSquare, position);

      if (piece && piece.color === playerColor) {
        if (activeCapturePosition && !samePos(position, activeCapturePosition)) {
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

        const posKey = `${position.row},${position.col}`;
        const cached = legalMovesMap.current.get(posKey);
        const moves: Move[] = cached ?? (validator.getAllLegalMoves(boardState, position, playerColor) ?? []);
        if (!cached) legalMovesMap.current.set(posKey, moves);

        setValidMoves(moves.map((m: Move) => m.to));
        setLegalMovesCache(moves);
        onMoveSelected(null);
        return;
      }

      if (piece && piece.color !== playerColor) {
        hapticsRef.current.vibrateError();
        return;
      }

      if (selectedSquare) {
        const isValidDest = validMoves.some(
          m => m.row === position.row && m.col === position.col
        );
        if (!isValidDest) {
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
          ((selectedPiece.color === PlayerColor.RED &&
            position.row === boardState.boardSize - 1) ||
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
    ]
  );

  const N = boardState.boardSize;
  const boardRotationY = playerColor === PlayerColor.BLACK ? Math.PI : 0;
  // Scale scene so larger boards (10×10, 12×12) fit the same camera frame
  const sceneScale = 8 / N;

  return (
    <div className="relative w-full" style={{ aspectRatio: "1 / 1" }}>
      <GameCanvas>
        <group scale={[sceneScale, sceneScale, sceneScale]} rotation={[0, boardRotationY, 0]}>
          <Board3D
            boardSize={N}
            selectedSquare={selectedSquare}
            validMoves={validMoves}
            lastMove={lastMove}
            pendingMove={pendingMove}
            onSquareClick={handleSquareClick}
          />

          {boardState.pieces.map((piece: import("@playmate/shared-types").Piece) => {
            const key = `${piece.color}-${piece.position.row}-${piece.position.col}`;
            const isSelected =
              (selectedSquare?.row === piece.position.row &&
                selectedSquare?.col === piece.position.col) ||
              (pendingMove?.from.row === piece.position.row &&
                pendingMove?.from.col === piece.position.col);
            const isPending =
              pendingMove?.from.row === piece.position.row &&
              pendingMove?.from.col === piece.position.col;
            const mustCapture =
              activeCapturePosition?.row === piece.position.row &&
              activeCapturePosition?.col === piece.position.col;

            return (
              <CheckerDisc3D
                key={key}
                color={piece.color as PlayerColor}
                type={piece.type}
                row={piece.position.row}
                col={piece.position.col}
                boardSize={N}
                isSelected={isSelected}
                isPending={isPending}
                mustCapture={mustCapture}
                onClick={() => handleSquareClick(piece.position)}
              />
            );
          })}
        </group>
      </GameCanvas>
    </div>
  );
});
