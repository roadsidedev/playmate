/**
 * High-level hook for creating competitive games with USDC approval flow
 * Updated for V4 with nonce-based game IDs
 * 
 * NEW FLOW (V4 - Nonce-Based):
 * 1. Backend creates DB record WITHOUT contract_game_id (initially null)
 * 2. Frontend receives game_created event with backend game_id
 * 3. Frontend checks USDC approval - if needed, trigger approval transaction
 * 4. Once approved, create game on-chain (contract auto-generates game ID)
 * 5. Extract game ID from transaction receipt (GameCreated event)
 * 6. Notify backend via game_created_on_chain socket event with contract_game_id
 * 7. Backend updates the game record with the contract_game_id
 */

import { useCallback, useState, useEffect, useRef } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { useCreateGame, useTransactionConfirmation, parseUSDC, ZERO_ADDRESS } from './contracts/useEscrowV4';
import { useUSDCApproval } from './useUSDCApproval';
import { useExistingSocket } from './useSocket';
import { MatchmakingType, RuleType, GameMode, type Game } from '@onchain-checkers/shared-types';
import { decodeEventLog } from 'viem';
import { CHECKERS_ESCROW_V4_ABI } from './contracts/escrowV4';

const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;

interface CreateCompetitiveGameParams {
    stakeUSDC: number; // USDC amount (e.g., 5 for 5 USDC)
    isPrivate: boolean;
    allowedOpponentAddress?: string;
    ruleType: RuleType;
    matchmakingType: MatchmakingType;
}

type BackendGameCreatedData = Game;

export function useCreateCompetitiveGame() {
    const { address } = useAccount();
    const { socket } = useExistingSocket();
    const publicClient = usePublicClient();

    const [backendGameId, setBackendGameId] = useState<string | null>(null);
    const [contractGameId, setContractGameId] = useState<bigint | null>(null);
    const [stakeAmount, setStakeAmount] = useState<number>(0);
    const [gameParams, setGameParams] = useState<CreateCompetitiveGameParams | null>(null);
    const [txHash, setTxHash] = useState<`0x${string}` | undefined>(undefined);

    // Use ref to track if we've already notified backend to prevent duplicate emissions
    const hasNotifiedBackendRef = useRef<boolean>(false);
    const notificationAttemptCountRef = useRef<number>(0);
    const MAX_NOTIFICATION_ATTEMPTS = 3;

    // Hooks for USDC approval
    const {
        needsApproval,
        approve,
        approveAsync,
        isApproving,
        isConfirming: isApprovingConfirming,
        isApprovalConfirmed,
        approvalError,
        refetchAllowance,
    } = useUSDCApproval(stakeAmount);

    // Hooks for contract interaction
    const {
        createGame: createGameOnChain,
        isPending: isCreatingGame,
    } = useCreateGame();

    const { 
        isLoading: isWaitingForGameCreation, 
        isSuccess: isGameCreatedOnChain, 
        isError: isGameCreationError, 
        error: gameCreationError,
        data: receipt 
    } = useTransactionConfirmation(txHash);

    const [error, setError] = useState<string | null>(null);
    const [step, setStep] = useState<
        'idle' | 'requesting_backend' | 'approving' | 'creating' | 'extracting_id' | 'notifying' | 'complete'
    >('idle');

    // Extract game ID from transaction receipt
    useEffect(() => {
        if (isGameCreatedOnChain && receipt && !contractGameId) {
            console.log('📝 Extracting game ID from transaction receipt...');
            setStep('extracting_id');

            try {
                // Find the GameCreated event in the logs
                const gameCreatedLog = receipt.logs.find((log) => {
                    try {
                        const decoded = decodeEventLog({
                            abi: CHECKERS_ESCROW_V4_ABI,
                            data: log.data,
                            topics: log.topics,
                        });
                        return decoded.eventName === 'GameCreated';
                    } catch {
                        return false;
                    }
                });

                if (gameCreatedLog) {
                    const decoded = decodeEventLog({
                        abi: CHECKERS_ESCROW_V4_ABI,
                        data: gameCreatedLog.data,
                        topics: gameCreatedLog.topics,
                    });

                    const gameId = (decoded.args as any).gameId;
                    console.log('✅ Extracted game ID from event:', gameId.toString());
                    setContractGameId(gameId);
                } else {
                    console.error('❌ GameCreated event not found in transaction receipt');
                    setError('Failed to extract game ID from transaction');
                }
            } catch (err) {
                console.error('❌ Error extracting game ID:', err);
                setError('Failed to extract game ID from transaction');
            }
        }
    }, [isGameCreatedOnChain, receipt, contractGameId]);

    // Notify backend after game is created on-chain and ID is extracted
    useEffect(() => {
        if (
            isGameCreatedOnChain &&
            contractGameId &&
            backendGameId &&
            txHash &&
            !hasNotifiedBackendRef.current &&
            socket?.connected
        ) {
            console.log('📤 Notifying backend of on-chain game creation...');
            setStep('notifying');

            const notifyBackend = async () => {
                if (!socket || !backendGameId || !txHash) {
                    console.error('❌ Missing required data for backend notification', {
                        hasSocket: !!socket,
                        backendGameId,
                        txHash,
                    });
                    return;
                }

                notificationAttemptCountRef.current += 1;
                const attempt = notificationAttemptCountRef.current;

                try {
                    console.log(`📤 Attempt ${attempt}/${MAX_NOTIFICATION_ATTEMPTS}: Emitting game_created_on_chain`, {
                        game_id: backendGameId,
                        tx_hash: txHash,
                        contract_game_id: contractGameId.toString(),
                    });

                    socket.emit('game_created_on_chain', {
                        game_id: backendGameId,
                        tx_hash: txHash,
                        contract_game_id: contractGameId.toString(),
                    });

                    hasNotifiedBackendRef.current = true;
                    console.log('✅ Successfully notified backend');
                    setStep('complete');
                } catch (err) {
                    console.error(`❌ Error notifying backend (attempt ${attempt}):`, err);

                    if (attempt < MAX_NOTIFICATION_ATTEMPTS) {
                        const retryDelay = attempt * 1000;
                        console.log(`🔄 Retrying in ${retryDelay}ms...`);
                        setTimeout(notifyBackend, retryDelay);
                    } else {
                        console.error('❌ Max notification attempts reached');
                        setError('Failed to notify backend after game creation');
                    }
                }
            };

            notifyBackend();
        }
    }, [isGameCreatedOnChain, contractGameId, backendGameId, txHash, socket]);

    // Define proceedToCreateGame
    const proceedToCreateGame = useCallback(async () => {
        if (!gameParams) return;

        console.log('🎮 Creating game on-chain (contract will auto-generate game ID)');
        setStep('creating');
        const stakeWei = parseUSDC(gameParams.stakeUSDC);
        const allowedOpponent = gameParams.isPrivate && gameParams.allowedOpponentAddress
            ? (gameParams.allowedOpponentAddress as `0x${string}`)
            : (ZERO_ADDRESS as `0x${string}`);

        try {
            const hash = await createGameOnChain({
                tokenAddress: USDC_ADDRESS,
                amount: stakeWei,
                allowedOpponent,
            });
            console.log('✅ Game creation transaction sent:', hash);
            setTxHash(hash);
        } catch (err: any) {
            console.error('❌ Error creating game on-chain:', err);
            
            const errorMessage = err.message || '';
            const isUserRejection = errorMessage.toLowerCase().includes('user rejected') ||
                                   errorMessage.toLowerCase().includes('user denied');
            
            if (isUserRejection) {
                setError('Transaction cancelled by user');
            } else {
                setError(err.message || 'Failed to create game on-chain');
            }
            setStep('idle');
        }
    }, [gameParams, createGameOnChain]);

    // Check USDC approval after backend game is created
    useEffect(() => {
        if (backendGameId && stakeAmount > 0 && step === 'requesting_backend') {
            console.log('🔍 Step 2: Checking USDC approval', {
                backendGameId,
                stakeAmount,
                step,
                needsApproval,
            });
            
            // Force refetch allowance to ensure we have the latest value
            refetchAllowance().then((result) => {
                const currentAllowance = result.data || 0n;
                const requiredAmount = BigInt(stakeAmount * 1_000_000); // Convert to USDC base units
                const actuallyNeedsApproval = currentAllowance < requiredAmount;
                
                console.log('🔍 Allowance check result:', {
                    currentAllowance: currentAllowance.toString(),
                    requiredAmount: requiredAmount.toString(),
                    needsApproval: actuallyNeedsApproval,
                    hookNeedsApproval: needsApproval,
                });
                
                if (actuallyNeedsApproval) {
                    console.log('📝 Approval needed, requesting approval');
                    setStep('approving');
                    console.log('📤 Calling approveAsync() function...');
                    
                    // Use approveAsync for better control and error handling
                    approveAsync()
                        .then((hash) => {
                            console.log('✅ Approval transaction submitted:', hash);
                            console.log('⏳ Waiting for approval confirmation...');
                            // The useEffect below will handle proceeding after confirmation
                        })
                        .catch((error) => {
                            console.error('❌ Approval failed:', error);
                            setError(error.message || 'Failed to approve USDC');
                            setStep('idle');
                        });
                } else {
                    console.log('✅ Already approved, proceeding to create game');
                    proceedToCreateGame();
                }
            }).catch((error) => {
                console.error('❌ Error refetching allowance:', error);
                // If we can't check allowance, assume we need approval
                console.log('⚠️ Assuming approval is needed due to error');
                setStep('approving');
                
                approveAsync()
                    .then((hash) => {
                        console.log('✅ Approval transaction submitted:', hash);
                    })
                    .catch((approvalError) => {
                        console.error('❌ Approval failed:', approvalError);
                        setError(approvalError.message || 'Failed to approve USDC');
                        setStep('idle');
                    });
            });
        }
    }, [backendGameId, stakeAmount, step, needsApproval, approveAsync, refetchAllowance, proceedToCreateGame]);

    // Auto-proceed after approval
    useEffect(() => {
        if (isApprovalConfirmed && gameParams && step === 'approving') {
            console.log('✅ Approval confirmed, refetching allowance and proceeding to create game');
            // Refetch allowance to ensure it's updated before proceeding
            refetchAllowance().then(() => {
                console.log('✅ Allowance refetched, now proceeding to create game');
                proceedToCreateGame();
            });
        }
    }, [isApprovalConfirmed, gameParams, step, refetchAllowance, proceedToCreateGame]);

    // Main function to create competitive game
    const createCompetitiveGame = useCallback(
        async (params: CreateCompetitiveGameParams) => {
            if (!address) {
                setError('Wallet not connected');
                return;
            }

            if (!socket?.connected) {
                setError('Not connected to game server');
                return;
            }

            console.log('🎮 Starting competitive game creation flow (V4 - nonce-based)');
            setError(null);
            setGameParams(params);
            setStakeAmount(params.stakeUSDC);
            hasNotifiedBackendRef.current = false;
            notificationAttemptCountRef.current = 0;
            setContractGameId(null);
            setTxHash(undefined);

            // Step 1: Request backend to create game record (without contract_game_id)
            console.log('📤 Step 1: Requesting backend to create game record');
            setStep('requesting_backend');

            socket.emit(
                'create_game',
                {
                    rule_type: params.ruleType,
                    stake: (params.stakeUSDC * 1_000_000).toString(),
                    matchmaking_type: params.matchmakingType,
                    game_mode: GameMode.COMPETITIVE,
                    allowed_opponent: params.isPrivate && params.allowedOpponentAddress
                        ? params.allowedOpponentAddress
                        : null,
                },
                (response: any) => {
                    if (response.success) {
                        const backendGame: BackendGameCreatedData = response.data;
                        console.log('✅ Backend game created:', backendGame.id);
                        setBackendGameId(backendGame.id);
                        // Approval check will happen in useEffect after state updates
                    } else {
                        console.error('❌ Backend game creation failed:', response.error);
                        setError(response.error || 'Failed to create game on backend');
                        setStep('idle');
                    }
                }
            );
        },
        [address, socket, needsApproval, approve, refetchAllowance, proceedToCreateGame]
    );

    const reset = useCallback(() => {
        setBackendGameId(null);
        setContractGameId(null);
        setStakeAmount(0);
        setGameParams(null);
        setTxHash(undefined);
        setError(null);
        setStep('idle');
        hasNotifiedBackendRef.current = false;
        notificationAttemptCountRef.current = 0;
    }, []);

    return {
        createCompetitiveGame,
        reset,
        isCreating: step !== 'idle' && step !== 'complete',
        isApproving: step === 'approving' || isApproving || isApprovingConfirming,
        isCreatingOnChain: step === 'creating' || isCreatingGame || isWaitingForGameCreation,
        isNotifyingBackend: step === 'notifying',
        isComplete: step === 'complete',
        error,
        step,
        backendGameId,
        contractGameId: contractGameId?.toString() || null,
    };
}
