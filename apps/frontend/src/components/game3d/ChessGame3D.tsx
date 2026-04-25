"use client";

import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  ChessBoardState,
  ChessMove,
  ChessPieceType,
  PlayerColor,
  Position,
  Move,
} from "@playmate/shared-types";
import { useHapticFeedback, useSoundEffects } from "@/lib/useSoundEffects";
import { useChessEngine } from "@/hooks/useChessEngine";
import { Text } from "@react-three/drei";
import { GameCanvas } from "./GameCanvas";
import { Board3D } from "./Board3D";
import { ChessPiece3D } from "./pieces/ChessPieces3D";

interface ChessGame3DProps {
  boardState: ChessBoardState;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  pendingMove: Move | null;
  lastMove: Move | null;
  onMoveSelected: (move: ChessMove | null) => void;
  disabled?: boolean;
  isCheck?: boolean;
  moveSequence?: number;
}

// Rendered outside the board-rotation group so text is always camera-facing and
// readable for both players. Positions flip based on playerColor to match the
// rotated board (e.g. 'a' appears on RED's right, matching standard chess from
// Black's perspective).
function ChessNotation({ playerColor }: { playerColor: PlayerColor }) {
  const N = 8;
  const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const flip = playerColor === PlayerColor.RED ? -1 : 1;
  const half = (N - 1) / 2; // 3.5
  const gap = N / 2 + 0.2;  // 4.2 — centre of the frame border gap
  const y = 0.15;
  const rot: [number, number, number] = [-Math.PI / 2, 0, 0];
  const col = "#8899aa";
  const fs = 0.22;

  return (
    <>
      {files.map((file, c) => {
        const x = flip * (c - half);
        return (
          <group key={`f${c}`}>
            <Text position={[x, y,  gap]} rotation={rot} fontSize={fs} color={col} anchorX="center" anchorY="middle">{file}</Text>
            <Text position={[x, y, -gap]} rotation={rot} fontSize={fs} color={col} anchorX="center" anchorY="middle">{file}</Text>
          </group>
        );
      })}
      {Array.from({ length: N }, (_, r) => {
        const z = flip * (half - r);
        const rank = String(N - r);
        return (
          <group key={`r${r}`}>
            <Text position={[-gap, y, z]} rotation={rot} fontSize={fs} color={col} anchorX="center" anchorY="middle">{rank}</Text>
            <Text position={[ gap, y, z]} rotation={rot} fontSize={fs} color={col} anchorX="center" anchorY="middle">{rank}</Text>
          </group>
        );
      })}
    </>
  );
}

function PromotionDialog({
  onPromote,
  color,
}: {
  onPromote: (type: ChessPieceType) => void;
  color: PlayerColor;
}) {
  const PIECE_SYMBOLS: Record<ChessPieceType, string> = {
    [ChessPieceType.KING]: "♔",
    [ChessPieceType.QUEEN]: "♕",
    [ChessPieceType.ROOK]: "♖",
    [ChessPieceType.BISHOP]: "♗",
    [ChessPieceType.KNIGHT]: "♘",
    [ChessPieceType.PAWN]: "♙",
  };
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm rounded-lg">
      <div className="bg-[color:var(--card)] rounded-2xl p-6 shadow-2xl border border-[color:var(--card-border)]">
        <h3 className="text-lg font-bold text-[color:var(--text-primary)] mb-4 text-center">
          Promote Pawn
        </h3>
        <div className="flex gap-3">
          {([ChessPieceType.QUEEN, ChessPieceType.ROOK, ChessPieceType.BISHOP, ChessPieceType.KNIGHT] as ChessPieceType[]).map(
            (type) => (
              <button
                key={type}
                onClick={() => onPromote(type)}
                className="w-14 h-14 flex items-center justify-center text-3xl bg-[color:var(--surface-elevated)] hover:bg-[color:var(--surface-elevated-hover)] rounded-xl transition-colors border border-[color:var(--card-border)]"
              >
                {PIECE_SYMBOLS[type]}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

export const ChessGame3D = memo(function ChessGame3D({
  boardState,
  currentTurn,
  playerColor,
  pendingMove,
  lastMove,
  onMoveSelected,
  disabled = false,
  isCheck = false,
}: ChessGame3DProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [showPromotion, setShowPromotion] = useState(false);
  const [promotionMove, setPromotionMove] = useState<ChessMove | null>(null);

  const sounds = useSoundEffects();
  const haptics = useHapticFeedback();
  const { isValidChessMove, getPossibleMoves } = useChessEngine();

  const soundsRef = useRef(sounds);
  const hapticsRef = useRef(haptics);
  useEffect(() => {
    soundsRef.current = sounds;
    hapticsRef.current = haptics;
  });

  // O(1) piece lookup
  const pieceIndex = useMemo(() => {
    const map = new Map<string, (typeof boardState.pieces)[0]>();
    boardState.pieces.forEach((p: import("@playmate/shared-types").ChessPiece) =>
      map.set(`${p.position.row},${p.position.col}`, p)
    );
    return map;
  }, [boardState.pieces]);

  useEffect(() => {
    if (pendingMove) {
      setSelectedSquare(pendingMove.from);
      setValidMoves([pendingMove.to]);
    } else {
      setSelectedSquare(null);
      setValidMoves([]);
    }
  }, [pendingMove]);

  const kingPosition = useMemo(() => {
    if (!isCheck) return null;
    for (const p of pieceIndex.values()) {
      if (p.type === ChessPieceType.KING && p.color === currentTurn) return p.position;
    }
    return null;
  }, [pieceIndex, currentTurn, isCheck]);

  const handlePromotion = useCallback(
    (pieceType: ChessPieceType) => {
      if (!promotionMove) return;
      const move: ChessMove = { ...promotionMove, promotion: pieceType };
      soundsRef.current.playKingSound();
      hapticsRef.current.vibrateHeavy();
      onMoveSelected(move);
      setShowPromotion(false);
      setPromotionMove(null);
      setSelectedSquare(null);
      setValidMoves([]);
    },
    [promotionMove, onMoveSelected]
  );

  const handleSquareClick = useCallback(
    (position: Position) => {
      if (disabled || currentTurn !== playerColor) {
        hapticsRef.current.vibrateError();
        return;
      }

      const piece = pieceIndex.get(`${position.row},${position.col}`);
      const isSameSquare =
        selectedSquare?.row === position.row && selectedSquare?.col === position.col;

      if (piece && piece.color === playerColor) {
        soundsRef.current.playClickSound();
        hapticsRef.current.vibrateLight();
        if (isSameSquare) {
          setSelectedSquare(null);
          setValidMoves([]);
          onMoveSelected(null);
          return;
        }
        setSelectedSquare(position);
        setValidMoves(getPossibleMoves(boardState, position, playerColor));
        onMoveSelected(null);
        return;
      }

      if (piece && piece.color !== playerColor && !selectedSquare) {
        hapticsRef.current.vibrateError();
        return;
      }

      if (selectedSquare) {
        if (!validMoves.some(m => m.row === position.row && m.col === position.col)) {
          hapticsRef.current.vibrateError();
          return;
        }

        const move = isValidChessMove(boardState, selectedSquare, position, playerColor);
        if (!move) {
          hapticsRef.current.vibrateError();
          return;
        }

        const selectedPiece = pieceIndex.get(`${selectedSquare.row},${selectedSquare.col}`);
        // RED promotes at row 0 (opponent's back rank), BLACK at row 7
        const promotionRow = playerColor === PlayerColor.RED ? 0 : 7;
        if (selectedPiece?.type === ChessPieceType.PAWN && position.row === promotionRow) {
          setShowPromotion(true);
          setPromotionMove(move);
          return;
        }

        if (move.isCastling) {
          soundsRef.current.playKingSound();
          hapticsRef.current.vibrateHeavy();
        } else if (move.captures?.length) {
          soundsRef.current.playCaptureSound();
          hapticsRef.current.vibrateMedium();
        } else {
          soundsRef.current.playMoveSound();
          hapticsRef.current.vibrateMedium();
        }

        setValidMoves([position]);
        onMoveSelected(move);
        setSelectedSquare(null);
        return;
      }

      hapticsRef.current.vibrateError();
    },
    [
      disabled,
      currentTurn,
      playerColor,
      boardState,
      pieceIndex,
      selectedSquare,
      validMoves,
      onMoveSelected,
      isValidChessMove,
      getPossibleMoves,
    ]
  );

  // Chess: RED pieces are at rows 6-7, BLACK at rows 0-1.
  // With worldZ = (N-1)/2 - row, high rows map to negative Z (far from camera).
  // Rotate 180° for RED so their pieces appear near the camera (at the bottom of the view).
  const boardRotationY = playerColor === PlayerColor.RED ? Math.PI : 0;

  return (
    <div className="relative w-full" style={{ aspectRatio: "1 / 1" }}>
      <GameCanvas>
        <ChessNotation playerColor={playerColor} />
        <group rotation={[0, boardRotationY, 0]}>
          <Board3D
            boardSize={8}
            selectedSquare={selectedSquare}
            validMoves={validMoves}
            lastMove={lastMove}
            pendingMove={pendingMove}
            onSquareClick={handleSquareClick}
          />

          {boardState.pieces.map((piece: import("@playmate/shared-types").ChessPiece) => {
            const key = `${piece.color}-${piece.type}-${piece.position.row}-${piece.position.col}`;
            const isSelected =
              (selectedSquare?.row === piece.position.row &&
                selectedSquare?.col === piece.position.col) ||
              (pendingMove?.from.row === piece.position.row &&
                pendingMove?.from.col === piece.position.col);
            const isPending =
              pendingMove?.from.row === piece.position.row &&
              pendingMove?.from.col === piece.position.col;
            const isInCheck =
              kingPosition?.row === piece.position.row &&
              kingPosition?.col === piece.position.col;

            return (
              <ChessPiece3D
                key={key}
                type={piece.type}
                color={piece.color as PlayerColor}
                row={piece.position.row}
                col={piece.position.col}
                boardSize={8}
                isSelected={isSelected}
                isPending={isPending}
                isInCheck={isInCheck}
                onClick={() => handleSquareClick(piece.position)}
              />
            );
          })}
        </group>
      </GameCanvas>

      {showPromotion && (
        <PromotionDialog onPromote={handlePromotion} color={playerColor} />
      )}
    </div>
  );
});
