-- Migration: add_poker_support
-- Adds poker variants to existing enums and the game_players table for multi-seat games.
-- The existing `games` table is extended with nullable poker-specific columns so that
-- checkers/chess rows are unaffected.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Extend existing enums
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TYPE game_type ADD VALUE IF NOT EXISTS 'poker';

ALTER TYPE rule_type ADD VALUE IF NOT EXISTS 'texas_holdem';
ALTER TYPE rule_type ADD VALUE IF NOT EXISTS 'omaha';
ALTER TYPE rule_type ADD VALUE IF NOT EXISTS 'seven_card_stud';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. New enums for poker-specific concepts
-- ─────────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE poker_phase AS ENUM (
    'waiting',
    'pre_flop',
    'flop',
    'turn',
    'river',
    'showdown'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE poker_betting_limit AS ENUM (
    'no_limit',
    'pot_limit',
    'fixed_limit'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Extend the games table with nullable poker columns
--    Existing checkers/chess rows will have NULL in all of these.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE games
  ADD COLUMN IF NOT EXISTS max_players      INTEGER,
  ADD COLUMN IF NOT EXISTS poker_phase      poker_phase,
  ADD COLUMN IF NOT EXISTS betting_limit    poker_betting_limit,
  ADD COLUMN IF NOT EXISTS dealer_seat      INTEGER,
  ADD COLUMN IF NOT EXISTS community_cards  JSONB,   -- PokerCard[] (0–5 cards)
  ADD COLUMN IF NOT EXISTS side_pots        JSONB;   -- PokerSidePot[]

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. game_players — multi-seat player registry for poker tables
--    One row per (game, player). Checkers/chess games don't use this table;
--    they continue using player1_id / player2_id on the games table.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS game_players (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         UUID        NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id         UUID        NOT NULL REFERENCES users(id),
  wallet_address  VARCHAR(42) NOT NULL,
  seat_index      INTEGER     NOT NULL,   -- 0-based seat position (0 = dealer/host)
  has_deposited   BOOLEAN     NOT NULL DEFAULT FALSE,
  has_folded      BOOLEAN     NOT NULL DEFAULT FALSE,
  is_all_in       BOOLEAN     NOT NULL DEFAULT FALSE,
  stack           BIGINT      NOT NULL DEFAULT 0,  -- Remaining chips in token base units
  total_bet       BIGINT      NOT NULL DEFAULT 0,  -- Total wagered this hand
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game_id, user_id),
  UNIQUE (game_id, seat_index)
);

CREATE INDEX IF NOT EXISTS game_players_game_id_idx  ON game_players (game_id);
CREATE INDEX IF NOT EXISTS game_players_user_id_idx  ON game_players (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. poker_actions — per-street action log for audit trail and replay
--    Used by the backend to reconstruct game state and generate proof for
--    on-chain settlement signature.
-- ─────────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE poker_action_type AS ENUM (
    'fold', 'check', 'call', 'raise', 'all_in'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS poker_actions (
  id              UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         UUID              NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id         UUID              NOT NULL REFERENCES users(id),
  phase           poker_phase       NOT NULL,
  action          poker_action_type NOT NULL,
  amount          BIGINT,           -- Non-null for raise/call/all_in; token base units
  sequence        INTEGER           NOT NULL,  -- Action order within the game
  created_at      TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS poker_actions_game_id_idx ON poker_actions (game_id);
CREATE INDEX IF NOT EXISTS poker_actions_game_seq_idx ON poker_actions (game_id, sequence);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Extend tournament game_type enum if tournaments table exists
-- ─────────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  -- Only runs if 001_tournament_tables migration has already been applied
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_name = 'tournaments'
  ) THEN
    -- game_type on tournaments table uses the same game_type enum; already extended above
    NULL;
  END IF;
END $$;
