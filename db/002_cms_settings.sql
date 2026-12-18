-- Additive migration: no existing records removed or rewritten.
CREATE TABLE IF NOT EXISTS site_settings (
  id text PRIMARY KEY CHECK (id = 'foundation'),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_alt text;
-- Existing deployments use a restricted runtime role. Fresh installs may
-- provision it separately; grant only the required rights if present.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE site_settings TO amanah_app;
  END IF;
END $$;
