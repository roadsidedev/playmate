import { eq, and, desc } from "drizzle-orm";
import { createPublicClient, createWalletClient, http, parseUnits, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { db } from "../db";
import {
    tournaments,
    tournament_players,
    tournament_matches,
    tournament_rounds,
    tournament_pairings_submissions,
    users,
    type Tournament,
    type NewTournament,
    type TournamentPlayer,
    type NewTournamentPlayer,
    type TournamentMatch,
    type NewTournamentMatch,
} from "../db/schema";
import { SwissPairingEngine, type Player, type Pairing } from "./SwissPairingEngine";
import { TournamentSignatureService } from "./TournamentSignatureService";
import { createLogger } from "../utils/logger";
import { CreateTournamentParams, TournamentType, RegistrationMode } from "@onchain-checkers/shared-types";

const logger = createLogger("TournamentManagerService");

// Tournament contract ABIs (simplified - will need full ABIs)
const TOURNAMENT_FACTORY_ABI = [] as const; // TODO: Import from shared-types
const TOURNAMENT_ABI = [] as const; // TODO: Import from shared-types

export interface TournamentWithPlayers extends Tournament {
    playerCount: number;
    players?: TournamentPlayer[];
}
export interface TournamentWithPlayers extends Tournament {
    playerCount: number;
    players?: TournamentPlayer[];
}

export class TournamentManagerService {
    private signatureService: TournamentSignatureService;
    private publicClient: any;
    private walletClient: any;
    private factoryAddress: string;

    constructor() {
        this.signatureService = new TournamentSignatureService();

        // Initialize viem clients
        const rpcUrl = process.env.RPC_URL;
        const factoryAddress = process.env.TOURNAMENT_FACTORY_ADDRESS;
        const adminPrivateKey = process.env.ADMIN_PRIVATE_KEY;

        if (!rpcUrl || !factoryAddress || !adminPrivateKey) {
            throw new Error("Missing required environment variables for TournamentManagerService");
        }

        this.factoryAddress = factoryAddress;

        this.publicClient = createPublicClient({
            chain: baseSepolia,
            transport: http(rpcUrl),
        });

        const account = privateKeyToAccount(adminPrivateKey as `0x${string}`);
        this.walletClient = createWalletClient({
            account,
            chain: baseSepolia,
            transport: http(rpcUrl),
        });

        logger.info("TournamentManagerService initialized");
    }

    /**
     * Prepare tournament configuration for frontend to deploy
     */
    async createTournamentConfig(
        params: CreateTournamentParams,
        creatorId: string
    ): Promise<any> { // Returns config object for contract
        try {
            logger.info(`Preparing tournament config: ${params.name}`);

            // Convert entry fee to wei (Standardizing on 18 decimals for consistency with frontend)
            const entryFeeWei = parseUnits(params.entryFee, 18);

            // Use default prize distribution if not provided
            const prizes = params.prizes || {
                firstPlaceBps: 5000,
                secondPlaceBps: 2500,
                thirdPlaceBps: 1500,
                fourthPlaceBps: 0,
                platformFeeBps: 1000, // 10%
            };

            // Prepare tournament config for contract
            const config = {
                tournamentType: params.tournamentType,
                name: params.name,
                description: params.description,
                maxPlayers: BigInt(params.maxPlayers),
                registrationMode: params.registrationMode,
                entryFee: entryFeeWei,
                startTime: BigInt(params.startTime || 0),
                endTime: BigInt(params.endTime || 0),
                host: params.whitelist ? params.whitelist[0] : "0x0000000000000000000000000000000000000000", // Placeholder, frontend should override with user address
                gameAddress: "0x0000000000000000000000000000000000000000", // TODO: Set based on GameType
                seedingMode: 0, // Random
                whitelist: params.whitelist || [],
                passcodeHash: params.passcodeHash || "0x0000000000000000000000000000000000000000000000000000000000000000",
                prizes: {
                    firstPlaceBps: BigInt(prizes.firstPlaceBps),
                    secondPlaceBps: BigInt(prizes.secondPlaceBps),
                    thirdPlaceBps: BigInt(prizes.thirdPlaceBps),
                    fourthPlaceBps: BigInt(prizes.fourthPlaceBps),
                    platformFeeBps: BigInt(prizes.platformFeeBps),
                },
                autoStart: params.autoStart,
                minPlayers: BigInt(params.minPlayers),
                seedList: [],
                bracketSize: BigInt(params.bracketSize || params.maxPlayers),
            };

            return config;
        } catch (error) {
            logger.error("Error creating tournament config:", error);
            throw new Error("Failed to create tournament config");
        }
    }

    /**
     * Create a new tournament (stub implementation)
     */
    async createTournament(params: CreateTournamentParams, creatorId: string): Promise<Tournament> {
        throw new Error("Tournament creation not yet implemented. Use createTournamentConfig instead.");
    }

    /**
     * Sync created tournament from chain
     */
    /**
     * Sync created tournament from chain
     */
    async syncTournamentFromChain(
        contractTournamentId: bigint,
        contractAddress: string,
        creatorAddress: string,
        tournamentType: number
    ): Promise<Tournament> {
        try {
            logger.info(`Syncing tournament ${contractTournamentId} from chain`);

            // Check if already exists
            const existing = await db
                .select()
                .from(tournaments)
                .where(eq(tournaments.contract_tournament_id, contractTournamentId))
                .limit(1);

            if (existing.length > 0) {
                logger.info(`Tournament ${contractTournamentId} already exists`);
                return existing[0];
            }

            // Fetch config from contract
            // Minimal ABI to read 'config' struct
            const CONFIG_ABI = [{
                inputs: [],
                name: "config",
                outputs: [
                    { name: "tournamentType", type: "uint8" },
                    { name: "name", type: "string" },
                    { name: "description", type: "string" },
                    { name: "maxPlayers", type: "uint256" },
                    { name: "registrationMode", type: "uint8" },
                    { name: "entryFee", type: "uint256" },
                    { name: "startTime", type: "uint256" },
                    { name: "endTime", type: "uint256" },
                    { name: "host", type: "address" },
                    { name: "gameAddress", type: "address" },
                    { name: "seedingMode", type: "uint8" },
                    { name: "whitelist", type: "address[]" },
                    { name: "passcodeHash", type: "bytes32" },
                    {
                        name: "prizes",
                        type: "tuple",
                        components: [
                            { name: "firstPlaceBps", type: "uint256" },
                            { name: "secondPlaceBps", type: "uint256" },
                            { name: "thirdPlaceBps", type: "uint256" },
                            { name: "fourthPlaceBps", type: "uint256" },
                            { name: "platformFeeBps", type: "uint256" }
                        ]
                    },
                    { name: "autoStart", type: "bool" },
                    { name: "minPlayers", type: "uint256" },
                    { name: "seedList", type: "address[]" },
                    { name: "bracketSize", type: "uint256" }
                ],
                stateMutability: "view",
                type: "function"
            }] as const;

            const config = await this.publicClient.readContract({
                address: contractAddress as `0x${string}`,
                abi: CONFIG_ABI,
                functionName: "config",
            });

            // Find creator user ID if possible
            const [creator] = await db
                .select()
                .from(users)
                .where(eq(users.wallet_address, creatorAddress))
                .limit(1);

            // Insert into DB
            const [tournament] = await db
                .insert(tournaments)
                .values({
                    contract_tournament_id: contractTournamentId,
                    contract_address: contractAddress,
                    name: config.name,
                    description: config.description,
                    game_type: config.gameAddress === process.env.CHECKERS_GAME_ADDRESS ? "checkers" : "chess",
                    tournament_type: config.tournamentType,
                    registration_mode: config.registrationMode,
                    max_players: Number(config.maxPlayers),
                    entry_fee: config.entryFee,
                    start_time: config.startTime > 0 ? new Date(Number(config.startTime) * 1000) : null,
                    registration_period: 0, // Not in new struct, deprecated?
                    status: "registration",
                    creator_id: creator?.id,
                    pairing_submitter: config.host, // Host is the default submitter for Community Tournaments
                    backend_oracle: this.signatureService.getBackendOracleAddress(),
                    whitelist: config.whitelist,
                    passcode_hash: config.passcodeHash,
                    bracket_size: Number(config.bracketSize),
                })
                .returning();

            logger.info(`Synced tournament ${contractTournamentId} to DB: ${tournament.id}`);
            return tournament;

        } catch (error) {
            logger.error("Error syncing tournament:", error);
            throw error;
        }
    }

    /**
     * Get tournament by ID
     */
    async getTournament(tournamentId: string): Promise<TournamentWithPlayers | null> {
        try {
            const [tournament] = await db
                .select()
                .from(tournaments)
                .where(eq(tournaments.id, tournamentId))
                .limit(1);

            if (!tournament) {
                return null;
            }

            // Get player count
            const players = await db
                .select()
                .from(tournament_players)
                .where(eq(tournament_players.tournament_id, tournamentId));

            return {
                ...tournament,
                playerCount: players.length,
                players,
            };
        } catch (error) {
            logger.error("Error getting tournament:", error);
            throw new Error("Failed to get tournament");
        }
    }

    /**
     * List tournaments with filters
     */
    async listTournaments(
       status?: string,
       limit: number = 20,
       offset: number = 0
    ): Promise<TournamentWithPlayers[]> {
       try {
           let tournamentList;
           if (status) {
               tournamentList = await db
                   .select()
                   .from(tournaments)
                   .where(eq(tournaments.status, status as any))
                   .orderBy(desc(tournaments.created_at))
                   .limit(limit)
                   .offset(offset);
           } else {
               tournamentList = await db
                   .select()
                   .from(tournaments)
                   .orderBy(desc(tournaments.created_at))
                   .limit(limit)
                   .offset(offset);
           }

            // Get player counts for each tournament
            const tournamentsWithCounts = await Promise.all(
                tournamentList.map(async (tournament) => {
                    const players = await db
                        .select()
                        .from(tournament_players)
                        .where(eq(tournament_players.tournament_id, tournament.id));

                    return {
                        ...tournament,
                        playerCount: players.length,
                    };
                })
            );

            return tournamentsWithCounts;
        } catch (error) {
            logger.error("Error listing tournaments:", error);
            throw new Error("Failed to list tournaments");
        }
    }

    /**
     * Register player for tournament
     */
    async registerPlayer(
        tournamentId: string,
        userId: string,
        walletAddress: string
    ): Promise<TournamentPlayer> {
        try {
            logger.info(`Registering player ${userId} for tournament ${tournamentId}`);

            // Check if already registered
            const existing = await db
                .select()
                .from(tournament_players)
                .where(
                    and(
                        eq(tournament_players.tournament_id, tournamentId),
                        eq(tournament_players.user_id, userId)
                    )
                )
                .limit(1);

            if (existing.length > 0) {
                throw new Error("Player already registered");
            }

            // Insert player record
            const [player] = await db
                .insert(tournament_players)
                .values({
                    tournament_id: tournamentId,
                    user_id: userId,
                    wallet_address: walletAddress,
                    score: 0,
                    buchholz_score: 0,
                })
                .returning();

            logger.info(`Player registered: ${player.id}`);

            return player;
        } catch (error) {
            logger.error("Error registering player:", error);
            throw error;
        }
    }

    /**
     * Generate pairings for current round (Single Elim or Swiss)
     */
    async generatePairings(tournamentId: string): Promise<any> {
        try {
            logger.info(`Generating pairings for tournament ${tournamentId}`);

            const tournament = await this.getTournament(tournamentId);
            if (!tournament) {
                throw new Error("Tournament not found");
            }

            // 1. Single Elimination Logic
            if (tournament.tournament_type === 1) {
                // Check if matches already exist
                const existingMatches = await db
                    .select()
                    .from(tournament_matches)
                    .where(eq(tournament_matches.tournament_id, tournamentId));

                if (existingMatches.length > 0) {
                    // Map to format expected by frontend
                    const pairings = await Promise.all(existingMatches.map(async (m) => {
                        const pA = m.player_a_id ? (await this.getPlayerWallet(m.player_a_id)) : "0x0000000000000000000000000000000000000000";
                        const pB = m.player_b_id ? (await this.getPlayerWallet(m.player_b_id)) : "0x0000000000000000000000000000000000000000";
                        return {
                            matchIndex: m.match_index,
                            playerA: pA,
                            playerB: pB
                        };
                    }));
                    return { round: 1, pairings };
                }

                const players = await this.getPlayersForPairing(tournamentId);
                // Simple pairing: 0 vs 1, 2 vs 3... (Assumes random seed or pre-sorted)
                const pairings = [];
                for (let i = 0; i < players.length; i += 2) {
                    const p1 = players[i];
                    const p2 = players[i + 1]; // might be undefined if odd (bye)

                    const pAWallet = p1.walletAddress;
                    const pBWallet = p2 ? p2.walletAddress : "0x0000000000000000000000000000000000000000";

                    pairings.push({
                        matchIndex: i / 2,
                        playerA: pAWallet,
                        playerB: pBWallet
                    });

                    // Save to DB
                    await db.insert(tournament_matches).values({
                        tournament_id: tournamentId,
                        round: 1,
                        match_index: i / 2,
                        player_a_id: p1.id,
                        player_b_id: p2 ? p2.id : null,
                        result: "pending"
                    });
                }

                return { round: 1, pairings };
            }

            // 2. Swiss Logic (Reuse existing logic if possible, or just stub for now)
            // For now, we only support generating Single Elim via this endpoint for the Host Dashboard
            return { round: 0, pairings: [] };

        } catch (error) {
            logger.error("Error generating pairings:", error);
            throw error;
        }
    }

    private async getPlayerWallet(userId: string): Promise<string> {
        const [player] = await db.select().from(tournament_players).where(eq(tournament_players.user_id, userId)).limit(1);
        return player ? player.wallet_address : "0x0000000000000000000000000000000000000000";
    }

    /**
     * Start tournament
     */
    async startTournament(tournamentId: string): Promise<void> {
        try {
            logger.info(`Starting tournament ${tournamentId}`);

            const tournament = await this.getTournament(tournamentId);
            if (!tournament) {
                throw new Error("Tournament not found");
            }

            if (tournament.status !== "registration") {
                throw new Error("Tournament is not in registration state");
            }

            if (tournament.playerCount < 2) {
                throw new Error("Not enough players to start tournament");
            }

            // Calculate recommended rounds
            const totalRounds = SwissPairingEngine.calculateRecommendedRounds(tournament.playerCount);

            // Update tournament status
            await db
                .update(tournaments)
                .set({
                    status: "running",
                    started_at: new Date(),
                    current_round: 1,
                    total_rounds: totalRounds,
                })
                .where(eq(tournaments.id, tournamentId));

            logger.info(`Tournament started: ${tournamentId}, ${totalRounds} rounds`);
        } catch (error) {
            logger.error("Error starting tournament:", error);
            throw error;
        }
    }

    /**
     * Generate and submit pairings for current round
     */
    async submitPairings(tournamentId: string): Promise<void> {
        try {
            logger.info(`Submitting pairings for tournament ${tournamentId}`);

            const tournament = await this.getTournament(tournamentId);
            if (!tournament) {
                throw new Error("Tournament not found");
            }

            if (tournament.status !== "running") {
                throw new Error("Tournament is not running");
            }

            // Get all players with their current scores and opponent history
            const players = await this.getPlayersForPairing(tournamentId);

            // Generate pairings using Swiss algorithm
            const pairingResult = SwissPairingEngine.generatePairings(
                players,
                tournament.current_round,
                tournamentId
            );

            // Flatten pairings for contract
            const flatPairings = SwissPairingEngine.flattenPairings(pairingResult.pairings);

            // Create signature
            // NOTE: The backend cannot sign this unless it has PAIRING_ROLE.
            // For Community Tournaments, the Host (Frontend) must sign this.
            // We return the data or store it for the frontend to fetch and sign.

            /*
            const deadline = this.signatureService.createDeadline(300); // 5 minutes
            const nonce = this.signatureService.getPairingNonce(tournament.contract_address);

            const pairingsData = {
                tournamentId: tournament.contract_tournament_id,
                round: tournament.current_round,
                pairingsFlat: flatPairings,
                nonce,
                deadline,
            };

            const signature = await this.signatureService.signPairings(
                tournament.contract_address,
                pairingsData
            );
            */

            // TODO: Submit to contract
            // await this.publicClient.writeContract({
            //   address: tournament.contract_address,
            //   abi: TOURNAMENT_ABI,
            //   functionName: 'submitPairingsWithSignature',
            //   args: [pairingsData, signature],
            // });

            // Store pairings in database
            await db.insert(tournament_pairings_submissions).values({
                tournament_id: tournamentId,
                round: tournament.current_round,
                pairings_payload_hash: "0x" + pairingResult.seed,
                pairings_data: pairingResult.pairings,
                seed: pairingResult.seed,
                submitter_address: this.signatureService.getPairingSubmitterAddress(),
                txhash: "0x" + Math.random().toString(16).slice(2), // Simulated
            });

            // Create match records
            for (let i = 0; i < pairingResult.pairings.length; i++) {
                const pairing = pairingResult.pairings[i];
                await db.insert(tournament_matches).values({
                    tournament_id: tournamentId,
                    round: tournament.current_round,
                    match_index: i,
                    player_a_id: pairing.playerAId,
                    player_b_id: pairing.playerBId,
                    result: "pending",
                });
            }

            // Create round record
            await db.insert(tournament_rounds).values({
                tournament_id: tournamentId,
                round_number: tournament.current_round,
                pairings_submitted: 1,
            });

            // Increment nonce
            this.signatureService.incrementPairingNonce(tournament.contract_address);

            logger.info(`Pairings submitted for round ${tournament.current_round}`);
        } catch (error) {
            logger.error("Error submitting pairings:", error);
            throw error;
        }
    }

    /**
     * Get players formatted for pairing engine
     */
    private async getPlayersForPairing(tournamentId: string): Promise<Player[]> {
        const dbPlayers = await db
            .select()
            .from(tournament_players)
            .where(eq(tournament_players.tournament_id, tournamentId));

        // Get opponent history for each player
        const players: Player[] = await Promise.all(
            dbPlayers.map(async (p) => {
                const matches = await db
                    .select()
                    .from(tournament_matches)
                    .where(
                        and(
                            eq(tournament_matches.tournament_id, tournamentId),
                            eq(tournament_matches.recorded_onchain, 1)
                        )
                    );

                const opponentIds: string[] = [];
                for (const match of matches) {
                    if (match.player_a_id === p.user_id && match.player_b_id) {
                        opponentIds.push(match.player_b_id);
                    } else if (match.player_b_id === p.user_id && match.player_a_id) {
                        opponentIds.push(match.player_a_id);
                    }
                }

                return {
                    id: p.user_id,
                    walletAddress: p.wallet_address,
                    score: p.score,
                    buchholzScore: p.buchholz_score,
                    opponentIds,
                    hasReceivedBye: false, // TODO: Track this properly
                };
            })
        );

        return players;
    }

    /**
     * Get match by ID with player details
     */
    async getMatch(matchId: string): Promise<TournamentMatch & { playerA?: TournamentPlayer; playerB?: TournamentPlayer } | null> {
        try {
            const [match] = await db
                .select()
                .from(tournament_matches)
                .where(eq(tournament_matches.id, matchId))
                .limit(1);

            if (!match) {
                return null;
            }

            // Get player details
            let playerA: TournamentPlayer | undefined;
            let playerB: TournamentPlayer | undefined;

            if (match.player_a_id) {
                const [pA] = await db
                    .select()
                    .from(tournament_players)
                    .where(
                        and(
                            eq(tournament_players.tournament_id, match.tournament_id),
                            eq(tournament_players.user_id, match.player_a_id)
                        )
                    )
                    .limit(1);
                playerA = pA;
            }

            if (match.player_b_id) {
                const [pB] = await db
                    .select()
                    .from(tournament_players)
                    .where(
                        and(
                            eq(tournament_players.tournament_id, match.tournament_id),
                            eq(tournament_players.user_id, match.player_b_id)
                        )
                    )
                    .limit(1);
                playerB = pB;
            }

            return {
                ...match,
                playerA,
                playerB,
            };
        } catch (error) {
            logger.error("Error getting match:", error);
            throw new Error("Failed to get match");
        }
    }

    /**
     * Record match result
     */
    async recordMatchResult(
        matchId: string,
        result: "player_a_wins" | "player_b_wins" | "draw"
    ): Promise<void> {
        try {
            logger.info(`Recording result for match ${matchId}: ${result}`);

            const [match] = await db
                .select()
                .from(tournament_matches)
                .where(eq(tournament_matches.id, matchId))
                .limit(1);

            if (!match) {
                throw new Error("Match not found");
            }

            // Convert result to contract format (1=A wins, 2=B wins, 3=draw)
            let contractResult: number;
            if (result === "player_a_wins") contractResult = 1;
            else if (result === "player_b_wins") contractResult = 2;
            else contractResult = 3;

            // Update match in database
            await db
                .update(tournament_matches)
                .set({
                    result,
                    recorded_at: new Date(),
                })
                .where(eq(tournament_matches.id, matchId));

            // Update player scores
            await this.updatePlayerScores(match, result);

            logger.info(`Match result recorded: ${matchId}`);
        } catch (error) {
            logger.error("Error recording match result:", error);
            throw error;
        }
    }

    /**
     * M-05 FIX: Update player scores after match
     * Previously used (match as any).score which is WRONG - match doesn't have player scores
     * Now correctly fetches each player's current score and increments it
     */
    private async updatePlayerScores(
        match: TournamentMatch,
        result: "player_a_wins" | "player_b_wins" | "draw"
    ): Promise<void> {
        if (!match.player_a_id) return;

        // Helper to get current player score
        const getPlayerScore = async (tournamentId: string, playerId: string): Promise<number> => {
            const [player] = await db
                .select({ score: tournament_players.score })
                .from(tournament_players)
                .where(
                    and(
                        eq(tournament_players.tournament_id, tournamentId),
                        eq(tournament_players.user_id, playerId)
                    )
                )
                .limit(1);
            return player?.score ?? 0;
        };

        if (result === "player_a_wins") {
            const currentScore = await getPlayerScore(match.tournament_id, match.player_a_id);
            await db
                .update(tournament_players)
                .set({ score: currentScore + 2 })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_a_id)
                    )
                );
        } else if (result === "player_b_wins" && match.player_b_id) {
            const currentScore = await getPlayerScore(match.tournament_id, match.player_b_id);
            await db
                .update(tournament_players)
                .set({ score: currentScore + 2 })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_b_id)
                    )
                );
        } else if (result === "draw") {
            // Both players get 1 point
            const scoreA = await getPlayerScore(match.tournament_id, match.player_a_id);
            await db
                .update(tournament_players)
                .set({ score: scoreA + 1 })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_a_id)
                    )
                );

            if (match.player_b_id) {
                const scoreB = await getPlayerScore(match.tournament_id, match.player_b_id);
                await db
                    .update(tournament_players)
                    .set({ score: scoreB + 1 })
                    .where(
                        and(
                            eq(tournament_players.tournament_id, match.tournament_id),
                            eq(tournament_players.user_id, match.player_b_id)
                        )
                    );
            }
        }
    }

    /**
     * Advance to next round
     */
    async advanceRound(tournamentId: string): Promise<void> {
        try {
            logger.info(`Advancing round for tournament ${tournamentId}`);

            const tournament = await this.getTournament(tournamentId);
            if (!tournament) {
                throw new Error("Tournament not found");
            }

            // Mark current round as completed
            await db
                .update(tournament_rounds)
                .set({
                    all_matches_completed: 1,
                    completed_at: new Date(),
                })
                .where(
                    and(
                        eq(tournament_rounds.tournament_id, tournamentId),
                        eq(tournament_rounds.round_number, tournament.current_round)
                    )
                );

            // Increment round
            await db
                .update(tournaments)
                .set({ current_round: tournament.current_round + 1 })
                .where(eq(tournaments.id, tournamentId));

            logger.info(`Advanced to round ${tournament.current_round + 1}`);
        } catch (error) {
            logger.error("Error advancing round:", error);
            throw error;
        }
    }

    /**
     * Finalize tournament with winners
     */
    async finalizeTournament(
        tournamentId: string,
        firstPlace: string,
        secondPlace?: string,
        thirdPlace?: string
    ): Promise<void> {
        try {
            logger.info(`Finalizing tournament ${tournamentId}`);

            await db
                .update(tournaments)
                .set({
                    status: "finalized",
                    finalized_at: new Date(),
                })
                .where(eq(tournaments.id, tournamentId));

            logger.info(`Tournament finalized: ${tournamentId}`);
        } catch (error) {
            logger.error("Error finalizing tournament:", error);
            throw error;
        }
    }
    /**
     * Compute Merkle Proof for a Match Result
     */
    async computeMatchProof(tournamentId: string, round: number) {
        try {
            const matches = await db
                .select()
                .from(tournament_matches)
                .where(
                    and(
                        eq(tournament_matches.tournament_id, tournamentId),
                        eq(tournament_matches.round, round)
                    )
                )
                .orderBy(tournament_matches.match_index);

            // Import dynamically to avoid issues if package is missing
            // @ts-ignore - merkletreejs is optional, dynamically imported
            const { MerkleTree } = await import("merkletreejs");
            const { ethers } = await import("ethers");

            // Create leaves: keccak256(matchIndex, playerA, playerB, winner)
            const leaves = matches.map(m => {
                const winner = m.result === "player_a_wins" ? m.player_a_id :
                    m.result === "player_b_wins" ? m.player_b_id :
                        ethers.ZeroAddress;

                // Use UUIDs for now as that's what we have in DB, but ideally should be wallet addresses
                // For the proof to be valid on-chain, we need wallet addresses.
                // This is a simplified implementation.
                return ethers.solidityPackedKeccak256(
                    ["uint256", "bytes32", "bytes32", "bytes32"],
                    [m.match_index, m.player_a_id || ethers.ZeroHash, m.player_b_id || ethers.ZeroHash, winner || ethers.ZeroHash]
                );
            });

            const tree = new MerkleTree(leaves, ethers.keccak256, { sortPairs: true });
            return {
                root: tree.getHexRoot(),
                leaves,
                tree
            };
        } catch (error) {
            logger.error("Error computing match proof:", error);
            throw error;
        }
    }

    /**
     * Get Stream Overlay Data
     */
    async getTournamentStreamData(tournamentId: string) {
        try {
            const tournament = await this.getTournament(tournamentId);
            if (!tournament) throw new Error("Tournament not found");

            const currentMatches = await db.query.tournament_matches.findMany({
                where: and(
                    eq(tournament_matches.tournament_id, tournamentId),
                    eq(tournament_matches.round, tournament.current_round),
                    eq(tournament_matches.result, "pending")
                ),
                with: {
                    playerA: true,
                    playerB: true
                },
                limit: 5
            });

            const leaderboardData = await db.query.tournament_players.findMany({
                where: eq(tournament_players.tournament_id, tournamentId),
                orderBy: desc(tournament_players.score),
                limit: 10,
                with: {
                    user: true
                }
            });

            return {
                tournamentName: tournament.name,
                round: tournament.current_round,
                matches: currentMatches,
                leaderboard: leaderboardData
            };
        } catch (error) {
            logger.error("Error getting stream data:", error);
            throw error;
        }
    }
}
