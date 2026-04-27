import { PrivyClient } from "@privy-io/server-auth";
import { logger } from "../utils/logger";

const PRIVY_APP_ID = process.env.PRIVY_APP_ID ?? "";
const PRIVY_APP_SECRET = process.env.PRIVY_APP_SECRET ?? "";

const privyClient =
  PRIVY_APP_ID && PRIVY_APP_SECRET
    ? new PrivyClient(PRIVY_APP_ID, PRIVY_APP_SECRET)
    : null;

// Cache: privyUserId → { wallet, expiresAt }
// Avoids a Privy API round-trip on every socket reconnect.
const verifiedCache = new Map<string, { wallet: string; expiresAt: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_PRIVY_CACHE_SIZE = 2000;

// Periodically evict expired entries so the map doesn't grow unbounded
// on long-running servers with many unique users.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of verifiedCache.entries()) {
    if (v.expiresAt <= now) verifiedCache.delete(k);
  }
}, 5 * 60_000);

/**
 * Verifies a Privy access token and confirms the claimed wallet address is
 * linked to the authenticated Privy account.
 * Results are cached for 30 minutes to minimise outbound API calls.
 */
export async function verifyPrivyToken(
  token: string,
  claimedWallet: string
): Promise<boolean> {
  if (!privyClient) return false;
  const wallet = claimedWallet.toLowerCase();

  try {
    const claims = await privyClient.verifyAuthToken(token);
    const { userId } = claims;

    const cached = verifiedCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.wallet === wallet;
    }

    const privyUser = await privyClient.getUser(userId);
    const linkedWallet = privyUser.linkedAccounts.find(
      (a) =>
        a.type === "wallet" &&
        (a as { address?: string }).address?.toLowerCase() === wallet
    );

    if (linkedWallet) {
      // Evict oldest entry when at capacity (Map preserves insertion order)
      if (verifiedCache.size >= MAX_PRIVY_CACHE_SIZE) {
        const oldestKey = verifiedCache.keys().next().value;
        if (oldestKey) verifiedCache.delete(oldestKey);
      }
      verifiedCache.set(userId, {
        wallet,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return true;
    }

    logger.warn("Privy JWT valid but wallet not linked to account", {
      userId,
      wallet,
    });
    return false;
  } catch (err) {
    logger.warn("Privy token verification failed", { error: err });
    return false;
  }
}
