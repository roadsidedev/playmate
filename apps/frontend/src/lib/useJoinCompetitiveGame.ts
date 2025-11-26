/**
 * High-level hook for joining competitive games with USDC approval flow
 * Handles: USDC approval → Contract joinGame → Backend notification
 */

import { useCallback, useState, useEffect } from "react";
import { useAccount } from "wagmi";
import {
  useJoinGame,
  useTransactionConfirmation,
  parseUSDC,
} from "./contracts/useEscrowV4";
import { useUSDCApproval } from "./useUSDCApproval";
import { useExistingSocket } from "./useSocket";

interface JoinCompetitiveGameParams {
  contractGameId: string; // Contract game ID (from backend)
  stakeUSDC: number; // USDC amount required to join
}

export function useJoinCompetitiveGame() {
  const { address } = useAccount();
  const { socket } = useExistingSocket();

  const [contractGameId, setContractGameId] = useState<string | null>(null);
  const [stakeAmount, setStakeAmount] = useState<number>(0);
  const [gameParams, setGameParams] =
    useState<JoinCompetitiveGameParams | null>(null);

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
    joinGame: joinGameOnChain,
    hash: joinGameHash,
    isPending: isJoiningGame,
  } = useJoinGame();

  const { isLoading: isWaitingForJoin, isSuccess: isGameJoinedOnChain } =
    useTransactionConfirmation(joinGameHash);

  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<
    "idle" | "approving" | "joining" | "notifying" | "complete"
  >("idle");

  // Define proceedToJoinGame first so it can be used in useEffect dependencies
  const proceedToJoinGame = useCallback(() => {
    if (!gameParams || !contractGameId) return;
    setStep("joining");
    joinGameOnChain(BigInt(contractGameId));
  }, [gameParams, contractGameId, joinGameOnChain]);

  /**
   * Main function to join a competitive game
   * This orchestrates the entire flow: approval → contract → backend
   */
  const joinCompetitiveGame = useCallback(
    async (params: JoinCompetitiveGameParams) => {
      try {
        if (!address) {
          throw new Error("Wallet not connected");
        }

        if (!socket) {
          throw new Error("Not connected to server");
        }

        setError(null);
        setContractGameId(params.contractGameId);
        setStakeAmount(params.stakeUSDC);
        setGameParams(params);
        setStep("idle"); // Reset step to allow effect to trigger
      } catch (err) {
        console.error("Error joining competitive game:", err);
        setError(err instanceof Error ? err.message : "Failed to join game");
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
      // No approval needed, proceed directly to joining
      proceedToJoinGame();
    }
  }, [
    gameParams,
    contractGameId,
    needsApproval,
    step,
    approve,
    proceedToJoinGame,
  ]);

  // Effect: After approval confirmed, continue to joining
  useEffect(() => {
    if (isApprovalConfirmed && step === "approving") {
      proceedToJoinGame();
    }
  }, [isApprovalConfirmed, step, proceedToJoinGame]);

  // Effect: After joined on-chain, notify backend
  useEffect(() => {
    if (
      isGameJoinedOnChain &&
      step === "joining" &&
      contractGameId &&
      socket &&
      joinGameHash
    ) {
      setStep("complete");

      // Notify backend that player joined the game on-chain
      socket.emit("game_joined_on_chain", {
        game_id: contractGameId,
        tx_hash: joinGameHash,
      });

      // Reset for next game
      setContractGameId(null);
      setGameParams(null);
    }
  }, [isGameJoinedOnChain, step, contractGameId, socket, joinGameHash]);

  const isProcessing =
    isApproving ||
    isApprovingConfirming ||
    isJoiningGame ||
    isWaitingForJoin ||
    step === "notifying";

  return {
    joinCompetitiveGame,

    // State
    step,
    isProcessing,
    needsApproval,

    // Individual step states
    isApproving: isApproving || isApprovingConfirming,
    isJoining: isJoiningGame || isWaitingForJoin,
    isComplete: step === "complete",

    // Errors
    error: error || (approvalError ? approvalError.message : null),

    // Transaction hashes
    joinGameHash,
  };
}
