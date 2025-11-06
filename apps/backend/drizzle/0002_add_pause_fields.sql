-- Add 'paused' status to game_status enum
DO $$ BEGIN
 ALTER TYPE "game_status" ADD VALUE IF NOT EXISTS 'paused';
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint

-- Add pause tracking columns to games table
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "paused_by" uuid;
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "paused_at" timestamp;
--> statement-breakpoint

-- Add foreign key constraint for paused_by
DO $$ BEGIN
 ALTER TABLE "games" ADD CONSTRAINT "games_paused_by_users_id_fk" FOREIGN KEY ("paused_by") REFERENCES "users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint

-- Add indexes for better query performance
CREATE INDEX IF NOT EXISTS "idx_games_paused_by" ON "games"("paused_by");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_games_paused_at" ON "games"("paused_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_games_status" ON "games"("status");
