import { Socket } from "socket.io";
import { db, users } from "../db";
import { eq } from "drizzle-orm";
import { logger } from "../utils/logger";
import { authCache } from "../utils/auth-cache";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@onchain-checkers/shared-types";

interface SocketAuthData {
  farcaster_id?: string | null;
  wallet_address?: string | null;
  username?: string;
  display_name?: string;
  pfp_url?: string;
}

/**
 * Authenticated Socket with user data attached
 */
export interface AuthenticatedSocket
  extends Socket<ClientToServerEvents, ServerToClientEvents> {
  userId: string;
  farcasterID: string | null;
  walletAddress: string;
}

/**
 * Socket.IO middleware for authentication
 * Supports two authentication modes:
 * 1. Farcaster: Uses farcaster_id (wallet_address optional)
 * 2. Wallet: Uses wallet_address (for non-Farcaster environments)
 */
export async function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void,
) {
  try {
    const auth = socket.handshake.auth as SocketAuthData;

    if (!auth) {
      logger.warn(`Socket connection rejected: No auth data provided`);
      return next(new Error("Authentication required"));
    }

    // Validate wallet address format if provided (Ethereum address: 0x + 40 hex chars)
    const isValidWallet =
      auth.wallet_address &&
      typeof auth.wallet_address === "string" &&
      /^0x[a-fA-F0-9]{40}$/.test(auth.wallet_address);

    // Validate Farcaster ID if provided
    const isValidFarcaster =
      auth.farcaster_id &&
      typeof auth.farcaster_id === "string" &&
      auth.farcaster_id.trim().length > 0;

    // Require at least one valid authentication method
    if (!isValidFarcaster && !isValidWallet) {
      logger.warn(`Socket connection rejected: Invalid auth credentials`, {
        hasFarcaster: !!auth.farcaster_id,
        hasWallet: !!auth.wallet_address,
        walletFormat: auth.wallet_address ? "invalid" : "missing",
      });
      return next(new Error("Invalid authentication credentials"));
    }

    const walletAddress = isValidWallet
      ? auth.wallet_address!.toLowerCase()
      : null;

    // Check cache first to avoid database queries
    const cacheKey = isValidFarcaster
      ? `fid:${auth.farcaster_id}`
      : `wallet:${walletAddress}`;

    let cachedUser = authCache.get(cacheKey);

    // If cached user exists and no profile updates, use it
    if (cachedUser) {
      const hasProfileUpdates =
        (auth.username && cachedUser.username !== auth.username) ||
        (auth.display_name && cachedUser.display_name !== auth.display_name) ||
        (auth.pfp_url && cachedUser.pfp_url !== auth.pfp_url);

      if (!hasProfileUpdates) {
        // Use cached user data
        const authenticatedSocket = socket as AuthenticatedSocket;
        authenticatedSocket.userId = cachedUser.id;
        authenticatedSocket.farcasterID = cachedUser.farcaster_id;
        authenticatedSocket.walletAddress = cachedUser.wallet_address;

        // Reduced logging: Only log cache hits at debug level to reduce log volume
        return next();
      } else {
        // Invalidate cache if profile data changed
        authCache.invalidate(auth.farcaster_id, walletAddress);
      }
    }

    // Find or create user in database
    // Priority: Farcaster ID > Wallet Address
    let user;
    if (isValidFarcaster) {
      [user] = await db
        .select()
        .from(users)
        .where(eq(users.farcaster_id, auth.farcaster_id!));
    } else if (walletAddress) {
      [user] = await db
        .select()
        .from(users)
        .where(eq(users.wallet_address, walletAddress));
    }

    if (!user) {
      // Create new user if doesn't exist
      [user] = await db
        .insert(users)
        .values({
          farcaster_id: auth.farcaster_id || null,
          wallet_address: walletAddress!,
          username: auth.username,
          display_name: auth.display_name,
          pfp_url: auth.pfp_url,
        })
        .returning();

      logger.info(`New user created: ${user.id}`, {
        farcaster: auth.farcaster_id || "none",
        wallet: walletAddress || "none",
      });
    } else {
      // Update user data if changed
      const updates: any = { updated_at: new Date() };
      let hasUpdates = false;

      if (walletAddress && user.wallet_address !== walletAddress) {
        updates.wallet_address = walletAddress;
        hasUpdates = true;
      }
      if (auth.username && user.username !== auth.username) {
        updates.username = auth.username;
        hasUpdates = true;
      }
      if (auth.display_name && user.display_name !== auth.display_name) {
        updates.display_name = auth.display_name;
        hasUpdates = true;
      }
      if (auth.pfp_url && user.pfp_url !== auth.pfp_url) {
        updates.pfp_url = auth.pfp_url;
        hasUpdates = true;
      }

      if (hasUpdates) {
        [user] = await db
          .update(users)
          .set(updates)
          .where(eq(users.id, user.id))
          .returning();

        logger.info(`User data updated: ${user.id}`);
      }
    }

    // Cache the user data for future connections
    authCache.set({
      id: user.id,
      farcaster_id: user.farcaster_id,
      wallet_address: user.wallet_address,
      username: user.username,
      display_name: user.display_name,
      pfp_url: user.pfp_url,
    });

    // Attach user data to socket (type-safe via AuthenticatedSocket interface)
    const authenticatedSocket = socket as AuthenticatedSocket;
    authenticatedSocket.userId = user.id;
    authenticatedSocket.farcasterID = user.farcaster_id;
    authenticatedSocket.walletAddress = user.wallet_address;

    // Reduced logging: Only log database authentication to reduce log volume
    next();
  } catch (error) {
    logger.error("Socket authentication error:", error);
    next(new Error("Authentication failed"));
  }
}
