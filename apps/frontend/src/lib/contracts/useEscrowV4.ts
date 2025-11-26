/**
 * Wagmi hooks for CheckersEscrowV4 contract interaction
 */

import {
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useChainId,
} from "wagmi";
import {
  CHECKERS_ESCROW_V4_ABI,
  ESCROW_CONTRACT_ADDRESSES,
  type ContractGame,
} from "./escrowV4";
import { parseUnits } from "viem";

/**
 * Get the escrow contract address for the current chain
 */
export function useEscrowAddress() {
  const chainId = useChainId();
  return (
    ESCROW_CONTRACT_ADDRESSES[
      chainId as keyof typeof ESCROW_CONTRACT_ADDRESSES
    ] || ESCROW_CONTRACT_ADDRESSES[84532]
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// READ HOOKS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get game details from contract
 */
export function useGameDetails(gameId: bigint | undefined) {
  const address = useEscrowAddress();

  return useReadContract({
    address: address as `0x${string}`,
    abi: CHECKERS_ESCROW_V4_ABI,
    functionName: "getGame",
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

/**
 * Check if a game is private
 */
export function useIsPrivateGame(gameId: bigint | undefined) {
  const address = useEscrowAddress();

  return useReadContract({
    address: address as `0x${string}`,
    abi: CHECKERS_ESCROW_V4_ABI,
    functionName: "isPrivateGame",
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

/**
 * Check if an address can join a game
 */
export function useCanJoinGame(
  gameId: bigint | undefined,
  playerAddress: `0x${string}` | undefined,
) {
  const address = useEscrowAddress();

  return useReadContract({
    address: address as `0x${string}`,
    abi: CHECKERS_ESCROW_V4_ABI,
    functionName: "canJoinGame",
    args:
      gameId !== undefined && playerAddress
        ? [gameId, playerAddress]
        : undefined,
    query: {
      enabled: gameId !== undefined && !!playerAddress,
    },
  });
}

/**
 * Check if a game can be timed out
 */
export function useCanTimeout(gameId: bigint | undefined) {
  const address = useEscrowAddress();

  return useReadContract({
    address: address as `0x${string}`,
    abi: CHECKERS_ESCROW_V4_ABI,
    functionName: "canTimeout",
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

/**
 * Get time until timeout is available (in seconds)
 */
export function useTimeUntilTimeout(gameId: bigint | undefined) {
  const address = useEscrowAddress();

  return useReadContract({
    address: address as `0x${string}`,
    abi: CHECKERS_ESCROW_V4_ABI,
    functionName: "timeUntilTimeout",
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
      refetchInterval: 30000, // Refetch every 30 seconds
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// WRITE HOOKS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Hook for creating a game
 *
 * @example
 * const { writeContract, isPending } = useCreateGame();
 *
 * // Create public game
 * writeContract({
 *   gameId: 12345n,
 *   tokenAddress: '0x...',
 *   amount: parseUnits('10', 6), // 10 USDC
 *   allowedOpponent: '0x0000000000000000000000000000000000000000', // Public
 * });
 *
 * // Create private game
 * writeContract({
 *   gameId: 12345n,
 *   tokenAddress: '0x...',
 *   amount: parseUnits('10', 6),
 *   allowedOpponent: '0x123...', // Specific opponent
 * });
 */
export function useCreateGame() {
  const address = useEscrowAddress();
  const { writeContract, data: hash, ...rest } = useWriteContract();

  const createGame = ({
    gameId,
    tokenAddress,
    amount,
    allowedOpponent,
  }: {
    gameId: bigint;
    tokenAddress: `0x${string}`;
    amount: bigint;
    allowedOpponent: `0x${string}`;
  }) => {
    writeContract({
      address: address as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "createGame",
      args: [gameId, tokenAddress, amount, allowedOpponent],
    });
  };

  return {
    createGame,
    writeContract,
    hash,
    ...rest,
  };
}

/**
 * Hook for joining a game
 */
export function useJoinGame() {
  const address = useEscrowAddress();
  const { writeContract, data: hash, ...rest } = useWriteContract();

  const joinGame = (gameId: bigint) => {
    writeContract({
      address: address as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "joinGame",
      args: [gameId],
    });
  };

  return {
    joinGame,
    writeContract,
    hash,
    ...rest,
  };
}

/**
 * Hook for canceling a game
 */
export function useCancelGame() {
  const address = useEscrowAddress();
  const { writeContract, data: hash, ...rest } = useWriteContract();

  const cancelGame = (gameId: bigint) => {
    writeContract({
      address: address as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "cancelGame",
      args: [gameId],
    });
  };

  return {
    cancelGame,
    writeContract,
    hash,
    ...rest,
  };
}

/**
 * Hook for settling a game with EIP-712 signature
 *
 * @example
 * const { settleGame, isPending } = useSettleGame();
 *
 * // Get signature from backend first
 * const response = await fetch(`/api/games/${gameId}/sign-result`, {
 *   method: 'POST',
 *   body: JSON.stringify({ outcome: 'host' }),
 * });
 * const { deadline, signature } = await response.json();
 *
 * // Then settle on-chain
 * settleGame({
 *   gameId: 12345n,
 *   outcome: 1, // HOST_WINS
 *   deadline: BigInt(deadline),
 *   signature: signature as `0x${string}`,
 * });
 */
export function useSettleGame() {
  const address = useEscrowAddress();
  const { writeContract, data: hash, ...rest } = useWriteContract();

  const settleGame = ({
    gameId,
    outcome,
    deadline,
    signature,
  }: {
    gameId: bigint;
    outcome: number; // 1=Host, 2=Opponent, 3=Draw
    deadline: bigint;
    signature: `0x${string}`;
  }) => {
    writeContract({
      address: address as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "settleGame",
      args: [gameId, outcome, deadline, signature],
    });
  };

  return {
    settleGame,
    writeContract,
    hash,
    ...rest,
  };
}

/**
 * Hook for claiming timeout
 */
export function useClaimTimeout() {
  const address = useEscrowAddress();
  const { writeContract, data: hash, ...rest } = useWriteContract();

  const claimTimeout = (gameId: bigint) => {
    writeContract({
      address: address as `0x${string}`,
      abi: CHECKERS_ESCROW_V4_ABI,
      functionName: "claimTimeout",
      args: [gameId],
    });
  };

  return {
    claimTimeout,
    writeContract,
    hash,
    ...rest,
  };
}

/**
 * Hook to wait for transaction confirmation
 * Use this after write operations to wait for confirmation
 *
 * @example
 * const { settleGame, hash } = useSettleGame();
 * const { isLoading, isSuccess } = useTransactionConfirmation(hash);
 */
export function useTransactionConfirmation(hash: `0x${string}` | undefined) {
  return useWaitForTransactionReceipt({
    hash,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Parse USDC amount to wei (6 decimals)
 */
export function parseUSDC(amount: string | number): bigint {
  return parseUnits(amount.toString(), 6);
}

/**
 * Format USDC wei to human-readable amount
 */
export function formatUSDC(wei: bigint): string {
  return (Number(wei) / 1_000_000).toFixed(2);
}

/**
 * Zero address constant for public games
 */
export const ZERO_ADDRESS =
  "0x0000000000000000000000000000000000000000" as const;
