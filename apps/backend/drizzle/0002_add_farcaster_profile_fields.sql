-- Migration: Add Farcaster profile fields to users table
-- This makes farcaster_id nullable and adds username, display_name, pfp_url

-- Step 1: Make farcaster_id nullable (allows wallet-only users)
ALTER TABLE "users" ALTER COLUMN "farcaster_id" DROP NOT NULL;

-- Step 2: Add new Farcaster profile columns
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "display_name" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "pfp_url" text;

-- Step 3: Backfill username for existing users (use truncated wallet address)
UPDATE "users"
SET "username" = SUBSTRING("wallet_address", 1, 10)
WHERE "username" IS NULL;
