import {z} from 'zod';
import {studentFields,studentSchema} from './studentImport';
import {staffFields,staffSchema} from './staffImport';
export type PeopleKind='students'|'employees';
export const UPDATE_MAX=500;
export const editableFields=(kind:PeopleKind):[string,string][]=>[['name','Nama'],...(kind==='students'?studentFields:staffFields.filter(([k])=>k!=='unit_school')).map(([k,v])=>[k,v] as [string,string])];
export function exportFields(kind:PeopleKind,archived=false):[string,string][]{
 const fields:[string,string][]=[['name','Nama'],...(kind==='students'?studentFields.map(([k,v])=>[k,v] as [string,string]):staffFields.map(([k,v])=>[k==='unit_school'?'school_name':k,v] as [string,string]))];
 if(kind==='students')fields.push(['school_name','Unit Sekolah']);
 if(archived)fields.push(['archived_at','Tanggal Arsip']);else fields.push(['id','ID Data (jangan diubah)'],['version','Kode Versi (jangan diubah)']);
 return fields;
}
const identity={row:z.number().int().min(2).max(100000),id:z.uuid().transform(v=>v.toLowerCase()),version:z.string().regex(/^[a-f0-9]{32}$/),school_name:z.string().trim().min(1).max(200),status:z.enum(['aktif','nonaktif'])};
export const studentUpdateSchema=studentSchema.extend(identity).strict();
export const employeeUpdateSchema=staffSchema.extend(identity).strict();
export const updatePayload=(kind:PeopleKind)=>z.object({commit:z.boolean(),rows:z.array(kind==='students'?studentUpdateSchema:employeeUpdateSchema).min(1).max(UPDATE_MAX)}).strict().superRefine((v,ctx)=>{
 const ids=new Set<string>(),lines=new Set<number>();for(const row of v.rows){if(ids.has(row.id)||lines.has(row.row)){ctx.addIssue({code:'custom',message:'ID atau nomor baris ganda.'});break}ids.add(row.id);lines.add(row.row)}
});
export type UpdateRow=Record<string,string|number>&{row:number;id:string;version:string;school_name:string;name:string};
export type UpdatePreview={row:number;name:string;state:'invalid'|'ready';message:string;data?:UpdateRow};
const digits=new Set(['nip','nis','nisn','whatsapp','guardian_phone','id','version']);
const header=(v:unknown)=>String(v??'').trim().replace(/^\uFEFF/,'').toLowerCase();
export function parseUpdateSheet(kind:PeopleKind,cells:unknown[][]):UpdatePreview[]{
 const fields=exportFields(kind),hs=cells[0]?.map(header);
 if(!hs||fields.some(([,v],i)=>hs[i]!==header(v))||hs.slice(fields.length).some(Boolean))throw Error('Gunakan file Ekspor Excel versi terbaru dengan kolom ID Data dan Kode Versi. Jangan ubah judul kolom.');
 const rows:UpdatePreview[]=[],ids=new Set<string>();
 for(let i=1;i<cells.length;i++){
  const cellsRow=cells[i]||[];
  if(cellsRow.every(v=>v===null||v===undefined||String(v).trim()===''))continue;
  if(rows.length>=UPDATE_MAX)throw Error('Maksimal 500 data per pembaruan. Bagi file menjadi beberapa file dengan judul kolom yang sama.');
  const raw:Record<string,string|number>={row:i+1};
  let invalid='';
  fields.forEach(([key,label],j)=>{
   const val=cellsRow[j];if(digits.has(key)&&typeof val==='number'){invalid=label+' harus berformat teks agar angka nol di depan tidak hilang.'}
   if(val instanceof Date){if(!['birth_date','enrolled_on'].includes(key)||Number.isNaN(+val))invalid=label+' tidak valid.';raw[key]=Number.isNaN(+val)?'':val.toISOString().slice(0,10)}
   else raw[key]=String(val??'').trim();
  });
  if(cellsRow.slice(fields.length).some(v=>v!=null&&String(v).trim()!==''))invalid='Terdapat kolom tambahan.';
  raw.gender=String(raw.gender).toUpperCase();if(raw.gender==='LAKI-LAKI')raw.gender='L';if(raw.gender==='PEREMPUAN')raw.gender='P';
  raw.status=String(raw.status).toLowerCase();raw.id=String(raw.id).toLowerCase();raw.version=String(raw.version).toLowerCase();
  const phone=kind==='students'?'guardian_phone':'whatsapp';raw[phone]=String(raw[phone]).replace(/[\s()-]/g,'');
  const parsed=(kind==='students'?studentUpdateSchema:employeeUpdateSchema).safeParse(raw);
  if(!parsed.success||invalid){rows.push({row:i+1,name:String(raw.name),state:'invalid',message:invalid||parsed.error?.issues[0]?.message||'Data tidak valid.'});continue}
  if(ids.has(parsed.data.id)){rows.push({row:i+1,name:parsed.data.name,state:'invalid',message:'ID Data muncul lebih dari satu kali.'});continue}
  ids.add(parsed.data.id);rows.push({row:i+1,name:parsed.data.name,state:'ready',message:'Siap diperiksa.',data:parsed.data as UpdateRow});
 }
 if(!rows.length)throw Error('File tidak berisi data.');return rows;
}
export function changedFields(kind:PeopleKind,next:Record<string,unknown>,current:Record<string,unknown>){
 return editableFields(kind).filter(([key])=>String(next[key]??'')!==String(current[key]??'')).map(([key,label])=>({key,label,before:String(current[key]??''),after:String(next[key]??'')}));
}
