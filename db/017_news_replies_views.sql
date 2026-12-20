-- Add official admin replies and article-view aggregate counters without resetting prior data.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS view_count bigint NOT NULL DEFAULT 0 CHECK(view_count >= 0);
ALTER TABLE news_comments ADD COLUMN IF NOT EXISTS reply_body text CHECK(reply_body IS NULL OR length(btrim(reply_body)) BETWEEN 3 AND 1000);
ALTER TABLE news_comments ADD COLUMN IF NOT EXISTS reply_at timestamptz;
ALTER TABLE news_comments ADD COLUMN IF NOT EXISTS reply_by text REFERENCES "user"(id) ON DELETE SET NULL;
ALTER TABLE news_comments ADD COLUMN IF NOT EXISTS reply_author text CHECK(reply_author IS NULL OR reply_author IN ('Admin Yayasan','Admin Sekolah'));
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT DELETE ON news_comments TO amanah_app;
END IF; END $$;
