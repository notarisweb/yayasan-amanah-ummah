-- Object metadata only; binary media resides in two private R2 buckets.
CREATE TABLE IF NOT EXISTS media_budget (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), allocated_bytes bigint NOT NULL DEFAULT 0 CHECK(allocated_bytes BETWEEN 0 AND 7000000000),
 allocated_objects integer NOT NULL DEFAULT 0 CHECK(allocated_objects BETWEEN 0 AND 25000)
);
INSERT INTO media_budget(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS media_assets (
 id uuid PRIMARY KEY, school_id text REFERENCES schools(id), uploaded_by text NOT NULL REFERENCES "user"(id),
 purpose text NOT NULL CHECK(purpose IN ('news','brand','employee_photo','student_photo','document','ppdb_document')),
 target_id uuid, filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 120),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/webp','application/pdf')),
 encoding text NOT NULL CHECK(encoding IN ('identity','gzip')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 3145728), original_bytes integer NOT NULL CHECK(original_bytes BETWEEN 1 AND 3145728),
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','ready')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((purpose IN ('employee_photo','student_photo','ppdb_document'))=(target_id IS NOT NULL)),
 CHECK(purpose NOT IN ('employee_photo','student_photo','ppdb_document') OR school_id IS NOT NULL),
 CHECK(purpose<>'brand' OR school_id IS NULL),
 CHECK((purpose IN ('document','ppdb_document'))=(mime='application/pdf')),
 CHECK(mime='application/pdf' OR (bytes<=327680 AND encoding='identity')),
 CHECK((encoding='identity' AND bytes=original_bytes) OR (encoding='gzip' AND mime='application/pdf' AND bytes<original_bytes))
);
CREATE INDEX IF NOT EXISTS media_assets_scope ON media_assets(school_id,created_at DESC);
CREATE INDEX IF NOT EXISTS media_assets_target ON media_assets(purpose,target_id,created_at DESC);

-- Atomic quota reservation (including uncertain failures) before any R2 PUT.
-- Authorization and target-school checks are also enforced here.
CREATE OR REPLACE FUNCTION reserve_media_asset(p_id uuid,p_actor text,p_school text,p_purpose text,p_target uuid,p_filename text,p_mime text,p_encoding text,p_bytes integer,p_original integer)
RETURNS TABLE(id uuid) LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR (p_school IS NOT NULL AND m.school_id=p_school))) THEN RETURN; END IF;
 IF p_purpose='brand' AND (p_school IS NOT NULL OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND m.role='foundation_admin')) THEN RETURN; END IF;
 IF p_purpose='student_photo' AND NOT EXISTS(SELECT 1 FROM students s WHERE s.id=p_target AND s.school_id=p_school) THEN RETURN; END IF;
 IF p_purpose='employee_photo' AND NOT EXISTS(SELECT 1 FROM employees e WHERE e.id=p_target AND e.school_id=p_school) THEN RETURN; END IF;
 IF p_purpose='ppdb_document' AND NOT EXISTS(SELECT 1 FROM applications a JOIN admission_cycles c ON c.id=a.cycle_id WHERE a.id=p_target AND c.school_id=p_school) THEN RETURN; END IF;
 IF p_bytes IS NULL OR p_bytes<1 OR p_bytes>3145728 THEN RETURN; END IF;
 UPDATE media_budget b SET allocated_bytes=b.allocated_bytes+p_bytes,allocated_objects=b.allocated_objects+1 WHERE b.id AND b.allocated_bytes+p_bytes<=7000000000 AND b.allocated_objects<25000;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO media_assets(id,school_id,uploaded_by,purpose,target_id,filename,mime,encoding,bytes,original_bytes)
 VALUES(p_id,p_school,p_actor,p_purpose,p_target,p_filename,p_mime,p_encoding,p_bytes,p_original);
 RETURN QUERY SELECT p_id;
END $$;
REVOKE EXECUTE ON FUNCTION reserve_media_asset(uuid,text,text,text,uuid,text,text,text,integer,integer) FROM PUBLIC;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT SELECT ON media_budget TO amanah_app;
 GRANT SELECT,UPDATE ON media_assets TO amanah_app;
 GRANT EXECUTE ON FUNCTION reserve_media_asset(uuid,text,text,text,uuid,text,text,text,integer,integer) TO amanah_app;
END IF; END $$;
-- SECURITY DEFINER with fixed search_path only on the quota reservation function:
-- app role need not have write privileges on the quota counter; scope checked internally.
ALTER FUNCTION reserve_media_asset(uuid,text,text,text,uuid,text,text,text,integer,integer) SECURITY DEFINER;
ALTER FUNCTION reserve_media_asset(uuid,text,text,text,uuid,text,text,text,integer,integer) SET search_path = public, pg_temp;
