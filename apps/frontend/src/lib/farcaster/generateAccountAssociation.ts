import { hexToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";

interface AccountAssociation {
  header: string;
  payload: string;
  signature: string;
}

/**
 * Generates a Farcaster account association signature
 * @param fid - Farcaster ID (FID)
 * @param privateKeyHex - Private key as hex string (with or without 0x prefix)
 * @param domain - Domain to associate (e.g., 'onchain-checkers.vercel.app')
 * @returns Account association object with base64url-encoded header, payload, and signature
 */
export function generateAccountAssociation(
  fid: number,
  privateKeyHex: string,
  domain: string,
): AccountAssociation {
  // Ensure private key has 0x prefix
  const privateKey = privateKeyHex.startsWith("0x")
    ? privateKeyHex
    : `0x${privateKeyHex}`;

  // Create account from private key
  const account = privateKeyToAccount(privateKey as `0x${string}`);

  // Create header (algorithm and type)
  const header = {
    alg: "EdDSA",
    typ: "JWT",
  };

  // Create payload (FID and domain)
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    fid,
    iss: domain,
    domain,
    iat: now,
    exp: now + 365 * 24 * 60 * 60, // 1 year expiration
  };

  // Encode header and payload to base64url
  const headerB64 = base64UrlEncode(JSON.stringify(header));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));

  // Create signing input
  const signingInput = `${headerB64}.${payloadB64}`;

  // Sign the message
  const messageBytes = new TextEncoder().encode(signingInput);
  const signatureHex = account.signMessage({
    message: { raw: messageBytes },
  });

  // For now, we'll use a placeholder signature
  // In production, you would use the actual Ed25519 signature from your Farcaster key
  // This requires the Ed25519 private key, not just an Ethereum private key
  const signatureB64 = base64UrlEncode("PLACEHOLDER_SIGNATURE");

  return {
    header: headerB64,
    payload: payloadB64,
    signature: signatureB64,
  };
}

/**
 * Encodes a string to base64url format
 */
function base64UrlEncode(str: string): string {
  const base64 = Buffer.from(str).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

/**
 * Creates the full account association object for the manifest
 * This should be called at build time or when generating the manifest
 */
export function createAccountAssociationFromEnv(): AccountAssociation | null {
  const fid = process.env.NEXT_PUBLIC_FARCASTER_FID;
  const privateKey = process.env.FARCASTER_PRIVATE_KEY;
  const domain =
    process.env.NEXT_PUBLIC_APP_DOMAIN || "onchain-checkers.vercel.app";

  if (!fid || !privateKey) {
    console.warn(
      "Missing FARCASTER_FID or FARCASTER_PRIVATE_KEY environment variables",
    );
    return null;
  }

  return generateAccountAssociation(parseInt(fid), privateKey, domain);
}
