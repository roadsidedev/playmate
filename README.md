# PlayMate

PlayMate is a skill-based PvP gaming and tournament infrastructure platform built onchain. 

It's designed for the kind of player that web3 gaming has mostly ignored: the competitive casual. You know the type... someone who plays chess, checkers, poker, or other classic games regularly, is genuinely good at it, and has never had a way to monetize that skill without getting tangled up in token speculation or complex mechanics.

## 🎮 How It Works

Players stake USDC, which is safely escrowed in a smart contract. They then compete in a match (like chess, checkers, or poker) against an opponent with a matching stake. 

When the match ends, the escrow contract automatically pays the winner. It's that simple. 

Gameplay runs entirely off-chain for speed and responsiveness, ensuring a smooth experience without lag. The signed results are then settled onchain for security and transparency. The platform earns a small fee per match. 

Auto matchmaking pairs players by stake size, and private invite codes allow direct matches between friends or communities.

## 🏆 Tournaments as a Service

The second layer of PlayMate is our Tournaments as a Service infrastructure. 

Anyone—a community, DAO, creator, or brand—can spin up a fully onchain tournament with absolutely no technical knowledge required. 

Hosts can configure:
- **Format**: Single elimination or Swiss.
- **Entry Type**: Free or paid.
- **Privacy Settings**: Public or invite-only.
- **Branding**: Custom visuals and themes.

Smart contracts handle all the heavy lifting: fund escrow and automated prize distribution. For paid tournaments, registration fees form the prize pool. For sponsored tournaments, hosts fund the prizes directly. The platform earns a percentage of each prize pool. 

Native livestreaming is supported, with prediction mechanics planned as a future layer.

## 🕹️ Supported Games

We're constantly expanding our library of skill-based games. Currently supported:

| Game | Details |
| :--- | :--- |
| **Chess** | Standard chess rules with a dedicated engine. |
| **Checkers** | Multiple variants including American, International, French, Brazilian, Turkish, and Russian. |
| **Poker** | Texas Hold'em and other popular variants. |

*More games are being added regularly.*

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
│   ├── frontend/         # Next.js web application
│   └── backend/          # Express.js API + Socket.io server
├── packages/
│   ├── contracts/        # Solidity smart contracts (Escrow & Tournaments)
│   ├── game-engine/      # Shared game logic and rules
│   ├── chess-engine/     # Chess specific logic
│   └── shared-types/     # Shared TypeScript types
└── ...
```

## 🏛️ System Architecture

The application is a monorepo with a React-based frontend, a Node.js backend, and Solidity smart contracts. The backend manages game logic, real-time communication via WebSockets, and interaction with the smart contracts. The frontend provides the user interface for playing games, managing tournaments, and interacting with the platform.

## 📝 Smart Contracts

Our smart contracts are the core of the on-chain game logic and tournament infrastructure. Key features include:

- **EIP-712 Signatures**: Game results are signed by a secure backend wallet, preventing on-chain disputes.
- **Role-Based Access Control**: Secure management roles for administration and fee collection.
- **Automated Settlement**: Trustless payout distribution for both individual matches and complex tournament structures.
- **Timeout Protection**: Mechanisms to allow players to reclaim funds if a game or tournament is abandoned.

## 🚀 Performance

The backend is optimized to handle high concurrency for smooth gameplay:

- **Optimized DB Connection Pool**: Efficient database interactions with prepared statements.
- **Redis Caching**: Significantly reduces database load for real-time state management.
- **Tuned Socket.io**: Fast dead connection detection and message compression for low-latency gameplay.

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
