-- Registered-device biometric attendance. No photos, face embeddings, or location history.
CREATE TABLE IF NOT EXISTS staff_biometric_policy (
 school_id text PRIMARY KEY REFERENCES school_attendance_settings(school_id),
 enabled boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by text NOT NULL REFERENCES "user"(id)
);
CREATE TABLE IF NOT EXISTS staff_biometric_devices (
 id uuid PRIMARY KEY, actor text NOT NULL REFERENCES "user"(id), employee_id uuid NOT NULL,
 school_id text NOT NULL REFERENCES schools(id), public_key text NOT NULL CHECK(length(public_key) BETWEEN 300 AND 800),
 pairing_code text NOT NULL CHECK(pairing_code ~ '^[0-9A-F]{12}$'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','revoked')),
 requested_at timestamptz NOT NULL DEFAULT now(), reviewed_by text REFERENCES "user"(id), reviewed_at timestamptz,
 FOREIGN KEY(employee_id,school_id) REFERENCES employees(id,school_id),
 CHECK(reviewed_by IS NULL OR reviewed_by<>actor)
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_biometric_one_device ON staff_biometric_devices(actor) WHERE status IN ('pending','active');
CREATE INDEX IF NOT EXISTS staff_biometric_school ON staff_biometric_devices(school_id,status);
-- Only two bounded challenge rows per user; each replacement invalidates the old challenge.
CREATE TABLE IF NOT EXISTS staff_biometric_challenges (
 actor text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, kind text NOT NULL CHECK(kind IN ('enroll','attendance')),
 id uuid NOT NULL UNIQUE, session_id text NOT NULL, school_id text NOT NULL REFERENCES schools(id),
 device_id uuid REFERENCES staff_biometric_devices(id), event_type text CHECK(event_type IN ('check_in','check_out')),
 expires_at timestamptz NOT NULL, used_at timestamptz,
 PRIMARY KEY(actor,kind), CHECK((kind='enroll' AND device_id IS NULL AND event_type IS NULL) OR (kind='attendance' AND device_id IS NOT NULL AND event_type IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS staff_biometric_events (
 event_id uuid PRIMARY KEY REFERENCES employee_events(id),
 device_id uuid NOT NULL REFERENCES staff_biometric_devices(id)
);

CREATE OR REPLACE FUNCTION record_employee_event(p_employee uuid,p_event text,p_actor text,p_source text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 PERFORM 1 FROM employees e WHERE e.id=p_employee AND e.status='aktif' AND (
  (p_source='administrator' AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=e.school_id)) AND NOT (EXISTS(SELECT 1 FROM staff_biometric_policy bp WHERE bp.school_id=e.school_id AND bp.enabled) AND EXISTS(SELECT 1 FROM mobile_profiles mp WHERE mp.user_id=p_actor AND mp.employee_id=e.id))) OR
  (p_source='self_report' AND NOT EXISTS(SELECT 1 FROM staff_biometric_policy bp WHERE bp.school_id=e.school_id AND bp.enabled) AND NOT EXISTS(SELECT 1 FROM school_attendance_settings s WHERE s.school_id=e.school_id AND s.enabled) AND EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND p.employee_id=e.id))
 ) FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=p_employee AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(p_employee,d,p_event,p_actor,p_source,clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION record_qr_employee_event(p_actor text,p_school text,p_event text,p_lat double precision,p_lon double precision,p_accuracy double precision)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; emp uuid; last_event text; cfg school_attendance_settings%ROWTYPE;
BEGIN
 IF p_event IS NULL OR p_event NOT IN ('check_in','check_out') OR p_lat IS NULL OR p_lon IS NULL OR p_accuracy IS NULL OR NOT(p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180 AND p_accuracy BETWEEN 0 AND 100) THEN RETURN; END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND e.school_id=p_school FOR UPDATE OF e,p;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT s.* INTO cfg FROM school_attendance_settings s WHERE s.school_id=p_school AND s.enabled FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM staff_biometric_policy bp WHERE bp.school_id=p_school AND bp.enabled) OR qr_distance_m(p_lat,p_lon,cfg.latitude,cfg.longitude)+p_accuracy>cfg.radius_m THEN RETURN; END IF;
 IF p_event='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=p_school AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(emp,d,p_event,p_actor,'qr',clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;


-- Called by the authenticated Worker only, after it verifies proof of key possession.
CREATE OR REPLACE FUNCTION complete_staff_bio_enrollment(p_actor text,p_session text,p_id uuid,p_key text,p_code text)
RETURNS TABLE(id uuid,pairing_code text) LANGUAGE plpgsql AS $$
DECLARE ch staff_biometric_challenges%ROWTYPE; emp uuid; created uuid;
BEGIN
 SELECT c.* INTO ch FROM staff_biometric_challenges c WHERE c.actor=p_actor AND c.kind='enroll' AND c.id=p_id AND c.session_id=p_session AND c.used_at IS NULL AND c.expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON p.employee_id=e.id AND e.status='aktif' WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND e.school_id=ch.school_id FOR UPDATE OF e,p;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM staff_biometric_devices d WHERE d.actor=p_actor AND d.status IN ('pending','active')) THEN RETURN; END IF;
 INSERT INTO staff_biometric_devices(id,actor,employee_id,school_id,public_key,pairing_code) VALUES(ch.id,p_actor,emp,ch.school_id,p_key,p_code) ON CONFLICT DO NOTHING RETURNING staff_biometric_devices.id INTO created;
 IF created IS NULL THEN RETURN; END IF;
 UPDATE staff_biometric_challenges c SET used_at=now() WHERE c.id=p_id;
 INSERT INTO audit_log(actor,action,target) VALUES(p_actor,'biometric.device.request',created::text);
 RETURN QUERY SELECT d.id,d.pairing_code FROM staff_biometric_devices d WHERE d.id=created;
END $$;

CREATE OR REPLACE FUNCTION decide_staff_bio_device(p_id uuid,p_reviewer text,p_approve boolean)
RETURNS TABLE(id uuid,status text) LANGUAGE plpgsql AS $$
DECLARE dev staff_biometric_devices%ROWTYPE;
BEGIN
 SELECT d.* INTO dev FROM staff_biometric_devices d WHERE d.id=p_id AND d.actor<>p_reviewer AND d.status IN ('pending','active')
 AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_reviewer AND (m.role='foundation_admin' OR m.school_id=d.school_id)) FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF p_approve THEN
  IF dev.status<>'pending' OR dev.requested_at<now()-interval '1 day' THEN RETURN; END IF;
  IF NOT EXISTS(SELECT 1 FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif'
     WHERE p.user_id=dev.actor AND p.enabled AND p.role IN ('teacher','staff') AND e.id=dev.employee_id AND e.school_id=dev.school_id) THEN RETURN; END IF;
 END IF;
 UPDATE staff_biometric_devices d SET status=CASE WHEN p_approve THEN 'active' ELSE 'revoked' END,reviewed_by=p_reviewer,reviewed_at=now() WHERE d.id=p_id;
 INSERT INTO audit_log(actor,action,target) VALUES(p_reviewer,CASE WHEN p_approve THEN 'biometric.device.approve' ELSE 'biometric.device.revoke' END,p_id::text);
 RETURN QUERY SELECT d.id,d.status FROM staff_biometric_devices d WHERE d.id=p_id;
END $$;

-- Validate QR school and geofence before issuing a short, action-bound challenge.
-- No GPS coordinates are stored.
CREATE OR REPLACE FUNCTION begin_staff_bio_attendance(p_actor text,p_session text,p_id uuid,p_school text,p_event text,p_lat double precision,p_lon double precision,p_accuracy double precision)
RETURNS TABLE(id uuid,device_id uuid,expires_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE emp uuid; dev uuid; cfg school_attendance_settings%ROWTYPE; last_event text; d date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 IF p_event IS NULL OR p_event NOT IN ('check_in','check_out') OR p_lat IS NULL OR p_lon IS NULL OR p_accuracy IS NULL OR NOT(p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180 AND p_accuracy BETWEEN 0 AND 100) THEN RETURN; END IF;
 SELECT e.id,b.id INTO emp,dev FROM staff_biometric_devices b JOIN mobile_profiles p ON p.user_id=b.actor AND p.employee_id=b.employee_id AND p.enabled AND p.role IN ('teacher','staff')
 JOIN employees e ON e.id=p.employee_id AND e.school_id=b.school_id AND e.status='aktif'
 WHERE b.actor=p_actor AND b.school_id=p_school AND b.status='active';
 IF NOT FOUND THEN RETURN; END IF;
 SELECT s.* INTO cfg FROM school_attendance_settings s JOIN staff_biometric_policy bp ON bp.school_id=s.school_id AND bp.enabled WHERE s.school_id=p_school AND s.enabled;
 IF NOT FOUND OR qr_distance_m(p_lat,p_lon,cfg.latitude,cfg.longitude)+p_accuracy>cfg.radius_m THEN RETURN; END IF;
 IF p_event='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=p_school AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF NOT coalesce((last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out'),false) THEN RETURN; END IF;
 RETURN QUERY INSERT INTO staff_biometric_challenges(actor,kind,id,session_id,school_id,device_id,event_type,expires_at,used_at)
 VALUES(p_actor,'attendance',p_id,p_session,p_school,dev,p_event,now()+interval '60 seconds',NULL)
 ON CONFLICT(actor,kind) DO UPDATE SET id=excluded.id,session_id=excluded.session_id,school_id=excluded.school_id,device_id=excluded.device_id,event_type=excluded.event_type,expires_at=excluded.expires_at,used_at=NULL
 RETURNING staff_biometric_challenges.id,staff_biometric_challenges.device_id,staff_biometric_challenges.expires_at;
END $$;

-- The Worker verifies the signature against the registered key before calling this.
-- Consume exactly once; any scope/permission change or duplicate event fails closed.
CREATE OR REPLACE FUNCTION finish_staff_bio_attendance(p_actor text,p_session text,p_id uuid)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE ch staff_biometric_challenges%ROWTYPE; emp uuid; last_event text; event_id uuid; d date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 SELECT c.* INTO ch FROM staff_biometric_challenges c WHERE c.actor=p_actor AND c.kind='attendance' AND c.id=p_id AND c.session_id=p_session AND c.used_at IS NULL AND c.expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE staff_biometric_challenges c SET used_at=now() WHERE c.id=p_id;
 SELECT e.id INTO emp FROM staff_biometric_devices b JOIN mobile_profiles p ON p.user_id=b.actor AND p.employee_id=b.employee_id AND p.enabled AND p.role IN ('teacher','staff')
 JOIN employees e ON e.id=p.employee_id AND e.school_id=b.school_id AND e.status='aktif' WHERE b.id=ch.device_id AND b.actor=p_actor AND b.status='active' AND e.school_id=ch.school_id FOR UPDATE OF b,p,e;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM 1 FROM school_attendance_settings s JOIN staff_biometric_policy bp ON bp.school_id=s.school_id AND bp.enabled WHERE s.school_id=ch.school_id AND s.enabled FOR SHARE OF s,bp;
 IF NOT FOUND THEN RETURN; END IF;
 IF ch.event_type='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=ch.school_id AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF NOT coalesce((last_event IS NULL AND ch.event_type='check_in') OR (last_event='check_in' AND ch.event_type='check_out'),false) THEN RETURN; END IF;
 INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(emp,d,ch.event_type,p_actor,'qr',clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id INTO event_id;
 IF event_id IS NULL THEN RETURN; END IF;
 INSERT INTO staff_biometric_events(event_id,device_id) VALUES(event_id,ch.device_id);
 INSERT INTO audit_log(actor,action,target) VALUES(p_actor,'biometric.attendance',event_id::text);
 RETURN QUERY SELECT e.id,e.event_type,e.created_at FROM employee_events e WHERE e.id=event_id;
END $$;
REVOKE EXECUTE ON FUNCTION complete_staff_bio_enrollment(text,text,uuid,text,text),decide_staff_bio_device(uuid,text,boolean),begin_staff_bio_attendance(text,text,uuid,text,text,double precision,double precision,double precision),finish_staff_bio_attendance(text,text,uuid) FROM PUBLIC;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT SELECT,INSERT,UPDATE ON staff_biometric_policy,staff_biometric_devices,staff_biometric_challenges TO amanah_app;
 GRANT SELECT,INSERT ON staff_biometric_events TO amanah_app;
 GRANT EXECUTE ON FUNCTION complete_staff_bio_enrollment(text,text,uuid,text,text),decide_staff_bio_device(uuid,text,boolean),begin_staff_bio_attendance(text,text,uuid,text,text,double precision,double precision,double precision),finish_staff_bio_attendance(text,text,uuid) TO amanah_app;
END IF; END $$;
