import {
  ChessBoardState,
  ChessPiece,
  ChessPieceType,
  ChessMove,
  Position,
  PlayerColor,
  Move,
  ChessEndReason,
} from "@onchain-checkers/shared-types";

export interface ChessGameResult {
  isGameOver: boolean;
  winner: PlayerColor | null;
  reason?: ChessEndReason;
  isDraw: boolean;
}

export interface ApplyMoveResponse {
  success: boolean;
  newBoardState: ChessBoardState;
  error?: string;
  isCheck?: boolean;
  isCheckmate?: boolean;
  gameResult?: ChessGameResult;
}

export class ChessEngine {
  /**
   * Initialize a new chess game with standard starting position
   */
  initializeGame(): ChessBoardState {
    const pieces: ChessPiece[] = [];

    // White pieces (row 0 and 1 in our coordinate system)
    // Back rank (row 0)
    const backRankPieces: ChessPieceType[] = [
      ChessPieceType.ROOK,
      ChessPieceType.KNIGHT,
      ChessPieceType.BISHOP,
      ChessPieceType.QUEEN,
      ChessPieceType.KING,
      ChessPieceType.BISHOP,
      ChessPieceType.KNIGHT,
      ChessPieceType.ROOK,
    ];

    // White back rank
    for (let col = 0; col < 8; col++) {
      pieces.push({
        color: PlayerColor.RED, // WHITE
        type: backRankPieces[col],
        position: { row: 7, col },
        hasMoved: false,
      });
    }

    // White pawns
    for (let col = 0; col < 8; col++) {
      pieces.push({
        color: PlayerColor.RED,
        type: ChessPieceType.PAWN,
        position: { row: 6, col },
        hasMoved: false,
      });
    }

    // Black back rank
    for (let col = 0; col < 8; col++) {
      pieces.push({
        color: PlayerColor.BLACK,
        type: backRankPieces[col],
        position: { row: 0, col },
        hasMoved: false,
      });
    }

    // Black pawns
    for (let col = 0; col < 8; col++) {
      pieces.push({
        color: PlayerColor.BLACK,
        type: ChessPieceType.PAWN,
        position: { row: 1, col },
        hasMoved: false,
      });
    }

    return {
      pieces,
      boardSize: 8,
      enPassantTarget: null,
      castlingRights: {
        whiteKingSide: true,
        whiteQueenSide: true,
        blackKingSide: true,
        blackQueenSide: true,
      },
      halfMoveClock: 0,
      fullMoveNumber: 1,
      positionHistory: [],
    };
  }

  /**
   * Get piece at a specific position
   */
  getPieceAt(board: ChessBoardState, pos: Position): ChessPiece | null {
    return (
      board.pieces.find(
        (p) => p.position.row === pos.row && p.position.col === pos.col,
      ) || null
    );
  }

  /**
   * Check if a position is within the board
   */
  isValidPosition(pos: Position): boolean {
    return pos.row >= 0 && pos.row < 8 && pos.col >= 0 && pos.col < 8;
  }

  /**
   * Get all pieces of a specific color
   */
  getPlayerPieces(board: ChessBoardState, color: PlayerColor): ChessPiece[] {
    return board.pieces.filter((p) => p.color === color);
  }

  /**
   * Find the king of a specific color
   */
  findKing(board: ChessBoardState, color: PlayerColor): ChessPiece | null {
    return (
      board.pieces.find(
        (p) => p.color === color && p.type === ChessPieceType.KING,
      ) || null
    );
  }

  /**
   * Check if a square is attacked by any piece of a specific color
   */
  isSquareAttacked(
    board: ChessBoardState,
    pos: Position,
    attackerColor: PlayerColor,
  ): boolean {
    const attackerPieces = this.getPlayerPieces(board, attackerColor);

    for (const piece of attackerPieces) {
      const attacks = this.getPieceAttacks(board, piece);
      if (attacks.some((a) => a.row === pos.row && a.col === pos.col)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Get all squares a piece can attack (for check detection)
   */
  getPieceAttacks(board: ChessBoardState, piece: ChessPiece): Position[] {
    const attacks: Position[] = [];
    const { row, col } = piece.position;

    switch (piece.type) {
      case ChessPieceType.PAWN: {
        const direction = piece.color === PlayerColor.RED ? -1 : 1;
        // Pawns attack diagonally
        const leftAttack = { row: row + direction, col: col - 1 };
        const rightAttack = { row: row + direction, col: col + 1 };
        if (this.isValidPosition(leftAttack)) attacks.push(leftAttack);
        if (this.isValidPosition(rightAttack)) attacks.push(rightAttack);
        break;
      }

      case ChessPieceType.KNIGHT: {
        const knightMoves = [
          { row: row - 2, col: col - 1 },
          { row: row - 2, col: col + 1 },
          { row: row - 1, col: col - 2 },
          { row: row - 1, col: col + 2 },
          { row: row + 1, col: col - 2 },
          { row: row + 1, col: col + 2 },
          { row: row + 2, col: col - 1 },
          { row: row + 2, col: col + 1 },
        ];
        for (const move of knightMoves) {
          if (this.isValidPosition(move)) attacks.push(move);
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            attacks.push({ row: r, col: c });
            if (this.getPieceAt(board, { row: r, col: c })) break;
            r += dr;
            c += dc;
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            attacks.push({ row: r, col: c });
            if (this.getPieceAt(board, { row: r, col: c })) break;
            r += dr;
            c += dc;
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            attacks.push({ row: r, col: c });
            if (this.getPieceAt(board, { row: r, col: c })) break;
            r += dr;
            c += dc;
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
          if (this.isValidPosition(newPos)) attacks.push(newPos);
        }
        break;
      }
    }

    return attacks;
  }

  /**
   * Check if the king of a specific color is in check
   */
  isKingInCheck(board: ChessBoardState, color: PlayerColor): boolean {
    const king = this.findKing(board, color);
    if (!king) return false;

    const opponentColor =
      color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;
    return this.isSquareAttacked(board, king.position, opponentColor);
  }

  /**
   * Get all legal moves for a piece
   */
  getLegalMovesForPiece(
    board: ChessBoardState,
    piece: ChessPiece,
  ): ChessMove[] {
    const moves: ChessMove[] = [];
    const { row, col } = piece.position;
    const color = piece.color;

    switch (piece.type) {
      case ChessPieceType.PAWN: {
        const direction = color === PlayerColor.RED ? -1 : 1;
        const startRow = color === PlayerColor.RED ? 6 : 1;
        const promotionRow = color === PlayerColor.RED ? 0 : 7;

        // Single push
        const singlePush = { row: row + direction, col };
        if (
          this.isValidPosition(singlePush) &&
          !this.getPieceAt(board, singlePush)
        ) {
          if (singlePush.row === promotionRow) {
            // Promotion moves
            for (const promo of [
              ChessPieceType.QUEEN,
              ChessPieceType.ROOK,
              ChessPieceType.BISHOP,
              ChessPieceType.KNIGHT,
            ]) {
              moves.push({
                from: piece.position,
                to: singlePush,
                piece: piece.type,
                promotion: promo,
              });
            }
          } else {
            moves.push({
              from: piece.position,
              to: singlePush,
              piece: piece.type,
            });
          }

          // Double push from starting position
          if (row === startRow) {
            const doublePush = { row: row + 2 * direction, col };
            if (!this.getPieceAt(board, doublePush)) {
              moves.push({
                from: piece.position,
                to: doublePush,
                piece: piece.type,
              });
            }
          }
        }

        // Captures
        for (const dc of [-1, 1]) {
          const capturePos = { row: row + direction, col: col + dc };
          if (this.isValidPosition(capturePos)) {
            const target = this.getPieceAt(board, capturePos);
            if (target && target.color !== color) {
              if (capturePos.row === promotionRow) {
                for (const promo of [
                  ChessPieceType.QUEEN,
                  ChessPieceType.ROOK,
                  ChessPieceType.BISHOP,
                  ChessPieceType.KNIGHT,
                ]) {
                  moves.push({
                    from: piece.position,
                    to: capturePos,
                    piece: piece.type,
                    captures: [capturePos],
                    promotion: promo,
                  });
                }
              } else {
                moves.push({
                  from: piece.position,
                  to: capturePos,
                  piece: piece.type,
                  captures: [capturePos],
                });
              }
            }
            // En passant
            if (
              board.enPassantTarget &&
              capturePos.row === board.enPassantTarget.row &&
              capturePos.col === board.enPassantTarget.col
            ) {
              const capturedPawnPos = { row, col: col + dc };
              moves.push({
                from: piece.position,
                to: capturePos,
                piece: piece.type,
                captures: [capturedPawnPos],
                isEnPassant: true,
              });
            }
          }
        }
        break;
      }

      case ChessPieceType.KNIGHT: {
        const knightMoves = [
          { row: row - 2, col: col - 1 },
          { row: row - 2, col: col + 1 },
          { row: row - 1, col: col - 2 },
          { row: row - 1, col: col + 2 },
          { row: row + 1, col: col - 2 },
          { row: row + 1, col: col + 2 },
          { row: row + 2, col: col - 1 },
          { row: row + 2, col: col + 1 },
        ];
        for (const to of knightMoves) {
          if (this.isValidPosition(to)) {
            const target = this.getPieceAt(board, to);
            if (!target || target.color !== color) {
              moves.push({
                from: piece.position,
                to,
                piece: piece.type,
                captures: target ? [to] : undefined,
              });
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            const target = this.getPieceAt(board, { row: r, col: c });
            if (!target) {
              moves.push({
                from: piece.position,
                to: { row: r, col: c },
                piece: piece.type,
              });
            } else {
              if (target.color !== color) {
                moves.push({
                  from: piece.position,
                  to: { row: r, col: c },
                  piece: piece.type,
                  captures: [{ row: r, col: c }],
                });
              }
              break;
            }
            r += dr;
            c += dc;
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            const target = this.getPieceAt(board, { row: r, col: c });
            if (!target) {
              moves.push({
                from: piece.position,
                to: { row: r, col: c },
                piece: piece.type,
              });
            } else {
              if (target.color !== color) {
                moves.push({
                  from: piece.position,
                  to: { row: r, col: c },
                  piece: piece.type,
                  captures: [{ row: r, col: c }],
                });
              }
              break;
            }
            r += dr;
            c += dc;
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
          let r = row + dr,
            c = col + dc;
          while (this.isValidPosition({ row: r, col: c })) {
            const target = this.getPieceAt(board, { row: r, col: c });
            if (!target) {
              moves.push({
                from: piece.position,
                to: { row: r, col: c },
                piece: piece.type,
              });
            } else {
              if (target.color !== color) {
                moves.push({
                  from: piece.position,
                  to: { row: r, col: c },
                  piece: piece.type,
                  captures: [{ row: r, col: c }],
                });
              }
              break;
            }
            r += dr;
            c += dc;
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
          const to = { row: row + dr, col: col + dc };
          if (this.isValidPosition(to)) {
            const target = this.getPieceAt(board, to);
            if (!target || target.color !== color) {
              moves.push({
                from: piece.position,
                to,
                piece: piece.type,
                captures: target ? [to] : undefined,
              });
            }
          }
        }

        // Castling
        if (!piece.hasMoved && !this.isKingInCheck(board, color)) {
          const opponentColor =
            color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;

          // Kingside castling
          const kingSideCastle =
            color === PlayerColor.RED
              ? board.castlingRights.whiteKingSide
              : board.castlingRights.blackKingSide;

          if (kingSideCastle) {
            const kingSideRook = this.getPieceAt(board, { row, col: 7 });
            if (
              kingSideRook &&
              kingSideRook.type === ChessPieceType.ROOK &&
              !kingSideRook.hasMoved
            ) {
              // Check squares between king and rook are empty
              if (
                !this.getPieceAt(board, { row, col: 5 }) &&
                !this.getPieceAt(board, { row, col: 6 })
              ) {
                // Check king doesn't pass through or end in check
                if (
                  !this.isSquareAttacked(
                    board,
                    { row, col: 5 },
                    opponentColor,
                  ) &&
                  !this.isSquareAttacked(board, { row, col: 6 }, opponentColor)
                ) {
                  moves.push({
                    from: piece.position,
                    to: { row, col: 6 },
                    piece: piece.type,
                    isCastling: "kingside",
                  });
                }
              }
            }
          }

          // Queenside castling
          const queenSideCastle =
            color === PlayerColor.RED
              ? board.castlingRights.whiteQueenSide
              : board.castlingRights.blackQueenSide;

          if (queenSideCastle) {
            const queenSideRook = this.getPieceAt(board, { row, col: 0 });
            if (
              queenSideRook &&
              queenSideRook.type === ChessPieceType.ROOK &&
              !queenSideRook.hasMoved
            ) {
              // Check squares between king and rook are empty
              if (
                !this.getPieceAt(board, { row, col: 1 }) &&
                !this.getPieceAt(board, { row, col: 2 }) &&
                !this.getPieceAt(board, { row, col: 3 })
              ) {
                // Check king doesn't pass through or end in check
                if (
                  !this.isSquareAttacked(
                    board,
                    { row, col: 2 },
                    opponentColor,
                  ) &&
                  !this.isSquareAttacked(board, { row, col: 3 }, opponentColor)
                ) {
                  moves.push({
                    from: piece.position,
                    to: { row, col: 2 },
                    piece: piece.type,
                    isCastling: "queenside",
                  });
                }
              }
            }
          }
        }
        break;
      }
    }

    // Filter out moves that leave king in check
    return moves.filter((move) => {
      const testBoard = this.applyMoveToBoard(board, move);
      return !this.isKingInCheck(testBoard, color);
    });
  }

  /**
   * Get all legal moves for a player
   */
  getAllPlayerMoves(board: ChessBoardState, color: PlayerColor): ChessMove[] {
    const pieces = this.getPlayerPieces(board, color);
    const allMoves: ChessMove[] = [];

    for (const piece of pieces) {
      const pieceMoves = this.getLegalMovesForPiece(board, piece);
      allMoves.push(...pieceMoves);
    }

    return allMoves;
  }

  /**
   * Apply a move to the board (returns new board state)
   */
  applyMoveToBoard(board: ChessBoardState, move: ChessMove): ChessBoardState {
    const newPieces = board.pieces.map((p) => ({
      ...p,
      position: { ...p.position },
    }));

    // Find the piece being moved
    const pieceIndex = newPieces.findIndex(
      (p) =>
        p.position.row === move.from.row && p.position.col === move.from.col,
    );

    if (pieceIndex === -1) return board;

    const piece = newPieces[pieceIndex];

    // Remove captured pieces
    if (move.captures) {
      for (const cap of move.captures) {
        const capIndex = newPieces.findIndex(
          (p) => p.position.row === cap.row && p.position.col === cap.col,
        );
        if (capIndex !== -1) {
          newPieces.splice(capIndex, 1);
        }
      }
    }

    // Update piece position
    // Re-find piece index after potential removal
    const newPieceIndex = newPieces.findIndex(
      (p) =>
        p.position.row === move.from.row && p.position.col === move.from.col,
    );
    if (newPieceIndex !== -1) {
      newPieces[newPieceIndex] = {
        ...newPieces[newPieceIndex],
        position: { ...move.to },
        hasMoved: true,
      };

      // Handle promotion
      if (move.promotion) {
        newPieces[newPieceIndex].type = move.promotion;
      }

      // Handle castling - move the rook
      if (move.isCastling) {
        const row = move.from.row;
        if (move.isCastling === "kingside") {
          const rookIndex = newPieces.findIndex(
            (p) => p.position.row === row && p.position.col === 7,
          );
          if (rookIndex !== -1) {
            newPieces[rookIndex] = {
              ...newPieces[rookIndex],
              position: { row, col: 5 },
              hasMoved: true,
            };
          }
        } else {
          const rookIndex = newPieces.findIndex(
            (p) => p.position.row === row && p.position.col === 0,
          );
          if (rookIndex !== -1) {
            newPieces[rookIndex] = {
              ...newPieces[rookIndex],
              position: { row, col: 3 },
              hasMoved: true,
            };
          }
        }
      }
    }

    // Update castling rights
    const newCastlingRights = { ...board.castlingRights };

    // King moved - lose both castling rights
    if (piece.type === ChessPieceType.KING) {
      if (piece.color === PlayerColor.RED) {
        newCastlingRights.whiteKingSide = false;
        newCastlingRights.whiteQueenSide = false;
      } else {
        newCastlingRights.blackKingSide = false;
        newCastlingRights.blackQueenSide = false;
      }
    }

    // Rook moved or captured - lose specific castling right
    if (piece.type === ChessPieceType.ROOK) {
      if (move.from.row === 7 && move.from.col === 0)
        newCastlingRights.whiteQueenSide = false;
      if (move.from.row === 7 && move.from.col === 7)
        newCastlingRights.whiteKingSide = false;
      if (move.from.row === 0 && move.from.col === 0)
        newCastlingRights.blackQueenSide = false;
      if (move.from.row === 0 && move.from.col === 7)
        newCastlingRights.blackKingSide = false;
    }

    // Rook captured
    if (move.captures) {
      for (const cap of move.captures) {
        if (cap.row === 7 && cap.col === 0)
          newCastlingRights.whiteQueenSide = false;
        if (cap.row === 7 && cap.col === 7)
          newCastlingRights.whiteKingSide = false;
        if (cap.row === 0 && cap.col === 0)
          newCastlingRights.blackQueenSide = false;
        if (cap.row === 0 && cap.col === 7)
          newCastlingRights.blackKingSide = false;
      }
    }

    // Set en passant target
    let enPassantTarget: Position | null = null;
    if (
      piece.type === ChessPieceType.PAWN &&
      Math.abs(move.to.row - move.from.row) === 2
    ) {
      enPassantTarget = {
        row: (move.from.row + move.to.row) / 2,
        col: move.from.col,
      };
    }

    // Update half-move clock
    const isCapture = move.captures && move.captures.length > 0;
    const isPawnMove = piece.type === ChessPieceType.PAWN;
    const newHalfMoveClock =
      isCapture || isPawnMove ? 0 : board.halfMoveClock + 1;

    // Update full move number
    const newFullMoveNumber =
      piece.color === PlayerColor.BLACK
        ? board.fullMoveNumber + 1
        : board.fullMoveNumber;

    return {
      pieces: newPieces,
      boardSize: 8,
      enPassantTarget,
      castlingRights: newCastlingRights,
      halfMoveClock: newHalfMoveClock,
      fullMoveNumber: newFullMoveNumber,
      positionHistory: board.positionHistory || [],
    };
  }

  /**
   * Apply a move with full validation and game state update
   */
  applyMoveWithContinuation(
    board: ChessBoardState,
    move: Move,
    color: PlayerColor,
    _activeCapturePosition: Position | null = null,
  ): ApplyMoveResponse {
    // Find the piece being moved
    const piece = this.getPieceAt(board, move.from);
    if (!piece) {
      return {
        success: false,
        newBoardState: board,
        error: "No piece at source position",
      };
    }

    if (piece.color !== color) {
      return {
        success: false,
        newBoardState: board,
        error: "Cannot move opponent's piece",
      };
    }

    // Get all legal moves for this piece
    const legalMoves = this.getLegalMovesForPiece(board, piece);

    // Find matching move
    let matchingMove = legalMoves.find(
      (m) => m.to.row === move.to.row && m.to.col === move.to.col,
    );

    // Handle promotion - check if a promotion is specified
    if (matchingMove && piece.type === ChessPieceType.PAWN) {
      const promotionRow = color === PlayerColor.RED ? 0 : 7;
      if (move.to.row === promotionRow) {
        // Find the promotion move with specified piece or default to queen
        const chessMove = move as ChessMove;
        const promotionType = chessMove.promotion || ChessPieceType.QUEEN;
        matchingMove = legalMoves.find(
          (m) =>
            m.to.row === move.to.row &&
            m.to.col === move.to.col &&
            m.promotion === promotionType,
        );
      }
    }

    if (!matchingMove) {
      return { success: false, newBoardState: board, error: "Illegal move" };
    }

    // Apply the move
    const newBoardState = this.applyMoveToBoard(board, matchingMove);

    // Check if opponent is now in check
    const opponentColor =
      color === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;
    const isCheck = this.isKingInCheck(newBoardState, opponentColor);

    // Check for checkmate
    const opponentMoves = this.getAllPlayerMoves(newBoardState, opponentColor);
    const isCheckmate = isCheck && opponentMoves.length === 0;

    // Check for game end
    const gameResult = this.checkGameEnd(newBoardState, opponentColor);

    return {
      success: true,
      newBoardState,
      isCheck,
      isCheckmate,
      gameResult,
    };
  }

  /**
   * Check for game end conditions
   */
  checkGameEnd(
    board: ChessBoardState,
    currentPlayer: PlayerColor,
  ): ChessGameResult {
    const moves = this.getAllPlayerMoves(board, currentPlayer);
    const inCheck = this.isKingInCheck(board, currentPlayer);

    // Checkmate
    if (moves.length === 0 && inCheck) {
      const winner =
        currentPlayer === PlayerColor.RED ? PlayerColor.BLACK : PlayerColor.RED;
      return {
        isGameOver: true,
        winner,
        reason: ChessEndReason.CHECKMATE,
        isDraw: false,
      };
    }

    // Stalemate
    if (moves.length === 0 && !inCheck) {
      return {
        isGameOver: true,
        winner: null,
        reason: ChessEndReason.STALEMATE,
        isDraw: true,
      };
    }

    // 50-move rule
    if (board.halfMoveClock >= 100) {
      return {
        isGameOver: true,
        winner: null,
        reason: ChessEndReason.FIFTY_MOVE_RULE,
        isDraw: true,
      };
    }

    // Insufficient material
    if (this.hasInsufficientMaterial(board)) {
      return {
        isGameOver: true,
        winner: null,
        reason: ChessEndReason.INSUFFICIENT_MATERIAL,
        isDraw: true,
      };
    }

    return {
      isGameOver: false,
      winner: null,
      isDraw: false,
    };
  }

  /**
   * Check for insufficient material draw
   */
  hasInsufficientMaterial(board: ChessBoardState): boolean {
    const whitePieces = this.getPlayerPieces(board, PlayerColor.RED);
    const blackPieces = this.getPlayerPieces(board, PlayerColor.BLACK);

    // King vs King
    if (whitePieces.length === 1 && blackPieces.length === 1) {
      return true;
    }

    // King + minor vs King
    if (whitePieces.length === 1 && blackPieces.length === 2) {
      const nonKing = blackPieces.find((p) => p.type !== ChessPieceType.KING);
      if (
        nonKing &&
        (nonKing.type === ChessPieceType.KNIGHT ||
          nonKing.type === ChessPieceType.BISHOP)
      ) {
        return true;
      }
    }

    if (blackPieces.length === 1 && whitePieces.length === 2) {
      const nonKing = whitePieces.find((p) => p.type !== ChessPieceType.KING);
      if (
        nonKing &&
        (nonKing.type === ChessPieceType.KNIGHT ||
          nonKing.type === ChessPieceType.BISHOP)
      ) {
        return true;
      }
    }

    // King + Bishop vs King + Bishop (same color bishops)
    if (whitePieces.length === 2 && blackPieces.length === 2) {
      const whiteBishop = whitePieces.find(
        (p) => p.type === ChessPieceType.BISHOP,
      );
      const blackBishop = blackPieces.find(
        (p) => p.type === ChessPieceType.BISHOP,
      );
      if (whiteBishop && blackBishop) {
        const whiteSquareColor =
          (whiteBishop.position.row + whiteBishop.position.col) % 2;
        const blackSquareColor =
          (blackBishop.position.row + blackBishop.position.col) % 2;
        if (whiteSquareColor === blackSquareColor) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Generate algebraic notation for a move
   */
  getMoveNotation(board: ChessBoardState, move: ChessMove): string {
    // Castling
    if (move.isCastling === "kingside") return "O-O";
    if (move.isCastling === "queenside") return "O-O-O";

    const piece = this.getPieceAt(board, move.from);
    if (!piece) return "";

    const files = "abcdefgh";
    const ranks = "87654321";

    let notation = "";

    // Piece letter (pawns don't have one)
    if (piece.type !== ChessPieceType.PAWN) {
      const pieceLetters: Record<ChessPieceType, string> = {
        [ChessPieceType.KING]: "K",
        [ChessPieceType.QUEEN]: "Q",
        [ChessPieceType.ROOK]: "R",
        [ChessPieceType.BISHOP]: "B",
        [ChessPieceType.KNIGHT]: "N",
        [ChessPieceType.PAWN]: "",
      };
      notation += pieceLetters[piece.type];
    }

    // Disambiguation for pieces of same type that can move to same square
    // (simplified - full implementation would check all pieces)

    // Capture indicator
    if (move.captures && move.captures.length > 0) {
      if (piece.type === ChessPieceType.PAWN) {
        notation += files[move.from.col];
      }
      notation += "x";
    }

    // Destination square
    notation += files[move.to.col] + ranks[move.to.row];

    // Promotion
    if (move.promotion) {
      const promoLetters: Record<ChessPieceType, string> = {
        [ChessPieceType.QUEEN]: "Q",
        [ChessPieceType.ROOK]: "R",
        [ChessPieceType.BISHOP]: "B",
        [ChessPieceType.KNIGHT]: "N",
        [ChessPieceType.KING]: "",
        [ChessPieceType.PAWN]: "",
      };
      notation += "=" + promoLetters[move.promotion];
    }

    // Check or checkmate indicator
    if (move.isCheckmate) {
      notation += "#";
    } else if (move.isCheck) {
      notation += "+";
    }

    return notation;
  }

  /**
   * Convert board state to FEN notation
   */
  toFEN(board: ChessBoardState, currentTurn: PlayerColor): string {
    // Piece placement
    let fen = "";
    for (let row = 0; row < 8; row++) {
      let emptyCount = 0;
      for (let col = 0; col < 8; col++) {
        const piece = this.getPieceAt(board, { row, col });
        if (piece) {
          if (emptyCount > 0) {
            fen += emptyCount;
            emptyCount = 0;
          }
          const pieceChars: Record<ChessPieceType, string> = {
            [ChessPieceType.KING]: "k",
            [ChessPieceType.QUEEN]: "q",
            [ChessPieceType.ROOK]: "r",
            [ChessPieceType.BISHOP]: "b",
            [ChessPieceType.KNIGHT]: "n",
            [ChessPieceType.PAWN]: "p",
          };
          let char = pieceChars[piece.type];
          if (piece.color === PlayerColor.RED) {
            char = char.toUpperCase();
          }
          fen += char;
        } else {
          emptyCount++;
        }
      }
      if (emptyCount > 0) {
        fen += emptyCount;
      }
      if (row < 7) fen += "/";
    }

    // Active color
    fen += " " + (currentTurn === PlayerColor.RED ? "w" : "b");

    // Castling availability
    let castling = "";
    if (board.castlingRights.whiteKingSide) castling += "K";
    if (board.castlingRights.whiteQueenSide) castling += "Q";
    if (board.castlingRights.blackKingSide) castling += "k";
    if (board.castlingRights.blackQueenSide) castling += "q";
    if (!castling) castling = "-";
    fen += " " + castling;

    // En passant target
    if (board.enPassantTarget) {
      const files = "abcdefgh";
      const ranks = "87654321";
      fen +=
        " " +
        files[board.enPassantTarget.col] +
        ranks[board.enPassantTarget.row];
    } else {
      fen += " -";
    }

    // Half-move clock and full move number
    fen += " " + board.halfMoveClock + " " + board.fullMoveNumber;

    return fen;
  }
}
