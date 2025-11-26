import {
  BoardState,
  Move,
  RuleConfig,
  PlayerColor,
  PieceType,
  Position,
} from "@onchain-checkers/shared-types";
import {
  initializeBoard,
  getPieceAt,
  removePieceAt,
  shouldPromoteToKing,
  cloneBoard,
  hasAnyPieces,
  getPiecesByColor,
} from "./utils/board";
import { MoveValidator } from "./validator";

export interface GameResult {
  winner: PlayerColor | null;
  isDraw: boolean;
  reason: string;
}

export interface ApplyMoveResult {
  isValid: true;
  newBoard: BoardState;
  capturesAvailable: boolean;
  capturePosition: Position | null;
}

export interface ApplyMoveError {
  isValid: false;
  reason: string;
}

export type ApplyMoveResponse = ApplyMoveResult | ApplyMoveError;

export class GameEngine {
  private validator: MoveValidator;

  constructor(private config: RuleConfig) {
    this.validator = new MoveValidator(config);
  }

  /**
   * Initialize a new game board
   */
  initializeGame(): BoardState {
    return initializeBoard(this.config);
  }

  /**
   * Apply a move to the board
   * Returns the updated board state or null if move is invalid
   */
  applyMove(
    board: BoardState,
    move: Move,
    playerColor: PlayerColor,
  ): BoardState | null {
    const result = this.applyMoveWithContinuation(
      board,
      move,
      playerColor,
      null,
    );
    return result.isValid ? result.newBoard : null;
  }

  /**
   * Apply a move to the board with continuation capture detection
   * Returns enhanced result with capture continuation info or error if move is invalid
   */
  applyMoveWithContinuation(
    board: BoardState,
    move: Move,
    playerColor: PlayerColor,
    activeCapturePosition: Position | null,
  ): ApplyMoveResponse {
    // Validate the move (with active capture position context)
    const validation = this.validator.validateMove(
      board,
      move,
      playerColor,
      activeCapturePosition,
    );
    if (!validation.isValid) {
      return {
        isValid: false,
        reason: validation.reason || "Invalid move",
      };
    }

    // Clone board to avoid mutations
    const newBoard = cloneBoard(board);

    // Get the piece
    const piece = getPieceAt(newBoard, move.from);
    if (!piece) {
      return {
        isValid: false,
        reason: "No piece at source position",
      };
    }

    const wasCapture =
      validation.move.captures && validation.move.captures.length > 0;

    // Remove captured pieces
    if (wasCapture) {
      for (const capturePos of validation.move.captures!) {
        removePieceAt(newBoard, capturePos);
      }
    }

    // Move the piece
    piece.position = { ...move.to };

    // Check for promotion to king
    const wasPromotedBefore = piece.type === PieceType.KING;
    if (shouldPromoteToKing(piece, newBoard.boardSize)) {
      piece.type = PieceType.KING;
    }
    const wasPromotion = !wasPromotedBefore && piece.type === PieceType.KING;

    // Check for continuation captures (only if this was a capture move)
    let capturesAvailable = false;
    if (wasCapture && this.config.multipleCaptures) {
      capturesAvailable = this.checkContinuationCaptures(
        newBoard,
        piece.position,
        playerColor,
        wasPromotion,
      );
    }

    return {
      isValid: true,
      newBoard,
      capturesAvailable,
      capturePosition: capturesAvailable ? { ...piece.position } : null,
    };
  }

  /**
   * Check if the game has ended
   */
  checkGameEnd(board: BoardState, currentPlayer: PlayerColor): GameResult {
    const opponent =
      currentPlayer === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;

    // Check if opponent has no pieces left
    if (!hasAnyPieces(board, opponent)) {
      return {
        winner: currentPlayer,
        isDraw: false,
        reason: `${opponent} has no pieces remaining`,
      };
    }

    // Check if current player has no legal moves
    const hasLegalMoves = this.hasAnyLegalMoves(board, currentPlayer);
    if (!hasLegalMoves) {
      return {
        winner: opponent,
        isDraw: false,
        reason: `${currentPlayer} has no legal moves`,
      };
    }

    // Check for draw conditions (optional - could be implemented with move repetition tracking)
    // For now, game continues
    return {
      winner: null,
      isDraw: false,
      reason: "",
    };
  }

  /**
   * Check if a player has any legal moves available
   */
  hasAnyLegalMoves(board: BoardState, playerColor: PlayerColor): boolean {
    const pieces = getPiecesByColor(board, playerColor);

    for (const piece of pieces) {
      const legalMoves = this.validator.getAllLegalMoves(
        board,
        piece.position,
        playerColor,
      );
      if (legalMoves.length > 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get all legal moves for a player
   */
  getAllPlayerMoves(board: BoardState, playerColor: PlayerColor): Move[] {
    const pieces = getPiecesByColor(board, playerColor);
    const allMoves: Move[] = [];

    for (const piece of pieces) {
      const pieceMoves = this.validator.getAllLegalMoves(
        board,
        piece.position,
        playerColor,
      );
      allMoves.push(...pieceMoves);
    }

    return allMoves;
  }

  /**
   * Get legal moves for a specific piece
   */
  getPieceMoves(
    board: BoardState,
    from: { row: number; col: number },
    playerColor: PlayerColor,
  ): Move[] {
    return this.validator.getAllLegalMoves(board, from, playerColor);
  }

  /**
   * Validate a move without applying it
   */
  isValidMove(
    board: BoardState,
    move: Move,
    playerColor: PlayerColor,
  ): boolean {
    const validation = this.validator.validateMove(board, move, playerColor);
    return validation.isValid;
  }

  /**
   * Check if a piece has continuation captures available after a capture move
   * This is used to determine if a multi-jump sequence must continue
   */
  checkContinuationCaptures(
    board: BoardState,
    position: Position,
    playerColor: PlayerColor,
    wasPromotion: boolean,
  ): boolean {
    // If the piece was just promoted to king, it cannot continue capturing
    if (wasPromotion) {
      return false;
    }

    // Get all capture moves available from this position
    const captures = this.validator.getAvailableCaptures(board, position);

    return captures.length > 0;
  }

  /**
   * Get rule configuration
   */
  getRuleConfig(): RuleConfig {
    return this.config;
  }

  /**
   * Count pieces for each player
   */
  getPieceCounts(board: BoardState): {
    red: number;
    black: number;
    redKings: number;
    blackKings: number;
  } {
    const redPieces = getPiecesByColor(board, PlayerColor.RED);
    const blackPieces = getPiecesByColor(board, PlayerColor.BLACK);

    return {
      red: redPieces.length,
      black: blackPieces.length,
      redKings: redPieces.filter((p) => p.type === PieceType.KING).length,
      blackKings: blackPieces.filter((p) => p.type === PieceType.KING).length,
    };
  }
}
