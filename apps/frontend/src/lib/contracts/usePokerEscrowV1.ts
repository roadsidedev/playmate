/**
 * Wagmi hooks for PokerEscrowV1 contract interaction
 *
 * Table lifecycle:
 *   Host:   useCreateTable → usePokerGameNonce (get tableId from event)
 *   Player: useJoinTable   → listen PlayerJoined event
 *   Host:   useStartGame   → emits poker_table_started_on_chain
 *   End:    Auto-settled by backend relayer (settleGame)
 *   Cancel: useCancelTable (WAITING state only)
 *   Refund: useClaimRefund (after cancel/timeout)
 */

import {
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useChainId,
  useWatchContractEvent,
} from 'wagmi';
import {
  POKER_ESCROW_V1_ABI,
  POKER_ESCROW_CONTRACT_ADDRESSES,
  POKER_USDC_ADDRESS,
  PokerVariant,
  type PokerContractGame,
} from './pokerEscrowV1';
import { parseUnits } from 'viem';

export function usePokerEscrowAddress() {
  const chainId = useChainId();
  return (POKER_ESCROW_CONTRACT_ADDRESSES[chainId] ||
    POKER_ESCROW_CONTRACT_ADDRESSES[84532]) as `0x${string}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// READ HOOKS
// ═══════════════════════════════════════════════════════════════════════════

export function usePokerGameDetails(gameId: bigint | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'getGame',
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

export function usePokerPlayers(gameId: bigint | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'getPlayers',
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

export function usePokerTotalPot(gameId: bigint | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'getTotalPot',
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

export function usePokerGameNonce() {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'gameNonce',
  });
}

export function useIsPlayerInGame(gameId: bigint | undefined, player: `0x${string}` | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'isPlayerInGame',
    args: gameId !== undefined && player ? [gameId, player] : undefined,
    query: {
      enabled: gameId !== undefined && !!player,
    },
  });
}

export function useCanPokerTimeout(gameId: bigint | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'canTimeout',
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
    },
  });
}

export function useTimeUntilPokerTimeout(gameId: bigint | undefined) {
  const address = usePokerEscrowAddress();

  return useReadContract({
    address,
    abi: POKER_ESCROW_V1_ABI,
    functionName: 'timeUntilTimeout',
    args: gameId !== undefined ? [gameId] : undefined,
    query: {
      enabled: gameId !== undefined,
      refetchInterval: 30_000,
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// WRITE HOOKS
// ═══════════════════════════════════════════════════════════════════════════

export function useCreateTable() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const createTable = async ({
    buyIn,
    maxPlayers,
    variant,
    tokenAddress,
  }: {
    buyIn: bigint;
    maxPlayers: number;
    variant: PokerVariant;
    tokenAddress?: `0x${string}`;
  }) => {
    const token = tokenAddress || POKER_USDC_ADDRESS[84532];

    const txHash = await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'createTable',
      args: [token, buyIn, maxPlayers, variant],
    });

    return txHash;
  };

  return {
    createTable,
    writeContractAsync,
    hash,
    ...rest,
  };
}

export function useJoinTable() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const joinTable = async (gameId: bigint) => {
    return await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'joinTable',
      args: [gameId],
    });
  };

  return {
    joinTable,
    writeContractAsync,
    hash,
    ...rest,
  };
}

export function useStartGame() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const startGame = async (gameId: bigint) => {
    return await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'startGame',
      args: [gameId],
    });
  };

  return {
    startGame,
    writeContractAsync,
    hash,
    ...rest,
  };
}

export function useCancelTable() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const cancelTable = async (gameId: bigint) => {
    return await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'cancelTable',
      args: [gameId],
    });
  };

  return {
    cancelTable,
    writeContractAsync,
    hash,
    ...rest,
  };
}

export function useClaimTimeout() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const claimTimeout = async (gameId: bigint) => {
    return await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'claimTimeout',
      args: [gameId],
    });
  };

  return {
    claimTimeout,
    writeContractAsync,
    hash,
    ...rest,
  };
}

export function useClaimRefund() {
  const address = usePokerEscrowAddress();
  const { writeContractAsync, data: hash, ...rest } = useWriteContract();

  const claimRefund = async (gameId: bigint) => {
    return await writeContractAsync({
      address,
      abi: POKER_ESCROW_V1_ABI,
      functionName: 'claimRefund',
      args: [gameId],
    });
  };

  return {
    claimRefund,
    writeContractAsync,
    hash,
    ...rest,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// TRANSACTION CONFIRMATION HOOK
// ═══════════════════════════════════════════════════════════════════════════

export function usePokerTransactionConfirmation(txHash: `0x${string}` | undefined) {
  return useWaitForTransactionReceipt({
    hash: txHash,
    confirmations: 1,
    query: {
      enabled: !!txHash,
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// EVENT WATCH HOOKS
// ═══════════════════════════════════════════════════════════════════════════

export function useWatchTableCreated(
  gameId: bigint | undefined,
  callback: (event: { gameId: bigint; host: `0x${string}`; maxPlayers: number; variant: number; token: `0x${string}`; buyIn: bigint }) => void
) {
  const address = usePokerEscrowAddress();

  useWatchContractEvent({
    address,
    abi: POKER_ESCROW_V1_ABI,
    eventName: 'TableCreated',
    pollingInterval: 2_000,
    onLogs(logs) {
      for (const log of logs) {
        const args = log.args as any;
        if (gameId !== undefined && BigInt(args.gameId ?? 0) !== gameId) continue;
        callback({
          gameId: BigInt(args.gameId ?? 0),
          host: (args.host ?? '0x0') as `0x${string}`,
          maxPlayers: Number(args.maxPlayers ?? 0),
          variant: Number(args.variant ?? 0) as PokerVariant,
          token: (args.token ?? '0x0') as `0x${string}`,
          buyIn: BigInt(args.buyIn ?? 0),
        });
      }
    },
  });
}

export function useWatchPlayerJoined(
  gameId: bigint | undefined,
  callback: (event: { gameId: bigint; player: `0x${string}`; seatIndex: number }) => void
) {
  const address = usePokerEscrowAddress();

  useWatchContractEvent({
    address,
    abi: POKER_ESCROW_V1_ABI,
    eventName: 'PlayerJoined',
    pollingInterval: 2_000,
    onLogs(logs) {
      for (const log of logs) {
        const args = log.args as any;
        if (gameId !== undefined && BigInt(args.gameId ?? 0) !== gameId) continue;
        callback({
          gameId: BigInt(args.gameId ?? 0),
          player: (args.player ?? '0x0') as `0x${string}`,
          seatIndex: Number(args.seatIndex ?? 0),
        });
      }
    },
  });
}

export function useWatchTableSettled(
  gameId: bigint | undefined,
  callback: (event: { gameId: bigint; recipients: `0x${string}`[]; amounts: bigint[]; fee: bigint }) => void
) {
  const address = usePokerEscrowAddress();

  useWatchContractEvent({
    address,
    abi: POKER_ESCROW_V1_ABI,
    eventName: 'TableSettled',
    pollingInterval: 2_000,
    onLogs(logs) {
      for (const log of logs) {
        const args = log.args as any;
        if (gameId !== undefined && BigInt(args.gameId ?? 0) !== gameId) continue;
        callback({
          gameId: BigInt(args.gameId ?? 0),
          recipients: (args.recipients ?? []) as `0x${string}`[],
          amounts: (args.amounts ?? []).map((a: any) => BigInt(a)),
          fee: BigInt(args.fee ?? 0),
        });
      }
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

export function parseUSDC(amount: number): bigint {
  return parseUnits(amount.toString(), 6);
}

export function formatUSDC(amount: bigint): string {
  return (Number(amount) / 1_000_000).toFixed(2);
}