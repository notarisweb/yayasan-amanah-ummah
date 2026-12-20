import type {Hono} from 'hono';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {neon} from '@neondatabase/serverless';
import {updatePayload,changedFields,exportFields,type UpdateRow} from './peopleUpdate';
export function registerPeopleUpdate(app:Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>){
 const error=(c:any,error:string,status=400)=>c.json({error},status);
 for(const kind of ['students','employees'] as const){
  const student=kind==='students';
  app.post('/api/admin/people/'+kind+'/update-excel',async c=>{
   const m=c.get('member');if(m.role!=='foundation_admin'&&!m.school_id)return error(c,'Akses unit ditolak.',403);
   const raw=await c.req.json().catch(()=>null),schema=updatePayload(kind);
   // Require all exported columns in the request. Missing fields never silently clear biodata.
   const required=exportFields(kind).map(([k])=>k);
   if(!Array.isArray(raw?.rows)||raw.rows.length>500||!raw.rows.every((r:any)=>r&&required.every(k=>typeof r[k]==='string')))return error(c,'Kolom pembaruan tidak lengkap atau melebihi 500 baris.');
   const parsed=schema.safeParse(raw);if(!parsed.success)return error(c,'Format pembaruan tidak valid. Periksa ID, versi, dan biodata (maksimum 500 baris).');
   const rows=parsed.data.rows as UpdateRow[],scope=m.role==='foundation_admin'?null:m.school_id,ids=rows.map(r=>r.id),sql=neon(c.env.DATABASE_URL!);
   const current=student?await sql`SELECT s.id,s.school_id,sc.name school_name,md5(concat_ws(':',s.id,s.school_id,s.xmin::text)) version,s.name,s.nis,s.nisn,s.class_name,s.gender,s.birth_place,to_char(s.birth_date,'YYYY-MM-DD') birth_date,s.address,s.guardian_name,s.guardian_phone,s.guardian_relation,s.guardian_email,to_char(s.enrolled_on,'YYYY-MM-DD') enrolled_on,s.status FROM students s JOIN schools sc ON sc.id=s.school_id AND sc.active WHERE s.id=ANY(${ids}::uuid[]) AND s.archived_at IS NULL AND (${scope}::text IS NULL OR s.school_id=${scope})`:
    await sql`SELECT e.id,e.school_id,s.name school_name,md5(concat_ws(':',e.id,e.school_id,e.xmin::text)) version,e.name,e.nip,e.gender,e.birth_place,to_char(e.birth_date,'YYYY-MM-DD') birth_date,e.address,e.whatsapp,e.email,e.position,e.status FROM employees e JOIN schools s ON s.id=e.school_id AND s.active WHERE e.id=ANY(${ids}::uuid[]) AND e.archived_at IS NULL AND (${scope}::text IS NULL OR e.school_id=${scope})`;
   const found=new Map(current.map(r=>[String(r.id),r])),proposed:UpdateRow[]=[],preview:{row:number;name:string;state:'changed'|'unchanged'|'invalid';message:string;changes:ReturnType<typeof changedFields>}[]=[];
   const keyRows=new Map<string,number>();
   // ID must be in authorized unit; archive and disabled schools cannot be changed.
   for(const r of rows){
    const db=found.get(r.id),diff=db?changedFields(kind,r,db):[];
    let reason='';
    if(!db)reason='ID tidak ditemukan, diarsipkan, atau di luar akses unit.';
    else if(String(db.school_name).trim()!==r.school_name)reason='Unit sekolah tidak boleh diubah lewat Excel.';
    else if(diff.length&&db.version!==r.version)reason='Data telah berubah sejak ekspor. Ekspor ulang sebelum memperbarui.';
    if(!reason&&db){
     for(const field of student?['nis','nisn']:['nip']){
      const value=String(r[field]??'').toLowerCase();if(!value)continue;
      const key=JSON.stringify([db.school_id,field,value]);
      if(keyRows.has(key)&&keyRows.get(key)!==r.row){reason='Nomor induk ganda pada file (baris '+keyRows.get(key)+').';break}keyRows.set(key,r.row);
     }
    }
    if(!reason&&diff.length&&db)proposed.push({...r,school_id:String(db.school_id)});
    preview.push({row:r.row,name:r.name,state:reason?'invalid':diff.length?'changed':'unchanged',message:reason||(!diff.length?'Tidak berubah.':diff.length+' kolom berubah.'),changes:reason?[]:diff});
   }
   // Detect collisions with current records even when they are not among the uploaded rows.
   if(proposed.length&&!preview.some(r=>r.state==='invalid')){
    const input=JSON.stringify(proposed);
    const conflicts=student?await sql`SELECT DISTINCT p.row FROM jsonb_to_recordset(${input}::jsonb) AS p(row int,id uuid,school_id text,nis text,nisn text) JOIN students s ON s.school_id=p.school_id AND s.id<>p.id AND ((p.nis<>'' AND lower(s.nis)=lower(p.nis)) OR (p.nisn<>'' AND s.nisn=p.nisn))`:
     await sql`SELECT DISTINCT p.row FROM jsonb_to_recordset(${input}::jsonb) AS p(row int,id uuid,school_id text,nip text) JOIN employees e ON e.school_id=p.school_id AND e.id<>p.id AND p.nip<>'' AND lower(e.nip)=lower(p.nip)`;
    const collision=new Set(conflicts.map(r=>Number(r.row)));for(const r of preview)if(collision.has(r.row)){r.state='invalid';r.message='Nomor induk sudah dipakai data lain di unit ini.';r.changes=[]}
   }
   const invalid=preview.filter(r=>r.state==='invalid').length,changed=preview.filter(r=>r.state==='changed').length,unchanged=preview.filter(r=>r.state==='unchanged').length;
   if(!parsed.data.commit)return c.json({rows:preview,changed,unchanged,invalid});
   if(invalid)return error(c,'Pembaruan dibatalkan. Periksa kembali data yang tidak valid atau sudah berubah.',409);
   if(!proposed.length)return c.json({ok:true,updated:0,unchanged});
   const input=JSON.stringify(proposed);
   // A single atomic statement locks all selected changed rows and rechecks scope/version;
   // the database's unique constraints roll back the whole statement on a collision.
   try{
    const result=student?await sql`WITH incoming AS MATERIALIZED (
     SELECT * FROM jsonb_to_recordset(${input}::jsonb) AS p(id uuid,version text,school_id text,school_name text,name text,nis text,nisn text,class_name text,gender text,birth_place text,birth_date text,address text,guardian_name text,guardian_phone text,guardian_relation text,guardian_email text,enrolled_on text,status text)
    ), eligible AS MATERIALIZED (
     SELECT p.* FROM incoming p JOIN students s ON s.id=p.id AND s.school_id=p.school_id JOIN schools sc ON sc.id=s.school_id AND sc.active AND trim(sc.name)=p.school_name
     WHERE s.archived_at IS NULL AND (${scope}::text IS NULL OR s.school_id=${scope}) AND md5(concat_ws(':',s.id,s.school_id,s.xmin::text))=p.version ORDER BY s.id FOR UPDATE OF s
    ), changed AS (
     UPDATE students s SET name=p.name,nis=nullif(p.nis,''),nisn=nullif(p.nisn,''),class_name=p.class_name,gender=nullif(p.gender,''),birth_place=nullif(p.birth_place,''),birth_date=nullif(p.birth_date,'')::date,address=nullif(p.address,''),guardian_name=nullif(p.guardian_name,''),guardian_phone=nullif(p.guardian_phone,''),guardian_relation=nullif(p.guardian_relation,''),guardian_email=nullif(p.guardian_email,''),enrolled_on=nullif(p.enrolled_on,'')::date,status=p.status
     FROM eligible p WHERE s.id=p.id AND (SELECT count(*) FROM eligible)=${proposed.length} RETURNING s.id
    ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'students.excel.update',id::text FROM changed) SELECT id FROM changed`:
    await sql`WITH incoming AS MATERIALIZED (
     SELECT * FROM jsonb_to_recordset(${input}::jsonb) AS p(id uuid,version text,school_id text,school_name text,name text,nip text,gender text,birth_place text,birth_date text,address text,whatsapp text,email text,position text,status text)
    ), eligible AS MATERIALIZED (
     SELECT p.* FROM incoming p JOIN employees e ON e.id=p.id AND e.school_id=p.school_id JOIN schools s ON s.id=e.school_id AND s.active AND trim(s.name)=p.school_name
     WHERE e.archived_at IS NULL AND (${scope}::text IS NULL OR e.school_id=${scope}) AND md5(concat_ws(':',e.id,e.school_id,e.xmin::text))=p.version ORDER BY e.id FOR UPDATE OF e
    ), changed AS (
     UPDATE employees e SET name=p.name,nip=nullif(p.nip,''),gender=nullif(p.gender,''),birth_place=nullif(p.birth_place,''),birth_date=nullif(p.birth_date,'')::date,address=nullif(p.address,''),whatsapp=nullif(p.whatsapp,''),email=nullif(p.email,''),position=p.position,status=p.status
     FROM eligible p WHERE e.id=p.id AND (SELECT count(*) FROM eligible)=${proposed.length} RETURNING e.id
    ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'employees.excel.update',id::text FROM changed) SELECT id FROM changed`;
    if(result.length!==proposed.length)return error(c,'Data berubah saat diproses. Tidak ada perubahan disimpan. Ekspor ulang.',409);
    return c.json({ok:true,updated:result.length,unchanged});
   }catch(e:any){if(e?.code==='23505')return error(c,'Nomor induk sudah terdaftar. Tidak ada perubahan disimpan.',409);throw e}
  });
 }
}
