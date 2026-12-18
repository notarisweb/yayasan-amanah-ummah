-- Additive school operations. No real student/employee data is seeded.
UPDATE site_settings SET content=jsonb_set(content,'{humas_whatsapp}','"https://wa.me/6285700700135"'::jsonb,true),updated_at=now()
WHERE id='foundation' AND NOT (content ? 'humas_whatsapp');

CREATE UNIQUE INDEX IF NOT EXISTS employees_school_pair ON employees(id,school_id);
CREATE TABLE IF NOT EXISTS teaching_schedule (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id text NOT NULL REFERENCES schools(id),
 employee_id uuid NOT NULL,
 class_name text NOT NULL CHECK(length(trim(class_name)) BETWEEN 1 AND 100),
 subject text NOT NULL CHECK(length(trim(subject)) BETWEEN 1 AND 120),
 weekday smallint NOT NULL CHECK(weekday BETWEEN 1 AND 7),
 starts_at time NOT NULL, ends_at time NOT NULL CHECK(ends_at>starts_at),
 room text NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(employee_id,school_id) REFERENCES employees(id,school_id)
);
CREATE INDEX IF NOT EXISTS schedules_school_class ON teaching_schedule(school_id,class_name,weekday,starts_at) WHERE active;
CREATE INDEX IF NOT EXISTS schedules_staff ON teaching_schedule(employee_id,weekday,starts_at) WHERE active;
CREATE TABLE IF NOT EXISTS student_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 student_id uuid NOT NULL REFERENCES students(id),
 event_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
 event_type text NOT NULL CHECK(event_type IN ('arrived','in_class','ready','picked_up','absent')),
 recorded_by text NOT NULL REFERENCES "user"(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(student_id,event_date,event_type)
);
CREATE INDEX IF NOT EXISTS student_events_day ON student_events(event_date,student_id);
CREATE TABLE IF NOT EXISTS employee_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES employees(id),
 event_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
 event_type text NOT NULL CHECK(event_type IN ('check_in','check_out')),
 source text NOT NULL CHECK(source IN ('administrator','self_report')),
 recorded_by text NOT NULL REFERENCES "user"(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(employee_id,event_date,event_type)
);
CREATE INDEX IF NOT EXISTS employee_events_day ON employee_events(event_date,employee_id);
CREATE TABLE IF NOT EXISTS mobile_profiles (
 user_id text PRIMARY KEY REFERENCES "user"(id),
 role text NOT NULL CHECK(role IN ('parent','teacher','staff')),
 employee_id uuid UNIQUE REFERENCES employees(id),
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((role='parent' AND employee_id IS NULL) OR (role IN ('teacher','staff') AND employee_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS guardian_students (
 user_id text NOT NULL REFERENCES mobile_profiles(user_id),
 student_id uuid NOT NULL REFERENCES students(id),
 linked_by text NOT NULL REFERENCES "user"(id),
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,student_id)
);
ALTER TABLE guardian_students ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS guardian_students_student ON guardian_students(student_id);
-- A single authorization-checked function serializes individual event streams.
-- It runs as the invoker (never SECURITY DEFINER). Record transitions are append-only.
CREATE OR REPLACE FUNCTION record_student_event(p_student uuid,p_event text,p_actor text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz)
LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 PERFORM 1 FROM students st WHERE st.id=p_student AND st.status='aktif' AND (
  EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=st.school_id)) OR
  EXISTS (SELECT 1 FROM mobile_profiles p JOIN employees e ON e.id=p.employee_id AND e.status='aktif' JOIN teaching_schedule t ON t.employee_id=e.id AND t.active
     WHERE p.user_id=p_actor AND p.enabled AND p.role='teacher' AND p_event IN ('in_class','absent') AND t.school_id=st.school_id AND t.class_name=st.class_name AND t.weekday=extract(isodow FROM d))
 ) FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT e.event_type INTO last_event FROM student_events e WHERE e.student_id=p_student AND e.event_date=d ORDER BY e.created_at DESC,e.id DESC LIMIT 1;
 IF (last_event IS NULL AND p_event IN ('arrived','in_class','absent')) OR
    (last_event='arrived' AND p_event='in_class') OR
    (last_event='in_class' AND p_event='ready') OR
    (last_event='ready' AND p_event='picked_up') THEN
   RETURN QUERY INSERT INTO student_events(student_id,event_date,event_type,recorded_by)
     VALUES(p_student,d,p_event,p_actor) ON CONFLICT DO NOTHING
     RETURNING student_events.id,student_events.event_type,student_events.created_at;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION record_employee_event(p_employee uuid,p_event text,p_actor text,p_source text)
RETURNS TABLE(id uuid,event_type text,created_at timestamptz)
LANGUAGE plpgsql AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Jakarta')::date; last_event text;
BEGIN
 PERFORM 1 FROM employees e WHERE e.id=p_employee AND e.status='aktif' AND (
  (p_source='administrator' AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=e.school_id))) OR
  (p_source='self_report' AND EXISTS (SELECT 1 FROM mobile_profiles p WHERE p.user_id=p_actor AND p.enabled AND p.role IN ('teacher','staff') AND p.employee_id=e.id))
 ) FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT e.event_type INTO last_event FROM employee_events e WHERE e.employee_id=p_employee AND e.event_date=d ORDER BY e.created_at DESC,e.id DESC LIMIT 1;
 IF (last_event IS NULL AND p_event='check_in') OR (last_event='check_in' AND p_event='check_out') THEN
  RETURN QUERY INSERT INTO employee_events(employee_id,event_date,event_type,recorded_by,source)
    VALUES(p_employee,d,p_event,p_actor,p_source) ON CONFLICT DO NOTHING
    RETURNING employee_events.id,employee_events.event_type,employee_events.created_at;
 END IF;
END $$;
REVOKE EXECUTE ON FUNCTION record_student_event(uuid,text,text),record_employee_event(uuid,text,text,text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
  GRANT SELECT,INSERT,UPDATE ON teaching_schedule,mobile_profiles TO amanah_app;
  GRANT SELECT,INSERT ON student_events,employee_events TO amanah_app;
  GRANT SELECT,INSERT,UPDATE ON guardian_students TO amanah_app;
  GRANT EXECUTE ON FUNCTION record_student_event(uuid,text,text),record_employee_event(uuid,text,text,text) TO amanah_app;
 END IF;
END $$;
