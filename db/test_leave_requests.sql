-- Only execute on a disposable development branch. Uses fabricated school records.
DO $$
DECLARE admin1 text:=gen_random_uuid()::text; admin2 text:=gen_random_uuid()::text;
 guardian1 text:=gen_random_uuid()::text; guardian2 text:=gen_random_uuid()::text;
 teacher text:=gen_random_uuid()::text; student1 uuid:=gen_random_uuid(); student2 uuid:=gen_random_uuid();
 employee1 uuid:=gen_random_uuid(); request1 uuid; request2 uuid; request3 uuid; n int;
 today date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt")
 SELECT v,'QA Leave',v||'@example.invalid',false,now(),now() FROM unnest(ARRAY[admin1,admin2,guardian1,guardian2,teacher]) v;
 INSERT INTO memberships(user_id,role,school_id) VALUES(admin1,'school_admin','ra-1'),(admin2,'school_admin','ra-2');
 INSERT INTO students(id,school_id,name,class_name) VALUES(student1,'ra-1','QA Child A','QA'),(student2,'ra-2','QA Child B','QA');
 INSERT INTO employees(id,school_id,name,position) VALUES(employee1,'ra-1','QA Teacher','Guru');
 INSERT INTO mobile_profiles(user_id,role,employee_id) VALUES(guardian1,'parent',NULL),(guardian2,'parent',NULL),(teacher,'teacher',employee1);
 INSERT INTO guardian_students(user_id,student_id,linked_by) VALUES(guardian1,student1,admin1),(guardian2,student1,admin1);
 SELECT count(*) INTO n FROM create_leave_request(guardian1,student2,'izin',today,today,''); IF n<>0 THEN RAISE EXCEPTION 'Unlinked child accepted'; END IF;
 SELECT count(*) INTO n FROM create_leave_request(guardian1,student1,'cuti',today,today,''); IF n<>0 THEN RAISE EXCEPTION 'Parent cuti accepted'; END IF;
 SELECT count(*) INTO n FROM create_leave_request(teacher,student1,'izin',today,today,''); IF n<>0 THEN RAISE EXCEPTION 'Teacher impersonation accepted'; END IF;
 SELECT count(*) INTO n FROM create_leave_request(guardian1,student1,'izin',today-1,today,''); IF n<>0 THEN RAISE EXCEPTION 'Past date accepted'; END IF;
 SELECT count(*) INTO n FROM create_leave_request(guardian1,student1,'izin',today,today+31,''); IF n<>0 THEN RAISE EXCEPTION 'Overlong leave accepted'; END IF;
 SELECT request_id INTO request1 FROM create_leave_request(guardian1,student1,'izin',today,today+1,'QA note'); IF request1 IS NULL THEN RAISE EXCEPTION 'Parent leave failed'; END IF;
 IF NOT leave_mobile_can_view(guardian1,request1) OR leave_mobile_can_view(guardian2,request1) OR leave_mobile_can_view(teacher,request1) THEN RAISE EXCEPTION 'Mobile visibility wrong'; END IF;
 SELECT count(*) INTO n FROM create_leave_request(guardian2,student1,'izin',today+1,today+2,''); IF n<>0 THEN RAISE EXCEPTION 'Duplicate overlapping request accepted'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(admin2,request1,'approved',''); IF n<>0 THEN RAISE EXCEPTION 'Cross-school review allowed'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(guardian1,request1,'approved',''); IF n<>0 THEN RAISE EXCEPTION 'Self review allowed'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(admin1,request1,'rejected',' '); IF n<>0 THEN RAISE EXCEPTION 'Reject without reason allowed'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(admin1,request1,'rejected','QA reason'); IF n<>1 THEN RAISE EXCEPTION 'Review failed'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(admin1,request1,'approved',''); IF n<>0 THEN RAISE EXCEPTION 'Second review accepted'; END IF;
 SELECT request_id INTO request2 FROM create_leave_request(guardian2,student1,'izin',today,today,''); IF request2 IS NULL THEN RAISE EXCEPTION 'Resubmit after rejection failed'; END IF;
 SELECT count(*) INTO n FROM review_leave_request(admin1,request2,'approved',''); IF n<>1 THEN RAISE EXCEPTION 'Approval failed'; END IF;
 SELECT request_id INTO request3 FROM create_leave_request(teacher,NULL,'cuti',today,today,''); IF request3 IS NULL THEN RAISE EXCEPTION 'Employee leave failed'; END IF;
 IF NOT leave_mobile_can_view(teacher,request3) OR leave_mobile_can_view(guardian1,request3) THEN RAISE EXCEPTION 'Employee visibility wrong'; END IF;
 UPDATE guardian_students SET enabled=false WHERE user_id=guardian1 AND student_id=student1;
 IF leave_mobile_can_view(guardian1,request1) THEN RAISE EXCEPTION 'Revoked link still reveals request'; END IF;
 IF (SELECT count(*) FROM audit_log WHERE target IN (request1::text,request2::text) AND action IN ('leave.approved','leave.rejected'))<>2 THEN RAISE EXCEPTION 'Audit missing'; END IF;
 RAISE NOTICE 'All leave authorization, overlap, review, visibility and audit checks passed';
END $$;
