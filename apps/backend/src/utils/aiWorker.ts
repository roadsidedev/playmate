/**
 * @fileoverview AI worker thread for minimax computation.
 * Offloads synchronous AI moves to worker threads.
 */

import { parentPort } from "worker_threads";
import { GameEngine, getRuleConfig } from "@playmate/game-engine";
import { ChessEngine } from "@playmate/chess-engine";
import { AIService, ChessAIService } from "../services/AIService";
import type { AIDifficulty, Move, ChessMove, BoardState, ChessBoardState, PlayerColor, RuleType } from "@playmate/shared-types";

interface AiTask {
  engineType: "checkers" | "chess";
  ruleType?: string;
  boardState: BoardState | ChessBoardState;
  aiColor: "red" | "black";
  aiDifficulty: AIDifficulty;
  isFreePlay: boolean;
}

interface AiResult {
  move: Move | ChessMove | null;
  error?: string;
}

const aiService = new AIService();
const chessAiService = new ChessAIService();

if (parentPort) {
  parentPort.on("message", (task: AiTask) => {
    try {
      let move: any = null;

      if (task.engineType === "chess") {
        const engine = new ChessEngine();
        move = chessAiService.getAIMove(
          engine,
          task.boardState as ChessBoardState,
          task.aiColor as PlayerColor,
          task.aiDifficulty,
          task.isFreePlay
        );
      } else {
        const ruleConfig = getRuleConfig(task.ruleType as RuleType || "american");
        const engine = new GameEngine(ruleConfig);
        move = aiService.getAIMove(
          engine,
          task.boardState as BoardState,
          task.aiColor as PlayerColor,
          task.aiDifficulty,
          task.isFreePlay
        );
      }

      const result: AiResult = { move };
      parentPort!.postMessage(result);
    } catch (error: unknown) {
      const result: AiResult = { move: null, error: error instanceof Error ? error.message : String(error) };
      parentPort!.postMessage(result);
    }
    // Schedule heap cleanup after the response is sent — prevents memory creep
    // across many AI moves in a long practice game. Runs off the hot path via
    // setImmediate so it doesn't delay the result posting to the parent.
    if (global.gc) {
      setImmediate(() => global.gc!());
    }
  });
}
