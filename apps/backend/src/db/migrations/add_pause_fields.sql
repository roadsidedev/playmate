-- Add 'paused' status to game_status enum
DO $$ BEGIN
  ALTER TYPE game_status ADD VALUE IF NOT EXISTS 'paused';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Add pause tracking columns to games table
ALTER TABLE games 
  ADD COLUMN IF NOT EXISTS paused_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMP;

-- Add indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_games_paused_by ON games(paused_by);
CREATE INDEX IF NOT EXISTS idx_games_paused_at ON games(paused_at);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);
