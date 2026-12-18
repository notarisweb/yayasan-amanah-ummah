import {useEffect,useState} from 'react';
import {CalendarDays,RefreshCw,CheckCircle2,XCircle} from 'lucide-react';
type Row=Record<string,any>;
const statuses:Record<string,string>={pending:'Menunggu tinjauan',approved:'Disetujui',rejected:'Ditolak',all:'Semua'};
const kinds:Record<string,string>={izin:'Izin',sakit:'Sakit',cuti:'Cuti'};
async function call(path:string,body?:unknown,signal?:AbortSignal){
 const response=await fetch('/api/admin/leave-requests'+path,body===undefined?{signal}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const result=await response.json().catch(()=>({error:'Layanan tidak tersedia.'}));
 if(!response.ok)throw Error(result.error||'Gagal memproses permohonan.');return result;
}
export default function LeaveRequests({schools,member}:{schools:Row[];member:Row}){
 const [school,setSchool]=useState(member.school_id||schools[0]?.id||''),[status,setStatus]=useState('pending'),[requests,setRequests]=useState<Row[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[revision,setRevision]=useState(0);
 const [review,setReview]=useState<{request:Row;decision:'approved'|'rejected'}|null>(null),[note,setNote]=useState('');
 useEffect(()=>{
  if(!school){setLoading(false);return}
  const ctrl=new AbortController();setLoading(true);setRequests([]);setReview(null);
  call('?school_id='+encodeURIComponent(school)+'&status='+status,undefined,ctrl.signal).then(d=>{if(!ctrl.signal.aborted)setRequests(d.requests||[])}).catch(e=>{if(!ctrl.signal.aborted)setMessage(e.message)}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false)});
  return ()=>ctrl.abort();
 },[school,status,revision]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!review||busy)return;setBusy(true);setMessage('');
  try{await call('/review',{id:review.request.id,status:review.decision,note});setReview(null);setMessage('Keputusan tersimpan. Pemohon dapat melihat status terbaru di aplikasi.');setRevision(n=>n+1)}
  catch(e){setMessage(e instanceof Error?e.message:'Keputusan belum tersimpan.')}finally{setBusy(false)}
 }
 const startReview=(r:Row,decision:'approved'|'rejected')=>{setReview({request:r,decision});setNote('');setMessage('')};
 return <div className="ops">
  <div className="panel"><div className="table-toolbar"><div><h2><CalendarDays size={20}/> Perizinan online</h2><p>Tinjau permohonan izin siswa, guru, dan karyawan. Keputusan tidak mengubah absensi otomatis.</p></div><button className="button outline small" disabled={loading||busy} onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/> Muat ulang</button></div>
   <div className="fields ops-form"><label>Unit pendidikan<select disabled={busy} value={school} onChange={e=>{setSchool(e.target.value);setMessage('')}}><option value="" disabled>Pilih unit</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Status<select disabled={busy} value={status} onChange={e=>{setStatus(e.target.value);setMessage('')}}>{Object.entries(statuses).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label></div>
   {message&&<p className="notice" role="status">{message}</p>}
  </div>
  {review&&<form className="panel fields" onSubmit={submit}><h2>{review.decision==='approved'?'Setujui':'Tolak'} permohonan</h2><p>{review.request.subject_name} · {kinds[review.request.kind]} · {review.request.starts_on} sampai {review.request.ends_on}</p><label>{review.decision==='rejected'?'Alasan penolakan (wajib)':'Catatan untuk pemohon (opsional)'}<textarea maxLength={300} rows={3} required={review.decision==='rejected'} value={note} onChange={e=>setNote(e.target.value)} disabled={busy}/></label><div className="row-actions"><button className="button primary" disabled={busy}>{busy?'Menyimpan…':'Simpan keputusan'}</button><button type="button" className="button outline" onClick={()=>setReview(null)} disabled={busy}>Batal</button></div></form>}
  <div className="panel"><h2>Daftar permohonan</h2>{loading?<p>Memuat data…</p>:requests.length===0?<p className="empty">Belum ada permohonan sesuai pilihan.</p>:<div className="table-scroll"><table><thead><tr><th>Nama / pemohon</th><th>Jenis dan tanggal</th><th>Catatan</th><th>Status</th><th>Tindakan</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td><strong>{r.subject_name}</strong><br/><small>{r.is_student?'Siswa':'Guru/karyawan'} · {r.requester_name}</small></td><td>{kinds[r.kind]}<br/>{r.starts_on} – {r.ends_on}</td><td>{r.note||'—'}{r.review_note&&<p className="muted">Keputusan: {r.review_note}</p>}</td><td>{statuses[r.status]||r.status}</td><td>{r.status==='pending'?<div className="row-actions"><button className="button outline small" disabled={busy} onClick={()=>startReview(r,'approved')}><CheckCircle2 size={14}/> Setujui</button><button className="button outline small" disabled={busy} onClick={()=>startReview(r,'rejected')}><XCircle size={14}/> Tolak</button></div>:'—'}</td></tr>)}</tbody></table></div>}</div>
 </div>
}
