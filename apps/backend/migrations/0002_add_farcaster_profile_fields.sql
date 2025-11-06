-- Migration: Add Farcaster profile fields to users table
-- Makes farcaster_id nullable and adds username, display_name, pfp_url

-- Make farcaster_id nullable (users can auth with wallet only)
ALTER TABLE users ALTER COLUMN farcaster_id DROP NOT NULL;

-- Add Farcaster profile fields
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS pfp_url TEXT;

-- Update existing records: set wallet_address as username if username is null
UPDATE users SET username = SUBSTRING(wallet_address, 1, 8) WHERE username IS NULL;
