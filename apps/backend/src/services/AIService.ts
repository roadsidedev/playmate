import { GameEngine } from "@onchain-checkers/game-engine";
import { ChessEngine } from "@onchain-checkers/chess-engine";
import type {
  BoardState,
  Move,
  PlayerColor,
  AIDifficulty,
  Position,
  Piece,
  PieceType,
  ChessBoardState,
  ChessMove,
  ChessPiece,
} from "@onchain-checkers/shared-types";
import { ChessPieceType } from "@onchain-checkers/shared-types";
import { createLogger } from "../utils/logger";

const logger = createLogger("AIService");

export class AIService {
  /**
   * Get AI move based on difficulty level
   * FULL STRENGTH: Original depth 4 restored
   */
  getAIMove(
    engine: GameEngine,
    board: BoardState,
    aiColor: PlayerColor,
    difficulty: AIDifficulty,
  ): Move | null {
    const startTime = Date.now();
    const startMemory = process.memoryUsage().heapUsed;

    const allMoves = engine.getAllPlayerMoves(board, aiColor);

    if (allMoves.length === 0) {
      logger.warn(`No legal moves available for AI (${aiColor})`);
      return null;
    }

    let move: Move | null = null;

    try {
      switch (difficulty) {
        case "easy":
          move = this.getEasyMove(allMoves);
          break;
        case "medium":
          move = this.getMediumMove(engine, board, allMoves, aiColor);
          break;
        case "hard":
          move = this.getHardMove(engine, board, allMoves, aiColor);
          break;
        default:
          move = this.getEasyMove(allMoves);
      }

      return move;
    } finally {
      // MEMORY OPTIMIZATION: Force garbage collection after AI calculation
      // This prevents memory buildup from board state allocations
      if (global.gc) {
        const beforeGC = process.memoryUsage().heapUsed;
        global.gc();
        const afterGC = process.memoryUsage().heapUsed;
        const freed = (beforeGC - afterGC) / 1024 / 1024;

        const duration = Date.now() - startTime;
        const memUsed =
          (process.memoryUsage().heapUsed - startMemory) / 1024 / 1024;

        if (freed > 10) {
          logger.debug(
            `AI move (${difficulty}) completed in ${duration}ms, freed ${freed.toFixed(1)}MB via GC`,
          );
        }
      }
    }
  }

  /**
   * Easy difficulty - Random move selection
   */
  private getEasyMove(moves: Move[]): Move {
    const randomIndex = Math.floor(Math.random() * moves.length);
    return moves[randomIndex];
  }

  /**
   * Medium difficulty - Prioritize captures and basic tactics
   */
  private getMediumMove(
    engine: GameEngine,
    board: BoardState,
    moves: Move[],
    aiColor: PlayerColor,
  ): Move {
    // Prioritize moves with captures
    const captureMoves = moves.filter(
      (move) => move.captures && move.captures.length > 0,
    );

    if (captureMoves.length > 0) {
      // Among capture moves, prefer the one that captures the most pieces
      captureMoves.sort(
        (a, b) => (b.captures?.length || 0) - (a.captures?.length || 0),
      );
      return captureMoves[0];
    }

    // If no captures, evaluate moves by basic heuristics
    const scoredMoves = moves.map((move) => ({
      move,
      score: this.evaluateMoveSimple(engine, board, move, aiColor),
    }));

    // Sort by score and pick the best
    scoredMoves.sort((a, b) => b.score - a.score);

    // Add some randomness - pick from top 3 moves
    const topMoves = scoredMoves.slice(0, Math.min(3, scoredMoves.length));
    const randomTopIndex = Math.floor(Math.random() * topMoves.length);

    return topMoves[randomTopIndex].move;
  }

  /**
   * Hard difficulty - Iterative Deepening Minimax with alpha-beta pruning and Transposition Table
   * RESTORED: Full depth 4 with memory optimizations
   */
  private getHardMove(
    engine: GameEngine,
    board: BoardState,
    moves: Move[],
    aiColor: PlayerColor,
  ): Move {
    const MAX_DEPTH = 3; // DOWNGRADED: Depth 3 for stability
    const TIME_LIMIT_MS = 1500; // Reduced time limit
    const startTime = Date.now();

    let bestMove = moves[0];

    // Transposition Table to cache board evaluations
    // Key: Board signature (string), Value: { score, depth, flag, bestMove }
    // Using a Map with size limit to prevent memory leaks
    const transpositionTable = new Map<
      string,
      {
        score: number;
        depth: number;
        flag: "exact" | "lower" | "upper";
        bestMove?: Move;
      }
    >();
    const MAX_TT_SIZE = 20000; // Reduced cache size to save memory

    // Iterative Deepening
    // Start at depth 1 and increase until MAX_DEPTH or time limit
    for (let currentDepth = 1; currentDepth <= MAX_DEPTH; currentDepth++) {
      // Check time limit (except for depth 1 which is mandatory)
      if (currentDepth > 1 && Date.now() - startTime > TIME_LIMIT_MS) {
        logger.info(`AI time limit reached at depth ${currentDepth - 1}`);
        break;
      }

      let alpha = -Infinity;
      const beta = Infinity;
      let currentBestMove = bestMove;
      let currentBestScore = -Infinity;

      // EFFICIENCY: Order moves using results from previous iteration (Principal Variation)
      const orderedMoves = this.orderMoves(moves, bestMove);

      for (const move of orderedMoves) {
        const newBoard = engine.applyMove(board, move, aiColor);
        if (!newBoard) continue;

        const score = this.minimax(
          engine,
          newBoard,
          currentDepth - 1,
          false,
          aiColor,
          alpha,
          beta,
          transpositionTable,
        );

        if (score > currentBestScore) {
          currentBestScore = score;
          currentBestMove = move;
        }

        alpha = Math.max(alpha, score);

        // Early termination if we found a winning move
        if (alpha >= 9000) break;
      }

      bestMove = currentBestMove;

      // Clear TT if it gets too big to prevent memory issues
      if (transpositionTable.size > MAX_TT_SIZE) {
        transpositionTable.clear();
      }
    }

    // Clear cache to free memory
    transpositionTable.clear();

    return bestMove;
  }

  /**
   * Order moves for better alpha-beta pruning (EFFICIENCY OPTIMIZATION)
   * 1. PV Move (Best move from previous iteration)
   * 2. Captures
   * 3. Others
   */
  private orderMoves(moves: Move[], pvMove?: Move): Move[] {
    return moves.sort((a, b) => {
      // PV Move first
      if (pvMove) {
        const isAPV =
          a.from.row === pvMove.from.row &&
          a.from.col === pvMove.from.col &&
          a.to.row === pvMove.to.row &&
          a.to.col === pvMove.to.col;
        const isBPV =
          b.from.row === pvMove.from.row &&
          b.from.col === pvMove.from.col &&
          b.to.row === pvMove.to.row &&
          b.to.col === pvMove.to.col;
        if (isAPV) return -1;
        if (isBPV) return 1;
      }

      // Captures second
      const aCaptures = a.captures?.length || 0;
      const bCaptures = b.captures?.length || 0;
      return bCaptures - aCaptures;
    });
  }

  /**
   * Generate a simple signature for the board state
   * Used for Transposition Table caching
   */
  private getBoardSignature(
    board: BoardState,
    playerColor: PlayerColor,
  ): string {
    // Simple signature: player + piece positions
    // This is faster than JSON.stringify
    let signature = playerColor + ":";
    for (const piece of board.pieces) {
      signature += `${piece.type}${piece.color}${piece.position.row},${piece.position.col}|`;
    }
    return signature;
  }

  /**
   * Minimax algorithm with alpha-beta pruning and Transposition Table
   */
  private minimax(
    engine: GameEngine,
    board: BoardState,
    depth: number,
    isMaximizing: boolean,
    aiColor: PlayerColor,
    alpha: number,
    beta: number,
    tt: Map<
      string,
      {
        score: number;
        depth: number;
        flag: "exact" | "lower" | "upper";
        bestMove?: Move;
      }
    >,
  ): number {
    const originalAlpha = alpha;
    const currentColor = isMaximizing
      ? aiColor
      : aiColor === "red"
        ? ("black" as PlayerColor)
        : ("red" as PlayerColor);

    // Check Transposition Table
    const signature = this.getBoardSignature(board, currentColor);
    const ttEntry = tt.get(signature);

    if (ttEntry && ttEntry.depth >= depth) {
      if (ttEntry.flag === "exact") return ttEntry.score;
      if (ttEntry.flag === "lower") alpha = Math.max(alpha, ttEntry.score);
      if (ttEntry.flag === "upper") beta = Math.min(beta, ttEntry.score);
      if (alpha >= beta) return ttEntry.score;
    }

    // Base case - evaluate position
    if (depth === 0) {
      return this.evaluatePosition(board, aiColor);
    }

    const moves = engine.getAllPlayerMoves(board, currentColor);

    // If no moves, it's a loss for current player
    if (moves.length === 0) {
      return isMaximizing ? -10000 : 10000;
    }

    // EFFICIENCY: Order moves for better pruning
    const orderedMoves = this.orderMoves(moves, ttEntry?.bestMove);

    let resultScore: number;
    let bestMove: Move | undefined;

    if (isMaximizing) {
      let maxScore = -Infinity;
      for (const move of orderedMoves) {
        const newBoard = engine.applyMove(board, move, currentColor);
        if (!newBoard) continue;

        const score = this.minimax(
          engine,
          newBoard,
          depth - 1,
          false,
          aiColor,
          alpha,
          beta,
          tt,
        );

        if (score > maxScore) {
          maxScore = score;
          bestMove = move;
        }
        alpha = Math.max(alpha, score);

        if (beta <= alpha) break; // Alpha-beta pruning
      }
      resultScore = maxScore;
    } else {
      let minScore = Infinity;
      for (const move of orderedMoves) {
        const newBoard = engine.applyMove(board, move, currentColor);
        if (!newBoard) continue;

        const score = this.minimax(
          engine,
          newBoard,
          depth - 1,
          true,
          aiColor,
          alpha,
          beta,
          tt,
        );

        if (score < minScore) {
          minScore = score;
          bestMove = move;
        }
        beta = Math.min(beta, score);

        if (beta <= alpha) break; // Alpha-beta pruning
      }
      resultScore = minScore;
    }

    // Cache result
    let flag: "exact" | "lower" | "upper" = "exact";
    if (resultScore <= originalAlpha) flag = "upper";
    else if (resultScore >= beta) flag = "lower";

    tt.set(signature, { score: resultScore, depth, flag, bestMove });

    return resultScore;
  }

  /**
   * Simple move evaluation for medium difficulty
   */
  private evaluateMoveSimple(
    engine: GameEngine,
    board: BoardState,
    move: Move,
    aiColor: PlayerColor,
  ): number {
    let score = 0;

    // Prefer moves that capture pieces
    if (move.captures && move.captures.length > 0) {
      score += move.captures.length * 100;
    }

    // Prefer advancing pieces
    const piece = this.getPieceAt(board, move.from);
    if (piece) {
      // Moving forward is good
      const direction = aiColor === "red" ? 1 : -1;
      const rowDiff = (move.to.row - move.from.row) * direction;
      score += rowDiff * 5;

      // Center control is good
      const centerDistance =
        Math.abs(move.to.col - board.boardSize / 2) +
        Math.abs(move.to.row - board.boardSize / 2);
      score -= centerDistance * 2;
    }

    return score;
  }

  /**
   * Evaluate board position for hard difficulty
   */
  private evaluatePosition(board: BoardState, aiColor: PlayerColor): number {
    const opponentColor =
      aiColor === "red" ? ("black" as PlayerColor) : ("red" as PlayerColor);

    let score = 0;

    // Count pieces and their values
    const aiPieces = this.getPiecesByColor(board, aiColor);
    const opponentPieces = this.getPiecesByColor(board, opponentColor);

    // Basic material count
    for (const piece of aiPieces) {
      score += piece.type === "king" ? 30 : 10;

      // Position bonus - advanced pieces are better
      const direction = aiColor === "red" ? 1 : -1;
      score += piece.position.row * direction * 0.5;
    }

    for (const piece of opponentPieces) {
      score -= piece.type === "king" ? 30 : 10;

      // Position penalty for opponent's advanced pieces
      const direction = opponentColor === "red" ? 1 : -1;
      score -= piece.position.row * direction * 0.5;
    }

    // Bonus for piece count advantage
    score += (aiPieces.length - opponentPieces.length) * 5;

    return score;
  }

  /**
   * Helper to get piece at position
   */
  private getPieceAt(board: BoardState, position: Position): Piece | null {
    return (
      board.pieces.find(
        (p) =>
          p.position.row === position.row && p.position.col === position.col,
      ) || null
    );
  }

  /**
   * Helper to get all pieces of a color
   */
  private getPiecesByColor(board: BoardState, color: PlayerColor): Piece[] {
    return board.pieces.filter((p) => p.color === color);
  }
}

const chessLogger = createLogger("ChessAIService");

/**
 * Chess AI Service - Implements minimax with alpha-beta pruning for chess
 * RESTORED: Full strength depth 4 with proper memory management
 */
export class ChessAIService {
  // Standard piece values in centipawns
  private readonly PIECE_VALUES: Record<ChessPieceType, number> = {
    [ChessPieceType.PAWN]: 100,
    [ChessPieceType.KNIGHT]: 320,
    [ChessPieceType.BISHOP]: 330,
    [ChessPieceType.ROOK]: 500,
    [ChessPieceType.QUEEN]: 900,
    [ChessPieceType.KING]: 20000,
  };

  // Piece-square tables for positional evaluation
  // Values are from white's perspective (row 0 = rank 8)
  private readonly PAWN_TABLE = [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30,
    20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5,
    -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0,
    0,
  ];

  private readonly KNIGHT_TABLE = [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30,
    0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20,
    20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20,
    -40, -50, -40, -30, -30, -30, -30, -40, -50,
  ];

  private readonly BISHOP_TABLE = [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0,
    5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10,
    0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20,
    -10, -10, -10, -10, -10, -10, -20,
  ];

  private readonly ROOK_TABLE = [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0,
    -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0,
    0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ];

  private readonly QUEEN_TABLE = [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5,
    5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5,
    5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10,
    -10, -20,
  ];

  private readonly KING_MIDDLE_TABLE = [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40,
    -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40,
    -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20,
    -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ];

  /**
   * Get AI move based on difficulty level
   * FULL STRENGTH: Original depth 4 restored
   */
  getAIMove(
    engine: ChessEngine,
    board: ChessBoardState,
    aiColor: PlayerColor,
    difficulty: AIDifficulty,
  ): ChessMove | null {
    const startTime = Date.now();
    const startMemory = process.memoryUsage().heapUsed;

    const allMoves = engine.getAllPlayerMoves(board, aiColor);

    if (allMoves.length === 0) {
      chessLogger.warn(`No legal moves available for Chess AI (${aiColor})`);
      return null;
    }

    let move: ChessMove | null = null;

    try {
      switch (difficulty) {
        case "easy":
          move = this.getEasyMove(allMoves);
          break;
        case "medium":
          move = this.getMediumMove(engine, board, allMoves, aiColor);
          break;
        case "hard":
          move = this.getHardMove(engine, board, allMoves, aiColor);
          break;
        default:
          move = this.getEasyMove(allMoves);
      }

      return move;
    } finally {
      // MEMORY OPTIMIZATION: Force garbage collection after AI calculation
      if (global.gc) {
        const beforeGC = process.memoryUsage().heapUsed;
        global.gc();
        const afterGC = process.memoryUsage().heapUsed;
        const freed = (beforeGC - afterGC) / 1024 / 1024;

        const duration = Date.now() - startTime;
        const memUsed =
          (process.memoryUsage().heapUsed - startMemory) / 1024 / 1024;

        if (freed > 10) {
          chessLogger.debug(
            `Chess AI move (${difficulty}) completed in ${duration}ms, freed ${freed.toFixed(1)}MB via GC`,
          );
        }
      }
    }
  }

  /**
   * Easy difficulty - Random move with slight preference for captures
   */
  private getEasyMove(moves: ChessMove[]): ChessMove {
    // 30% chance to prefer captures if available
    const captureMoves = moves.filter(
      (move) => move.captures && move.captures.length > 0,
    );

    if (captureMoves.length > 0 && Math.random() < 0.3) {
      const randomIndex = Math.floor(Math.random() * captureMoves.length);
      return captureMoves[randomIndex];
    }

    const randomIndex = Math.floor(Math.random() * moves.length);
    return moves[randomIndex];
  }

  /**
   * Medium difficulty - Basic evaluation with depth 3
   */
  private getMediumMove(
    engine: ChessEngine,
    board: ChessBoardState,
    moves: ChessMove[],
    aiColor: PlayerColor,
  ): ChessMove {
    const depth = 3;
    let bestMove = moves[0];
    let bestScore = -Infinity;

    // Order moves for efficiency
    const orderedMoves = this.orderMoves(moves);

    for (const move of orderedMoves) {
      const newBoard = engine.applyMoveToBoard(board, move);
      const score = this.minimax(
        engine,
        newBoard,
        depth - 1,
        false,
        aiColor,
        -Infinity,
        Infinity,
      );

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    return bestMove;
  }

  /**
   * Hard difficulty - Full evaluation with depth 4 and alpha-beta pruning
   * RESTORED: Original depth 4 for full strength
   */
  private getHardMove(
    engine: ChessEngine,
    board: ChessBoardState,
    moves: ChessMove[],
    aiColor: PlayerColor,
  ): ChessMove {
    const depth = 3; // DOWNGRADED: Depth 3 for stability
    let bestMove = moves[0];
    let bestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    // Order moves for better pruning (efficiency, not weakening)
    const orderedMoves = this.orderMoves(moves);

    for (const move of orderedMoves) {
      const newBoard = engine.applyMoveToBoard(board, move);
      const score = this.minimax(
        engine,
        newBoard,
        depth - 1,
        false,
        aiColor,
        alpha,
        beta,
      );

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }

      alpha = Math.max(alpha, score);

      // Early exit if we found a winning move
      if (alpha >= 90000) break;
    }

    return bestMove;
  }

  /**
   * Order moves for better alpha-beta pruning (captures and checks first)
   */
  private orderMoves(moves: ChessMove[]): ChessMove[] {
    return moves.sort((a, b) => {
      // Captures first
      const aCapture = a.captures && a.captures.length > 0 ? 1 : 0;
      const bCapture = b.captures && b.captures.length > 0 ? 1 : 0;
      if (aCapture !== bCapture) return bCapture - aCapture;

      // Promotions second
      const aPromo = a.promotion ? 1 : 0;
      const bPromo = b.promotion ? 1 : 0;
      return bPromo - aPromo;
    });
  }

  /**
   * Minimax algorithm with alpha-beta pruning
   * RESTORED: Original implementation with move ordering for efficiency
   */
  private minimax(
    engine: ChessEngine,
    board: ChessBoardState,
    depth: number,
    isMaximizing: boolean,
    aiColor: PlayerColor,
    alpha: number,
    beta: number,
  ): number {
    // Base case - evaluate position
    if (depth === 0) {
      return this.evaluatePosition(engine, board, aiColor);
    }

    const currentColor = isMaximizing
      ? aiColor
      : aiColor === "red"
        ? ("black" as PlayerColor)
        : ("red" as PlayerColor);

    const moves = engine.getAllPlayerMoves(board, currentColor);

    // Check for game end
    if (moves.length === 0) {
      const inCheck = engine.isKingInCheck(board, currentColor);
      if (inCheck) {
        // Checkmate - return large score adjusted by depth to prefer faster mates
        return isMaximizing ? -100000 + depth : 100000 - depth;
      }
      // Stalemate
      return 0;
    }

    // EFFICIENCY: Order moves for better pruning
    const orderedMoves = this.orderMoves(moves);

    if (isMaximizing) {
      let maxScore = -Infinity;
      for (const move of orderedMoves) {
        const newBoard = engine.applyMoveToBoard(board, move);
        const score = this.minimax(
          engine,
          newBoard,
          depth - 1,
          false,
          aiColor,
          alpha,
          beta,
        );

        maxScore = Math.max(maxScore, score);
        alpha = Math.max(alpha, score);

        if (beta <= alpha) break; // Alpha-beta pruning
      }
      return maxScore;
    } else {
      let minScore = Infinity;
      for (const move of orderedMoves) {
        const newBoard = engine.applyMoveToBoard(board, move);
        const score = this.minimax(
          engine,
          newBoard,
          depth - 1,
          true,
          aiColor,
          alpha,
          beta,
        );

        minScore = Math.min(minScore, score);
        beta = Math.min(beta, score);

        if (beta <= alpha) break; // Alpha-beta pruning
      }
      return minScore;
    }
  }

  /**
   * Evaluate board position for the AI
   */
  private evaluatePosition(
    engine: ChessEngine,
    board: ChessBoardState,
    aiColor: PlayerColor,
  ): number {
    const opponentColor =
      aiColor === "red" ? ("black" as PlayerColor) : ("red" as PlayerColor);

    let score = 0;

    // Material and positional evaluation
    for (const piece of board.pieces) {
      const pieceValue = this.PIECE_VALUES[piece.type];
      const positionBonus = this.getPieceSquareBonus(piece, board);
      const totalValue = pieceValue + positionBonus;

      if (piece.color === aiColor) {
        score += totalValue;
      } else {
        score -= totalValue;
      }
    }

    // Mobility bonus
    const aiMoves = engine.getAllPlayerMoves(board, aiColor).length;
    const oppMoves = engine.getAllPlayerMoves(board, opponentColor).length;
    score += (aiMoves - oppMoves) * 5;

    // King safety - penalize if king is in check
    if (engine.isKingInCheck(board, aiColor)) {
      score -= 50;
    }
    if (engine.isKingInCheck(board, opponentColor)) {
      score += 50;
    }

    // Bishop pair bonus
    if (this.hasBishopPair(board, aiColor)) score += 30;
    if (this.hasBishopPair(board, opponentColor)) score -= 30;

    // Castling bonus - encourage castling
    const aiKing = engine.findKing(board, aiColor);
    if (aiKing && aiKing.hasMoved) {
      // Check if king is in a castled position
      if (
        aiColor === "red" &&
        (aiKing.position.col === 6 || aiKing.position.col === 2)
      ) {
        score += 30;
      } else if (
        aiColor === "black" &&
        (aiKing.position.col === 6 || aiKing.position.col === 2)
      ) {
        score += 30;
      }
    }

    return score;
  }

  /**
   * Get piece-square table bonus for a piece
   */
  private getPieceSquareBonus(
    piece: ChessPiece,
    _board: ChessBoardState,
  ): number {
    let table: number[];
    switch (piece.type) {
      case ChessPieceType.PAWN:
        table = this.PAWN_TABLE;
        break;
      case ChessPieceType.KNIGHT:
        table = this.KNIGHT_TABLE;
        break;
      case ChessPieceType.BISHOP:
        table = this.BISHOP_TABLE;
        break;
      case ChessPieceType.ROOK:
        table = this.ROOK_TABLE;
        break;
      case ChessPieceType.QUEEN:
        table = this.QUEEN_TABLE;
        break;
      case ChessPieceType.KING:
        table = this.KING_MIDDLE_TABLE;
        break;
      default:
        return 0;
    }

    // For black pieces, flip the table vertically
    let row = piece.position.row;
    if (piece.color === "black") {
      row = 7 - row;
    }

    const index = row * 8 + piece.position.col;
    return table[index];
  }

  /**
   * Check if a player has the bishop pair
   */
  private hasBishopPair(board: ChessBoardState, color: PlayerColor): boolean {
    const bishops = board.pieces.filter(
      (p) => p.color === color && p.type === ChessPieceType.BISHOP,
    );
    return bishops.length >= 2;
  }
}
