/**
 * Automatic settlement service for PokerEscrowV1.
 *
 * Calls PokerEscrowV1.settleGame(gameId, recipients[], amounts[], deadline, signature)
 * via a relayer wallet so players receive winnings gaslessly.
 */

import { ethers } from 'ethers';
import { createLogger } from '../utils/logger';
import { POKER_ESCROW_V1_ABI } from '@playmate/shared-types';
import { PokerGameResultSigner } from './PokerGameResultSigner';
import { DEFAULT_CHAIN_ID } from '../config/constants';

const logger = createLogger('PokerAutoSettlement');

export interface PokerSettlementResult {
  success: boolean;
  txHash?: string;
  error?: string;
}

export class PokerAutoSettlementService {
  private contract: ethers.Contract | null = null;
  private signer: PokerGameResultSigner | null = null;
  private enabled: boolean;
  private initializationPromise: Promise<void> | null = null;

  constructor() {
    this.enabled = (process.env.AUTOMATIC_PAYOUT ?? process.env.ENABLE_GASLESS_SETTLEMENT) === 'true';

    if (this.enabled) {
      this.initializationPromise = this.initializeServices();
    } else {
      logger.info('Poker auto-settlement is DISABLED. Set AUTOMATIC_PAYOUT=true to enable.');
    }
  }

  private async initializeServices(): Promise<void> {
    try {
      const contractAddress = process.env.POKER_ESCROW_ADDRESS;
      const rpcUrl = process.env.RPC_URL;
      const relayerPrivateKey = process.env.RELAYER_PRIVATE_KEY;
      const signerPrivateKey = process.env.SIGNER_PRIVATE_KEY || process.env.PRIVATE_KEY;
      const chainId = parseInt(process.env.CHAIN_ID || String(DEFAULT_CHAIN_ID));

      if (!contractAddress) {
        logger.warn('POKER_ESCROW_ADDRESS not set — poker auto-settlement disabled');
        this.enabled = false;
        return;
      }
      if (!rpcUrl || !relayerPrivateKey || !signerPrivateKey) {
        logger.warn('RPC_URL / RELAYER_PRIVATE_KEY / SIGNER_PRIVATE_KEY missing — poker auto-settlement disabled');
        this.enabled = false;
        return;
      }

      const provider = new ethers.JsonRpcProvider(rpcUrl);
      const relayerWallet = new ethers.Wallet(relayerPrivateKey, provider);

      this.contract = new ethers.Contract(contractAddress, POKER_ESCROW_V1_ABI, relayerWallet);

      this.signer = new PokerGameResultSigner({
        chainId,
        contractAddress,
        signerPrivateKey,
      });

      logger.info('PokerAutoSettlementService initialized', {
        relayer: relayerWallet.address,
        signer:  this.signer.getSignerAddress(),
        contract: contractAddress,
      });
    } catch (err) {
      logger.error('Failed to initialize PokerAutoSettlementService', {
        error: err instanceof Error ? err.message : String(err),
      });
      this.enabled = false;
    }
  }

  /**
   * Settle a completed poker game on-chain.
   *
   * @param contractGameId On-chain game ID (string of uint256)
   * @param winners        Array of { walletAddress, grossAmount } — must sum to totalPot
   */
  async settlePokerGameAutomatically(
    contractGameId: string,
    winners: { walletAddress: string; grossAmount: bigint }[]
  ): Promise<PokerSettlementResult> {
    if (!this.enabled) {
      return { success: false, error: 'Poker auto-settlement is disabled' };
    }

    if (this.initializationPromise) {
      await this.initializationPromise;
    }

    if (!this.contract || !this.signer) {
      return { success: false, error: 'Poker auto-settlement not initialized' };
    }

    try {
      const gameId = BigInt(contractGameId);
      const recipients = winners.map(w => w.walletAddress);
      const amounts    = winners.map(w => w.grossAmount);

      const signed = await this.signer.signPokerResult(gameId, recipients, amounts);

      logger.info('Submitting poker settlement tx', {
        gameId: contractGameId,
        recipients,
        amounts: amounts.map(a => a.toString()),
        deadline: signed.deadline,
      });

      const tx = await this.contract.settleGame(
        gameId,
        recipients,
        amounts,
        BigInt(signed.deadline),
        signed.signature
      );

      const receipt = await tx.wait();

      logger.info('Poker settlement confirmed', {
        gameId: contractGameId,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
      });

      return { success: true, txHash: receipt.hash };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error('Poker settlement failed', { gameId: contractGameId, error });
      return { success: false, error };
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}

export const pokerAutoSettlementService = new PokerAutoSettlementService();
