-- Additive migration. Requests are private and never included in the public AI or news feed.
CREATE TABLE IF NOT EXISTS leave_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requester_id text NOT NULL REFERENCES "user"(id),
 school_id text NOT NULL REFERENCES schools(id),
 student_id uuid REFERENCES students(id),
 employee_id uuid REFERENCES employees(id),
 kind text NOT NULL CHECK(kind IN ('izin','cuti','sakit')),
 starts_on date NOT NULL,
 ends_on date NOT NULL CHECK(ends_on>=starts_on AND ends_on-starts_on<=30),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=300),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewed_by text REFERENCES "user"(id),
 reviewed_at timestamptz,
 review_note text NOT NULL DEFAULT '' CHECK(length(review_note)<=300),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((student_id IS NOT NULL AND employee_id IS NULL AND kind IN ('izin','sakit')) OR (student_id IS NULL AND employee_id IS NOT NULL)),
 CHECK((status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note='') OR (status IN ('approved','rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS leave_school_status ON leave_requests(school_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS leave_requester ON leave_requests(requester_id,created_at DESC);
CREATE INDEX IF NOT EXISTS leave_student_overlap ON leave_requests(student_id,starts_on,ends_on) WHERE status IN ('pending','approved');
CREATE INDEX IF NOT EXISTS leave_employee_overlap ON leave_requests(employee_id,starts_on,ends_on) WHERE status IN ('pending','approved');

-- Recheck current links/profile and school scope on reads and reviews.
CREATE OR REPLACE FUNCTION leave_mobile_can_view(p_actor text,p_id uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
 SELECT 1 FROM leave_requests l JOIN mobile_profiles p ON p.user_id=l.requester_id
 WHERE l.id=p_id AND l.requester_id=p_actor AND p.enabled
 AND ((p.role='parent' AND EXISTS (
 SELECT 1 FROM guardian_students g JOIN students st ON st.id=g.student_id
 WHERE g.user_id=p_actor AND g.enabled AND st.id=l.student_id AND st.school_id=l.school_id AND st.status='aktif'))
 OR (p.role IN ('teacher','staff') AND EXISTS (
 SELECT 1 FROM employees e WHERE e.id=p.employee_id AND e.id=l.employee_id AND e.school_id=l.school_id AND e.status='aktif')))
 )
$$;

-- Parent requests require an active guardian link; employee identity is derived, never supplied by the client.
-- Lock the subject row before checking overlaps (including submissions by another guardian).
CREATE OR REPLACE FUNCTION create_leave_request(p_actor text,p_student uuid,p_kind text,p_start date,p_end date,p_note text)
RETURNS TABLE(request_id uuid,request_status text) LANGUAGE plpgsql AS $$
DECLARE unit_id text; emp_id uuid; role_name text; today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 IF p_kind IS NULL OR p_start IS NULL OR p_end IS NULL OR p_start<today OR p_start>today+90 OR p_end<p_start OR p_end-p_start>30 OR p_note IS NULL OR length(p_note)>300 THEN RETURN; END IF;
 SELECT p.role,p.employee_id INTO role_name,emp_id FROM mobile_profiles p WHERE p.user_id=p_actor AND p.enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF role_name='parent' THEN
  IF p_student IS NULL OR p_kind NOT IN ('izin','sakit') THEN RETURN; END IF;
  SELECT st.school_id INTO unit_id FROM students st JOIN guardian_students g ON g.student_id=st.id AND g.user_id=p_actor AND g.enabled
  WHERE st.id=p_student AND st.status='aktif' FOR UPDATE OF st,g;
  IF NOT FOUND THEN RETURN; END IF;
  emp_id:=NULL;
 ELSIF role_name IN ('teacher','staff') THEN
  IF p_student IS NOT NULL OR p_kind NOT IN ('izin','sakit','cuti') THEN RETURN; END IF;
  SELECT e.school_id INTO unit_id FROM employees e WHERE e.id=emp_id AND e.status='aktif' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
 ELSE RETURN;
 END IF;
 IF EXISTS (SELECT 1 FROM leave_requests l WHERE l.status IN ('pending','approved') AND
  ((p_student IS NOT NULL AND l.student_id=p_student) OR (emp_id IS NOT NULL AND l.employee_id=emp_id))
  AND l.starts_on<=p_end AND l.ends_on>=p_start) THEN RETURN; END IF;
 RETURN QUERY INSERT INTO leave_requests(requester_id,school_id,student_id,employee_id,kind,starts_on,ends_on,note)
 VALUES(p_actor,unit_id,p_student,emp_id,p_kind,p_start,p_end,trim(p_note)) RETURNING id,status;
END $$;

CREATE OR REPLACE FUNCTION review_leave_request(p_actor text,p_id uuid,p_status text,p_note text)
RETURNS TABLE(request_id uuid,request_status text) LANGUAGE plpgsql AS $$
BEGIN
 IF p_status IS NULL OR p_status NOT IN ('approved','rejected') OR p_note IS NULL OR length(p_note)>300 OR (p_status='rejected' AND length(trim(p_note))=0) THEN RETURN; END IF;
 RETURN QUERY WITH changed AS (
 UPDATE leave_requests l SET status=p_status,reviewed_by=p_actor,reviewed_at=now(),review_note=trim(p_note)
 WHERE l.id=p_id AND l.status='pending' AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=p_actor AND (m.role='foundation_admin' OR m.school_id=l.school_id))
 RETURNING l.id,l.status
 ), audit AS (
 INSERT INTO audit_log(actor,action,target) SELECT p_actor,'leave.'||changed.status,changed.id::text FROM changed RETURNING target
 ) SELECT changed.id,changed.status FROM changed;
END $$;
REVOKE EXECUTE ON FUNCTION leave_mobile_can_view(text,uuid),create_leave_request(text,uuid,text,date,date,text),review_leave_request(text,uuid,text,text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='amanah_app') THEN
  GRANT SELECT,INSERT,UPDATE ON leave_requests TO amanah_app;
  GRANT EXECUTE ON FUNCTION leave_mobile_can_view(text,uuid),create_leave_request(text,uuid,text,date,date,text),review_leave_request(text,uuid,text,text) TO amanah_app;
 END IF;
END $$;
