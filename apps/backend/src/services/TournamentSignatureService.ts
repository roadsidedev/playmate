import { ethers } from "ethers";
import { createPublicClient, http, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { createLogger } from "../utils/logger";
import { db } from "../db";
import { tournament_nonces, type TournamentNonce } from "../db/schema";
import { eq, and } from "drizzle-orm";

const logger = createLogger("TournamentSignatureService");

/**
 * Tournament Signature Service
 * Handles EIP-712 signature generation for tournament operations
 * 
 * SECURITY FIXES APPLIED:
 * - Critical: Fixed pairings hash to use solidityPackedKeccak256 (matches abi.encodePacked in contract)
 * - H-01: Sync nonces from chain on startup and persist to database
 * 
 * Signatures are used for:
 * - Pairing submissions (PAIRING_ROLE)
 * - Match result recording (GAME_ORACLE_ROLE)
 * - Batch match results
 */

// EIP-712 Domain
interface EIP712Domain {
    name: string;
    version: string;
    chainId: number;
    verifyingContract: string;
}

// Pairings structure
export interface PairingsData {
    tournamentId: bigint;
    round: number;
    pairingsFlat: string[]; // Flattened array of addresses
    nonce: number;
    deadline: number; // Unix timestamp
}

// Single match result
export interface MatchResultData {
    tournamentId: bigint;
    matchIndex: number;
    result: number; // 1=A wins, 2=B wins, 3=draw
    nonce: number;
    deadline: number;
}

// Batch match results
export interface BatchMatchResultData {
    tournamentId: bigint;
    matchIndices: number[];
    results: number[];
    nonce: number;
    deadline: number;
}

// Contract ABI for nonce reading
const NONCE_ABI = [
    {
        inputs: [{ name: "signer", type: "address" }],
        name: "getNonce",
        outputs: [{ name: "", type: "uint256" }],
        stateMutability: "view",
        type: "function"
    }
] as const;

export class TournamentSignatureService {
    private pairingWallet: ethers.Wallet;
    private oracleWallet: ethers.Wallet;
    private chainId: number;
    private publicClient: ReturnType<typeof createPublicClient>;

    // In-memory cache (backed by database)
    private pairingNonces: Map<string, number> = new Map();
    private oracleNonces: Map<string, number> = new Map();

    constructor() {
        const pairingPrivateKey = process.env.PAIRING_SUBMITTER_PRIVATE_KEY;
        const oraclePrivateKey = process.env.BACKEND_ORACLE_PRIVATE_KEY;
        const chainId = process.env.CHAIN_ID;
        const rpcUrl = process.env.RPC_URL;

        if (!pairingPrivateKey) {
            throw new Error("PAIRING_SUBMITTER_PRIVATE_KEY not set in environment");
        }
        if (!oraclePrivateKey) {
            throw new Error("BACKEND_ORACLE_PRIVATE_KEY not set in environment");
        }
        if (!chainId) {
            throw new Error("CHAIN_ID not set in environment");
        }
        if (!rpcUrl) {
            throw new Error("RPC_URL not set in environment");
        }

        this.pairingWallet = new ethers.Wallet(pairingPrivateKey);
        this.oracleWallet = new ethers.Wallet(oraclePrivateKey);
        this.chainId = parseInt(chainId);

        this.publicClient = createPublicClient({
            chain: baseSepolia,
            transport: http(rpcUrl),
        }) as any;

        logger.info(`Tournament signature service initialized`);
        logger.info(`Pairing submitter: ${this.pairingWallet.address}`);
        logger.info(`Backend oracle: ${this.oracleWallet.address}`);
    }

    /**
     * H-01 FIX: Sync nonces from chain on startup
     * Call this when the service starts or when a tournament is accessed
     */
    async syncNonceFromChain(tournamentAddress: string): Promise<void> {
        try {
            // Read pairing nonce from chain
            const pairingNonce = await this.publicClient.readContract({
                address: tournamentAddress as Address,
                abi: NONCE_ABI,
                functionName: "getNonce",
                args: [this.pairingWallet.address as Address],
            });

            // Read oracle nonce from chain
            const oracleNonce = await this.publicClient.readContract({
                address: tournamentAddress as Address,
                abi: NONCE_ABI,
                functionName: "getNonce",
                args: [this.oracleWallet.address as Address],
            });

            // Update memory cache
            this.pairingNonces.set(tournamentAddress, Number(pairingNonce));
            this.oracleNonces.set(tournamentAddress, Number(oracleNonce));

            // Persist to database
            await this.persistNonce(tournamentAddress, this.pairingWallet.address, Number(pairingNonce), "pairing");
            await this.persistNonce(tournamentAddress, this.oracleWallet.address, Number(oracleNonce), "oracle");

            logger.info(`Synced nonces from chain for ${tournamentAddress}: pairing=${pairingNonce}, oracle=${oracleNonce}`);
        } catch (error) {
            logger.error(`Failed to sync nonces from chain for ${tournamentAddress}:`, error);
            // Fallback to database
            await this.loadNoncesFromDatabase(tournamentAddress);
        }
    }

    /**
     * H-01 FIX: Load nonces from database on startup
     */
    async loadNoncesFromDatabase(tournamentAddress: string): Promise<void> {
        try {
            const records = await db
                .select()
                .from(tournament_nonces)
                .where(eq(tournament_nonces.tournament_address, tournamentAddress));

            for (const record of records) {
                if (record.role === "pairing") {
                    this.pairingNonces.set(tournamentAddress, record.nonce);
                } else if (record.role === "oracle") {
                    this.oracleNonces.set(tournamentAddress, record.nonce);
                }
            }

            logger.info(`Loaded nonces from DB for ${tournamentAddress}`);
        } catch (error) {
            logger.warn(`No nonces in DB for ${tournamentAddress}, starting from 0`);
        }
    }

    /**
     * H-01 FIX: Persist nonce to database
     */
    private async persistNonce(
        tournamentAddress: string,
        signerAddress: string,
        nonce: number,
        role: "pairing" | "oracle"
    ): Promise<void> {
        try {
            await db
                .insert(tournament_nonces)
                .values({
                    tournament_address: tournamentAddress,
                    signer_address: signerAddress,
                    nonce,
                    role,
                })
                .onConflictDoUpdate({
                    target: [tournament_nonces.tournament_address, tournament_nonces.signer_address],
                    set: { nonce, updated_at: new Date() },
                });
        } catch (error) {
            logger.error(`Failed to persist nonce for ${signerAddress}:`, error);
        }
    }

    /**
     * CRITICAL FIX: Sign pairings with correct hash encoding
     * Uses solidityPackedKeccak256 to match abi.encodePacked in contract
     * 
     * @param tournamentAddress Tournament contract address
     * @param pairings Pairings data
     * @returns EIP-712 signature
     */
    async signPairings(
        tournamentAddress: string,
        pairings: PairingsData
    ): Promise<string> {
        try {
            const domain: EIP712Domain = {
                name: "SwissTournament",
                version: "1.0.0",
                chainId: this.chainId,
                verifyingContract: tournamentAddress,
            };

            const types = {
                Pairings: [
                    { name: "tournamentId", type: "uint256" },
                    { name: "round", type: "uint256" },
                    { name: "pairingsHash", type: "bytes32" },
                    { name: "nonce", type: "uint256" },
                    { name: "deadline", type: "uint256" },
                ],
            };

            // CRITICAL FIX: Use solidityPackedKeccak256 (matches abi.encodePacked in contract)
            // Before: ethers.AbiCoder.defaultAbiCoder().encode (wrong - matches abi.encode)
            const pairingsHash = ethers.solidityPackedKeccak256(
                pairings.pairingsFlat.map(() => "address"),
                pairings.pairingsFlat
            );

            const value = {
                tournamentId: pairings.tournamentId,
                round: pairings.round,
                pairingsHash: pairingsHash,
                nonce: pairings.nonce,
                deadline: pairings.deadline,
            };

            const signature = await this.pairingWallet.signTypedData(
                domain,
                types,
                value
            );

            logger.info(
                `Signed pairings for tournament ${tournamentAddress}, round ${pairings.round}`
            );

            return signature;
        } catch (error) {
            logger.error("Error signing pairings:", error);
            throw new Error("Failed to sign pairings");
        }
    }

    /**
     * Sign single match result
     * @param tournamentAddress Tournament contract address
     * @param result Match result data
     * @returns EIP-712 signature
     */
    async signMatchResult(
        tournamentAddress: string,
        result: MatchResultData
    ): Promise<string> {
        try {
            const domain: EIP712Domain = {
                name: "SwissTournament",
                version: "1.0.0",
                chainId: this.chainId,
                verifyingContract: tournamentAddress,
            };

            const types = {
                MatchResult: [
                    { name: "tournamentId", type: "uint256" },
                    { name: "matchIndex", type: "uint256" },
                    { name: "result", type: "uint8" },
                    { name: "nonce", type: "uint256" },
                    { name: "deadline", type: "uint256" },
                ],
            };

            const value = {
                tournamentId: result.tournamentId,
                matchIndex: result.matchIndex,
                result: result.result,
                nonce: result.nonce,
                deadline: result.deadline,
            };

            const signature = await this.oracleWallet.signTypedData(
                domain,
                types,
                value
            );

            logger.info(
                `Signed match result for tournament ${tournamentAddress}, match ${result.matchIndex}`
            );

            return signature;
        } catch (error) {
            logger.error("Error signing match result:", error);
            throw new Error("Failed to sign match result");
        }
    }

    /**
     * Sign batch match results
     * @param tournamentAddress Tournament contract address
     * @param results Batch results data
     * @returns EIP-712 signature
     */
    async signBatchMatchResults(
        tournamentAddress: string,
        results: BatchMatchResultData
    ): Promise<string> {
        try {
            const domain: EIP712Domain = {
                name: "SwissTournament",
                version: "1.0.0",
                chainId: this.chainId,
                verifyingContract: tournamentAddress,
            };

            const types = {
                BatchMatchResult: [
                    { name: "tournamentId", type: "uint256" },
                    { name: "matchIndicesHash", type: "bytes32" },
                    { name: "resultsHash", type: "bytes32" },
                    { name: "nonce", type: "uint256" },
                    { name: "deadline", type: "uint256" },
                ],
            };

            // Calculate hashes using solidityPackedKeccak256
            const matchIndicesHash = ethers.solidityPackedKeccak256(
                results.matchIndices.map(() => "uint256"),
                results.matchIndices
            );

            const resultsHash = ethers.solidityPackedKeccak256(
                results.results.map(() => "uint8"),
                results.results
            );

            const value = {
                tournamentId: results.tournamentId,
                matchIndicesHash: matchIndicesHash,
                resultsHash: resultsHash,
                nonce: results.nonce,
                deadline: results.deadline,
            };

            const signature = await this.oracleWallet.signTypedData(
                domain,
                types,
                value
            );

            logger.info(
                `Signed batch results for tournament ${tournamentAddress}, ${results.matchIndices.length} matches`
            );

            return signature;
        } catch (error) {
            logger.error("Error signing batch results:", error);
            throw new Error("Failed to sign batch results");
        }
    }

    /**
     * Get current nonce for pairing submitter
     * @param tournamentAddress Tournament contract address
     */
    getPairingNonce(tournamentAddress: string): number {
        const nonce = this.pairingNonces.get(tournamentAddress) || 0;
        return nonce;
    }

    /**
     * Get current nonce for oracle
     * @param tournamentAddress Tournament contract address
     */
    getOracleNonce(tournamentAddress: string): number {
        const nonce = this.oracleNonces.get(tournamentAddress) || 0;
        return nonce;
    }

    /**
     * Increment pairing nonce and persist
     * @param tournamentAddress Tournament contract address
     */
    async incrementPairingNonce(tournamentAddress: string): Promise<void> {
        const currentNonce = this.getPairingNonce(tournamentAddress);
        const newNonce = currentNonce + 1;
        this.pairingNonces.set(tournamentAddress, newNonce);
        await this.persistNonce(tournamentAddress, this.pairingWallet.address, newNonce, "pairing");
    }

    /**
     * Increment oracle nonce and persist
     * @param tournamentAddress Tournament contract address
     */
    async incrementOracleNonce(tournamentAddress: string): Promise<void> {
        const currentNonce = this.getOracleNonce(tournamentAddress);
        const newNonce = currentNonce + 1;
        this.oracleNonces.set(tournamentAddress, newNonce);
        await this.persistNonce(tournamentAddress, this.oracleWallet.address, newNonce, "oracle");
    }

    /**
     * Legacy sync nonce from on-chain state (deprecated - use syncNonceFromChain)
     * @param tournamentAddress Tournament contract address
     * @param nonce Current on-chain nonce
     * @param isOracle Whether this is for oracle or pairing submitter
     */
    syncNonce(tournamentAddress: string, nonce: number, isOracle: boolean): void {
        if (isOracle) {
            this.oracleNonces.set(tournamentAddress, nonce);
            logger.info(`Synced oracle nonce for ${tournamentAddress}: ${nonce}`);
        } else {
            this.pairingNonces.set(tournamentAddress, nonce);
            logger.info(`Synced pairing nonce for ${tournamentAddress}: ${nonce}`);
        }
    }

    /**
     * Get pairing submitter address
     */
    getPairingSubmitterAddress(): string {
        return this.pairingWallet.address;
    }

    /**
     * Get backend oracle address
     */
    getBackendOracleAddress(): string {
        return this.oracleWallet.address;
    }

    /**
     * Create deadline timestamp (current time + validity period)
     * @param validitySeconds Validity period in seconds (default: 5 minutes)
     */
    createDeadline(validitySeconds: number = 300): number {
        return Math.floor(Date.now() / 1000) + validitySeconds;
    }
}
