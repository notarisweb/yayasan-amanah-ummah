-- Synthetic only: test on CI or explicitly authorized dev branch. Rollback.
BEGIN;
DO $$
DECLARE a text:=gen_random_uuid()::text; t text:=gen_random_uuid()::text; s uuid:=gen_random_uuid(); asset_id uuid:=gen_random_uuid(); n int; used bigint; before_bytes bigint;
BEGIN
 INSERT INTO schools(id,name,level,location) VALUES('media-qa-1','QA Media','RA','Test'),('media-qa-2','QA Other','RA','Test');
 INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") SELECT x,'QA Media',x||'@example.invalid',false,now(),now() FROM unnest(ARRAY[a,t]) x;
 INSERT INTO memberships(user_id,role,school_id) VALUES(a,'school_admin','media-qa-1'),(t,'school_admin','media-qa-2');
 INSERT INTO students(id,school_id,name,class_name) VALUES(s,'media-qa-1','QA Student','A');
 SELECT allocated_bytes INTO before_bytes FROM media_budget WHERE id;
 SELECT count(*) INTO n FROM reserve_media_asset(asset_id,t,'media-qa-1','student_photo',s,'test.jpg','image/jpeg','identity',100,100);IF n<>0 THEN RAISE EXCEPTION 'cross scope';END IF;
 SELECT count(*) INTO n FROM reserve_media_asset(asset_id,a,'media-qa-2','news',NULL,'test.jpg','image/jpeg','identity',100,100);IF n<>0 THEN RAISE EXCEPTION 'cross unit news';END IF;
 SELECT count(*) INTO n FROM reserve_media_asset(asset_id,a,'media-qa-1','student_photo',gen_random_uuid(),'test.jpg','image/jpeg','identity',100,100);IF n<>0 THEN RAISE EXCEPTION 'invalid target';END IF;
 SELECT count(*) INTO n FROM reserve_media_asset(asset_id,a,'media-qa-1','student_photo',s,'test.jpg','image/jpeg','identity',100,100);IF n<>1 THEN RAISE EXCEPTION 'reservation failed';END IF;
 SELECT allocated_bytes INTO used FROM media_budget WHERE id;IF used<>before_bytes+100 THEN RAISE EXCEPTION 'budget not counted';END IF;
 UPDATE media_budget SET allocated_bytes=7000000000 WHERE id;
 SELECT count(*) INTO n FROM reserve_media_asset(gen_random_uuid(),a,'media-qa-1','news',NULL,'test.jpg','image/jpeg','identity',100,100);IF n<>0 THEN RAISE EXCEPTION 'quota exceeded';END IF;
 RAISE NOTICE 'Media quota and school access controls passed';
END $$;
ROLLBACK;

