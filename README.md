# Playmate

Playmate is a skill-based, real-money checkers and chess platform built on the Base network, designed to be played as a Farcaster Mini App.

## 🎮 Key Features

- **Dual Game Modes**: Play classic Checkers (6 variants) or Chess.
- **Real-time Multiplayer**: WebSocket synchronization for seamless gameplay.
- **USDC Staking**: Smart contract escrow for secure, on-chain wagering.
- **Tournament System**: On-chain tournaments with Single Elimination and Swiss formats.
- **Gasless Settlement**: Optional relayer for gas-free prize claims.
- **AI Opponent**: Practice against a configurable AI with a managed queue system.
- **Farcaster Integration**: Seamless authentication and social features.
- **Performance Optimized**: Engineered to support over 1000 concurrent players.

## 🕹️ Game Modes

| Game | Variants/Details |
| :--- | :--- |
| **Checkers** | American, International, French, Brazilian, Turkish, Russian |
| **Chess** | Standard chess rules with a dedicated engine |

## 🛠️ Tech Stack

| Category | Technology |
| :--- | :--- |
| **Frontend** | Next.js 14, React, TypeScript, TailwindCSS, Privy, Wagmi |
| **Backend** | Express.js, Socket.io, Drizzle ORM, PostgreSQL, Redis |
| **Smart Contracts** | Solidity, Hardhat, OpenZeppelin |
| **Deployment** | Vercel (Frontend), Railway (Backend), Neon (DB), Upstash (Redis) |
| **Blockchain** | Base, Base Sepolia |

## 📁 Monorepo Structure

```
/playmate
├── apps/
│   ├── frontend/         # Next.js Farcaster mini app
│   └── backend/          # Express.js API + Socket.io server
├── packages/
│   ├── contracts/        # Solidity smart contracts (CheckersEscrowV4)
│   ├── game-engine/      # Checkers rule engine
│   ├── chess-engine/     # Chess game logic
│   └── shared-types/     # Shared TypeScript types
└── ...
```

## 🏛️ System Architecture

The application is a monorepo with a React-based frontend, a Node.js backend, and Solidity smart contracts. The backend manages game logic, real-time communication via WebSockets, and interaction with the smart contracts. The frontend provides the user interface for playing the game and interacting with the Farcaster platform.

## 📝 Smart Contract (CheckersEscrowV4)

The `CheckersEscrowV4` contract is the core of the on-chain game logic. It features:

- **EIP-712 Signatures**: Game results are signed by a secure backend wallet, preventing on-chain disputes.
- **Role-Based Access Control**: `ADMIN`, `GAME_SIGNER`, `RELAYER`, and `FEE_COLLECTOR` roles for secure management.
- **Dual Settlement**: Players can either self-settle their games or use a gasless relayer for convenience.
- **Timeout Protection**: A 24-hour timeout allows players to reclaim funds if a game is abandoned.

## 🚀 Performance

The backend is optimized to handle over 1000 concurrent players through:

- **Increased Node.js Heap Size**: 6GB allocated for game states.
- **Optimized DB Connection Pool**: 20 connections with prepared statements.
- **Redis Caching**: Reduces database load by up to 90%.
- **Tuned Socket.io**: Faster dead connection detection and message compression.
- **Concurrent AI Move Queue**: Processes up to 10 AI moves simultaneously.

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
```

## 🧪 Testing

```bash
# Run all tests
pnpm test

# Test smart contracts
pnpm --filter @playmate/contracts test

# Test backend
pnpm --filter @playmate/backend test
```

