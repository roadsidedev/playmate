import { Socket } from "socket.io";
import { db, users } from "../db";
import { eq } from "drizzle-orm";
import { logger } from "../utils/logger";

interface SocketAuthData {
  farcaster_id?: string;
  wallet_address: string;
}

/**
 * Socket.IO middleware for authentication
 * Expects auth data in socket.handshake.auth containing:
 * - wallet_address: User's wallet address (required, used as primary identifier)
 * - farcaster_id: User's Farcaster ID (optional, for future Farcaster integration)
 */
export async function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void
) {
  try {
    const auth = socket.handshake.auth as SocketAuthData;

    // Validate auth data - wallet address is required
    if (!auth || !auth.wallet_address) {
      logger.warn(`Socket connection rejected: Missing wallet address`);
      return next(new Error("Wallet address required"));
    }

    // Find or create user in database using wallet_address as primary identifier
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.wallet_address, auth.wallet_address));

    if (!user) {
      // Create new user if doesn't exist
      [user] = await db
        .insert(users)
        .values({
          wallet_address: auth.wallet_address,
          farcaster_id: auth.farcaster_id || null,
        })
        .returning();

      logger.info(`New user created: ${user.id} (Wallet: ${auth.wallet_address.slice(0, 6)}...${auth.wallet_address.slice(-4)})`);
    } else {
      // Update farcaster_id if provided and different
      if (auth.farcaster_id && user.farcaster_id !== auth.farcaster_id) {
        [user] = await db
          .update(users)
          .set({
            farcaster_id: auth.farcaster_id,
            updated_at: new Date(),
          })
          .where(eq(users.id, user.id))
          .returning();

        logger.info(`User Farcaster ID updated: ${user.id}`);
      }
    }

    // Attach user data to socket
    (socket as any).userId = user.id;
    (socket as any).farcasterID = user.farcaster_id;
    (socket as any).walletAddress = user.wallet_address;

    logger.info(`Socket authenticated: ${socket.id} (User: ${user.id}, Wallet: ${auth.wallet_address.slice(0, 6)}...${auth.wallet_address.slice(-4)})`);
    next();
  } catch (error) {
    logger.error("Socket authentication error:", error);
    next(new Error("Authentication failed"));
  }
}
