CREATE TABLE IF NOT EXISTS "settlement_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"contract_game_id" varchar(78),
	"outcome" varchar(10) NOT NULL,
	"requester_ip" varchar(45),
	"signature_hash" varchar(66),
	"signed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX IF EXISTS "game_players_game_id_user_id_unique";--> statement-breakpoint
DROP INDEX IF EXISTS "game_players_game_id_seat_index_unique";--> statement-breakpoint
DROP INDEX IF EXISTS "poker_actions_game_id_sequence_idx";--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "community_cards" SET DATA TYPE json;--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "side_pots" SET DATA TYPE json;--> statement-breakpoint
ALTER TABLE "tournament_players" ALTER COLUMN "total_claimed" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "prize_pool" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "platform_fee" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "rebate_pool" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "game_players" ALTER COLUMN "stack" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "game_players" ALTER COLUMN "joined_at" SET DATA TYPE timestamp;--> statement-breakpoint
ALTER TABLE "poker_actions" ALTER COLUMN "created_at" SET DATA TYPE timestamp;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "total_earned" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "end_time" timestamp;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "settlement_audit_game_id_idx" ON "settlement_audit" ("game_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "settlement_audit_signed_at_idx" ON "settlement_audit" ("signed_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "game_players_game_user_unique" ON "game_players" ("game_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "game_players_game_seat_unique" ON "game_players" ("game_id","seat_index");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "poker_actions_game_seq_idx" ON "poker_actions" ("game_id","sequence");--> statement-breakpoint
ALTER TABLE "game_players" DROP COLUMN IF EXISTS "total_bet";--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "settlement_audit" ADD CONSTRAINT "settlement_audit_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
