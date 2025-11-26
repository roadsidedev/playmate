"use client";

import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  ChessBoardState,
  ChessMove,
  ChessPieceType,
  PlayerColor,
  Position,
  Move,
} from "@onchain-checkers/shared-types";
import { useHapticFeedback, useSoundEffects } from "@/lib/useSoundEffects";

interface ChessBoardProps {
  boardState: ChessBoardState;
  currentTurn: PlayerColor | null;
  playerColor: PlayerColor;
  pendingMove: Move | null;
  lastMove: Move | null;
  onMoveSelected: (move: ChessMove | null) => void;
  disabled?: boolean;
  isCheck?: boolean;
}

// Chess piece unicode symbols - using outlined symbols for all pieces
// CSS will handle coloring and filling via text-stroke
const PIECE_SYMBOLS: Record<ChessPieceType, string> = {
  [ChessPieceType.KING]: "♔",
  [ChessPieceType.QUEEN]: "♕",
  [ChessPieceType.ROOK]: "♖",
  [ChessPieceType.BISHOP]: "♗",
  [ChessPieceType.KNIGHT]: "♘",
  [ChessPieceType.PAWN]: "♙",
};

// Simple chess move validation for client-side
function isValidChessMove(
  board: ChessBoardState,
  from: Position,
  to: Position,
  playerColor: PlayerColor,
): ChessMove | null {
  const piece = board.pieces.find(
    (p) => p.position.row === from.row && p.position.col === from.col,
  );

  if (!piece || piece.color !== playerColor) return null;

  // Basic move validation (server will do full validation)
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);

  // Check if destination has own piece
  const destPiece = board.pieces.find(
    (p) => p.position.row === to.row && p.position.col === to.col,
  );
  if (destPiece && destPiece.color === playerColor) return null;

  const isCapture = destPiece && destPiece.color !== playerColor;

  // Create move object
  const move: ChessMove = {
    from,
    to,
    piece: piece.type,
    captures: isCapture ? [to] : undefined,
  };

  // Check for pawn promotion
  if (piece.type === ChessPieceType.PAWN) {
    const promotionRow = playerColor === PlayerColor.RED ? 0 : 7;
    if (to.row === promotionRow) {
      move.promotion = ChessPieceType.QUEEN; // Default to queen
    }
  }

  // Check for castling
  if (piece.type === ChessPieceType.KING && colDiff === 2) {
    move.isCastling = to.col > from.col ? "kingside" : "queenside";
  }

  // Check for en passant
  if (
    piece.type === ChessPieceType.PAWN &&
    board.enPassantTarget &&
    to.row === board.enPassantTarget.row &&
    to.col === board.enPassantTarget.col
  ) {
    move.isEnPassant = true;
    move.captures = [{ row: from.row, col: to.col }];
  }

  return move;
}

// Get all possible moves for a piece (simplified for UI highlighting)
function getPossibleMoves(
  board: ChessBoardState,
  position: Position,
  playerColor: PlayerColor,
): Position[] {
  const piece = board.pieces.find(
    (p) => p.position.row === position.row && p.position.col === position.col,
  );

  if (!piece || piece.color !== playerColor) return [];

  const moves: Position[] = [];
  const { row, col } = position;

  // Simple move generation for UI (server validates fully)
  switch (piece.type) {
    case ChessPieceType.PAWN: {
      const direction = playerColor === PlayerColor.RED ? -1 : 1;
      const startRow = playerColor === PlayerColor.RED ? 6 : 1;

      // Forward moves
      const forward = { row: row + direction, col };
      if (forward.row >= 0 && forward.row < 8) {
        if (
          !board.pieces.find(
            (p) =>
              p.position.row === forward.row && p.position.col === forward.col,
          )
        ) {
          moves.push(forward);
          // Double move from start
          if (row === startRow) {
            const doubleForward = { row: row + 2 * direction, col };
            if (
              !board.pieces.find(
                (p) =>
                  p.position.row === doubleForward.row &&
                  p.position.col === doubleForward.col,
              )
            ) {
              moves.push(doubleForward);
            }
          }
        }
      }

      // Captures
      for (const dc of [-1, 1]) {
        const capture = { row: row + direction, col: col + dc };
        if (
          capture.row >= 0 &&
          capture.row < 8 &&
          capture.col >= 0 &&
          capture.col < 8
        ) {
          const target = board.pieces.find(
            (p) =>
              p.position.row === capture.row && p.position.col === capture.col,
          );
          if (target && target.color !== playerColor) {
            moves.push(capture);
          }
          // En passant
          if (
            board.enPassantTarget?.row === capture.row &&
            board.enPassantTarget?.col === capture.col
          ) {
            moves.push(capture);
          }
        }
      }
      break;
    }

    case ChessPieceType.KNIGHT: {
      const knightMoves = [
        [-2, -1],
        [-2, 1],
        [-1, -2],
        [-1, 2],
        [1, -2],
        [1, 2],
        [2, -1],
        [2, 1],
      ];
      for (const [dr, dc] of knightMoves) {
        const newPos = { row: row + dr, col: col + dc };
        if (
          newPos.row >= 0 &&
          newPos.row < 8 &&
          newPos.col >= 0 &&
          newPos.col < 8
        ) {
          const target = board.pieces.find(
            (p) =>
              p.position.row === newPos.row && p.position.col === newPos.col,
          );
          if (!target || target.color !== playerColor) {
            moves.push(newPos);
          }
        }
      }
      break;
    }

    case ChessPieceType.BISHOP: {
      const directions = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of directions) {
        for (let i = 1; i < 8; i++) {
          const newPos = { row: row + dr * i, col: col + dc * i };
          if (
            newPos.row < 0 ||
            newPos.row >= 8 ||
            newPos.col < 0 ||
            newPos.col >= 8
          )
            break;
          const target = board.pieces.find(
            (p) =>
              p.position.row === newPos.row && p.position.col === newPos.col,
          );
          if (target) {
            if (target.color !== playerColor) moves.push(newPos);
            break;
          }
          moves.push(newPos);
        }
      }
      break;
    }

    case ChessPieceType.ROOK: {
      const directions = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of directions) {
        for (let i = 1; i < 8; i++) {
          const newPos = { row: row + dr * i, col: col + dc * i };
          if (
            newPos.row < 0 ||
            newPos.row >= 8 ||
            newPos.col < 0 ||
            newPos.col >= 8
          )
            break;
          const target = board.pieces.find(
            (p) =>
              p.position.row === newPos.row && p.position.col === newPos.col,
          );
          if (target) {
            if (target.color !== playerColor) moves.push(newPos);
            break;
          }
          moves.push(newPos);
        }
      }
      break;
    }

    case ChessPieceType.QUEEN: {
      const directions = [
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [0, 1],
        [1, -1],
        [1, 0],
        [1, 1],
      ];
      for (const [dr, dc] of directions) {
        for (let i = 1; i < 8; i++) {
          const newPos = { row: row + dr * i, col: col + dc * i };
          if (
            newPos.row < 0 ||
            newPos.row >= 8 ||
            newPos.col < 0 ||
            newPos.col >= 8
          )
            break;
          const target = board.pieces.find(
            (p) =>
              p.position.row === newPos.row && p.position.col === newPos.col,
          );
          if (target) {
            if (target.color !== playerColor) moves.push(newPos);
            break;
          }
          moves.push(newPos);
        }
      }
      break;
    }

    case ChessPieceType.KING: {
      const directions = [
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [0, 1],
        [1, -1],
        [1, 0],
        [1, 1],
      ];
      for (const [dr, dc] of directions) {
        const newPos = { row: row + dr, col: col + dc };
        if (
          newPos.row >= 0 &&
          newPos.row < 8 &&
          newPos.col >= 0 &&
          newPos.col < 8
        ) {
          const target = board.pieces.find(
            (p) =>
              p.position.row === newPos.row && p.position.col === newPos.col,
          );
          if (!target || target.color !== playerColor) {
            moves.push(newPos);
          }
        }
      }
      // Castling
      if (!piece.hasMoved) {
        const kingRow = playerColor === PlayerColor.RED ? 7 : 0;
        if (row === kingRow && col === 4) {
          // Kingside
          if (
            (playerColor === PlayerColor.RED
              ? board.castlingRights.whiteKingSide
              : board.castlingRights.blackKingSide) &&
            !board.pieces.find(
              (p) => p.position.row === kingRow && p.position.col === 5,
            ) &&
            !board.pieces.find(
              (p) => p.position.row === kingRow && p.position.col === 6,
            )
          ) {
            moves.push({ row: kingRow, col: 6 });
          }
          // Queenside
          if (
            (playerColor === PlayerColor.RED
              ? board.castlingRights.whiteQueenSide
              : board.castlingRights.blackQueenSide) &&
            !board.pieces.find(
              (p) => p.position.row === kingRow && p.position.col === 1,
            ) &&
            !board.pieces.find(
              (p) => p.position.row === kingRow && p.position.col === 2,
            ) &&
            !board.pieces.find(
              (p) => p.position.row === kingRow && p.position.col === 3,
            )
          ) {
            moves.push({ row: kingRow, col: 2 });
          }
        }
      }
      break;
    }
  }

  return moves;
}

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

  const { playClickSound, playMoveSound, playCaptureSound, playKingSound } =
    useSoundEffects();
  const { vibrateLight, vibrateMedium, vibrateHeavy, vibrateError } =
    useHapticFeedback();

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

  const handlePromotion = useCallback(
    (pieceType: ChessPieceType) => {
      if (!promotionMove) return;

      const move: ChessMove = {
        ...promotionMove,
        promotion: pieceType,
      };

      playKingSound();
      vibrateHeavy();
      onMoveSelected(move);
      setShowPromotion(null);
      setPromotionMove(null);
      setSelectedSquare(null);
      setValidMoves([]);
    },
    [promotionMove, onMoveSelected, playKingSound, vibrateHeavy],
  );

  const handleSquareClick = useCallback(
    (position: Position) => {
      if (disabled || currentTurn !== playerColor) {
        vibrateError();
        return;
      }

      const piece = boardState.pieces.find(
        (p) =>
          p.position.row === position.row && p.position.col === position.col,
      );
      const isSameSquare = samePosition(selectedSquare, position);

      // Selecting own piece
      if (piece && piece.color === playerColor) {
        playClickSound();
        vibrateLight();

        if (isSameSquare) {
          setSelectedSquare(null);
          setValidMoves([]);
          onMoveSelected(null);
          return;
        }

        setSelectedSquare(position);
        const moves = getPossibleMoves(boardState, position, playerColor);
        setValidMoves(moves);
        onMoveSelected(null);
        return;
      }

      // Clicking on opponent's piece without selection
      if (piece && piece.color !== playerColor && !selectedSquare) {
        vibrateError();
        return;
      }

      // Making a move
      if (selectedSquare) {
        const isValidDestination = validMoves.some(
          (m) => m.row === position.row && m.col === position.col,
        );

        if (!isValidDestination) {
          vibrateError();
          return;
        }

        const move = isValidChessMove(
          boardState,
          selectedSquare,
          position,
          playerColor,
        );
        if (!move) {
          vibrateError();
          return;
        }

        // Check if this is a pawn promotion
        const selectedPiece = boardState.pieces.find(
          (p) =>
            p.position.row === selectedSquare.row &&
            p.position.col === selectedSquare.col,
        );
        if (selectedPiece?.type === ChessPieceType.PAWN) {
          const promotionRow = playerColor === PlayerColor.RED ? 0 : 7;
          if (position.row === promotionRow) {
            setShowPromotion(position);
            setPromotionMove(move);
            return;
          }
        }

        const isCapture = move.captures && move.captures.length > 0;

        if (move.isCastling) {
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
        setSelectedSquare(null);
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
      onMoveSelected,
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

  // Find king position for check highlight
  const kingPosition = useMemo(() => {
    if (!isCheck) return null;
    const king = boardState.pieces.find(
      (p) => p.type === ChessPieceType.KING && p.color === currentTurn,
    );
    return king?.position || null;
  }, [boardState, currentTurn, isCheck]);

  const isKingInCheck = (position: Position): boolean => {
    return (
      kingPosition !== null &&
      kingPosition.row === position.row &&
      kingPosition.col === position.col
    );
  };

  // Generate coordinate labels based on player perspective
  const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];

  // For BLACK player, reverse both files and ranks
  const displayFiles =
    playerColor === PlayerColor.BLACK ? [...files].reverse() : files;
  const displayRanks =
    playerColor === PlayerColor.BLACK ? [...ranks].reverse() : ranks;

  return (
    <>
      <div className="chess-board-container">
        {/* Top file labels (a-h) */}
        <div className="chess-coordinates-row top">
          <div className="chess-coordinate-corner"></div>
          {displayFiles.map((file, index) => (
            <div key={`top-${file}`} className="chess-coordinate-file">
              {file}
            </div>
          ))}
          <div className="chess-coordinate-corner"></div>
        </div>

        {/* Main board with rank labels */}
        <div className="chess-board-with-ranks">
          {/* Left rank labels */}
          <div className="chess-coordinates-col">
            {displayRanks.map((rank) => (
              <div key={`left-${rank}`} className="chess-coordinate-rank">
                {rank}
              </div>
            ))}
          </div>

          {/* Chess board */}
          <div className="chess-board">
            {Array.from({ length: 8 }).map((_, displayRow) =>
              Array.from({ length: 8 }).map((_, displayCol) => {
                // DYNAMIC COORDINATE TRANSFORMATION: Each player sees their pieces at bottom
                // Chess board: row 0 = rank 8 (black back), row 7 = rank 1 (white back)
                // WHITE/RED pieces start at rows 6-7, BLACK pieces start at rows 0-1
                let boardRow: number;
                let boardCol: number;

                if (playerColor === PlayerColor.BLACK) {
                  // BLACK player: Apply 180° rotation (flip both rows AND columns)
                  // Display row 7 (bottom) → board row 0 (black back rank)
                  boardRow = 7 - displayRow;
                  boardCol = 7 - displayCol;
                } else {
                  // RED/WHITE player: Standard orientation (no flip)
                  // Display row 7 (bottom) → board row 7 (white back rank)
                  boardRow = displayRow;
                  boardCol = displayCol;
                }

                const position: Position = { row: boardRow, col: boardCol };
                const piece = boardState.pieces.find(
                  (p) =>
                    p.position.row === position.row &&
                    p.position.col === position.col,
                );
                const isDark = (position.row + position.col) % 2 === 1;
                const selected = isSelectedSquare(position);
                const valid = isValidMoveSquare(position);
                const lastFrom = isLastMoveFrom(position);
                const lastTo = isLastMoveTo(position);
                const inCheck = isKingInCheck(position);

                return (
                  <div
                    key={`${position.row}-${position.col}`}
                    className={`chess-square ${isDark ? "dark" : "light"} ${
                      selected ? "selected" : ""
                    } ${valid ? "valid-move" : ""} ${
                      lastFrom ? "last-move-from" : ""
                    } ${lastTo ? "last-move-to" : ""} ${inCheck ? "in-check" : ""}`}
                    onClick={() => handleSquareClick(position)}
                  >
                    {piece && (
                      <div
                        className={`chess-piece ${piece.color} ${
                          pendingMove &&
                          pendingMove.from.row === position.row &&
                          pendingMove.from.col === position.col
                            ? "pending"
                            : ""
                        }`}
                      >
                        {PIECE_SYMBOLS[piece.type]}
                      </div>
                    )}
                  </div>
                );
              }),
            )}
          </div>

          {/* Right rank labels */}
          <div className="chess-coordinates-col">
            {displayRanks.map((rank) => (
              <div key={`right-${rank}`} className="chess-coordinate-rank">
                {rank}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom file labels (a-h) */}
        <div className="chess-coordinates-row bottom">
          <div className="chess-coordinate-corner"></div>
          {displayFiles.map((file) => (
            <div key={`bottom-${file}`} className="chess-coordinate-file">
              {file}
            </div>
          ))}
          <div className="chess-coordinate-corner"></div>
        </div>
      </div>

      {/* Promotion Dialog */}
      {showPromotion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-[color:var(--card)] rounded-2xl p-6 shadow-2xl border border-[color:var(--card-border)]">
            <h3 className="text-lg font-bold text-[color:var(--text-primary)] mb-4 text-center">
              Promote Pawn
            </h3>
            <div className="flex gap-3">
              {[
                ChessPieceType.QUEEN,
                ChessPieceType.ROOK,
                ChessPieceType.BISHOP,
                ChessPieceType.KNIGHT,
              ].map((pieceType) => (
                <button
                  key={pieceType}
                  onClick={() => handlePromotion(pieceType)}
                  className="w-14 h-14 flex items-center justify-center text-3xl bg-[color:var(--surface-elevated)] hover:bg-[color:var(--surface-elevated-hover)] rounded-xl transition-colors border border-[color:var(--card-border)]"
                >
                  {PIECE_SYMBOLS[pieceType]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
});
