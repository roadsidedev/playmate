import { Router, type Request, type Response, NextFunction, type Router as ExpressRouter } from "express";
import { TournamentManagerService } from "../services/TournamentManagerService";
import { TournamentGameEngine } from "../services/TournamentGameEngine";
import { TournamentResultValidator } from "../services/TournamentResultValidator";
import { AppError } from "../middleware/errorHandler";
import { logger } from "../utils/logger";
import { db, tournament_players, tournament_matches, tournaments } from "../db";
import { eq, and, desc } from "drizzle-orm";
import { PlayerColor } from "@onchain-checkers/shared-types";

export const tournamentRouter: ExpressRouter = Router();

// Initialize services
const tournamentManager = new TournamentManagerService();
const gameEngine = new TournamentGameEngine();
const resultValidator = new TournamentResultValidator();

// Helper function to serialize BigInts
function serializeBigInts(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === "bigint") return obj.toString();
    if (Array.isArray(obj)) return obj.map(serializeBigInts);
    if (typeof obj === "object") {
        const serialized: any = {};
        for (const key in obj) {
            serialized[key] = serializeBigInts(obj[key]);
        }
        return serialized;
    }
    return obj;
}

// ============ PUBLIC ENDPOINTS ============

/**
 * GET /api/tournaments
 * List all tournaments with optional filters
 */
tournamentRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { status, limit = "20", offset = "0" } = req.query;

        const tournamentList = await tournamentManager.listTournaments(
            status as string | undefined,
            parseInt(limit as string),
            parseInt(offset as string)
        );

        res.json({
            success: true,
            data: serializeBigInts(tournamentList),
            pagination: {
                limit: parseInt(limit as string),
                offset: parseInt(offset as string),
                total: tournamentList.length,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/:id
 * Get tournament details
 */
tournamentRouter.get("/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        const tournament = await tournamentManager.getTournament(id);
        if (!tournament) {
            throw new AppError(404, "Tournament not found");
        }

        res.json({
            success: true,
            data: serializeBigInts(tournament),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/:id/players
 * Get registered players for a tournament
 */
tournamentRouter.get("/:id/players", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        const players = await db
            .select()
            .from(tournament_players)
            .where(eq(tournament_players.tournament_id, id))
            .orderBy(desc(tournament_players.score));

        res.json({
            success: true,
            data: serializeBigInts(players),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/:id/matches
 * Get matches for a tournament (optionally filtered by round)
 */
tournamentRouter.get("/:id/matches", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { round } = req.query;

        let matches;
        if (round) {
            matches = await db
                .select()
                .from(tournament_matches)
                .where(
                    and(
                        eq(tournament_matches.tournament_id, id),
                        eq(tournament_matches.round, parseInt(round as string))
                    )
                )
                .orderBy(
                    tournament_matches.round,
                    tournament_matches.match_index
                );
        } else {
            matches = await db
                .select()
                .from(tournament_matches)
                .where(eq(tournament_matches.tournament_id, id))
                .orderBy(
                    tournament_matches.round,
                    tournament_matches.match_index
                );
        }

        res.json({
            success: true,
            data: serializeBigInts(matches),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/matches/:matchId
 * Get single match details
 */
tournamentRouter.get("/matches/:matchId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { matchId } = req.params;

        const match = await tournamentManager.getMatch(matchId);
        if (!match) {
            throw new AppError(404, "Match not found");
        }

        res.json({
            success: true,
            data: serializeBigInts(match),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/:id/standings
 * Get tournament standings with scores and Buchholz
 */
tournamentRouter.get("/:id/standings", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        const players = await db
            .select()
            .from(tournament_players)
            .where(eq(tournament_players.tournament_id, id))
            .orderBy(
                desc(tournament_players.score),
                desc(tournament_players.buchholz_score)
            );

        // Add rank
        const standings = players.map((player, index) => ({
            ...player,
            rank: index + 1,
        }));

        res.json({
            success: true,
            data: serializeBigInts(standings),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/register
 * Register a player for a tournament
 */
tournamentRouter.post("/:id/register", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { userId, walletAddress } = req.body;

        if (!userId || !walletAddress) {
            throw new AppError(400, "userId and walletAddress required");
        }

        const player = await tournamentManager.registerPlayer(id, userId, walletAddress);

        res.json({
            success: true,
            data: serializeBigInts(player),
            message: "Successfully registered for tournament",
        });
    } catch (error) {
        next(error);
    }
});

// ============ ADMIN ENDPOINTS ============

/**
 * POST /api/tournaments
 * Create a new tournament
 */
tournamentRouter.post("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { creatorId, ...tournamentParams } = req.body;

        if (!creatorId) {
            throw new AppError(400, "creatorId required");
        }

        // Validate required fields
        const { name, maxPlayers, entryFee, registrationPeriod } = tournamentParams;
        if (!name || !maxPlayers || !entryFee || !registrationPeriod) {
            throw new AppError(400, "Missing required tournament parameters");
        }

        const tournament = await tournamentManager.createTournament(
            tournamentParams,
            creatorId
        );

        res.status(201).json({
            success: true,
            data: serializeBigInts(tournament),
            message: "Tournament created successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/start
 * Start a tournament
 */
tournamentRouter.post("/:id/start", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        await tournamentManager.startTournament(id);

        res.json({
            success: true,
            message: "Tournament started successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/pairings/generate
 * Generate pairings for current round (returns data for host to sign)
 */
tournamentRouter.post("/:id/pairings/generate", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        const result = await tournamentManager.generatePairings(id);

        res.json({
            success: true,
            data: serializeBigInts(result),
            message: "Pairings generated successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/submit-pairings
 * Submit pairings for current round
 */
tournamentRouter.post("/:id/submit-pairings", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        await tournamentManager.submitPairings(id);

        res.json({
            success: true,
            message: "Pairings submitted successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/advance-round
 * Advance to next round
 */
tournamentRouter.post("/:id/advance-round", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;

        await tournamentManager.advanceRound(id);

        res.json({
            success: true,
            message: "Advanced to next round successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/:id/finalize
 * Finalize tournament with winners
 */
tournamentRouter.post("/:id/finalize", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { firstPlace, secondPlace, thirdPlace } = req.body;

        if (!firstPlace) {
            throw new AppError(400, "firstPlace winner required");
        }

        await tournamentManager.finalizeTournament(id, firstPlace, secondPlace, thirdPlace);

        res.json({
            success: true,
            message: "Tournament finalized successfully",
        });
    } catch (error) {
        next(error);
    }
});

// ============ GAME ENGINE ENDPOINTS ============

/**
 * POST /api/tournaments/matches/:matchId/report-result
 * Report match result (internal - called by game engine)
 */
tournamentRouter.post("/matches/:matchId/report-result", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { matchId } = req.params;
        const { result, moveLog, resultType } = req.body;

        if (!result || !moveLog || !resultType) {
            throw new AppError(400, "result, moveLog, and resultType required");
        }

        // Validate result
        const validation = await resultValidator.validateAndGenerateProof(
            matchId,
            moveLog,
            result === "player_a_wins" ? PlayerColor.RED : result === "player_b_wins" ? PlayerColor.BLACK : null,
            resultType
        );

        if (!validation.isValid) {
            throw new AppError(400, `Invalid result: ${validation.reason}`);
        }

        // Record result
        await tournamentManager.recordMatchResult(matchId, result);

        res.json({
            success: true,
            data: {
                validation: validation.isValid,
                proof: serializeBigInts(validation.proofData),
            },
            message: "Match result recorded successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/matches/:matchId/report-timeout
 * Report timeout (internal - called by game engine)
 */
tournamentRouter.post("/matches/:matchId/report-timeout", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { matchId } = req.params;

        // Check for timeout
        const timeoutProof = gameEngine.checkTimeout(matchId);
        if (!timeoutProof) {
            throw new AppError(400, "No timeout detected for this match");
        }

        // Validate timeout proof
        const validation = await resultValidator.validateTimeoutProof(timeoutProof);
        if (!validation.isValid) {
            throw new AppError(400, `Invalid timeout proof: ${validation.reason}`);
        }

        // Determine result based on timeout
        const result = timeoutProof.playerColor === "red" ? "player_b_wins" : "player_a_wins";

        // Record result
        await tournamentManager.recordMatchResult(matchId, result);

        res.json({
            success: true,
            data: {
                timeoutProof: serializeBigInts(timeoutProof),
                validation: validation.isValid,
                proof: serializeBigInts(validation.proofData),
            },
            message: "Timeout recorded successfully",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/matches/:matchId/time-remaining
 * Get time remaining for current player
 */
tournamentRouter.get("/matches/:matchId/time-remaining", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { matchId } = req.params;

        const timeRemaining = gameEngine.getTimeRemaining(matchId);
        if (timeRemaining === null) {
            throw new AppError(404, "Match not found or already completed");
        }

        res.json({
            success: true,
            data: {
                timeRemainingMs: timeRemaining,
                timeRemainingSeconds: Math.floor(timeRemaining / 1000),
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/matches/:matchId/move-log
 * Get move log for a match (for replay/evidence)
 */
tournamentRouter.get("/matches/:matchId/move-log", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { matchId } = req.params;

        const moveLog = gameEngine.getMoveLog(matchId);

        res.json({
            success: true,
            data: serializeBigInts(moveLog),
        });
    } catch (error) {
        next(error);
    }
});
/**
 * GET /api/tournaments/:id/stream
 * Get data for streaming overlay
 */
tournamentRouter.get("/:id/stream", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const data = await tournamentManager.getTournamentStreamData(id);
        res.json({
            success: true,
            data: serializeBigInts(data)
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/submit-result
 * Developer endpoint to submit results
 */
tournamentRouter.post("/submit-result", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { tournamentId, matchId, winnerId, isDraw, proof } = req.body;

        // TODO: Validate API Key

        if (!matchId) {
            throw new AppError(400, "matchId is required");
        }

        let result: "player_a_wins" | "player_b_wins" | "draw";
        if (isDraw) {
            result = "draw";
        } else if (winnerId) {
            // We need to check which player won based on ID
            const match = await tournamentManager.getMatch(matchId);
            if (!match) throw new AppError(404, "Match not found");

            if (match.player_a_id === winnerId) result = "player_a_wins";
            else if (match.player_b_id === winnerId) result = "player_b_wins";
            else throw new AppError(400, "Winner ID does not match any player in this match");
        } else {
            throw new AppError(400, "Either winnerId or isDraw must be provided");
        }

        await tournamentManager.recordMatchResult(matchId, result);

        // Optionally compute proof if requested
        let proofData = null;
        if (proof) {
            const match = await tournamentManager.getMatch(matchId);
            if (match) {
                proofData = await tournamentManager.computeMatchProof(match.tournament_id, match.round);
            }
        }

        res.json({
            success: true,
            message: "Result submitted successfully",
            data: proofData ? { proof: serializeBigInts(proofData) } : undefined
        });
    } catch (error) {
        next(error);
    }
});
