-- Additive editorial metadata. Legacy posts and links stay intact.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS seo_title text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS seo_description text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS published_at timestamptz;
CREATE INDEX IF NOT EXISTS posts_public_editorial ON posts((COALESCE(published_at,created_at)) DESC,id DESC) WHERE status='published';
