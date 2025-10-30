import { Router, type Router as RouterType } from "express";
import { db, users, games, leaderboard } from "../db";
import { eq, desc } from "drizzle-orm";
import { SignatureService } from "../services/SignatureService";
import { AppError } from "../middleware/errorHandler";

export const apiRouter: RouterType = Router();

const signatureService = new SignatureService();

/**
 * Create or get user
 */
apiRouter.post("/users", async (req, res, next) => {
  try {
    const { farcaster_id, wallet_address } = req.body;

    if (!farcaster_id || !wallet_address) {
      throw new AppError(400, "farcaster_id and wallet_address required");
    }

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
          wallet_address,
        })
        .returning();
    } else {
      // Update wallet address if changed
      if (user.wallet_address !== wallet_address) {
        [user] = await db
          .update(users)
          .set({ wallet_address, updated_at: new Date() })
          .where(eq(users.id, user.id))
          .returning();
      }
    }

    res.json({ success: true, data: user });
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
      data: {
        user,
        stats,
        recentGames,
        activeGames,
      },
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

    res.json({ success: true, data: leaderboardData });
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

    res.json({ success: true, data: game });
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

    res.json({ success: true, data: signature });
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
