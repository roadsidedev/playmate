# CheckersEscrowV4 Setup Guide

## Quick Start

The CheckersEscrowV4 contract has been deployed via Remix IDE with roles already configured. This guide helps you configure your backend and frontend to use the deployed contract.

## Environment Variables Setup

### Backend (Railway)

Add these variables to your Railway environment:

```bash
# Contract Configuration
CONTRACT_ADDRESS=<your-deployed-contract-address>
CHAIN_ID=84532
RPC_URL=https://sepolia.base.org

# Wallet Private Keys (4 separate wallets)
ADMIN_PRIVATE_KEY=<admin-wallet-private-key>
SIGNER_PRIVATE_KEY=<signer-wallet-private-key>
RELAYER_PRIVATE_KEY=<relayer-wallet-private-key>
FEE_COLLECTOR_PRIVATE_KEY=<fee-collector-wallet-private-key>

# Signature Configuration
SIGNATURE_VALIDITY_MINUTES=30
```

### Frontend (Vercel)

Add these variables to your Vercel environment:

```bash
# Contract Configuration
NEXT_PUBLIC_CHECKERS_ESCROW_ADDRESS=<your-deployed-contract-address>
NEXT_PUBLIC_CHAIN_ID=84532
NEXT_PUBLIC_RPC_URL=https://sepolia.base.org

# Token Address (Base Sepolia USDC)
NEXT_PUBLIC_USDC_ADDRESS=0x036CbD53842c5426634e7929541eC2318f3dCF7e
```

## Role Architecture

CheckersEscrowV4 uses 4 distinct roles:

1. **ADMIN** (`DEFAULT_ADMIN_ROLE`)
   - Manages contract configuration
   - Can pause/unpause contract
   - Configures token whitelisting
   - Emergency functions

2. **SIGNER** (`GAME_SIGNER_ROLE`)
   - Signs game results with EIP-712
   - Hot wallet (must be accessible by backend)
   - Used by `GameResultSigner` service

3. **RELAYER** (`RELAYER_ROLE`)
   - Executes gasless settlements
   - Hot wallet (must be accessible by backend)
   - Pays gas for player settlements

4. **FEE_COLLECTOR** (`FEE_COLLECTOR_ROLE`)
   - Receives platform fees
   - Can be cold wallet
   - Withdraws accumulated fees

## Deployment Checklist

- [ ] Contract deployed on Base Sepolia
- [ ] All 4 roles assigned to correct wallet addresses
- [ ] USDC token whitelisted on contract
- [ ] Minimum stake configured (e.g., 1 USDC)
- [ ] Backend environment variables configured
- [ ] Frontend environment variables configured
- [ ] Backend deployed and tested
- [ ] Frontend deployed and tested

## Testing

### 1. Backend Test

```bash
cd apps/backend
pnpm dev
```

Check logs for:

- ✅ Contract helper initialized
- ✅ GameResultSigner initialized with correct address

### 2. Frontend Test

```bash
cd apps/frontend
pnpm dev
```

Verify:

- ✅ Contract address loads correctly
- ✅ Wallet connection works
- ✅ USDC approval flow works

### 3. End-to-End Test

1. Create a test game with USDC
2. Join with second wallet
3. Complete game and verify settlement
4. Check fees accumulated correctly

## Contract Verification

If you need to verify the contract on Basescan:

```bash
cd packages/contracts
npx hardhat verify --network baseSepolia <CONTRACT_ADDRESS> <ADMIN_ADDRESS> <SIGNER_ADDRESS> <RELAYER_ADDRESS> <FEE_COLLECTOR_ADDRESS>
```

## Security Notes

⚠️ **Private Key Management**:

- Never commit private keys to git
- Use environment variables only
- Store in secure secret management (Railway/Vercel)
- Admin and Fee Collector can be cold storage
- Signer and Relayer must be hot (backend accessible)

⚠️ **Role Separation**:

- Each role should use a different wallet
- Limits blast radius if one key is compromised
- Follows principle of least privilege

## Troubleshooting

### Backend Issues

- Verify `CONTRACT_ADDRESS` matches deployed contract
- Check `SIGNER_PRIVATE_KEY` matches the address with `GAME_SIGNER_ROLE`
- Ensure `RELAYER_PRIVATE_KEY` matches the address with `RELAYER_ROLE`

### Frontend Issues

- Verify `NEXT_PUBLIC_CHECKERS_ESCROW_ADDRESS` is correct
- Check `NEXT_PUBLIC_CHAIN_ID=84532` for Base Sepolia
- Ensure USDC address is correct for Base Sepolia

### Contract Issues

- Verify roles are assigned: call `hasRole()` on contract
- Check token is whitelisted: call `isTokenWhitelisted(USDC_ADDRESS)`
- Verify minimum stake: call `minStakeAmount(USDC_ADDRESS)`
