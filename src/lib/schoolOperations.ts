import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {makeAuth} from './auth';
import {rosterIdentity,matchesRosterIdentity} from './mobileInvitations';
import type {Env,Member} from '../worker';
import {pushConfigured,wakePush} from './notifications';
export type MobileMember={userId:string;sessionId:string;name:string;role:'parent'|'teacher'|'staff';employeeId:string|null;schoolId:string|null};
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const db=(env:Env)=>neon(env.DATABASE_URL!);
const err=(c:any,msg:string,status=400)=>c.json({error:msg},status);
const ready=(e:Env)=>!!(e.DATABASE_URL&&e.BETTER_AUTH_SECRET&&e.BETTER_AUTH_URL);
const str=(n:number)=>z.string().trim().min(1).max(n);
const studentEvent=z.enum(['arrived','in_class','ready','picked_up','absent']);
const employeeEvent=z.enum(['check_in','check_out']);
const time=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const scheduleSchema=z.object({id:z.uuid().optional(),school_id:str(80),employee_id:z.uuid(),class_name:str(100),subject:str(120),weekday:z.coerce.number().int().min(1).max(7),starts_at:time,ends_at:time,room:z.string().trim().max(100).default(''),active:z.boolean().default(true)}).refine(d=>d.ends_at>d.starts_at,'Jam selesai harus setelah jam mulai');
const accountSchema=z.object({name:str(100).optional(),email:z.email().max(160).transform(v=>v.toLowerCase()).optional(),role:z.enum(['parent','teacher','staff']),employee_id:z.uuid().nullable().optional(),student_ids:z.array(z.uuid()).max(20).default([])}).refine(d=>d.role==='parent'?!d.employee_id&&d.student_ids.length>0&&!!d.name&&!!d.email:!!d.employee_id&&d.student_ids.length===0);
const canSchool=(m:Member,id:string)=>m.role==='foundation_admin'||m.school_id===id;
const parse=async<T extends z.ZodType>(c:any,s:T)=>s.safeParse(await c.req.json().catch(()=>null));
const safeSource='https://yayasanamanahummah.id/';
const digest=async(t:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,'0')).join('');
export function registerSchoolOperations(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/admin/operations',async c=>{
  const m=c.get('member'),school=c.req.query('school_id')||m.school_id||'';
  if(!school||!canSchool(m,school))return err(c,'Pilih unit pendidikan yang diizinkan.',403);
  const sql=db(c.env);
  const [schedules,students,employees,studentEvents,employeeEvents]=await Promise.all([
    sql`SELECT t.*,e.name AS teacher_name FROM teaching_schedule t JOIN employees e ON e.id=t.employee_id WHERE t.school_id=${school} ORDER BY t.active DESC,t.weekday,t.starts_at LIMIT 500`,
    sql`SELECT id,name,class_name FROM students WHERE school_id=${school} AND status='aktif' ORDER BY class_name,name LIMIT 1000`,
    sql`SELECT id,name,position FROM employees WHERE school_id=${school} AND status='aktif' ORDER BY name LIMIT 500`,
    sql`SELECT ev.id,ev.student_id,ev.event_type,ev.created_at,st.name FROM student_events ev JOIN students st ON st.id=ev.student_id WHERE st.school_id=${school} AND ev.event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY ev.created_at DESC LIMIT 1500`,
    sql`SELECT ev.id,ev.employee_id,ev.event_type,ev.created_at,ev.source,e.name FROM employee_events ev JOIN employees e ON e.id=ev.employee_id WHERE e.school_id=${school} AND ev.event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY ev.created_at DESC LIMIT 1000`
  ]);
  return c.json({schedules,students,employees,studentEvents,employeeEvents});
 });
 app.post('/api/admin/operations/schedule',async c=>{
  const m=c.get('member'),p=await parse(c,scheduleSchema);if(!p.success)return err(c,'Jadwal tidak valid. Periksa hari dan jam.');
  const d=p.data;if(!canSchool(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const sql=db(c.env),id=d.id||crypto.randomUUID();
  const rows=await sql`INSERT INTO teaching_schedule(id,school_id,employee_id,class_name,subject,weekday,starts_at,ends_at,room,active)
    SELECT ${id}::uuid,${d.school_id},e.id,${d.class_name},${d.subject},${d.weekday},${d.starts_at}::time,${d.ends_at}::time,${d.room},${d.active}
    FROM employees e WHERE e.id=${d.employee_id}::uuid AND e.school_id=${d.school_id} AND e.status='aktif'
    AND (NOT ${d.active} OR NOT EXISTS(SELECT 1 FROM teaching_schedule t WHERE t.active AND t.id<>${id}::uuid AND t.school_id=${d.school_id} AND t.weekday=${d.weekday} AND (t.employee_id=e.id OR t.class_name=${d.class_name}) AND t.starts_at<${d.ends_at}::time AND t.ends_at>${d.starts_at}::time))
    AND (${d.id!==undefined}=false OR EXISTS(SELECT 1 FROM teaching_schedule t WHERE t.id=${id}::uuid AND t.school_id=${d.school_id}))
    ON CONFLICT(id) DO UPDATE SET employee_id=excluded.employee_id,class_name=excluded.class_name,subject=excluded.subject,weekday=excluded.weekday,starts_at=excluded.starts_at,ends_at=excluded.ends_at,room=excluded.room,active=excluded.active,updated_at=now()
    WHERE teaching_schedule.school_id=excluded.school_id RETURNING id`;
  if(!rows.length)return err(c,'Jadwal bentrok atau guru/unit tidak valid.',409);
  await sql`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},'schedule.save',${id})`;return c.json({ok:true});
 });
 app.post('/api/admin/operations/student-event',async c=>{
  const p=await parse(c,z.object({student_id:z.uuid(),event_type:studentEvent}));if(!p.success)return err(c,'Status siswa tidak valid.');
  const sql=db(c.env),m=c.get('member'),d=p.data;
  const rows=await sql`SELECT * FROM record_student_event(${d.student_id}::uuid,${d.event_type},${m.userId})`;
  if(rows.length)wakePush(c);
  return rows.length?c.json({event:rows[0]}):err(c,'Status tidak sesuai urutan, sudah tercatat, atau akses ditolak.',409);
 });
 app.post('/api/admin/operations/employee-event',async c=>{
  const p=await parse(c,z.object({employee_id:z.uuid(),event_type:employeeEvent}));if(!p.success)return err(c,'Absensi tidak valid.');
  const sql=db(c.env),m=c.get('member'),d=p.data;
  const rows=await sql`SELECT * FROM record_employee_event(${d.employee_id}::uuid,${d.event_type},${m.userId},'administrator')`;
  return rows.length?c.json({event:rows[0]}):err(c,'Urutan absensi tidak valid atau akses ditolak.',409);
 });
 app.get('/api/admin/mobile-accounts',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses admin yayasan diperlukan.',403);
  const sql=db(c.env),[accounts,links]=await Promise.all([
   sql`SELECT p.user_id,p.role,p.enabled,p.employee_id,u.name,u.email,(a.password IS NOT NULL) AS activated FROM mobile_profiles p JOIN "user" u ON u.id=p.user_id JOIN "account" a ON a."userId"=u.id AND a."providerId"='credential' ORDER BY u.name LIMIT 500`,
   sql`SELECT g.user_id,g.student_id,g.enabled,st.name,st.school_id,st.class_name FROM guardian_students g JOIN students st ON st.id=g.student_id ORDER BY st.name LIMIT 2000`
  ]);return c.json({accounts,links});
 });
 // A read-only, foundation-admin-only preview of candidate users, from the current roster.
 app.get('/api/admin/mobile-invitation-candidates',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses admin yayasan diperlukan.',403);
  const p=z.object({role:z.enum(['parent','teacher','staff']),school_id:z.string().max(80).optional()}).safeParse({role:c.req.query('role'),school_id:c.req.query('school_id')});
  if(!p.success)return err(c,'Pilihan pengguna atau unit tidak valid.');
  const {role,school_id}=p.data,school=school_id||null,sql=db(c.env);
  const rows=role==='parent'?await sql`
   SELECT st.id,st.school_id,s.name AS school_name,st.name,st.guardian_name AS account_name,st.guardian_email AS email,st.class_name AS detail,
    EXISTS(SELECT 1 FROM "user" u WHERE lower(u.email)=lower(trim(st.guardian_email))) AS existing
   FROM students st JOIN schools s ON s.id=st.school_id AND s.active
   WHERE st.archived_at IS NULL AND st.status='aktif' AND (${school}::text IS NULL OR st.school_id=${school})
   ORDER BY st.school_id,st.class_name,st.name,st.id LIMIT 5001
  `:await sql`
   SELECT e.id,e.school_id,s.name AS school_name,e.name,e.name AS account_name,e.email,e.position AS detail,
    (EXISTS(SELECT 1 FROM "user" u WHERE lower(u.email)=lower(trim(e.email))) OR EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.employee_id=e.id)) AS existing,
    EXISTS(SELECT 1 FROM employees other WHERE other.id<>e.id AND other.archived_at IS NULL AND other.status='aktif' AND lower(trim(other.email))=lower(trim(e.email)) AND nullif(trim(e.email),'') IS NOT NULL) AS employee_conflict
   FROM employees e JOIN schools s ON s.id=e.school_id AND s.active
   WHERE e.archived_at IS NULL AND e.status='aktif' AND (${school}::text IS NULL OR e.school_id=${school})
   ORDER BY e.school_id,e.name,e.id LIMIT 5001
  `;
  if(rows.length>5000)return err(c,'Data terlalu banyak. Pilih satu unit pendidikan agar pratinjau lengkap.',400);
  c.header('Cache-Control','no-store');
  return c.json({rows});
 });
 app.post('/api/admin/mobile-accounts',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses admin yayasan diperlukan.',403);
  const p=await parse(c,accountSchema);if(!p.success)return err(c,'Data akun atau hubungan siswa/karyawan tidak valid.');
  const d=p.data,sql=db(c.env),studentIds=[...new Set(d.student_ids)],userId=crypto.randomUUID(),accountId=crypto.randomUUID();
  if(studentIds.length){const v=await sql`SELECT id FROM students WHERE id=ANY(${studentIds}::uuid[]) AND status='aktif'`;if(v.length!==studentIds.length)return err(c,'Siswa tidak aktif atau tidak ditemukan.');}
  let name=d.name||'',email=d.email||'';
  if(d.employee_id){
   const [employee]=await sql`SELECT e.name,e.email,
     EXISTS(SELECT 1 FROM employees other WHERE other.id<>e.id AND other.archived_at IS NULL AND other.status='aktif' AND lower(trim(other.email))=lower(trim(e.email)) AND nullif(trim(e.email),'') IS NOT NULL) AS duplicate_email
    FROM employees e JOIN schools s ON s.id=e.school_id AND s.active
    WHERE e.id=${d.employee_id}::uuid AND e.status='aktif' AND e.archived_at IS NULL`;
   if(!employee)return err(c,'Karyawan tidak aktif atau tidak ditemukan.');
   const identity=rosterIdentity(employee.name,employee.email);
   const currentName=str(100).safeParse(identity.name);
   const currentEmail=z.email().max(160).safeParse(identity.email);
   if(!currentName.success||!currentEmail.success)return err(c,'Lengkapi nama dan email yang valid di Data Guru & Karyawan terlebih dahulu.');
   if(employee.duplicate_email)return err(c,'Email terdaftar pada lebih dari satu karyawan. Periksa Data Guru & Karyawan.',409);
   if(!matchesRosterIdentity(d,identity))return err(c,'Data guru atau karyawan telah berubah. Muat ulang calon pengguna.',409);
   name=currentName.data;email=currentEmail.data;
  }
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''),hash=await digest(token);
  const result=await sql`WITH u AS (
   INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") SELECT ${userId},${name},${email},false,now(),now()
   WHERE (${d.employee_id||null}::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.employee_id=${d.employee_id||null}::uuid))
   ON CONFLICT(email) DO NOTHING RETURNING id
  ), a AS (
   INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") SELECT ${accountId},id,'credential',id,NULL,now(),now() FROM u RETURNING id,"userId"
  ), profile AS (
   INSERT INTO mobile_profiles(user_id,role,employee_id) SELECT id,${d.role},${d.employee_id||null}::uuid FROM u RETURNING user_id
  ), links AS (
   INSERT INTO guardian_students(user_id,student_id,linked_by) SELECT profile.user_id,unnest(${studentIds}::uuid[]),${m.userId} FROM profile RETURNING user_id
  ) INSERT INTO "verification"(id,identifier,value,"expiresAt","createdAt","updatedAt")
    SELECT a.id,'mobile-activation:v1',${hash},now()+interval '24 hours',now(),now() FROM a RETURNING id,"expiresAt"`;
  if(!result.length){
   if(d.employee_id){const linked=await sql`SELECT 1 FROM mobile_profiles WHERE employee_id=${d.employee_id}::uuid`;if(linked.length)return err(c,'Guru atau karyawan ini sudah memiliki akun aplikasi. Gunakan akun yang sudah ada.',409);}
   return err(c,'Email ini sudah terdaftar. Gunakan akun yang sudah ada.',409);
  }
  await sql`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},'mobile.invite',${userId})`;
  return c.json({ok:true,activationUrl:new URL('/activate-admin/#token='+token,c.req.url).href,expiresAt:result[0].expiresAt??result[0]["expiresAt"]},201);
 });
 app.post('/api/admin/mobile-accounts/link',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses admin yayasan diperlukan.',403);
  const p=await parse(c,z.object({user_id:z.uuid(),student_id:z.uuid(),enabled:z.boolean()}));if(!p.success)return err(c,'Hubungan akun tidak valid.');
  const d=p.data,sql=db(c.env);
  const rows=await sql`INSERT INTO guardian_students(user_id,student_id,linked_by,enabled) SELECT p.user_id,st.id,${m.userId},${d.enabled} FROM mobile_profiles p CROSS JOIN students st WHERE p.user_id=${d.user_id} AND p.role='parent' AND st.id=${d.student_id}::uuid ON CONFLICT(user_id,student_id) DO UPDATE SET enabled=excluded.enabled,linked_by=excluded.linked_by RETURNING user_id`;
  return rows.length?c.json({ok:true}):err(c,'Akun atau siswa tidak ditemukan.',404);
 });
 app.post('/api/admin/mobile-accounts/status',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses admin yayasan diperlukan.',403);
  const p=await parse(c,z.object({user_id:z.uuid(),enabled:z.boolean()}));if(!p.success)return err(c,'Data akun tidak valid.');
  const sql=db(c.env),d=p.data,rows=await sql`UPDATE mobile_profiles SET enabled=${d.enabled} WHERE user_id=${d.user_id} RETURNING user_id`;
  return rows.length?c.json({ok:true}):err(c,'Akun aplikasi tidak ditemukan.',404);
 });
 // Mobile login uses the same credential store; signed bearer tokens are issued only to enabled mobile profiles.
 app.post('/api/mobile/login',async c=>{
  if(!ready(c.env))return err(c,'Aplikasi belum tersedia.',503);
  const p=await parse(c,z.object({email:z.email().max(160).transform(v=>v.toLowerCase()),password:z.string().min(12).max(128)}));if(!p.success)return err(c,'Email atau kata sandi tidak valid.',401);
  if(!await rate(c,'mobile-login',8,900))return err(c,'Terlalu banyak percobaan. Coba kembali nanti.',429);
  const sql=db(c.env),d=p.data;
  const profile=await sql`SELECT p.user_id FROM mobile_profiles p JOIN "user" u ON u.id=p.user_id LEFT JOIN employees e ON e.id=p.employee_id WHERE u.email=${d.email} AND p.enabled AND (p.role='parent' OR e.status='aktif')`;
  if(!profile.length)return err(c,'Email atau kata sandi tidak valid.',401);
  const {auth,pool}=makeAuth(c.env.DATABASE_URL!,c.env.BETTER_AUTH_SECRET!,c.env.BETTER_AUTH_URL!,true);
  try{
   const headers=new Headers({'content-type':'application/json','origin':c.env.BETTER_AUTH_URL!});
   const ip=c.req.header('CF-Connecting-IP');if(ip)headers.set('CF-Connecting-IP',ip);
   const response=await auth.handler(new Request(new URL('/api/auth/sign-in/email',c.env.BETTER_AUTH_URL!),{method:'POST',headers,body:JSON.stringify(d)}));
   const token=response.headers.get('set-auth-token');
   if(!response.ok||!token)return err(c,'Email atau kata sandi tidak valid.',401);
   return c.json({token});
  }finally{await pool.end()}
 });
 // Registered after login; only mobile bearer sessions, no admin cookie or public data.
 app.use('/api/mobile/*',async(c,next)=>{
  if(!ready(c.env))return err(c,'Aplikasi belum tersedia.',503);
  const token=c.req.header('Authorization');if(!token||!/^Bearer [A-Za-z0-9%._~+\/=-]{20,512}$/.test(token))return err(c,'Silakan masuk ke aplikasi.',401);
  const {auth,pool}=makeAuth(c.env.DATABASE_URL!,c.env.BETTER_AUTH_SECRET!,c.env.BETTER_AUTH_URL!,true);
  try{
   const session=await auth.api.getSession({headers:new Headers({Authorization:token})});if(!session)return err(c,'Sesi berakhir. Silakan masuk kembali.',401);
   const rows=await db(c.env)`SELECT p.role,p.employee_id,e.school_id FROM mobile_profiles p LEFT JOIN employees e ON e.id=p.employee_id WHERE p.user_id=${session.user.id} AND p.enabled AND (p.role='parent' OR e.status='aktif')`;
   if(!rows.length)return err(c,'Akses aplikasi tidak aktif.',403);
   c.set('mobile',{userId:session.user.id,sessionId:session.session.id,name:session.user.name,role:rows[0].role,employeeId:rows[0].employee_id,schoolId:rows[0].school_id} as MobileMember);await next();
  }finally{await pool.end()}
 });
 app.post('/api/mobile/logout',async c=>{
  const {auth,pool}=makeAuth(c.env.DATABASE_URL!,c.env.BETTER_AUTH_SECRET!,c.env.BETTER_AUTH_URL!,true);
  try{await auth.api.signOut({headers:new Headers({Authorization:c.req.header('Authorization')!})});return c.json({ok:true})}finally{await pool.end()}
 });
 app.get('/api/mobile/home',async c=>{
  const m=c.get('mobile'),sql=db(c.env),date=(await sql`SELECT to_char((now() AT TIME ZONE 'Asia/Jakarta')::date,'YYYY-MM-DD') AS date,extract(isodow FROM (now() AT TIME ZONE 'Asia/Jakarta'))::int AS weekday`)[0];let children:any[]=[],schedules:any[]=[],studentEvents:any[]=[],employeeEvents:any[]=[],roster:any[]=[],posts:any[]=[];
  if(m.role==='parent'){
   [children,schedules,studentEvents,posts]=await Promise.all([
    sql`SELECT st.id,st.name,st.class_name,s.name AS school_name FROM guardian_students g JOIN students st ON st.id=g.student_id JOIN schools s ON s.id=st.school_id WHERE g.user_id=${m.userId} AND g.enabled AND st.status='aktif' ORDER BY st.name`,
    sql`SELECT st.id AS student_id,t.id,t.subject,t.class_name,t.weekday,to_char(t.starts_at,'HH24:MI') AS starts_at,to_char(t.ends_at,'HH24:MI') AS ends_at,t.room,e.name AS teacher_name FROM guardian_students g JOIN students st ON st.id=g.student_id JOIN teaching_schedule t ON t.school_id=st.school_id AND t.class_name=st.class_name JOIN employees e ON e.id=t.employee_id WHERE g.user_id=${m.userId} AND g.enabled AND st.status='aktif' AND e.status='aktif' AND t.active ORDER BY t.weekday,t.starts_at LIMIT 500`,
    sql`SELECT ev.student_id,ev.event_type,ev.created_at,ev.event_date FROM guardian_students g JOIN students st ON st.id=g.student_id JOIN student_events ev ON ev.student_id=st.id WHERE g.user_id=${m.userId} AND g.enabled AND st.status='aktif' AND ev.event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY ev.created_at DESC LIMIT 200`,
    sql`SELECT id,title,summary,category,created_at FROM posts WHERE status='published' AND (school_id IS NULL OR school_id IN (SELECT st.school_id FROM guardian_students g JOIN students st ON st.id=g.student_id WHERE g.user_id=${m.userId} AND g.enabled AND st.status='aktif')) ORDER BY created_at DESC LIMIT 25`
   ]);
  }else{
   [schedules,employeeEvents,posts]=await Promise.all([
    sql`SELECT t.id,t.subject,t.class_name,t.weekday,to_char(t.starts_at,'HH24:MI') AS starts_at,to_char(t.ends_at,'HH24:MI') AS ends_at,t.room FROM teaching_schedule t WHERE t.employee_id=${m.employeeId}::uuid AND t.active ORDER BY t.weekday,t.starts_at LIMIT 200`,
    sql`SELECT event_type,created_at,event_date,source FROM employee_events WHERE employee_id=${m.employeeId}::uuid AND event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY created_at DESC`,
    sql`SELECT id,title,summary,category,created_at FROM posts WHERE status='published' AND (school_id IS NULL OR school_id=${m.schoolId}) ORDER BY created_at DESC LIMIT 25`
   ]);
   if(m.role==='teacher'){
    roster=await sql`SELECT st.id,st.name,st.class_name FROM students st WHERE st.school_id=${m.schoolId} AND st.status='aktif' AND (EXISTS(SELECT 1 FROM teaching_schedule t WHERE t.school_id=st.school_id AND t.class_name=st.class_name AND t.employee_id=${m.employeeId}::uuid AND t.active AND t.weekday=${date.weekday}) OR EXISTS(SELECT 1 FROM attendance_duties a WHERE a.school_id=st.school_id AND a.employee_id=${m.employeeId}::uuid AND a.duty_date=${date.date}::date AND a.kind='substitute' AND a.enabled AND a.class_name=st.class_name)) ORDER BY st.class_name,st.name LIMIT 500`;
    if(roster.length)studentEvents=await sql`SELECT student_id,event_type,created_at,event_date FROM student_events WHERE student_id=ANY(${roster.map(r=>r.id)}::uuid[]) AND event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY created_at DESC LIMIT 1000`;
   }
  }
  const qrAttendance=m.role==='parent'?null:(await sql`SELECT * FROM qr_attendance_access(${m.userId})`)[0]||null;
  return c.json({qrAttendance,member:{name:m.name,role:m.role},pushConfigured:pushConfigured(c.env),date:date.date,weekday:date.weekday,children,schedules,studentEvents,employeeEvents,roster,posts,timezone:'Asia/Jakarta',source:safeSource});
 });
 // Scoped notification center; child names are returned exclusively to their linked guardian.
 app.get('/api/mobile/notifications',async c=>{
  const m=c.get('mobile'),sql=db(c.env);
  const rows=await sql`WITH feed AS (
   SELECT 'student_event'::text AS kind,ev.id,ev.created_at,st.name AS title,ev.event_type AS detail
   FROM student_events ev JOIN guardian_students g ON g.student_id=ev.student_id AND g.enabled AND g.user_id=${m.userId}
   JOIN students st ON st.id=g.student_id AND st.status='aktif'
   WHERE ${m.role}='parent' AND ev.created_at>=now()-interval '30 days' AND mobile_can_receive(${m.userId},'student_event',ev.id)
   UNION ALL
   SELECT 'post',po.id,po.updated_at,po.title,po.summary FROM posts po
   WHERE po.updated_at>=now()-interval '30 days' AND mobile_can_receive(${m.userId},'post',po.id)
  ) SELECT f.*,f.created_at>COALESCE(p.notifications_seen_at,'-infinity'::timestamptz) AS unread
  FROM feed f JOIN mobile_profiles p ON p.user_id=${m.userId}
  ORDER BY f.created_at DESC LIMIT 100`;
  const [clock]=await sql`SELECT now() AS synced_at`;return c.json({notifications:rows,syncedAt:clock.synced_at,pushConfigured:pushConfigured(c.env)});
 });
 app.post('/api/mobile/notifications/read',async c=>{
  const m=c.get('mobile'),p=await parse(c,z.object({seenThrough:z.iso.datetime({offset:true})}));if(!p.success)return err(c,'Waktu sinkronisasi tidak valid.');
  await db(c.env)`UPDATE mobile_profiles SET notifications_seen_at=GREATEST(COALESCE(notifications_seen_at,'-infinity'::timestamptz),LEAST(now(),${p.data.seenThrough}::timestamptz)) WHERE user_id=${m.userId}`;
  return c.json({ok:true});
 });
 app.post('/api/mobile/notifications/device',async c=>{
  const m=c.get('mobile'),p=await parse(c,z.object({token:z.string().min(20).max(2048).regex(/^[A-Za-z0-9_:.~+\/=-]+$/),enabled:z.boolean()}));
  if(!p.success)return err(c,'Identitas perangkat tidak valid.');
  const sql=db(c.env);
  if(!p.data.enabled){
   await sql`UPDATE mobile_push_devices SET enabled=false WHERE token=${p.data.token} AND user_id=${m.userId} AND session_id=${m.sessionId}`;return c.json({ok:true});
  }
  if(!pushConfigured(c.env))return err(c,'Notifikasi jarak jauh belum diaktifkan.',503);
  if(!await rate(c,'push-device',30,900))return err(c,'Terlalu banyak pembaruan perangkat.',429);
  await sql`INSERT INTO mobile_push_devices(user_id,session_id,token) VALUES(${m.userId},${m.sessionId},${p.data.token})
   ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,session_id=excluded.session_id,enabled=true,updated_at=now()`;
  return c.json({ok:true});
 });
 app.post('/api/mobile/student-event',async c=>{
  const m=c.get('mobile');if(m.role!=='teacher')return err(c,'Akses guru diperlukan.',403);
  const p=await parse(c,z.object({student_id:z.uuid(),event_type:studentEvent}));if(!p.success)return err(c,'Status siswa tidak valid.');
  // Teachers confirm classroom attendance; pickup/release is recorded by authorized school administrators.
  if(!['in_class','absent'].includes(p.data.event_type))return err(c,'Status ini dikelola petugas sekolah.',403);
  const rows=await db(c.env)`SELECT * FROM record_student_event(${p.data.student_id}::uuid,${p.data.event_type},${m.userId})`;
  if(rows.length)wakePush(c);
  return rows.length?c.json({event:rows[0]}):err(c,'Status sudah tercatat, urutan salah, atau akses ditolak.',409);
 });
 app.post('/api/mobile/employee-event',async c=>{
  const m=c.get('mobile');if(!m.employeeId||m.role==='parent')return err(c,'Akses karyawan diperlukan.',403);
  const p=await parse(c,z.object({event_type:employeeEvent}));if(!p.success)return err(c,'Absensi tidak valid.');
  const rows=await db(c.env)`SELECT * FROM record_employee_event(${m.employeeId}::uuid,${p.data.event_type},${m.userId},'self_report')`;
  return rows.length?c.json({event:rows[0]}):err(c,'Absensi sudah tercatat atau urutan tidak valid.',409);
 });
}

