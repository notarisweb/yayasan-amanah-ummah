import {z} from 'zod';
export const STUDENT_IMPORT_MAX=500;
export const studentFields=[
 ['nis','NIS'],['nisn','NISN'],['class_name','Kelas'],['gender','Jenis Kelamin'],['birth_place','Tempat Lahir'],['birth_date','Tanggal Lahir'],['address','Alamat'],['guardian_name','Nama Wali Murid'],['guardian_phone','No HP Wali Murid'],['guardian_relation','Hubungan Wali'],['guardian_email','Email Wali'],['enrolled_on','Tanggal Masuk'],['status','Status']
] as const;
export const studentHeaders=['Nama',...studentFields.map(x=>x[1])];
const clean=(v:unknown)=>typeof v==='string'?v.trim().replace(/\s+/gu,' '):'';
const isoDate=z.string().refine(v=>v===''||/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v,'Gunakan tanggal YYYY-MM-DD.');
export const studentSchema=z.object({
 name:z.string().trim().min(1,'Nama wajib diisi.').max(100),
 nis:z.string().trim().max(40).regex(/^[A-Za-z0-9./_-]*$/,'NIS tidak valid.').default(''),
 nisn:z.string().trim().regex(/^(?:\d{10})?$/,'NISN harus 10 digit.').default(''),
 class_name:z.string().trim().min(1,'Kelas wajib diisi.').max(100),
 gender:z.enum(['','L','P']).default(''),birth_place:z.string().trim().max(100).default(''),
 birth_date:isoDate.refine(v=>!v||v<=new Date().toISOString().slice(0,10),'Tanggal lahir tidak boleh di masa depan.').default(''),
 address:z.string().trim().max(500).default(''),
 guardian_name:z.string().trim().max(100).default(''),
 guardian_phone:z.string().trim().regex(/^(?:(?:\+62|62|0)\d{7,14})?$/,'Nomor HP wali harus diawali 0, 62 atau +62.').default(''),
 guardian_relation:z.string().trim().max(50).default(''),
 guardian_email:z.union([z.literal(''),z.email().max(254)]).default(''),
 enrolled_on:isoDate.default(''),status:z.enum(['aktif','nonaktif']).default('aktif')
});
export type StudentData=z.infer<typeof studentSchema>;
export const studentRowSchema=studentSchema.extend({row:z.number().int().min(2).max(10000)});
export const studentImportPayload=z.object({school_id:z.string().trim().min(1).max(80),rows:z.array(studentRowSchema).min(1).max(STUDENT_IMPORT_MAX),commit:z.boolean()});
export type StudentRow=z.infer<typeof studentRowSchema>;
export type StudentPreview=StudentRow&{state:'ready'|'duplicate'|'invalid';message:string};
export function studentKeys(r:StudentData):string[]{
 const list=[r.nis&&'nis:'+clean(r.nis).toLowerCase(),r.nisn&&'nisn:'+r.nisn, 'bio:'+JSON.stringify([clean(r.name).toLowerCase(),clean(r.class_name).toLowerCase(),r.birth_date])];
 return list.filter(Boolean) as string[];
}
export function previewStudentRows(cells:unknown[][]):StudentPreview[]{
 const hs=cells[0]?.map(v=>clean(v).replace(/^\uFEFF/,'').toLowerCase());if(!hs||studentHeaders.some((h,i)=>hs[i]!==h.toLowerCase())||hs.slice(studentHeaders.length).some(Boolean))throw Error('Judul kolom tidak sesuai. Gunakan template Data Siswa terbaru.');
 const list:StudentPreview[]=[],seen=new Set<string>();
 for(let i=1;i<cells.length;i++){
  const c=cells[i]||[];if(c.every(v=>v===null||v===undefined||String(v).trim()===''))continue;
  if(list.length>=STUDENT_IMPORT_MAX)throw Error('Maksimal 500 siswa per file.');
  const val=(index:number)=>{const v=c[index];return v instanceof Date?v.toISOString().slice(0,10):typeof v==='number'?String(v):clean(v)};
  const raw:Record<string,string>={name:val(0)};studentFields.forEach(([key],index)=>raw[key]=val(index+1));
  raw.status=raw.status.toLowerCase()||'aktif';raw.gender=raw.gender.toUpperCase();if(raw.gender==='LAKI-LAKI')raw.gender='L';if(raw.gender==='PEREMPUAN')raw.gender='P';
  raw.guardian_phone=raw.guardian_phone.replace(/[\s()-]/g,'');
  const parsed=studentRowSchema.safeParse({...raw,row:i+1});const extra=c.slice(studentHeaders.length).some(v=>v!==null&&v!==undefined&&String(v).trim()!=='');
  if(!parsed.success||extra){list.push({...raw,row:i+1,state:'invalid',message:extra?'Terdapat kolom tambahan.':parsed.error?.issues.map(x=>x.message).join(' ')||'Data tidak valid.'} as StudentPreview);continue}
  const keys=studentKeys(parsed.data),dup=keys.some(k=>seen.has(k));if(!dup)keys.forEach(k=>seen.add(k));
  list.push({...parsed.data,state:dup?'duplicate':'ready',message:dup?'Duplikat dalam file.':'Siap diperiksa.'});
 }
 if(!list.length)throw Error('File belum berisi data siswa.');return list;
}
