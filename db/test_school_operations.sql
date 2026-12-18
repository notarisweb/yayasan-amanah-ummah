-- Run only on an isolated development branch. Generates synthetic test records.
DO $$
DECLARE actor text := gen_random_uuid()::text; teacher text := gen_random_uuid()::text; parent text := gen_random_uuid()::text;
 employee uuid := gen_random_uuid(); other_employee uuid := gen_random_uuid(); child uuid := gen_random_uuid(); other_child uuid := gen_random_uuid(); n int;
BEGIN
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES
 (actor,'QA Admin',actor||'@example.invalid',false,now(),now()),
 (teacher,'QA Guru',teacher||'@example.invalid',false,now(),now()),
 (parent,'QA Wali',parent||'@example.invalid',false,now(),now());
 INSERT INTO memberships(user_id,role,school_id) VALUES(actor,'school_admin','ra-1');
 INSERT INTO employees(id,school_id,name,position) VALUES(employee,'ra-1','QA Guru','Guru'),(other_employee,'ra-2','QA Guru lain','Guru');
 INSERT INTO students(id,school_id,name,class_name) VALUES(child,'ra-1','QA Siswa','QA-A'),(other_child,'ra-2','QA Siswa lain','QA-A');
 INSERT INTO mobile_profiles(user_id,role,employee_id) VALUES(teacher,'teacher',employee),(parent,'parent',NULL);
 INSERT INTO guardian_students(user_id,student_id,linked_by) VALUES(parent,child,actor);
 INSERT INTO teaching_schedule(school_id,employee_id,class_name,subject,weekday,starts_at,ends_at)
 VALUES('ra-1',employee,'QA-A','QA Pelajaran',extract(isodow FROM (now() AT TIME ZONE 'Asia/Jakarta'))::int,'07:00','08:00');
 BEGIN
   INSERT INTO teaching_schedule(school_id,employee_id,class_name,subject,weekday,starts_at,ends_at) VALUES('ra-2',employee,'QA-A','QA salah unit',1,'07:00','08:00');
   RAISE EXCEPTION 'Cross-school teacher assignment allowed';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 SELECT count(*) INTO n FROM record_student_event(other_child,'arrived',actor); IF n<>0 THEN RAISE EXCEPTION 'Admin crossed school'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'arrived',parent); IF n<>0 THEN RAISE EXCEPTION 'Parent may write attendance'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'picked_up',actor); IF n<>0 THEN RAISE EXCEPTION 'Invalid sequence accepted'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'arrived',actor); IF n<>1 THEN RAISE EXCEPTION 'Arrival failed'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'arrived',actor); IF n<>0 THEN RAISE EXCEPTION 'Duplicate arrival'; END IF;
 SELECT count(*) INTO n FROM record_student_event(other_child,'in_class',teacher); IF n<>0 THEN RAISE EXCEPTION 'Teacher crossed school'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'in_class',teacher); IF n<>1 THEN RAISE EXCEPTION 'Assigned teacher could not confirm'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'ready',teacher); IF n<>0 THEN RAISE EXCEPTION 'Teacher could release without pickup permission'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'ready',actor); IF n<>1 THEN RAISE EXCEPTION 'Ready failed'; END IF;
 SELECT count(*) INTO n FROM record_student_event(child,'picked_up',actor); IF n<>1 THEN RAISE EXCEPTION 'Pickup failed'; END IF;
 SELECT count(*) INTO n FROM record_employee_event(other_employee,'check_in',teacher,'self_report'); IF n<>0 THEN RAISE EXCEPTION 'Employee could impersonate another'; END IF;
 SELECT count(*) INTO n FROM record_employee_event(employee,'check_out',teacher,'self_report'); IF n<>0 THEN RAISE EXCEPTION 'Checkout before checkin'; END IF;
 SELECT count(*) INTO n FROM record_employee_event(employee,'check_in',teacher,'self_report'); IF n<>1 THEN RAISE EXCEPTION 'Employee checkin failed'; END IF;
 SELECT count(*) INTO n FROM record_employee_event(employee,'check_out',actor,'administrator'); IF n<>1 THEN RAISE EXCEPTION 'Admin checkout failed'; END IF;
 IF (SELECT count(*) FROM guardian_students g JOIN students st ON st.id=g.student_id WHERE g.user_id=parent AND g.enabled AND st.id=other_child)<>0 THEN RAISE EXCEPTION 'Parent crossed link'; END IF;
 RAISE NOTICE 'School scope, role scope, transition order, duplicate prevention, and guardian links passed';
END $$;
