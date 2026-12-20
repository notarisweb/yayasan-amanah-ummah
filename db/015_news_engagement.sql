-- Additive editorial tags and moderated public comments. No existing posts are removed.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE posts ADD COLUMN IF NOT EXISTS comments_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS news_comments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 author_name text NOT NULL CHECK(length(btrim(author_name)) BETWEEN 1 AND 60),
 body text NOT NULL CHECK(length(btrim(body)) BETWEEN 3 AND 1000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 moderated_at timestamptz,
 moderated_by text REFERENCES "user"(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS comments_public ON news_comments(post_id,created_at DESC,id DESC) WHERE status='approved';
CREATE INDEX IF NOT EXISTS comments_moderation ON news_comments(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS comments_post ON news_comments(post_id);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT SELECT,INSERT,UPDATE ON news_comments TO amanah_app;
END IF; END $$;
