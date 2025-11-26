import { Position, Move } from "@onchain-checkers/shared-types";

/**
 * Validates that a position is within the bounds of the board
 * @param position The position to validate
 * @param boardSize The size of the board (typically 8 or 10)
 * @returns true if the position is valid, false otherwise
 */
export function validatePosition(
  position: Position,
  boardSize: number,
): boolean {
  return (
    position.row >= 0 &&
    position.row < boardSize &&
    position.col >= 0 &&
    position.col < boardSize
  );
}

/**
 * Validates that both the from and to positions of a move are within bounds
 * @param move The move to validate
 * @param boardSize The size of the board
 * @returns true if both positions are valid, false otherwise
 */
export function validateMove(move: Move, boardSize: number): boolean {
  return (
    validatePosition(move.from, boardSize) &&
    validatePosition(move.to, boardSize)
  );
}

/**
 * Checks if a move is diagonal (required for most checkers variants except Turkish)
 * @param from The starting position
 * @param to The ending position
 * @returns true if the move is diagonal, false otherwise
 */
export function isDiagonalMove(from: Position, to: Position): boolean {
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);
  return rowDiff === colDiff && rowDiff > 0;
}

/**
 * Checks if a move is orthogonal (horizontal or vertical, used in Turkish checkers)
 * @param from The starting position
 * @param to The ending position
 * @returns true if the move is orthogonal, false otherwise
 */
export function isOrthogonalMove(from: Position, to: Position): boolean {
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);
  return (rowDiff > 0 && colDiff === 0) || (rowDiff === 0 && colDiff > 0);
}

/**
 * Calculates the distance between two positions
 * @param from The starting position
 * @param to The ending position
 * @returns The maximum of row distance and column distance
 */
export function getDistance(from: Position, to: Position): number {
  const rowDiff = Math.abs(to.row - from.row);
  const colDiff = Math.abs(to.col - from.col);
  return Math.max(rowDiff, colDiff);
}

/**
 * Checks if two positions are the same
 * @param a First position
 * @param b Second position
 * @returns true if positions are identical, false otherwise
 */
export function positionsEqual(
  a: Position | null,
  b: Position | null,
): boolean {
  if (!a || !b) return false;
  return a.row === b.row && a.col === b.col;
}

/**
 * Validates that a move is valid for the given board size and rule type
 * @param move The move to validate
 * @param boardSize The size of the board
 * @param allowOrthogonal Whether to allow orthogonal moves (Turkish checkers)
 * @returns An object with isValid flag and optional error reason
 */
export function validateMoveCoordinates(
  move: Move,
  boardSize: number,
  allowOrthogonal: boolean = false,
): { isValid: boolean; reason?: string } {
  // Check bounds
  if (!validateMove(move, boardSize)) {
    return {
      isValid: false,
      reason: "Move coordinates are out of bounds",
    };
  }

  // Check if move is to same position
  if (positionsEqual(move.from, move.to)) {
    return {
      isValid: false,
      reason: "Cannot move to the same position",
    };
  }

  // Check if move direction is valid
  if (allowOrthogonal) {
    if (
      !isDiagonalMove(move.from, move.to) &&
      !isOrthogonalMove(move.from, move.to)
    ) {
      return {
        isValid: false,
        reason: "Move must be diagonal or orthogonal",
      };
    }
  } else {
    if (!isDiagonalMove(move.from, move.to)) {
      return {
        isValid: false,
        reason: "Move must be diagonal",
      };
    }
  }

  return { isValid: true };
}
