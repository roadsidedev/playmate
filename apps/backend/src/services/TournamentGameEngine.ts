import { ChessEngine } from "@onchain-checkers/chess-engine";
import type {
    ChessBoardState,
    ChessMove,
    PlayerColor,
} from "@onchain-checkers/shared-types";
import { PlayerColor as PlayerColorEnum } from "@onchain-checkers/shared-types";
import { createLogger } from "../utils/logger";
import { db } from "../db";
import { tournament_matches, tournament_evidence } from "../db/schema";
import { eq } from "drizzle-orm";

const logger = createLogger("TournamentGameEngine");

/**
 * Tournament Game Engine
 * Wraps ChessEngine with tournament-specific features:
 * - 5-minute per-move timer enforcement
 * - Move logging for evidence/replay
 * - Timeout detection and proof generation
 */

export interface TournamentMoveLog {
    moveNumber: number;
    playerColor: PlayerColor;
    move: ChessMove;
    timestamp: number; // Unix timestamp in milliseconds
    timeElapsed: number; // Time since last move in milliseconds
    boardStateAfter: ChessBoardState;
}

export interface TimeoutProof {
    matchId: string;
    playerColor: PlayerColor;
    lastMoveTimestamp: number;
    timeoutDetectedAt: number;
    timeElapsed: number;
    moveLog: TournamentMoveLog[];
    boardStateAtTimeout: ChessBoardState;
}

export interface TournamentGameState {
    matchId: string;
    engine: ChessEngine;
    boardState: ChessBoardState;
    currentTurn: PlayerColor;
    moveLog: TournamentMoveLog[];
    lastMoveTimestamp: number;
    gameStartTimestamp: number;
    isGameOver: boolean;
    winner: PlayerColor | null;
}

export class TournamentGameEngine {
    private games: Map<string, TournamentGameState> = new Map();
    private readonly MOVE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
    private timeoutCheckInterval: NodeJS.Timeout | null = null;

    constructor() {
        // Start timeout monitoring
        this.startTimeoutMonitoring();
    }

    /**
     * Initialize a new tournament match
     */
    initializeMatch(matchId: string): TournamentGameState {
        const engine = new ChessEngine();
        const boardState = engine.initializeGame();
        const now = Date.now();

        const gameState: TournamentGameState = {
            matchId,
            engine,
            boardState,
            currentTurn: "red" as PlayerColor,
            moveLog: [],
            lastMoveTimestamp: now,
            gameStartTimestamp: now,
            isGameOver: false,
            winner: null,
        };

        this.games.set(matchId, gameState);
        logger.info(`Initialized tournament match: ${matchId}`);

        return gameState;
    }

    /**
     * Get game state for a match
     */
    getGameState(matchId: string): TournamentGameState | null {
        return this.games.get(matchId) || null;
    }

    /**
     * Make a move in a tournament match
     */
    makeMove(
        matchId: string,
        playerColor: PlayerColor,
        move: ChessMove
    ): {
        success: boolean;
        error?: string;
        gameState?: TournamentGameState;
        timeoutOccurred?: boolean;
    } {
        const gameState = this.games.get(matchId);
        if (!gameState) {
            return { success: false, error: "Match not found" };
        }

        if (gameState.isGameOver) {
            return { success: false, error: "Game is already over" };
        }

        if (gameState.currentTurn !== playerColor) {
            return { success: false, error: "Not your turn" };
        }

        // Check for timeout
        const now = Date.now();
        const timeElapsed = now - gameState.lastMoveTimestamp;

        if (timeElapsed > this.MOVE_TIMEOUT_MS) {
            // Timeout occurred - opponent wins
            logger.warn(`Timeout detected for ${playerColor} in match ${matchId}`);
            return {
                success: false,
                error: "Move timeout - opponent wins",
                timeoutOccurred: true,
            };
        }

        // Apply move using chess engine
        const moveResult = gameState.engine.applyMoveWithContinuation(
            gameState.boardState,
            move,
            playerColor,
            null // No active capture position in chess
        );

        if (!moveResult.success) {
            return { success: false, error: moveResult.error };
        }

        // Update game state
        gameState.boardState = moveResult.newBoardState;
        gameState.currentTurn = playerColor === PlayerColorEnum.RED ? PlayerColorEnum.BLACK : PlayerColorEnum.RED;

        // Log the move
        const moveLogEntry: TournamentMoveLog = {
            moveNumber: gameState.moveLog.length + 1,
            playerColor,
            move,
            timestamp: now,
            timeElapsed,
            boardStateAfter: moveResult.newBoardState,
        };
        gameState.moveLog.push(moveLogEntry);
        gameState.lastMoveTimestamp = now;

        // Check if game ended
        if (moveResult.gameResult?.isGameOver) {
            gameState.isGameOver = true;
            gameState.winner = moveResult.gameResult.winner || null;
            logger.info(`Match ${matchId} ended. Winner: ${gameState.winner}`);
        }

        return { success: true, gameState };
    }

    /**
     * Check for timeouts and generate proof
     */
    checkTimeout(matchId: string): TimeoutProof | null {
        const gameState = this.games.get(matchId);
        if (!gameState || gameState.isGameOver) {
            return null;
        }

        const now = Date.now();
        const timeElapsed = now - gameState.lastMoveTimestamp;

        if (timeElapsed > this.MOVE_TIMEOUT_MS) {
            logger.warn(`Timeout detected in match ${matchId} for ${gameState.currentTurn}`);

            const proof: TimeoutProof = {
                matchId,
                playerColor: gameState.currentTurn,
                lastMoveTimestamp: gameState.lastMoveTimestamp,
                timeoutDetectedAt: now,
                timeElapsed,
                moveLog: gameState.moveLog,
                boardStateAtTimeout: gameState.boardState,
            };

            // Mark game as over - opponent wins
            gameState.isGameOver = true;
            gameState.winner = gameState.currentTurn === PlayerColorEnum.RED ? PlayerColorEnum.BLACK : PlayerColorEnum.RED;

            return proof;
        }

        return null;
    }

    /**
     * Start periodic timeout monitoring
     */
    private startTimeoutMonitoring(): void {
        // Check for timeouts every 30 seconds
        this.timeoutCheckInterval = setInterval(() => {
            this.monitorTimeouts();
        }, 30 * 1000);

        // Cleanup on process exit
        process.on("beforeExit", () => {
            if (this.timeoutCheckInterval) {
                clearInterval(this.timeoutCheckInterval);
            }
        });
    }

    /**
     * Monitor all active games for timeouts
     */
    private async monitorTimeouts(): Promise<void> {
        for (const [matchId, gameState] of this.games.entries()) {
            if (gameState.isGameOver) continue;

            const timeoutProof = this.checkTimeout(matchId);
            if (timeoutProof) {
                logger.info(`Timeout detected for match ${matchId}, storing evidence`);

                // Store timeout proof as evidence
                try {
                    const [match] = await db
                        .select()
                        .from(tournament_matches)
                        .where(eq(tournament_matches.id, matchId))
                        .limit(1);

                    if (match) {
                        await db.insert(tournament_evidence).values({
                            match_id: matchId,
                            evidence_type: "timeout_proof",
                            data_json: timeoutProof,
                        });

                        logger.info(`Stored timeout proof for match ${matchId}`);
                    }
                } catch (error) {
                    logger.error(`Error storing timeout proof for match ${matchId}:`, error);
                }
            }
        }
    }

    /**
     * Get move log for a match (for evidence/replay)
     */
    getMoveLog(matchId: string): TournamentMoveLog[] {
        const gameState = this.games.get(matchId);
        return gameState ? gameState.moveLog : [];
    }

    /**
     * Store move log as evidence
     */
    async storeMoveLogEvidence(matchId: string): Promise<void> {
        const moveLog = this.getMoveLog(matchId);
        if (moveLog.length === 0) {
            logger.warn(`No move log to store for match ${matchId}`);
            return;
        }

        try {
            await db.insert(tournament_evidence).values({
                match_id: matchId,
                evidence_type: "move_log",
                data_json: { moves: moveLog },
            });

            logger.info(`Stored move log evidence for match ${matchId} (${moveLog.length} moves)`);
        } catch (error) {
            logger.error(`Error storing move log for match ${matchId}:`, error);
            throw error;
        }
    }

    /**
     * End a match and cleanup
     */
    endMatch(matchId: string): void {
        const gameState = this.games.get(matchId);
        if (gameState) {
            gameState.isGameOver = true;

            // Store move log before cleanup
            this.storeMoveLogEvidence(matchId).catch((error) => {
                logger.error(`Failed to store move log for ${matchId}:`, error);
            });

            // Remove from active games after a delay to allow evidence storage
            setTimeout(() => {
                this.games.delete(matchId);
                logger.info(`Cleaned up match ${matchId}`);
            }, 5000);
        }
    }

    /**
     * Get time remaining for current player
     */
    getTimeRemaining(matchId: string): number | null {
        const gameState = this.games.get(matchId);
        if (!gameState || gameState.isGameOver) {
            return null;
        }

        const now = Date.now();
        const timeElapsed = now - gameState.lastMoveTimestamp;
        const timeRemaining = this.MOVE_TIMEOUT_MS - timeElapsed;

        return Math.max(0, timeRemaining);
    }

    /**
     * Get all active matches
     */
    getActiveMatches(): string[] {
        return Array.from(this.games.keys()).filter((matchId) => {
            const gameState = this.games.get(matchId);
            return gameState && !gameState.isGameOver;
        });
    }

    /**
     * Cleanup all games (for testing or shutdown)
     */
    cleanup(): void {
        if (this.timeoutCheckInterval) {
            clearInterval(this.timeoutCheckInterval);
        }
        this.games.clear();
        logger.info("Tournament game engine cleaned up");
    }
}
