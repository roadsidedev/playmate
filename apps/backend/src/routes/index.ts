import { Router, type Router as ExpressRouter } from "express";
import { db, users, games, leaderboard } from "../db";
import { eq, desc, or, inArray } from "drizzle-orm";
import { SignatureService } from "../services/SignatureService";
import { AppError } from "../middleware/errorHandler";

export const apiRouter: ExpressRouter = Router();

const signatureService = new SignatureService();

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
 * Primary identifier: wallet_address (required)
 * Optional: farcaster_id (for future Farcaster integration)
 */
apiRouter.post("/users", async (req, res, next) => {
  try {
    const { farcaster_id, wallet_address } = req.body;

    if (!wallet_address) {
      throw new AppError(400, "wallet_address required");
    }

    // Check if user exists by wallet_address
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.wallet_address, wallet_address));

    if (!user) {
      // Create new user
      [user] = await db
        .insert(users)
        .values({
          wallet_address,
          farcaster_id: farcaster_id || null,
        })
        .returning();
    } else {
      // Update farcaster_id if provided and different
      if (farcaster_id && user.farcaster_id !== farcaster_id) {
        [user] = await db
          .update(users)
          .set({ farcaster_id, updated_at: new Date() })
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

    // Get recent games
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

    const totalGames = user.total_games;
    const totalWins = user.total_wins;
    const totalLosses = totalGames - totalWins;
    const winRate = totalGames > 0 ? (totalWins / totalGames) * 100 : 0;

    res.json({
      success: true,
      data: serializeBigInts({
        totalGames,
        totalWins,
        totalLosses,
        winRate,
        totalEarned: Number(user.total_earned) / 1_000_000, // Convert to USDC
        recentGames,
      }),
    });
  } catch (error) {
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
    // Get all games that are waiting, matched, or playing
    const activeGames = await db
      .select()
      .from(games)
      .where(
        or(
          eq(games.status, "waiting"),
          eq(games.status, "matched"),
          eq(games.status, "playing")
        )
      )
      .orderBy(desc(games.created_at))
      .limit(50); // Limit to 50 most recent active games

    res.json({ success: true, data: { games: serializeBigInts(activeGames) } });
  } catch (error) {
    next(error);
  }
});

/**
 * Get game details
 */
apiRouter.get("/games/:gameId", async (req, res, next) => {
  try {
    const { gameId } = req.params;

    const [game] = await db.select().from(games).where(eq(games.id, gameId));

    if (!game) {
      throw new AppError(404, "Game not found");
    }

    res.json({ success: true, data: serializeBigInts(game) });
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
