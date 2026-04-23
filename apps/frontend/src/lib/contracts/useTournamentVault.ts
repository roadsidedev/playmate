import { useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { TOURNAMENT_VAULT_ABI } from '@playmate/shared-types';

export function useClaimableAmount(vaultAddress: `0x${string}` | undefined, userAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'claimableAmount',
        args: userAddress ? [userAddress] : undefined,
        query: {
            enabled: !!vaultAddress && !!userAddress,
        },
    });
}

export function useCanEmergencyRefund(vaultAddress: `0x${string}` | undefined, userAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'canEmergencyRefund',
        args: userAddress ? [userAddress] : undefined,
        query: {
            enabled: !!vaultAddress && !!userAddress,
        },
    });
}

export function useIsFinalized(vaultAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'isFinalized',
        query: {
            enabled: !!vaultAddress,
        },
    });
}

export function usePlayerDeposit(vaultAddress: `0x${string}` | undefined, userAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'playerDeposit',
        args: userAddress ? [userAddress] : undefined,
        query: {
            enabled: !!vaultAddress && !!userAddress,
        },
    });
}

export function useHasClaimed(vaultAddress: `0x${string}` | undefined, userAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'hasClaimed',
        args: userAddress ? [userAddress] : undefined,
        query: {
            enabled: !!vaultAddress && !!userAddress,
        },
    });
}

export function useHasEmergencyRefund(vaultAddress: `0x${string}` | undefined, userAddress: `0x${string}` | undefined) {
    return useReadContract({
        address: vaultAddress || '0x0000000000000000000000000000000000000000',
        abi: TOURNAMENT_VAULT_ABI,
        functionName: 'hasEmergencyRefund',
        args: userAddress ? [userAddress] : undefined,
        query: {
            enabled: !!vaultAddress && !!userAddress,
        },
    });
}

export function useClaimPrize(vaultAddress: `0x${string}` | undefined) {
    const { writeContractAsync, data: hash, ...rest } = useWriteContract();

    const claimPrize = async () => {
        if (!vaultAddress) throw new Error('Vault address required');
        return await writeContractAsync({
            address: vaultAddress,
            abi: TOURNAMENT_VAULT_ABI,
            functionName: 'claimPrize',
        });
    };

    return {
        claimPrize,
        writeContractAsync,
        hash,
        ...rest,
    };
}

export function useEmergencyRefund(vaultAddress: `0x${string}` | undefined) {
    const { writeContractAsync, data: hash, ...rest } = useWriteContract();

    const emergencyRefund = async () => {
        if (!vaultAddress) throw new Error('Vault address required');
        return await writeContractAsync({
            address: vaultAddress,
            abi: TOURNAMENT_VAULT_ABI,
            functionName: 'emergencyRefund',
        });
    };

    return {
        emergencyRefund,
        writeContractAsync,
        hash,
        ...rest,
    };
}

export function useTransactionConfirmation(txHash: `0x${string}` | undefined) {
    return useWaitForTransactionReceipt({
        hash: txHash,
        confirmations: 1,
        query: {
            enabled: !!txHash,
        },
    });
}

export function formatUSDC(amount: bigint): string {
    return (Number(amount) / 1_000_000).toFixed(2);
}
