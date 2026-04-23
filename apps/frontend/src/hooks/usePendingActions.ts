import { useState, useEffect, useCallback, useRef } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { TOURNAMENT_FACTORY_ADDRESS, TOURNAMENT_FACTORY_ABI } from '@/lib/contracts/useTournamentFactory';
import { TOURNAMENT_VAULT_ABI } from '@playmate/shared-types';

const POLL_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export type PendingActionType =
    | 'claim_tournament_prize'
    | 'emergency_refund';

export interface PendingAction {
    type: PendingActionType;
    label: string;
    description: string;
    amount: string;
    vaultAddress: `0x${string}`;
    tournamentId: string;
    tournamentName: string;
}

interface TournamentMyData {
    tournament: {
        id: string;
        name: string;
        contract_address: string;
        contract_tournament_id: string;
        status: string;
        finalized_at: string | null;
        completed_at: string | null;
    };
    player: {
        wallet_address: string;
        score: number;
        claimed_prize: number;
        total_claimed: string;
    };
}

export function usePendingActions() {
    const { address } = useAccount();
    const publicClient = usePublicClient();
    const [actions, setActions] = useState<PendingAction[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const pollingTimerRef = useRef<NodeJS.Timeout | null>(null);

    const fetchPendingActions = useCallback(async () => {
        if (!address || !publicClient) {
            setActions([]);
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const newActions: PendingAction[] = [];

            const tournamentsRes = await fetch(
                `${BACKEND_API_URL}/api/tournaments/my?walletAddress=${address}`
            );
            if (!tournamentsRes.ok) {
                console.warn('Failed to fetch user tournaments');
            } else {
                const tournamentsData = await tournamentsRes.json();
                const tournaments: TournamentMyData[] = tournamentsData.data || [];

                for (const tp of tournaments) {
                    const vaultAddress = await getVaultAddress(
                        publicClient,
                        BigInt(tp.tournament.contract_tournament_id)
                    );

                    if (!vaultAddress || vaultAddress === '0x0000000000000000000000000000000000000000') {
                        continue;
                    }

                    const claimableRes = await publicClient.readContract({
                        address: vaultAddress,
                        abi: TOURNAMENT_VAULT_ABI,
                        functionName: 'claimableAmount',
                        args: [address],
                    });

                    if (claimableRes > 0n && tp.player.claimed_prize === 0) {
                        const amount = (Number(claimableRes) / 1_000_000).toFixed(2);
                        newActions.push({
                            type: 'claim_tournament_prize',
                            label: `Claim ${amount} USDC`,
                            description: `Tournament prize from "${tp.tournament.name}"`,
                            amount: `${amount} USDC`,
                            vaultAddress,
                            tournamentId: tp.tournament.id,
                            tournamentName: tp.tournament.name,
                        });
                    }

                    const canRefundRes = await publicClient.readContract({
                        address: vaultAddress,
                        abi: TOURNAMENT_VAULT_ABI,
                        functionName: 'canEmergencyRefund',
                        args: [address],
                    });

                    if (canRefundRes) {
                        const depositRes = await publicClient.readContract({
                            address: vaultAddress,
                            abi: TOURNAMENT_VAULT_ABI,
                            functionName: 'playerDeposit',
                            args: [address],
                        });

                        if (depositRes > 0n) {
                            const amount = (Number(depositRes) / 1_000_000).toFixed(2);
                            newActions.push({
                                type: 'emergency_refund',
                                label: `Claim ${amount} USDC Refund`,
                                description: `Emergency refund from "${tp.tournament.name}"`,
                                amount: `${amount} USDC`,
                                vaultAddress,
                                tournamentId: tp.tournament.id,
                                tournamentName: tp.tournament.name,
                            });
                        }
                    }
                }
            }

            setActions(newActions);
        } catch (err) {
            console.error('Error fetching pending actions:', err);
            setError(err instanceof Error ? err.message : 'Failed to fetch pending actions');
        } finally {
            setIsLoading(false);
        }
    }, [address, publicClient]);

    useEffect(() => {
        if (!address) return;

        fetchPendingActions();

        pollingTimerRef.current = setInterval(fetchPendingActions, POLL_INTERVAL_MS);

        return () => {
            if (pollingTimerRef.current) {
                clearInterval(pollingTimerRef.current);
            }
        };
    }, [address, fetchPendingActions]);

    useEffect(() => {
        if (!address) return;

        const socket = (window as any).__gameSocket;
        if (!socket) return;

        const handleGameEnded = () => {
            fetchPendingActions();
        };

        socket.on('game_ended', handleGameEnded);

        return () => {
            socket.off('game_ended', handleGameEnded);
        };
    }, [address, fetchPendingActions]);

    return {
        actions,
        isLoading,
        error,
        refetch: fetchPendingActions,
    };
}

async function getVaultAddress(
    publicClient: any,
    tournamentId: bigint
): Promise<`0x${string}` | null> {
    if (!publicClient || !TOURNAMENT_FACTORY_ADDRESS) return null;

    try {
        const result = await publicClient.readContract({
            address: TOURNAMENT_FACTORY_ADDRESS,
            abi: TOURNAMENT_FACTORY_ABI,
            functionName: 'getVaultAddress',
            args: [tournamentId],
        });
        return result as `0x${string}`;
    } catch {
        return null;
    }
}
