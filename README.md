# Onchain Checkers

A Farcaster Mini App for skill-based, real-money multiplayer checkers where players stake USDC on Base network.

## 🎮 Features

- **Real-time Multiplayer Checkers** with WebSocket synchronization
- **6 Rule Variants**: American, International, French, Brazilian, Turkish, Russian
- **USDC Staking** on Base network with smart contract escrow
- **Matchmaking**: Auto-match or invite friends via room code
- **Winner Takes All**: 99.5% payout, 0.5% platform fee
- **Farcaster Integration**: Seamless auth and social sharing

## 📁 Monorepo Structure

```
onchain-checkers/
├── apps/
│   ├── frontend/          # Next.js Farcaster mini app
│   └── backend/           # Express.js API + Socket.io server
├── packages/
│   ├── contracts/         # Hardhat smart contracts
│   ├── shared-types/      # Shared TypeScript types
│   └── game-engine/       # Checkers rule engine
├── turbo.json            # Turborepo configuration
└── pnpm-workspace.yaml   # pnpm workspace configuration
```

## 🚀 Quick Start

### Prerequisites

- Node.js >= 18.0.0
- pnpm >= 8.0.0
- A Neon Postgres database
- An RPC provider for Base network

### Installation

```bash
# Install dependencies
pnpm install

# Set up environment variables (see .env.example files)
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
cp packages/contracts/.env.example packages/contracts/.env

# Run database migrations
cd apps/backend
pnpm db:migrate

# Deploy smart contract (testnet)
cd packages/contracts
pnpm deploy:testnet
```

### Development

```bash
# Start all services in development mode
pnpm dev

# Or run individual services:
pnpm --filter @onchain-checkers/frontend dev
pnpm --filter @onchain-checkers/backend dev
```

### Build

```bash
# Build all packages
pnpm build
```

## 🧪 Testing

```bash
# Run all tests
pnpm test

# Test smart contracts
pnpm --filter @onchain-checkers/contracts test

# Test backend
pnpm --filter @onchain-checkers/backend test
```

## 📦 Packages

### Frontend (`apps/frontend`)
Next.js app with Farcaster Frame SDK, TailwindCSS, and wagmi for wallet integration.

### Backend (`apps/backend`)
Express.js server with Socket.io for real-time gameplay, Farcaster auth, and smart contract monitoring.

### Contracts (`packages/contracts`)
Solidity smart contract for USDC escrow, deployed on Base network.

### Game Engine (`packages/game-engine`)
Rule configurations and move validation logic for all 6 checkers variants.

### Shared Types (`packages/shared-types`)
TypeScript types shared across all packages.

## 🔐 Environment Variables

See individual `.env.example` files in each package for required environment variables.

## 🎯 Farcaster MiniApp Deployment

Onchain Checkers is configured as a Farcaster MiniApp. For detailed deployment instructions, see:

📖 **[FARCASTER_MINIAPP_DEPLOYMENT.md](./FARCASTER_MINIAPP_DEPLOYMENT.md)**

Quick steps:
1. Set `NEXT_PUBLIC_APP_URL` to your production HTTPS URL
2. Deploy frontend and backend
3. Register your app in Farcaster developer portal using `/public/logo.png`
4. Share your app URL in Farcaster - it will display as an interactive frame

The app automatically detects Farcaster context and loads user profiles (avatars, display names) when opened within Farcaster clients.

## ⚡ Production Optimization (1000 Concurrent Players)

The backend is optimized to handle 1000 concurrent players with full-strength AI (depth 4). For deployment configuration and performance tuning, see:

📖 **[docs/PRODUCTION_OPTIMIZATION.md](./docs/PRODUCTION_OPTIMIZATION.md)**

**Railway Configuration** (Recommended):
```bash
# Environment Variables
NODE_OPTIONS=--max-old-space-size=2048 --expose-gc
AI_MOVE_CONCURRENCY=10

# Resource Requirements
Memory: 2GB minimum (4GB for peak loads)
CPU: 2 vCPUs minimum
```

**Key Optimizations**:
- **AI Depth**: 4 (full strength)
- **AI Concurrency**: 10 parallel calculations
- **Database Pool**: 20 connections
- **Expected Memory Usage**: 1200-1500MB under load

## 📄 License

MIT

## 🤝 Contributing

Contributions welcome! Please open an issue or PR.
roadsidelab