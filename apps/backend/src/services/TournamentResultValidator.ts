import { ChessEngine } from "@onchain-checkers/chess-engine";
import type {
    ChessBoardState,
    ChessMove,
    PlayerColor,
} from "@onchain-checkers/shared-types";
import { PlayerColor as PlayerColorEnum } from "@onchain-checkers/shared-types";
import { createLogger } from "../utils/logger";
import type { TournamentMoveLog, TimeoutProof } from "./TournamentGameEngine";

const logger = createLogger("TournamentResultValidator");

/**
 * Tournament Result Validator
 * Validates match results before on-chain submission
 * - Validates move legality by replaying the game
 * - Verifies timeout evidence
 * - Generates backend proof JSON for contract submission
 */

export interface ValidationResult {
    isValid: boolean;
    reason?: string;
    winner?: PlayerColor | null;
    proofData?: BackendProof;
}

export interface BackendProof {
    matchId: string;
    winner: PlayerColor | null;
    resultType: "checkmate" | "stalemate" | "timeout" | "resignation";
    moveCount: number;
    finalBoardState: ChessBoardState;
    validationTimestamp: number;
    evidence: {
        moveLog?: TournamentMoveLog[];
        timeoutProof?: TimeoutProof;
        finalPosition?: string; // FEN notation
    };
}

export class TournamentResultValidator {
    /**
     * Validate a match result by replaying all moves
     */
    validateMatchResult(
        moveLog: TournamentMoveLog[],
        claimedWinner: PlayerColor | null,
        resultType: "checkmate" | "stalemate" | "timeout" | "resignation"
    ): ValidationResult {
        try {
            // Create fresh chess engine for validation
            const engine = new ChessEngine();
            let boardState = engine.initializeGame();
            let currentTurn: PlayerColor = PlayerColorEnum.RED;

            // Replay all moves
            for (let i = 0; i < moveLog.length; i++) {
                const logEntry = moveLog[i];

                // Verify move order
                if (logEntry.playerColor !== currentTurn) {
                    return {
                        isValid: false,
                        reason: `Invalid move order at move ${i + 1}: expected ${currentTurn}, got ${logEntry.playerColor}`,
                    };
                }

                // Apply move
                const moveResult = engine.applyMoveWithContinuation(
                    boardState,
                    logEntry.move,
                    logEntry.playerColor,
                    null
                );

                if (!moveResult.success) {
                    return {
                        isValid: false,
                        reason: `Invalid move at move ${i + 1}: ${moveResult.error}`,
                    };
                }

                boardState = moveResult.newBoardState;
                currentTurn = currentTurn === PlayerColorEnum.RED ? PlayerColorEnum.BLACK : PlayerColorEnum.RED;

                // Check if game ended
                if (moveResult.gameResult?.isGameOver) {
                    const actualWinner = moveResult.gameResult.winner;

                    // Verify claimed winner matches actual winner
                    if (actualWinner !== claimedWinner) {
                        return {
                            isValid: false,
                            reason: `Winner mismatch: claimed ${claimedWinner}, actual ${actualWinner}`,
                        };
                    }

                    // Verify result type
                    if (resultType === "checkmate" && moveResult.gameResult.reason !== "checkmate") {
                        return {
                            isValid: false,
                            reason: "Result type mismatch: claimed checkmate but game ended differently",
                        };
                    }

                    if (resultType === "stalemate" && moveResult.gameResult.reason !== "stalemate") {
                        return {
                            isValid: false,
                            reason: "Result type mismatch: claimed stalemate but game ended differently",
                        };
                    }

                    // Generate proof
                    const proofData: BackendProof = {
                        matchId: "", // Will be set by caller
                        winner: actualWinner,
                        resultType,
                        moveCount: moveLog.length,
                        finalBoardState: boardState,
                        validationTimestamp: Date.now(),
                        evidence: {
                            moveLog,
                            finalPosition: this.boardStateToFEN(boardState),
                        },
                    };

                    return {
                        isValid: true,
                        winner: actualWinner,
                        proofData,
                    };
                }
            }

            // If we reach here, game didn't end naturally
            if (resultType === "timeout" || resultType === "resignation") {
                // These are valid end conditions without checkmate/stalemate
                const proofData: BackendProof = {
                    matchId: "",
                    winner: claimedWinner,
                    resultType,
                    moveCount: moveLog.length,
                    finalBoardState: boardState,
                    validationTimestamp: Date.now(),
                    evidence: {
                        moveLog,
                        finalPosition: this.boardStateToFEN(boardState),
                    },
                };

                return {
                    isValid: true,
                    winner: claimedWinner,
                    proofData,
                };
            }

            return {
                isValid: false,
                reason: "Game did not end naturally but no timeout/resignation claimed",
            };
        } catch (error) {
            logger.error("Error validating match result:", error);
            return {
                isValid: false,
                reason: `Validation error: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }

    /**
     * Validate timeout proof
     */
    validateTimeoutProof(timeoutProof: TimeoutProof): ValidationResult {
        try {
            const MOVE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

            // Verify timeout duration
            if (timeoutProof.timeElapsed < MOVE_TIMEOUT_MS) {
                return {
                    isValid: false,
                    reason: `Timeout duration insufficient: ${timeoutProof.timeElapsed}ms < ${MOVE_TIMEOUT_MS}ms`,
                };
            }

            // Verify move log consistency
            const moveLogValidation = this.validateMoveLogConsistency(timeoutProof.moveLog);
            if (!moveLogValidation.isValid) {
                return moveLogValidation;
            }

            // Determine winner (opponent of timed-out player)
            const winner: PlayerColor = timeoutProof.playerColor === PlayerColorEnum.RED ? PlayerColorEnum.BLACK : PlayerColorEnum.RED;

            const proofData: BackendProof = {
                matchId: timeoutProof.matchId,
                winner,
                resultType: "timeout",
                moveCount: timeoutProof.moveLog.length,
                finalBoardState: timeoutProof.boardStateAtTimeout,
                validationTimestamp: Date.now(),
                evidence: {
                    timeoutProof,
                    moveLog: timeoutProof.moveLog,
                    finalPosition: this.boardStateToFEN(timeoutProof.boardStateAtTimeout),
                },
            };

            return {
                isValid: true,
                winner,
                proofData,
            };
        } catch (error) {
            logger.error("Error validating timeout proof:", error);
            return {
                isValid: false,
                reason: `Timeout validation error: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }

    /**
     * Validate move log consistency (timestamps, move order)
     */
    private validateMoveLogConsistency(moveLog: TournamentMoveLog[]): ValidationResult {
        if (moveLog.length === 0) {
            return { isValid: true };
        }

        let expectedColor: PlayerColor = PlayerColorEnum.RED;
        let previousTimestamp = 0;

        for (let i = 0; i < moveLog.length; i++) {
            const entry = moveLog[i];

            // Check move number
            if (entry.moveNumber !== i + 1) {
                return {
                    isValid: false,
                    reason: `Move number mismatch at index ${i}: expected ${i + 1}, got ${entry.moveNumber}`,
                };
            }

            // Check player color alternation
            if (entry.playerColor !== expectedColor) {
                return {
                    isValid: false,
                    reason: `Player color mismatch at move ${i + 1}: expected ${expectedColor}, got ${entry.playerColor}`,
                };
            }

            // Check timestamp order
            if (i > 0 && entry.timestamp <= previousTimestamp) {
                return {
                    isValid: false,
                    reason: `Timestamp order violation at move ${i + 1}`,
                };
            }

            // Check time elapsed consistency
            if (i > 0) {
                const expectedElapsed = entry.timestamp - previousTimestamp;
                const actualElapsed = entry.timeElapsed;

                // Allow small discrepancy (100ms) for clock precision
                if (Math.abs(expectedElapsed - actualElapsed) > 100) {
                    return {
                        isValid: false,
                        reason: `Time elapsed inconsistency at move ${i + 1}: expected ~${expectedElapsed}ms, got ${actualElapsed}ms`,
                    };
                }
            }

            expectedColor = expectedColor === PlayerColorEnum.RED ? PlayerColorEnum.BLACK : PlayerColorEnum.RED;
            previousTimestamp = entry.timestamp;
        }

        return { isValid: true };
    }

    /**
     * Convert board state to FEN notation (simplified)
     * For full implementation, would need proper FEN generation
     */
    private boardStateToFEN(boardState: ChessBoardState): string {
        // Simplified FEN - in production, use proper FEN library
        // This is a placeholder that captures essential position info
        try {
            return JSON.stringify({
                pieces: boardState.pieces,
                castling: boardState.castlingRights,
                enPassant: boardState.enPassantTarget,
                halfmove: boardState.halfMoveClock,
                fullmove: boardState.fullMoveNumber,
            });
        } catch (error) {
            logger.error("Error generating FEN:", error);
            return "";
        }
    }

    /**
     * Validate and generate proof for contract submission
     */
    async validateAndGenerateProof(
        matchId: string,
        moveLog: TournamentMoveLog[],
        claimedWinner: PlayerColor | null,
        resultType: "checkmate" | "stalemate" | "timeout" | "resignation",
        timeoutProof?: TimeoutProof
    ): Promise<ValidationResult> {
        logger.info(`Validating match ${matchId} result: ${resultType}, winner: ${claimedWinner}`);

        let validationResult: ValidationResult;

        if (resultType === "timeout" && timeoutProof) {
            // Validate timeout proof
            validationResult = this.validateTimeoutProof(timeoutProof);
        } else {
            // Validate by replaying moves
            validationResult = this.validateMatchResult(moveLog, claimedWinner, resultType);
        }

        if (validationResult.isValid && validationResult.proofData) {
            // Set match ID in proof
            validationResult.proofData.matchId = matchId;

            logger.info(`Match ${matchId} validation successful`, {
                winner: validationResult.winner,
                resultType,
                moveCount: validationResult.proofData.moveCount,
            });
        } else {
            logger.warn(`Match ${matchId} validation failed: ${validationResult.reason}`);
        }

        return validationResult;
    }

    /**
     * Quick validation without full replay (for preliminary checks)
     */
    quickValidate(
        moveLog: TournamentMoveLog[],
        claimedWinner: PlayerColor | null
    ): { isValid: boolean; reason?: string } {
        // Check basic consistency
        const consistencyCheck = this.validateMoveLogConsistency(moveLog);
        if (!consistencyCheck.isValid) {
            return consistencyCheck;
        }

        // Check move count is reasonable
        if (moveLog.length < 2) {
            return {
                isValid: false,
                reason: "Insufficient moves for a valid game",
            };
        }

        if (moveLog.length > 500) {
            return {
                isValid: false,
                reason: "Suspiciously high move count",
            };
        }

        return { isValid: true };
    }
}
