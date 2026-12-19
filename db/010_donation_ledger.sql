-- Additive donation receipts ledger. Previously published campaign amounts are
-- retained unchanged as opening amounts in site_settings.
CREATE TABLE IF NOT EXISTS donation_transactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_key uuid NOT NULL UNIQUE,
 reference text NOT NULL UNIQUE CHECK (reference ~ '^AU-[0-9A-F]{16}$'),
 campaign_id text NOT NULL CHECK (campaign_id ~ '^[a-z0-9-]{1,60}$'),
 campaign_title text NOT NULL CHECK (char_length(campaign_title) BETWEEN 2 AND 160),
 donor_name text NOT NULL CHECK (char_length(donor_name) BETWEEN 2 AND 100),
 donor_phone text NOT NULL CHECK (donor_phone ~ '^[1-9][0-9]{7,14}$'),
 amount bigint NOT NULL CHECK (amount BETWEEN 1000 AND 100000000),
 payment_method text NOT NULL CHECK (payment_method IN ('qris','transfer','cash')),
 source text NOT NULL CHECK (source IN ('web','admin')),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','voided')),
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by text,
 payment_date date,
 payment_reference text CHECK (payment_reference IS NULL OR char_length(payment_reference) BETWEEN 3 AND 100),
 reviewed_at timestamptz,
 reviewed_by text,
 review_note text CHECK (review_note IS NULL OR char_length(review_note)<=500),
 voided_at timestamptz,
 voided_by text,
 void_reason text CHECK (void_reason IS NULL OR char_length(void_reason) BETWEEN 3 AND 500),
 CHECK ((source='web' AND payment_method='qris' AND created_by IS NULL) OR (source='admin' AND created_by IS NOT NULL)),
 CHECK ((status='pending' AND reviewed_at IS NULL AND reviewed_by IS NULL AND payment_reference IS NULL AND payment_date IS NULL)
  OR (status='rejected' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND review_note IS NOT NULL AND char_length(review_note)>=3 AND payment_reference IS NULL AND payment_date IS NULL)
  OR (status IN ('verified','voided') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND payment_reference IS NOT NULL AND payment_date IS NOT NULL)),
 CHECK ((status='voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL) OR (status<>'voided' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS donation_verified_payment_unique ON donation_transactions(payment_method,lower(payment_reference)) WHERE status='verified';
CREATE INDEX IF NOT EXISTS donation_ledger_status_created ON donation_transactions(status,created_at DESC);
CREATE INDEX IF NOT EXISTS donation_ledger_campaign_date ON donation_transactions(campaign_id,payment_date) WHERE status='verified';
CREATE INDEX IF NOT EXISTS donation_ledger_created ON donation_transactions(created_at DESC,id);
GRANT SELECT, INSERT, UPDATE ON donation_transactions TO amanah_app;
