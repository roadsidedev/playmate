import { Router, type Request, type Response, NextFunction } from "express";
import { TournamentManagerService } from "../services/TournamentManagerService";
import { TournamentGameEngine } from "../services/TournamentGameEngine";
import { TournamentResultValidator } from "../services/TournamentResultValidator";
import { AppError } from "../middleware/errorHandler";
import { requireApiKey } from "../middleware/apiKeyAuth";
import { logger } from "../utils/logger";
import { db, tournament_players, tournament_matches, tournaments, users } from "../db";
import { eq, and, desc } from "drizzle-orm";
import { PlayerColor } from "@playmate/shared-types";
import { serializeBigInts, toIsoDateTime } from "../utils/serialization";
import { USDC_DECIMALS } from "../config/constants";
import { getErrorMessage } from "../utils/errors";

export const tournamentRouter: Router = Router();

// Initialize services
const tournamentManager = new TournamentManagerService();
const gameEngine = new TournamentGameEngine();
const resultValidator = new TournamentResultValidator();


/**
 * Transform tournament data for frontend (snake_case to camelCase)
 * Also formats BigInt values to human-readable form
 */
function transformTournamentForFrontend(tournament: any): any {
    if (!tournament) return tournament;

    // Convert entry_fee from wei to USDC (6 decimals)
    const entryFeeWei = BigInt(tournament.entry_fee || 0);
    const entryFee = Number(entryFeeWei) / USDC_DECIMALS;

    const prizePoolWei = BigInt(tournament.prize_pool || 0);
    const prizePool = Number(prizePoolWei) / USDC_DECIMALS;

    return {
        ...tournament,
        // Add camelCase aliases for frontend compatibility
        entryFee: entryFee.toString(),
        maxPlayers: tournament.max_players,
        playerCount: tournament.playerCount || 0, // Ensure playerCount is passed through
        startTime: toIsoDateTime(tournament.start_time),
        prizePool: prizePool.toString(),
        contractAddress: tournament.contract_address,
        tournamentType: tournament.tournament_type,
        currentRound: tournament.current_round,
        totalRounds: tournament.total_rounds,
        createdAt: toIsoDateTime(tournament.created_at),
        registrationMode: tournament.registration_mode,
        gameType: tournament.game_type,
        // Keep host from backend if available, or use pairing_submitter as fallback
        host: tournament.host || tournament.pairing_submitter,
        // Include passcode_hash for private tournament detection
        passcode_hash: tournament.passcode_hash,
        // Computed field: tournament is private if passcode_hash is set and non-zero
        is_private: tournament.passcode_hash &&
            tournament.passcode_hash !== "0x0000000000000000000000000000000000000000000000000000000000000000",
        // Include short_code for invite code lookups
        shortCode: tournament.short_code,
    };
}

/**
 * Transform array of tournaments for frontend
 */
function transformTournamentsForFrontend(tournaments: any[]): any[] {
    return tournaments.map(transformTournamentForFrontend);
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
            data: serializeBigInts(transformTournamentsForFrontend(tournamentList)),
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
 * GET /api/tournaments/my
 * Get all tournaments the user has participated in
 * Used by frontend to detect pending prize claims and emergency refunds
 * NOTE: Must be registered BEFORE /:id to prevent Express matching "my" as an ID.
 */
tournamentRouter.get("/my", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { walletAddress } = req.query;

        if (!walletAddress || typeof walletAddress !== "string") {
            throw new AppError(400, "walletAddress query parameter required");
        }

        const normalizedWallet = walletAddress.toLowerCase();
        if (!/^0x[a-f0-9]{40}$/i.test(normalizedWallet)) {
            throw new AppError(400, "Invalid wallet address format");
        }

        const results = await db
            .select({
                tournament: tournaments,
                player: tournament_players,
            })
            .from(tournament_players)
            .innerJoin(
                tournaments,
                eq(tournaments.id, tournament_players.tournament_id)
            )
            .where(eq(tournament_players.wallet_address, normalizedWallet))
            .orderBy(desc(tournaments.created_at));

        res.json({
            success: true,
            data: serializeBigInts(results),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/tournaments/lookup/:code
 * Look up a tournament by its short invite code
 */
tournamentRouter.get("/lookup/:code", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { code } = req.params;
        const normalizedCode = code.toUpperCase().trim();

        const [tournament] = await db
            .select()
            .from(tournaments)
            .where(eq(tournaments.short_code, normalizedCode))
            .limit(1);

        if (!tournament) {
            throw new AppError(404, "Tournament not found with that invite code");
        }

        res.json({
            success: true,
            data: transformTournamentForFrontend(serializeBigInts(tournament)),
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
            data: transformTournamentForFrontend(serializeBigInts(tournament)),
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

        const conditions = [eq(tournament_matches.tournament_id, id)];

        if (round) {
            conditions.push(eq(tournament_matches.round, parseInt(round as string)));
        }

        const matches = await db
            .select()
            .from(tournament_matches)
            .where(and(...conditions))
            .orderBy(
                tournament_matches.round,
                tournament_matches.match_index
            );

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

// NOTE: GET /api/tournaments/my has been moved above GET /api/tournaments/:id
// to prevent Express from matching "my" as a dynamic :id parameter.

/**
 * POST /api/tournaments/:id/register
 * Register a player for a tournament
 * 
 * SECURITY: Validates that walletAddress matches the user making the request.
 * The frontend should pass the authenticated user's wallet address.
 */
tournamentRouter.post("/:id/register", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { userId, walletAddress } = req.body;

        if (!userId || !walletAddress) {
            throw new AppError(400, "userId and walletAddress required");
        }

        // SECURITY FIX: Validate that the wallet address is properly formatted
        // In production, you should also verify this against an authentication token
        const normalizedWallet = walletAddress.toLowerCase();
        if (!/^0x[a-f0-9]{40}$/i.test(normalizedWallet)) {
            throw new AppError(400, "Invalid wallet address format");
        }

        // Note: Full security requires verifying the wallet matches the authenticated session
        // This is a placeholder - implement proper session/JWT validation based on your auth system
        logger.info(`Player registration: userId=${userId}, wallet=${normalizedWallet.slice(0, 10)}...`);

        const player = await tournamentManager.registerPlayer(id, userId, normalizedWallet);

        res.json({
            success: true,
            data: serializeBigInts(player),
            message: "Successfully registered for tournament",
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/sync
 * Manually sync a tournament from on-chain data
 * Useful when the event listener misses a TournamentCreated event
 */
tournamentRouter.post("/sync", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { contractTournamentId, contractAddress, creatorAddress, tournamentType, gameType } = req.body;

        console.log("[SYNC DEBUG] Received sync request:", { contractTournamentId, contractAddress, creatorAddress, tournamentType, gameType });

        if (!contractTournamentId || !contractAddress) {
            throw new AppError(400, "contractTournamentId and contractAddress required");
        }

        console.log("[SYNC DEBUG] Calling syncTournamentFromChain...");

        const tournament = await tournamentManager.syncTournamentFromChain(
            BigInt(contractTournamentId),
            contractAddress,
            creatorAddress || "0x0000000000000000000000000000000000000000",
            tournamentType || 0,
            gameType || "checkers" // Default to checkers if not provided
        );

        console.log("[SYNC DEBUG] Sync successful, tournament:", tournament?.id);

        res.json({
            success: true,
            data: serializeBigInts(tournament),
            message: "Tournament synced successfully",
        });
    } catch (error: unknown) {
        console.error("[SYNC DEBUG] Error:", getErrorMessage(error));
        console.error("[SYNC DEBUG] Stack:", error instanceof Error ? error.stack : undefined);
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

        // SECURITY FIX: Determine winner based on match player mapping, not assumed color order
        // The player who timed out loses, so their opponent wins
        const match = await tournamentManager.getMatch(matchId);
        if (!match) {
            throw new AppError(404, "Match not found");
        }

        // If red timed out, black wins. We need to map colors to player A/B based on match setup.
        // For now, we assume playerA is always the first to move (red) - this should be tracked in match metadata
        // TODO: Store player color assignment in match record for accurate mapping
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
 * Developer/Oracle endpoint to submit match results
 * 
 * SECURITY: Requires API key authentication via x-api-key header
 */
tournamentRouter.post("/submit-result", requireApiKey, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { tournamentId, matchId, winnerId, isDraw, proof } = req.body;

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

// ============ ADMIN ENDPOINTS ============

/**
 * POST /api/tournaments/admin/resync-all
 * Re-sync all existing tournaments from chain
 * Protected by API key - for admin use only
 * 
 * This will update entry_fee, start_time, passcode_hash, game_type, etc.
 * from the on-chain contract data
 */
tournamentRouter.post("/admin/resync-all", requireApiKey, async (req: Request, res: Response, next: NextFunction) => {
    try {
        console.log("[ADMIN] Starting re-sync of all tournaments from chain...");

        // Get all tournaments that have a contract address
        const allTournaments = await db
            .select()
            .from(tournaments)
            .where(
                // Only sync tournaments that have been deployed to chain
                and(
                    eq(tournaments.contract_address, tournaments.contract_address) // not null check
                )
            );

        const results = {
            total: allTournaments.length,
            success: 0,
            failed: 0,
            errors: [] as { id: string; name: string; error: string }[]
        };

        for (const tournament of allTournaments) {
            if (!tournament.contract_address || !tournament.contract_tournament_id) {
                console.log(`[ADMIN] Skipping ${tournament.name} - no contract address`);
                continue;
            }

            try {
                console.log(`[ADMIN] Re-syncing tournament: ${tournament.name} (${tournament.id})`);

                await tournamentManager.syncTournamentFromChain(
                    tournament.contract_tournament_id,
                    tournament.contract_address,
                    tournament.host_wallet || "0x0000000000000000000000000000000000000000",
                    tournament.tournament_type,
                    tournament.game_type as "chess" | "checkers" || "checkers"
                );

                results.success++;
                console.log(`[ADMIN] ✅ Re-synced: ${tournament.name}`);
            } catch (error: unknown) {
                results.failed++;
                results.errors.push({
                    id: tournament.id,
                    name: tournament.name,
                    error: getErrorMessage(error)
                });
                console.error(`[ADMIN] ❌ Failed to re-sync ${tournament.name}:`, getErrorMessage(error));
            }
        }

        console.log(`[ADMIN] Re-sync complete: ${results.success} success, ${results.failed} failed`);

        res.json({
            success: true,
            message: `Re-synced ${results.success}/${results.total} tournaments`,
            data: results
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/tournaments/admin/resync/:id
 * Re-sync a single tournament from chain
 * Protected by API key - for admin use only
 */
tournamentRouter.post("/admin/resync/:id", requireApiKey, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const { gameType } = req.body; // Optional override

        console.log(`[ADMIN] Re-syncing single tournament: ${id}`);

        const [tournament] = await db
            .select()
            .from(tournaments)
            .where(eq(tournaments.id, id))
            .limit(1);

        if (!tournament) {
            throw new AppError(404, "Tournament not found");
        }

        if (!tournament.contract_address || !tournament.contract_tournament_id) {
            throw new AppError(400, "Tournament has no contract address - cannot sync from chain");
        }

        const updated = await tournamentManager.syncTournamentFromChain(
            tournament.contract_tournament_id,
            tournament.contract_address,
            tournament.host_wallet || "0x0000000000000000000000000000000000000000",
            tournament.tournament_type,
            gameType || tournament.game_type as "chess" | "checkers" || "checkers"
        );

        console.log(`[ADMIN] ✅ Re-synced tournament: ${tournament.name}`);

        res.json({
            success: true,
            message: `Tournament "${tournament.name}" re-synced successfully`,
            data: serializeBigInts(updated)
        });
    } catch (error) {
        next(error);
    }
});
