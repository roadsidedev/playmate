/**
 * High-level hook for creating competitive games with USDC approval flow
 * Handles: USDC approval → Contract game creation → Backend notification
 *
 * FLOW:
 * 1. User calls createCompetitiveGame with parameters
 * 2. Check USDC approval - if needed, trigger approval transaction
 * 3. Once approved, create game on contract
 * 4. Notify backend of successful on-chain creation
 */

import { useCallback, useState, useEffect } from "react";
import { useAccount } from "wagmi";
import {
  useCreateGame,
  useTransactionConfirmation,
  parseUSDC,
  ZERO_ADDRESS,
} from "./contracts/useEscrowV4";
import { useUSDCApproval } from "./useUSDCApproval";
import { useExistingSocket } from "./useSocket";

const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;

interface CreateCompetitiveGameParams {
  stakeUSDC: number; // USDC amount (e.g., 5 for 5 USDC)
  isPrivate: boolean;
  allowedOpponentAddress?: string;
  ruleType: string;
  matchmakingType: string;
}

export function useCreateCompetitiveGame() {
  const { address } = useAccount();
  const { socket } = useExistingSocket();

  const [contractGameId, setContractGameId] = useState<bigint | null>(null);
  const [stakeAmount, setStakeAmount] = useState<number>(0);
  const [gameParams, setGameParams] =
    useState<CreateCompetitiveGameParams | null>(null);

  // Hooks for USDC approval
  const {
    needsApproval,
    approve,
    isApproving,
    isConfirming: isApprovingConfirming,
    isApprovalConfirmed,
    approvalError,
    refetchAllowance,
  } = useUSDCApproval(stakeAmount);

  // Hooks for contract interaction
  const {
    createGame: createGameOnChain,
    hash: createGameHash,
    isPending: isCreatingGame,
  } = useCreateGame();

  const {
    isLoading: isWaitingForGameCreation,
    isSuccess: isGameCreatedOnChain,
  } = useTransactionConfirmation(createGameHash);

  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<
    "idle" | "approving" | "creating" | "complete"
  >("idle");

  // Define proceedToCreateGame first so it can be used in useEffect dependencies
  const proceedToCreateGame = useCallback(() => {
    if (!gameParams || !contractGameId) return;

    setStep("creating");
    const stakeWei = parseUSDC(gameParams.stakeUSDC);
    const allowedOpponent =
      gameParams.isPrivate && gameParams.allowedOpponentAddress
        ? (gameParams.allowedOpponentAddress as `0x${string}`)
        : (ZERO_ADDRESS as `0x${string}`);

    createGameOnChain({
      gameId: contractGameId,
      tokenAddress: USDC_ADDRESS,
      amount: stakeWei,
      allowedOpponent,
    });
  }, [gameParams, contractGameId, createGameOnChain]);

  /**
   * Main function to create a competitive game
   * User provides game parameters, flow handles approval → contract → notification
   */
  const createCompetitiveGame = useCallback(
    async (params: CreateCompetitiveGameParams) => {
      try {
        if (!address) {
          throw new Error("Wallet not connected");
        }

        if (!socket) {
          throw new Error("Not connected to server");
        }

        setError(null);
        setStakeAmount(params.stakeUSDC);
        setGameParams(params);

        // Generate contract game ID (unique per game)
        const timestamp = BigInt(Date.now());
        const random = BigInt(Math.floor(Math.random() * 1_000_000));
        const newContractGameId = timestamp * 1_000_000n + random;
        setContractGameId(newContractGameId);

        setStep("idle"); // Reset step to allow effect to trigger
      } catch (err) {
        console.error("Error creating competitive game:", err);
        setError(err instanceof Error ? err.message : "Failed to create game");
        setStep("idle");
      }
    },
    [address, socket],
  );

  // Effect: Refetch allowance when game params are set
  useEffect(() => {
    if (!gameParams || !contractGameId) return;
    refetchAllowance();
  }, [gameParams, contractGameId, refetchAllowance]);

  // Effect: Check approval and decide next step after initial setup
  useEffect(() => {
    if (!gameParams || !contractGameId) return;
    if (step !== "idle") return;

    if (needsApproval) {
      setStep("approving");
      approve();
    } else {
      // No approval needed, proceed directly to creating
      proceedToCreateGame();
    }
  }, [
    gameParams,
    contractGameId,
    needsApproval,
    step,
    approve,
    proceedToCreateGame,
  ]);

  // Effect: After approval confirmed, continue to contract creation
  useEffect(() => {
    if (isApprovalConfirmed && step === "approving") {
      proceedToCreateGame();
    }
  }, [isApprovalConfirmed, step, proceedToCreateGame]);

  // Effect: After game created on-chain, notify backend
  useEffect(() => {
    if (
      isGameCreatedOnChain &&
      step === "creating" &&
      contractGameId &&
      socket &&
      createGameHash
    ) {
      setStep("complete");

      // Notify backend that game was created on-chain
      socket.emit("game_created_on_chain", {
        game_id: contractGameId.toString(),
        tx_hash: createGameHash,
      });

      // Reset for next game
      setContractGameId(null);
      setGameParams(null);
    }
  }, [isGameCreatedOnChain, step, contractGameId, socket, createGameHash]);

  const isProcessing =
    isApproving ||
    isApprovingConfirming ||
    isCreatingGame ||
    isWaitingForGameCreation;

  return {
    createCompetitiveGame,

    // State
    step,
    isProcessing,
    needsApproval,

    // Individual step states
    isApproving: isApproving || isApprovingConfirming,
    isCreating: isCreatingGame || isWaitingForGameCreation,
    isComplete: step === "complete",

    // Errors
    error: error || (approvalError ? approvalError.message : null),

    // Transaction hashes
    approvalHash: undefined, // TODO: Get from approval hook
    createGameHash,
  };
}
