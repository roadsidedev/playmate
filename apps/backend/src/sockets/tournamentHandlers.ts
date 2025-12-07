import { Server, Socket } from "socket.io";
import { AuthenticatedSocket } from "../middleware/socketAuth";
import { TournamentManagerService } from "../services/TournamentManagerService";
import { TournamentGameEngine } from "../services/TournamentGameEngine";
import { logger } from "../utils/logger";
import type { ChessMove, PlayerColor } from "@onchain-checkers/shared-types";

/**
 * Tournament Socket Event Handlers
 * Handles real-time tournament events for Swiss chess tournaments
 */

const tournamentManager = new TournamentManagerService();
const gameEngine = new TournamentGameEngine();

export function setupTournamentSocketHandlers(io: Server) {
    io.on("connection", (socketConnection: Socket) => {
        const socket = socketConnection as AuthenticatedSocket;
        const userId = socket.userId;

        // ============ TOURNAMENT LIFECYCLE EVENTS ============

        /**
         * Join tournament room for real-time updates
         */
        socket.on("join_tournament", async (data: { tournamentId: string }) => {
            try {
                await socket.join(`tournament:${data.tournamentId}`);
                logger.info(`User ${userId} joined tournament room: ${data.tournamentId}`);
            } catch (error) {
                logger.error("Error joining tournament room:", error);
                socket.emit("error", {
                    code: "JOIN_TOURNAMENT_ERROR",
                    message: "Failed to join tournament room",
                });
            }
        });

        /**
         * Leave tournament room
         */
        socket.on("leave_tournament", async (data: { tournamentId: string }) => {
            try {
                await socket.leave(`tournament:${data.tournamentId}`);
                logger.info(`User ${userId} left tournament room: ${data.tournamentId}`);
            } catch (error) {
                logger.error("Error leaving tournament room:", error);
            }
        });

        // ============ MATCH EVENTS ============

        /**
         * Join tournament match room
         */
        socket.on("join_tournament_match", async (data: { matchId: string }) => {
            try {
                await socket.join(`tournament_match:${data.matchId}`);

                // Send current time remaining
                const timeRemaining = gameEngine.getTimeRemaining(data.matchId);
                if (timeRemaining !== null) {
                    socket.emit("tournament_match_timer_update", {
                        matchId: data.matchId,
                        timeRemainingMs: timeRemaining,
                    });
                }

                logger.info(`User ${userId} joined tournament match room: ${data.matchId}`);
            } catch (error) {
                logger.error("Error joining tournament match room:", error);
                socket.emit("error", {
                    code: "JOIN_MATCH_ERROR",
                    message: "Failed to join match room",
                });
            }
        });

        /**
         * Make move in tournament match
         */
        socket.on("tournament_make_move", async (data: {
            matchId: string;
            move: ChessMove;
        }) => {
            try {
                if (!userId) {
                    socket.emit("error", {
                        code: "UNAUTHORIZED",
                        message: "User not authenticated",
                    });
                    return;
                }

                const gameState = gameEngine.getGameState(data.matchId);
                if (!gameState) {
                    socket.emit("error", {
                        code: "MATCH_NOT_FOUND",
                        message: "Match not found or not initialized",
                    });
                    return;
                }

                // Determine player color (would need to fetch from database in real implementation)
                // For now, assuming we have this info
                const playerColor = gameState.currentTurn;

                const result = gameEngine.makeMove(data.matchId, playerColor, data.move);

                if (!result.success) {
                    socket.emit("tournament_invalid_move", {
                        matchId: data.matchId,
                        reason: result.error || "Unknown error",
                    });
                    return;
                }

                // Broadcast move to all players in match
                io.to(`tournament_match:${data.matchId}`).emit("tournament_move_made", {
                    matchId: data.matchId,
                    move: data.move,
                    playerColor,
                    gameState: result.gameState,
                });

                // Check if game ended
                if (result.gameState?.isGameOver) {
                    io.to(`tournament_match:${data.matchId}`).emit("tournament_match_completed", {
                        matchId: data.matchId,
                        winner: result.gameState.winner,
                        moveLog: result.gameState.moveLog,
                    });

                    // Store move log evidence
                    await gameEngine.storeMoveLogEvidence(data.matchId);

                    logger.info(`Tournament match ${data.matchId} completed. Winner: ${result.gameState.winner}`);
                }

                // Check for timeout
                if (result.timeoutOccurred) {
                    io.to(`tournament_match:${data.matchId}`).emit("tournament_match_timeout", {
                        matchId: data.matchId,
                        timedOutPlayer: playerColor,
                        winner: playerColor === "red" ? "black" : "red",
                    });
                }
            } catch (error) {
                logger.error("Error making tournament move:", error);
                socket.emit("error", {
                    code: "TOURNAMENT_MOVE_ERROR",
                    message: "Failed to make move",
                });
            }
        });

        /**
         * Request match timer update
         */
        socket.on("request_match_timer", async (data: { matchId: string }) => {
            try {
                const timeRemaining = gameEngine.getTimeRemaining(data.matchId);
                if (timeRemaining !== null) {
                    socket.emit("tournament_match_timer_update", {
                        matchId: data.matchId,
                        timeRemainingMs: timeRemaining,
                    });
                }
            } catch (error) {
                logger.error("Error getting match timer:", error);
            }
        });

        // ============ DISCONNECT HANDLING ============

        socket.on("disconnect", () => {
            // Cleanup handled automatically by socket.io room management
            logger.debug(`User ${userId} disconnected from tournament sockets`);
        });
    });

    // ============ SERVER-SIDE EVENT EMITTERS ============
    // These are called by backend services to broadcast events

    return {
        /**
         * Emit tournament created event
         */
        emitTournamentCreated: (tournamentId: string, tournament: any) => {
            io.emit("tournament_created", { tournamentId, tournament });
            logger.info(`Emitted tournament_created: ${tournamentId}`);
        },

        /**
         * Emit tournament started event
         */
        emitTournamentStarted: (tournamentId: string) => {
            io.to(`tournament:${tournamentId}`).emit("tournament_started", { tournamentId });
            logger.info(`Emitted tournament_started: ${tournamentId}`);
        },

        /**
         * Emit tournament finalized event
         */
        emitTournamentFinalized: (tournamentId: string, winners: any) => {
            io.to(`tournament:${tournamentId}`).emit("tournament_finalized", {
                tournamentId,
                winners,
            });
            logger.info(`Emitted tournament_finalized: ${tournamentId}`);
        },

        /**
         * Emit tournament cancelled event
         */
        emitTournamentCancelled: (tournamentId: string, reason: string) => {
            io.to(`tournament:${tournamentId}`).emit("tournament_cancelled", {
                tournamentId,
                reason,
            });
            logger.info(`Emitted tournament_cancelled: ${tournamentId}`);
        },

        /**
         * Emit round started event
         */
        emitRoundStarted: (tournamentId: string, round: number) => {
            io.to(`tournament:${tournamentId}`).emit("round_started", {
                tournamentId,
                round,
            });
            logger.info(`Emitted round_started: ${tournamentId}, round ${round}`);
        },

        /**
         * Emit pairings submitted event
         */
        emitPairingsSubmitted: (tournamentId: string, round: number, pairings: any[]) => {
            io.to(`tournament:${tournamentId}`).emit("pairings_submitted", {
                tournamentId,
                round,
                pairings,
            });
            logger.info(`Emitted pairings_submitted: ${tournamentId}, round ${round}`);
        },

        /**
         * Emit round completed event
         */
        emitRoundCompleted: (tournamentId: string, round: number) => {
            io.to(`tournament:${tournamentId}`).emit("round_completed", {
                tournamentId,
                round,
            });
            logger.info(`Emitted round_completed: ${tournamentId}, round ${round}`);
        },

        /**
         * Emit match created event
         */
        emitMatchCreated: (tournamentId: string, matchId: string, match: any) => {
            io.to(`tournament:${tournamentId}`).emit("match_created", {
                tournamentId,
                matchId,
                match,
            });
            logger.info(`Emitted match_created: ${matchId}`);
        },

        /**
         * Emit match started event
         */
        emitMatchStarted: (matchId: string, players: any) => {
            io.to(`tournament_match:${matchId}`).emit("match_started", {
                matchId,
                players,
            });
            logger.info(`Emitted match_started: ${matchId}`);
        },

        /**
         * Emit player registered event
         */
        emitPlayerRegistered: (tournamentId: string, player: any) => {
            io.to(`tournament:${tournamentId}`).emit("player_registered", {
                tournamentId,
                player,
            });
            logger.info(`Emitted player_registered: ${tournamentId}`);
        },

        /**
         * Emit player withdrawn event
         */
        emitPlayerWithdrawn: (tournamentId: string, playerId: string) => {
            io.to(`tournament:${tournamentId}`).emit("player_withdrawn", {
                tournamentId,
                playerId,
            });
            logger.info(`Emitted player_withdrawn: ${tournamentId}, player ${playerId}`);
        },

        /**
         * Emit standings updated event
         */
        emitStandingsUpdated: (tournamentId: string, standings: any[]) => {
            io.to(`tournament:${tournamentId}`).emit("standings_updated", {
                tournamentId,
                standings,
            });
            logger.info(`Emitted standings_updated: ${tournamentId}`);
        },

        /**
         * Emit match timer update (periodic)
         */
        emitMatchTimerUpdate: (matchId: string, timeRemainingMs: number) => {
            io.to(`tournament_match:${matchId}`).emit("tournament_match_timer_update", {
                matchId,
                timeRemainingMs,
            });
        },
    };
}
