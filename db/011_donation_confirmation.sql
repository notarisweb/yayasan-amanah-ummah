-- Separate donor confirmation from actual receipt verification.
ALTER TABLE donation_transactions ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
ALTER TABLE donation_transactions ADD COLUMN IF NOT EXISTS notification_status text NOT NULL DEFAULT 'not_requested' CHECK (notification_status IN ('not_requested','sending','queued','failed','unknown','unconfigured','limited'));
