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
    for (let i = 0; i < this.poolSize; i++) {
      this.createWorker(i);
    }

    if (this.workers.length === 0) {
      logger.warn("No AI workers started — AI moves will run on the main thread as fallback");
    }
  }

  private createWorker(index: number): void {
    const isTsEnv = __filename.endsWith(".ts") || process.execArgv.some(a => a.includes("tsx"));
    const workerFile = isTsEnv
      ? path.resolve(__dirname, "aiWorker.ts")
      : path.resolve(__dirname, "aiWorker.js");

    try {
      const worker = new Worker(workerFile, {
        workerData: { workerId: index },
        execArgv: isTsEnv ? ["--import", "tsx", "--expose-gc"] : ["--expose-gc"],
      });

      const pw: PoolWorker = { worker, busy: false, taskId: -1 };
      let currentResolve: ((result: AiResult) => void) | null = null;
      let currentReject: ((err: Error) => void) | null = null;

      worker.on("message", (result: AiResult) => {
        if (currentResolve) {
          currentResolve(result);
          currentResolve = null;
          currentReject = null;
        }
        pw.busy = false;
        pw.taskId = -1;
        this.dispatch();
      });

      worker.on("error", (err) => {
        logger.error(`Worker ${index} error:`, err);
        if (currentReject) {
          currentReject(err);
          currentResolve = null;
          currentReject = null;
        }
        pw.busy = false;
        pw.taskId = -1;
        this.replaceWorker(index);
      });

      worker.on("exit", (code) => {
        if (code !== 0) {
          logger.warn(`Worker ${index} exited with code ${code}`);
        }
        if (currentReject) {
          currentReject(new Error(`Worker exited with code ${code}`));
          currentResolve = null;
          currentReject = null;
        }
        pw.busy = false;
        pw.taskId = -1;
        this.replaceWorker(index);
      });

      // Override postMessage to capture the promise callbacks
      const originalPostMessage = worker.postMessage.bind(worker);
      (worker as any).postWithCallbacks = (task: AiTask, resolve: any, reject: any) => {
        currentResolve = resolve;
        currentReject = reject;
        originalPostMessage(task);
      };

      if (this.workers[index]) {
        this.workers[index] = pw;
      } else {
        this.workers.push(pw);
      }
      logger.info(`AI worker ${index}/${this.poolSize} started`);
    } catch (err) {
      logger.error(`Failed to start AI worker ${index}:`, err);
    }
  }

  private replaceWorker(index: number): void {
    if (index >= this.workers.length) return;
    const old = this.workers[index];
    try {
      old.worker.removeAllListeners();
      old.worker.terminate();
    } catch {}
    this.createWorker(index);
    this.dispatch();
  }

  /**
   * Execute an AI move computation on a worker thread.
   * Falls back to main-thread synchronous execution if no workers are available.
   * TIMEOUT: If no worker responds within timeoutMs, the promise rejects with
   * a timeout error — prevents indefinite hangs when workers are busy or crashed.
   */
  async execute(task: AiTask, timeoutMs = 5000): Promise<AiResult> {
    if (this.workers.length === 0) {
      const timeoutPromise = new Promise<AiResult>((_, reject) =>
        setTimeout(() => reject(new Error(`AI fallback timeout after ${timeoutMs}ms`)), timeoutMs)
      );
      return Promise.race([this.executeFallback(task), timeoutPromise]);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        // Remove from queue if still pending
        const idx = this.taskQueue.findIndex(e => e.reject === wrappedReject);
        if (idx !== -1) {
          this.taskQueue.splice(idx, 1);
        }
        reject(new Error(`AI worker timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      const wrappedResolve = (result: AiResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };
      const wrappedReject = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };

      this.taskQueue.push({ task, resolve: wrappedResolve, reject: wrappedReject });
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
      (idleWorker.worker as any).postWithCallbacks(entry.task, entry.resolve, entry.reject);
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
