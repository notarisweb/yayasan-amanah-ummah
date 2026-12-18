-- Per-unit commissioning, opaque pupil cards, dated duty appointments; no seeded personal data.
CREATE TABLE IF NOT EXISTS school_attendance_settings (
 school_id text PRIMARY KEY REFERENCES schools(id), enabled boolean NOT NULL DEFAULT false,
 latitude double precision NOT NULL CHECK(latitude BETWEEN -90 AND 90), longitude double precision NOT NULL CHECK(longitude BETWEEN -180 AND 180),
 radius_m int NOT NULL CHECK(radius_m BETWEEN 50 AND 500), student_start time NOT NULL, staff_start time NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by text NOT NULL REFERENCES "user"(id)
);
CREATE TABLE IF NOT EXISTS student_qr_cards (
 student_id uuid PRIMARY KEY REFERENCES students(id), token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), enabled boolean NOT NULL DEFAULT true,
 issued_at timestamptz NOT NULL DEFAULT now(), issued_by text NOT NULL REFERENCES "user"(id)
);
CREATE TABLE IF NOT EXISTS attendance_duties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), school_id text NOT NULL REFERENCES schools(id), employee_id uuid NOT NULL,
 duty_date date NOT NULL, kind text NOT NULL CHECK(kind IN ('gate','substitute')), class_name text NOT NULL DEFAULT '',
 enabled boolean NOT NULL DEFAULT true, assigned_by text NOT NULL REFERENCES "user"(id), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(employee_id,school_id) REFERENCES employees(id,school_id),
 CHECK((kind='gate' AND class_name='') OR (kind='substitute' AND length(trim(class_name)) BETWEEN 1 AND 100)),
 UNIQUE(employee_id,duty_date,kind,class_name)
);
CREATE INDEX IF NOT EXISTS attendance_duties_school_day ON attendance_duties(school_id,duty_date) WHERE enabled;
ALTER TABLE employee_events DROP CONSTRAINT IF EXISTS employee_events_source_check;
ALTER TABLE employee_events ADD CONSTRAINT employee_events_source_check CHECK(source IN ('administrator','self_report','qr'));
ALTER TABLE student_events ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','qr'));

-- Only server-authenticated actor; all decisions use server WIB. No GPS coordinates are retained.
CREATE OR REPLACE FUNCTION qr_distance_m(lat1 double precision,lon1 double precision,lat2 double precision,lon2 double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT 6371000*2*asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(lat2-lat1)/2),2)+cos(radians(lat1))*cos(radians(lat2))*power(sin(radians(lon2-lon1)/2),2)))))
$$;
CREATE OR REPLACE FUNCTION qr_attendance_access(p_actor text)
RETURNS TABLE(school_id text,qr_enabled boolean,checked_in boolean,on_leave boolean,gate boolean,classes text[],last_event text,verified_source text)
LANGUAGE sql STABLE AS $$
 SELECT e.school_id,coalesce(cfg.enabled,false),coalesce(ev.event_type='check_in' AND ev.source IN ('qr','administrator'),false),
 EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=e.id AND l.school_id=e.school_id AND l.status='approved' AND l.starts_on<=d.today AND l.ends_on>=d.today),
 EXISTS(SELECT 1 FROM attendance_duties a WHERE a.employee_id=e.id AND a.school_id=e.school_id AND a.duty_date=d.today AND a.kind='gate' AND a.enabled),
 ARRAY(SELECT DISTINCT cl FROM (SELECT t.class_name cl FROM teaching_schedule t WHERE p.role='teacher' AND t.employee_id=e.id AND t.school_id=e.school_id AND t.active AND t.weekday=extract(isodow FROM d.today)
 UNION SELECT a.class_name FROM attendance_duties a WHERE p.role='teacher' AND a.employee_id=e.id AND a.school_id=e.school_id AND a.enabled AND a.duty_date=d.today AND a.kind='substitute') q ORDER BY cl),
 ev.event_type,ev.source
 FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif'
 CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date today) d
 LEFT JOIN school_attendance_settings cfg ON cfg.school_id=e.school_id
 LEFT JOIN LATERAL (SELECT x.event_type,x.source FROM employee_events x WHERE x.employee_id=e.id AND x.event_date=d.today ORDER BY (x.event_type='check_out') DESC LIMIT 1) ev ON true
 WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff')
$$;

-- Retain the old admin/manual flow for units not yet commissioned; no legacy self-report bypass once enabled.
CREATE OR REPLACE FUNCTION record_employee_event(p_employee uuid,p_event text,p_actor text,p_source text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 PERFORM 1 FROM employees e WHERE e.id=p_employee AND e.status='aktif' AND (
  (p_source='administrator' AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=e.school_id))) OR
  (p_source='self_report' AND NOT EXISTS(SELECT 1 FROM school_attendance_settings s WHERE s.school_id=e.school_id AND s.enabled) AND EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND p.employee_id=e.id))
 ) FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=p_employee AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(p_employee,d,p_event,p_actor,p_source,clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;

-- p_school is derived from the verified, short-lived signed school QR in the Worker.
CREATE OR REPLACE FUNCTION record_qr_employee_event(p_actor text,p_school text,p_event text,p_lat double precision,p_lon double precision,p_accuracy double precision)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; emp uuid; last_event text; cfg school_attendance_settings%ROWTYPE;
BEGIN
 IF p_event IS NULL OR p_event NOT IN ('check_in','check_out') OR p_lat IS NULL OR p_lon IS NULL OR p_accuracy IS NULL OR NOT(p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180 AND p_accuracy BETWEEN 0 AND 100) THEN RETURN; END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND e.school_id=p_school FOR UPDATE OF e,p;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT s.* INTO cfg FROM school_attendance_settings s WHERE s.school_id=p_school AND s.enabled FOR SHARE;
 IF NOT FOUND OR qr_distance_m(p_lat,p_lon,cfg.latitude,cfg.longitude)+p_accuracy>cfg.radius_m THEN RETURN; END IF;
 IF p_event='check_in' AND EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=emp AND l.school_id=p_school AND l.status='approved' AND d BETWEEN l.starts_on AND l.ends_on) THEN RETURN; END IF;
 SELECT x.event_type INTO last_event FROM employee_events x WHERE x.employee_id=emp AND x.event_date=d ORDER BY (x.event_type='check_out') DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
 RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source,created_at) VALUES(emp,d,p_event,p_actor,'qr',clock_timestamp()) ON CONFLICT DO NOTHING RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;

-- Common transition writer, called only after authorization and row locking by wrappers.
CREATE OR REPLACE FUNCTION qr_append_student(p_student uuid,p_event text,p_actor text,p_source text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 SELECT x.event_type INTO last_event FROM student_events x WHERE x.student_id=p_student AND x.event_date=d ORDER BY CASE x.event_type WHEN 'absent' THEN 5 WHEN 'picked_up' THEN 4 WHEN 'ready' THEN 3 WHEN 'in_class' THEN 2 ELSE 1 END DESC LIMIT 1;
 IF (last_event IS NULL AND p_event IN ('arrived','in_class','absent')) OR (last_event='arrived' AND p_event='in_class') OR (last_event='in_class' AND p_event='ready') OR (last_event='ready' AND p_event='picked_up') THEN
 RETURN QUERY INSERT INTO student_events(student_id,event_date,event_type,recorded_by,source,created_at) VALUES(p_student,d,p_event,p_actor,p_source,clock_timestamp()) ON CONFLICT DO NOTHING RETURNING student_events.id,student_events.event_type,student_events.created_at;
 END IF;
END $$;
-- Old clients may record manual classroom attendance only on units not yet commissioned.
-- Once commissioned, only manual absence (after check-in and with class permission) remains available.
CREATE OR REPLACE FUNCTION record_student_event(p_student uuid,p_event text,p_actor text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz) LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; st students%ROWTYPE; access record; emp uuid;
BEGIN
 SELECT * INTO st FROM students s WHERE s.id=p_student AND s.status='aktif'; IF NOT FOUND THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=st.school_id)) THEN
  PERFORM 1 FROM students s WHERE s.id=p_student AND s.status='aktif' AND s.school_id=st.school_id FOR UPDATE;
  IF FOUND THEN RETURN QUERY SELECT * FROM qr_append_student(p_student,p_event,p_actor,'manual'); END IF; RETURN;
 END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' AND e.school_id=st.school_id WHERE p.user_id=p_actor AND p.enabled AND p.role='teacher' FOR UPDATE OF e,p;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO access FROM qr_attendance_access(p_actor); IF NOT FOUND OR access.school_id<>st.school_id OR NOT(st.class_name=ANY(access.classes)) OR p_event NOT IN ('in_class','absent') THEN RETURN; END IF;
 IF access.qr_enabled AND (NOT access.checked_in OR access.on_leave OR p_event<>'absent') THEN RETURN; END IF;
 PERFORM 1 FROM students s WHERE s.id=p_student AND s.status='aktif' AND s.school_id=st.school_id AND s.class_name=st.class_name FOR UPDATE;
 IF FOUND THEN RETURN QUERY SELECT * FROM qr_append_student(p_student,p_event,p_actor,'manual'); END IF;
END $$;
CREATE OR REPLACE FUNCTION record_qr_student_event(p_actor text,p_token uuid,p_event text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz,student_name text) LANGUAGE plpgsql AS $$
DECLARE access record; st students%ROWTYPE; emp uuid;
BEGIN
 IF p_event IS NULL OR p_event NOT IN ('arrived','in_class','ready','picked_up') THEN RETURN; END IF;
 SELECT e.id INTO emp FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') FOR UPDATE OF e,p;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO access FROM qr_attendance_access(p_actor);
 IF NOT FOUND OR NOT access.qr_enabled OR NOT access.checked_in OR access.on_leave THEN RETURN; END IF;
 SELECT s.* INTO st FROM student_qr_cards q JOIN students s ON s.id=q.student_id AND s.status='aktif' WHERE q.token=p_token AND q.enabled AND s.school_id=access.school_id FOR UPDATE OF s,q;
 IF NOT FOUND THEN RETURN; END IF;
 IF (p_event='in_class' AND NOT(st.class_name=ANY(access.classes))) OR (p_event IN ('arrived','ready','picked_up') AND NOT access.gate) THEN RETURN; END IF;
 RETURN QUERY SELECT a.id,a.event_type,a.created_at,st.name FROM qr_append_student(st.id,p_event,p_actor,'qr') a;
END $$;
REVOKE EXECUTE ON FUNCTION qr_distance_m(double precision,double precision,double precision,double precision),qr_attendance_access(text),qr_append_student(uuid,text,text,text),record_qr_employee_event(text,text,text,double precision,double precision,double precision),record_qr_student_event(text,uuid,text) FROM PUBLIC;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
 GRANT SELECT,INSERT,UPDATE ON school_attendance_settings,student_qr_cards,attendance_duties TO amanah_app;
 GRANT EXECUTE ON FUNCTION qr_distance_m(double precision,double precision,double precision,double precision),qr_attendance_access(text),qr_append_student(uuid,text,text,text),record_qr_employee_event(text,text,text,double precision,double precision,double precision),record_qr_student_event(text,uuid,text) TO amanah_app;
END IF; END $$;
