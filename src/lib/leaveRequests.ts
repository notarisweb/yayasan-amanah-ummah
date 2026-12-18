import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const db=(env:Env)=>neon(env.DATABASE_URL!);
const note=z.string().trim().max(300).default('');
export const leaveCreate=z.object({student_id:z.uuid().nullable().default(null),kind:z.enum(['izin','sakit','cuti']),starts_on:z.iso.date(),ends_on:z.iso.date(),note}).strict()
 .refine(d=>d.ends_on>=d.starts_on,'Tanggal akhir sebelum tanggal mulai');
export const leaveReview=z.object({id:z.uuid(),status:z.enum(['approved','rejected']),note}).strict()
 .refine(d=>d.status!=='rejected'||d.note.length>0,'Alasan penolakan wajib diisi');
const error=(c:any,message:string,status=400)=>c.json({error:message},status);
export function registerLeaveRequests(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/mobile/leave-requests',async c=>{
  const m=c.get('mobile'),sql=db(c.env);
  const requests=await sql`SELECT l.id,l.kind,l.starts_on::text,l.ends_on::text,l.note,l.status,l.review_note,l.created_at,l.reviewed_at,
   COALESCE(st.name,e.name) AS subject_name,s.name AS school_name
   FROM leave_requests l LEFT JOIN students st ON st.id=l.student_id LEFT JOIN employees e ON e.id=l.employee_id JOIN schools s ON s.id=l.school_id
   WHERE l.requester_id=${m.userId} AND leave_mobile_can_view(${m.userId},l.id)
   ORDER BY l.created_at DESC LIMIT 100`;
  return c.json({requests});
 });
 app.post('/api/mobile/leave-requests',async c=>{
  const p=leaveCreate.safeParse(await c.req.json().catch(()=>null));if(!p.success)return error(c,'Periksa jenis izin, tanggal dan catatan.');
  const m=c.get('mobile'),d=p.data;
  if((m.role==='parent'&&(!d.student_id||d.kind==='cuti'))||(m.role!=='parent'&&d.student_id))return error(c,'Subjek atau jenis izin tidak diizinkan.',403);
  if(!await rate(c,'leave-request:'+m.userId,12,3600))return error(c,'Terlalu banyak permohonan. Coba kembali nanti.',429);
  const rows=await db(c.env)`SELECT * FROM create_leave_request(${m.userId},${d.student_id}::uuid,${d.kind},${d.starts_on}::date,${d.ends_on}::date,${d.note})`;
  return rows.length?c.json({ok:true,id:rows[0].request_id},201):error(c,'Tanggal, akses, atau permohonan tidak valid. Periksa izin yang sudah ada.',409);
 });
 app.get('/api/admin/leave-requests',async c=>{
  const m=c.get('member'),school=c.req.query('school_id')||m.school_id||'',status=c.req.query('status')||'pending';
  if(!school||!(m.role==='foundation_admin'||m.school_id===school))return error(c,'Akses unit ditolak.',403);
  if(!['pending','approved','rejected','all'].includes(status))return error(c,'Status tidak valid.');
  const requests=await db(c.env)`SELECT l.id,l.kind,l.student_id IS NOT NULL AS is_student,l.starts_on::text,l.ends_on::text,l.note,l.status,l.review_note,l.created_at,l.reviewed_at,
   COALESCE(st.name,e.name) AS subject_name,u.name AS requester_name
   FROM leave_requests l LEFT JOIN students st ON st.id=l.student_id LEFT JOIN employees e ON e.id=l.employee_id JOIN "user" u ON u.id=l.requester_id
   WHERE l.school_id=${school} AND (${status}='all' OR l.status=${status}) ORDER BY (l.status='pending') DESC,l.created_at DESC LIMIT 200`;
  return c.json({requests});
 });
 app.post('/api/admin/leave-requests/review',async c=>{
  const p=leaveReview.safeParse(await c.req.json().catch(()=>null));if(!p.success)return error(c,'Periksa keputusan; alasan penolakan wajib diisi.');
  const m=c.get('member'),d=p.data;
  const rows=await db(c.env)`SELECT * FROM review_leave_request(${m.userId},${d.id}::uuid,${d.status},${d.note})`;
  return rows.length?c.json({ok:true}):error(c,'Permohonan sudah ditinjau atau akses ditolak.',409);
 });
}
