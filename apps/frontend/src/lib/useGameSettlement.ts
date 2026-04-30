/**
 * Hook for settling games with EIP-712 signatures
 * Handles the complete flow: backend signature → on-chain settlement
 */

import { useState, useCallback } from 'react';
import { useSettleGame, useTransactionConfirmation } from './contracts/useEscrowV4';
import { GameOutcome } from './contracts/escrowV4';

const SETTLEMENT_TIMEOUT_MS = 15000;
const SETTLEMENT_MAX_RETRIES = 3;
const SETTLEMENT_BACKOFF_MS = [1000, 2000, 4000];

interface SettleGameParams {
    backendGameId: string;
    contractGameId: string;
    winner: 'host' | 'opponent' | 'draw';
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

async function fetchWithRetry(
    url: string,
    options: RequestInit,
    maxRetries: number
): Promise<Response> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (attempt > 0) {
            const delay = SETTLEMENT_BACKOFF_MS[Math.min(attempt - 1, SETTLEMENT_BACKOFF_MS.length - 1)];
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), SETTLEMENT_TIMEOUT_MS);

        try {
            const response = await fetch(url, {
                ...options,
                signal: controller.signal,
            });
            clearTimeout(timeoutId);
            return response;
        } catch (err) {
            clearTimeout(timeoutId);
            lastError = err instanceof Error ? err : new Error(String(err));

            if (lastError.name === 'AbortError') {
                lastError = new Error('Settlement request timed out — please try again');
            }

            if (attempt < maxRetries) {
                console.warn(`[Settlement] Attempt ${attempt + 1}/${maxRetries + 1} failed: ${lastError.message}`);
            }
        }
    }

    throw lastError ?? new Error('Failed to settle game');
}

export function useGameSettlement(): SettleGameResult {
    const [isGettingSignature, setIsGettingSignature] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const { settleGame: settleOnChain, hash, isPending: isSettling } = useSettleGame();
    const { isLoading: isConfirming, isSuccess } = useTransactionConfirmation(hash);

    const settleGame = useCallback(async ({ backendGameId, contractGameId, winner }: SettleGameParams) => {
        try {
            setError(null);
            setIsGettingSignature(true);

            const response = await fetchWithRetry(
                '/api/game-settlement',
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ backendGameId, outcome: winner }),
                },
                SETTLEMENT_MAX_RETRIES
            );

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error?.message || `Failed to get signature: ${response.statusText}`);
            }

            const data = await response.json();

            if (!data.success || !data.data) {
                throw new Error('Invalid response from signature service');
            }

            const { deadline, signature } = data.data;

            setIsGettingSignature(false);

            let outcomeEnum: number;
            switch (winner) {
                case 'host':
                    outcomeEnum = GameOutcome.HOST_WINS;
                    break;
                case 'opponent':
                    outcomeEnum = GameOutcome.OPPONENT_WINS;
                    break;
                case 'draw':
                    outcomeEnum = GameOutcome.DRAW;
                    break;
                default:
                    throw new Error('Invalid game outcome');
            }

            settleOnChain({
                gameId: BigInt(contractGameId),
                outcome: outcomeEnum,
                deadline: BigInt(deadline),
                signature: signature as `0x${string}`,
            });

        } catch (err) {
            console.error('Settlement error:', err);
            setError(err instanceof Error ? err.message : 'Failed to settle game');
            setIsGettingSignature(false);
        }
    }, [settleOnChain]);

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
