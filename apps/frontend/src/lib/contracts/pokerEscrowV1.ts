/**
 * PokerEscrowV1 Contract ABI and types
 * Multi-player escrow for peer-to-peer poker games (2-9 players)
 *
 * Lifecycle:
 *   createTable → joinTable (x N) → startGame → [play] → settleGame
 *   createTable → joinTable (x N) → cancelTable  (refund all)
 *   startGame → [24h timeout] → claimTimeout     (refund less fee)
 */

import { POKER_ESCROW_V1_ABI } from '@playmate/shared-types';

export { POKER_ESCROW_V1_ABI };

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

export const POKER_ESCROW_CONTRACT_ADDRESSES: Record<number, `0x${string}`> = {
  84532: '0xc120577031f8C6F986050263F56ab41aFA79E695',
  8453: '0x0000000000000000000000000000000000000000', // TODO: Update after mainnet deployment
} as const;

export const POKER_USDC_ADDRESS: Record<number, `0x${string}`> = {
  84532: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', // Base Sepolia USDC
  8453: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', // Base Mainnet USDC
} as const;

export interface PokerContractGame {
  gameId: bigint;
  buyInAmount: bigint;
  startTime: number;
  maxPlayers: number;
  playerCount: number;
  variant: PokerVariant;
  state: PokerGameState;
  token: `0x${string}`;
  host: `0x${string}`;
}

export interface TableCreatedEvent {
  gameId: bigint;
  host: `0x${string}`;
  maxPlayers: number;
  variant: PokerVariant;
  token: `0x${string}`;
  buyIn: bigint;
}

export interface PlayerJoinedEvent {
  gameId: bigint;
  player: `0x${string}`;
  seatIndex: number;
}

export interface TableSettledEvent {
  gameId: bigint;
  recipients: `0x${string}`[];
  amounts: bigint[];
  fee: bigint;
}

export interface TableCancelledEvent {
  gameId: bigint;
}

export interface RefundPendingEvent {
  gameId: bigint;
  player: `0x${string}`;
  amount: bigint;
}