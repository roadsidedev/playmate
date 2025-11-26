/**
 * @fileoverview Production-grade EIP-712 signing service for CheckersEscrowV4
 * @module GameResultSigner
 *
 * SECURITY FEATURES:
 * - EIP-712 structured data signing
 * - Rate limiting per game/user
 * - Signature expiry management
 * - Audit logging with Winston
 * - Nonce tracking to prevent replays
 * - Environment-based configuration
 *
 * @requires ethers ^6.x
 * @requires ioredis ^5.x
 * @requires winston ^3.x
 */

import { ethers } from "ethers";
import Redis from "ioredis";
import { createLogger } from "../utils/logger";

const logger = createLogger("GameResultSigner");

// ═══════════════════════════════════════════════════════════════════════════
// TYPES & INTERFACES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Game outcome enum matching smart contract
 */
export enum GameOutcome {
  HOST_WINS = 1,
  OPPONENT_WINS = 2,
  DRAW = 3,
}

/**
 * EIP-712 Domain definition for CheckersEscrowV4
 */
interface EIP712Domain {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: string;
}

/**
 * Game result message structure
 */
interface GameResult {
  gameId: bigint;
  outcome: GameOutcome;
  deadline: bigint;
}

/**
 * Typed signature response
 */
export interface SignedGameResult {
  gameId: string;
  outcome: GameOutcome;
  deadline: string;
  signature: string;
  signer: string;
  timestamp: number;
}

/**
 * Configuration interface
 */
interface SignerConfig {
  chainId: number;
  contractAddress: string;
  signerPrivateKey: string;
  signatureValidityMinutes: number;
  redisUrl?: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN SIGNER CLASS
// ═══════════════════════════════════════════════════════════════════════════

export class GameResultSigner {
  private wallet: ethers.Wallet;
  private domain: EIP712Domain;
  private redis: Redis | null = null;
  private config: SignerConfig;

  // EIP-712 Type definition (must match smart contract)
  private readonly types = {
    GameResult: [
      { name: "gameId", type: "uint256" },
      { name: "outcome", type: "uint8" },
      { name: "deadline", type: "uint256" },
    ],
  };

  /**
   * Initialize the signer with configuration
   * @param config Signer configuration object
   */
  constructor(config: SignerConfig) {
    this.config = config;

    this.wallet = new ethers.Wallet(config.signerPrivateKey);

    // EIP-712 Domain (must match contract constructor)
    this.domain = {
      name: "CheckersPvPEscrow",
      version: "4",
      chainId: config.chainId,
      verifyingContract: config.contractAddress,
    };

    // Initialize Redis for rate limiting and nonce tracking (optional)
    if (config.redisUrl) {
      this.redis = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy(times: number) {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
      });

      this.redis.on("error", (err: Error) => {
        logger.error("Redis connection error", { error: err.message });
      });

      this.redis.on("connect", () => {
        logger.info("Redis connected successfully");
      });
    }

    logger.info("GameResultSigner initialized", {
      signer: this.wallet.address,
      chainId: config.chainId,
      contract: config.contractAddress,
      redisEnabled: !!config.redisUrl,
    });
  }

  /**
   * Connect to Redis (if configured)
   */
  async connect(): Promise<void> {
    if (this.redis && this.redis.status !== "ready") {
      try {
        await this.redis.connect();
      } catch (error) {
        logger.warn("Failed to connect to Redis, continuing without it", {
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }
  }

  /**
   * Disconnect from Redis
   */
  async disconnect(): Promise<void> {
    if (this.redis && this.redis.status === "ready") {
      try {
        await this.redis.quit();
      } catch (error) {
        logger.error("Error disconnecting from Redis", {
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CORE SIGNING LOGIC
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Sign a game result with EIP-712
   * @param gameId Unique game identifier
   * @param outcome Game outcome (1=Host, 2=Opponent, 3=Draw)
   * @returns Signed result with signature
   */
  async signGameResult(
    gameId: bigint | string | number,
    outcome: GameOutcome,
  ): Promise<SignedGameResult> {
    const startTime = Date.now();

    // Convert gameId to bigint
    const gameIdBigInt = BigInt(gameId);

    // Validate inputs
    this._validateGameId(gameIdBigInt);
    this._validateOutcome(outcome);

    // Check rate limits (if Redis available)
    await this._checkRateLimit(gameIdBigInt);

    // Check if already signed (prevent double-signing)
    await this._checkDuplicateSignature(gameIdBigInt);

    // Calculate deadline (current time + validity period)
    const deadline = BigInt(
      Math.floor(Date.now() / 1000) + this.config.signatureValidityMinutes * 60,
    );

    // Ensure deadline meets contract minimum (5 minutes)
    const minimumDeadline = BigInt(Math.floor(Date.now() / 1000) + 5 * 60);
    if (deadline < minimumDeadline) {
      throw new Error(
        "Signature validity period too short. Minimum 5 minutes required.",
      );
    }

    // Construct message
    const message: GameResult = {
      gameId: gameIdBigInt,
      outcome,
      deadline,
    };

    try {
      // Sign using EIP-712
      const signature = await this.wallet.signTypedData(
        this.domain,
        this.types,
        message,
      );

      // Store signature metadata in Redis (if available)
      await this._storeSignatureMetadata(
        gameIdBigInt,
        outcome,
        deadline,
        signature,
      );

      const result: SignedGameResult = {
        gameId: gameIdBigInt.toString(),
        outcome,
        deadline: deadline.toString(),
        signature,
        signer: this.wallet.address,
        timestamp: Date.now(),
      };

      // Audit log
      logger.info("Game result signed", {
        gameId: gameIdBigInt.toString(),
        outcome,
        deadline: deadline.toString(),
        signer: this.wallet.address,
        duration: Date.now() - startTime,
      });

      return result;
    } catch (error) {
      logger.error("Failed to sign game result", {
        gameId: gameIdBigInt.toString(),
        outcome,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      throw error;
    }
  }

  /**
   * Batch sign multiple game results (for efficiency)
   * @param games Array of game results to sign
   * @returns Array of signed results
   */
  async batchSignGameResults(
    games: Array<{ gameId: bigint | string | number; outcome: GameOutcome }>,
  ): Promise<SignedGameResult[]> {
    logger.info("Batch signing started", { count: games.length });

    const results = await Promise.allSettled(
      games.map(({ gameId, outcome }) => this.signGameResult(gameId, outcome)),
    );

    const successful = results.filter(
      (r): r is PromiseFulfilledResult<SignedGameResult> =>
        r.status === "fulfilled",
    );
    const failed = results.filter((r) => r.status === "rejected");

    logger.info("Batch signing completed", {
      total: games.length,
      successful: successful.length,
      failed: failed.length,
    });

    if (failed.length > 0) {
      logger.error("Some signatures failed in batch", {
        failures: failed.map((f) => (f as PromiseRejectedResult).reason),
      });
    }

    return successful.map((r) => r.value);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VERIFICATION & VALIDATION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Verify a signature is valid (for testing/debugging)
   * @param signedResult Signed game result to verify
   * @returns True if signature is valid
   */
  async verifySignature(signedResult: SignedGameResult): Promise<boolean> {
    try {
      const message: GameResult = {
        gameId: BigInt(signedResult.gameId),
        outcome: signedResult.outcome,
        deadline: BigInt(signedResult.deadline),
      };

      const recoveredAddress = ethers.verifyTypedData(
        this.domain,
        this.types,
        message,
        signedResult.signature,
      );

      const isValid =
        recoveredAddress.toLowerCase() === this.wallet.address.toLowerCase();

      logger.info("Signature verification", {
        gameId: signedResult.gameId,
        isValid,
        recoveredAddress,
        expectedAddress: this.wallet.address,
      });

      return isValid;
    } catch (error) {
      logger.error("Signature verification failed", {
        gameId: signedResult.gameId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      return false;
    }
  }

  /**
   * Check if a signature has expired
   * @param signedResult Signed game result
   * @returns True if expired
   */
  isSignatureExpired(signedResult: SignedGameResult): boolean {
    const deadline = BigInt(signedResult.deadline);
    const currentTimestamp = BigInt(Math.floor(Date.now() / 1000));
    return currentTimestamp > deadline;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIVATE HELPER METHODS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Validate game ID
   */
  private _validateGameId(gameId: bigint): void {
    if (gameId <= 0n) {
      throw new Error(`Invalid game ID: ${gameId}. Must be > 0.`);
    }

    // Check for reasonable bounds (prevent overflow)
    const MAX_GAME_ID = BigInt("0xFFFFFFFFFFFFFFFFFFFFFFFF"); // 2^96 - 1
    if (gameId > MAX_GAME_ID) {
      throw new Error(`Game ID too large: ${gameId}`);
    }
  }

  /**
   * Validate outcome value
   */
  private _validateOutcome(outcome: GameOutcome): void {
    if (
      ![
        GameOutcome.HOST_WINS,
        GameOutcome.OPPONENT_WINS,
        GameOutcome.DRAW,
      ].includes(outcome)
    ) {
      throw new Error(`Invalid outcome: ${outcome}. Must be 1, 2, or 3.`);
    }
  }

  /**
   * Check rate limits (prevent spam/DoS)
   */
  private async _checkRateLimit(gameId: bigint): Promise<void> {
    if (!this.redis || this.redis.status !== "ready") return;

    try {
      const key = `ratelimit:game:${gameId}`;
      const count = await this.redis.incr(key);

      if (count === 1) {
        // First request, set expiry (e.g., 1 hour)
        await this.redis.expire(key, 3600);
      }

      // Allow max 5 signature requests per game per hour
      if (count > 5) {
        logger.warn("Rate limit exceeded", {
          gameId: gameId.toString(),
          count,
        });
        throw new Error(`Rate limit exceeded for game ${gameId}`);
      }
    } catch (error) {
      // Log but don't fail if Redis is unavailable
      if (
        error instanceof Error &&
        !error.message.includes("Rate limit exceeded")
      ) {
        logger.warn("Rate limit check failed, continuing without it", {
          error: error.message,
        });
      } else {
        throw error;
      }
    }
  }

  /**
   * Check if game already has a valid signature
   */
  private async _checkDuplicateSignature(gameId: bigint): Promise<void> {
    if (!this.redis || this.redis.status !== "ready") return;

    try {
      const key = `signature:${gameId}`;
      const existing = await this.redis.get(key);

      if (existing) {
        const data = JSON.parse(existing);
        const deadline = BigInt(data.deadline);
        const currentTime = BigInt(Math.floor(Date.now() / 1000));

        // If existing signature is still valid, prevent duplicate
        if (currentTime < deadline) {
          logger.warn("Duplicate signature attempt", {
            gameId: gameId.toString(),
            existingDeadline: deadline.toString(),
          });
          throw new Error(`Game ${gameId} already has a valid signature`);
        }
      }
    } catch (error) {
      // Log but don't fail if Redis is unavailable
      if (
        error instanceof Error &&
        !error.message.includes("already has a valid signature")
      ) {
        logger.warn("Duplicate check failed, continuing without it", {
          error: error.message,
        });
      } else {
        throw error;
      }
    }
  }

  /**
   * Store signature metadata in Redis for tracking
   */
  private async _storeSignatureMetadata(
    gameId: bigint,
    outcome: GameOutcome,
    deadline: bigint,
    signature: string,
  ): Promise<void> {
    if (!this.redis || this.redis.status !== "ready") return;

    try {
      const key = `signature:${gameId}`;
      const data = JSON.stringify({
        outcome,
        deadline: deadline.toString(),
        signature,
        signer: this.wallet.address,
        timestamp: Date.now(),
      });

      // Store with TTL equal to signature validity + 1 day buffer
      const ttl = this.config.signatureValidityMinutes * 60 + 86400;
      await this.redis.setex(key, ttl, data);
    } catch (error) {
      // Log but don't fail if Redis is unavailable
      logger.warn("Failed to store signature metadata", {
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // UTILITY METHODS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Get the signer's address
   */
  getSignerAddress(): string {
    return this.wallet.address;
  }

  /**
   * Get the EIP-712 domain
   */
  getDomain(): EIP712Domain {
    return { ...this.domain };
  }

  /**
   * Get current configuration (sensitive data redacted)
   */
  getConfig(): Omit<SignerConfig, "signerPrivateKey"> {
    const { signerPrivateKey, ...safeConfig } = this.config;
    return safeConfig;
  }

  /**
   * Check if Redis is connected and ready
   */
  isRedisReady(): boolean {
    if (!this.redis) return false;
    return this.redis.status === "ready";
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// FACTORY FUNCTION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a signer instance from environment variables
 * @returns Configured GameResultSigner instance
 */
export function createSignerFromEnv(): GameResultSigner {
  const config: SignerConfig = {
    chainId: parseInt(process.env.CHAIN_ID || "84532"), // Base Sepolia by default
    contractAddress: process.env.CONTRACT_ADDRESS || "",
    signerPrivateKey: process.env.SIGNER_PRIVATE_KEY || "",
    signatureValidityMinutes: parseInt(
      process.env.SIGNATURE_VALIDITY_MINUTES || "30",
    ),
    redisUrl: process.env.REDIS_URL,
  };

  // Validate required config
  if (!config.contractAddress) {
    throw new Error("CONTRACT_ADDRESS environment variable is required");
  }
  if (!config.signerPrivateKey) {
    throw new Error("SIGNER_PRIVATE_KEY environment variable is required");
  }

  return new GameResultSigner(config);
}
