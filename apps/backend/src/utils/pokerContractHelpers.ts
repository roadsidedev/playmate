/**
 * @fileoverview Contract interaction utilities for PokerEscrowV1
 * @module PokerContractHelpers
 *
 * Provides type-safe utilities for interacting with the PokerEscrowV1 smart contract
 * including table reads, player verification, and on-chain state checks.
 *
 * @requires ethers ^6.x
 */

import { ethers } from 'ethers';
import { createLogger } from './logger';
import { POKER_ESCROW_V1_ABI } from '@playmate/shared-types';

const logger = createLogger('PokerContractHelpers');

export enum PokerVariant {
  TEXAS_HOLDEM = 0,
  OMAHA = 1,
  SEVEN_CARD_STUD = 2,
}

export enum PokerGameState {
  NON_EXISTENT = 0,
  WAITING = 1,
  ACTIVE = 2,
  COMPLETED = 3,
  CANCELLED = 4,
}

export interface PokerContractGame {
  gameId: bigint;
  buyInAmount: bigint;
  startTime: number;
  maxPlayers: number;
  playerCount: number;
  variant: PokerVariant;
  state: PokerGameState;
  token: string;
  host: string;
}

export interface TableCreatedEvent {
  gameId: bigint;
  host: string;
  maxPlayers: number;
  variant: PokerVariant;
  token: string;
  buyIn: bigint;
}

export interface PlayerJoinedEvent {
  gameId: bigint;
  player: string;
  seatIndex: number;
}

export interface TableSettledEvent {
  gameId: bigint;
  recipients: string[];
  amounts: bigint[];
  fee: bigint;
}

export class PokerEscrowV1Helper {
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
      POKER_ESCROW_V1_ABI,
      signer || provider
    );

    logger.info('PokerEscrowV1Helper initialized', {
      contractAddress,
      hasSigner: !!signer,
    });
  }

  async getGame(gameId: string | number | bigint): Promise<PokerContractGame> {
    try {
      const game = await this.contract.getGame(gameId);

      return {
        gameId: game.gameId,
        buyInAmount: game.buyInAmount,
        startTime: Number(game.startTime),
        maxPlayers: Number(game.maxPlayers),
        playerCount: Number(game.playerCount),
        variant: Number(game.variant) as PokerVariant,
        state: Number(game.state) as PokerGameState,
        token: game.token,
        host: game.host,
      };
    } catch (error) {
      logger.error('Failed to get poker game', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async getPlayers(gameId: string | number | bigint): Promise<string[]> {
    try {
      const players = await this.contract.getPlayers(gameId);
      return players.map((p: string) => p.toLowerCase());
    } catch (error) {
      logger.error('Failed to get poker players', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async getTotalPot(gameId: string | number | bigint): Promise<bigint> {
    try {
      return await this.contract.getTotalPot(gameId);
    } catch (error) {
      logger.error('Failed to get total pot', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async isPlayerInGame(gameId: string | number | bigint, player: string): Promise<boolean> {
    try {
      return await this.contract.isPlayerInGame(gameId, player);
    } catch (error) {
      logger.error('Failed to check player in game', {
        gameId: gameId.toString(),
        player,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async canTimeout(gameId: string | number | bigint): Promise<boolean> {
    try {
      return await this.contract.canTimeout(gameId);
    } catch (error) {
      logger.error('Failed to check timeout availability', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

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
   * Start a poker game on-chain (WAITING → ACTIVE).
   * Only the host or a relayer can call this.
   */
  async startGame(
    gameId: string | number | bigint
  ): Promise<ethers.ContractTransactionReceipt | null> {
    if (!this.signer) {
      throw new Error('Signer required for startGame operation');
    }

    try {
      logger.info('Starting poker game on-chain', {
        gameId: gameId.toString(),
      });

      const tx = await this.contract.startGame(gameId);
      const receipt = await tx.wait();

      logger.info('Poker game started on-chain', {
        gameId: gameId.toString(),
        txHash: receipt!.hash,
        blockNumber: receipt!.blockNumber,
      });

      return receipt;
    } catch (error) {
      logger.error('Failed to start poker game on-chain', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Cancel a WAITING poker table on-chain.
   * Only the host or admin can call this.
   */
  async cancelTable(
    gameId: string | number | bigint
  ): Promise<ethers.ContractTransactionReceipt | null> {
    if (!this.signer) {
      throw new Error('Signer required for cancelTable operation');
    }

    try {
      const tx = await this.contract.cancelTable(gameId);
      const receipt = await tx.wait();

      logger.info('Poker table cancelled on-chain', {
        gameId: gameId.toString(),
        txHash: receipt!.hash,
      });

      return receipt;
    } catch (error) {
      logger.error('Failed to cancel poker table on-chain', {
        gameId: gameId.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // EVENT LISTENERS
  // ═══════════════════════════════════════════════════════════════════════════

  onTableCreated(callback: (event: TableCreatedEvent) => void): void {
    this.contract.on('TableCreated', (gameId, host, maxPlayers, variant, token, buyIn) => {
      callback({
        gameId,
        host,
        maxPlayers: Number(maxPlayers),
        variant: Number(variant) as PokerVariant,
        token,
        buyIn,
      });
    });
  }

  onPlayerJoined(callback: (event: PlayerJoinedEvent) => void): void {
    this.contract.on('PlayerJoined', (gameId, player, seatIndex) => {
      callback({
        gameId,
        player: player.toLowerCase(),
        seatIndex: Number(seatIndex),
      });
    });
  }

  onTableSettled(callback: (event: TableSettledEvent) => void): void {
    this.contract.on('TableSettled', (gameId, recipients, amounts, fee) => {
      callback({
        gameId,
        recipients: recipients.map((r: string) => r.toLowerCase()),
        amounts,
        fee,
      });
    });
  }

  removeAllListeners(): void {
    this.contract.removeAllListeners();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // UTILITY
  // ═══════════════════════════════════════════════════════════════════════════

  getContractAddress(): string {
    return this.contract.target as string;
  }

  async getSignerAddress(): Promise<string | null> {
    if (!this.signer) return null;
    return await this.signer.getAddress();
  }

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
}

export function createPokerEscrowHelperFromEnv(): PokerEscrowV1Helper {
  const contractAddress = process.env.POKER_ESCROW_ADDRESS;
  const rpcUrl = process.env.RPC_URL;
  const relayerPrivateKey = process.env.RELAYER_PRIVATE_KEY;

  if (!contractAddress) {
    throw new Error('POKER_ESCROW_ADDRESS environment variable is required');
  }
  if (!rpcUrl) {
    throw new Error('RPC_URL environment variable is required');
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);

  let signer: ethers.Wallet | undefined;
  if (relayerPrivateKey) {
    signer = new ethers.Wallet(relayerPrivateKey, provider);
    logger.info('Poker relayer wallet configured', {
      address: signer.address,
    });
  }

  return new PokerEscrowV1Helper(contractAddress, provider, signer);
}