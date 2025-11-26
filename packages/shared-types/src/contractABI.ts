/**
 * CheckersEscrowV4 Contract ABI (Shared)
 * Used by both backend and frontend
 */

export const CHECKERS_ESCROW_V4_ABI = [
  // Game state view function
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
] as const;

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
