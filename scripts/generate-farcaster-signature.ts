#!/usr/bin/env tsx

/**
 * Script to generate Farcaster Account Association signature
 *
 * This script reads your Farcaster FID and Ed25519 private key from environment variables
 * and generates the required account association signature for the Farcaster manifest.
 *
 * Usage:
 *   tsx scripts/generate-farcaster-signature.ts
 *
 * Required environment variables:
 *   NEXT_PUBLIC_FARCASTER_FID - Your Farcaster ID
 *   FARCASTER_PRIVATE_KEY - Your Ed25519 private key (hex string)
 *   NEXT_PUBLIC_APP_DOMAIN - Your app domain (default: onchain-checkers.vercel.app)
 */

import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config({ path: ".env.local" });
dotenv.config();

function base64UrlEncode(data: Uint8Array | string): string {
  const str =
    typeof data === "string" ? data : Buffer.from(data).toString("base64");
  const base64 =
    typeof data === "string" ? Buffer.from(data).toString("base64") : str;

  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.replace(/^0x/, "");
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleaned.substr(i * 2, 2), 16);
  }
  return bytes;
}

async function generateAccountAssociation() {
  const fid = process.env.NEXT_PUBLIC_FARCASTER_FID;
  const privateKeyHex = process.env.FARCASTER_PRIVATE_KEY;
  const domain =
    process.env.NEXT_PUBLIC_APP_DOMAIN || "onchain-checkers.vercel.app";

  if (!fid) {
    console.error(
      "Error: NEXT_PUBLIC_FARCASTER_FID environment variable is required",
    );
    process.exit(1);
  }

  if (!privateKeyHex) {
    console.error(
      "Error: FARCASTER_PRIVATE_KEY environment variable is required",
    );
    console.error("This should be your Farcaster account Ed25519 private key");
    process.exit(1);
  }

  // Create header
  const header = {
    alg: "EdDSA",
    typ: "JWT",
  };

  // Create payload
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    fid: parseInt(fid),
    iss: domain,
    domain: domain,
    iat: now,
    exp: now + 365 * 24 * 60 * 60, // 1 year from now
  };

  // Encode to base64url
  const headerB64 = base64UrlEncode(JSON.stringify(header));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));

  // Create signing input
  const signingInput = `${headerB64}.${payloadB64}`;
  const messageBytes = new TextEncoder().encode(signingInput);

  // Sign with Ed25519
  const privateKeyBytes = hexToBytes(privateKeyHex);
  const signature = await ed25519.sign(messageBytes, privateKeyBytes);
  const signatureB64 = base64UrlEncode(signature);

  // Create account association object
  const accountAssociation = {
    header: headerB64,
    payload: payloadB64,
    signature: signatureB64,
  };

  console.log("\n✅ Farcaster Account Association Generated\n");
  console.log("Add these environment variables to your Vercel deployment:\n");
  console.log(`FARCASTER_ACCOUNT_ASSOCIATION_HEADER="${headerB64}"`);
  console.log(`FARCASTER_ACCOUNT_ASSOCIATION_PAYLOAD="${payloadB64}"`);
  console.log(`FARCASTER_ACCOUNT_ASSOCIATION_SIGNATURE="${signatureB64}"`);
  console.log("\nFull account association object:");
  console.log(JSON.stringify(accountAssociation, null, 2));
  console.log("\nManifest will be available at:");
  console.log(`https://${domain}/.well-known/farcaster.json`);
}

generateAccountAssociation().catch(console.error);
