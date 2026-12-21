-- Additive migration, preserves all existing administrator access.
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
