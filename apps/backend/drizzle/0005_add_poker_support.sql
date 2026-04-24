-- Migration: 0005_add_poker_support
-- Adds poker variants to existing enums and poker-specific columns to games table.
-- Existing checkers/chess rows are unaffected (all new columns are nullable).

-- 1. Extend game_type enum with 'poker'
DO $$ BEGIN
  ALTER TYPE "game_type" ADD VALUE IF NOT EXISTS 'poker';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Extend rule_type enum with poker variants
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid WHERE t.typname = 'rule_type' AND e.enumlabel = 'texas_holdem') THEN
        ALTER TYPE "rule_type" ADD VALUE 'texas_holdem';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid WHERE t.typname = 'rule_type' AND e.enumlabel = 'omaha') THEN
        ALTER TYPE "rule_type" ADD VALUE 'omaha';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid WHERE t.typname = 'rule_type' AND e.enumlabel = 'seven_card_stud') THEN
        ALTER TYPE "rule_type" ADD VALUE 'seven_card_stud';
    END IF;
END $$;

-- 3. Create poker_phase enum
DO $$ BEGIN
  CREATE TYPE "poker_phase" AS ENUM('waiting', 'pre_flop', 'flop', 'turn', 'river', 'showdown');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 4. Create poker_betting_limit enum
DO $$ BEGIN
  CREATE TYPE "poker_betting_limit" AS ENUM('no_limit', 'pot_limit', 'fixed_limit');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 5. Add nullable poker columns to games table
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "max_players" integer;
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "poker_phase" "poker_phase";
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "betting_limit" "poker_betting_limit";
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "community_cards" jsonb;
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "side_pots" jsonb;

-- 6. Create game_players table for multi-seat poker games
CREATE TABLE IF NOT EXISTS "game_players" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "game_id" uuid NOT NULL REFERENCES "games"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "wallet_address" varchar(42) NOT NULL,
  "seat_index" integer NOT NULL,
  "has_deposited" boolean NOT NULL DEFAULT FALSE,
  "has_folded" boolean NOT NULL DEFAULT FALSE,
  "is_all_in" boolean NOT NULL DEFAULT FALSE,
  "stack" bigint NOT NULL DEFAULT 0,
  "total_bet" bigint NOT NULL DEFAULT 0,
  "joined_at" timestamptz NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS "game_players_game_id_user_id_unique" ON "game_players"("game_id","user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "game_players_game_id_seat_index_unique" ON "game_players"("game_id","seat_index");
CREATE INDEX IF NOT EXISTS "game_players_game_id_idx" ON "game_players"("game_id");
CREATE INDEX IF NOT EXISTS "game_players_user_id_idx" ON "game_players"("user_id");

-- 7. Create poker_action_type enum and poker_actions table
DO $$ BEGIN
  CREATE TYPE "poker_action_type" AS ENUM('fold', 'check', 'call', 'raise', 'all_in');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "poker_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "game_id" uuid NOT NULL REFERENCES "games"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "phase" "poker_phase" NOT NULL,
  "action" "poker_action_type" NOT NULL,
  "amount" bigint,
  "sequence" integer NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "poker_actions_game_id_idx" ON "poker_actions"("game_id");
CREATE INDEX IF NOT EXISTS "poker_actions_game_id_sequence_idx" ON "poker_actions"("game_id","sequence");
