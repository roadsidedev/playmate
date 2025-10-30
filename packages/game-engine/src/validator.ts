import {
  BoardState,
  Move,
  ValidMove,
  RuleConfig,
  PlayerColor,
  PieceType,
  Position,
} from "@onchain-checkers/shared-types";
import {
  getPieceAt,
  isValidPosition,
  getDirection,
  getDistance,
  getPositionsBetween,
  cloneBoard,
} from "./utils/board";

export class MoveValidator {
  constructor(private config: RuleConfig) {}

  /**
   * Validate if a move is legal
   */
  validateMove(
    board: BoardState,
    move: Move,
    playerColor: PlayerColor
  ): ValidMove {
    const piece = getPieceAt(board, move.from);

    // Check if there's a piece at the source position
    if (!piece) {
      return {
        move,
        isValid: false,
        reason: "No piece at source position",
      };
    }

    // Check if piece belongs to the player
    if (piece.color !== playerColor) {
      return {
        move,
        isValid: false,
        reason: "Piece does not belong to player",
      };
    }

    // Check if destination is valid
    if (!isValidPosition(board, move.to)) {
      return {
        move,
        isValid: false,
        reason: "Destination is out of bounds",
      };
    }

    // Check if destination is empty
    if (getPieceAt(board, move.to)) {
      return {
        move,
        isValid: false,
        reason: "Destination is occupied",
      };
    }

    const distance = getDistance(move.from, move.to);
    const direction = getDirection(move.from, move.to);

    // Check if it's a diagonal move (or orthogonal for Turkish checkers)
    if (!this.isValidDirection(direction)) {
      return {
        move,
        isValid: false,
        reason: "Invalid move direction",
      };
    }

    // Determine if it's a capture move
    const isCapture = distance > 1 || (move.captures && move.captures.length > 0);

    if (isCapture) {
      return this.validateCaptureMove(board, move, piece);
    } else {
      return this.validateSimpleMove(board, move, piece);
    }
  }

  /**
   * Validate a simple (non-capture) move
   */
  private validateSimpleMove(
    board: BoardState,
    move: Move,
    piece: any
  ): ValidMove {
    const distance = getDistance(move.from, move.to);
    const direction = getDirection(move.from, move.to);

    // Check if mandatory capture rule requires a capture
    if (this.config.mandatoryCapture) {
      const hasCaptures = this.hasAvailableCaptures(board, piece.color);
      if (hasCaptures) {
        return {
          move,
          isValid: false,
          reason: "Must make a capture move when available",
        };
      }
    }

    // Regular piece movement
    if (piece.type === PieceType.REGULAR) {
      // Check distance (regular pieces move 1 square)
      if (distance !== 1) {
        return {
          move,
          isValid: false,
          reason: "Regular pieces can only move 1 square",
        };
      }

      // Check forward movement
      if (!this.isForwardMove(piece.color, direction)) {
        return {
          move,
          isValid: false,
          reason: "Regular pieces can only move forward",
        };
      }

      return { move, isValid: true };
    }

    // King piece movement
    if (piece.type === PieceType.KING) {
      if (this.config.flyingKings) {
        // Flying kings can move any distance
        const betweenPositions = getPositionsBetween(move.from, move.to);
        for (const pos of betweenPositions) {
          if (getPieceAt(board, pos)) {
            return {
              move,
              isValid: false,
              reason: "Path is blocked",
            };
          }
        }
      } else {
        // Non-flying kings move 1 square
        if (distance !== 1) {
          return {
            move,
            isValid: false,
            reason: "Kings can only move 1 square",
          };
        }
      }

      return { move, isValid: true };
    }

    return { move, isValid: false, reason: "Unknown piece type" };
  }

  /**
   * Validate a capture move
   */
  private validateCaptureMove(
    board: BoardState,
    move: Move,
    piece: any
  ): ValidMove {
    const direction = getDirection(move.from, move.to);
    const betweenPositions = getPositionsBetween(move.from, move.to);

    // Check if backward capture is allowed
    if (!this.config.backwardCapture && piece.type === PieceType.REGULAR) {
      if (!this.isForwardMove(piece.color, direction)) {
        // Check if men can capture backward
        if (!this.config.menCaptureBackward) {
          return {
            move,
            isValid: false,
            reason: "Cannot capture backward",
          };
        }
      }
    }

    // Count captured pieces
    let capturedCount = 0;
    const capturedPositions: Position[] = [];

    for (const pos of betweenPositions) {
      const capturedPiece = getPieceAt(board, pos);
      if (capturedPiece) {
        if (capturedPiece.color === piece.color) {
          return {
            move,
            isValid: false,
            reason: "Cannot jump over own pieces",
          };
        }
        capturedCount++;
        capturedPositions.push(pos);
      }
    }

    // Must capture at least one piece
    if (capturedCount === 0) {
      return {
        move,
        isValid: false,
        reason: "No piece to capture",
      };
    }

    // For non-flying kings, only one piece can be captured
    if (!this.config.flyingKings && capturedCount > 1) {
      return {
        move,
        isValid: false,
        reason: "Can only capture one piece at a time",
      };
    }

    return {
      move: { ...move, captures: capturedPositions },
      isValid: true,
    };
  }

  /**
   * Check if direction is valid for the rule set
   */
  private isValidDirection(direction: {
    rowDir: number;
    colDir: number;
  }): boolean {
    // Turkish checkers allows orthogonal movement
    if (this.config.ruleType === "turkish") {
      return (
        (Math.abs(direction.rowDir) === 1 && direction.colDir === 0) ||
        (direction.rowDir === 0 && Math.abs(direction.colDir) === 1)
      );
    }

    // All other variants use diagonal movement
    return (
      Math.abs(direction.rowDir) === 1 && Math.abs(direction.colDir) === 1
    );
  }

  /**
   * Check if move is forward for the piece color
   */
  private isForwardMove(
    color: PlayerColor,
    direction: { rowDir: number; colDir: number }
  ): boolean {
    if (color === PlayerColor.RED) {
      return direction.rowDir > 0;
    } else {
      return direction.rowDir < 0;
    }
  }

  /**
   * Check if player has any available captures
   */
  private hasAvailableCaptures(
    board: BoardState,
    playerColor: PlayerColor
  ): boolean {
    const pieces = board.pieces.filter((p) => p.color === playerColor);

    for (const piece of pieces) {
      const captures = this.getAvailableCaptures(board, piece.position);
      if (captures.length > 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get all available capture moves for a piece
   */
  private getAvailableCaptures(board: BoardState, from: Position): Move[] {
    const piece = getPieceAt(board, from);
    if (!piece) return [];

    const captures: Move[] = [];
    const directions = this.getDirections();

    for (const dir of directions) {
      if (this.config.flyingKings && piece.type === PieceType.KING) {
        // Flying king can capture at any distance
        this.findFlyingKingCaptures(board, piece, dir, captures);
      } else {
        // Regular piece or non-flying king captures adjacent
        this.findAdjacentCaptures(board, piece, dir, captures);
      }
    }

    return captures;
  }

  /**
   * Get movement directions based on rule set
   */
  private getDirections(): Array<{ rowDir: number; colDir: number }> {
    if (this.config.ruleType === "turkish") {
      return [
        { rowDir: -1, colDir: 0 },
        { rowDir: 1, colDir: 0 },
        { rowDir: 0, colDir: -1 },
        { rowDir: 0, colDir: 1 },
      ];
    }

    return [
      { rowDir: -1, colDir: -1 },
      { rowDir: -1, colDir: 1 },
      { rowDir: 1, colDir: -1 },
      { rowDir: 1, colDir: 1 },
    ];
  }

  private findFlyingKingCaptures(
    board: BoardState,
    piece: any,
    direction: { rowDir: number; colDir: number },
    captures: Move[]
  ): void {
    let foundOpponent = false;
    let opponentPos: Position | null = null;
    let current = {
      row: piece.position.row + direction.rowDir,
      col: piece.position.col + direction.colDir,
    };

    while (isValidPosition(board, current)) {
      const targetPiece = getPieceAt(board, current);

      if (targetPiece) {
        if (targetPiece.color === piece.color) {
          break; // Blocked by own piece
        }
        if (foundOpponent) {
          break; // Already found an opponent
        }
        foundOpponent = true;
        opponentPos = { ...current };
      } else if (foundOpponent) {
        // Empty square after opponent
        captures.push({
          from: piece.position,
          to: { ...current },
          captures: [opponentPos!],
        });
      }

      current.row += direction.rowDir;
      current.col += direction.colDir;
    }
  }

  private findAdjacentCaptures(
    board: BoardState,
    piece: any,
    direction: { rowDir: number; colDir: number },
    captures: Move[]
  ): void {
    const jumpOver = {
      row: piece.position.row + direction.rowDir,
      col: piece.position.col + direction.colDir,
    };
    const landOn = {
      row: jumpOver.row + direction.rowDir,
      col: jumpOver.col + direction.colDir,
    };

    if (!isValidPosition(board, jumpOver) || !isValidPosition(board, landOn)) {
      return;
    }

    const jumpOverPiece = getPieceAt(board, jumpOver);
    const landOnPiece = getPieceAt(board, landOn);

    if (
      jumpOverPiece &&
      jumpOverPiece.color !== piece.color &&
      !landOnPiece
    ) {
      captures.push({
        from: piece.position,
        to: landOn,
        captures: [jumpOver],
      });
    }
  }

  /**
   * Get all legal moves for a piece
   */
  getAllLegalMoves(
    board: BoardState,
    position: Position,
    playerColor: PlayerColor
  ): Move[] {
    const piece = getPieceAt(board, position);
    if (!piece || piece.color !== playerColor) return [];

    const legalMoves: Move[] = [];
    const directions = this.getDirections();

    // Check for captures first (mandatory in most variants)
    const captures = this.getAvailableCaptures(board, position);
    if (captures.length > 0 && this.config.mandatoryCapture) {
      return captures;
    }

    // Generate all possible simple moves
    for (const dir of directions) {
      if (this.config.flyingKings && piece.type === PieceType.KING) {
        // Flying kings
        let distance = 1;
        while (distance < board.boardSize) {
          const to = {
            row: position.row + dir.rowDir * distance,
            col: position.col + dir.colDir * distance,
          };

          if (!isValidPosition(board, to)) break;
          if (getPieceAt(board, to)) break;

          const move: Move = { from: position, to };
          const validation = this.validateMove(board, move, playerColor);
          if (validation.isValid) {
            legalMoves.push(move);
          }

          distance++;
        }
      } else {
        // Regular pieces and non-flying kings
        const to = {
          row: position.row + dir.rowDir,
          col: position.col + dir.colDir,
        };

        if (isValidPosition(board, to) && !getPieceAt(board, to)) {
          const move: Move = { from: position, to };
          const validation = this.validateMove(board, move, playerColor);
          if (validation.isValid) {
            legalMoves.push(move);
          }
        }
      }
    }

    // Include captures even if simple moves exist (unless mandatory)
    if (!this.config.mandatoryCapture) {
      legalMoves.push(...captures);
    }

    return legalMoves;
  }
}
