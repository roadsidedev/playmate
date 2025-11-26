/**
 * CheckersEscrowV4 Contract ABI
 * Deployed on Base Sepolia: 0xA58C61370e0f7c419379ac7C27554E1e4de3e940
 */

export const CHECKERS_ESCROW_V4_ABI = [
  // ═══════════════════════════════════════════════════════════════════════════
  // STATE-CHANGING FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  {
    type: "function",
    name: "createGame",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_gameId", type: "uint256" },
      { name: "_token", type: "address" },
      { name: "_amount", type: "uint256" },
      { name: "_allowedOpponent", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "joinGame",
    stateMutability: "nonpayable",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "cancelGame",
    stateMutability: "nonpayable",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "settleGame",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_gameId", type: "uint256" },
      { name: "_outcome", type: "uint8" },
      { name: "_deadline", type: "uint256" },
      { name: "_signature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "claimTimeout",
    stateMutability: "nonpayable",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [],
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  {
    type: "function",
    name: "games",
    stateMutability: "view",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [
      { name: "gameId", type: "uint96" },
      { name: "stakeAmount", type: "uint96" },
      { name: "startTime", type: "uint32" },
      { name: "state", type: "uint8" },
      { name: "host", type: "address" },
      { name: "opponent", type: "address" },
      { name: "token", type: "address" },
      { name: "allowedOpponent", type: "address" },
    ],
  },
  {
    type: "function",
    name: "isPrivateGame",
    stateMutability: "view",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "canJoinGame",
    stateMutability: "view",
    inputs: [
      { name: "_gameId", type: "uint256" },
      { name: "_opponent", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "canTimeout",
    stateMutability: "view",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "timeUntilTimeout",
    stateMutability: "view",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getGame",
    stateMutability: "view",
    inputs: [{ name: "_gameId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "gameId", type: "uint96" },
          { name: "stakeAmount", type: "uint96" },
          { name: "startTime", type: "uint32" },
          { name: "state", type: "uint8" },
          { name: "host", type: "address" },
          { name: "opponent", type: "address" },
          { name: "token", type: "address" },
          { name: "allowedOpponent", type: "address" },
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // EVENTS
  // ═══════════════════════════════════════════════════════════════════════════

  {
    type: "event",
    name: "GameCreated",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "host", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "allowedOpponent", type: "address", indexed: false },
      { name: "isPrivate", type: "bool", indexed: false },
    ],
  },
  {
    type: "event",
    name: "GameJoined",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "opponent", type: "address", indexed: true },
      { name: "startTime", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "GameCancelled",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "host", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "GameSettled",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "winner", type: "address", indexed: true },
      { name: "payout", type: "uint256", indexed: false },
      { name: "fee", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "GameDraw",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "playerA", type: "address", indexed: true },
      { name: "playerB", type: "address", indexed: true },
      { name: "refundPerPlayer", type: "uint256", indexed: false },
      { name: "totalFee", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "GameTimedOut",
    inputs: [
      { name: "gameId", type: "uint256", indexed: true },
      { name: "claimant", type: "address", indexed: true },
      { name: "refundPerPlayer", type: "uint256", indexed: false },
      { name: "totalFee", type: "uint256", indexed: false },
    ],
  },
] as const;

// Contract address by chain
export const ESCROW_CONTRACT_ADDRESSES = {
  // Base Sepolia (testnet)
  84532: "0xA58C61370e0f7c419379ac7C27554E1e4de3e940",
  // Base Mainnet (to be deployed)
  8453: "0x0000000000000000000000000000000000000000", // TODO: Update after mainnet deployment
} as const;

// Game state enum (matches contract)
export enum GameState {
  NON_EXISTENT = 0,
  PENDING = 1,
  PLAYING = 2,
  COMPLETED = 3,
  CANCELLED = 4,
}

// Game outcome enum (matches contract)
export enum GameOutcome {
  HOST_WINS = 1,
  OPPONENT_WINS = 2,
  DRAW = 3,
}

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
  outcome: "host" | "opponent" | "draw";
  deadline: string;
  deadlineDate: string;
  signature: `0x${string}`;
  signer: `0x${string}`;
}
