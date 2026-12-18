import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {wakePush} from './notifications';
import {decodeAttendancePhoto,putAttendancePhoto,getAttendancePhoto,photoKey,photoAvailable} from './attendancePhotos';
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const db=(env:Env)=>neon(env.DATABASE_URL!);
const err=(c:any,message:string,status=400)=>c.json({error:message},status);
const schoolId=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const date=z.iso.date();
const canSchool=(m:Member,id:string)=>m.role==='foundation_admin'||m.school_id===id;
const encode=new TextEncoder();
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hmacKey=(secret:string)=>crypto.subtle.importKey('raw',encode.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
export const QR_TTL_SECONDS=60;
export async function signSchoolQr(secret:string,school:string,issued=Math.floor(Date.now()/1000)){
 const payload=`AUW1:${school}:${issued}`;
 return `${payload}:${hex(await crypto.subtle.sign('HMAC',await hmacKey(secret),encode.encode('amanah-school-attendance-v1:'+payload)))}`;
}
export async function verifySchoolQr(secret:string,value:string,now=Math.floor(Date.now()/1000)){
 const m=/^AUW1:([a-zA-Z0-9_-]{1,80}):(\d{10}):([0-9a-f]{64})$/.exec(value);if(!m)return null;
 const issued=Number(m[2]);if(issued>now||now-issued>=QR_TTL_SECONDS)return null;
 const sig=Uint8Array.from(m[3].match(/../g)!,x=>parseInt(x,16));
 const ok=await crypto.subtle.verify('HMAC',await hmacKey(secret),sig,encode.encode(`amanah-school-attendance-v1:AUW1:${m[1]}:${m[2]}`));
 return ok?m[1]:null;
}
export const qrSettings=z.object({school_id:schoolId,enabled:z.boolean(),latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),radius_m:z.number().int().min(50).max(500),student_start:clock,staff_start:clock}).strict();
export const employeeScan=z.object({qr:z.string().max(200),event_type:z.enum(['check_in','check_out']),latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),accuracy:z.number().finite().min(0).max(100),mocked:z.literal(false)}).strict();
export const studentScan=z.object({qr:z.string().regex(/^AUS1:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),event_type:z.enum(['arrived','in_class','ready','picked_up']),pickup_confirmed:z.boolean().default(false)}).strict().refine(d=>d.event_type!=='picked_up'||d.pickup_confirmed);
const cardChange=z.object({school_id:schoolId,student_id:z.uuid().optional(),action:z.enum(['generate_all','rotate','revoke'])}).strict().refine(d=>d.action==='generate_all'?!d.student_id:!!d.student_id);
const dutySchema=z.object({school_id:schoolId,employee_id:z.uuid(),duty_date:date,kind:z.enum(['gate','substitute']),class_name:z.string().trim().max(100),enabled:z.boolean()}).strict().refine(d=>d.kind==='gate'?d.class_name==='':d.class_name.length>0);
const photoReady=(env:Env)=>Boolean(env.ATTENDANCE_PHOTOS&&env.ATTENDANCE_PHOTO_REVIEW_READY==='true');
const photoScan=employeeScan.extend({photo:z.string().min(20).max(524288),notice_ack:z.literal(true)}).strict();
export function registerQrAttendance(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/admin/qr-attendance',async c=>{
  const m=c.get('member'),p=schoolId.safeParse(c.req.query('school_id')||m.school_id);if(!p.success||!canSchool(m,p.data))return err(c,'Akses unit ditolak.',403);
  const school=p.data,sql=db(c.env),rawDate=c.req.query('date');
  if(rawDate&&!date.safeParse(rawDate).success)return err(c,'Tanggal tidak valid.');
  const [today]=await sql`SELECT to_char(now() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS day`;
  const day=rawDate||today.day;
  const [settings,students,staff,duties,report,employeeReport]=await Promise.all([
   sql`SELECT enabled,latitude,longitude,radius_m,to_char(student_start,'HH24:MI') student_start,to_char(staff_start,'HH24:MI') staff_start FROM school_attendance_settings WHERE school_id=${school}`,
   sql`SELECT s.id,s.name,s.class_name,q.enabled,CASE WHEN q.enabled THEN q.token::text ELSE NULL END token,q.issued_at FROM students s LEFT JOIN student_qr_cards q ON q.student_id=s.id WHERE s.school_id=${school} AND s.status='aktif' ORDER BY s.class_name,s.name LIMIT 5000`,
   sql`SELECT id,name,position FROM employees WHERE school_id=${school} AND status='aktif' ORDER BY name LIMIT 1000`,
   sql`SELECT a.id,a.employee_id,e.name,a.kind,a.class_name,a.enabled,a.duty_date::text FROM attendance_duties a JOIN employees e ON e.id=a.employee_id WHERE a.school_id=${school} AND a.duty_date=${day}::date ORDER BY e.name,a.kind`,
   sql`SELECT s.id,s.name,s.class_name,MIN(ev.created_at) FILTER(WHERE ev.event_type='arrived') arrived_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='in_class') in_class_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='ready') ready_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='picked_up') picked_up_at,coalesce(bool_or(ev.event_type='absent'),false) absent,MIN(ev.created_at) FILTER(WHERE ev.event_type='arrived') AT TIME ZONE 'Asia/Jakarta' > (${day}::date+cfg.student_start) late FROM students s LEFT JOIN student_events ev ON ev.student_id=s.id AND ev.event_date=${day}::date LEFT JOIN school_attendance_settings cfg ON cfg.school_id=s.school_id WHERE s.school_id=${school} AND s.status='aktif' GROUP BY s.id,cfg.student_start ORDER BY s.class_name,s.name LIMIT 5000`,
   sql`SELECT e.id,e.name,e.position,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_in') check_in_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_out') check_out_at,MAX(ev.source) FILTER(WHERE ev.event_type='check_in') source,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_in') AT TIME ZONE 'Asia/Jakarta' > (${day}::date+cfg.staff_start) late FROM employees e LEFT JOIN employee_events ev ON ev.employee_id=e.id AND ev.event_date=${day}::date LEFT JOIN school_attendance_settings cfg ON cfg.school_id=e.school_id WHERE e.school_id=${school} AND e.status='aktif' GROUP BY e.id,cfg.staff_start ORDER BY e.name LIMIT 1000`
  ]);
  return c.json({settings:settings[0]||null,students,staff,duties,report,employeeReport,day,today:today.day});
 });
 app.post('/api/admin/qr-attendance/settings',async c=>{
  const p=qrSettings.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Periksa koordinat, radius, dan jam masuk.');
  const d=p.data,m=c.get('member');if(!canSchool(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const sql=db(c.env);if(!d.enabled){const [photo]=await sql`SELECT enabled FROM attendance_photo_policy WHERE school_id=${d.school_id}`;if(photo?.enabled)return err(c,'Nonaktifkan kebijakan foto melalui administrator yayasan sebelum menonaktifkan QR.',409);}
  const rows=await sql`WITH changed AS (INSERT INTO school_attendance_settings(school_id,enabled,latitude,longitude,radius_m,student_start,staff_start,updated_by) SELECT id,${d.enabled},${d.latitude},${d.longitude},${d.radius_m},${d.student_start}::time,${d.staff_start}::time,${m.userId} FROM schools WHERE id=${d.school_id} AND active ON CONFLICT(school_id) DO UPDATE SET enabled=excluded.enabled,latitude=excluded.latitude,longitude=excluded.longitude,radius_m=excluded.radius_m,student_start=excluded.student_start,staff_start=excluded.staff_start,updated_by=excluded.updated_by,updated_at=now() RETURNING school_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'qr.settings',school_id FROM changed) SELECT school_id FROM changed`;
  return rows.length?c.json({ok:true}):err(c,'Unit tidak tersedia.',409);
 });
 app.post('/api/admin/qr-attendance/cards',async c=>{
  const p=cardChange.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Permintaan kartu tidak valid.');
  const d=p.data,m=c.get('member');if(!canSchool(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const sql=db(c.env);let rows;
  if(d.action==='generate_all')rows=await sql`WITH changed AS (INSERT INTO student_qr_cards(student_id,issued_by) SELECT id,${m.userId} FROM students WHERE school_id=${d.school_id} AND status='aktif' ON CONFLICT(student_id) DO NOTHING RETURNING student_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'qr.card.issue',student_id::text FROM changed) SELECT count(*)::int AS count FROM changed`;
  else if(d.action==='rotate')rows=await sql`WITH changed AS (INSERT INTO student_qr_cards(student_id,issued_by) SELECT id,${m.userId} FROM students WHERE id=${d.student_id}::uuid AND school_id=${d.school_id} AND status='aktif' ON CONFLICT(student_id) DO UPDATE SET token=gen_random_uuid(),enabled=true,issued_at=now(),issued_by=excluded.issued_by RETURNING student_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'qr.card.rotate',student_id::text FROM changed) SELECT count(*)::int AS count FROM changed`;
  else rows=await sql`WITH changed AS (UPDATE student_qr_cards q SET enabled=false,token=gen_random_uuid() FROM students s WHERE s.id=q.student_id AND s.id=${d.student_id}::uuid AND s.school_id=${d.school_id} AND q.enabled RETURNING q.student_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'qr.card.revoke',student_id::text FROM changed) SELECT count(*)::int AS count FROM changed`;
  return c.json({ok:true,count:rows[0].count});
 });
 app.post('/api/admin/qr-attendance/duty',async c=>{
  const p=dutySchema.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Lengkapi penugasan.');const d=p.data,m=c.get('member');if(!canSchool(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const rows=await db(c.env)`WITH changed AS (INSERT INTO attendance_duties(school_id,employee_id,duty_date,kind,class_name,enabled,assigned_by) SELECT e.school_id,e.id,${d.duty_date}::date,${d.kind},${d.class_name},${d.enabled},${m.userId} FROM employees e JOIN mobile_profiles p ON p.employee_id=e.id AND p.enabled WHERE e.id=${d.employee_id}::uuid AND e.school_id=${d.school_id} AND e.status='aktif' AND (${d.kind}='gate' OR (p.role='teacher' AND EXISTS(SELECT 1 FROM students s WHERE s.school_id=e.school_id AND s.class_name=${d.class_name} AND s.status='aktif'))) ON CONFLICT(employee_id,duty_date,kind,class_name) DO UPDATE SET enabled=excluded.enabled,assigned_by=excluded.assigned_by RETURNING id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'qr.duty',id::text FROM changed) SELECT id FROM changed`;
  return rows.length?c.json({ok:true}):err(c,'Karyawan harus memiliki akun aplikasi aktif; guru pengganti harus berperan guru.',409);
 });
 app.get('/api/admin/qr-attendance/station',async c=>{
  const p=schoolId.safeParse(c.req.query('school_id'));const m=c.get('member');if(!p.success||!canSchool(m,p.data))return err(c,'Akses unit ditolak.',403);
  const rows=await db(c.env)`SELECT a.school_id FROM school_attendance_settings a JOIN schools s ON s.id=a.school_id AND s.active WHERE a.school_id=${p.data} AND a.enabled`;if(!rows.length)return err(c,'Aktifkan konfigurasi QR sekolah terlebih dahulu.',409);
  const issued=Math.floor(Date.now()/1000);return c.json({qr:await signSchoolQr(c.env.BETTER_AUTH_SECRET!,p.data,issued),expires_in:QR_TTL_SECONDS});
 });
 app.get('/api/mobile/qr-attendance/access',async c=>{
  const m=c.get('mobile');if(m.role==='parent')return err(c,'Akses petugas diperlukan.',403);
  const rows=await db(c.env)`SELECT * FROM qr_attendance_access(${m.userId})`;if(!rows.length)return c.json({access:null});
  const [policy]=await db(c.env)`SELECT enabled FROM attendance_photo_policy WHERE school_id=${m.schoolId}`;
  const pending=await db(c.env)`SELECT event_type,status,captured_at FROM attendance_photo_requests WHERE actor=${m.userId} AND event_date=(now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY captured_at DESC LIMIT 2`;
  return c.json({access:{...rows[0],photo_required:policy?.enabled===true,photo_ready:photoReady(c.env),photo_requests:pending}});
 });
 app.get('/api/admin/qr-attendance/photos',async c=>{
  const m=c.get('member'),p=schoolId.safeParse(c.req.query('school_id'));if(!p.success||!canSchool(m,p.data))return err(c,'Akses unit ditolak.',403);
  const d=date.safeParse(c.req.query('date'));if(!d.success)return err(c,'Tanggal tidak valid.');
  const sql=db(c.env);
  const [policy]=await sql`SELECT enabled FROM attendance_photo_policy WHERE school_id=${p.data}`;
  const requests=await sql`SELECT r.id,e.name,r.event_type,r.status,r.captured_at,r.photo_expires_at,r.decision_reason,r.actor<>${m.userId} may_review FROM attendance_photo_requests r JOIN employees e ON e.id=r.employee_id WHERE r.school_id=${p.data} AND r.event_date=${d.data}::date ORDER BY r.captured_at DESC LIMIT 500`;
  return c.json({enabled:policy?.enabled===true,ready:photoReady(c.env),requests:requests.map(r=>({...r,photo_available:photoAvailable(r.photo_expires_at)}))});
 });
 app.post('/api/admin/qr-attendance/photo-policy',async c=>{
  const m=c.get('member'),p=z.object({school_id:schoolId,enabled:z.boolean()}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!p.success||m.role!=='foundation_admin')return err(c,'Hanya administrator yayasan dapat mengubah kebijakan foto.',403);
  if(p.data.enabled&&!photoReady(c.env))return err(c,'Penyimpanan privat dan retensi R2 belum diverifikasi.',409);
  const rows=await db(c.env)`WITH changed AS (INSERT INTO attendance_photo_policy(school_id,enabled,updated_by) SELECT school_id,${p.data.enabled},${m.userId} FROM school_attendance_settings WHERE school_id=${p.data.school_id} AND (enabled OR NOT ${p.data.enabled}) ON CONFLICT(school_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now() RETURNING school_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'attendance.photo.policy',school_id FROM changed) SELECT school_id FROM changed`;
  return rows.length?c.json({ok:true}):err(c,'Aktifkan QR dan GPS unit terlebih dahulu.',409);
 });
 app.get('/api/admin/qr-attendance/photo/:id',async c=>{
  const m=c.get('member'),p=z.uuid().safeParse(c.req.param('id'));if(!p.success)return err(c,'Foto tidak tersedia.',404);
  if(!c.env.ATTENDANCE_PHOTOS)return err(c,'Penyimpanan foto belum tersedia.',503);
  const [r]=await db(c.env)`SELECT school_id,photo_expires_at FROM attendance_photo_requests WHERE id=${p.data}::uuid`;
  if(!r||!canSchool(m,r.school_id))return err(c,'Foto tidak tersedia.',404);
  const obj=await getAttendancePhoto(c.env.ATTENDANCE_PHOTOS,p.data,r.photo_expires_at);if(!obj)return err(c,'Foto kedaluwarsa atau tidak tersedia.',404);
  await db(c.env)`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},'attendance.photo.view',${p.data})`;
  return new Response(obj.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});
 });
 app.post('/api/admin/qr-attendance/photo-decision',async c=>{
  const m=c.get('member'),p=z.object({id:z.uuid(),approve:z.boolean(),reason:z.string().trim().min(3).max(300)}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return err(c,'Lengkapi keputusan dan alasan.');
  const [r]=await db(c.env)`SELECT school_id,actor,photo_expires_at FROM attendance_photo_requests WHERE id=${p.data.id}::uuid AND status='pending'`;
  if(!r||!canSchool(m,r.school_id)||r.actor===m.userId)return err(c,'Permintaan tidak tersedia atau tidak boleh menilai diri sendiri.',403);
  if(p.data.approve){
   if(!c.env.ATTENDANCE_PHOTOS)return err(c,'Penyimpanan bukti belum tersedia.',503);
   const obj=await getAttendancePhoto(c.env.ATTENDANCE_PHOTOS,p.data.id,r.photo_expires_at);
   if(!obj)return err(c,'Bukti foto tidak tersedia.',409);
   await obj.body.cancel();
  }
  const rows=await db(c.env)`SELECT * FROM decide_attendance_photo(${p.data.id}::uuid,${m.userId},${p.data.approve},${p.data.reason})`;
  return rows.length?c.json({ok:true}):err(c,'Permintaan kedaluwarsa, status berubah, atau absensi tidak dapat dikonfirmasi.',409);
 });
 app.post('/api/mobile/qr-attendance/photo',async c=>{
  const m=c.get('mobile');if(!m.employeeId||m.role==='parent')return err(c,'Akses petugas diperlukan.',403);
  const bucket=c.env.ATTENDANCE_PHOTOS;if(!bucket||!photoReady(c.env))return err(c,'Verifikasi foto belum tersedia.',503);
  if(!await rate(c,'qr-photo:'+m.userId,6,60))return err(c,'Terlalu banyak percobaan.',429);
  const p=photoScan.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Data foto, GPS, atau QR tidak valid.');
  const d=p.data,school=await verifySchoolQr(c.env.BETTER_AUTH_SECRET!,d.qr);if(!school||school!==m.schoolId)return err(c,'QR sekolah kedaluwarsa atau bukan unit Anda.',409);
  const [cfg]=await db(c.env)`SELECT p.enabled FROM attendance_photo_policy p JOIN school_attendance_settings s USING(school_id) WHERE p.school_id=${school} AND s.enabled`;
  if(!cfg?.enabled)return err(c,'Kebijakan foto tidak aktif.',409);
  let bytes:Uint8Array;try{bytes=decodeAttendancePhoto(d.photo);}catch{return err(c,'Gunakan foto JPG kamera yang valid (maksimal 384 KB).');}
  const id=crypto.randomUUID();
  await putAttendancePhoto(bucket,id,bytes);
  // If the DB response is uncertain, leave orphan deletion to lifecycle, not a possibly approved proof.
  const rows=await db(c.env)`SELECT * FROM submit_attendance_photo(${id}::uuid,${m.userId},${school},${d.event_type},${d.latitude},${d.longitude},${d.accuracy})`;
  if(!rows.length){await bucket.delete(photoKey(id));return err(c,'Pengajuan ditolak: periksa status, lokasi, atau pengajuan yang masih menunggu.',409);}
  return c.json({pending:true,request:rows[0]});
 });
 app.post('/api/mobile/qr-attendance/employee',async c=>{
  const m=c.get('mobile');if(!m.employeeId||m.role==='parent')return err(c,'Akses petugas diperlukan.',403);
  const p=employeeScan.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'GPS belum akurat atau data QR tidak valid.');
  if(!await rate(c,'qr-employee:'+m.userId,20,60))return err(c,'Terlalu banyak percobaan.',429);
  const d=p.data,school=await verifySchoolQr(c.env.BETTER_AUTH_SECRET!,d.qr);if(!school||school!==m.schoolId)return err(c,'QR sekolah kedaluwarsa atau bukan unit Anda.',409);
  const [policy]=await db(c.env)`SELECT enabled FROM attendance_photo_policy WHERE school_id=${school}`;if(policy?.enabled)return err(c,'Unit mewajibkan foto dan pemeriksaan petugas. Perbarui APK atau hubungi administrator.',409);
  const rows=await db(c.env)`SELECT * FROM record_qr_employee_event(${m.userId},${school},${d.event_type},${d.latitude},${d.longitude},${d.accuracy})`;
  return rows.length?c.json({event:rows[0]}):err(c,'Absensi ditolak: periksa radius GPS, izin/cuti, atau status masuk/pulang.',409);
 });
 app.post('/api/mobile/qr-attendance/student',async c=>{
  const m=c.get('mobile');if(!m.employeeId||m.role==='parent')return err(c,'Akses petugas diperlukan.',403);
  const p=studentScan.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'QR siswa atau konfirmasi tidak valid.');
  if(!await rate(c,'qr-student:'+m.userId,240,60))return err(c,'Terlalu banyak percobaan.',429);
  const d=p.data,rows=await db(c.env)`SELECT * FROM record_qr_student_event(${m.userId},${d.qr.slice(5)}::uuid,${d.event_type})`;
  if(rows.length)wakePush(c);
  return rows.length?c.json({event:rows[0]}):err(c,'QR tidak aktif, status sudah tercatat, absensi petugas belum valid, atau akses kelas/unit ditolak.',409);
 });
}
