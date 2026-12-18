import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {employeeScan,verifySchoolQr} from './qrAttendance';
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const sqlFor=(env:Env)=>neon(env.DATABASE_URL!);
const err=(c:any,message:string,status=400)=>c.json({error:message},status);
const schoolId=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const b64=z.string().regex(/^[A-Za-z0-9_-]+$/);
const publicKey=b64.min(300).max(800);
const signature=b64.min(340).max(344);
const encoder=new TextEncoder();
export function bioMessage(kind:'enroll'|'attendance',id:string,event?:string){
 return 'AMANAH_BIO_V1:'+kind+':'+id+(kind==='attendance'?':'+event:'');
}
export function fromB64(s:string){
 if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid base64url');
 const b=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
 if(toB64(b)!==s)throw Error('Noncanonical base64url');
 return b;
}
function toB64(b:Uint8Array){return btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
async function verificationKey(key:string){
 const k=await crypto.subtle.importKey('spki',fromB64(key),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const a=k.algorithm as RsaHashedKeyAlgorithm;
 if(a.modulusLength!==2048||Array.from(a.publicExponent).join(',')!=='1,0,1')throw Error('Unexpected RSA key');
 return k;
}
export async function verifyStaffSignature(key:string,proof:string,message:string){
 try{const bytes=fromB64(proof);if(bytes.length!==256)return false;
 return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await verificationKey(key),bytes,encoder.encode(message));}catch{return false;}
}
export async function pairingCode(key:string){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',fromB64(key))),b=>b.toString(16).padStart(2,'0')).join('').slice(0,12).toUpperCase();
}
const staff=(m:MobileMember)=>m.role!=='parent'&&!!m.employeeId&&!!m.schoolId;
const scope=(m:Member,school:string)=>m.role==='foundation_admin'||m.school_id===school;
export function registerStaffBiometrics(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/admin/biometric',async c=>{
  const m=c.get('member'),p=schoolId.safeParse(c.req.query('school_id'));if(!p.success||!scope(m,p.data))return err(c,'Akses unit ditolak.',403);
  const sql=sqlFor(c.env);
  const [setting]=await sql`SELECT coalesce(b.enabled,false) enabled,s.enabled qr_enabled FROM school_attendance_settings s LEFT JOIN staff_biometric_policy b USING(school_id) WHERE s.school_id=${p.data}`;
  const devices=await sql`SELECT e.id employee_id,e.name,e.position,p.user_id IS NOT NULL account_active,d.id device_id,d.status,d.requested_at,d.reviewed_at,coalesce(d.actor<>${m.userId},false) may_review FROM employees e LEFT JOIN mobile_profiles p ON p.employee_id=e.id AND p.enabled AND p.role IN ('teacher','staff') LEFT JOIN staff_biometric_devices d ON d.actor=p.user_id AND d.employee_id=e.id AND d.school_id=e.school_id AND d.status IN ('pending','active') WHERE e.school_id=${p.data} AND e.status='aktif' ORDER BY e.name LIMIT 1000`;
  return c.json({enabled:setting?.enabled===true,qr_enabled:setting?.qr_enabled===true,devices});
 });
 app.post('/api/admin/biometric/policy',async c=>{
  const m=c.get('member'),p=z.object({school_id:schoolId,enabled:z.boolean()}).strict().safeParse(await c.req.json().catch(()=>null));if(!p.success||m.role!=='foundation_admin')return err(c,'Hanya admin yayasan dapat mengubah kebijakan.',403);
  const d=p.data,sql=sqlFor(c.env);
  const rows=await sql`WITH changed AS (INSERT INTO staff_biometric_policy(school_id,enabled,updated_by) SELECT school_id,${d.enabled},${m.userId} FROM school_attendance_settings s WHERE s.school_id=${d.school_id} AND (NOT ${d.enabled} OR (s.enabled AND EXISTS(SELECT 1 FROM staff_biometric_devices b WHERE b.school_id=s.school_id AND b.status='active'))) ON CONFLICT(school_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now() RETURNING school_id), audit AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'biometric.policy',school_id FROM changed) SELECT school_id FROM changed`;
  return rows.length?c.json({ok:true}):err(c,'Aktifkan QR dan daftarkan setidaknya satu perangkat dahulu.',409);
 });
 app.post('/api/admin/biometric/device',async c=>{
  const m=c.get('member'),p=z.object({id:z.uuid(),approve:z.boolean(),code:z.string().regex(/^[0-9A-F]{12}$/).optional()}).strict().refine(v=>!v.approve||!!v.code).safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Kode verifikasi perangkat tidak valid.');
  if(!await rate(c,'bio-admin:'+m.userId,15,60))return err(c,'Terlalu banyak percobaan.',429);
  const d=p.data,sql=sqlFor(c.env);
  const [r]=await sql`SELECT actor,school_id,pairing_code FROM staff_biometric_devices WHERE id=${d.id}::uuid AND status IN ('pending','active')`;
  if(!r||!scope(m,r.school_id)||r.actor===m.userId)return err(c,'Akses perangkat ditolak.',403);
  if(d.approve&&d.code!==r.pairing_code)return err(c,'Kode perangkat tidak cocok. Periksa langsung HP guru.',409);
  const rows=await sql`SELECT * FROM decide_staff_bio_device(${d.id}::uuid,${m.userId},${d.approve})`;
  return rows.length?c.json({ok:true}):err(c,'Perangkat tidak tersedia atau pengajuan kedaluwarsa.',409);
 });
 app.post('/api/mobile/biometric/enroll/start',async c=>{
  const m=c.get('mobile');if(!staff(m))return err(c,'Akses petugas diperlukan.',403);
  if(!await rate(c,'bio-enroll:'+m.userId,6,300))return err(c,'Terlalu banyak percobaan.',429);
  const id=crypto.randomUUID(),sql=sqlFor(c.env);
  const rows=await sql`INSERT INTO staff_biometric_challenges(actor,kind,id,session_id,school_id,expires_at) SELECT ${m.userId},'enroll',${id}::uuid,${m.sessionId},${m.schoolId},now()+interval '3 minutes' WHERE NOT EXISTS(SELECT 1 FROM staff_biometric_devices d WHERE d.actor=${m.userId} AND d.status IN ('pending','active')) ON CONFLICT(actor,kind) DO UPDATE SET id=excluded.id,session_id=excluded.session_id,school_id=excluded.school_id,expires_at=excluded.expires_at,used_at=NULL RETURNING id`;
  return rows.length?c.json({id,message:bioMessage('enroll',id)}):err(c,'Perangkat sudah terdaftar/menunggu. Hubungi admin untuk membatalkan atau mengganti perangkat.',409);
 });
 app.post('/api/mobile/biometric/enroll/finish',async c=>{
  const m=c.get('mobile');if(!staff(m))return err(c,'Akses petugas diperlukan.',403);
  if(!await rate(c,'bio-enroll-finish:'+m.userId,6,300))return err(c,'Terlalu banyak percobaan.',429);
  const p=z.object({id:z.uuid(),public_key:publicKey,signature}).strict().safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Bukti registrasi tidak valid.');
  const d=p.data,sql=sqlFor(c.env);
  const [ch]=await sql`SELECT id FROM staff_biometric_challenges WHERE actor=${m.userId} AND kind='enroll' AND session_id=${m.sessionId} AND id=${d.id}::uuid AND school_id=${m.schoolId} AND used_at IS NULL AND expires_at>now()`;
  if(!ch||!await verifyStaffSignature(d.public_key,d.signature,bioMessage('enroll',d.id)))return err(c,'Bukti tanda tangan perangkat tidak valid atau sudah kedaluwarsa.',409);
  const code=await pairingCode(d.public_key);
  const rows=await sql`SELECT * FROM complete_staff_bio_enrollment(${m.userId},${m.sessionId},${d.id}::uuid,${d.public_key},${code})`;
  return rows.length?c.json({device:rows[0],status:'pending'}):err(c,'Registrasi tidak dapat diproses.',409);
 });
 app.post('/api/mobile/biometric/attendance/start',async c=>{
  const m=c.get('mobile');if(!staff(m))return err(c,'Akses petugas diperlukan.',403);
  if(!await rate(c,'bio-start:'+m.userId,15,60))return err(c,'Terlalu banyak percobaan.',429);
  const p=employeeScan.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'GPS atau QR tidak valid.');
  const d=p.data,school=await verifySchoolQr(c.env.BETTER_AUTH_SECRET!,d.qr);if(!school||school!==m.schoolId)return err(c,'QR sekolah kedaluwarsa atau bukan unit Anda.',409);
  const id=crypto.randomUUID(),rows=await sqlFor(c.env)`SELECT * FROM begin_staff_bio_attendance(${m.userId},${m.sessionId},${id}::uuid,${school},${d.event_type},${d.latitude},${d.longitude},${d.accuracy})`;
  return rows.length?c.json({id,device_id:rows[0].device_id,message:bioMessage('attendance',id,d.event_type),expires_in:60}):err(c,'Periksa status perangkat, lokasi, izin/cuti atau absensi masuk/pulang.',409);
 });
 app.post('/api/mobile/biometric/attendance/finish',async c=>{
  const m=c.get('mobile');if(!staff(m))return err(c,'Akses petugas diperlukan.',403);
  if(!await rate(c,'bio-finish:'+m.userId,15,60))return err(c,'Terlalu banyak percobaan.',429);
  const p=z.object({id:z.uuid(),signature}).strict().safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Bukti verifikasi tidak valid.');
  const d=p.data,sql=sqlFor(c.env);
  const [ch]=await sql`SELECT ch.event_type,b.public_key FROM staff_biometric_challenges ch JOIN staff_biometric_devices b ON b.id=ch.device_id AND b.actor=ch.actor AND b.status='active' WHERE ch.actor=${m.userId} AND ch.kind='attendance' AND ch.session_id=${m.sessionId} AND ch.id=${d.id}::uuid AND ch.school_id=${m.schoolId} AND ch.used_at IS NULL AND ch.expires_at>now()`;
  if(!ch||!await verifyStaffSignature(ch.public_key,d.signature,bioMessage('attendance',d.id,ch.event_type)))return err(c,'Verifikasi gagal atau sudah kedaluwarsa. Ulangi dengan QR baru.',409);
  const rows=await sql`SELECT * FROM finish_staff_bio_attendance(${m.userId},${m.sessionId},${d.id}::uuid)`;
  return rows.length?c.json({event:rows[0],verification:'registered_device'}):err(c,'Absensi belum tercatat. Periksa status kehadiran.',409);
 });
}
