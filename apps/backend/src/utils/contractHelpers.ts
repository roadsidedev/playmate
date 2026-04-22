/**
 * @fileoverview Contract interaction utilities for CheckersEscrowV4
 * @module ContractHelpers
 * 
 * Provides type-safe utilities for interacting with the CheckersEscrowV4 smart contract
 * including game creation, joining, settlement, and event listening.
 * 
 * @requires ethers ^6.x
 */

import { ethers, type ContractTransactionReceipt, type Log } from 'ethers';
import { createLogger } from './logger';
import {
  GameState,
  GameOutcome,
  CHECKERS_ESCROW_V4_ABI,
} from '@playmate/shared-types';

// Re-export so existing consumers don't need to change their import paths.
export { GameState, GameOutcome, CHECKERS_ESCROW_V4_ABI };

const logger = createLogger('ContractHelpers');

// ═══════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════

export interface ContractGame {
    gameId: bigint;
    stakeAmount: bigint;
    startTime: number;
    state: GameState;
    host: string;
    opponent: string;
    token: string;
    allowedOpponent: string;
}

export interface GameCreatedEvent {
    gameId: bigint;
    host: string;
    token: string;
    amount: bigint;
    allowedOpponent: string;
    isPrivate: boolean;
}

export interface GameJoinedEvent {
    gameId: bigint;
    opponent: string;
    startTime: bigint;
}

export interface GameSettledEvent {
    gameId: bigint;
    winner: string;
    payout: bigint;
    fee: bigint;
}

// ═══════════════════════════════════════════════════════════════════════════
// CONTRACT HELPER CLASS
// ═══════════════════════════════════════════════════════════════════════════

export class CheckersEscrowV4Helper {
    private contract: ethers.Contract;
    private provider: ethers.Provider;
    private signer?: ethers.Signer;

    constructor(
        contractAddress: string,
        provider: ethers.Provider,
        signer?: ethers.Signer
    ) {
        this.provider = provider;
        this.signer = signer;

        this.contract = new ethers.Contract(
            contractAddress,
            CHECKERS_ESCROW_V4_ABI,
            signer || provider
        );

        logger.info('CheckersEscrowV4Helper initialized', {
            contractAddress,
            hasSigner: !!signer,
        });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // READ OPERATIONS
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Get complete game information from the contract
     */
    async getGame(gameId: string | number | bigint): Promise<ContractGame> {
        try {
            const game = await this.contract.getGame(gameId);

            return {
                gameId: game.gameId,
                stakeAmount: game.stakeAmount,
                startTime: Number(game.startTime),
                state: Number(game.state) as GameState,
                host: game.host,
                opponent: game.opponent,
                token: game.token,
                allowedOpponent: game.allowedOpponent,
            };
        } catch (error) {
            logger.error('Failed to get game', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Check if a game is private (invite-only)
     */
    async isPrivateGame(gameId: string | number | bigint): Promise<boolean> {
        try {
            return await this.contract.isPrivateGame(gameId);
        } catch (error) {
            logger.error('Failed to check if game is private', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Check if an address can join a specific game
     */
    async canJoinGame(
        gameId: string | number | bigint,
        address: string
    ): Promise<boolean> {
        try {
            return await this.contract.canJoinGame(gameId, address);
        } catch (error) {
            logger.error('Failed to check if address can join game', {
                gameId: gameId.toString(),
                address,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Check if a game can be timed out
     */
    async canTimeout(gameId: string | number | bigint): Promise<boolean> {
        try {
            return await this.contract.canTimeout(gameId);
        } catch (error) {
            logger.error('Failed to check if game can timeout', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Get time remaining until timeout is available (in seconds)
     */
    async timeUntilTimeout(gameId: string | number | bigint): Promise<number> {
        try {
            const seconds = await this.contract.timeUntilTimeout(gameId);
            return Number(seconds);
        } catch (error) {
            logger.error('Failed to get time until timeout', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // WRITE OPERATIONS (require signer)
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Settle a game with server signature
     * @param gameId Game identifier
     * @param outcome 1=Host wins, 2=Opponent wins, 3=Draw
     * @param deadline Unix timestamp when signature expires
     * @param signature EIP-712 signature from game signer
     */
    async settleGame(
        gameId: string | number | bigint,
        outcome: GameOutcome,
        deadline: string | number | bigint,
        signature: string
    ): Promise<ContractTransactionReceipt | null> {
        if (!this.signer) {
            throw new Error('Signer required for settleGame operation');
        }

        try {
            logger.info('Settling game on-chain', {
                gameId: gameId.toString(),
                outcome,
                deadline: deadline.toString(),
            });

            const tx = await this.contract.settleGame(gameId, outcome, deadline, signature);
            const receipt = await tx.wait();

            logger.info('Game settled successfully', {
                gameId: gameId.toString(),
                txHash: receipt.hash,
                blockNumber: receipt.blockNumber,
                gasUsed: receipt.gasUsed.toString(),
            });

            return receipt;
        } catch (error) {
            logger.error('Failed to settle game', {
                gameId: gameId.toString(),
                outcome,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Cancel a pending game (before opponent joins) and refund the host's stake.
     * The relayer wallet must be authorized to call cancelGame on the contract.
     */
    async cancelGame(
        gameId: string | number | bigint
    ): Promise<ContractTransactionReceipt | null> {
        if (!this.signer) {
            throw new Error('Signer required for cancelGame operation');
        }

        try {
            const tx = await this.contract.cancelGame(gameId);
            const receipt = await tx.wait();

            logger.info('Game cancelled on-chain', {
                gameId: gameId.toString(),
                txHash: receipt.hash,
            });

            return receipt;
        } catch (error) {
            logger.error('Failed to cancel game on-chain', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Claim timeout for a game that hasn't been settled
     */
    async claimTimeout(
        gameId: string | number | bigint
    ): Promise<ContractTransactionReceipt | null> {
        if (!this.signer) {
            throw new Error('Signer required for claimTimeout operation');
        }

        try {
            logger.info('Claiming timeout for game', {
                gameId: gameId.toString(),
            });

            const tx = await this.contract.claimTimeout(gameId);
            const receipt = await tx.wait();

            logger.info('Timeout claimed successfully', {
                gameId: gameId.toString(),
                txHash: receipt.hash,
            });

            return receipt;
        } catch (error) {
            logger.error('Failed to claim timeout', {
                gameId: gameId.toString(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // EVENT LISTENERS
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Listen for GameCreated events
     */
    onGameCreated(callback: (event: GameCreatedEvent) => void): void {
        this.contract.on('GameCreated', (gameId, host, token, amount, allowedOpponent, isPrivate) => {
            callback({
                gameId,
                host,
                token,
                amount,
                allowedOpponent,
                isPrivate,
            });
        });
    }

    /**
     * Listen for GameJoined events
     */
    onGameJoined(callback: (event: GameJoinedEvent) => void): void {
        this.contract.on('GameJoined', (gameId, opponent, startTime) => {
            callback({
                gameId,
                opponent,
                startTime,
            });
        });
    }

    /**
     * Listen for GameSettled events
     */
    onGameSettled(callback: (event: GameSettledEvent) => void): void {
        this.contract.on('GameSettled', (gameId, winner, payout, fee) => {
            callback({
                gameId,
                winner,
                payout,
                fee,
            });
        });
    }

    /**
     * Remove all event listeners
     */
    removeAllListeners(): void {
        this.contract.removeAllListeners();
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // UTILITY METHODS
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Get the contract address
     */
    getContractAddress(): string {
        return this.contract.target as string;
    }

    /**
     * Get the current signer address (if available)
     */
    async getSignerAddress(): Promise<string | null> {
        if (!this.signer) return null;
        return await this.signer.getAddress();
    }

    /**
     * Check if an account has a specific role
     */
    async hasRole(role: string, account: string): Promise<boolean> {
        try {
            return await this.contract.hasRole(role, account);
        } catch (error) {
            logger.error('Failed to check role', {
                role,
                account,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }

    /**
     * Get the RELAYER_ROLE bytes32 constant
     */
    async getRelayerRole(): Promise<string> {
        return await this.contract.RELAYER_ROLE();
    }

    /**
     * Get the GAME_SIGNER_ROLE bytes32 constant
     */
    async getGameSignerRole(): Promise<string> {
        return await this.contract.GAME_SIGNER_ROLE();
    }

    /**
     * Simulate settleGame via static call to catch reverts before paying gas.
     * Throws with the same error the transaction would throw.
     */
    async simulateSettleGame(
        gameId: string | number | bigint,
        outcome: GameOutcome,
        deadline: string | number | bigint,
        signature: string
    ): Promise<void> {
        if (!this.signer) {
            throw new Error('Signer required for simulation');
        }
        try {
            await this.contract.settleGame.staticCall(gameId, outcome, deadline, signature);
        } catch (error) {
            logger.error('Simulation failed', {
                gameId: gameId.toString(),
                outcome,
                error: (error as any)?.revert?.name ?? (error instanceof Error ? error.message : 'Unknown error'),
            });
            throw error;
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// FACTORY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a contract helper instance from environment variables
 */
export function createEscrowHelperFromEnv(): CheckersEscrowV4Helper {
    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    const relayerPrivateKey = process.env.RELAYER_PRIVATE_KEY;

    if (!contractAddress) {
        throw new Error('CONTRACT_ADDRESS environment variable is required');
    }
    if (!rpcUrl) {
        throw new Error('RPC_URL environment variable is required');
    }

    const provider = new ethers.JsonRpcProvider(rpcUrl);

    // Create signer if relayer private key is provided
    let signer: ethers.Wallet | undefined;
    if (relayerPrivateKey) {
        signer = new ethers.Wallet(relayerPrivateKey, provider);
        logger.info('Relayer wallet configured', {
            address: signer.address,
        });
    }

    return new CheckersEscrowV4Helper(contractAddress, provider, signer);
}

/**
 * Parse USDC amount to wei (6 decimals)
 */
export function parseUSDC(amount: string | number): bigint {
    return ethers.parseUnits(amount.toString(), 6);
}

/**
 * Format USDC wei to human-readable amount
 */
export function formatUSDC(wei: bigint): string {
    return ethers.formatUnits(wei, 6);
}
