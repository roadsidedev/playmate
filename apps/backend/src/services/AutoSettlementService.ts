/**
 * Auto Settlement Service
 * 
 * Automatically settles completed competitive games on-chain using the relayer wallet.
 * This provides a gasless UX where players receive their winnings automatically.
 * 
 * Features:
 * - Automatic settlement after game completion
 * - Relayer pays gas fees (not the players)
 * - Fallback to manual settlement if auto settlement fails
 * - EIP-712 signature generation and verification
 */

import { ethers } from 'ethers';
import { CheckersEscrowV4Helper, GameOutcome } from '../utils/contractHelpers';
import { GameResultSigner } from './GameResultSigner';
import { createLogger } from '../utils/logger';

const logger = createLogger('AutoSettlement');

export class AutoSettlementService {
    private contractHelper: CheckersEscrowV4Helper | null = null;
    private gameSigner: GameResultSigner | null = null;
    private enabled: boolean;
    private relayerAddress: string | null = null;
    private initializationPromise: Promise<void> | null = null;

    constructor() {
        // Check if automatic payout is enabled via environment variable
        // Accept both AUTOMATIC_PAYOUT (canonical) and ENABLE_GASLESS_SETTLEMENT (legacy alias)
        this.enabled = (process.env.AUTOMATIC_PAYOUT ?? process.env.ENABLE_GASLESS_SETTLEMENT) === 'true';

        if (this.enabled) {
            this.initializationPromise = this.initializeServices();
        } else {
            logger.info('Automatic payout is DISABLED. Set AUTOMATIC_PAYOUT=true to enable.');
        }
    }

    /**
     * Initialize the contract helper and game signer
     */
    private async initializeServices() {
        try {
            // Accept both CONTRACT_ADDRESS (canonical) or CHECKERS_ESCROW_ADDRESS (legacy)
            const contractAddress = process.env.CONTRACT_ADDRESS || process.env.CHECKERS_ESCROW_ADDRESS;
            const rpcUrl = process.env.RPC_URL;
            const relayerPrivateKey = process.env.RELAYER_PRIVATE_KEY;
            // Accept SIGNER_PRIVATE_KEY (canonical) or PRIVATE_KEY (legacy alias)
            const signerPrivateKey = process.env.SIGNER_PRIVATE_KEY || process.env.PRIVATE_KEY;

            // Validate required environment variables
            if (!contractAddress) {
                logger.error('CONTRACT_ADDRESS (or CHECKERS_ESCROW_ADDRESS) not set - auto settlement disabled');
                this.enabled = false;
                return;
            }

            if (!rpcUrl) {
                logger.error('RPC_URL not set - auto settlement disabled');
                this.enabled = false;
                return;
            }

            if (!relayerPrivateKey) {
                logger.error('RELAYER_PRIVATE_KEY not set - auto settlement disabled');
                this.enabled = false;
                return;
            }

            if (!signerPrivateKey) {
                logger.error('SIGNER_PRIVATE_KEY (or PRIVATE_KEY) not set - auto settlement disabled');
                this.enabled = false;
                return;
            }

            // Initialize provider and relayer wallet
            const provider = new ethers.JsonRpcProvider(rpcUrl);
            const relayerWallet = new ethers.Wallet(relayerPrivateKey, provider);
            this.relayerAddress = relayerWallet.address;

            // Check relayer balance
            const balance = await provider.getBalance(relayerWallet.address);
            const balanceInEth = ethers.formatEther(balance);
            
            if (parseFloat(balanceInEth) < 0.01) {
                logger.warn('⚠️ Relayer wallet balance is low!', {
                    address: relayerWallet.address,
                    balance: balanceInEth + ' ETH',
                });
            } else {
                logger.info('✅ Relayer wallet funded', {
                    address: relayerWallet.address,
                    balance: balanceInEth + ' ETH',
                });
            }

            // Initialize contract helper with relayer signer
            this.contractHelper = new CheckersEscrowV4Helper(
                contractAddress,
                provider,
                relayerWallet
            );

            // Initialize game result signer
            const chainId = parseInt(process.env.CHAIN_ID || '84532'); // Base Sepolia default
            const signatureValidityMinutes = parseInt(process.env.SIGNATURE_VALIDITY_MINUTES || '30');

            try {
                this.gameSigner = new GameResultSigner({
                    chainId,
                    contractAddress,
                    signerPrivateKey,
                    signatureValidityMinutes,
                    redisUrl: process.env.REDIS_URL,
                });
            } catch (signerError) {
                const msg = signerError instanceof Error ? signerError.message : 'Unknown error';
                logger.error('❌ GameResultSigner init failed — check SIGNER_PRIVATE_KEY format', { error: msg });
                this.enabled = false;
                return;
            }

            await this.gameSigner.connect();

            // Verify relayer and signer have required roles on the contract
            try {
                const relayerRole = await this.contractHelper.getRelayerRole();
                const signerRole = await this.contractHelper.getGameSignerRole();
                const signerAddress = this.gameSigner.getSignerAddress();

                const hasRelayerRole = await this.contractHelper.hasRole(relayerRole, relayerWallet.address);
                const hasSignerRole = await this.contractHelper.hasRole(signerRole, signerAddress);

                if (!hasRelayerRole) {
                    logger.error('🚨 CRITICAL: Relayer wallet does NOT have RELAYER_ROLE on contract', {
                        relayerAddress: relayerWallet.address,
                        contractAddress,
                    });
                }
                if (!hasSignerRole) {
                    logger.error('🚨 CRITICAL: Game signer wallet does NOT have GAME_SIGNER_ROLE on contract', {
                        signerAddress,
                        contractAddress,
                    });
                }

                logger.info('🔐 Role verification complete', {
                    relayerAddress: relayerWallet.address,
                    hasRelayerRole,
                    signerAddress,
                    hasSignerRole,
                });
            } catch (roleError) {
                logger.error('⚠️ Failed to verify roles on contract — settlement may fail', {
                    error: roleError instanceof Error ? roleError.message : 'Unknown error',
                });
            }

            logger.info('✅ Auto settlement service initialized successfully', {
                relayerAddress: relayerWallet.address,
                contractAddress,
                chainId,
            });
        } catch (error) {
            logger.error('❌ Failed to initialize auto settlement service', {
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            this.enabled = false;
        }
    }

    /**
     * Automatically settle a game on-chain using the relayer wallet
     * 
     * @param contractGameId - The on-chain game ID
     * @param outcome - The game outcome: 'host', 'opponent', or 'draw'
     * @returns Settlement result with success status and transaction hash
     */
    async settleGameAutomatically(
        contractGameId: string,
        outcome: 'host' | 'opponent' | 'draw'
    ): Promise<{ success: boolean; txHash?: string; error?: string }> {
        // Wait for async initialization to complete (constructor can't await)
        if (this.initializationPromise) {
            await this.initializationPromise;
            this.initializationPromise = null;
        }

        // Check if auto settlement is enabled
        if (!this.enabled) {
            logger.debug('Auto settlement disabled, skipping', { contractGameId });
            return { 
                success: false, 
                error: 'Automatic payout is disabled' 
            };
        }

        // Check if services are initialized
        if (!this.contractHelper || !this.gameSigner) {
            logger.error('Auto settlement not initialized', { contractGameId });
            return { 
                success: false, 
                error: 'Auto settlement service not initialized' 
            };
        }

        try {
            logger.info('🚀 Starting automatic settlement', {
                contractGameId,
                outcome,
                relayerAddress: this.relayerAddress,
            });

            // Step 1: Generate EIP-712 signature
            const signedResult = await this.gameSigner.signGameResult(
                BigInt(contractGameId),
                outcome === 'host' ? 1 : outcome === 'opponent' ? 2 : 3
            );

            logger.debug('✅ Generated EIP-712 signature', {
                contractGameId,
                deadline: new Date(parseInt(signedResult.deadline) * 1000).toISOString(),
            });

            // Step 2: Map outcome to contract enum
            let outcomeEnum: GameOutcome;
            switch (outcome) {
                case 'host':
                    outcomeEnum = GameOutcome.HOST_WINS;
                    break;
                case 'opponent':
                    outcomeEnum = GameOutcome.OPPONENT_WINS;
                    break;
                case 'draw':
                    outcomeEnum = GameOutcome.DRAW;
                    break;
                default:
                    throw new Error(`Invalid outcome: ${outcome}`);
            }

            // Step 3: Simulate settlement to catch reverts before spending gas
            logger.info('🔮 Simulating settlement transaction...', {
                contractGameId,
                outcome: outcomeEnum,
            });
            await this.contractHelper.simulateSettleGame(
                contractGameId,
                outcomeEnum,
                signedResult.deadline,
                signedResult.signature
            );

            // Step 4: Call settleGame on contract (relayer pays gas)
            logger.info('📡 Submitting settlement transaction to blockchain...', {
                contractGameId,
                outcome: outcomeEnum,
            });

            const receipt = await this.contractHelper.settleGame(
                contractGameId,
                outcomeEnum,
                signedResult.deadline,
                signedResult.signature
            );

            if (!receipt || !receipt.hash) {
                throw new Error('Transaction receipt is missing hash');
            }

            logger.info('✅ Automatic settlement successful!', {
                contractGameId,
                txHash: receipt.hash,
                blockNumber: receipt.blockNumber,
                gasUsed: receipt.gasUsed?.toString(),
            });

            return {
                success: true,
                txHash: receipt.hash,
            };

        } catch (error) {
            const anyError = error as any;
            const errorMessage = anyError instanceof Error ? anyError.message : 'Unknown error';
            const revertName = anyError?.revert?.name as string | undefined;
            const revertArgs = anyError?.revert?.args as any[] | undefined;

            logger.error('❌ Automatic settlement failed', {
                contractGameId,
                outcome,
                error: errorMessage,
                revertName,
                revertArgs,
                stack: anyError instanceof Error ? anyError.stack : undefined,
            });

            // Map known custom errors to user-friendly messages
            let userFriendlyError = errorMessage;

            if (anyError?.code === 'CALL_EXCEPTION' && revertName) {
                switch (revertName) {
                    case 'Unauthorized':
                        userFriendlyError = 'Relayer is not authorized to settle this game. Please contact support.';
                        break;
                    case 'GameNotPlaying':
                        userFriendlyError = 'Game is not in a valid state for settlement (already settled or not started).';
                        break;
                    case 'InvalidSignature':
                        userFriendlyError = 'Invalid signature — signer may not have GAME_SIGNER_ROLE or data mismatch. Please try manual settlement.';
                        break;
                    case 'SignatureExpired':
                        userFriendlyError = 'Signature expired — please try manual settlement.';
                        break;
                    case 'DeadlineTooShort':
                        userFriendlyError = 'Signature validity too short — please try manual settlement.';
                        break;
                    case 'InvalidOutcome':
                        userFriendlyError = 'Invalid game outcome provided.';
                        break;
                    case 'AccessControlUnauthorizedAccount':
                        userFriendlyError = 'Relayer or signer missing required role on contract. Please contact support.';
                        break;
                    default:
                        userFriendlyError = `Contract error: ${revertName}. Please try manual settlement.`;
                        break;
                }
            } else if (errorMessage.includes('insufficient funds')) {
                userFriendlyError = 'Relayer wallet has insufficient funds for gas';
            } else if (errorMessage.includes('timeout') || errorMessage.includes('network')) {
                userFriendlyError = 'Network timeout — please try manual settlement';
            } else if (anyError?.code === 'CALL_EXCEPTION') {
                userFriendlyError = 'Contract call reverted. Please try manual settlement.';
            }

            return {
                success: false,
                error: userFriendlyError,
            };
        }
    }

    /**
     * Refund a cancelled game on-chain by calling cancelGame via the relayer.
     * Used when a matchmaking-timeout game had funds locked on-chain (PENDING state).
     * The relayer wallet must be authorized to call cancelGame on the contract.
     */
    async refundCancelledGame(
        contractGameId: string
    ): Promise<{ success: boolean; txHash?: string; error?: string }> {
        if (this.initializationPromise) {
            await this.initializationPromise;
            this.initializationPromise = null;
        }

        if (!this.enabled) {
            logger.debug('Auto-refund disabled, skipping', { contractGameId });
            return { success: false, error: 'Automatic payout is disabled' };
        }

        if (!this.contractHelper) {
            logger.error('Auto-refund not initialized', { contractGameId });
            return { success: false, error: 'Auto settlement service not initialized' };
        }

        try {
            logger.info('🚀 Refunding cancelled game on-chain', {
                contractGameId,
                relayerAddress: this.relayerAddress,
            });

            const receipt = await this.contractHelper.cancelGame(contractGameId);

            if (!receipt?.hash) {
                throw new Error('Transaction receipt is missing hash');
            }

            logger.info('✅ On-chain refund successful', {
                contractGameId,
                txHash: receipt.hash,
                blockNumber: receipt.blockNumber,
            });

            return { success: true, txHash: receipt.hash };
        } catch (error) {
            const anyError = error as any;
            const msg = anyError instanceof Error ? anyError.message : 'Unknown error';
            const revertName = anyError?.revert?.name as string | undefined;
            logger.error('❌ On-chain refund failed', {
                contractGameId,
                error: msg,
                revertName,
                stack: anyError instanceof Error ? anyError.stack : undefined,
            });
            const userMsg = revertName ? `Contract error: ${revertName}` : msg;
            return { success: false, error: userMsg };
        }
    }

    /**
     * Check if automatic settlement is enabled
     */
    isEnabled(): boolean {
        if (!this.enabled) {
            logger.warn('Auto-settlement check: disabled via AUTOMATIC_PAYOUT env var');
            return false;
        }
        if (this.contractHelper === null) {
            logger.warn('Auto-settlement check: contractHelper not initialized (check CONTRACT_ADDRESS, RPC_URL, RELAYER_PRIVATE_KEY)');
            return false;
        }
        if (this.gameSigner === null) {
            logger.warn('Auto-settlement check: gameSigner not initialized (check SIGNER_PRIVATE_KEY format)');
            return false;
        }
        return true;
    }

    /**
     * Get diagnostics for debugging (DO NOT expose in production logs)
     */
    getDiagnostics(): { isEnabled: boolean; hasContractHelper: boolean; hasGameSigner: boolean; relayerAddress: string | null } {
        return {
            isEnabled: this.enabled,
            hasContractHelper: this.contractHelper !== null,
            hasGameSigner: this.gameSigner !== null,
            relayerAddress: this.relayerAddress,
        };
    }

    /**
     * Get relayer wallet address
     */
    getRelayerAddress(): string | null {
        return this.relayerAddress;
    }
}

// Singleton instance - initialized once when backend starts
export const autoSettlementService = new AutoSettlementService();
