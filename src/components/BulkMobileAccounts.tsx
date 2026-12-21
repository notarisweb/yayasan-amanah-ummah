import {useEffect,useMemo,useRef,useState} from 'react';
import {ClipboardCheck,Download,Users,Copy,RefreshCw} from 'lucide-react';
import {buildInvitationCandidates,invitationCsv,MAX_BULK_INVITATIONS,type InvitationSource,type InvitationRole,type InvitationCandidate,type InvitationResult} from '../lib/mobileInvitations';
type School={id:string;name:string;active?:boolean};
const roles:Record<InvitationRole,string>={parent:'Wali murid',teacher:'Guru',staff:'Karyawan'};
const normalize=(s:string)=>s.trim().toLocaleLowerCase('id');
async function request(path:string,body?:unknown,signal?:AbortSignal){
 const response=await fetch('/api/admin/'+path,{cache:'no-store',signal,...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const json=await response.json().catch(()=>({error:'Server tidak merespons.'}));
 if(!response.ok)throw Error(json.error||'Permintaan gagal');
 return json;
}
export default function BulkMobileAccounts({schools,onBusy,onChanged,disabled=false,onOpenRoster}:{schools:School[];onBusy:(busy:boolean)=>void;onChanged:()=>Promise<void>;disabled?:boolean;onOpenRoster?:(kind:'students'|'employees')=>void}){
 const [mode,setMode]=useState<'single'|'bulk'>('single');
 const [role,setRole]=useState<InvitationRole>('teacher'),[school,setSchool]=useState(''),[query,setQuery]=useState(''),[showIssues,setShowIssues]=useState(false);
 const [rows,setRows]=useState<InvitationSource[]>([]),[selected,setSelected]=useState<Set<string>>(new Set()),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[info,setInfo]=useState('');
 const [results,setResults]=useState<InvitationResult[]>([]),[progress,setProgress]=useState({done:0,total:0});
 const active=useRef(true),req=useRef<AbortController|null>(null),inFlight=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;req.current?.abort()}},[]);
 useEffect(()=>{if(!busy&&!results.some(r=>r.activationUrl))return;const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect)},[busy,results]);
 const candidates=useMemo(()=>buildInvitationCandidates(rows,role),[rows,role]);
 const visible=useMemo(()=>candidates.filter(c=>(showIssues||!c.reason)&&(!query||normalize([c.name,c.email,...c.people.map(p=>[p.name,p.school_name,p.detail||''].join(' '))].join(' ')).includes(normalize(query)))),[candidates,showIssues,query]);
 const ready=candidates.filter(c=>!c.reason).length,issues=candidates.length-ready;
 const chosen=candidates.filter(c=>!c.reason&&selected.has(c.key));
 const selectedUser=mode==='single'?candidates.find(c=>selected.has(c.key)):undefined;
 const successful=results.filter(r=>r.activationUrl),failed=results.filter(r=>r.error);
 const locked=busy||disabled;
 function clearPreview(){req.current?.abort();setRows([]);setSelected(new Set());setLoaded(false);setLoading(false);setInfo('')}
 async function loadPreview(currentRole=role,currentSchool=school){
  req.current?.abort();const controller=new AbortController();req.current=controller;setLoading(true);setLoaded(false);setSelected(new Set());setInfo('');setRows([]);
  try{
   const params=new URLSearchParams({role:currentRole});if(currentSchool)params.set('school_id',currentSchool);
   const data=await request('mobile-invitation-candidates?'+params.toString(),undefined,controller.signal);
   if(!controller.signal.aborted&&active.current){setRows(data.rows||[]);setLoaded(true)}
  }catch(e){if(!controller.signal.aborted&&active.current)setInfo(e instanceof Error?e.message:'Gagal memuat calon pengguna')}
  finally{if(!controller.signal.aborted&&active.current)setLoading(false)}
 }
 useEffect(()=>{void loadPreview(role,school)},[role,school]);
 function toggle(candidate:InvitationCandidate){
  setSelected(prev=>{const next=new Set(prev);if(next.has(candidate.key))next.delete(candidate.key);else if(next.size<MAX_BULK_INVITATIONS)next.add(candidate.key);return next})
 }
 function pickVisible(){
  setSelected(prev=>{const next=new Set(prev);for(const c of visible){if(!c.reason&&next.size<MAX_BULK_INVITATIONS)next.add(c.key)}return next})
 }
 async function create(){
  if(inFlight.current||locked||!chosen.length||chosen.length>(mode==='single'?1:MAX_BULK_INVITATIONS))return;
  if(!window.confirm('Buat '+chosen.length+' undangan '+roles[role]+'? Pastikan semua email dan hubungan data sudah diperiksa. Tautan bersifat rahasia, berlaku 24 jam.'))return;
  inFlight.current=true;setBusy(true);onBusy(true);setInfo('');setProgress({done:0,total:chosen.length});
  let done=0;
  try{
   // Use the same authenticated, validated single-invitation endpoint; keep every result.
   for(const candidate of chosen){
    if(!active.current)break;
    const {name,email,role,employee_id,student_ids}=candidate;
    let result:InvitationResult;
    try{
     const response=await request('mobile-accounts',{name,email,role,employee_id,student_ids});
     if(typeof response.activationUrl!=='string'||!response.activationUrl)throw Error('Tautan aktivasi tidak diterima. Periksa status akun sebelum mencoba ulang.');
     result={name,email,role,activationUrl:response.activationUrl,expiresAt:response.expiresAt};
    }catch(e){result={name,email,role,error:e instanceof Error?e.message:'Undangan gagal'}}
    done++;
    if(active.current){
     setResults(prev=>[...prev,result]);setProgress({done,total:chosen.length});
     setSelected(prev=>{const next=new Set(prev);next.delete(candidate.key);return next});
     if(result.activationUrl)setRows(prev=>prev.map(r=>candidate.people.some(p=>p.id===r.id)?{...r,existing:true}:r));
    }
   }
   if(active.current){setInfo(mode==='single'?'Proses undangan selesai. Salin tautan aktivasi jika berhasil.':'Batch selesai. Simpan tautan aktivasi yang berhasil; periksa kegagalan sebelum mengulangi.');await onChanged()}
  }finally{inFlight.current=false;if(active.current)setBusy(false);onBusy(false)}
 }
 function download(){
  const objectUrl=URL.createObjectURL(new Blob([invitationCsv(results)],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download='undangan-amanah-smart-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
 }
 return <div className="panel">
  <h2><Users size={20}/> Buat akun aplikasi</h2>
  <div className="tabs account-mode-tabs"><button type="button" className={mode==='single'?'active':''} disabled={locked} onClick={()=>{setMode('single');setSelected(new Set())}}>Satu pengguna</button><button type="button" className={mode==='bulk'?'active':''} disabled={locked} onClick={()=>{setMode('bulk');setSelected(new Set())}}>Banyak pengguna</button></div>
  <p>Pilih peran, unit sekolah, lalu pengguna. Nama dan email diambil dari database.</p>
  <div className="fields ops-form">
   <label>Peran akun<select value={role} disabled={locked} onChange={e=>{setRole(e.target.value as InvitationRole);setQuery('');clearPreview()}}>{Object.entries(roles).map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>
   <label>Unit pendidikan<select value={school} disabled={locked} onChange={e=>{setSchool(e.target.value);setQuery('');clearPreview()}}><option value="">Semua unit pendidikan</option>{schools.filter(s=>s.active!==false).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <button type="button" className="button primary" disabled={locked||loading} onClick={()=>void loadPreview()}><RefreshCw size={16}/> {loading?'Memuat…':'Muat ulang data'}</button>
  </div>
  {role==='parent'?<p className="muted">Nama dan email wali diambil dari data siswa. Pilih semua unit untuk menghubungkan saudara kandung.</p>:<p className="muted">Pilih pengguna sesuai peran {roles[role].toLowerCase()}. Email harus sudah diisi di Data Guru &amp; Karyawan.</p>}
  {loaded&&mode==='single'&&<>
   <div className="fields ops-form">
    <label className="wide">Cari pengguna<input value={query} disabled={locked} onChange={e=>setQuery(e.target.value)} placeholder={role==='parent'?'Nama siswa atau wali murid…':'Nama guru atau karyawan…'}/></label>
    <label className="wide">{role==='parent'?'Pilih wali berdasarkan siswa':role==='teacher'?'Pilih guru':'Pilih karyawan'}<select value={selectedUser?.key||''} disabled={locked||!candidates.length} onChange={e=>{const key=e.target.value;setSelected(key?new Set([key]):new Set())}}><option value="">Pilih pengguna dari database</option>{candidates.filter(c=>!query||c.key===selectedUser?.key||normalize([c.name,c.email,...c.people.map(p=>[p.name,p.school_name,p.detail||''].join(' '))].join(' ')).includes(normalize(query))).map(c=><option key={c.key} value={c.key}>{c.name||c.people[0].name} — {role==='parent'?c.people.map(p=>p.name+' / '+p.school_name).join(', '):c.people[0].school_name+' / '+(c.people[0].detail||'')} {c.reason?' — Perlu diperiksa':' — Siap'}</option>)}</select></label>
    {selectedUser&&<><label>Nama pengguna (otomatis)<input readOnly value={selectedUser.name}/></label><label>Email (otomatis)<input readOnly value={selectedUser.email} placeholder="Email belum diisi"/></label>{role==='parent'&&<div className="wide"><strong>Anak yang terhubung:</strong>{selectedUser.people.map(p=><div key={p.id}>{p.name} · {p.detail||'—'} · {p.school_name}</div>)}</div>}</>}
    {selectedUser&&<div className={'account-ready wide '+(selectedUser.reason?'is-blocked':'is-ready')} role="status"><strong>{selectedUser.reason?'Belum dapat diundang':'Siap dibuatkan akun'}</strong>{selectedUser.reason&&<span>{selectedUser.reason}</span>}{selectedUser.reason&&onOpenRoster&&!selectedUser.people.some(p=>p.existing)&&<button type="button" className="button outline small" disabled={locked} onClick={()=>{if(!results.some(r=>r.activationUrl)||window.confirm('Simpan dahulu tautan aktivasi. Tinggalkan halaman?'))onOpenRoster(role==='parent'?'students':'employees')}}>Lengkapi data {role==='parent'?'siswa':'guru/karyawan'}</button>}{selectedUser.people.some(p=>p.existing)&&<span>Lihat tab Daftar akun untuk memeriksa akses akun yang sudah ada.</span>}</div>}
    <button type="button" className="button primary" disabled={locked||!selectedUser||!!selectedUser.reason} onClick={()=>void create()}><ClipboardCheck size={16}/> Buat undangan</button>
   </div>
   {!ready&&<p className="notice">Belum ada pengguna yang siap. Pilih nama untuk melihat penyebabnya.</p>}
   {issues>0&&<p className="muted">{issues} calon pengguna belum siap. Pilih nama untuk melihat alasannya, atau gunakan tab Banyak pengguna.</p>}
  </>}
  {loaded&&mode==='bulk'&&<>
   <div className="table-toolbar"><strong>{ready} siap · {issues} perlu diperiksa</strong><label>Cari<input value={query} disabled={locked} onChange={e=>setQuery(e.target.value)} placeholder="Nama, email, kelas, unit…"/></label><label><input type="checkbox" checked={showIssues} disabled={locked} onChange={e=>setShowIssues(e.target.checked)}/> Tampilkan yang perlu diperiksa</label></div>
   <div className="row-actions"><button type="button" className="button outline small" disabled={locked||chosen.length>=MAX_BULK_INVITATIONS||!visible.some(c=>!c.reason&&!selected.has(c.key))} onClick={pickVisible}>Pilih yang siap (maks. {MAX_BULK_INVITATIONS})</button><button type="button" className="button outline small" disabled={locked||!chosen.length} onClick={()=>setSelected(new Set())}>Kosongkan pilihan</button><strong>{chosen.length} dipilih</strong></div>
   <div className="table-scroll" style={{maxHeight:440,overflow:'auto'}}><table><thead><tr><th>Pilih</th><th>Pengguna &amp; email</th><th>{role==='parent'?'Anak terhubung':'Jabatan / unit'}</th><th>Status</th></tr></thead><tbody>{visible.map(c=><tr key={c.key}><td><input type="checkbox" aria-label={'Pilih '+(c.name||c.email||c.people[0].name)} checked={selected.has(c.key)} disabled={locked||!!c.reason||(!selected.has(c.key)&&chosen.length>=MAX_BULK_INVITATIONS)} onChange={()=>toggle(c)}/></td><td>{c.name||'Nama wali belum diisi'}<br/><small>{c.email||'Email belum diisi'}</small></td><td>{c.people.map(p=><div key={p.id}>{role==='parent'?p.name+' · ':''}{p.detail||'—'} · {p.school_name}</div>)}</td><td>{c.reason||'Siap diundang'}</td></tr>)}</tbody></table>{!visible.length&&<p className="empty">Tidak ada calon pengguna yang cocok.</p>}</div>
   <button type="button" className="button primary" disabled={locked||!chosen.length} onClick={()=>void create()}><ClipboardCheck size={16}/> Buat {chosen.length} undangan terpilih</button>
  </>}
  {busy&&<p role="status" className="notice">Memproses {progress.done} dari {progress.total}. Jangan tutup atau pindah halaman sebelum selesai.</p>}
  {info&&<p className="notice" role="status">{info}</p>}
  {results.length>0&&<div className="panel" style={{marginTop:16}}>
   <h3>Hasil undangan · {successful.length} berhasil / {failed.length} gagal</h3>
   <p className="notice">Tautan aktivasi bersifat rahasia, sekali pakai, berlaku 24 jam. Unduh CSV sebelum meninggalkan halaman. Bagikan setiap tautan hanya kepada pemilik akun; jangan bagikan file CSV kepada publik. Tidak ada pengiriman otomatis.</p>
   <div className="row-actions"><button type="button" className="button primary small" disabled={!successful.length} onClick={download}><Download size={16}/> Unduh tautan aktivasi (CSV)</button><button type="button" className="button outline small" disabled={busy} onClick={()=>{if(window.confirm('Hapus hasil dari layar? Tautan yang belum disimpan tidak dapat dilihat lagi.'))setResults([])}}>Bersihkan hasil</button></div>
   <div className="table-scroll"><table><thead><tr><th>Nama / email</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{results.map((r,i)=><tr key={i}><td>{r.name}<br/><small>{r.email} · {roles[r.role]}</small></td><td>{r.error||'Undangan dibuat'}</td><td>{r.activationUrl&&<button type="button" className="button outline small" onClick={()=>navigator.clipboard.writeText(r.activationUrl!).then(()=>setInfo('Tautan disalin.')).catch(()=>setInfo('Gunakan file CSV untuk menyalin tautan.'))}><Copy size={16}/> Salin tautan</button>}</td></tr>)}</tbody></table></div>
  </div>}
 </div>
}

