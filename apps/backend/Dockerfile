# Build stage
FROM node:22-alpine AS builder

# Enable pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Set working directory to monorepo root
WORKDIR /app

# Copy root package files and tsconfig
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./

# Copy all package.json files from workspace
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/game-engine/package.json ./packages/game-engine/
COPY packages/chess-engine/package.json ./packages/chess-engine/
COPY packages/poker-engine/package.json ./packages/poker-engine/
COPY apps/backend/package.json ./apps/backend/

# Install all dependencies
RUN pnpm install --frozen-lockfile

# Copy all source code and tsconfig files
COPY packages/shared-types ./packages/shared-types
COPY packages/game-engine ./packages/game-engine
COPY packages/chess-engine ./packages/chess-engine
COPY packages/poker-engine ./packages/poker-engine
COPY apps/backend ./apps/backend

# Build workspace packages
RUN pnpm --filter @playmate/shared-types build
RUN pnpm --filter @playmate/game-engine build
RUN pnpm --filter @playmate/chess-engine build
RUN pnpm --filter @playmate/poker-engine build
RUN pnpm --filter @playmate/backend build

# Production stage
FROM node:22-alpine

# Enable pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy package files and tsconfig
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/game-engine/package.json ./packages/game-engine/
COPY packages/chess-engine/package.json ./packages/chess-engine/
COPY packages/poker-engine/package.json ./packages/poker-engine/
COPY apps/backend/package.json ./apps/backend/

# Install production dependencies only
RUN pnpm install --prod --frozen-lockfile

# Copy built files from builder
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/shared-types/package.json ./packages/shared-types/package.json
COPY --from=builder /app/packages/game-engine/dist ./packages/game-engine/dist
COPY --from=builder /app/packages/game-engine/package.json ./packages/game-engine/package.json
COPY --from=builder /app/packages/chess-engine/dist ./packages/chess-engine/dist
COPY --from=builder /app/packages/chess-engine/package.json ./packages/chess-engine/package.json
COPY --from=builder /app/packages/poker-engine/dist ./packages/poker-engine/dist
COPY --from=builder /app/packages/poker-engine/package.json ./packages/poker-engine/package.json
COPY --from=builder /app/apps/backend/drizzle ./apps/backend/drizzle
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist

# Set working directory to backend
WORKDIR /app/apps/backend

# Expose port
EXPOSE 3001

# Start the server
CMD ["node", "dist/index.js"]
