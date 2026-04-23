/**
 * Hook for interacting with TournamentFactory contract
 * Handles tournament creation and querying
 * 
 * M-01 FIX: Updated ABI to match actual compiled contract
 */

import { useCallback, useState } from 'react';
import { useAccount, useWriteContract, useReadContract, usePublicClient } from 'wagmi';
import { parseUnits, keccak256, toBytes, type Log, decodeEventLog } from 'viem';

// Updated ABI from compiled TournamentFactory contract
const TOURNAMENT_FACTORY_ABI = [
    // Create tournament
    {
        inputs: [
            {
                components: [
                    { name: 'tournamentType', type: 'uint8' },
                    { name: 'name', type: 'string' },
                    { name: 'description', type: 'string' },
                    { name: 'maxPlayers', type: 'uint256' },
                    { name: 'registrationMode', type: 'uint8' },
                    { name: 'entryFee', type: 'uint256' },
                    { name: 'startTime', type: 'uint256' },
                    { name: 'endTime', type: 'uint256' },
                    { name: 'host', type: 'address' },
                    { name: 'gameAddress', type: 'address' },
                    { name: 'seedingMode', type: 'uint8' },
                    { name: 'whitelist', type: 'address[]' },
                    { name: 'passcodeHash', type: 'bytes32' },
                    {
                        components: [
                            { name: 'firstPlaceBps', type: 'uint256' },
                            { name: 'secondPlaceBps', type: 'uint256' },
                            { name: 'thirdPlaceBps', type: 'uint256' },
                            { name: 'fourthPlaceBps', type: 'uint256' },
                            { name: 'platformFeeBps', type: 'uint256' },
                        ],
                        name: 'prizes',
                        type: 'tuple',
                    },
                    { name: 'autoStart', type: 'bool' },
                    { name: 'minPlayers', type: 'uint256' },
                    { name: 'seedList', type: 'address[]' },
                    { name: 'bracketSize', type: 'uint256' },
                ],
                name: 'params',
                type: 'tuple',
            },
            { name: 'initialPrizePool', type: 'uint256' },
        ],
        name: 'createTournament',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'payable',
        type: 'function',
    },
    // Query functions
    {
        inputs: [],
        name: 'tournamentCount',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ name: 'tournamentId', type: 'uint256' }],
        name: 'getTournamentAddress',
        outputs: [{ name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ name: 'tournamentId', type: 'uint256' }],
        name: 'getVaultAddress',
        outputs: [{ name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ name: 'addr', type: 'address' }],
        name: 'isTournament',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'getMaxPlatformFeeBps',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'pure',
        type: 'function',
    },
    // Events
    {
        anonymous: false,
        inputs: [
            { indexed: true, name: 'tournamentId', type: 'uint256' },
            { indexed: true, name: 'tournamentAddress', type: 'address' },
            { indexed: true, name: 'vaultAddress', type: 'address' },
            { indexed: false, name: 'tournamentType', type: 'uint8' },
            { indexed: false, name: 'creator', type: 'address' },
        ],
        name: 'TournamentCreated',
        type: 'event',
    },
] as const;

export const TOURNAMENT_FACTORY_ADDRESS = (process.env.NEXT_PUBLIC_TOURNAMENT_FACTORY_ADDRESS || '0x0000000000000000000000000000000000000000') as `0x${string}`;

// Tournament types
export enum TournamentType {
    Swiss = 0,
    SingleElimination = 1,
}

// Registration modes
export enum RegistrationMode {
    Free = 0,
    Paid = 1,
}

interface CreateTournamentParams {
    tournamentType: TournamentType;
    name: string;
    description?: string;
    maxPlayers: number;
    registrationMode: RegistrationMode;
    entryFeeUSDC: number;
    startTime?: number; // Unix timestamp, 0 for immediate
    endTime?: number; // Unix timestamp, 0 for no limit
    whitelist?: `0x${string}`[];
    passcode?: string;
    autoStart?: boolean;
    minPlayers?: number;
    bracketSize?: number;
    initialPrizePool?: number; // Host can add initial prize pool
}

interface TournamentCreatedResult {
    tournamentId: bigint;
    tournamentAddress: `0x${string}`;
    vaultAddress: `0x${string}`;
}

export function useTournamentFactory() {
    const { address } = useAccount();
    const publicClient = usePublicClient();
    const [error, setError] = useState<string | null>(null);

    const { writeContractAsync } = useWriteContract();

    // Read tournament count
    const { data: tournamentCount, refetch: refetchCount } = useReadContract({
        address: TOURNAMENT_FACTORY_ADDRESS,
        abi: TOURNAMENT_FACTORY_ABI,
        functionName: 'tournamentCount',
    });

    // Create tournament with full params
    const createTournament = useCallback(
        async (params: CreateTournamentParams): Promise<TournamentCreatedResult | null> => {
            if (!address) {
                setError('Wallet not connected');
                return null;
            }

            try {
                setError(null);

                // Convert entry fee to wei (USDC has 6 decimals)
                const entryFeeWei = parseUnits(params.entryFeeUSDC.toString(), 6);
                const initialPrizePoolWei = params.initialPrizePool
                    ? parseUnits(params.initialPrizePool.toString(), 6)
                    : 0n;

                // Hash passcode if provided
                const passcodeHash = params.passcode
                    ? keccak256(toBytes(params.passcode))
                    : '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

                // H-02 FIX: Default prize distribution (60/20/10 player, 10% platform)
                const prizes = {
                    firstPlaceBps: 6000n, // 60%
                    secondPlaceBps: 2000n, // 20%
                    thirdPlaceBps: 1000n, // 10%
                    fourthPlaceBps: 0n, // 0%
                    platformFeeBps: 1000n, // 10%
                };

                const config = {
                    tournamentType: params.tournamentType,
                    name: params.name,
                    description: params.description || '',
                    maxPlayers: BigInt(params.maxPlayers),
                    registrationMode: params.registrationMode,
                    entryFee: entryFeeWei,
                    startTime: BigInt(params.startTime || 0),
                    endTime: BigInt(params.endTime || 0),
                    host: address,
                    gameAddress: '0x0000000000000000000000000000000000000000' as `0x${string}`, // Set by factory
                    seedingMode: 0,
                    whitelist: params.whitelist || [],
                    passcodeHash,
                    prizes,
                    autoStart: params.autoStart ?? false,
                    minPlayers: BigInt(params.minPlayers || 2),
                    seedList: [] as `0x${string}`[],
                    bracketSize: BigInt(params.bracketSize || params.maxPlayers),
                };

                console.log('Creating tournament with config:', config);

                const hash = await writeContractAsync({
                    address: TOURNAMENT_FACTORY_ADDRESS,
                    abi: TOURNAMENT_FACTORY_ABI,
                    functionName: 'createTournament',
                    args: [config, initialPrizePoolWei],
                });

                console.log('Tournament creation transaction sent:', hash);

                // Wait for transaction and decode event
                if (publicClient) {
                    const receipt = await publicClient.waitForTransactionReceipt({ hash });

                    // Find TournamentCreated event
                    for (const log of receipt.logs) {
                        try {
                            const decoded = decodeEventLog({
                                abi: TOURNAMENT_FACTORY_ABI,
                                data: log.data,
                                topics: log.topics,
                            });

                            if (decoded.eventName === 'TournamentCreated') {
                                const args = decoded.args as {
                                    tournamentId: bigint;
                                    tournamentAddress: `0x${string}`;
                                    vaultAddress: `0x${string}`;
                                };
                                return {
                                    tournamentId: args.tournamentId,
                                    tournamentAddress: args.tournamentAddress,
                                    vaultAddress: args.vaultAddress,
                                };
                            }
                        } catch {
                            // Not our event, continue
                        }
                    }
                }

                return null;
            } catch (err: unknown) {
                const errorMessage = err instanceof Error ? err.message : 'Failed to create tournament';
                console.error('Error creating tournament:', err);
                setError(errorMessage);
                return null;
            }
        },
        [address, writeContractAsync, publicClient]
    );

    // Get tournament address by ID
    const useTournamentAddress = (tournamentId: number) => {
        return useReadContract({
            address: TOURNAMENT_FACTORY_ADDRESS,
            abi: TOURNAMENT_FACTORY_ABI,
            functionName: 'getTournamentAddress',
            args: [BigInt(tournamentId)],
            query: {
                enabled: tournamentId > 0,
            },
        });
    };

    // Get vault address by tournament ID
    const useVaultAddress = (tournamentId: number) => {
        return useReadContract({
            address: TOURNAMENT_FACTORY_ADDRESS,
            abi: TOURNAMENT_FACTORY_ABI,
            functionName: 'getVaultAddress',
            args: [BigInt(tournamentId)],
            query: {
                enabled: tournamentId > 0,
            },
        });
    };

    return {
        createTournament,
        useTournamentAddress,
        useVaultAddress,
        tournamentCount: tournamentCount ? Number(tournamentCount) : 0,
        factoryAddress: TOURNAMENT_FACTORY_ADDRESS,
        refetchCount,
        error,
    };
}

// Export the ABI for use in other components
export { TOURNAMENT_FACTORY_ABI };
