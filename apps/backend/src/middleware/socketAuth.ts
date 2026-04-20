import { Socket } from "socket.io";
import { db, users } from "../db";
import { eq } from "drizzle-orm";
import { logger } from "../utils/logger";
import { authCache } from "../utils/auth-cache";
import { checkRateLimitAsync } from "./rateLimiter";
import { checkIP } from "../services/IPQualityScoreService";
import { verifyTurnstileToken } from "../services/TurnstileService";
import { verifyPrivyToken } from "../services/PrivyVerificationService";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
} from "@playmate/shared-types";

interface SocketAuthData {
  farcaster_id?: string | null;
  wallet_address?: string | null;
  username?: string;
  display_name?: string;
  pfp_url?: string;
  // Privy access token (JWT) — auto-obtained from the logged-in Privy session.
  // When present, used as the primary wallet ownership proof (no user interaction needed).
  privy_access_token?: string;
  // EIP-191 wallet ownership proof — fallback for non-Privy flows (WalletConnect, Farcaster mini-app).
  // Message format: "playmate:auth:{userId}:{isoTimestamp}"
  wallet_signature?: string;
  wallet_signature_message?: string;
  // Cloudflare Turnstile human-verification token.
  // Required when TURNSTILE_SECRET_KEY is configured in production.
  turnstile_token?: string;
}

/**
 * Authenticated Socket with user data attached
 */
export interface AuthenticatedSocket extends Socket<ClientToServerEvents, ServerToClientEvents> {
  userId: string;
  farcasterID: string | null;
  walletAddress: string;
  displayName: string | null;
  /** True when the user provided a valid EIP-191 signature proving wallet ownership. */
  walletVerified: boolean;
}

/**
 * Socket.IO middleware for authentication
 * Supports two authentication modes:
 * 1. Farcaster: Uses farcaster_id (wallet_address optional)
 * 2. Wallet: Uses wallet_address (for non-Farcaster environments)
 */
export async function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void
) {
  try {
    const auth = socket.handshake.auth as SocketAuthData;

    if (!auth) {
      logger.warn(`Socket connection rejected: No auth data provided`);
      return next(new Error("Authentication required"));
    }

    // Validate wallet address format if provided (Ethereum address: 0x + 40 hex chars)
    const isValidWallet = auth.wallet_address &&
      typeof auth.wallet_address === 'string' &&
      /^0x[a-fA-F0-9]{40}$/.test(auth.wallet_address);

    // Validate Farcaster ID if provided
    const isValidFarcaster = auth.farcaster_id &&
      typeof auth.farcaster_id === 'string' &&
      auth.farcaster_id.trim().length > 0;

    // Check for anonymous session ID (explore-first UX pattern)
    // Anonymous users get session IDs like "anon_1234567890_abc123"
    const isAnonymousSession = auth.farcaster_id &&
      typeof auth.farcaster_id === 'string' &&
      auth.farcaster_id.startsWith('anon_');

    // Require at least one valid authentication method (including anonymous)
    if (!isValidFarcaster && !isValidWallet && !isAnonymousSession) {
      logger.warn(`Socket connection rejected: Invalid auth credentials`, {
        hasFarcaster: !!auth.farcaster_id,
        hasWallet: !!auth.wallet_address,
        walletFormat: auth.wallet_address ? 'invalid' : 'missing'
      });
      return next(new Error("Invalid authentication credentials"));
    }

    const walletAddress = isValidWallet ? auth.wallet_address!.toLowerCase() : null;

    // ── Security checks (IP reputation + human verification) ─────────────────
    // Run concurrently so combined latency ≈ max(ipqs, turnstile) rather than sum.
    const clientIp =
      (socket.handshake.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
      socket.handshake.address ||
      "unknown";

    const [ipResult, turnstileOk] = await Promise.all([
      checkIP(clientIp),
      verifyTurnstileToken(auth.turnstile_token ?? "", clientIp),
    ]);

    if (!ipResult.allowed) {
      logger.warn(`IP_BLOCKED: socket connection rejected for ${clientIp}`, {
        fraudScore: ipResult.fraudScore,
        flags: ipResult.flags,
      });
      return next(new Error("Connection rejected: suspicious IP address."));
    }

    if (!turnstileOk) {
      logger.warn(`TURNSTILE_FAILED: socket connection rejected for ${clientIp}`);
      return next(new Error("Human verification failed. Please refresh and try again."));
    }
    // ─────────────────────────────────────────────────────────────────────────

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
        authenticatedSocket.displayName = cachedUser.display_name;

        // walletVerified is per-connection and must always be evaluated — never skip
        // it on a cache hit, otherwise every reconnect leaves the socket unverified.
        const cachedAddr = cachedUser.wallet_address?.toLowerCase() ?? null;
        const isRealWallet = cachedAddr && /^0x[a-fA-F0-9]{40}$/.test(cachedAddr);
        let walletVerified = false;

        if (isRealWallet) {
          if (auth.privy_access_token) {
            walletVerified = await verifyPrivyToken(auth.privy_access_token, cachedAddr!);
          }
          if (!walletVerified && auth.wallet_signature && auth.wallet_signature_message) {
            try {
              const { ethers } = await import("ethers");
              const recovered = ethers.verifyMessage(auth.wallet_signature_message, auth.wallet_signature);
              if (recovered.toLowerCase() === cachedAddr) {
                const msgMatch = auth.wallet_signature_message.match(/playmate:auth:[^:]+:(.+)$/);
                if (msgMatch) {
                  walletVerified = Date.now() - new Date(msgMatch[1]).getTime() < 24 * 60 * 60 * 1000;
                }
              }
            } catch {
              logger.warn("Wallet signature verification threw (cache-hit path)", { userId: cachedUser.id });
            }
          }
        }

        authenticatedSocket.walletVerified = walletVerified;
        return next();
      } else {
        // Invalidate cache if profile data changed
        authCache.invalidate(auth.farcaster_id, walletAddress);
      }
    }

    // Find or create user in database
    // Priority: Farcaster ID (real or anonymous) > Wallet Address
    let user;
    if (isValidFarcaster || isAnonymousSession) {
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
      // Rate-limit new account creation for anonymous sessions by IP address.
      // Bots create throwaway anonymous accounts en masse; 5 new accounts per IP
      // per 24h is generous for legitimate users (e.g. different household members).
      if (isAnonymousSession) {
        const clientIp =
          (socket.handshake.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
          socket.handshake.address ||
          'unknown';
        const { allowed } = await checkRateLimitAsync(
          `anon_create:${clientIp}`,
          5,              // max 5 new anonymous accounts
          24 * 60 * 60 * 1000  // per 24-hour window
        );
        if (!allowed) {
          logger.warn(`Anonymous account creation rate limit exceeded`, { ip: clientIp });
          return next(new Error("Too many anonymous sessions from this IP. Please sign in."));
        }
      }

      // For anonymous users, use the session ID as wallet_address placeholder
      const effectiveWalletAddress = walletAddress || auth.farcaster_id || 'anonymous';

      // Create new user if doesn't exist
      [user] = await db
        .insert(users)
        .values({
          farcaster_id: auth.farcaster_id || null,
          wallet_address: effectiveWalletAddress,
          username: auth.username || (isAnonymousSession ? 'Guest' : undefined),
          display_name: auth.display_name || (isAnonymousSession ? 'Guest Player' : undefined),
          pfp_url: auth.pfp_url,
        })
        .returning();

      logger.info(`New user created: ${user.id}`, {
        farcaster: auth.farcaster_id || 'none',
        wallet: effectiveWalletAddress,
        isAnonymous: isAnonymousSession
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
      pfp_url: user.pfp_url
    });

    // Wallet ownership verification (required for competitive games).
    // Path 1 (preferred): Privy access token — zero user friction, auto-obtained from session.
    // Path 2 (fallback):  EIP-191 signature — for WalletConnect / Farcaster mini-app flows.
    let walletVerified = false;

    if (auth.privy_access_token && walletAddress) {
      walletVerified = await verifyPrivyToken(auth.privy_access_token, walletAddress);
    }

    if (!walletVerified && auth.wallet_signature && auth.wallet_signature_message && walletAddress) {
      try {
        const { ethers } = await import("ethers");
        const recovered = ethers.verifyMessage(auth.wallet_signature_message, auth.wallet_signature);
        if (recovered.toLowerCase() === walletAddress.toLowerCase()) {
          const msgMatch = auth.wallet_signature_message.match(/playmate:auth:[^:]+:(.+)$/);
          if (msgMatch) {
            const msgAge = Date.now() - new Date(msgMatch[1]).getTime();
            walletVerified = msgAge < 24 * 60 * 60 * 1000;
          }
        }
        if (!walletVerified) {
          logger.warn(`Wallet signature verification failed or expired`, { userId: user.id, walletAddress });
        }
      } catch {
        logger.warn(`Wallet signature verification threw`, { userId: user.id });
      }
    }

    // Attach user data to socket (type-safe via AuthenticatedSocket interface)
    const authenticatedSocket = socket as AuthenticatedSocket;
    authenticatedSocket.userId = user.id;
    authenticatedSocket.farcasterID = user.farcaster_id;
    authenticatedSocket.walletAddress = user.wallet_address;
    authenticatedSocket.displayName = user.display_name;
    authenticatedSocket.walletVerified = walletVerified;

    // Reduced logging: Only log database authentication to reduce log volume
    next();
  } catch (error) {
    logger.error("Socket authentication error:", error);
    next(new Error("Authentication failed"));
  }
}
