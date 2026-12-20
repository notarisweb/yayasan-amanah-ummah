import {z} from 'zod';
export const STAFF_IMPORT_MAX=500;
const field=z.string().trim().min(1).max(100);
export const staffImportRow=z.object({row:z.number().int().min(2).max(10000),name:field,position:field,status:z.enum(['aktif','nonaktif'])});
export const staffImportPayload=z.object({school_id:z.string().trim().min(1).max(80),rows:z.array(staffImportRow).min(1).max(STAFF_IMPORT_MAX),commit:z.boolean()});
export type StaffImportRow=z.infer<typeof staffImportRow>;
export type StaffPreviewRow=StaffImportRow&{state:'ready'|'duplicate'|'invalid';message:string};
const tidy=(s:unknown)=>typeof s==='string'?s.trim().replace(/\s+/gu,' '):'';
export const staffKey=(name:string,position:string)=>JSON.stringify([tidy(name).toLowerCase(),tidy(position).toLowerCase()]);
export function previewStaffRows(cells:unknown[][]):StaffPreviewRow[]{
 const header=cells[0]?.map(v=>tidy(v).replace(/^\uFEFF/,'').toLowerCase());
 if(!header||header.length<3||header[0]!=='nama'||header[1]!=='jabatan'||header[2]!=='status'||header.slice(3).some(Boolean))throw Error('Kolom template harus berurutan: Nama, Jabatan, Status. Gunakan template terbaru.');
 const results:StaffPreviewRow[]=[],seen=new Set<string>();
 for(let i=1;i<cells.length;i++){
  const c=cells[i]||[];if(c.every(v=>v===null||v===undefined||String(v).trim()===''))continue;
  if(results.length>=STAFF_IMPORT_MAX)throw Error('Maksimal 500 baris data per file. Bagi data menjadi beberapa file.');
  const name=tidy(c[0]),position=tidy(c[1]),status=tidy(c[2]).toLowerCase()||'aktif';
  const candidate={row:i+1,name,position,status:status as StaffImportRow['status']};
  const invalid=c.slice(3).some(v=>v!==null&&v!==undefined&&String(v).trim()!=='')?'Terdapat kolom tambahan.':!name||!position?'Nama dan jabatan wajib diisi.':name.length>100||position.length>100?'Nama dan jabatan maksimal 100 karakter.':!['aktif','nonaktif'].includes(status)?'Status harus aktif atau nonaktif.':'';
  const key=staffKey(name,position),duplicate=seen.has(key);if(!invalid)seen.add(key);
  results.push({...candidate,state:invalid?'invalid':duplicate?'duplicate':'ready',message:invalid||(duplicate?'Duplikat dalam file.':'Siap diperiksa.')});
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
