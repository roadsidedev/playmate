import { eq, and, desc, inArray } from "drizzle-orm";
import { ZERO_ADDRESS, ZERO_BYTES32 } from "../config/constants";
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
import { randomBytes } from "crypto";
import { createLogger } from "../utils/logger";
import {
    CreateTournamentParams,
    TournamentType,
    RegistrationMode,
    TOURNAMENT_FACTORY_ABI,
    SWISS_TOURNAMENT_INFO_ABI,
    SWISS_TOURNAMENT_CONFIG_ABI,
    USDC_DECIMALS,
    USDC_MULTIPLIER
} from "@playmate/shared-types";

const logger = createLogger("TournamentManagerService");

export interface TournamentWithPlayers extends Tournament {
    playerCount: number;
    players?: TournamentPlayer[];
}

export class TournamentManagerService {
    private signatureService: TournamentSignatureService;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private publicClient!: any; // viem PublicClient — typed as any due to duplicate viem installs in monorepo
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private walletClient!: any; // viem WalletClient — typed as any due to duplicate viem installs in monorepo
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
     * Create tournament (wrapper for createTournamentConfig)
     */
    async createTournament(
        params: CreateTournamentParams,
        creatorId: string
    ): Promise<any> {
        return this.createTournamentConfig(params, creatorId);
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

            // Convert entry fee to wei (USDC has 6 decimals)
            const entryFeeWei = parseUnits(params.entryFee, 6);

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
                host: params.whitelist ? params.whitelist[0] : ZERO_ADDRESS, // Placeholder, frontend should override with user address
                gameAddress: ZERO_ADDRESS, // TODO: Set based on GameType
                seedingMode: 0, // Random
                whitelist: params.whitelist || [],
                passcodeHash: params.passcodeHash || ZERO_BYTES32,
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
     * Sync created tournament from chain
     * Uses getTournamentInfo() which has a reliable ABI instead of config() getter
     * NOW: Also updates existing tournaments with fresh data from the chain
     */
    async syncTournamentFromChain(
        contractTournamentId: bigint,
        contractAddress: string,
        creatorAddress: string,
        tournamentType: number,
        gameType: "chess" | "checkers" = "checkers" // Game type passed from frontend
    ): Promise<Tournament> {
        try {
            logger.info(`Syncing tournament ${contractTournamentId} from chain`);

            // Check if already exists - we'll still fetch data and update if needed
            const existing = await db
                .select()
                .from(tournaments)
                .where(eq(tournaments.contract_tournament_id, contractTournamentId))
                .limit(1);

            const existingTournament = existing.length > 0 ? existing[0] : null;

            // Use getTournamentInfo() which returns a simpler tuple
            const INFO_ABI = [{
                inputs: [],
                name: "getTournamentInfo",
                outputs: [
                    { name: "name", type: "string" },
                    { name: "tournamentState", type: "uint8" },
                    { name: "registeredCount", type: "uint256" },
                    { name: "round", type: "uint256" },
                    { name: "vaultAddress", type: "address" }
                ],
                stateMutability: "view",
                type: "function"
            }] as const;

            // ABI for reading config (TournamentParams struct)
            // NOTE: Solidity public struct getters skip dynamic arrays (whitelist, seedList)
            // but DO include nested structs (prizes). The indices must match:
            // [0]=tournamentType, [1]=name, [2]=description, [3]=maxPlayers, [4]=registrationMode,
            // [5]=entryFee, [6]=startTime, [7]=endTime, [8]=host, [9]=gameAddress, [10]=seedingMode,
            // [11]=passcodeHash, [12]=prizes (tuple), [13]=autoStart, [14]=minPlayers, [15]=bracketSize
            const CONFIG_ABI = [{
                inputs: [],
                name: "config",
                outputs: [
                    { name: "tournamentType", type: "uint8" },       // [0]
                    { name: "name", type: "string" },                 // [1]
                    { name: "description", type: "string" },          // [2]
                    { name: "maxPlayers", type: "uint256" },          // [3]
                    { name: "registrationMode", type: "uint8" },      // [4]
                    { name: "entryFee", type: "uint256" },            // [5] ← THIS IS CORRECT
                    { name: "startTime", type: "uint256" },           // [6] ← THIS IS CORRECT
                    { name: "endTime", type: "uint256" },             // [7]
                    { name: "host", type: "address" },                // [8]
                    { name: "gameAddress", type: "address" },         // [9]
                    { name: "seedingMode", type: "uint8" },           // [10]
                    // NOTE: whitelist (address[]) is skipped by Solidity
                    { name: "passcodeHash", type: "bytes32" },        // [11]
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
                    },                                                  // [12]
                    { name: "autoStart", type: "bool" },              // [13]
                    { name: "minPlayers", type: "uint256" },          // [14]
                    // NOTE: seedList (address[]) is skipped by Solidity
                    { name: "bracketSize", type: "uint256" }          // [15]
                ],
                stateMutability: "view",
                type: "function"
            }] as const;

            let tournamentName = `Tournament #${contractTournamentId}`;
            let entryFee = BigInt(0);
            let prizePool = BigInt(0); // PRIZE POOL FIX: Add prize pool tracking
            let maxPlayers = 16;
            let startTime: Date | null = null;
            let endTime: Date | null = null;
            let registrationMode = 0;
            let passcodeHash = "0x0000000000000000000000000000000000000000000000000000000000000000";
            let gameAddress = ""; // Will be extracted from contract config
            let vaultAddress = ""; // Will be extracted from getTournamentInfo

            try {
                const info = await this.publicClient.readContract({
                    address: contractAddress as `0x${string}`,
                    abi: INFO_ABI,
                    functionName: "getTournamentInfo",
                });
                tournamentName = info[0] || tournamentName;
                // PRIZE POOL FIX: Extract vault address from info[4]
                if (info[4]) {
                    vaultAddress = (info[4] as string).toLowerCase();
                    logger.info(`Found vault address: ${vaultAddress}`);
                }
            } catch (err) {
                logger.warn(`Could not fetch tournament info, using default name`, { error: err });
            }

            // Try to read config for entryFee, maxPlayers, and passcode_hash
            try {
                const configData = await this.publicClient.readContract({
                    address: contractAddress as `0x${string}`,
                    abi: CONFIG_ABI,
                    functionName: "config",
                });
                // configData is a tuple matching the outputs order (see CONFIG_ABI comments above)
                // [0]=tournamentType, [1]=name, [2]=description, [3]=maxPlayers, [4]=registrationMode,
                // [5]=entryFee, [6]=startTime, [7]=endTime, [8]=host, [9]=gameAddress, [10]=seedingMode,
                // [11]=passcodeHash, [12]=prizes, [13]=autoStart, [14]=minPlayers, [15]=bracketSize
                if (configData && Array.isArray(configData)) {
                    maxPlayers = Number(configData[3]) || 16;
                    registrationMode = Number(configData[4]) || 0;
                    entryFee = BigInt(configData[5] || 0);
                    // configData[6] is startTime as unix timestamp
                    const startTimestamp = Number(configData[6]);
                    if (startTimestamp > 0) {
                        startTime = new Date(startTimestamp * 1000);
                    }
                    const endTimestamp = Number(configData[7]);
                    if (endTimestamp > 0) {
                        endTime = new Date(endTimestamp * 1000);
                    }
                    if (configData[1]) {
                        tournamentName = configData[1] as string; // Use name from config if available
                    }
                    // Extract passcode_hash (index 11) for private tournament detection
                    if (configData[11]) {
                        passcodeHash = configData[11] as string;
                    }
                    // Extract gameAddress (index 9) to determine game type
                    if (configData[9]) {
                        gameAddress = (configData[9] as string).toLowerCase();
                    }
                }
                logger.info(`Read config from contract: maxPlayers=${maxPlayers}, entryFee=${entryFee.toString()}, startTime=${startTime?.toISOString() || 'null'}, registrationMode=${registrationMode}, gameAddress=${gameAddress}, passcodeHash=${passcodeHash.slice(0, 10)}...`);

                // VALIDATION: Check for Paid vs Free mismatch
                if (registrationMode === 1 && entryFee === BigInt(0)) {
                    logger.warn(`CONFIGURATION MISMATCH: Tournament ${contractAddress} is set to Paid (mode 1) but has Entry Fee of 0. Treating as Free effectively.`);
                }
            } catch (err) {
                logger.warn(`Could not fetch config, using defaults`, { error: err });
            }

            // PRIZE POOL FIX: Read totalPrizePool from vault contract
            if (vaultAddress && vaultAddress !== "0x0000000000000000000000000000000000000000") {
                const VAULT_ABI = [{
                    inputs: [],
                    name: "totalPrizePool",
                    outputs: [{ name: "", type: "uint256" }],
                    stateMutability: "view",
                    type: "function"
                }] as const;

                try {
                    const vaultPrizePool = await this.publicClient.readContract({
                        address: vaultAddress as `0x${string}`,
                        abi: VAULT_ABI,
                        functionName: "totalPrizePool",
                    });
                    prizePool = BigInt(vaultPrizePool || 0);
                    logger.info(`Read prize pool from vault: ${prizePool.toString()} (${Number(prizePool) / 1_000_000} USDC)`);
                } catch (err) {
                    logger.warn(`Could not fetch prize pool from vault ${vaultAddress}`, { error: err });
                }
            }

            // Game type is now passed from frontend - no need to detect from gameAddress
            // The gameAddress field in the contract is used for GAME_ORACLE_ROLE, not to identify chess vs checkers
            logger.info(`Using game type: ${gameType} (passed from frontend)`);

            // Find creator user ID if possible
            const [creator] = await db
                .select()
                .from(users)
                .where(eq(users.wallet_address, creatorAddress.toLowerCase()))
                .limit(1);

            // Either INSERT new tournament or UPDATE existing with fresh chain data
            if (existingTournament) {
                // UPDATE existing tournament with fresh chain data
                const [updated] = await db
                    .update(tournaments)
                    .set({
                        name: tournamentName,
                        registration_mode: registrationMode,
                        max_players: maxPlayers,
                        entry_fee: entryFee,
                        prize_pool: prizePool, // PRIZE POOL FIX: Store prize pool from vault
                        start_time: startTime,
                        end_time: endTime,
                        passcode_hash: passcodeHash,
                        game_type: gameType, // Update game type from contract
                    })
                    .where(eq(tournaments.id, existingTournament.id))
                    .returning();

                logger.info(`Updated existing tournament ${contractTournamentId} with fresh chain data: entryFee=${entryFee.toString()}, prizePool=${prizePool.toString()}, startTime=${startTime?.toISOString()}`);
                return updated;
            } else {
                // Generate a unique short code
                const prefix = gameType === "chess" ? "CH" : "CK";
                let shortCode: string;
                let isUnique = false;
                let attempts = 0;
                do {
                    const rand = randomBytes(3).toString("hex").toUpperCase();
                    shortCode = `${prefix}-${rand}`;
                    const existing = await db
                        .select({ id: tournaments.id })
                        .from(tournaments)
                        .where(eq(tournaments.short_code, shortCode))
                        .limit(1);
                    isUnique = existing.length === 0;
                    attempts++;
                } while (!isUnique && attempts < 10);

                // INSERT new tournament
                const [tournament] = await db
                    .insert(tournaments)
                    .values({
                        contract_tournament_id: contractTournamentId,
                        contract_address: contractAddress,
                        name: tournamentName,
                        description: "",
                        game_type: gameType, // Detected from contract gameAddress
                        tournament_type: tournamentType,
                        registration_mode: registrationMode,
                        max_players: maxPlayers,
                        entry_fee: entryFee,
                        prize_pool: prizePool, // PRIZE POOL FIX: Store prize pool from vault
                        start_time: startTime,
                        end_time: endTime,
                        registration_period: 0,
                        status: "registration",
                        creator_id: creator?.id || null,
                        host_wallet: creatorAddress,
                        pairing_submitter: creatorAddress, // Host is the default submitter
                        backend_oracle: this.signatureService.getBackendOracleAddress(),
                        passcode_hash: passcodeHash,
                        short_code: shortCode,
                    })
                    .returning();

                logger.info(`Synced new tournament ${contractTournamentId} to DB: ${tournament.id}, shortCode=${shortCode}, prizePool=${prizePool.toString()}`);
                return tournament;
            }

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
     * P2 FIX: Removed dead query code and N+1 query pattern
     * Now uses COUNT subquery for player counts in single query batch
     */
    async listTournaments(
        status?: string,
        limit: number = 20,
        offset: number = 0
    ): Promise<TournamentWithPlayers[]> {
        try {
            const conditions = [];
            if (status) {
                // Handle comma-separated status values (e.g., "finalized,completed")
                const statusValues = status.split(",").map(s => s.trim());
                if (statusValues.length === 1) {
                    conditions.push(eq(tournaments.status, statusValues[0] as any));
                } else {
                    conditions.push(inArray(tournaments.status, statusValues as any));
                }
            }

            // P2 FIX: Removed dead code - the 'query' variable was built but never used
            // Now directly execute the query with proper conditions
            let tournamentList;
            if (conditions.length > 0) {
                tournamentList = await db.select().from(tournaments)
                    .where(and(...conditions))
                    .orderBy(desc(tournaments.created_at))
                    .limit(limit)
                    .offset(offset);
            } else {
                tournamentList = await db.select().from(tournaments)
                    .orderBy(desc(tournaments.created_at))
                    .limit(limit)
                    .offset(offset);
            }

            // P2 FIX: Batch fetch player counts instead of N+1 queries
            // Get all tournament IDs and fetch counts in one query
            if (tournamentList.length === 0) {
                return [];
            }

            const tournamentIds = tournamentList.map(t => t.id);

            // Use SQL to count players per tournament in a single query
            const { sql } = await import("drizzle-orm");
            const playerCounts = await db
                .select({
                    tournament_id: tournament_players.tournament_id,
                    count: sql<number>`count(*)::int`.as('count')
                })
                .from(tournament_players)
                .where(inArray(tournament_players.tournament_id, tournamentIds))
                .groupBy(tournament_players.tournament_id);

            // Create a map for quick lookup
            const countMap = new Map<string, number>();
            for (const row of playerCounts) {
                countMap.set(row.tournament_id, row.count);
            }

            // Merge counts with tournaments
            return tournamentList.map(tournament => ({
                ...tournament,
                playerCount: countMap.get(tournament.id) || 0,
            }));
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

            // ARCHITECTURE: Pairings are now handled entirely off-chain
            // - No on-chain pairing submission needed
            // - Only match results are submitted on-chain via GAME_ORACLE_ROLE
            // - This saves gas and simplifies UX (no PAIRING_ROLE needed)

            // Store pairings in database only (off-chain)
            await db.insert(tournament_pairings_submissions).values({
                tournament_id: tournamentId,
                round: tournament.current_round,
                pairings_payload_hash: "0x" + pairingResult.seed,
                pairings_data: pairingResult.pairings,
                seed: pairingResult.seed,
                submitter_address: this.signatureService.getBackendOracleAddress(),
                txhash: null, // No on-chain tx for pairings anymore
            });

            // Create match records in database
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

            logger.info(`Pairings generated for round ${tournament.current_round} (off-chain)`);
        } catch (error) {
            logger.error("Error submitting pairings:", error);
            throw error;
        }
    }

    /**
     * Get players formatted for pairing engine
     * FIX: Properly track bye status by checking for matches with null player_b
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
                let hasReceivedBye = false;

                for (const match of matches) {
                    if (match.player_a_id === p.user_id) {
                        if (match.player_b_id) {
                            opponentIds.push(match.player_b_id);
                        } else {
                            // Match where this player is player_a with no opponent = BYE
                            hasReceivedBye = true;
                        }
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
                    hasReceivedBye,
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
     * P1 FIX: Update player scores after match using ATOMIC SQL increment
     * Previously used non-atomic read-then-write which caused race conditions
     * Now uses SQL increment directly to prevent lost updates during concurrent match resolutions
     */
    private async updatePlayerScores(
        match: TournamentMatch,
        result: "player_a_wins" | "player_b_wins" | "draw"
    ): Promise<void> {
        if (!match.player_a_id) return;

        // Use SQL increment for atomic updates - prevents race conditions
        const { sql } = await import("drizzle-orm");

        if (result === "player_a_wins") {
            await db
                .update(tournament_players)
                .set({ score: sql`${tournament_players.score} + 2` })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_a_id)
                    )
                );
        } else if (result === "player_b_wins" && match.player_b_id) {
            await db
                .update(tournament_players)
                .set({ score: sql`${tournament_players.score} + 2` })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_b_id)
                    )
                );
        } else if (result === "draw") {
            // Both players get 1 point - use atomic increment for each
            await db
                .update(tournament_players)
                .set({ score: sql`${tournament_players.score} + 1` })
                .where(
                    and(
                        eq(tournament_players.tournament_id, match.tournament_id),
                        eq(tournament_players.user_id, match.player_a_id)
                    )
                );

            if (match.player_b_id) {
                await db
                    .update(tournament_players)
                    .set({ score: sql`${tournament_players.score} + 1` })
                    .where(
                        and(
                            eq(tournament_players.tournament_id, match.tournament_id),
                            eq(tournament_players.user_id, match.player_b_id)
                        )
                    );
            }
        }

        logger.debug(`Scores updated atomically for match in tournament ${match.tournament_id}`);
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
