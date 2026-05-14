/**
 * @fileoverview AI Worker Pool — offloads synchronous minimax computation to worker threads.
 *
 * PREVIOUS BEHAVIOR: AI moves blocked the main event loop for 200-800ms each.
 * With 20 concurrent AI moves, this caused up to 16s of cumulative blocking,
 * tripping Socket.IO ping/pong timeouts for all connected clients.
 *
 * FIX: Moves AI computation to a dedicated worker pool (default 4 threads).
 * Each worker runs in its own V8 isolate with its own heap, leaving the main
 * thread free to handle socket I/O, DB queries, and HTTP responses.
 */

import { Worker } from "worker_threads";
import path from "path";
import { createLogger } from "./logger";
import type { AIDifficulty, Move, ChessMove, BoardState, ChessBoardState, PlayerColor, RuleType } from "@playmate/shared-types";

const logger = createLogger("AiWorkerPool");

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

interface PoolWorker {
  worker: Worker;
  busy: boolean;
  taskId: number;
}

export class AiWorkerPool {
  private workers: PoolWorker[] = [];
  private taskQueue: Array<{ task: AiTask; resolve: (result: AiResult) => void; reject: (err: Error) => void }> = [];
  private nextTaskId = 0;
  private poolSize: number;

  constructor(poolSize = 4) {
    this.poolSize = poolSize;
    this.initialize();
  }

  private initialize(): void {
    const isTsEnv = __filename.endsWith(".ts") || process.execArgv.some(a => a.includes("tsx"));
    const workerFile = isTsEnv
      ? path.resolve(__dirname, "aiWorker.ts")
      : path.resolve(__dirname, "aiWorker.js");

    for (let i = 0; i < this.poolSize; i++) {
      try {
        const worker = new Worker(workerFile, {
          workerData: { workerId: i },
          execArgv: isTsEnv ? ["--import", "tsx"] : [],
        });

        const pw: PoolWorker = { worker, busy: false, taskId: 0 };

        worker.on("message", (result: AiResult) => {
          pw.busy = false;
          this.dispatch();
        });

        worker.on("error", (err) => {
          logger.error(`Worker ${i} error:`, err);
          pw.busy = false;
          this.dispatch();
          this.replaceWorker(i);
        });

        worker.on("exit", (code) => {
          if (code !== 0) {
            logger.warn(`Worker ${i} exited with code ${code}, replacing...`);
          }
          pw.busy = false;
          this.replaceWorker(i);
        });

        this.workers.push(pw);
        logger.info(`AI worker ${i}/${this.poolSize} started`);
      } catch (err) {
        logger.error(`Failed to start AI worker ${i}:`, err);
      }
    }

    if (this.workers.length === 0) {
      logger.warn("No AI workers started — AI moves will run on the main thread as fallback");
    }
  }

  private replaceWorker(index: number): void {
    if (index >= this.workers.length) return;
    const old = this.workers[index];
    try { old.worker.terminate(); } catch {}
    const isTsEnv = __filename.endsWith(".ts") || process.execArgv.some(a => a.includes("tsx"));
    const workerFile = isTsEnv
      ? path.resolve(__dirname, "aiWorker.ts")
      : path.resolve(__dirname, "aiWorker.js");
    try {
      const worker = new Worker(workerFile, {
        workerData: { workerId: index },
        execArgv: isTsEnv ? ["--import", "tsx"] : [],
      });
      this.workers[index] = { worker, busy: false, taskId: 0 };
      this.dispatch();
    } catch (err) {
      logger.error(`Failed to replace worker ${index}:`, err);
    }
  }

  /**
   * Execute an AI move computation on a worker thread.
   * Falls back to main-thread synchronous execution if no workers are available.
   */
  async execute(task: AiTask): Promise<AiResult> {
    if (this.workers.length === 0) {
      return this.executeFallback(task);
    }

    return new Promise((resolve, reject) => {
      this.taskQueue.push({ task, resolve, reject });
      this.dispatch();
    });
  }

  private dispatch(): void {
    while (this.taskQueue.length > 0) {
      const idleWorker = this.workers.find(w => !w.busy);
      if (!idleWorker) break;

      const entry = this.taskQueue.shift();
      if (!entry) break;

      idleWorker.busy = true;
      idleWorker.taskId = this.nextTaskId++;
      idleWorker.worker.postMessage(entry.task);
    }
  }

  /**
   * Fallback: run AI computation on the main thread (blocking) when no workers are available.
   */
  private async executeFallback(task: AiTask): Promise<AiResult> {
    const { GameEngine, getRuleConfig } = await import("@playmate/game-engine");
    const { ChessEngine } = await import("@playmate/chess-engine");
    const { AIService, ChessAIService } = await import("../services/AIService");

    try {
      let move: any = null;
      if (task.engineType === "chess") {
        const engine = new ChessEngine();
        const service = new ChessAIService();
        move = service.getAIMove(
          engine,
          task.boardState as ChessBoardState,
          task.aiColor as PlayerColor,
          task.aiDifficulty,
          task.isFreePlay
        );
      } else {
        const ruleConfig = getRuleConfig(task.ruleType as RuleType || "american");
        const engine = new GameEngine(ruleConfig);
        const service = new AIService();
        move = service.getAIMove(
          engine,
          task.boardState as BoardState,
          task.aiColor as PlayerColor,
          task.aiDifficulty,
          task.isFreePlay
        );
      }
      return { move };
    } catch (error: unknown) {
      return { move: null, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Terminate all workers
   */
  async terminate(): Promise<void> {
    await Promise.allSettled(this.workers.map(w => w.worker.terminate()));
    this.workers = [];
    this.taskQueue = [];
    logger.info("AI worker pool terminated");
  }

  getStats() {
    return {
      poolSize: this.workers.length,
      busy: this.workers.filter(w => w.busy).length,
      queued: this.taskQueue.length,
      idle: this.workers.filter(w => !w.busy).length,
    };
  }
}

let _instance: AiWorkerPool | null = null;

export function getAiWorkerPool(): AiWorkerPool {
  if (!_instance) {
    _instance = new AiWorkerPool(
      parseInt(process.env.AI_WORKER_POOL_SIZE || "4")
    );
  }
  return _instance;
}
