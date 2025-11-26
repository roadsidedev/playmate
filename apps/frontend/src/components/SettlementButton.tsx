/**
 * Settlement Button Component
 * Shows settlement UI for completed competitive games
 */

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useGameSettlement } from "@/lib/useGameSettlement";
import { Loader2, CheckCircle2, AlertCircle, ExternalLink } from "lucide-react";

interface SettlementButtonProps {
  gameId: string;
  winner: "host" | "opponent" | "draw";
  isWinner: boolean;
  onSuccess?: () => void;
}

export function SettlementButton({
  gameId,
  winner,
  isWinner,
  onSuccess,
}: SettlementButtonProps) {
  const [hasSettled, setHasSettled] = useState(false);
  const {
    settleGame,
    isGettingSignature,
    isSettling,
    isConfirming,
    isSuccess,
    error,
    txHash,
  } = useGameSettlement();

  const handleSettle = async () => {
    await settleGame({ gameId, winner });
    if (isSuccess && onSuccess) {
      setHasSettled(true);
      onSuccess();
    }
  };

  // Show success state
  if (isSuccess || hasSettled) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-center gap-2 text-green-600 dark:text-green-400">
          <CheckCircle2 className="h-5 w-5" />
          <span className="font-semibold">Game Settled Successfully!</span>
        </div>
        {txHash && (
          <a
            href={`https://sepolia.basescan.org/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            View Transaction
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-sm">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
        <Button
          onClick={handleSettle}
          className="w-full rounded-3xl py-4 text-base font-semibold"
        >
          Try Again
        </Button>
      </div>
    );
  }

  const isLoading = isGettingSignature || isSettling || isConfirming;
  const loadingText = isGettingSignature
    ? "Getting signature..."
    : isSettling
      ? "Confirming transaction..."
      : isConfirming
        ? "Waiting for confirmation..."
        : isWinner
          ? "Claim Prize"
          : "Settle Game";

  return (
    <Button
      onClick={handleSettle}
      disabled={isLoading}
      className="w-full rounded-3xl py-4 text-base font-semibold"
    >
      {isLoading && <Loader2 className="h-5 w-5 mr-2 animate-spin" />}
      {loadingText}
    </Button>
  );
}
