import type {Hono} from 'hono';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
const ids=z.array(z.uuid()).min(1).max(500).refine(a=>new Set(a).size===a.length,'Pilihan data ganda.');
const fields=z.object({status:z.enum(['aktif','nonaktif']).optional(),gender:z.enum(['L','P','']).optional(),detail:z.string().trim().min(1).max(100).optional()}).strict().refine(v=>Object.keys(v).length>0,'Pilih perubahan.');
export const bulkSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('edit'),ids,changes:fields}).strict(),
 z.object({action:z.literal('archive'),ids,confirm:z.literal(true)}).strict(),
 z.object({action:z.literal('restore'),ids,confirm:z.literal(true)}).strict()
]);
export function registerPeopleBulk(app:Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>){
 const err=(c:any,error:string,status=400)=>c.json({error},status);
 for(const kind of ['students','employees'] as const){
  const path='/api/admin/people/'+kind,student=kind==='students';
  app.get(path+'/export',async c=>{
   const m=c.get('member'),school=c.req.query('school_id')||m.school_id||null;
   if(m.role!=='foundation_admin'&&(!m.school_id||school!==m.school_id))return err(c,'Akses unit ditolak.',403);
   const q=(c.req.query('q')||'').trim().slice(0,100),archived=c.req.query('archived')==='true';
   const sql=neon(c.env.DATABASE_URL!);
   const rows=student?await sql`SELECT s.id,md5(concat_ws(':',s.id,s.school_id,s.xmin::text)) version,s.name,s.nis,s.nisn,s.class_name,s.gender,s.birth_place,to_char(s.birth_date,'YYYY-MM-DD') birth_date,s.address,s.guardian_name,s.guardian_phone,s.guardian_relation,s.guardian_email,to_char(s.enrolled_on,'YYYY-MM-DD') enrolled_on,s.status,sc.name school_name,to_char(s.archived_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD HH24:MI') archived_at FROM students s JOIN schools sc ON sc.id=s.school_id WHERE (${school}::text IS NULL OR s.school_id=${school}) AND (s.archived_at IS NOT NULL)=${archived} AND (${q}='' OR strpos(lower(concat_ws(' ',s.name,s.class_name,s.nis,s.nisn,sc.name)),lower(${q}))>0) ORDER BY sc.name,s.class_name,s.name,s.id LIMIT 5001`:
    await sql`SELECT e.id,md5(concat_ws(':',e.id,e.school_id,e.xmin::text)) version,e.name,e.nip,e.gender,e.birth_place,to_char(e.birth_date,'YYYY-MM-DD') birth_date,e.address,e.whatsapp,e.email,e.position,s.name school_name,e.status,to_char(e.archived_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD HH24:MI') archived_at FROM employees e JOIN schools s ON s.id=e.school_id WHERE (${school}::text IS NULL OR e.school_id=${school}) AND (e.archived_at IS NOT NULL)=${archived} AND (${q}='' OR strpos(lower(concat_ws(' ',e.name,e.position,e.nip,s.name)),lower(${q}))>0) ORDER BY s.name,e.name,e.id LIMIT 5001`;
   if(rows.length>5000)return err(c,'Ekspor maksimal 5.000 data. Pilih satu unit atau persempit pencarian.',413);
   await sql`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},${kind+'.export'},${school||'all'})`;
   return c.json({rows});
  });
  app.post(path+'/bulk',async c=>{
   const m=c.get('member'),p=bulkSchema.safeParse(await c.req.json().catch(()=>null));
   if(!p.success)return err(c,'Pilihan atau perubahan tidak valid. Maksimal 500 data per aksi.');
   if(m.role!=='foundation_admin'&&!m.school_id)return err(c,'Akses unit ditolak.',403);
   const {action,ids}=p.data,school=m.role==='foundation_admin'?null:m.school_id;
   const changes=p.data.action==='edit'?p.data.changes:{};
   const status=action==='archive'||action==='restore'?'nonaktif':changes.status??null,gender=changes.gender??null,detail=changes.detail??null,restore=action==='restore';
   const sql=neon(c.env.DATABASE_URL!);
   // Locks and checks every requested row before mutating any. A stale or out-of-scope selection aborts the whole batch.
   const result=student?await sql`WITH eligible AS MATERIALIZED (
    SELECT s.id FROM students s WHERE s.id=ANY(${ids}::uuid[]) AND (${school}::text IS NULL OR s.school_id=${school}) AND (s.archived_at IS NOT NULL)=${restore} ORDER BY s.id FOR UPDATE
   ), changed AS (
    UPDATE students s SET status=coalesce(${status}::text,s.status),gender=CASE WHEN ${gender}::text IS NULL THEN s.gender ELSE nullif(${gender},'') END,class_name=coalesce(${detail}::text,s.class_name),archived_at=CASE WHEN ${action}='archive' THEN now() WHEN ${restore} THEN NULL ELSE s.archived_at END
    FROM eligible e WHERE s.id=e.id AND (SELECT count(*) FROM eligible)=${ids.length} RETURNING s.id
   ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},${kind+'.bulk.'+action},id::text FROM changed) SELECT id FROM changed`:
   await sql`WITH eligible AS MATERIALIZED (
    SELECT e.id FROM employees e WHERE e.id=ANY(${ids}::uuid[]) AND (${school}::text IS NULL OR e.school_id=${school}) AND (e.archived_at IS NOT NULL)=${restore} ORDER BY e.id FOR UPDATE
   ), changed AS (
    UPDATE employees e SET status=coalesce(${status}::text,e.status),gender=CASE WHEN ${gender}::text IS NULL THEN e.gender ELSE nullif(${gender},'') END,position=coalesce(${detail}::text,e.position),archived_at=CASE WHEN ${action}='archive' THEN now() WHEN ${restore} THEN NULL ELSE e.archived_at END
    FROM eligible p WHERE e.id=p.id AND (SELECT count(*) FROM eligible)=${ids.length} RETURNING e.id
   ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},${kind+'.bulk.'+action},id::text FROM changed) SELECT id FROM changed`;
   if(result.length!==ids.length)return err(c,'Sebagian data sudah berubah atau bukan dalam unit yang Anda kelola. Tidak ada perubahan disimpan.',409);
   return c.json({ok:true,affected:result.length});
  });
 }
}
