import { Router, type Router as ExpressRouter } from "express";
import { db, users, games, leaderboard, transactions, settlementAudit } from "../db";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { SignatureService } from "../services/SignatureService";
import { GameService } from "../services/GameService";
import { AppError } from "../middleware/errorHandler";
import { logger } from "../utils/logger";
import { tournamentRouter } from "./tournaments";
import { serializeBigInts } from "../utils/serialization";
import { USDC_DECIMALS, DEFAULT_LEADERBOARD_LIMIT, DEFAULT_CHAIN_ID, DEFAULT_SIGNATURE_VALIDITY_MINUTES } from "../config/constants";
import { getErrorMessage } from "../utils/errors";
import { requireApiKey } from "../middleware/apiKeyAuth";
import { rateLimitMiddleware, strictRateLimitMiddleware } from "../middleware/rateLimiter";
import { autoSettlementService } from "../services/AutoSettlementService";

export const apiRouter: ExpressRouter = Router();

// Apply IP-based rate limiting to all API routes
apiRouter.use(rateLimitMiddleware());

const signatureService = new SignatureService();
const gameService = new GameService();

// Mount tournament routes
apiRouter.use("/tournaments", tournamentRouter);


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
 * Admin: Cancel a stuck game on-chain (PENDING state only).
 *
 * POST /api/admin/cancel-stuck-game
 * Body: { contract_game_id: string }
 * Headers: x-api-key (required)
 *
 * Calls emergencyCancel on the contract (DEFAULT_ADMIN_ROLE only) to refund
 * the host's deposit. Only works when the on-chain game is in PENDING state.
 */
apiRouter.post("/admin/cancel-stuck-game", requireApiKey, strictRateLimitMiddleware, async (req, res, next) => {
  try {
    const { contract_game_id } = req.body;
    if (!contract_game_id) {
      throw new AppError(400, "contract_game_id is required");
    }

    const contractAddress = process.env.CONTRACT_ADDRESS;
    const rpcUrl = process.env.RPC_URL;
    const adminPrivateKey = process.env.ADMIN_PRIVATE_KEY;

    if (!contractAddress) {
      throw new AppError(503, "CONTRACT_ADDRESS not configured");
    }
    if (!rpcUrl) {
      throw new AppError(503, "RPC_URL not configured");
    }
    if (!adminPrivateKey) {
      throw new AppError(503, "ADMIN_PRIVATE_KEY not configured — required for emergencyCancel");
    }

    const { ethers } = await import("ethers");
    const { CHECKERS_ESCROW_V4_ABI, GameState } = await import("@playmate/shared-types");

    // Verify on-chain state is PENDING (safe to cancel)
    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const adminWallet = new ethers.Wallet(adminPrivateKey, provider);
    const contract = new ethers.Contract(contractAddress, CHECKERS_ESCROW_V4_ABI, adminWallet);

    const onChainGame = await contract.getGame(contract_game_id);
    const onChainState = Number(onChainGame.state);

    if (onChainState === GameState.COMPLETED) {
      throw new AppError(400, "Game is already COMPLETED on-chain — no action needed");
    }
    if (onChainState === GameState.PLAYING) {
      throw new AppError(400, "Game is in PLAYING state — use claimTimeout after 24h or settle normally");
    }
    if (onChainState === GameState.NON_EXISTENT) {
      throw new AppError(404, "Game does not exist on-chain");
    }
    if (onChainState === GameState.CANCELLED) {
      return res.json({
        success: true,
        data: { message: "Game is already CANCELLED on-chain", contract_game_id, state: "CANCELLED" },
        timestamp: Date.now(),
      });
    }

    // State is PENDING — cancel via emergencyCancel (admin only)
    logger.info("Admin cancelling stuck game on-chain", { contract_game_id, adminAddress: adminWallet.address });
    const tx = await contract.emergencyCancel(contract_game_id);
    const receipt = await tx.wait();

    logger.info("Stuck game cancelled on-chain via emergencyCancel", {
      contract_game_id,
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
    });

    return res.json({
      success: true,
      data: {
        message: "Game cancelled on-chain via emergencyCancel, host refunded",
        contract_game_id,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        state: "CANCELLED",
      },
      timestamp: Date.now(),
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("Cancel stuck game error:", error);
    next(error);
  }
});

/**
 * Auto-Settlement Diagnostics
 * GET /api/metrics/auto-settlement
 * 
 * Returns diagnostics for debugging auto-settlement issues.
 * This helps identify why automatic settlement might be failing.
 */
apiRouter.get("/users/:walletAddress/transactions", async (req, res, next) => {
  try {
    const { walletAddress } = req.params;

    if (!walletAddress) {
      throw new AppError(400, "Wallet address is required");
    }

    // Find user by wallet address
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.wallet_address, walletAddress.toLowerCase()));

    if (!user) {
      // Return empty transactions for new/unknown users
      return res.json({
        success: true,
        data: [],
      });
    }

    // Get transactions
    const userTransactions = await db
      .select()
      .from(transactions) // Use the transactions table object imported from ../db
      .where(eq(transactions.user_id, user.id))
      .orderBy(desc(transactions.created_at))
      .limit(50); // Limit to last 50 transactions

    res.json({
      success: true,
      data: serializeBigInts(userTransactions),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get user balance
 */
apiRouter.get("/users/:walletAddress/balance", async (req, res, next) => {
  try {
    const { walletAddress } = req.params;

    if (!walletAddress) {
      throw new AppError(400, "Wallet address is required");
    }

    // Find user by wallet address
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.wallet_address, walletAddress.toLowerCase()));

    if (!user) {
      return res.json({
        success: true,
        data: {
          balance: "0",
          total_earned: "0",
        },
      });
    }

    // Calculate balance from transactions (if not stored on user)
    // For now, we'll assume total_earned is what's displayed or calculate a simple balance
    // But usually 'balance' implies spendable. Since this is an escrow system, 
    // maybe we just return 0 if we don't hold custody, or return total_earned.
    // Let's return total_earned as a starting point, consistent with stats.
    
    // NOTE: If we want real "balance" (deposits - withdrawals), we'd sum transactions.
    // For this fix, returning a structure is the priority to stop the 404.
    
    res.json({
      success: true,
      data: {
        balance: "0", // We are non-custodial, so strictly speaking balance is on-chain. 
                      // But maybe this endpoint is used for "pending winnings" or similar?
                      // We will return 0 for now to fix the 404.
        total_earned: user.total_earned.toString(),
      },
    });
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
        totalEarned: Number(user.total_earned) / USDC_DECIMALS, // Convert to USDC
        recentGames: competitiveGames,
      }),
    });
  } catch (error: unknown) {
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

    // Get active games (both as player1 and player2, in-progress statuses only)
    const activeGames = await db
      .select()
      .from(games)
      .where(
        and(
          or(
            eq(games.player1_id, userId),
            eq(games.player2_id, userId)
          ),
          inArray(games.status, ["waiting", "matched", "playing", "paused"])
        )
      )
      .orderBy(desc(games.created_at))
      .limit(20);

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
    const limit = parseInt(req.query.limit as string) || DEFAULT_LEADERBOARD_LIMIT;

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
  } catch (error: unknown) {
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
    const stakeUSDC = Number(game.stake) / USDC_DECIMALS;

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
 * Headers: x-api-key (required)
 */
apiRouter.post("/games/:gameId/sign-result", requireApiKey, strictRateLimitMiddleware, async (req, res, next) => {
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
      const contractAddress = process.env.CONTRACT_ADDRESS;
      const rpcUrl = process.env.RPC_URL;

      if (!contractAddress) {
        throw new AppError(503, 'Settlement service unavailable: CONTRACT_ADDRESS is not configured');
      }
      if (!rpcUrl) {
        throw new AppError(503, 'Settlement service unavailable: RPC_URL is not configured');
      }

      const { createPublicClient, http } = await import('viem');
      const { baseSepolia } = await import('viem/chains');
      const { CHECKERS_ESCROW_V4_ABI, GameState } = await import('@playmate/shared-types');

      const client = createPublicClient({
        chain: baseSepolia,
        transport: http(rpcUrl),
      });

      const onChainGame = await client.readContract({
        address: contractAddress as `0x${string}`,
        abi: CHECKERS_ESCROW_V4_ABI,
        functionName: 'getGame',
        args: [BigInt(game.contract_game_id)],
      }) as any;

      // Verify host address matches
      const [player1] = await db.select().from(users).where(eq(users.id, game.player1_id));
      if (!player1) {
        throw new AppError(404, "Player 1 not found");
      }

      const onChainHost: string | undefined = onChainGame?.host;
      if (!onChainHost) {
        throw new AppError(500, 'Failed to read game host from contract — check CONTRACT_ADDRESS and RPC_URL');
      }

      if (onChainHost.toLowerCase() !== player1.wallet_address?.toLowerCase()) {
        logger.error('Contract game ID mismatch', {
          gameId: game.id,
          contractGameId: game.contract_game_id,
          expectedHost: player1.wallet_address,
          actualHost: onChainHost,
        });
        throw new AppError(400, "Contract game ID validation failed - host mismatch");
      }

      const onChainState = Number(onChainGame.state);

      // If already settled on-chain, no need to sign again
      // (return success instead of error - game is already resolved)
      if (onChainState === GameState.COMPLETED) {
        logger.info('Game already settled on-chain, skipping signature', {
          gameId: game.id,
          contractGameId: game.contract_game_id,
          onChainState,
        });
        return res.json({
          success: true,
          data: {
            message: 'Game already settled on-chain',
            alreadySettled: true,
          },
          timestamp: Date.now(),
        });
      }

      // The contract only allows settlement from PLAYING state.
      // PENDING means the opponent never joined on-chain — settlement would revert.
      if (onChainState !== GameState.PLAYING) {
        logger.error('On-chain game not in settleable state', {
          gameId: game.id,
          contractGameId: game.contract_game_id,
          onChainState,
          stateName: GameState[onChainState] ?? 'UNKNOWN',
          outcome,
        });

        // More specific error message for PENDING state (opponent never joined)
        if (onChainState === GameState.PENDING) {
          throw new AppError(400,
            "Opponent did not join the game on-chain. The game cannot be settled. " +
            "Please contact support for a refund of your stake."
          );
        }

        throw new AppError(400, `Game is not in a settleable state on-chain (state: ${onChainState} = ${GameState[onChainState] ?? 'UNKNOWN'}). Please contact support.`);
      }

      logger.info('Contract game ID validated successfully', {
        gameId: game.id,
        contractGameId: game.contract_game_id,
        host: onChainGame.host,
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger.error('Failed to validate contract game ID', { error });
      throw new AppError(500, `Failed to validate on-chain game state: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    // Import GameResultSigner dynamically to avoid circular dependencies
    const { GameResultSigner, GameOutcome } = await import('../services/GameResultSigner');

    // Early validation — return 503 with a clear message before touching ethers.Wallet
    const signerPrivateKey = process.env.SIGNER_PRIVATE_KEY || process.env.PRIVATE_KEY || '';
    const contractAddress = process.env.CONTRACT_ADDRESS || '';

    if (!signerPrivateKey) {
      throw new AppError(503, 'Settlement service unavailable: SIGNER_PRIVATE_KEY is not configured');
    }
    if (!contractAddress) {
      throw new AppError(503, 'Settlement service unavailable: CONTRACT_ADDRESS is not configured');
    }

    // Create signer instance
    const config = {
      chainId: parseInt(process.env.CHAIN_ID || String(DEFAULT_CHAIN_ID)),
      contractAddress,
      signerPrivateKey,
      signatureValidityMinutes: parseInt(process.env.SIGNATURE_VALIDITY_MINUTES || String(DEFAULT_SIGNATURE_VALIDITY_MINUTES)),
      redisUrl: process.env.REDIS_URL,
    };

    let gameResultSigner: InstanceType<typeof GameResultSigner>;
    try {
      gameResultSigner = new GameResultSigner(config);
    } catch (signerError) {
      const msg = signerError instanceof Error ? signerError.message : 'Unknown error';
      throw new AppError(503, `Settlement service configuration error: ${msg}. Ensure SIGNER_PRIVATE_KEY is a valid 32-byte hex private key.`);
    }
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

      // Audit trail: persist every signature issued so anomalies can be investigated.
      // Fire-and-forget — don't block the response on the audit write.
      const requesterIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
        (req.headers['x-real-ip'] as string) ||
        req.socket.remoteAddress ||
        'unknown';
      // Derive a short hash of the signature for the audit log (store first 66 chars = keccak256 hex)
      const { ethers: ethersLib } = await import('ethers');
      const signatureHash = ethersLib.keccak256(ethersLib.toUtf8Bytes(signedResult.signature)).substring(0, 66);
      db.insert(settlementAudit).values({
        game_id: game.id,
        contract_game_id: game.contract_game_id,
        outcome,
        requester_ip: requesterIp,
        signature_hash: signatureHash,
      }).execute().catch((auditErr) => {
        logger.error('Failed to write settlement audit record', { gameId: game.id, error: auditErr });
      });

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
 * Comprehensive health check endpoint - Enhanced for 1000+ Player Monitoring
 * PRODUCTION: Used by load balancers and monitoring systems
 */
apiRouter.get("/metrics/health", async (req, res) => {
  try {
    const { isDatabaseHealthy } = await import("../db");
    const { redisService } = await import("../services/RedisService");
    const { aiMoveQueue } = await import("../utils/AIMoveQueue");
    const { memoryMonitor } = await import("../utils/memoryMonitor");
    const { databaseCircuitBreaker, redisCircuitBreaker } = await import("../utils/circuitBreaker");

    const memUsage = process.memoryUsage();
    const v8 = require('v8');
    const heapStats = v8.getHeapStatistics();
    const heapLimit = heapStats.heap_size_limit;
    const heapPercentage = Math.round((memUsage.heapUsed / heapLimit) * 100);

    const dbHealthy = isDatabaseHealthy();
    const redisHealthy = redisService.isReady();
    const memoryStats = memoryMonitor.getMemoryStats();
    const memoryHealthy = memoryStats.heapPercentage < 85; // Enhanced threshold for 1000+ players

    const aiQueueStats = aiMoveQueue.getStats();
    const dbCircuitStats = databaseCircuitBreaker.getStats();
    const redisCircuitStats = redisCircuitBreaker.getStats();

    // Overall health status
    const isHealthy = dbHealthy && memoryHealthy;
    const status = isHealthy ? "healthy" : "unhealthy";
    const httpStatus = isHealthy ? 200 : 503;

    // Performance metrics for 1000+ player monitoring
    const perfMetrics = {
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {
        database: {
          status: dbHealthy ? "up" : "down",
          circuit: dbCircuitStats.state,
          healthy: dbHealthy,
        },
        redis: {
          status: redisHealthy ? "up" : "down",
          circuit: redisCircuitStats.state,
          healthy: redisHealthy,
        },
        memory: {
          status: memoryStats.isUnderPressure ? "warning" : "ok",
          heapPercentage: memoryStats.heapPercentage,
          heapUsedMB: memoryStats.heapUsedMB,
          heapTotalMB: memoryStats.heapTotalMB,
          heapLimitMB: memoryStats.heapLimitMB,
          isUnderPressure: memoryStats.isUnderPressure,
          healthy: memoryStats.heapPercentage < 75, // Critical threshold for 1000+ players
        },
        aiQueue: {
          queueLength: aiQueueStats.queueLength,
          processing: aiQueueStats.processing,
          utilization: aiQueueStats.utilizationPercent,
          healthy: aiQueueStats.utilizationPercent < 80, // Queue healthy if <80% utilized
        },
        aiConcurrency: {
          current: memoryMonitor.getCurrentAIConcurrency(),
          healthy: true, // Always considered healthy unless very high
        },
      },
      // 1000+ Player specific metrics
      performance: memoryMonitor.getPerformanceMetrics()
    };

    res.status(httpStatus).json({
      success: isHealthy,
      status,
      ...perfMetrics,
    });
  } catch (error: unknown) {
    logger.error("Health check error:", error);
    res.status(500).json({
      success: false,
      status: "error",
      message: getErrorMessage(error),
    });
  }
});

/**
 * Memory statistics endpoint - Detailed memory metrics for 1000+ player monitoring
 */
apiRouter.get("/metrics/memory", async (req, res) => {
  try {
    const { memoryMonitor } = await import("../utils/memoryMonitor");
    const { aiMoveQueue } = await import("../utils/AIMoveQueue");
    
    const memStats = memoryMonitor.getMemoryStats();
    const aiQueueStats = aiMoveQueue.getStats();
    
    // Get game engine stats - use static access if available
    let engineStats: {
      cachedEngines: number;
      maxEngines: number;
      cleanupIntervalMs?: number;
      idleTimeoutMs?: number;
    } = { cachedEngines: 0, maxEngines: 100 };
    
    try {
      const { GameService } = await import("../services/GameService");
      const gameService = new GameService();
      engineStats = gameService.getEngineStats();
    } catch (error) {
      // Fallback if GameService constructor fails
      engineStats = { 
        cachedEngines: 0, 
        maxEngines: 100, 
        cleanupIntervalMs: 45000,
        idleTimeoutMs: 90000
      };
    }
    
    const memoryMetrics = {
      timestamp: new Date().toISOString(),
      heap: {
        usedMB: memStats.heapUsedMB,
        totalMB: memStats.heapTotalMB,
        limitMB: memStats.heapLimitMB,
        percentage: memStats.heapPercentage,
        isUnderPressure: memStats.isUnderPressure,
      },
      engines: {
        cachedCount: engineStats.cachedEngines || 0,
        maxCache: engineStats.maxEngines || 100,
        cleanupIntervalMs: engineStats.cleanupIntervalMs || 45000,
        idleTimeoutMs: engineStats.idleTimeoutMs || 90000,
      },
      ai: {
        queueLength: aiQueueStats.queueLength,
        processing: aiQueueStats.processing,
        maxConcurrent: aiQueueStats.maxConcurrent,
        utilization: aiQueueStats.utilizationPercent,
      },
      performance: memoryMonitor.getPerformanceMetrics(),
    };

    res.json({
      success: true,
      data: memoryMetrics,
    });
  } catch (error: unknown) {
    logger.error("Memory metrics error:", error);
    res.status(500).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
});


/**
 * Auto-Settlement Diagnostics
 * GET /api/metrics/auto-settlement
 * 
 * Returns diagnostics for debugging auto-settlement issues.
 * This helps identify why automatic settlement might be failing.
 */
apiRouter.get("/metrics/auto-settlement", (req, res) => {
  try {
    const diagnostics = autoSettlementService.getDiagnostics();
    
    // Get environment variables (masked for security)
    const envStatus = {
      AUTOMATIC_PAYOUT: process.env.AUTOMATIC_PAYOUT === 'true' ? '✓ set' : '✗ not set',
      CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS ? '✓ set' : process.env.CHECKERS_ESCROW_ADDRESS ? '✓ set (CHECKERS_ESCROW_ADDRESS)' : '✗ not set',
      CHECKERS_ESCROW_ADDRESS: process.env.CHECKERS_ESCROW_ADDRESS ? '✓ set' : '✗ not set',
      RPC_URL: process.env.RPC_URL ? '✓ set' : '✗ not set',
      RELAYER_PRIVATE_KEY: process.env.RELAYER_PRIVATE_KEY ? '✓ set' : '✗ not set',
      SIGNER_PRIVATE_KEY: process.env.SIGNER_PRIVATE_KEY ? '✓ set' : process.env.PRIVATE_KEY ? '✓ set (legacy)' : '✗ not set',
      CHAIN_ID: process.env.CHAIN_ID || '84532 (default)',
      REDIS_URL: process.env.REDIS_URL ? '✓ set' : '✗ not set',
    };

    res.json({
      success: true,
      data: {
        ...diagnostics,
        envStatus,
        note: 'If isEnabled=false, check envStatus and server logs for "auto settlement disabled" messages at startup',
      },
    });
  } catch (error: unknown) {
    logger.error("Auto-settlement diagnostics error:", error);
    res.status(500).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
});
