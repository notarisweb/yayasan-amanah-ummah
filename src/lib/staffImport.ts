import {z} from 'zod';
export const STAFF_IMPORT_MAX=500;
export const staffFields=[
 ['nip','NIP'],['gender','Jenis Kelamin'],['birth_place','Tempat Lahir'],['birth_date','Tanggal Lahir'],['address','Alamat'],['whatsapp','Nomor WhatsApp'],['email','Email'],['position','Jabatan'],['unit_school','Unit Sekolah'],['status','Status']
] as const;
export const staffHeaders=['Nama',...staffFields.map(x=>x[1])];
const field=z.string().trim().min(1).max(100);
const isoDate=z.string().refine(v=>v===''||/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v,'Gunakan tanggal YYYY-MM-DD.');
export const staffSchema=z.object({
 name:field,position:field,nip:z.string().trim().max(40).regex(/^[A-Za-z0-9./_-]*$/,'NIP tidak valid.').default(''),
 gender:z.enum(['','L','P']).default(''),birth_place:z.string().trim().max(100).default(''),
 birth_date:isoDate.refine(v=>!v||v<=new Date().toISOString().slice(0,10),'Tanggal lahir tidak boleh di masa depan.').default(''),
 address:z.string().trim().max(500).default(''),
 whatsapp:z.string().trim().regex(/^(?:(?:\+62|62|0)\d{7,14})?$/,'Nomor WhatsApp harus diawali 0, 62 atau +62.').default(''),
 email:z.union([z.literal(''),z.email().max(254)]).default(''),
 status:z.enum(['aktif','nonaktif']).default('aktif')
});
export type StaffData=z.infer<typeof staffSchema>;
export const staffImportRow=staffSchema.extend({row:z.number().int().min(2).max(10000),unit_school:z.string().trim().max(100).default('')});
export const staffImportPayload=z.object({school_id:z.string().trim().min(1).max(80),rows:z.array(staffImportRow).min(1).max(STAFF_IMPORT_MAX),commit:z.boolean()});
export type StaffImportRow=z.infer<typeof staffImportRow>;
export type StaffPreviewRow=StaffImportRow&{state:'ready'|'duplicate'|'invalid';message:string};
export const tidyStaff=(s:unknown)=>typeof s==='string'?s.trim().replace(/\s+/gu,' '):'';
export const staffKey=(name:string,position:string)=>JSON.stringify([tidyStaff(name).toLowerCase(),tidyStaff(position).toLowerCase()]);
export function sameStaffIdentity(a:StaffData,b:StaffData){const x=a.nip.toLowerCase(),y=b.nip.toLowerCase();if(x&&y)return x===y;return staffKey(a.name,a.position)===staffKey(b.name,b.position)}
export function normalizeStaffUnit(value:string){return tidyStaff(value).toLowerCase()}
export function previewStaffRows(cells:unknown[][]):StaffPreviewRow[]{
 const header=cells[0]?.map(v=>tidyStaff(v).replace(/^\uFEFF/,'').toLowerCase());
 const legacy=['Nama','Jabatan','Status'];
 const matches=(headers:string[])=>header&&headers.every((h,i)=>header[i]===h.toLowerCase())&&!header.slice(headers.length).some(Boolean);
 const old=matches(legacy);
 if(!old&&!matches(staffHeaders))throw Error('Judul kolom tidak sesuai. Gunakan template Guru & Karyawan terbaru.');
 const results:StaffPreviewRow[]=[],seen:StaffData[]=[];
 for(let i=1;i<cells.length;i++){
  const c=cells[i]||[];if(c.every(v=>v===null||v===undefined||String(v).trim()===''))continue;
  if(results.length>=STAFF_IMPORT_MAX)throw Error('Maksimal 500 baris data per file. Bagi data menjadi beberapa file.');
  const val=(index:number)=>{const v=c[index];return v instanceof Date?v.toISOString().slice(0,10):typeof v==='number'?String(v):tidyStaff(v)};
  const raw:Record<string,string>={name:val(0)};
  if(old){raw.position=val(1);raw.status=val(2)}else staffFields.forEach(([key],j)=>raw[key]=val(j+1));
  raw.status=(raw.status||'').toLowerCase()||'aktif';raw.gender=(raw.gender||'').toUpperCase();
  if(raw.gender==='LAKI-LAKI')raw.gender='L';if(raw.gender==='PEREMPUAN')raw.gender='P';
  raw.whatsapp=(raw.whatsapp||'').replace(/[\s()-]/g,'');
  const parsed=staffImportRow.safeParse({...raw,row:i+1});
  const extra=c.slice(old?legacy.length:staffHeaders.length).some(v=>v!==null&&v!==undefined&&String(v).trim()!=='');
  const precision=!old&&typeof c[1]==='number'&&(!Number.isSafeInteger(c[1])||String(c[1]).length>15);
  if(!parsed.success||extra||precision){results.push({...raw,row:i+1,state:'invalid',message:extra?'Terdapat kolom tambahan.':precision?'NIP panjang harus berformat teks agar tidak berubah.':parsed.error?.issues.map(x=>x.message).join(' ')||'Data tidak valid.'} as StaffPreviewRow);continue}
  const row=parsed.data,duplicate=seen.some(x=>sameStaffIdentity(x,row));if(!duplicate)seen.push(row);
  results.push({...row,state:duplicate?'duplicate':'ready',message:duplicate?'Duplikat dalam file.':'Siap diperiksa.'});
 }
 if(!results.length)throw Error('File belum berisi data guru atau karyawan.');return results;
}
// RFC 4180 quotes, Excel separators (comma or semicolon), BOM and CRLF.
export function parseStaffCsv(input:string):string[][]{
 const text=input.replace(/^\uFEFF/,'');const first=text.split(/\r?\n/,1)[0];const sep=first.includes(';')&&!first.includes(',')?';':',';
 const rows:string[][]=[];let row:string[]=[],value='',quoted=false,closed=false;
 const cell=()=>{row.push(value);value='';closed=false;};
 const line=()=>{cell();rows.push(row);row=[];if(rows.length>10000)throw Error('File memiliki terlalu banyak baris.');};
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=ch;continue;}
  if(ch===sep){cell();continue;}if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;line();continue;}
  if(closed)throw Error('Format CSV tidak valid setelah tanda kutip.');if(ch==='"'){if(value)throw Error('Tanda kutip CSV tidak valid.');quoted=true;}else value+=ch;
 }if(quoted)throw Error('Tanda kutip CSV belum ditutup.');if(value||row.length||closed)line();return rows;
}
