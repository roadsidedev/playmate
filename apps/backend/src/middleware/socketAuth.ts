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
 * - wallet_address: User's wallet address (required)
 * - farcaster_id: User's Farcaster ID (optional, defaults to wallet address)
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

    // Use farcaster_id if provided, otherwise use wallet address as identifier
    const identifier = auth.farcaster_id || auth.wallet_address;

    // Find or create user in database
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.farcaster_id, identifier));

    if (!user) {
      // Create new user if doesn't exist
      [user] = await db
        .insert(users)
        .values({
          farcaster_id: identifier,
          wallet_address: auth.wallet_address,
        })
        .returning();

      logger.info(`New user created: ${user.id} (Identifier: ${identifier})`);
    } else {
      // Update wallet address if changed
      if (user.wallet_address !== auth.wallet_address) {
        [user] = await db
          .update(users)
          .set({
            wallet_address: auth.wallet_address,
            updated_at: new Date(),
          })
          .where(eq(users.id, user.id))
          .returning();

        logger.info(`User wallet updated: ${user.id}`);
      }
    }

    // Attach user data to socket
    (socket as any).userId = user.id;
    (socket as any).farcasterID = user.farcaster_id;
    (socket as any).walletAddress = user.wallet_address;

    logger.info(`Socket authenticated: ${socket.id} (User: ${user.id}, Wallet: ${auth.wallet_address.slice(0, 6)}...)`);
    next();
  } catch (error) {
    logger.error("Socket authentication error:", error);
    next(new Error("Authentication failed"));
  }
}
