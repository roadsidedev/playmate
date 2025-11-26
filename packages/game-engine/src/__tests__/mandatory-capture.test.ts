import { GameEngine } from "../engine";
import { getRuleConfig } from "../rules/configs";
import {
  RuleType,
  PlayerColor,
  PieceType,
  BoardState,
  Move,
} from "@onchain-checkers/shared-types";

describe("Mandatory Capture - International Rules", () => {
  let engine: GameEngine;

  beforeEach(() => {
    const config = getRuleConfig(RuleType.INTERNATIONAL);
    engine = new GameEngine(config);
  });

  describe("Basic mandatory capture", () => {
    it("should prevent simple moves when a capture is available", () => {
      // Create a board state where red has a capture available
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 5, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 3, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Try to make a simple move with the piece at (3,2)
      // This should be invalid because the piece at (5,2) can capture
      const simpleMove: Move = {
        from: { row: 3, col: 2 },
        to: { row: 4, col: 3 },
      };

      const result = engine.applyMoveWithContinuation(
        board,
        simpleMove,
        PlayerColor.RED,
        null,
      );

      expect(result.isValid).toBe(false);
      expect(result.reason).toContain("capture");
    });

    it("should allow capture move when capture is available", () => {
      // Create a board state where red has a capture available
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 5, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Make a capture move
      const captureMove: Move = {
        from: { row: 5, col: 2 },
        to: { row: 7, col: 4 },
        captures: [{ row: 6, col: 3 }],
      };

      const result = engine.applyMoveWithContinuation(
        board,
        captureMove,
        PlayerColor.RED,
        null,
      );

      expect(result.isValid).toBe(true);
    });

    it("should allow simple moves when no captures are available", () => {
      // Create a board state with no captures available
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 3, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 8, col: 7 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Make a simple move
      const simpleMove: Move = {
        from: { row: 3, col: 2 },
        to: { row: 4, col: 3 },
      };

      const result = engine.applyMoveWithContinuation(
        board,
        simpleMove,
        PlayerColor.RED,
        null,
      );

      expect(result.isValid).toBe(true);
    });
  });

  describe("Multi-capture sequences", () => {
    it("should enforce continuation of capture sequence", () => {
      // Create a board state where a multi-capture is possible
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 3, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 4, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 5 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Make first capture
      const firstCapture: Move = {
        from: { row: 3, col: 2 },
        to: { row: 5, col: 4 },
        captures: [{ row: 4, col: 3 }],
      };

      const result1 = engine.applyMoveWithContinuation(
        board,
        firstCapture,
        PlayerColor.RED,
        null,
      );

      expect(result1.isValid).toBe(true);
      expect(result1.capturesAvailable).toBe(true);
      expect(result1.capturePosition).toEqual({ row: 5, col: 4 });

      // Now try to make a move with a different piece - should be rejected
      const newBoard = result1.newBoard;
      const invalidMove: Move = {
        from: { row: 2, col: 1 },
        to: { row: 3, col: 2 },
      };

      const result2 = engine.applyMoveWithContinuation(
        newBoard,
        invalidMove,
        PlayerColor.RED,
        result1.capturePosition,
      );

      expect(result2.isValid).toBe(false);
      expect(result2.reason).toContain("continue");
    });

    it("should require completion of entire capture sequence", () => {
      // Create a board state where a multi-capture is possible
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 3, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 4, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 5 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Make first capture
      const firstCapture: Move = {
        from: { row: 3, col: 2 },
        to: { row: 5, col: 4 },
        captures: [{ row: 4, col: 3 }],
      };

      const result1 = engine.applyMoveWithContinuation(
        board,
        firstCapture,
        PlayerColor.RED,
        null,
      );

      expect(result1.isValid).toBe(true);
      expect(result1.capturesAvailable).toBe(true);

      // Complete the sequence with second capture
      const secondCapture: Move = {
        from: { row: 5, col: 4 },
        to: { row: 7, col: 6 },
        captures: [{ row: 6, col: 5 }],
      };

      const result2 = engine.applyMoveWithContinuation(
        result1.newBoard,
        secondCapture,
        PlayerColor.RED,
        result1.capturePosition,
      );

      expect(result2.isValid).toBe(true);
      expect(result2.capturesAvailable).toBe(false);
    });

    it("should not allow stopping mid-sequence", () => {
      // Create a board state where a multi-capture is possible
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 3, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 4, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 5 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Make first capture
      const firstCapture: Move = {
        from: { row: 3, col: 2 },
        to: { row: 5, col: 4 },
        captures: [{ row: 4, col: 3 }],
      };

      const result1 = engine.applyMoveWithContinuation(
        board,
        firstCapture,
        PlayerColor.RED,
        null,
      );

      expect(result1.isValid).toBe(true);
      expect(result1.capturesAvailable).toBe(true);

      // The piece at (5,4) MUST continue capturing
      // If we try to end the turn here, the game logic should keep the turn with the same player
      expect(result1.capturePosition).toEqual({ row: 5, col: 4 });
    });
  });

  describe("Choice of capture paths", () => {
    it("should allow choosing between multiple capture sequences", () => {
      // Create a board where red can choose between two different captures
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 5, col: 4 },
            color: PlayerColor.RED,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 3 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 6, col: 5 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // Should be able to capture in either direction
      const captureLeft: Move = {
        from: { row: 5, col: 4 },
        to: { row: 7, col: 2 },
        captures: [{ row: 6, col: 3 }],
      };

      const captureRight: Move = {
        from: { row: 5, col: 4 },
        to: { row: 7, col: 6 },
        captures: [{ row: 6, col: 5 }],
      };

      const result1 = engine.applyMoveWithContinuation(
        board,
        captureLeft,
        PlayerColor.RED,
        null,
      );
      expect(result1.isValid).toBe(true);

      // Test the other direction with fresh board
      const result2 = engine.applyMoveWithContinuation(
        board,
        captureRight,
        PlayerColor.RED,
        null,
      );
      expect(result2.isValid).toBe(true);
    });
  });

  describe("Flying kings multi-capture", () => {
    it("should enforce multi-capture for flying kings", () => {
      // Create a board with a king that can make multiple captures
      const board: BoardState = {
        boardSize: 10,
        pieces: [
          {
            position: { row: 2, col: 2 },
            color: PlayerColor.RED,
            type: PieceType.KING,
          },
          {
            position: { row: 4, col: 4 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
          {
            position: { row: 7, col: 7 },
            color: PlayerColor.BLACK,
            type: PieceType.REGULAR,
          },
        ],
      };

      // King captures first piece and lands at (6,6)
      const firstCapture: Move = {
        from: { row: 2, col: 2 },
        to: { row: 6, col: 6 },
        captures: [{ row: 4, col: 4 }],
      };

      const result1 = engine.applyMoveWithContinuation(
        board,
        firstCapture,
        PlayerColor.RED,
        null,
      );

      expect(result1.isValid).toBe(true);
      expect(result1.capturesAvailable).toBe(true);
      expect(result1.capturePosition).toEqual({ row: 6, col: 6 });

      // King must continue to capture the second piece
      const secondCapture: Move = {
        from: { row: 6, col: 6 },
        to: { row: 8, col: 8 },
        captures: [{ row: 7, col: 7 }],
      };

      const result2 = engine.applyMoveWithContinuation(
        result1.newBoard,
        secondCapture,
        PlayerColor.RED,
        result1.capturePosition,
      );

      expect(result2.isValid).toBe(true);
      expect(result2.capturesAvailable).toBe(false);
    });
  });
});
