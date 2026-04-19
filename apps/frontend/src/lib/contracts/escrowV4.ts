/**
 * CheckersEscrowV4 Contract ABI (Nonce-Based Game IDs)
 * Deployed on Base Sepolia: 0x43a7feb2cfa522000228374cad606b5673C4dAF1
 *
 * KEY CHANGES IN V4 (Nonce-Based):
 * - createGame() now auto-generates game IDs using global nonce
 * - createGame() returns the generated game ID
 * - No more GameAlreadyExists errors due to collision-free IDs
 */

import { GameState, GameOutcome } from '@playmate/shared-types';

// Re-export so existing consumers keep their import paths working.
export { GameState, GameOutcome };

export const CHECKERS_ESCROW_V4_ABI = [
    // ═══════════════════════════════════════════════════════════════════════════
    // STATE-CHANGING FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    {
        type: 'function',
        name: 'createGame',
        stateMutability: 'nonpayable',
        inputs: [
            { name: '_token', type: 'address' },
            { name: '_amount', type: 'uint256' },
            { name: '_allowedOpponent', type: 'address' },
        ],
        outputs: [{ name: 'gameId', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'joinGame',
        stateMutability: 'nonpayable',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [],
    },
    {
        type: 'function',
        name: 'cancelGame',
        stateMutability: 'nonpayable',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [],
    },
    {
        type: 'function',
        name: 'settleGame',
        stateMutability: 'nonpayable',
        inputs: [
            { name: '_gameId', type: 'uint256' },
            { name: '_outcome', type: 'uint8' },
            { name: '_deadline', type: 'uint256' },
            { name: '_signature', type: 'bytes' },
        ],
        outputs: [],
    },
    {
        type: 'function',
        name: 'claimTimeout',
        stateMutability: 'nonpayable',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [],
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    {
        type: 'function',
        name: 'gameNonce',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'games',
        stateMutability: 'view',
        inputs: [{ name: '', type: 'uint256' }],
        outputs: [
            { name: 'gameId', type: 'uint96' },
            { name: 'stakeAmount', type: 'uint96' },
            { name: 'startTime', type: 'uint32' },
            { name: 'state', type: 'uint8' },
            { name: 'host', type: 'address' },
            { name: 'opponent', type: 'address' },
            { name: 'token', type: 'address' },
            { name: 'allowedOpponent', type: 'address' },
        ],
    },
    {
        type: 'function',
        name: 'isPrivateGame',
        stateMutability: 'view',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        type: 'function',
        name: 'canJoinGame',
        stateMutability: 'view',
        inputs: [
            { name: '_gameId', type: 'uint256' },
            { name: '_opponent', type: 'address' },
        ],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        type: 'function',
        name: 'canTimeout',
        stateMutability: 'view',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        type: 'function',
        name: 'timeUntilTimeout',
        stateMutability: 'view',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'getGame',
        stateMutability: 'view',
        inputs: [{ name: '_gameId', type: 'uint256' }],
        outputs: [
            {
                name: '',
                type: 'tuple',
                components: [
                    { name: 'gameId', type: 'uint96' },
                    { name: 'stakeAmount', type: 'uint96' },
                    { name: 'startTime', type: 'uint32' },
                    { name: 'state', type: 'uint8' },
                    { name: 'host', type: 'address' },
                    { name: 'opponent', type: 'address' },
                    { name: 'token', type: 'address' },
                    { name: 'allowedOpponent', type: 'address' },
                ],
            },
        ],
    },

    // ═══════════════════════════════════════════════════════════════════════════
    // EVENTS
    // ═══════════════════════════════════════════════════════════════════════════

    {
        type: 'event',
        name: 'GameCreated',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'host', type: 'address', indexed: true },
            { name: 'token', type: 'address', indexed: true },
            { name: 'amount', type: 'uint256', indexed: false },
            { name: 'allowedOpponent', type: 'address', indexed: false },
            { name: 'isPrivate', type: 'bool', indexed: false },
        ],
    },
    {
        type: 'event',
        name: 'GameJoined',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'opponent', type: 'address', indexed: true },
            { name: 'startTime', type: 'uint256', indexed: false },
        ],
    },
    {
        type: 'event',
        name: 'GameCancelled',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'host', type: 'address', indexed: true },
        ],
    },
    {
        type: 'event',
        name: 'GameSettled',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'winner', type: 'address', indexed: true },
            { name: 'payout', type: 'uint256', indexed: false },
            { name: 'fee', type: 'uint256', indexed: false },
        ],
    },
    {
        type: 'event',
        name: 'GameDraw',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'playerA', type: 'address', indexed: true },
            { name: 'playerB', type: 'address', indexed: true },
            { name: 'refundPerPlayer', type: 'uint256', indexed: false },
            { name: 'totalFee', type: 'uint256', indexed: false },
        ],
    },
    {
        type: 'event',
        name: 'GameTimedOut',
        inputs: [
            { name: 'gameId', type: 'uint256', indexed: true },
            { name: 'claimant', type: 'address', indexed: true },
            { name: 'refundPerPlayer', type: 'uint256', indexed: false },
            { name: 'totalFee', type: 'uint256', indexed: false },
        ],
    },
] as const;

// Contract address by chain
export const ESCROW_CONTRACT_ADDRESSES = {
    // Base Sepolia (testnet) - V4 with nonce-based game IDs
    84532: '0x43a7feb2cfa522000228374cad606b5673C4dAF1',
    // Base Mainnet (to be deployed)
    8453: '0x0000000000000000000000000000000000000000', // TODO: Update after mainnet deployment
} as const;

// Type definitions
export interface ContractGame {
    gameId: bigint;
    stakeAmount: bigint;
    startTime: number;
    state: GameState;
    host: `0x${string}`;
    opponent: `0x${string}`;
    token: `0x${string}`;
    allowedOpponent: `0x${string}`;
}

export interface SignedGameResult {
    gameId: string;
    outcome: 'host' | 'opponent' | 'draw';
    deadline: string;
    deadlineDate: string;
    signature: `0x${string}`;
    signer: `0x${string}`;
}
