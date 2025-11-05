-- Drop the old unique constraint on farcaster_id (it doesn't allow nulls properly)
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_farcaster_id_unique";--> statement-breakpoint

-- Make farcaster_id nullable
ALTER TABLE "users" ALTER COLUMN "farcaster_id" DROP NOT NULL;--> statement-breakpoint

-- Add unique constraint to wallet_address (primary identifier)
ALTER TABLE "users" ADD CONSTRAINT "users_wallet_address_unique" UNIQUE("wallet_address");--> statement-breakpoint

-- Re-add unique constraint to farcaster_id (allows multiple nulls, but unique when set)
CREATE UNIQUE INDEX "users_farcaster_id_unique" ON "users" ("farcaster_id") WHERE "farcaster_id" IS NOT NULL;--> statement-breakpoint

-- Fix total_earned default
ALTER TABLE "users" ALTER COLUMN "total_earned" SET DEFAULT 0;