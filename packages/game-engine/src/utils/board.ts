import {
  BoardState,
  Piece,
  Position,
  PlayerColor,
  PieceType,
  RuleConfig,
} from "@onchain-checkers/shared-types";

/**
 * Initialize a new board based on rule configuration
 */
export function initializeBoard(config: RuleConfig): BoardState {
  const pieces: Piece[] = [];
  const { boardSize, rows } = config;

  // Place red pieces (bottom)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < boardSize; col++) {
      if ((row + col) % 2 === 1) {
        pieces.push({
          color: PlayerColor.RED,
          type: PieceType.REGULAR,
          position: { row, col },
        });
      }
    }
  }

  // Place black pieces (top)
  for (let row = boardSize - rows; row < boardSize; row++) {
    for (let col = 0; col < boardSize; col++) {
      if ((row + col) % 2 === 1) {
        pieces.push({
          color: PlayerColor.BLACK,
          type: PieceType.REGULAR,
          position: { row, col },
        });
      }
    }
  }

  return {
    pieces,
    boardSize,
  };
}

/**
 * Get piece at a specific position
 */
export function getPieceAt(
  board: BoardState,
  position: Position
): Piece | null {
  return (
    board.pieces.find(
      (p) => p.position.row === position.row && p.position.col === position.col
    ) || null
  );
}

/**
 * Remove piece at a specific position
 */
export function removePieceAt(board: BoardState, position: Position): void {
  const index = board.pieces.findIndex(
    (p) => p.position.row === position.row && p.position.col === position.col
  );
  if (index !== -1) {
    board.pieces.splice(index, 1);
  }
}

/**
 * Check if position is within board bounds
 */
export function isValidPosition(board: BoardState, position: Position): boolean {
  return (
    position.row >= 0 &&
    position.row < board.boardSize &&
    position.col >= 0 &&
    position.col < board.boardSize
  );
}

/**
 * Check if a piece should be promoted to king
 */
export function shouldPromoteToKing(
  piece: Piece,
  boardSize: number
): boolean {
  if (piece.type === PieceType.KING) return false;

  if (piece.color === PlayerColor.RED) {
    return piece.position.row === boardSize - 1;
  } else {
    return piece.position.row === 0;
  }
}

/**
 * Clone board state
 */
export function cloneBoard(board: BoardState): BoardState {
  return {
    pieces: board.pieces.map((p) => ({
      ...p,
      position: { ...p.position },
    })),
    boardSize: board.boardSize,
  };
}

/**
 * Get all pieces of a specific color
 */
export function getPiecesByColor(
  board: BoardState,
  color: PlayerColor
): Piece[] {
  return board.pieces.filter((p) => p.color === color);
}

/**
 * Check if player has any pieces left
 */
export function hasAnyPieces(board: BoardState, color: PlayerColor): boolean {
  return board.pieces.some((p) => p.color === color);
}

/**
 * Calculate distance between two positions
 */
export function getDistance(from: Position, to: Position): number {
  return Math.max(
    Math.abs(to.row - from.row),
    Math.abs(to.col - from.col)
  );
}

/**
 * Get direction vector between two positions
 */
export function getDirection(
  from: Position,
  to: Position
): { rowDir: number; colDir: number } {
  const rowDiff = to.row - from.row;
  const colDiff = to.col - from.col;

  return {
    rowDir: rowDiff === 0 ? 0 : rowDiff / Math.abs(rowDiff),
    colDir: colDiff === 0 ? 0 : colDiff / Math.abs(colDiff),
  };
}

/**
 * Get positions between two positions (for capture detection)
 */
export function getPositionsBetween(
  from: Position,
  to: Position
): Position[] {
  const positions: Position[] = [];
  const { rowDir, colDir } = getDirection(from, to);

  let current = { row: from.row + rowDir, col: from.col + colDir };

  while (current.row !== to.row || current.col !== to.col) {
    positions.push({ ...current });
    current.row += rowDir;
    current.col += colDir;
  }

  return positions;
}
