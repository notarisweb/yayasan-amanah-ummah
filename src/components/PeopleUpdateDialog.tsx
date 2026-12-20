import {useRef,useState} from 'react';
import {FileSpreadsheet,X,Upload,CheckCircle2} from 'lucide-react';
import {parseUpdateSheet,type PeopleKind,type UpdateRow,type UpdatePreview} from '../lib/peopleUpdate';
type Change={key:string;label:string;before:string;after:string};
type ServerRow={row:number;name:string;state:'changed'|'unchanged'|'invalid';message:string;changes:Change[]};
type Verified={rows:ServerRow[];changed:number;unchanged:number;invalid:number};
export default function PeopleUpdateDialog({kind,onClose,onSaved}:{kind:PeopleKind;onClose:()=>void;onSaved:(updated:number,unchanged:number)=>void}){
 const path='/api/admin/people/'+kind+'/update-excel';
 const [rows,setRows]=useState<UpdatePreview[]>([]),[verified,setVerified]=useState<Verified|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[filename,setFilename]=useState(''),[onlyChanges,setOnlyChanges]=useState(true);
 const lock=useRef(false),data=useRef<UpdateRow[]>([]);
 const invalid=rows.filter(r=>r.state==='invalid').length;
 async function read(file?:File){
  if(lock.current)return;setRows([]);setVerified(null);setNotice('');data.current=[];setFilename(file?.name||'');if(!file)return;
  if(!/\.xlsx$/i.test(file.name)||file.size>2*1024*1024){setNotice('Pilih file Excel .xlsx maksimal 2 MB.');return}
  setBusy(true);lock.current=true;
  try{
   const {readSheet}=await import('read-excel-file/browser'),cells=await readSheet(file,1);
   const parsed=parseUpdateSheet(kind,cells);setRows(parsed);
   data.current=parsed.flatMap(r=>r.data?[r.data]:[]);if(parsed.some(r=>r.state==='invalid'))setNotice('Perbaiki baris yang tidak valid pada file Excel dan unggah kembali.');
  }catch(e){setNotice(e instanceof Error?e.message:'File Excel tidak dapat dibaca.')}finally{setBusy(false);lock.current=false}
 }
 async function check(commit:boolean){
  if(lock.current||!data.current.length||invalid||(commit&&(!verified||verified.invalid>0||!verified.changed)))return;
  setBusy(true);lock.current=true;setNotice('');
  try{
   const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rows:data.current,commit})});
   const result=await response.json().catch(()=>null);
   if(!response.ok||!result)throw Error(result?.error||'Server tidak merespons.');
   if(commit){onSaved(result.updated,result.unchanged);return}
   setVerified(result);if(result.invalid)setNotice('Tidak ada data yang akan disimpan selama masih ada baris bermasalah.');
  }catch(e){setVerified(null);setNotice(e instanceof Error?e.message:'Pembaruan gagal.')}finally{setBusy(false);lock.current=false}
 }
 const review=verified?verified.rows.filter(r=>!onlyChanges||r.state!=='unchanged'):rows;
 return <div className="modal-backdrop" onClick={()=>{if(!busy)onClose()}}><section className="modal staff-import-modal" role="dialog" aria-modal="true" aria-labelledby="people-update-title" onClick={e=>e.stopPropagation()}>
 <div className="modal-heading"><h2 id="people-update-title"><FileSpreadsheet size={24}/> Update Massal via Excel</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Tutup"><X size={21}/></button></div>
 <p>Gunakan hasil Ekspor Excel terbaru, edit biodata, lalu unggah kembali. Jangan ubah ID Data, Kode Versi, Unit Sekolah, atau judul kolom. Maksimal 500 data per file. Kolom opsional yang dikosongkan akan menghapus nilai sebelumnya.</p>
 <label>Unggah file Excel<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={e=>void read(e.target.files?.[0])}/></label>
 {filename&&<p className="muted">{filename}</p>}
 {rows.length>0&&<><div className="staff-import-summary"><span><strong>{verified?.changed??rows.length-invalid}</strong>{verified?'Akan diperbarui':'Siap diperiksa'}</span><span><strong>{verified?.unchanged??0}</strong>Tidak berubah</span><span><strong>{verified?.invalid??invalid}</strong>Bermasalah</span></div>
 {verified&&<label className="staff-confirm"><input type="checkbox" checked={onlyChanges} onChange={e=>setOnlyChanges(e.target.checked)}/> Tampilkan hanya perubahan dan masalah</label>}
 <div className="table-scroll staff-preview"><table><thead><tr><th>Baris</th><th>Nama</th><th>Status</th><th>Rincian</th></tr></thead><tbody>{review.map(r=><tr key={r.row}><td>{r.row}</td><td>{r.name||'—'}</td><td><span className={'staff-state '+(r.state==='invalid'?'bad':r.state==='unchanged'?'inactive':'good')}>{r.state==='invalid'?'Bermasalah':r.state==='unchanged'?'Tetap':r.state==='changed'?'Berubah':'Siap'}</span></td><td>{'changes' in r&&r.changes.length?<ul className="people-change-list">{r.changes.map(ch=><li key={ch.key}><strong>{ch.label}:</strong> <span>{ch.before||'—'}</span> → <span>{ch.after||'—'}</span></li>)}</ul>:r.message}</td></tr>)}</tbody></table>{!review.length&&<p className="empty">Tidak ada perubahan.</p>}</div></>}
 {notice&&<p className="notice" role="alert">{notice}</p>}
 {verified&&!verified.changed&&!verified.invalid&&<p className="notice"><CheckCircle2 size={17}/> Semua data sama. Tidak ada yang perlu diperbarui.</p>}
 <div className="staff-actions staff-import-footer"><button className="button outline" type="button" disabled={busy} onClick={onClose}>Tutup</button>{!verified?<button className="button primary" type="button" disabled={busy||!rows.length||!!invalid} onClick={()=>void check(false)}><Upload size={16}/>{busy?'Memeriksa…':'Periksa perubahan'}</button>:<button className="button primary" type="button" disabled={busy||!!verified.invalid||!verified.changed} onClick={()=>void check(true)}>{busy?'Menyimpan…':'Simpan '+verified.changed+' perubahan'}</button>}</div>
 </section></div>
}
