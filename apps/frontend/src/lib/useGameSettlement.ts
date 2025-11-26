/**
 * Hook for settling games with EIP-712 signatures
 * Handles the complete flow: backend signature → on-chain settlement
 */

import { useState, useCallback } from "react";
import {
  useSettleGame,
  useTransactionConfirmation,
} from "./contracts/useEscrowV4";
import { GameOutcome } from "./contracts/escrowV4";

interface SettleGameParams {
  gameId: string;
  winner: "host" | "opponent" | "draw";
}

interface SettleGameResult {
  settleGame: (params: SettleGameParams) => Promise<void>;
  isGettingSignature: boolean;
  isSettling: boolean;
  isConfirming: boolean;
  isSuccess: boolean;
  error: string | null;
  txHash: `0x${string}` | undefined;
}

export function useGameSettlement(): SettleGameResult {
  const [isGettingSignature, setIsGettingSignature] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    settleGame: settleOnChain,
    hash,
    isPending: isSettling,
  } = useSettleGame();
  const { isLoading: isConfirming, isSuccess } =
    useTransactionConfirmation(hash);

  const settleGame = useCallback(
    async ({ gameId, winner }: SettleGameParams) => {
      try {
        setError(null);
        setIsGettingSignature(true);

        // Step 1: Get EIP-712 signature from backend
        const apiUrl =
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
        const response = await fetch(
          `${apiUrl}/api/games/${gameId}/sign-result`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ outcome: winner }),
          },
        );

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(
            errorData.error?.message ||
              `Failed to get signature: ${response.statusText}`,
          );
        }

        const data = await response.json();

        if (!data.success || !data.data) {
          throw new Error("Invalid response from signature service");
        }

        const { deadline, signature } = data.data;

        setIsGettingSignature(false);

        // Step 2: Map outcome to contract enum
        let outcomeEnum: number;
        switch (winner) {
          case "host":
            outcomeEnum = GameOutcome.HOST_WINS;
            break;
          case "opponent":
            outcomeEnum = GameOutcome.OPPONENT_WINS;
            break;
          case "draw":
            outcomeEnum = GameOutcome.DRAW;
            break;
          default:
            throw new Error("Invalid game outcome");
        }

        // Step 3: Settle on-chain with signature
        settleOnChain({
          gameId: BigInt(gameId),
          outcome: outcomeEnum,
          deadline: BigInt(deadline),
          signature: signature as `0x${string}`,
        });
      } catch (err) {
        console.error("Settlement error:", err);
        setError(err instanceof Error ? err.message : "Failed to settle game");
        setIsGettingSignature(false);
      }
    },
    [settleOnChain],
  );

  return {
    settleGame,
    isGettingSignature,
    isSettling,
    isConfirming,
    isSuccess,
    error,
    txHash: hash,
  };
}
