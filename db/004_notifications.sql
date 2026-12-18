-- Notification inbox and optional push delivery. No real records seeded.
ALTER TABLE mobile_profiles ADD COLUMN IF NOT EXISTS notifications_seen_at timestamptz;
CREATE TABLE IF NOT EXISTS mobile_push_devices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL REFERENCES mobile_profiles(user_id),
 session_id text NOT NULL REFERENCES "session"(id) ON DELETE CASCADE,
 token text NOT NULL UNIQUE CHECK(length(token) BETWEEN 20 AND 2048),
 enabled boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobile_push_devices_owner ON mobile_push_devices(user_id) WHERE enabled;
-- Never include names or child data in an external push notification.
CREATE TABLE IF NOT EXISTS mobile_push_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('student_event','post')),
 source_id uuid NOT NULL,
 device_id uuid NOT NULL REFERENCES mobile_push_devices(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 0,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','skipped')),
 UNIQUE(kind,source_id,device_id)
);
CREATE INDEX IF NOT EXISTS mobile_push_jobs_pending ON mobile_push_jobs(next_attempt_at) WHERE state IN ('pending','sending');
-- Current permissions are rechecked for every inbox read and every delivery.
CREATE OR REPLACE FUNCTION mobile_can_receive(p_user text,p_kind text,p_source uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
 SELECT 1 FROM mobile_profiles p LEFT JOIN employees e ON e.id=p.employee_id
 WHERE p.user_id=p_user AND p.enabled AND (p.role='parent' OR e.status='aktif')
 AND (
  (p_kind='student_event' AND p.role='parent' AND EXISTS (
   SELECT 1 FROM student_events ev JOIN students st ON st.id=ev.student_id
   JOIN guardian_students g ON g.student_id=st.id AND g.user_id=p.user_id AND g.enabled
   WHERE ev.id=p_source AND st.status='aktif'
  ))
  OR (p_kind='post' AND EXISTS (
   SELECT 1 FROM posts po WHERE po.id=p_source AND po.status='published'
   AND (po.school_id IS NULL OR (p.role<>'parent' AND po.school_id=e.school_id)
   OR (p.role='parent' AND EXISTS(SELECT 1 FROM guardian_students g JOIN students st ON st.id=g.student_id WHERE g.user_id=p.user_id AND g.enabled AND st.status='aktif' AND st.school_id=po.school_id)))
  ))
 ))
$$;
CREATE OR REPLACE FUNCTION queue_mobile_push()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE notification_kind text;
BEGIN
 IF TG_TABLE_NAME='student_events' THEN notification_kind:='student_event';
 ELSE
  IF NEW.status<>'published' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
   IF OLD.status='published' THEN RETURN NEW; END IF;
  END IF;
  notification_kind:='post';
 END IF;
 INSERT INTO mobile_push_jobs(kind,source_id,device_id)
 SELECT notification_kind,NEW.id,d.id FROM mobile_push_devices d
 JOIN "session" s ON s.id=d.session_id AND s."userId"=d.user_id AND s."expiresAt">now()
 WHERE d.enabled AND mobile_can_receive(d.user_id,notification_kind,NEW.id)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER mobile_push_on_attendance AFTER INSERT ON student_events FOR EACH ROW EXECUTE FUNCTION queue_mobile_push();
CREATE OR REPLACE TRIGGER mobile_push_on_post AFTER INSERT OR UPDATE OF status ON posts FOR EACH ROW EXECUTE FUNCTION queue_mobile_push();
REVOKE EXECUTE ON FUNCTION mobile_can_receive(text,text,uuid),queue_mobile_push() FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
  GRANT SELECT,INSERT,UPDATE ON mobile_push_devices,mobile_push_jobs TO amanah_app;
  GRANT EXECUTE ON FUNCTION mobile_can_receive(text,text,uuid),queue_mobile_push() TO amanah_app;
 END IF;
END $$;
