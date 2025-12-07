import { Router, type Router as ExpressRouter } from "express";
import { db, users, games, leaderboard } from "../db";
import { desc, eq, inArray, or } from "drizzle-orm";
import { SignatureService } from "../services/SignatureService";
import { GameService } from "../services/GameService";
import { AppError } from "../middleware/errorHandler";
import { logger } from "../utils/logger";
// import { tournamentRouter } from "./tournaments";

export const apiRouter: ExpressRouter = Router();

const signatureService = new SignatureService();
const gameService = new GameService();

// Mount tournament routes (disabled until tournament feature is fully implemented)
// apiRouter.use("/tournaments", tournamentRouter);

// Helper function to convert bigints to strings for JSON serialization
function serializeBigInts(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === "bigint") return obj.toString();
  if (Array.isArray(obj)) return obj.map(serializeBigInts);
  if (typeof obj === "object") {
    const serialized: any = {};
    for (const key in obj) {
      serialized[key] = serializeBigInts(obj[key]);
    }
    return serialized;
  }
  return obj;
}

/**
 * Create or get user
 */
apiRouter.post("/users", async (req, res, next) => {
  try {
    const { farcaster_id, wallet_address } = req.body;

    if (!farcaster_id || !wallet_address) {
      throw new AppError(400, "farcaster_id and wallet_address required");
    }

    const walletAddress = wallet_address.toLowerCase();

    // Check if user exists
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.farcaster_id, farcaster_id));

    if (!user) {
      // Create new user
      [user] = await db
        .insert(users)
        .values({
          farcaster_id,
          wallet_address: walletAddress,
        })
        .returning();
    } else {
      // Update wallet address if changed
      if (user.wallet_address !== walletAddress) {
        [user] = await db
          .update(users)
          .set({ wallet_address: walletAddress, updated_at: new Date() })
          .where(eq(users.id, user.id))
          .returning();
      }
    }

    res.json({ success: true, data: serializeBigInts(user) });
  } catch (error) {
    next(error);
  }
});

/**
 * Get user stats by wallet address
 */
apiRouter.get("/users/:address/stats", async (req, res, next) => {
  try {
    const { address } = req.params;

    if (!address) {
      throw new AppError(400, "Wallet address is required");
    }

    // Find user by wallet address
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.wallet_address, address.toLowerCase()));

    if (!user) {
      // Return empty stats for new users
      return res.json({
        success: true,
        data: {
          totalGames: 0,
          totalWins: 0,
          totalLosses: 0,
          winRate: 0,
          totalEarned: 0,
          recentGames: [],
        },
      });
    }

    // Get recent competitive games (exclude free play)
    // Fetch games where user is either player1 or player2
    const recentGames = await db
      .select()
      .from(games)
      .where(
        or(
          eq(games.player1_id, user.id),
          eq(games.player2_id, user.id)
        )
      )
      .orderBy(desc(games.created_at))
      .limit(10);

    // Filter out free play games from stats
    const competitiveGames = recentGames.filter(game => game.game_mode !== "free_play");

    const totalGames = user.total_games;
    const totalWins = user.total_wins;
    const totalLosses = totalGames - totalWins;
    const winRate = totalGames > 0 ? (totalWins / totalGames) * 100 : 0;

    res.json({
      success: true,
      data: serializeBigInts({
        userId: user.id, // Include user ID for frontend comparison
        totalGames,
        totalWins,
        totalLosses,
        winRate,
        totalEarned: Number(user.total_earned) / 1_000_000, // Convert to USDC
        recentGames: competitiveGames,
      }),
    });
  } catch (error: any) {
    logger.error("Error fetching user stats:", error);
    next(error);
  }
});

/**
 * Get user dashboard data
 */
apiRouter.get("/dashboard/:userId", async (req, res, next) => {
  try {
    const { userId } = req.params;

    // Get user
    const [user] = await db.select().from(users).where(eq(users.id, userId));

    if (!user) {
      throw new AppError(404, "User not found");
    }

    // Get recent games
    const recentGames = await db
      .select()
      .from(games)
      .where(eq(games.player1_id, userId))
      .orderBy(desc(games.created_at))
      .limit(10);

    // Get active games
    const activeGames = await db
      .select()
      .from(games)
      .where(eq(games.player1_id, userId));

    // Calculate stats
    const totalGames = user.total_games;
    const totalWins = user.total_wins;
    const totalLosses = totalGames - totalWins;
    const winRate = totalGames > 0 ? (totalWins / totalGames) * 100 : 0;

    const stats = {
      total_games: totalGames,
      total_wins: totalWins,
      total_losses: totalLosses,
      total_earned: user.total_earned.toString(),
      total_staked: "0", // TODO: Calculate from transactions
      win_rate: winRate,
    };

    res.json({
      success: true,
      data: serializeBigInts({
        user,
        stats,
        recentGames,
        activeGames,
      }),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get leaderboard
 */
apiRouter.get("/leaderboard", async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;

    const leaderboardData = await db
      .select()
      .from(leaderboard)
      .orderBy(desc(leaderboard.total_earned))
      .limit(limit);

    res.json({ success: true, data: serializeBigInts(leaderboardData) });
  } catch (error) {
    next(error);
  }
});

/**
 * Get active games (waiting, matched, or playing)
 */
apiRouter.get("/games/active", async (req, res, next) => {
  try {
    const activeGames = await gameService.getActiveCompetitiveGames();
    res.json({ success: true, data: { games: serializeBigInts(activeGames) } });
  } catch (error: any) {
    logger.error("Error fetching active games:", error);
    next(error);
  }
});

/**
 * Get game details
 */
apiRouter.get("/games/:gameId", async (req, res, next) => {
  try {
    const { gameId } = req.params;

    // Optimized: Single query with JOINs instead of N+1 queries
    // Uses aliases to join users table twice (for player1 and player2)
    const { alias } = await import('drizzle-orm/pg-core');
    const player1 = alias(users, 'player1');
    const player2 = alias(users, 'player2');

    const result = await db
      .select({
        // Game fields
        id: games.id,
        rule_type: games.rule_type,
        stake: games.stake,
        status: games.status,
        player1_id: games.player1_id,
        player2_id: games.player2_id,
        winner_id: games.winner_id,
        current_turn: games.current_turn,
        board_state: games.board_state,
        contract_game_id: games.contract_game_id,
        invite_code: games.invite_code,
        matchmaking_type: games.matchmaking_type,
        game_mode: games.game_mode,
        ai_difficulty: games.ai_difficulty,
        paused_by: games.paused_by,
        paused_at: games.paused_at,
        created_at: games.created_at,
        started_at: games.started_at,
        ended_at: games.ended_at,
        // Player 1 fields
        player1_wallet_address: player1.wallet_address,
        player1_farcaster_id: player1.farcaster_id,
        // Player 2 fields
        player2_wallet_address: player2.wallet_address,
        player2_farcaster_id: player2.farcaster_id,
      })
      .from(games)
      .leftJoin(player1, eq(games.player1_id, player1.id))
      .leftJoin(player2, eq(games.player2_id, player2.id))
      .where(eq(games.id, gameId))
      .limit(1);

    if (!result.length) {
      throw new AppError(404, "Game not found");
    }

    res.json({
      success: true,
      data: serializeBigInts(result[0]),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Request winner signature (after game ends)
 */
apiRouter.post("/games/:gameId/sign-winner", async (req, res, next) => {
  try {
    const { gameId } = req.params;
    const { winner_address } = req.body;

    if (!winner_address) {
      throw new AppError(400, "winner_address required");
    }

    // Verify game exists and is completed
    const [game] = await db.select().from(games).where(eq(games.id, gameId));

    if (!game) {
      throw new AppError(404, "Game not found");
    }

    if (game.status !== "completed") {
      throw new AppError(400, "Game is not completed");
    }

    // Get winner user
    const [winner] = await db
      .select()
      .from(users)
      .where(eq(users.id, game.winner_id!));

    if (!winner) {
      throw new AppError(404, "Winner not found");
    }

    if (winner.wallet_address.toLowerCase() !== winner_address.toLowerCase()) {
      throw new AppError(400, "Winner address mismatch");
    }

    // Sign the winner report
    const signature = await signatureService.signWinnerReport(
      game.contract_game_id!,
      winner_address
    );

    res.json({ success: true, data: serializeBigInts(signature) });
  } catch (error) {
    next(error);
  }
});

/**
 * Get game details by invite code (for join flow)
 * GET /api/games/by-invite/:code
 */
apiRouter.get("/games/by-invite/:code", async (req, res, next) => {
  try {
    const { code } = req.params;

    if (!code || code.length !== 8) {
      throw new AppError(400, "Invalid invite code");
    }

    // Find game by invite code
    const [game] = await db
      .select()
      .from(games)
      .where(eq(games.invite_code, code.toUpperCase()));

    if (!game) {
      throw new AppError(404, "Game not found");
    }

    // Check if game is joinable
    if (game.status !== "waiting") {
      throw new AppError(400, `Game is not available to join (status: ${game.status})`);
    }

    // Convert stake to USDC format (divide by 1,000,000)
    const stakeUSDC = Number(game.stake) / 1_000_000;

    // Return simplified game details needed for joining
    const gameDetails = {
      id: game.id,
      contract_game_id: game.contract_game_id,
      rule_type: game.rule_type,
      stake: game.stake, // Original stake in smallest units
      stakeUSDC, // Formatted USDC amount
      status: game.status,
      matchmaking_type: game.matchmaking_type,
      host_id: game.player1_id,
      created_at: game.created_at,
    };

    res.json({
      success: true,
      data: serializeBigInts(gameDetails),
      timestamp: Date.now()
    });
  } catch (error) {
    logger.error("Error fetching game by invite code:", error);
    next(error);
  }
});

/**
 * Request EIP-712 signature for game result (CheckersEscrowV4)
 * 
 * POST /api/games/:gameId/sign-result
 * Body: { outcome: "host" | "opponent" | "draw" }
 * Headers: x-api-key (optional but recommended)
 */
apiRouter.post("/games/:gameId/sign-result", async (req, res, next) => {
  try {
    const { gameId } = req.params;
    const { outcome } = req.body;

    if (!outcome || !["host", "opponent", "draw"].includes(outcome)) {
      throw new AppError(400, "outcome must be 'host', 'opponent', or 'draw'");
    }

    // Verify game exists and is completed
    const [game] = await db.select().from(games).where(eq(games.id, gameId));

    if (!game) {
      throw new AppError(404, "Game not found");
    }

    if (game.status !== "completed") {
      throw new AppError(400, "Game is not completed");
    }

    if (!game.contract_game_id) {
      throw new AppError(400, "Game does not have a contract ID");
    }

    // SECURITY: Validate contract_game_id matches on-chain game state
    // This prevents malicious users from modifying database to steal funds
    try {
      const { createPublicClient, http } = await import('viem');
      const { baseSepolia } = await import('viem/chains');
      const { CHECKERS_ESCROW_V4_ABI } = await import('@onchain-checkers/shared-types');

      const client = createPublicClient({
        chain: baseSepolia,
        transport: http(),
      });

      const onChainGame = await client.readContract({
        address: process.env.CONTRACT_ADDRESS as `0x${string}`,
        abi: CHECKERS_ESCROW_V4_ABI,
        functionName: 'games',
        args: [BigInt(game.contract_game_id)],
      }) as any;

      // Verify host address matches
      const [player1] = await db.select().from(users).where(eq(users.id, game.player1_id));
      if (!player1) {
        throw new AppError(404, "Player 1 not found");
      }

      if (onChainGame.host.toLowerCase() !== player1.wallet_address.toLowerCase()) {
        logger.error('Contract game ID mismatch', {
          gameId: game.id,
          contractGameId: game.contract_game_id,
          expectedHost: player1.wallet_address,
          actualHost: onChainGame.host,
        });
        throw new AppError(400, "Contract game ID validation failed - host mismatch");
      }

      // Verify game is in PLAYING state on-chain
      if (onChainGame.state !== 2) { // 2 = PLAYING
        throw new AppError(400, `Game is not in PLAYING state on-chain (state: ${onChainGame.state})`);
      }

      logger.info('Contract game ID validated successfully', {
        gameId: game.id,
        contractGameId: game.contract_game_id,
        host: onChainGame.host,
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error('Failed to validate contract game ID', { error });
      throw new AppError(500, 'Failed to validate on-chain game state');
    }

    // Import GameResultSigner dynamically to avoid circular dependencies
    const { GameResultSigner, GameOutcome } = await import('../services/GameResultSigner');

    // Create signer instance
    const config = {
      chainId: parseInt(process.env.CHAIN_ID || '84532'),
      contractAddress: process.env.CONTRACT_ADDRESS || '',
      signerPrivateKey: process.env.SIGNER_PRIVATE_KEY || '',
      signatureValidityMinutes: parseInt(process.env.SIGNATURE_VALIDITY_MINUTES || '30'),
      redisUrl: process.env.REDIS_URL,
    };

    const gameResultSigner = new GameResultSigner(config);
    await gameResultSigner.connect();

    try {
      // Map outcome string to enum
      let outcomeEnum: typeof GameOutcome[keyof typeof GameOutcome];
      switch (outcome) {
        case 'host':
          outcomeEnum = GameOutcome.HOST_WINS;
          break;
        case 'opponent':
          outcomeEnum = GameOutcome.OPPONENT_WINS;
          break;
        case 'draw':
          outcomeEnum = GameOutcome.DRAW;
          break;
        default:
          throw new AppError(400, "Invalid outcome");
      }

      // Sign the game result with EIP-712
      const signedResult = await gameResultSigner.signGameResult(
        game.contract_game_id,
        outcomeEnum
      );

      res.json({
        success: true,
        data: {
          gameId: signedResult.gameId,
          outcome: outcome,
          deadline: signedResult.deadline,
          deadlineDate: new Date(parseInt(signedResult.deadline) * 1000).toISOString(),
          signature: signedResult.signature,
          signer: signedResult.signer,
        },
        timestamp: Date.now(),
      });
    } finally {
      await gameResultSigner.disconnect();
    }
  } catch (error) {
    logger.error("Error signing game result:", error);
    next(error);
  }
});


/**
 * Health check
 */
apiRouter.get("/health", (req, res) => {
  res.json({
    success: true,
    data: {
      status: "ok",
      timestamp: new Date().toISOString(),
      signerAddress: signatureService.getSignerAddress(),
    },
  });
});

/**
 * Memory monitoring endpoint - for debugging and alerts
 */
apiRouter.get("/metrics/memory", (req, res) => {
  const memUsage = process.memoryUsage();
  const v8 = require('v8');
  const heapStats = v8.getHeapStatistics();
  const heapLimit = heapStats.heap_size_limit;

  const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);
  const heapLimitMB = Math.round(heapLimit / 1024 / 1024);
  const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);
  const rssUsedMB = Math.round(memUsage.rss / 1024 / 1024);
  const externalMB = Math.round(memUsage.external / 1024 / 1024);

  const uptime = process.uptime();
  const uptimeHours = Math.floor(uptime / 3600);
  const uptimeMinutes = Math.floor((uptime % 3600) / 60);

  res.json({
    success: true,
    data: {
      heap: {
        used: heapUsedMB,
        total: heapTotalMB,
        limit: heapLimitMB,
        percentage: heapPercentage,
      },
      process: {
        rss: rssUsedMB,
        external: externalMB,
      },
      status: heapPercentage > 80 ? "CRITICAL" : heapPercentage > 70 ? "WARNING" : "OK",
      uptime: `${uptimeHours}h ${uptimeMinutes}m`,
      timestamp: new Date().toISOString(),
    },
  });
});

/**
 * Comprehensive health check endpoint
 * PRODUCTION: Used by load balancers and monitoring systems
 */
apiRouter.get("/metrics/health", async (req, res) => {
  try {
    const { isDatabaseHealthy } = await import("../db");
    const { redisService } = await import("../services/RedisService");
    const { aiMoveQueue } = await import("../utils/AIMoveQueue");
    const { databaseCircuitBreaker, redisCircuitBreaker } = await import("../utils/circuitBreaker");

    const memUsage = process.memoryUsage();
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;
    const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);

    const dbHealthy = isDatabaseHealthy();
    const redisHealthy = redisService.isReady();
    const memoryHealthy = heapPercentage < 90; // Critical at 90% of limit

    const aiQueueStats = aiMoveQueue.getStats();
    const dbCircuitStats = databaseCircuitBreaker.getStats();
    const redisCircuitStats = redisCircuitBreaker.getStats();

    // Overall health status
    const isHealthy = dbHealthy && memoryHealthy;
    const status = isHealthy ? "healthy" : "unhealthy";
    const httpStatus = isHealthy ? 200 : 503;

    res.status(httpStatus).json({
      success: isHealthy,
      status,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {
        database: {
          status: dbHealthy ? "up" : "down",
          circuit: dbCircuitStats.state,
        },
        redis: {
          status: redisHealthy ? "up" : "down",
          circuit: redisCircuitStats.state,
        },
        memory: {
          status: memoryHealthy ? "ok" : "critical",
          heapPercentage,
          heapUsedMB: Math.round(memUsage.heapUsed / 1024 / 1024),
          heapTotalMB: Math.round(memUsage.heapTotal / 1024 / 1024),
        },
        aiQueue: {
          queueLength: aiQueueStats.queueLength,
          processing: aiQueueStats.processing,
          utilization: `${aiQueueStats.utilizationPercent}%`,
        },
      },
    });
  } catch (error: any) {
    logger.error("Health check error:", error);
    res.status(500).json({
      success: false,
      status: "error",
      message: error.message,
    });
  }
});
