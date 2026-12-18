import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {wakePush} from './notifications';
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
export function registerQrAttendance(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/admin/qr-attendance',async c=>{
  const m=c.get('member'),p=schoolId.safeParse(c.req.query('school_id')||m.school_id);if(!p.success||!canSchool(m,p.data))return err(c,'Akses unit ditolak.',403);
  const school=p.data,sql=db(c.env),rawDate=c.req.query('date');
  if(rawDate&&!date.safeParse(rawDate).success)return err(c,'Tanggal tidak valid.');
  const [today]=await sql`SELECT to_char(now() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS day`;
  const day=rawDate||today.day;
  const [settings,students,staff,duties,report,employeeReport]=await Promise.all([
   sql`SELECT enabled,latitude,longitude,radius_m,to_char(student_start,'HH24:MI') student_start,to_char(staff_start,'HH24:MI') staff_start FROM school_attendance_settings WHERE school_id=${school}`,
   sql`SELECT s.id,s.name,s.class_name,(SELECT a.id FROM media_assets a WHERE a.target_id=s.id AND a.school_id=s.school_id AND a.purpose='student_photo' AND a.status='ready' ORDER BY a.created_at DESC LIMIT 1) AS profile_photo_id,q.enabled,CASE WHEN q.enabled THEN q.token::text ELSE NULL END token,q.issued_at FROM students s LEFT JOIN student_qr_cards q ON q.student_id=s.id WHERE s.school_id=${school} AND s.status='aktif' ORDER BY s.class_name,s.name LIMIT 5000`,
   sql`SELECT id,name,position FROM employees WHERE school_id=${school} AND status='aktif' ORDER BY name LIMIT 1000`,
   sql`SELECT a.id,a.employee_id,e.name,a.kind,a.class_name,a.enabled,a.duty_date::text FROM attendance_duties a JOIN employees e ON e.id=a.employee_id WHERE a.school_id=${school} AND a.duty_date=${day}::date ORDER BY e.name,a.kind`,
   sql`SELECT s.id,s.name,s.class_name,MIN(ev.created_at) FILTER(WHERE ev.event_type='arrived') arrived_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='in_class') in_class_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='ready') ready_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='picked_up') picked_up_at,coalesce(bool_or(ev.event_type='absent'),false) absent,MIN(ev.created_at) FILTER(WHERE ev.event_type='arrived') AT TIME ZONE 'Asia/Jakarta' > (${day}::date+cfg.student_start) late FROM students s LEFT JOIN student_events ev ON ev.student_id=s.id AND ev.event_date=${day}::date LEFT JOIN school_attendance_settings cfg ON cfg.school_id=s.school_id WHERE s.school_id=${school} AND s.status='aktif' GROUP BY s.id,cfg.student_start ORDER BY s.class_name,s.name LIMIT 5000`,
   sql`SELECT e.id,e.name,e.position,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_in') check_in_at,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_out') check_out_at,MAX(CASE WHEN be.event_id IS NOT NULL THEN 'biometric' ELSE ev.source END) FILTER(WHERE ev.event_type='check_in') source,MIN(ev.created_at) FILTER(WHERE ev.event_type='check_in') AT TIME ZONE 'Asia/Jakarta' > (${day}::date+cfg.staff_start) late FROM employees e LEFT JOIN employee_events ev ON ev.employee_id=e.id AND ev.event_date=${day}::date LEFT JOIN staff_biometric_events be ON be.event_id=ev.id LEFT JOIN school_attendance_settings cfg ON cfg.school_id=e.school_id WHERE e.school_id=${school} AND e.status='aktif' GROUP BY e.id,cfg.staff_start ORDER BY e.name LIMIT 1000`
  ]);
  return c.json({settings:settings[0]||null,students,staff,duties,report,employeeReport,day,today:today.day});
 });
 app.post('/api/admin/qr-attendance/settings',async c=>{
  const p=qrSettings.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Periksa koordinat, radius, dan jam masuk.');
  const d=p.data,m=c.get('member');if(!canSchool(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const sql=db(c.env);if(!d.enabled){const [bio]=await sql`SELECT enabled FROM staff_biometric_policy WHERE school_id=${d.school_id}`;if(bio?.enabled)return err(c,'Nonaktifkan kebijakan biometrik melalui admin yayasan sebelum menonaktifkan QR.',409);}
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
  const sql=db(c.env),rows=await sql`SELECT * FROM qr_attendance_access(${m.userId})`;if(!rows.length)return c.json({access:null});
  const [policy]=await sql`SELECT enabled FROM staff_biometric_policy WHERE school_id=${m.schoolId}`;
  const [device]=await sql`SELECT id,status FROM staff_biometric_devices WHERE actor=${m.userId} AND employee_id=${m.employeeId}::uuid AND school_id=${m.schoolId} AND status IN ('pending','active')`;
  return c.json({access:{...rows[0],biometric_required:policy?.enabled===true,biometric_device:device||null}});
 });
 app.post('/api/mobile/qr-attendance/employee',async c=>{
  const m=c.get('mobile');if(!m.employeeId||m.role==='parent')return err(c,'Akses petugas diperlukan.',403);
  const p=employeeScan.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'GPS belum akurat atau data QR tidak valid.');
  if(!await rate(c,'qr-employee:'+m.userId,20,60))return err(c,'Terlalu banyak percobaan.',429);
  const d=p.data,school=await verifySchoolQr(c.env.BETTER_AUTH_SECRET!,d.qr);if(!school||school!==m.schoolId)return err(c,'QR sekolah kedaluwarsa atau bukan unit Anda.',409);
  const [bio]=await db(c.env)`SELECT enabled FROM staff_biometric_policy WHERE school_id=${school}`;if(bio?.enabled)return err(c,'Unit mewajibkan biometrik HP terdaftar. Perbarui APK atau hubungi admin.',409);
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
