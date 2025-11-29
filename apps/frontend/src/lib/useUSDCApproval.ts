/**
 * USDC Approval Hook
 * Handles USDC token approval for the CheckersEscrowV4 contract
 */

import { useCallback, useEffect } from 'react';
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { erc20Abi, parseUnits } from 'viem';

const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;
const ESCROW_ADDRESS = process.env.NEXT_PUBLIC_CHECKERS_ESCROW_ADDRESS as `0x${string}`;

export function useUSDCApproval(amountUSDC?: number) {
    const { address } = useAccount();

    // Convert USDC amount to base units (6 decimals)
    const amount = amountUSDC ? parseUnits(amountUSDC.toString(), 6) : 0n;

    // Check current allowance
    const { data: allowance, refetch: refetchAllowance, isLoading: isCheckingAllowance } = useReadContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'allowance',
        args: address && ESCROW_ADDRESS ? [address, ESCROW_ADDRESS] : undefined,
        query: {
            enabled: !!address && !!ESCROW_ADDRESS && amount > 0n,
        },
    });

    // Approve transaction
    const {
        data: approvalHash,
        writeContract,
        writeContractAsync,
        isPending: isApproving,
        error: approvalError,
    } = useWriteContract();

    // Wait for approval confirmation
    const { isLoading: isConfirming, isSuccess: isApprovalConfirmed } =
        useWaitForTransactionReceipt({
            hash: approvalHash,
        });

    // Memoized approve function that doesn't change unless dependencies change
    const approve = useCallback(() => {
        console.log('🔵 approve() called', {
            address,
            escrow: ESCROW_ADDRESS,
            amount: amount.toString(),
            hasAddress: !!address,
            hasEscrow: !!ESCROW_ADDRESS,
            amountIsZero: amount === 0n,
        });
        
        if (!address || !ESCROW_ADDRESS || amount === 0n) {
            console.error('❌ Cannot approve: missing address, escrow, or amount', {
                address,
                escrow: ESCROW_ADDRESS,
                amount: amount.toString(),
            });
            return;
        }

        // Use unlimited approval (max uint256) for better UX after first approval
        const approvalAmount = parseUnits('1000000', 6); // 1 million USDC
        
        console.log('📤 Calling writeContract for approval', {
            usdcAddress: USDC_ADDRESS,
            escrowAddress: ESCROW_ADDRESS,
            approvalAmount: approvalAmount.toString(),
        });

        writeContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'approve',
            args: [ESCROW_ADDRESS, approvalAmount],
        });
        
        console.log('✅ writeContract called for approval');
    }, [address, amount, writeContract]);

    // Refetch allowance after a successful approval
    useEffect(() => {
        if (isApprovalConfirmed) {
            console.log('✅ Approval confirmed! Refetching allowance...');
            refetchAllowance();
        }
    }, [isApprovalConfirmed, refetchAllowance]);
    
    // Log approval state changes
    useEffect(() => {
        console.log('🔄 Approval state changed:', {
            isApproving,
            isConfirming,
            isApprovalConfirmed,
            approvalHash,
            approvalError: approvalError?.message,
        });
    }, [isApproving, isConfirming, isApprovalConfirmed, approvalHash, approvalError]);

    // Async approve function for better control flow
    const approveAsync = useCallback(async () => {
        console.log('🔵 approveAsync() called', {
            address,
            escrow: ESCROW_ADDRESS,
            amount: amount.toString(),
        });
        
        if (!address || !ESCROW_ADDRESS || amount === 0n) {
            const error = new Error('Cannot approve: missing address, escrow, or amount');
            console.error('❌', error.message);
            throw error;
        }

        const approvalAmount = parseUnits('1000000', 6); // 1 million USDC
        
        console.log('📤 Calling writeContractAsync for approval');
        
        try {
            const hash = await writeContractAsync({
                address: USDC_ADDRESS,
                abi: erc20Abi,
                functionName: 'approve',
                args: [ESCROW_ADDRESS, approvalAmount],
            });
            
            console.log('✅ Approval transaction sent:', hash);
            return hash;
        } catch (error: any) {
            console.error('❌ Approval transaction failed:', error);
            throw error;
        }
    }, [address, amount, writeContractAsync]);

    const needsApproval = (allowance || 0n) < amount;

    return {
        // State
        allowance: allowance || 0n,
        needsApproval,

        // Actions
        approve,
        approveAsync,
        refetchAllowance,

        // Loading states
        isApproving,
        isConfirming,
        isApprovalConfirmed,

        // Errors
        approvalError,

        // Transaction hash
        approvalHash,
    };
}
