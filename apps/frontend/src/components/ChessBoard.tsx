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

interface ChessBoardProps {
  boardState: ChessBoardState;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  pendingMove: Move | null;
  lastMove: Move | null;
  onMoveSelected: (move: ChessMove | null) => void;
  disabled?: boolean;
  isCheck?: boolean;
  /** Server move sequence number — used as O(1) cache invalidation key */
  moveSequence?: number;
}

const PIECE_SYMBOLS: Record<ChessPieceType, string> = {
  [ChessPieceType.KING]: "♔",
  [ChessPieceType.QUEEN]: "♕",
  [ChessPieceType.ROOK]: "♖",
  [ChessPieceType.BISHOP]: "♗",
  [ChessPieceType.KNIGHT]: "♘",
  [ChessPieceType.PAWN]: "♙",
};

const PIECE_TYPE_CLASS: Record<ChessPieceType, string> = {
  [ChessPieceType.KING]: "king",
  [ChessPieceType.QUEEN]: "queen",
  [ChessPieceType.ROOK]: "rook",
  [ChessPieceType.BISHOP]: "bishop",
  [ChessPieceType.KNIGHT]: "knight",
  [ChessPieceType.PAWN]: "pawn",
};

function ChessPiece3D({
  type,
  color,
  isPending,
}: {
  type: ChessPieceType;
  color: PlayerColor;
  isPending: boolean;
}) {
  const typeClass = PIECE_TYPE_CLASS[type];
  const colorClass = color === PlayerColor.RED ? "red" : "black";
  const hasHead =
    type === ChessPieceType.ROOK ||
    type === ChessPieceType.BISHOP ||
    type === ChessPieceType.QUEEN ||
    type === ChessPieceType.KING;

  return (
    <div
      className={`piece-3d ${typeClass} ${colorClass} ${isPending ? "pending" : ""}`}
    >
      <div className="piece-base" />
      <div className="piece-body" />
      {hasHead && <div className="piece-head" />}
    </div>
  );
}

// ── Memoized individual square ─────────────────────────────────────────────────
// Extracting ChessSquare as a memo component means only the squares whose props
// actually changed re-render on each move, instead of all 64 squares.
interface ChessSquareProps {
  row: number;
  col: number;
  piece: { type: ChessPieceType; color: PlayerColor } | undefined;
  isDark: boolean;
  selected: boolean;
  valid: boolean;
  lastFrom: boolean;
  lastTo: boolean;
  inCheck: boolean;
  isPending: boolean;
  onClick: (pos: Position) => void;
}

const ChessSquare = memo(function ChessSquare({
  row,
  col,
  piece,
  isDark,
  selected,
  valid,
  lastFrom,
  lastTo,
  inCheck,
  isPending,
  onClick,
}: ChessSquareProps) {
  const pos = useMemo(() => ({ row, col }), [row, col]);
  return (
    <div
      className={`board-square-3d ${isDark ? "dark" : "light"} ${selected ? "selected" : ""} ${valid ? "valid-move" : ""} ${lastFrom ? "last-move-from" : ""} ${lastTo ? "last-move-to" : ""} ${inCheck ? "in-check" : ""}`}
      onClick={() => onClick(pos)}
    >
      {piece && (
        <ChessPiece3D
          type={piece.type}
          color={piece.color}
          isPending={isPending}
        />
      )}
    </div>
  );
});

export const ChessBoard = memo(function ChessBoard({
  boardState,
  currentTurn,
  playerColor,
  pendingMove,
  lastMove,
  onMoveSelected,
  disabled = false,
  isCheck = false,
}: ChessBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [showPromotion, setShowPromotion] = useState<Position | null>(null);
  const [promotionMove, setPromotionMove] = useState<ChessMove | null>(null);

  const sounds = useSoundEffects();
  const haptics = useHapticFeedback();
  const { isValidChessMove, getPossibleMoves } = useChessEngine();

  // ── Stable refs for sound/haptic functions ─────────────────────────────────
  // Removed 8 sound/haptic deps from handleSquareClick (was 18 deps → now 10)
  const soundsRef = useRef(sounds);
  const hapticsRef = useRef(haptics);
  useEffect(() => {
    soundsRef.current = sounds;
    hapticsRef.current = haptics;
  });

  // O(1) piece lookup: build position index once per boardState change
  const pieceIndex = useMemo(() => {
    const map = new Map<string, (typeof boardState.pieces)[0]>();
    boardState.pieces.forEach(p => map.set(`${p.position.row},${p.position.col}`, p));
    return map;
  }, [boardState.pieces]);

  useEffect(() => {
    if (pendingMove) {
      setSelectedSquare(pendingMove.from);
      setValidMoves([pendingMove.to]);
    } else {
      // Clear stale selection when move is confirmed — prevents the "selected" highlight
      // lingering on the empty source square after the piece has moved
      setSelectedSquare(null);
      setValidMoves([]);
    }
  }, [pendingMove]);

  const samePosition = (a: Position | null, b: Position | null) => a?.row === b?.row && a?.col === b?.col;

  const handlePromotion = useCallback((pieceType: ChessPieceType) => {
    if (!promotionMove) return;
    const move: ChessMove = { ...promotionMove, promotion: pieceType };
    soundsRef.current.playKingSound();
    hapticsRef.current.vibrateHeavy();
    onMoveSelected(move);
    setShowPromotion(null);
    setPromotionMove(null);
    setSelectedSquare(null);
    setValidMoves([]);
  }, [promotionMove, onMoveSelected]);

  // ── Reduced from 18 deps → 10 deps ────────────────────────────────────────
  const handleSquareClick = useCallback((position: Position) => {
    if (disabled || currentTurn !== playerColor) {
      hapticsRef.current.vibrateError();
      return;
    }

    const piece = pieceIndex.get(`${position.row},${position.col}`);
    const isSameSquare = samePosition(selectedSquare, position);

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
      if (selectedPiece?.type === ChessPieceType.PAWN && position.row === (playerColor === PlayerColor.RED ? 0 : 7)) {
        setShowPromotion(position);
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
  }, [disabled, currentTurn, playerColor, boardState, pieceIndex, selectedSquare, validMoves, onMoveSelected, isValidChessMove, getPossibleMoves]);

  const kingPosition = useMemo(() => {
    if (!isCheck) return null;
    for (const p of pieceIndex.values()) {
      if (p.type === ChessPieceType.KING && p.color === currentTurn) return p.position;
    }
    return null;
  }, [pieceIndex, currentTurn, isCheck]);

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
  const displayFiles = playerColor === PlayerColor.BLACK ? [...files].reverse() : files;
  const displayRanks = playerColor === PlayerColor.BLACK ? [...ranks].reverse() : ranks;

  return (
    <>
      <div className="board-3d-scene">
        <div className="board-3d-frame">
          {/* Top file labels */}
          <div className="board-3d-coords-row">
            {displayFiles.map(file => (
              <span key={`top-${file}`} className="board-3d-coord-label">{file}</span>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'row' }}>
            {/* Left rank labels */}
            <div className="board-3d-coords-col">
              {displayRanks.map(rank => (
                <span key={`left-${rank}`} className="board-3d-coord-label">{rank}</span>
              ))}
            </div>

            {/* Board grid */}
            <div className="board-3d-surface">
              {Array.from({ length: 8 }).map((_, dRow) => Array.from({ length: 8 }).map((_, dCol) => {
                const row = playerColor === PlayerColor.BLACK ? dRow : 7 - dRow;
                const col = playerColor === PlayerColor.BLACK ? 7 - dCol : dCol;
                const piece = pieceIndex.get(`${row},${col}`);
                const isDark = (row + col) % 2 === 1;
                const selected = (pendingMove?.from.row === row && pendingMove?.from.col === col) || (selectedSquare?.row === row && selectedSquare?.col === col);
                const valid = (pendingMove?.to.row === row && pendingMove?.to.col === col) || validMoves.some(m => m.row === row && m.col === col);
                const lastFrom = lastMove?.from.row === row && lastMove?.from.col === col;
                const lastTo = lastMove?.to.row === row && lastMove?.to.col === col;
                const inCheck = kingPosition?.row === row && kingPosition?.col === col;
                const isPending = pendingMove?.from.row === row && pendingMove?.from.col === col;

                return (
                  <ChessSquare
                    key={`${row}-${col}`}
                    row={row}
                    col={col}
                    piece={piece ? { type: piece.type, color: piece.color as PlayerColor } : undefined}
                    isDark={isDark}
                    selected={selected ?? false}
                    valid={valid ?? false}
                    lastFrom={lastFrom ?? false}
                    lastTo={lastTo ?? false}
                    inCheck={inCheck ?? false}
                    isPending={isPending ?? false}
                    onClick={handleSquareClick}
                  />
                );
              }))}
            </div>

            {/* Right rank labels */}
            <div className="board-3d-coords-col">
              {displayRanks.map(rank => (
                <span key={`right-${rank}`} className="board-3d-coord-label">{rank}</span>
              ))}
            </div>
          </div>

          {/* Bottom file labels */}
          <div className="board-3d-coords-row">
            {displayFiles.map(file => (
              <span key={`bottom-${file}`} className="board-3d-coord-label">{file}</span>
            ))}
          </div>
        </div>
      </div>

      {showPromotion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-[color:var(--card)] rounded-2xl p-6 shadow-2xl border border-[color:var(--card-border)]">
            <h3 className="text-lg font-bold text-[color:var(--text-primary)] mb-4 text-center">Promote Pawn</h3>
            <div className="flex gap-3">
              {[ChessPieceType.QUEEN, ChessPieceType.ROOK, ChessPieceType.BISHOP, ChessPieceType.KNIGHT].map(type => (
                <button key={type} onClick={() => handlePromotion(type)} className="w-14 h-14 flex items-center justify-center text-3xl bg-[color:var(--surface-elevated)] hover:bg-[color:var(--surface-elevated-hover)] rounded-xl transition-colors border border-[color:var(--card-border)]">
                  {PIECE_SYMBOLS[type]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
});
