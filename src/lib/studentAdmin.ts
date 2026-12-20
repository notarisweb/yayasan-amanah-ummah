import type {Hono} from 'hono';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {studentSchema,studentImportPayload,studentKeys} from './studentImport';
import {studentTemplateBase64} from './studentTemplate';
const scope=(m:Member,id:string|null)=>m.role==='foundation_admin'||!!id&&m.school_id===id;
const err=(c:any,error:string,status=400)=>c.json({error},status);
const schoolId=z.string().trim().min(1).max(80);
const path='/api/admin/people/students';
const db=(e:Env)=>neon(e.DATABASE_URL!);
export function registerStudentAdmin(app:Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>){
 app.get(path,async c=>{
  const m=c.get('member'),school=c.req.query('school_id')||m.school_id||null;
  if(!scope(m,school))return err(c,'Akses unit ditolak.',403);
  const q=(c.req.query('q')||'').trim().slice(0,100),page=Number(c.req.query('page')||1),archived=c.req.query('archived')==='true';
  if(!Number.isSafeInteger(page)||page<1||page>100000)return err(c,'Halaman tidak valid.');
  const sql=db(c.env);
  const [r]=await sql`WITH filtered AS (
   SELECT s.id,s.school_id,s.name,s.class_name,s.gender,s.nis,s.nisn,s.status,sc.name AS school_name FROM students s JOIN schools sc ON sc.id=s.school_id
   WHERE (${school}::text IS NULL OR s.school_id=${school}) AND (s.archived_at IS NOT NULL)=${archived} AND (${q}='' OR strpos(lower(concat_ws(' ',s.name,s.class_name,s.nis,s.nisn,sc.name)),lower(${q}))>0)
  ), paged AS (
   SELECT f.*,(SELECT a.id FROM media_assets a WHERE a.target_id=f.id AND a.school_id=f.school_id AND a.purpose='student_photo' AND a.status='ready' ORDER BY a.created_at DESC LIMIT 1) AS profile_photo_id
   FROM filtered f ORDER BY f.class_name,f.name,f.id LIMIT 50 OFFSET ${(page-1)*50}
  ) SELECT (SELECT count(*)::int FROM filtered) AS total,coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.class_name,p.name,p.id) FROM paged p),'[]'::jsonb) AS rows`;
  return c.json({rows:r.rows,total:r.total,page,pageSize:50});
 });
 app.get(path+'/template',c=>new Response(Uint8Array.from(atob(studentTemplateBase64),x=>x.charCodeAt(0)),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="template-data-siswa.xlsx"','Cache-Control':'no-store'}}));
 app.get(path+'/profile/:id',async c=>{
  const id=z.uuid().safeParse(c.req.param('id'));if(!id.success)return err(c,'Siswa tidak ditemukan.',404);
  const m=c.get('member'),sql=db(c.env),unit=m.school_id;
  const [r]=await sql`SELECT id,school_id,name,class_name,status,nis,nisn,gender,birth_place,to_char(birth_date,'YYYY-MM-DD') AS birth_date,address,guardian_name,guardian_phone,guardian_relation,guardian_email,to_char(enrolled_on,'YYYY-MM-DD') AS enrolled_on FROM students WHERE archived_at IS NULL AND id=${id.data}::uuid AND (${unit}::text IS NULL OR school_id=${unit})`;
  if(!r)return err(c,'Siswa tidak ditemukan.',404);return c.json({student:r});
 });
 app.post(path+'/profile',async c=>{
  const m=c.get('member'),p=studentSchema.extend({school_id:schoolId,id:z.uuid().optional()}).safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return err(c,p.error.issues[0]?.message||'Biodata tidak valid.');
  const d=p.data;if(!scope(m,d.school_id))return err(c,'Akses unit ditolak.',403);
  const sql=db(c.env),sid=d.id||crypto.randomUUID();
  try{
   const [locked,result]=await sql.transaction([
    sql`SELECT id FROM schools WHERE id=${d.school_id} AND active=true FOR UPDATE`,
    d.id?sql`UPDATE students SET name=${d.name},class_name=${d.class_name},status=${d.status},nis=nullif(${d.nis},''),nisn=nullif(${d.nisn},''),gender=nullif(${d.gender},''),birth_place=nullif(${d.birth_place},''),birth_date=nullif(${d.birth_date},'')::date,address=nullif(${d.address},''),guardian_name=nullif(${d.guardian_name},''),guardian_phone=nullif(${d.guardian_phone},''),guardian_relation=nullif(${d.guardian_relation},''),guardian_email=nullif(${d.guardian_email},''),enrolled_on=nullif(${d.enrolled_on},'')::date WHERE archived_at IS NULL AND id=${sid}::uuid AND school_id=${d.school_id} AND EXISTS(SELECT 1 FROM schools WHERE id=${d.school_id} AND active=true) RETURNING id`:sql`INSERT INTO students(id,school_id,name,class_name,status,nis,nisn,gender,birth_place,birth_date,address,guardian_name,guardian_phone,guardian_relation,guardian_email,enrolled_on) SELECT ${sid}::uuid,${d.school_id},${d.name},${d.class_name},${d.status},nullif(${d.nis},''),nullif(${d.nisn},''),nullif(${d.gender},''),nullif(${d.birth_place},''),nullif(${d.birth_date},'')::date,nullif(${d.address},''),nullif(${d.guardian_name},''),nullif(${d.guardian_phone},''),nullif(${d.guardian_relation},''),nullif(${d.guardian_email},''),nullif(${d.enrolled_on},'')::date WHERE EXISTS(SELECT 1 FROM schools WHERE id=${d.school_id} AND active=true) RETURNING id`
   ]);
   if(!locked.length)return err(c,'Unit pendidikan tidak aktif atau tidak ditemukan.',409);
   if(!result.length)return err(c,'Siswa tidak ditemukan.',404);
   // Never log student biodata; audit only record id.
   await sql`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},${d.id?'student.profile.update':'student.profile.create'},${sid})`;
   return c.json({ok:true,id:sid},d.id?200:201);
  }catch(e:any){if(e?.code==='23505')return err(c,'NIS atau NISN sudah terdaftar pada unit ini.',409);throw e}
 });
 app.post(path+'/import',async c=>{
  const m=c.get('member'),p=studentImportPayload.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Data impor siswa tidak valid. Periksa format template dan data.');
  const {school_id,commit}=p.data;if(!scope(m,school_id))return err(c,'Akses unit ditolak.',403);
  const keys=new Set<string>(),numbers=new Set<number>(),duplicates:number[]=[],unique=[];
  for(const row of p.data.rows){if(numbers.has(row.row))return err(c,'Nomor baris tidak boleh ganda.');numbers.add(row.row);const ids=studentKeys(row);if(ids.some(k=>keys.has(k))){duplicates.push(row.row);continue}ids.forEach(k=>keys.add(k));unique.push(row)}
  const sql=db(c.env),payload=JSON.stringify(unique);
  if(!(await sql`SELECT id FROM schools WHERE id=${school_id} AND active=true`).length)return err(c,'Unit pendidikan tidak aktif atau tidak ditemukan.',409);
  // NIS/NISN matches and conservative fallback for legacy records without birth date.
  const matched=sql`SELECT r.row FROM jsonb_to_recordset(${payload}::jsonb) AS r(row int,name text,class_name text,nis text,nisn text,birth_date text)
  WHERE EXISTS(SELECT 1 FROM students s WHERE s.school_id=${school_id} AND (
   (r.nis<>'' AND lower(s.nis)=lower(r.nis)) OR (r.nisn<>'' AND s.nisn=r.nisn) OR
   (lower(trim(regexp_replace(s.name,'[[:space:]]+',' ','g')))=lower(trim(regexp_replace(r.name,'[[:space:]]+',' ','g'))) AND lower(trim(s.class_name))=lower(trim(r.class_name)) AND (s.birth_date IS NULL OR r.birth_date='' OR s.birth_date=nullif(r.birth_date,'')::date))
  ))`;
  if(!commit){const exists=await matched;const skipped=[...duplicates,...exists.map(r=>Number(r.row))];return c.json({ready:p.data.rows.length-skipped.length,skipped,inserted:0})}
  const [locked,result]=await sql.transaction([
   sql`SELECT id FROM schools WHERE id=${school_id} AND active=true FOR UPDATE`,
   sql`WITH input AS (
    SELECT * FROM jsonb_to_recordset(${payload}::jsonb) AS r(row int,name text,class_name text,status text,nis text,nisn text,gender text,birth_place text,birth_date text,address text,guardian_name text,guardian_phone text,guardian_relation text,guardian_email text,enrolled_on text)
   ), candidates AS (
    SELECT r.*,gen_random_uuid() AS id FROM input r WHERE EXISTS(SELECT 1 FROM schools WHERE id=${school_id} AND active=true)
    AND NOT EXISTS(SELECT 1 FROM students s WHERE s.school_id=${school_id} AND (
      (r.nis<>'' AND lower(s.nis)=lower(r.nis)) OR (r.nisn<>'' AND s.nisn=r.nisn) OR
      (lower(trim(regexp_replace(s.name,'[[:space:]]+',' ','g')))=lower(trim(regexp_replace(r.name,'[[:space:]]+',' ','g'))) AND lower(trim(s.class_name))=lower(trim(r.class_name)) AND (s.birth_date IS NULL OR r.birth_date='' OR s.birth_date=nullif(r.birth_date,'')::date))
    ))
   ), inserted AS (
    INSERT INTO students(id,school_id,name,class_name,status,nis,nisn,gender,birth_place,birth_date,address,guardian_name,guardian_phone,guardian_relation,guardian_email,enrolled_on)
    SELECT id,${school_id},name,class_name,status,nullif(nis,''),nullif(nisn,''),nullif(gender,''),nullif(birth_place,''),nullif(birth_date,'')::date,nullif(address,''),nullif(guardian_name,''),nullif(guardian_phone,''),nullif(guardian_relation,''),nullif(guardian_email,''),nullif(enrolled_on,'')::date FROM candidates ON CONFLICT DO NOTHING RETURNING id
   ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'students.import',${school_id} WHERE EXISTS(SELECT FROM inserted))
   SELECT c.row FROM candidates c JOIN inserted i ON c.id=i.id`
  ]);
  if(!locked.length)return err(c,'Unit pendidikan tidak aktif atau tidak ditemukan.',409);const added=new Set(result.map(x=>Number(x.row)));
  return c.json({ready:0,inserted:added.size,skipped:p.data.rows.filter(r=>!added.has(r.row)).map(r=>r.row)},201);
 });
}
