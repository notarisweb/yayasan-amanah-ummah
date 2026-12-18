-- DEV BRANCH ONLY. Test records do not represent real users; never run on production.
DO $$
DECLARE actor text:=gen_random_uuid()::text; p1 text:=gen_random_uuid()::text; p2 text:=gen_random_uuid()::text; teacher text:=gen_random_uuid()::text;
  e uuid:=gen_random_uuid(); c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); device1 uuid:=gen_random_uuid(); device2 uuid:=gen_random_uuid(); device3 uuid:=gen_random_uuid();
  post1 uuid:=gen_random_uuid(); post2 uuid:=gen_random_uuid(); ev uuid; sess1 text:=gen_random_uuid()::text; sess2 text:=gen_random_uuid()::text; sess3 text:=gen_random_uuid()::text;
BEGIN
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt")
 SELECT u,'QA-only',u||'@example.invalid',false,now(),now() FROM unnest(ARRAY[actor,p1,p2,teacher]) u;
 INSERT INTO memberships(user_id,role,school_id) VALUES(actor,'foundation_admin',NULL);
 INSERT INTO employees(id,school_id,name,position) VALUES(e,'ra-1','QA staff','Guru');
 INSERT INTO students(id,school_id,name,class_name) VALUES(c1,'ra-1','QA One','QA'),(c2,'ra-2','QA Two','QA');
 INSERT INTO mobile_profiles(user_id,role,employee_id) VALUES(p1,'parent',NULL),(p2,'parent',NULL),(teacher,'teacher',e);
 INSERT INTO guardian_students(user_id,student_id,linked_by) VALUES(p1,c1,actor),(p2,c2,actor);
 INSERT INTO "session"(id,"expiresAt",token,"createdAt","updatedAt","userId") VALUES
  (sess1,now()+interval '1 day',gen_random_uuid()::text,now(),now(),p1),(sess2,now()+interval '1 day',gen_random_uuid()::text,now(),now(),p2),(sess3,now()+interval '1 day',gen_random_uuid()::text,now(),now(),teacher);
 INSERT INTO mobile_push_devices(id,user_id,session_id,token) VALUES(device1,p1,sess1,'qa-'||device1),(device2,p2,sess2,'qa-'||device2),(device3,teacher,sess3,'qa-'||device3);
 SELECT id INTO ev FROM record_student_event(c1,'arrived',actor);
 IF NOT mobile_can_receive(p1,'student_event',ev) OR mobile_can_receive(p2,'student_event',ev) OR mobile_can_receive(teacher,'student_event',ev) THEN RAISE EXCEPTION 'Incorrect student privacy'; END IF;
 IF (SELECT count(*) FROM mobile_push_jobs WHERE source_id=ev AND device_id IN (device1,device2,device3))<>1 OR NOT EXISTS(SELECT 1 FROM mobile_push_jobs WHERE source_id=ev AND device_id=device1) THEN RAISE EXCEPTION 'Incorrect attendance job routing'; END IF;
 INSERT INTO posts(id,school_id,title,category,summary,body,status) VALUES(post1,'ra-1','QA only','QA','QA','QA','draft'),(post2,NULL,'QA general','QA','QA','QA','published');
 IF EXISTS(SELECT 1 FROM mobile_push_jobs WHERE source_id=post1) THEN RAISE EXCEPTION 'Draft sent'; END IF;
 UPDATE posts SET status='published' WHERE id=post1;
 IF (SELECT count(*) FROM mobile_push_jobs WHERE source_id=post1 AND device_id IN (device1,device2,device3))<>2 THEN RAISE EXCEPTION 'Wrong school routing'; END IF;
 IF (SELECT count(*) FROM mobile_push_jobs WHERE source_id=post2 AND device_id IN (device1,device2,device3))<>3 THEN RAISE EXCEPTION 'Foundation routing'; END IF;
 UPDATE posts SET title='QA edit',status='published' WHERE id=post1;
 IF (SELECT count(*) FROM mobile_push_jobs WHERE source_id=post1 AND device_id IN (device1,device2,device3))<>2 THEN RAISE EXCEPTION 'Duplicate push'; END IF;
 UPDATE guardian_students SET enabled=false WHERE user_id=p1 AND student_id=c1;
 IF mobile_can_receive(p1,'student_event',ev) OR mobile_can_receive(p1,'post',post1) THEN RAISE EXCEPTION 'Revoked link still visible'; END IF;
 UPDATE mobile_profiles SET enabled=false WHERE user_id=p2;
 IF mobile_can_receive(p2,'post',post2) THEN RAISE EXCEPTION 'Disabled user can receive'; END IF;
 UPDATE posts SET status='draft' WHERE id=post1;
 IF mobile_can_receive(teacher,'post',post1) THEN RAISE EXCEPTION 'Unpublished news still visible'; END IF;
 RAISE NOTICE 'Attendance privacy, routing, draft, publish, deduplication, revocation and disabled profile passed';
END $$;
