-- Optional staff-only supervised photo attendance. Not biometric face matching.
-- Keep existing units running until foundation administrators explicitly commission it.
CREATE TABLE IF NOT EXISTS attendance_photo_policy (
 school_id text PRIMARY KEY REFERENCES school_attendance_settings(school_id),
 enabled boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by text NOT NULL REFERENCES "user"(id)
);
CREATE TABLE IF NOT EXISTS attendance_photo_requests (
 id uuid PRIMARY KEY, school_id text NOT NULL REFERENCES schools(id),
 employee_id uuid NOT NULL, actor text NOT NULL REFERENCES "user"(id),
 event_type text NOT NULL CHECK(event_type IN ('check_in','check_out')),
 event_date date NOT NULL, captured_at timestamptz NOT NULL,
 photo_expires_at timestamptz NOT NULL CHECK(photo_expires_at=captured_at+interval '1440 hours'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewed_by text REFERENCES "user"(id), reviewed_at timestamptz,
 decision_reason text, event_id uuid UNIQUE REFERENCES employee_events(id),
 FOREIGN KEY(employee_id,school_id) REFERENCES employees(id,school_id),
 CHECK(reviewed_by IS NULL OR reviewed_by<>actor),
 CHECK((status='approved')=(event_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_photo_pending_once ON attendance_photo_requests(employee_id,event_date,event_type) WHERE status='pending';
CREATE INDEX IF NOT EXISTS attendance_photo_school_day ON attendance_photo_requests(school_id,event_date,captured_at);
-- Enforce the policy at the existing DB entrypoints, even for older APKs.
CREATE OR REPLACE FUNCTION record_employee_event(p_employee uuid,p_event text,p_actor text,p_source text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 PERFORM 1 FROM employees e WHERE e.id=p_employee AND e.status='aktif' AND (
  (p_source='administrator' AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=e.school_id)) AND NOT (EXISTS(SELECT 1 FROM attendance_photo_policy ap WHERE ap.school_id=e.school_id AND ap.enabled) AND EXISTS(SELECT 1 FROM mobile_profiles mp WHERE mp.user_id=p_actor AND mp.employee_id=e.id))) OR
  (p_source='self_report' AND NOT EXISTS(SELECT 1 FROM attendance_photo_policy ap WHERE ap.school_id=e.school_id AND ap.enabled) AND NOT EXISTS(SELECT 1 FROM school_attendance_settings s WHERE s.school_id=e.school_id AND s.enabled) AND EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND p.employee_id=e.id))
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
 IF NOT FOUND OR EXISTS(SELECT 1 FROM attendance_photo_policy pp WHERE pp.school_id=p_school AND pp.enabled) OR qr_distance_m(p_lat,p_lon,cfg.latitude,cfg.longitude)+p_accuracy>cfg.radius_m THEN RETURN; END IF;
 IF p_event='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=p_school AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(emp,d,p_event,p_actor,'qr',clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;


CREATE OR REPLACE FUNCTION submit_attendance_photo(p_id uuid,p_actor text,p_school text,p_event text,p_lat double precision,p_lon double precision,p_accuracy double precision)
RETURNS TABLE(id uuid,captured_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; emp uuid; last_event text; cfg school_attendance_settings%ROWTYPE; captured timestamptz := clock_timestamp();
BEGIN
 IF p_event IS NULL OR p_event NOT IN ('check_in','check_out') OR p_lat IS NULL OR p_lon IS NULL OR p_accuracy IS NULL OR NOT(p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180 AND p_accuracy BETWEEN 0 AND 100) THEN RETURN; END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND e.school_id=p_school FOR UPDATE OF e,p;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT s.* INTO cfg FROM school_attendance_settings s WHERE s.school_id=p_school AND s.enabled FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM attendance_photo_policy pp WHERE pp.school_id=p_school AND pp.enabled) OR qr_distance_m(p_lat,p_lon,cfg.latitude,cfg.longitude)+p_accuracy>cfg.radius_m THEN RETURN; END IF;
 IF p_event='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=p_school AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO attendance_photo_requests(id,school_id,employee_id,actor,event_type,event_date,captured_at,photo_expires_at)
 VALUES(p_id,p_school,emp,p_actor,p_event,d,captured,captured+interval '1440 hours') ON CONFLICT DO NOTHING RETURNING attendance_photo_requests.id,attendance_photo_requests.captured_at;
 END IF;
END $$;

-- Approvals are same-day, separately scoped, audit logged and cannot be self-approved.
-- The existing administrator source intentionally distinguishes supervised approval from automatic biometrics.
CREATE OR REPLACE FUNCTION decide_attendance_photo(p_id uuid,p_reviewer text,p_approve boolean,p_reason text)
RETURNS TABLE(id uuid,status text) LANGUAGE plpgsql AS $$
DECLARE req attendance_photo_requests%ROWTYPE; last_event text; eid uuid; d date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 SELECT r.* INTO req FROM attendance_photo_requests r WHERE r.id=p_id AND r.actor<>p_reviewer AND r.status='pending'
 AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_reviewer AND (m.role='foundation_admin' OR m.school_id=r.school_id)) FOR UPDATE;
 IF NOT FOUND OR req.event_date<>d OR req.photo_expires_at<=now() OR length(trim(coalesce(p_reason,'')))<3 OR length(p_reason)>300 THEN RETURN; END IF;
 IF p_approve THEN
  PERFORM 1 FROM employees e JOIN mobile_profiles p ON p.employee_id=e.id AND p.user_id=req.actor AND p.enabled AND p.role IN ('teacher','staff')
   WHERE e.id=req.employee_id AND e.school_id=req.school_id AND e.status='aktif' FOR UPDATE OF e,p;
  IF NOT FOUND THEN RETURN; END IF;
  IF req.event_type='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=req.employee_id AND l.school_id=req.school_id AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
  SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=req.employee_id AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
  IF NOT coalesce((last_event IS NULL AND req.event_type='check_in') OR (last_event='check_in' AND req.event_type='check_out'),false) THEN RETURN; END IF;
  INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at)
  VALUES(req.employee_id,req.event_date,req.event_type,p_reviewer,'administrator',req.captured_at) ON CONFLICT DO NOTHING RETURNING employee_events.id INTO eid;
  IF eid IS NULL THEN RETURN; END IF;
 END IF;
 UPDATE attendance_photo_requests r SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_by=p_reviewer,reviewed_at=now(),decision_reason=trim(p_reason),event_id=eid WHERE r.id=p_id;
 INSERT INTO audit_log(actor,action,target) VALUES(p_reviewer,CASE WHEN p_approve THEN 'attendance.photo.approve' ELSE 'attendance.photo.reject' END,p_id::text);
 RETURN QUERY SELECT r.id,r.status FROM attendance_photo_requests r WHERE r.id=p_id;
END $$;
REVOKE EXECUTE ON FUNCTION submit_attendance_photo(uuid,text,text,text,double precision,double precision,double precision),decide_attendance_photo(uuid,text,boolean,text) FROM PUBLIC;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT SELECT,INSERT,UPDATE ON attendance_photo_policy TO amanah_app;
 GRANT SELECT,INSERT,UPDATE ON attendance_photo_requests TO amanah_app;
 GRANT EXECUTE ON FUNCTION submit_attendance_photo(uuid,text,text,text,double precision,double precision,double precision),decide_attendance_photo(uuid,text,boolean,text) TO amanah_app;
END IF; END $$;
