-- Only for disposable test databases; all synthetic data is rolled back.
BEGIN;
DO $$
DECLARE a text:=gen_random_uuid()::text;t text:=gen_random_uuid()::text;o text:=gen_random_uuid()::text;
 emp uuid:=gen_random_uuid();reg uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();ch2 uuid:=gen_random_uuid();
 sid text:='synthetic-session';n int;evt uuid;
BEGIN
 INSERT INTO schools(id,name,level,location) VALUES('bio-qa-1','Bio test','RA','QA'),('bio-qa-2','Other test','RA','QA');
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") SELECT x,'QA bio',x||'@example.invalid',false,now(),now() FROM unnest(ARRAY[a,t,o]) x;
 INSERT INTO memberships(user_id,role,school_id) VALUES(a,'school_admin','bio-qa-1'),(t,'school_admin','bio-qa-1'),(o,'school_admin','bio-qa-2');
 INSERT INTO employees(id,school_id,name,position) VALUES(emp,'bio-qa-1','QA teacher','Guru');
 INSERT INTO mobile_profiles(user_id,role,employee_id) VALUES(t,'teacher',emp);
 INSERT INTO school_attendance_settings(school_id,enabled,latitude,longitude,radius_m,student_start,staff_start,updated_by) VALUES('bio-qa-1',true,-7,110,150,'07:00','06:45',a);
 INSERT INTO staff_biometric_policy(school_id,enabled,updated_by) VALUES('bio-qa-1',true,a);
 INSERT INTO staff_biometric_challenges(actor,kind,id,session_id,school_id,expires_at) VALUES(t,'enroll',reg,sid,'bio-qa-1',now()+interval '3 minutes');
 SELECT count(*) INTO n FROM complete_staff_bio_enrollment(t,'wrong',reg,repeat('A',400),'123456ABCDEF');IF n<>0 THEN RAISE EXCEPTION 'wrong session enrollment';END IF;
 SELECT count(*) INTO n FROM complete_staff_bio_enrollment(t,sid,reg,repeat('A',400),'123456ABCDEF');IF n<>1 THEN RAISE EXCEPTION 'enrollment failed';END IF;
 SELECT count(*) INTO n FROM complete_staff_bio_enrollment(t,sid,reg,repeat('A',400),'123456ABCDEF');IF n<>0 THEN RAISE EXCEPTION 'enrollment replay';END IF;
 SELECT count(*) INTO n FROM begin_staff_bio_attendance(t,sid,ch,'bio-qa-1','check_in',-7,110,10);IF n<>0 THEN RAISE EXCEPTION 'unapproved key used';END IF;
 SELECT count(*) INTO n FROM decide_staff_bio_device(reg,t,true);IF n<>0 THEN RAISE EXCEPTION 'self review bypass';END IF;
 SELECT count(*) INTO n FROM decide_staff_bio_device(reg,o,true);IF n<>0 THEN RAISE EXCEPTION 'cross unit approval';END IF;
 SELECT count(*) INTO n FROM decide_staff_bio_device(reg,a,true);IF n<>1 THEN RAISE EXCEPTION 'approval failed';END IF;
 SELECT count(*) INTO n FROM record_qr_employee_event(t,'bio-qa-1','check_in',-7,110,10);IF n<>0 THEN RAISE EXCEPTION 'old QR bypass';END IF;
 SELECT count(*) INTO n FROM record_employee_event(emp,'check_in',t,'self_report');IF n<>0 THEN RAISE EXCEPTION 'old self reporting bypass';END IF;
 SELECT count(*) INTO n FROM record_employee_event(emp,'check_in',t,'administrator');IF n<>0 THEN RAISE EXCEPTION 'self-admin bypass';END IF;
 SELECT count(*) INTO n FROM begin_staff_bio_attendance(t,sid,ch,'bio-qa-1','check_in',-7.04,110,10);IF n<>0 THEN RAISE EXCEPTION 'geofence bypass';END IF;
 SELECT count(*) INTO n FROM begin_staff_bio_attendance(t,sid,ch,'bio-qa-1','check_in',-7,110,10);IF n<>1 THEN RAISE EXCEPTION 'challenge rejected';END IF;
 IF (SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'challenge unlocked scanner';END IF;
 SELECT count(*) INTO n FROM finish_staff_bio_attendance(t,'wrong',ch);IF n<>0 THEN RAISE EXCEPTION 'wrong session challenge';END IF;
 -- Function is trusted backend boundary; JavaScript tests separately verify actual signatures.
 SELECT id INTO evt FROM finish_staff_bio_attendance(t,sid,ch);IF evt IS NULL THEN RAISE EXCEPTION 'check-in failed';END IF;
 IF NOT EXISTS(SELECT 1 FROM staff_biometric_events b WHERE b.event_id=evt AND b.device_id=reg) THEN RAISE EXCEPTION 'event proof missing';END IF;
 SELECT count(*) INTO n FROM finish_staff_bio_attendance(t,sid,ch);IF n<>0 THEN RAISE EXCEPTION 'challenge replay';END IF;
 IF NOT(SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'scanner not unlocked';END IF;
 SELECT count(*) INTO n FROM begin_staff_bio_attendance(t,sid,ch2,'bio-qa-1','check_out',-7,110,10);IF n<>1 THEN RAISE EXCEPTION 'checkout challenge rejected';END IF;
 SELECT count(*) INTO n FROM finish_staff_bio_attendance(t,sid,ch2);IF n<>1 THEN RAISE EXCEPTION 'checkout failed';END IF;
 IF (SELECT checked_in FROM qr_attendance_access(t)) THEN RAISE EXCEPTION 'scanner not locked after checkout';END IF;
 SELECT count(*) INTO n FROM decide_staff_bio_device(reg,a,false);IF n<>1 THEN RAISE EXCEPTION 'revoke failed';END IF;
 RAISE NOTICE 'Biometric policy, scope, replay, geofence, check-in/out and revocation passed';
END $$;
ROLLBACK;
