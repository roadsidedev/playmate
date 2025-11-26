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
  removePieceAt,
  shouldPromoteToKing,
} from "./utils/board";
import { validateMoveCoordinates } from "./utils/coordinates";

export class MoveValidator {
  constructor(private config: RuleConfig) {}

  /**
   * Validate if a move is legal
   */
  validateMove(
    board: BoardState,
    move: Move,
    playerColor: PlayerColor,
    activeCapturePosition: Position | null = null,
  ): ValidMove {
    const piece = getPieceAt(board, move.from);

    // If there's an active capture position, the move MUST be from that position
    if (activeCapturePosition) {
      if (
        move.from.row !== activeCapturePosition.row ||
        move.from.col !== activeCapturePosition.col
      ) {
        return {
          move,
          isValid: false,
          reason: "Must continue multi-jump capture with the same piece",
        };
      }
    }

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

    // Validate move coordinates and direction early
    // Skip this check for capture moves - they will be validated by capture-specific logic
    // Multi-capture sequences may have non-linear total paths (e.g., (4,9) -> (5,8) -> (6,3))
    const isLikelyCapture = move.captures && move.captures.length > 0;
    if (!isLikelyCapture) {
      const allowOrthogonal = this.config.allowOrthogonalMovement;
      const coordValidation = validateMoveCoordinates(
        move,
        board.boardSize,
        allowOrthogonal,
      );
      if (!coordValidation.isValid) {
        return {
          move,
          isValid: false,
          reason: coordValidation.reason || "Invalid move coordinates",
        };
      }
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

    // Check if it's a diagonal move (or orthogonal for variants that allow it)
    if (!this.isValidDirection(direction)) {
      return {
        move,
        isValid: false,
        reason: "Invalid move direction",
      };
    }

    // Determine if it's a capture move
    // For flying kings, distance > 1 doesn't automatically mean capture
    let isCapture = false;
    if (move.captures && move.captures.length > 0) {
      isCapture = true;
    } else if (distance > 1) {
      // Check if there are pieces between from and to
      const betweenPositions = getPositionsBetween(move.from, move.to);
      isCapture = betweenPositions.some(
        (pos) => getPieceAt(board, pos) !== null,
      );
    }

    if (isCapture) {
      // For multi-capture variants, use efficient path validation
      if (this.config.multipleCaptures) {
        // OPTIMIZATION: If captures array is provided by client, validate that specific path
        // instead of searching all possible paths (much faster!)
        if (move.captures && move.captures.length > 0) {
          const isValidPath = this.validateProvidedCapturePath(
            board,
            move,
            piece,
            playerColor,
          );

          if (isValidPath) {
            return { move, isValid: true };
          } else {
            return {
              move,
              isValid: false,
              reason: "Provided capture path is invalid",
            };
          }
        }

        // Fallback: Try to find a valid capture path to the destination (expensive)
        const captureResult = this.findCapturePathToDestination(
          board,
          piece,
          move.from,
          move.to,
          playerColor,
        );

        if (captureResult) {
          return { move: captureResult, isValid: true };
        } else {
          return {
            move,
            isValid: false,
            reason: "Move does not match any valid capture sequence",
          };
        }
      }

      // Legacy single-capture validation
      return this.validateCaptureMove(board, move, piece);
    } else {
      // Simple moves are not allowed during active capture sequences
      if (activeCapturePosition) {
        return {
          move,
          isValid: false,
          reason:
            "Must complete multi-jump capture sequence before making other moves",
        };
      }
      return this.validateSimpleMove(board, move, piece, activeCapturePosition);
    }
  }

  /**
   * Validate a provided capture path (client already computed the path)
   * This is much faster than searching for paths
   * FIXED: Properly handles flying kings with multi-captures
   */
  private validateProvidedCapturePath(
    board: BoardState,
    move: Move,
    piece: any,
    playerColor: PlayerColor,
  ): boolean {
    if (!move.captures || move.captures.length === 0) {
      return false;
    }

    let currentBoard = cloneBoard(board);
    let currentPos = move.from;
    let currentPieceType = piece.type;

    // Validate each capture in sequence
    for (let i = 0; i < move.captures.length; i++) {
      const capturePos = move.captures[i];
      const isLastCapture = i === move.captures.length - 1;

      // Check if captured piece exists and is opponent
      const capturedPiece = getPieceAt(currentBoard, capturePos);
      if (!capturedPiece || capturedPiece.color === playerColor) {
        return false;
      }

      // Calculate direction from current position to captured piece
      const directionToCapture = getDirection(currentPos, capturePos);

      // Verify the captured piece is on a valid diagonal from current position
      if (!this.isValidDirection(directionToCapture)) {
        return false;
      }

      // Verify path from current position to captured piece is clear
      const pathToCapture = getPositionsBetween(currentPos, capturePos);
      for (const pos of pathToCapture) {
        if (getPieceAt(currentBoard, pos)) {
          return false;
        }
      }

      // Remove captured piece from board
      removePieceAt(currentBoard, capturePos);

      // Determine landing position after this capture
      if (isLastCapture) {
        // Last capture: landing position is move.to
        if (currentPieceType === PieceType.KING && this.config.flyingKings) {
          // Flying king: can land anywhere beyond captured piece on same diagonal
          const afterCapture = {
            row: capturePos.row + directionToCapture.rowDir,
            col: capturePos.col + directionToCapture.colDir,
          };

          if (!isValidPosition(currentBoard, afterCapture)) {
            return false;
          }

          // Verify move.to is on same diagonal beyond captured piece
          const directionToLanding = getDirection(capturePos, move.to);
          if (
            directionToLanding.rowDir !== directionToCapture.rowDir ||
            directionToLanding.colDir !== directionToCapture.colDir
          ) {
            return false;
          }

          // Check path from capture to landing is clear
          const pathToLanding = getPositionsBetween(capturePos, move.to);
          for (const pos of pathToLanding) {
            if (getPieceAt(currentBoard, pos)) {
              return false;
            }
          }
        } else {
          // Non-flying piece must land immediately after capture
          const expectedLanding = {
            row: capturePos.row + directionToCapture.rowDir,
            col: capturePos.col + directionToCapture.colDir,
          };

          if (!isValidPosition(currentBoard, expectedLanding)) {
            return false;
          }

          if (getPieceAt(currentBoard, expectedLanding)) {
            return false;
          }

          if (
            move.to.row !== expectedLanding.row ||
            move.to.col !== expectedLanding.col
          ) {
            return false;
          }
        }

        currentPos = move.to;
      } else {
        // Intermediate capture: need to find a valid landing position
        const nextCapturePos = move.captures[i + 1];

        if (currentPieceType === PieceType.KING && this.config.flyingKings) {
          // Flying king: find a valid landing position that can reach next capture
          let foundValidLanding = false;
          let testPos = {
            row: capturePos.row + directionToCapture.rowDir,
            col: capturePos.col + directionToCapture.colDir,
          };

          // Try positions along the diagonal after the captured piece
          while (isValidPosition(currentBoard, testPos) && !foundValidLanding) {
            // Check if this position is empty
            if (!getPieceAt(currentBoard, testPos)) {
              // Check if we can reach the next capture from here
              const directionToNext = getDirection(testPos, nextCapturePos);

              if (this.isValidDirection(directionToNext)) {
                // Check if path to next capture is clear
                const pathToNext = getPositionsBetween(testPos, nextCapturePos);
                let pathClear = true;

                for (const pos of pathToNext) {
                  if (getPieceAt(currentBoard, pos)) {
                    pathClear = false;
                    break;
                  }
                }

                if (pathClear) {
                  foundValidLanding = true;
                  currentPos = testPos;
                  break;
                }
              }
            }

            // Move to next position on the diagonal
            testPos = {
              row: testPos.row + directionToCapture.rowDir,
              col: testPos.col + directionToCapture.colDir,
            };
          }

          if (!foundValidLanding) {
            return false;
          }
        } else {
          // Non-flying piece must land immediately after capture
          const expectedLanding = {
            row: capturePos.row + directionToCapture.rowDir,
            col: capturePos.col + directionToCapture.colDir,
          };

          if (!isValidPosition(currentBoard, expectedLanding)) {
            return false;
          }

          if (getPieceAt(currentBoard, expectedLanding)) {
            return false;
          }

          currentPos = expectedLanding;
        }
      }

      // Check for promotion after landing
      if (currentPieceType === PieceType.REGULAR) {
        const tempPiece = {
          color: playerColor,
          type: PieceType.REGULAR,
          position: currentPos,
        };
        if (shouldPromoteToKing(tempPiece, board.boardSize)) {
          currentPieceType = PieceType.KING;
        }
      }
    }

    // Verify final position matches
    return currentPos.row === move.to.row && currentPos.col === move.to.col;
  }

  /**
   * Helper to check if two positions are on the same diagonal
   */
  private isOnSameDiagonal(
    from: Position,
    to: Position,
    direction: { rowDir: number; colDir: number },
  ): boolean {
    const rowDiff = to.row - from.row;
    const colDiff = to.col - from.col;

    // Must move in the same direction
    if (
      Math.sign(rowDiff) !== Math.sign(direction.rowDir) ||
      Math.sign(colDiff) !== Math.sign(direction.colDir)
    ) {
      return false;
    }

    // Must be diagonal (equal row and col movement)
    return Math.abs(rowDiff) === Math.abs(colDiff);
  }

  /**
   * Validate a simple (non-capture) move
   */
  private validateSimpleMove(
    board: BoardState,
    move: Move,
    piece: any,
    activeCapturePosition: Position | null = null,
  ): ValidMove {
    const distance = getDistance(move.from, move.to);
    const direction = getDirection(move.from, move.to);

    // Check if mandatory capture rule requires a capture
    // Skip this check if we're in a continuation capture (shouldn't happen, but safety check)
    if (this.config.mandatoryCapture && !activeCapturePosition) {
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

      // Check forward movement (special handling for Turkish checkers)
      if (this.config.ruleType === "turkish") {
        const isValidMove = this.isValidTurkishMove(piece.color, direction);

        if (!isValidMove) {
          return {
            move,
            isValid: false,
            reason: "Turkish men can only move forward or sideways",
          };
        }
      } else {
        // Standard forward-only movement for other variants
        const isForward = this.isForwardMove(piece.color, direction);

        if (!isForward) {
          return {
            move,
            isValid: false,
            reason: "Regular pieces can only move forward",
          };
        }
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
    piece: any,
  ): ValidMove {
    // OPTIMIZATION: If client provided captures array, validate those directly
    // This is much faster than computing captures from scratch
    if (move.captures && move.captures.length > 0) {
      // Validate each provided capture
      for (const capturePos of move.captures) {
        const capturedPiece = getPieceAt(board, capturePos);
        if (!capturedPiece) {
          return {
            move,
            isValid: false,
            reason: `No piece to capture at (${capturePos.row},${capturePos.col})`,
          };
        }
        if (capturedPiece.color === piece.color) {
          return {
            move,
            isValid: false,
            reason: "Cannot capture own pieces",
          };
        }
      }

      // All captures are valid
      return { move, isValid: true };
    }

    // No captures provided - compute from path between from and to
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
    const isDiagonal =
      Math.abs(direction.rowDir) === 1 && Math.abs(direction.colDir) === 1;
    const isOrthogonal =
      (Math.abs(direction.rowDir) === 1 && direction.colDir === 0) ||
      (direction.rowDir === 0 && Math.abs(direction.colDir) === 1);

    // Variants with orthogonal movement allowed (Turkish, International)
    // Allow BOTH diagonal and orthogonal movements
    if (this.config.allowOrthogonalMovement) {
      return isDiagonal || isOrthogonal;
    }

    // All other variants use diagonal movement only
    return isDiagonal;
  }

  /**
   * Check if move is forward for the piece color
   */
  private isForwardMove(
    color: PlayerColor,
    direction: { rowDir: number; colDir: number },
  ): boolean {
    if (color === PlayerColor.RED) {
      return direction.rowDir > 0;
    } else {
      return direction.rowDir < 0;
    }
  }

  /**
   * Check if move is valid for Turkish men (forward or sideways, NOT backward)
   */
  private isValidTurkishMove(
    color: PlayerColor,
    direction: { rowDir: number; colDir: number },
  ): boolean {
    // Sideways moves are always valid for Turkish men
    if (direction.rowDir === 0) {
      return true;
    }
    // Forward moves are valid
    if (color === PlayerColor.RED && direction.rowDir > 0) {
      return true;
    }
    if (color === PlayerColor.BLACK && direction.rowDir < 0) {
      return true;
    }
    // Backward moves are NOT valid for Turkish men
    return false;
  }

  /**
   * Check if player has any available captures
   */
  private hasAvailableCaptures(
    board: BoardState,
    playerColor: PlayerColor,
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
   * For variants with mandatory maximum capture, this returns all capture sequences
   */
  public getAvailableCaptures(board: BoardState, from: Position): Move[] {
    const piece = getPieceAt(board, from);
    if (!piece) return [];

    // For variants with multi-jump support, find all capture sequences
    if (this.config.multipleCaptures) {
      const sequences = this.findAllCaptureSequences(board, piece);

      // If mandatory MAXIMUM capture rule applies, return only longest sequences
      // International does NOT have this rule, so all capture sequences are valid
      if (this.config.mandatoryMaximumCapture && sequences.length > 0) {
        const maxCaptures = Math.max(
          ...sequences.map((s) => s.captures?.length || 0),
        );
        return sequences.filter(
          (s) => (s.captures?.length || 0) === maxCaptures,
        );
      }

      return sequences;
    }

    // Legacy path for simple single captures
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
    captures: Move[],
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
    captures: Move[],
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

    if (jumpOverPiece && jumpOverPiece.color !== piece.color && !landOnPiece) {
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
    playerColor: PlayerColor,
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

  /**
   * Find a valid capture path from start to destination (efficient version)
   * Returns the move with captures array if valid, null otherwise
   */
  private findCapturePathToDestination(
    board: BoardState,
    piece: any,
    from: Position,
    to: Position,
    playerColor: PlayerColor,
  ): Move | null {
    const MAX_DEPTH = 6; // Reduced from 10 for performance
    const startDist = Math.abs(from.row - to.row) + Math.abs(from.col - to.col);

    // DFS to find a path
    const dfs = (
      currentBoard: BoardState,
      currentPos: Position,
      captureChain: Position[],
      currentPieceType: PieceType,
      capturedSet: Set<string>,
      depth: number,
    ): Move | null => {
      if (depth > MAX_DEPTH) return null;

      // OPTIMIZATION: Prune paths that are moving away from target
      const currentDist =
        Math.abs(currentPos.row - to.row) + Math.abs(currentPos.col - to.col);
      if (depth > 2 && currentDist > startDist * 1.5) {
        // If we're more than 50% farther from target than we started, prune this branch
        return null;
      }

      // Check if we reached the destination
      if (
        currentPos.row === to.row &&
        currentPos.col === to.col &&
        captureChain.length > 0
      ) {
        return {
          from,
          to,
          captures: captureChain,
        };
      }

      const directions = this.getDirections();

      for (const dir of directions) {
        if (this.config.flyingKings && currentPieceType === PieceType.KING) {
          // Try flying king captures in this direction
          const result = this.tryFlyingKingCapture(
            currentBoard,
            currentPos,
            to,
            piece.color,
            currentPieceType,
            dir,
            captureChain,
            capturedSet,
            from,
            depth,
            dfs,
          );
          if (result) return result;
        } else {
          // Try adjacent capture
          const result = this.tryAdjacentCapture(
            currentBoard,
            currentPos,
            to,
            piece.color,
            currentPieceType,
            dir,
            captureChain,
            capturedSet,
            from,
            depth,
            dfs,
          );
          if (result) return result;
        }
      }

      return null;
    };

    return dfs(board, from, [], piece.type, new Set<string>(), 0);
  }

  /**
   * Helper for finding flying king capture paths to destination
   */
  private tryFlyingKingCapture(
    board: BoardState,
    currentPos: Position,
    targetDest: Position,
    pieceColor: PlayerColor,
    pieceType: PieceType,
    direction: { rowDir: number; colDir: number },
    captureChain: Position[],
    capturedSet: Set<string>,
    originalFrom: Position,
    depth: number,
    dfs: (
      board: BoardState,
      pos: Position,
      chain: Position[],
      type: PieceType,
      captured: Set<string>,
      depth: number,
    ) => Move | null,
  ): Move | null {
    let foundOpponent = false;
    let opponentPos: Position | null = null;
    let current = {
      row: currentPos.row + direction.rowDir,
      col: currentPos.col + direction.colDir,
    };

    // Collect all possible landing positions after capture
    const landingPositions: Position[] = [];

    while (isValidPosition(board, current)) {
      const targetPiece = getPieceAt(board, current);

      if (targetPiece) {
        if (targetPiece.color === pieceColor) break;

        const posKey = `${current.row},${current.col}`;
        if (capturedSet.has(posKey)) break;

        if (foundOpponent) break;

        foundOpponent = true;
        opponentPos = { ...current };
      } else if (foundOpponent && opponentPos) {
        // Valid landing spot - collect it
        landingPositions.push({ ...current });
      }

      current.row += direction.rowDir;
      current.col += direction.colDir;
    }

    // If no captures found, return
    if (!foundOpponent || !opponentPos || landingPositions.length === 0) {
      return null;
    }

    // OPTIMIZATION: Try target destination first if it's in the landing positions
    const targetIndex = landingPositions.findIndex(
      (pos) => pos.row === targetDest.row && pos.col === targetDest.col,
    );

    if (targetIndex !== -1) {
      // Move target to front of array for priority
      const targetPos = landingPositions.splice(targetIndex, 1)[0];
      landingPositions.unshift(targetPos);
    } else {
      // OPTIMIZATION: Sort landing positions by distance to target (closest first)
      landingPositions.sort((a, b) => {
        const distA =
          Math.abs(a.row - targetDest.row) + Math.abs(a.col - targetDest.col);
        const distB =
          Math.abs(b.row - targetDest.row) + Math.abs(b.col - targetDest.col);
        return distA - distB;
      });
    }

    // Try landing positions in priority order
    const newBoard = cloneBoard(board);
    removePieceAt(newBoard, opponentPos);

    const newCaptureChain = [...captureChain, opponentPos];
    const newCapturedSet = new Set(capturedSet);
    newCapturedSet.add(`${opponentPos.row},${opponentPos.col}`);

    // OPTIMIZATION: Limit exploration to top 2 closest positions to prevent explosion
    // If target is in the list, we already prioritized it, so only need to try 2 positions max
    const positionsToTry = landingPositions.slice(0, 2);

    for (const landingPos of positionsToTry) {
      let newPieceType = pieceType;
      if (pieceType === PieceType.REGULAR) {
        const tempPiece = {
          color: pieceColor,
          type: PieceType.REGULAR,
          position: landingPos,
        };
        if (shouldPromoteToKing(tempPiece, board.boardSize)) {
          newPieceType = PieceType.KING;
        }
      }

      const result = dfs(
        newBoard,
        landingPos,
        newCaptureChain,
        newPieceType,
        newCapturedSet,
        depth + 1,
      );
      if (result) return result;
    }

    return null;
  }

  /**
   * Helper for finding adjacent capture paths to destination
   */
  private tryAdjacentCapture(
    board: BoardState,
    currentPos: Position,
    targetDest: Position,
    pieceColor: PlayerColor,
    pieceType: PieceType,
    direction: { rowDir: number; colDir: number },
    captureChain: Position[],
    capturedSet: Set<string>,
    originalFrom: Position,
    depth: number,
    dfs: (
      board: BoardState,
      pos: Position,
      chain: Position[],
      type: PieceType,
      captured: Set<string>,
      depth: number,
    ) => Move | null,
  ): Move | null {
    if (pieceType === PieceType.REGULAR) {
      // Special handling for Turkish checkers
      if (this.config.ruleType === "turkish") {
        if (!this.isValidTurkishMove(pieceColor, direction)) {
          return null;
        }
      } else {
        if (
          !this.config.menCaptureBackward &&
          !this.isForwardMove(pieceColor, direction)
        ) {
          return null;
        }
      }
    }

    const jumpOver = {
      row: currentPos.row + direction.rowDir,
      col: currentPos.col + direction.colDir,
    };
    const landOn = {
      row: jumpOver.row + direction.rowDir,
      col: jumpOver.col + direction.colDir,
    };

    if (!isValidPosition(board, jumpOver) || !isValidPosition(board, landOn)) {
      return null;
    }

    const jumpOverPiece = getPieceAt(board, jumpOver);
    const landOnPiece = getPieceAt(board, landOn);

    const posKey = `${jumpOver.row},${jumpOver.col}`;
    if (capturedSet.has(posKey)) {
      return null;
    }

    if (jumpOverPiece && jumpOverPiece.color !== pieceColor && !landOnPiece) {
      const newBoard = cloneBoard(board);
      removePieceAt(newBoard, jumpOver);

      const newCaptureChain = [...captureChain, jumpOver];
      const newCapturedSet = new Set(capturedSet);
      newCapturedSet.add(posKey);

      let newPieceType = pieceType;
      if (pieceType === PieceType.REGULAR) {
        const tempPiece = {
          color: pieceColor,
          type: PieceType.REGULAR,
          position: landOn,
        };
        if (shouldPromoteToKing(tempPiece, board.boardSize)) {
          newPieceType = PieceType.KING;
        }
      }

      return dfs(
        newBoard,
        landOn,
        newCaptureChain,
        newPieceType,
        newCapturedSet,
        depth + 1,
      );
    }

    return null;
  }

  /**
   * Find all possible capture sequences using DFS
   * Supports multi-jumps with direction changes and promotion mid-capture
   */
  private findAllCaptureSequences(
    board: BoardState,
    piece: { position: Position; color: PlayerColor; type: PieceType },
  ): Move[] {
    const allSequences: Move[] = [];
    const MAX_DEPTH = 8; // Prevent infinite recursion
    const MAX_SEQUENCES = 100; // Hard limit on number of sequences

    const dfs = (
      currentBoard: BoardState,
      currentPos: Position,
      captureChain: Position[],
      currentPieceType: PieceType,
      capturedSet: Set<string>,
      depth: number,
    ) => {
      // Prevent infinite recursion and memory explosion
      if (depth > MAX_DEPTH || allSequences.length >= MAX_SEQUENCES) {
        return;
      }

      const initialSequenceCount = allSequences.length;
      const directions = this.getDirections();

      for (const dir of directions) {
        if (this.config.flyingKings && currentPieceType === PieceType.KING) {
          // Flying king: scan in direction for captures at any distance
          this.findFlyingKingCapturesForSequence(
            currentBoard,
            currentPos,
            piece.color,
            currentPieceType,
            dir,
            captureChain,
            capturedSet,
            allSequences,
            dfs,
            depth,
          );
        } else {
          // Regular piece or non-flying king: adjacent captures only
          this.findAdjacentCapturesForSequence(
            currentBoard,
            currentPos,
            piece.color,
            currentPieceType,
            dir,
            captureChain,
            capturedSet,
            allSequences,
            dfs,
            depth,
          );
        }
      }

      // Save sequences based on capture rules
      const foundNewCaptures = allSequences.length > initialSequenceCount;

      // For mandatory maximum capture (French rules): only save terminal sequences (no further captures possible)
      // For optional capture paths (International): save ALL sequences including intermediate positions
      const shouldSaveSequence =
        captureChain.length > 0 &&
        (!this.config.mandatoryMaximumCapture || // Save all intermediate sequences
          !foundNewCaptures); // Save terminal sequence

      if (shouldSaveSequence) {
        // Check for duplicate before adding
        const sequenceKey = `${currentPos.row},${currentPos.col}:${captureChain.map((c) => `${c.row},${c.col}`).join("-")}`;
        const isDuplicate = allSequences.some((seq) => {
          const seqKey = `${seq.to.row},${seq.to.col}:${(seq.captures || []).map((c) => `${c.row},${c.col}`).join("-")}`;
          return seqKey === sequenceKey;
        });

        if (!isDuplicate) {
          allSequences.push({
            from: piece.position,
            to: currentPos,
            captures: [...captureChain],
          });
        }
      }
    };

    // Start DFS from initial position
    dfs(board, piece.position, [], piece.type, new Set<string>(), 0);

    return allSequences;
  }

  /**
   * Find flying king captures for multi-jump sequences
   */
  private findFlyingKingCapturesForSequence(
    board: BoardState,
    currentPos: Position,
    pieceColor: PlayerColor,
    pieceType: PieceType,
    direction: { rowDir: number; colDir: number },
    captureChain: Position[],
    capturedSet: Set<string>,
    allSequences: Move[],
    dfs: (
      board: BoardState,
      pos: Position,
      chain: Position[],
      type: PieceType,
      capturedSet: Set<string>,
      depth: number,
    ) => void,
    depth: number,
  ): void {
    let foundOpponent = false;
    let opponentPos: Position | null = null;
    let current = {
      row: currentPos.row + direction.rowDir,
      col: currentPos.col + direction.colDir,
    };

    while (isValidPosition(board, current)) {
      const targetPiece = getPieceAt(board, current);

      if (targetPiece) {
        if (targetPiece.color === pieceColor) {
          break; // Blocked by own piece
        }

        // Check if this piece was already captured in this sequence
        const posKey = `${current.row},${current.col}`;
        if (capturedSet.has(posKey)) {
          break;
        }

        if (foundOpponent) {
          break; // Already found an opponent in this direction
        }

        foundOpponent = true;
        opponentPos = { ...current };
      } else if (foundOpponent && opponentPos) {
        // Empty square after opponent - valid landing spot
        const newBoard = cloneBoard(board);
        removePieceAt(newBoard, opponentPos);

        const newCaptureChain = [...captureChain, opponentPos];
        const newCapturedSet = new Set(capturedSet);
        newCapturedSet.add(`${opponentPos.row},${opponentPos.col}`);

        // Check for promotion mid-capture
        let newPieceType = pieceType;
        if (pieceType === PieceType.REGULAR) {
          const tempPiece = {
            color: pieceColor,
            type: PieceType.REGULAR,
            position: current,
          };
          if (shouldPromoteToKing(tempPiece, board.boardSize)) {
            newPieceType = PieceType.KING;
          }
        }

        // Continue DFS from landing position (pass a copy to avoid mutation)
        dfs(
          newBoard,
          { ...current },
          newCaptureChain,
          newPieceType,
          newCapturedSet,
          depth + 1,
        );
      }

      current.row += direction.rowDir;
      current.col += direction.colDir;
    }
  }

  /**
   * Find adjacent captures for multi-jump sequences
   */
  private findAdjacentCapturesForSequence(
    board: BoardState,
    currentPos: Position,
    pieceColor: PlayerColor,
    pieceType: PieceType,
    direction: { rowDir: number; colDir: number },
    captureChain: Position[],
    capturedSet: Set<string>,
    allSequences: Move[],
    dfs: (
      board: BoardState,
      pos: Position,
      chain: Position[],
      type: PieceType,
      capturedSet: Set<string>,
      depth: number,
    ) => void,
    depth: number,
  ): void {
    // Check if this direction is valid for non-king pieces
    if (pieceType === PieceType.REGULAR) {
      // Special handling for Turkish checkers
      if (this.config.ruleType === "turkish") {
        if (!this.isValidTurkishMove(pieceColor, direction)) {
          return;
        }
      } else {
        // Regular pieces can only capture in allowed directions
        if (
          !this.config.menCaptureBackward &&
          !this.isForwardMove(pieceColor, direction)
        ) {
          return;
        }
      }
    }

    const jumpOver = {
      row: currentPos.row + direction.rowDir,
      col: currentPos.col + direction.colDir,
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

    // Check if position was already captured
    const posKey = `${jumpOver.row},${jumpOver.col}`;
    if (capturedSet.has(posKey)) {
      return;
    }

    if (jumpOverPiece && jumpOverPiece.color !== pieceColor && !landOnPiece) {
      // Valid capture
      const newBoard = cloneBoard(board);
      removePieceAt(newBoard, jumpOver);

      const newCaptureChain = [...captureChain, jumpOver];
      const newCapturedSet = new Set(capturedSet);
      newCapturedSet.add(posKey);

      // Check for promotion mid-capture
      let newPieceType = pieceType;
      if (pieceType === PieceType.REGULAR) {
        const tempPiece = {
          color: pieceColor,
          type: PieceType.REGULAR,
          position: landOn,
        };
        if (shouldPromoteToKing(tempPiece, board.boardSize)) {
          newPieceType = PieceType.KING;
        }
      }

      // Continue DFS from landing position
      dfs(
        newBoard,
        landOn,
        newCaptureChain,
        newPieceType,
        newCapturedSet,
        depth + 1,
      );
    }
  }
}
