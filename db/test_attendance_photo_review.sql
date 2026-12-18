-- Synthetic DB fixture only; run on disposable CI database or isolated development branch.
BEGIN;
DO $$
DECLARE admin text:=gen_random_uuid()::text; t text:=gen_random_uuid()::text; outsider text:=gen_random_uuid()::text;
 emp uuid:=gen_random_uuid(); proof uuid:=gen_random_uuid(); proof_out uuid:=gen_random_uuid(); n int;
BEGIN
 INSERT INTO schools(id,name,level,location) VALUES('photo-test-1','QA Photo','RA','Test'),('photo-test-2','QA Other','RA','Test');
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") SELECT x,'QA Photo',x||'@example.invalid',false,now(),now() FROM unnest(ARRAY[admin,t,outsider]) x;
 INSERT INTO memberships(user_id,role,school_id) VALUES(admin,'school_admin','photo-test-1'),(outsider,'school_admin','photo-test-2'),(t,'school_admin','photo-test-1');
 INSERT INTO employees(id,school_id,name,position) VALUES(emp,'photo-test-1','QA Teacher','Guru');
 INSERT INTO mobile_profiles(user_id,role,employee_id) VALUES(t,'teacher',emp);
 INSERT INTO school_attendance_settings(school_id,enabled,latitude,longitude,radius_m,student_start,staff_start,updated_by) VALUES('photo-test-1',true,-7,110,150,'07:00','06:45',admin);
 INSERT INTO attendance_photo_policy(school_id,enabled,updated_by) VALUES('photo-test-1',true,admin);
 SELECT count(*) INTO n FROM record_qr_employee_event(t,'photo-test-1','check_in',-7,110,10);IF n<>0 THEN RAISE EXCEPTION 'legacy QR bypass';END IF;
 SELECT count(*) INTO n FROM record_employee_event(emp,'check_in',t,'self_report');IF n<>0 THEN RAISE EXCEPTION 'legacy self report bypass';END IF;
 SELECT count(*) INTO n FROM record_employee_event(emp,'check_in',t,'administrator');IF n<>0 THEN RAISE EXCEPTION 'self admin bypass';END IF;
 SELECT count(*) INTO n FROM submit_attendance_photo(proof,t,'photo-test-1','check_in',-7.05,110,10);IF n<>0 THEN RAISE EXCEPTION 'geofence bypass';END IF;
 SELECT count(*) INTO n FROM submit_attendance_photo(proof,t,'photo-test-1','check_in',-7,110,10);IF n<>1 THEN RAISE EXCEPTION 'valid request failed';END IF;
 SELECT count(*) INTO n FROM submit_attendance_photo(gen_random_uuid(),t,'photo-test-1','check_in',-7,110,10);IF n<>0 THEN RAISE EXCEPTION 'duplicate pending request';END IF;
 IF (SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'pending photo unlocked scanner';END IF;
 SELECT count(*) INTO n FROM decide_attendance_photo(proof,t,true,'self approve');IF n<>0 THEN RAISE EXCEPTION 'self approval';END IF;
 SELECT count(*) INTO n FROM decide_attendance_photo(proof,outsider,true,'outside unit');IF n<>0 THEN RAISE EXCEPTION 'cross-unit approval';END IF;
 SELECT count(*) INTO n FROM decide_attendance_photo(proof,admin,true,'Verified in person');IF n<>1 THEN RAISE EXCEPTION 'valid admin approval failed';END IF;
 IF NOT (SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'approval did not unlock scanner';END IF;
 SELECT count(*) INTO n FROM decide_attendance_photo(proof,admin,true,'replay');IF n<>0 THEN RAISE EXCEPTION 'approval replay';END IF;
 IF NOT EXISTS(SELECT 1 FROM attendance_photo_requests p JOIN employee_events ev ON ev.id=p.event_id WHERE p.id=proof AND p.captured_at=ev.created_at AND p.photo_expires_at=p.captured_at+interval '1440 hours') THEN RAISE EXCEPTION 'retention or original timestamp incorrect';END IF;
 SELECT count(*) INTO n FROM submit_attendance_photo(proof_out,t,'photo-test-1','check_out',-7,110,10);IF n<>1 THEN RAISE EXCEPTION 'checkout request failed';END IF;
 SELECT count(*) INTO n FROM decide_attendance_photo(proof_out,admin,true,'Verified in person');IF n<>1 THEN RAISE EXCEPTION 'checkout approval failed';END IF;
 IF (SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'checkout did not lock scanner';END IF;
 RAISE NOTICE 'Photo policy, scope, pending state, approval, timestamps, and checkout passed';
END $$;
ROLLBACK;
