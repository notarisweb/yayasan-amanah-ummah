import {useEffect,useRef,useState} from 'react';
import {UserRoundPlus,ShieldCheck,RefreshCw,Search,Copy,X,KeyRound,AlertCircle} from 'lucide-react';

type Role='foundation_admin'|'school_admin';
type School={id:string;name:string;active:boolean};
export type Administrator={
 user_id:string;name:string;email:string;role:Role;school_id:string|null;school_name:string|null;
 enabled:boolean;activated:boolean;invitation_expires_at:string|null;created_at:string;
};
type Draft={user_id?:string;name:string;email:string;role:Role;school_id:string;ack:boolean};
type LinkResult={name:string;email:string;activationUrl:string;expiresAt:string};
const blank=():Draft=>({name:'',email:'',role:'school_admin',school_id:'',ack:false});
const label=(role:Role)=>role==='foundation_admin'?'Admin Yayasan':'Admin Sekolah';
const time=(value:string|null)=>value?new Date(value).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'})+' WIB':'—';
export function administratorState(a:Administrator,now=Date.now()){
 return !a.enabled?'disabled':a.activated?'active':a.invitation_expires_at&&new Date(a.invitation_expires_at).getTime()>now?'pending':'expired';
}
const statusLabel={active:'Aktif',disabled:'Nonaktif',pending:'Menunggu aktivasi',expired:'Undangan kedaluwarsa'};
class ApiError extends Error{constructor(message:string,readonly status:number){super(message)}}
async function api(path='',body?:unknown){
 const response=await fetch('/api/admin/administrators'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({error:'Server tidak merespons.'}));
 if(!response.ok)throw new ApiError(data.error||'Permintaan gagal.',response.status);
 return data;
}
export default function AdministratorManagement({schools,currentUserId}:{schools:School[];currentUserId:string}){
 const [accounts,setAccounts]=useState<Administrator[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [draft,setDraft]=useState<Draft|null>(null),[result,setResult]=useState<LinkResult|null>(null),[copyHint,setCopyHint]=useState('');
 const editorRef=useRef<HTMLElement>(null),resultRef=useRef<HTMLElement>(null);
 const [confirm,setConfirm]=useState<{account:Administrator;action:'enable'|'disable'|'renew'}|null>(null);
 async function reload(){
  setLoading(true);
  try{const data=await api();setAccounts(data.accounts);return true}
  catch(e){if(e instanceof ApiError&&(e.status===401||e.status===403)){setAccounts([]);setDraft(null);setResult(null);setConfirm(null)}setError(e instanceof Error?e.message:'Gagal memuat administrator.');return false}
  finally{setLoading(false)}
 }
 useEffect(()=>{void reload()},[]);
 const editingId=draft?.user_id||(!draft?'':'new');
 useEffect(()=>{if(editingId)editorRef.current?.scrollIntoView({block:'start',behavior:'auto'})},[editingId]);
 useEffect(()=>{if(result)resultRef.current?.scrollIntoView({block:'start',behavior:'auto'})},[result]);
 function start(a?:Administrator){
  if(draft&&!window.confirm('Buang perubahan formulir yang belum disimpan?'))return;
  setError('');setNotice('');setResult(null);setCopyHint('');
  setDraft(a?{user_id:a.user_id,name:a.name,email:a.email,role:a.role,school_id:a.school_id||'',ack:false}:blank());
 }
 function change(p:Partial<Draft>){setDraft(old=>old?{...old,...p,ack:p.ack??false}:old)}
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!draft||busy)return;
  setBusy(true);setError('');setNotice('');setResult(null);setCopyHint('');
  const body={name:draft.name.trim(),role:draft.role,school_id:draft.role==='school_admin'?draft.school_id:null};
  try{
   if(draft.user_id){await api('/edit',{...body,user_id:draft.user_id});setNotice('Profil dan hak akses administrator berhasil diperbarui.')}
   else{const r=await api('/invite',{...body,email:draft.email.trim()});setResult({name:draft.name,email:draft.email,activationUrl:r.activationUrl,expiresAt:r.expiresAt});setNotice('Undangan administrator berhasil dibuat.')}
   setDraft(null);await reload();
  }catch(e){
   const existing=!draft.user_id&&e instanceof ApiError&&e.status===409?accounts.find(a=>a.email.toLowerCase()===draft.email.trim().toLowerCase()):undefined;
   if(existing&&existing.enabled&&!existing.activated){
    setDraft(null);
    setError('Email sudah terdaftar dan menunggu aktivasi. Gunakan Undang ulang untuk membuat tautan baru.');
    setConfirm({account:existing,action:'renew'});
   }else setError(e instanceof Error?e.message:'Tidak dapat menyimpan administrator.');
  }finally{setBusy(false)}
 }
 async function act(){
  if(!confirm||busy)return;const {account,action}=confirm;
  setBusy(true);setError('');setNotice('');setResult(null);setCopyHint('');setConfirm(null);setDraft(null);
  try{
   if(action==='renew'){const r=await api('/renew-invitation',{user_id:account.user_id});setResult({name:account.name,email:account.email,activationUrl:r.activationUrl,expiresAt:r.expiresAt});setNotice('Undangan baru dibuat; tautan lama tidak berlaku.')}
   else{await api('/status',{user_id:account.user_id,enabled:action==='enable'});setNotice(action==='enable'?'Akses administrator diaktifkan kembali.':'Akses administrator dinonaktifkan dan sesi login dicabut.')}
   await reload();
  }catch(e){setError(e instanceof Error?e.message:'Gagal mengubah administrator.')}finally{setBusy(false)}
 }
 async function copy(){
  if(!result)return;
  try{await navigator.clipboard.writeText(result.activationUrl);setCopyHint('Tautan disalin.')}
  catch{setCopyHint('Pilih tautan di bawah dan salin secara manual.')}
 }
 const activeSchools=schools.filter(s=>s.active);
 const visible=accounts.filter(a=>{
  const q=query.trim().toLowerCase();
  return (filter==='all'||administratorState(a)===filter)&&(!q||[a.name,a.email,a.school_name||'',label(a.role)].some(v=>v.toLowerCase().includes(q)));
 });
 return <div className="admin-accounts">
  <section className="panel"><div className="admin-accounts-heading"><div><h2>Manajemen administrator</h2><p>Kelola pengguna yang memiliki akses ke dashboard yayasan atau unit pendidikan.</p></div><button type="button" className="button primary" onClick={()=>start()} disabled={busy||!!draft}><UserRoundPlus size={18}/> Tambah administrator</button></div>
   <div className="admin-accounts-scopes"><div><ShieldCheck size={20}/><div><strong>Admin Yayasan</strong><p>Kelola seluruh unit dan hak akses administrator.</p></div></div><div><ShieldCheck size={20}/><div><strong>Admin Sekolah</strong><p>Akses data dan operasional satu unit; tidak dapat mengelola administrator.</p></div></div></div>
  </section>
  {notice&&<div className="notice" role="status">{notice}</div>}
  {error&&<div className="notice admin-account-error" role="alert"><AlertCircle size={18}/>{error}</div>}
  {result&&<section className="panel admin-invite-result" ref={resultRef} aria-label="Tautan undangan administrator">
   <div className="admin-accounts-heading"><div><h2><KeyRound size={19}/> Undangan siap dibagikan</h2><p>{result.name} · {result.email}</p></div><button type="button" className="button outline small" onClick={()=>{setResult(null);setCopyHint('');setNotice('Tautan ditutup. Jika diperlukan, pilih Undang ulang pada akun yang belum aktif.')}}><X size={16}/> Tutup</button></div>
   <p>Berlaku sampai {time(result.expiresAt)}. Tautan bersifat rahasia, hanya dapat digunakan satu kali, dan harus dikirim langsung kepada orang yang berhak.</p>
   <div className="admin-invite-copy"><input aria-label="Tautan aktivasi rahasia" value={result.activationUrl} readOnly onFocus={e=>e.currentTarget.select()}/><button type="button" className="button primary" onClick={copy}><Copy size={17}/> Salin tautan</button></div>
   {copyHint&&<p role="status">{copyHint}</p>}
   <p className="muted">Penerima membuka tautan untuk membuat kata sandi sendiri, kemudian masuk menggunakan emailnya melalui dashboard. Sistem tidak mengirim email otomatis.</p>
  </section>}
  {draft&&<section className="panel admin-account-editor" ref={editorRef}><div className="admin-accounts-heading"><div><h2>{draft.user_id?'Edit administrator':'Tambah administrator'}</h2><p>{draft.user_id?'Perubahan peran atau unit mencabut sesi pengguna.':'Akun dibuat dengan email baru dan tautan aktivasi sekali pakai.'}</p></div><button type="button" className="button outline small" disabled={busy} onClick={()=>setDraft(null)}><X size={17}/> Batal</button></div>
   <form className="fields" onSubmit={submit}>
    <div className="admin-account-fields">
     <label>Nama lengkap<input required maxLength={100} value={draft.name} onChange={e=>change({name:e.target.value})} disabled={busy} autoComplete="name"/></label>
     <label>Email administrator<input required type="email" maxLength={160} value={draft.email} onChange={e=>change({email:e.target.value})} disabled={busy||!!draft.user_id} autoComplete="email"/></label>
     <label>Hak akses<select value={draft.role} onChange={e=>change({role:e.target.value as Role,school_id:e.target.value==='foundation_admin'?'':draft.school_id})} disabled={busy}><option value="school_admin">Admin Sekolah</option><option value="foundation_admin">Admin Yayasan</option></select></label>
     {draft.role==='school_admin'&&<label>Unit pendidikan<select required value={draft.school_id} onChange={e=>change({school_id:e.target.value})} disabled={busy}><option value="">Pilih unit sekolah</option>{activeSchools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    </div>
    <div className="notice">{draft.role==='foundation_admin'?'Admin Yayasan dapat membuka semua unit, mengelola data dan membuat administrator lain. Berikan hanya kepada orang yang benar-benar berwenang.':'Admin Sekolah hanya memiliki akses ke unit pendidikan yang dipilih.'}</div>
    <label className="checkbox-line"><input type="checkbox" checked={draft.ack} disabled={busy} required onChange={e=>change({ack:e.target.checked})}/> Saya telah memastikan orang ini berhak atas akses yang dipilih.</label>
    <div className="row-actions"><button type="submit" className="button primary" disabled={busy||!draft.ack||(draft.role==='school_admin'&&!draft.school_id)}>{busy?'Menyimpan…':draft.user_id?'Simpan perubahan':'Buat undangan'}</button><button type="button" className="button outline" disabled={busy} onClick={()=>setDraft(null)}>Batal</button></div>
   </form>
  </section>}
  <section className="panel">
   <div className="admin-accounts-heading"><div><h2>Daftar administrator</h2><p>{accounts.length} akun terdaftar · {accounts.filter(a=>administratorState(a)==='active').length} aktif</p></div><button type="button" className="button outline small" disabled={loading||busy} onClick={()=>{setError('');void reload()}}><RefreshCw size={16}/> Muat ulang</button></div>
   <div className="admin-accounts-toolbar"><label className="search"><Search size={18}/><input aria-label="Cari administrator" placeholder="Cari nama, email, unit…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua</option>{Object.entries(statusLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
   <div className="table-scroll"><table className="admin-accounts-table"><thead><tr><th>Administrator</th><th>Hak akses / unit</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{visible.map(a=>{
    const own=a.user_id===currentUserId,state=administratorState(a);
    return <tr key={a.user_id}><td><strong>{a.name}</strong>{own&&<span className="admin-own-account">Akun Anda</span>}<small>{a.email}</small></td><td><strong>{label(a.role)}</strong><small>{a.role==='foundation_admin'?'Semua unit':a.school_name||a.school_id}</small></td><td><span className={'admin-account-status '+state}>{statusLabel[state]}</span>{state==='pending'&&<small>Sampai {time(a.invitation_expires_at)}</small>}</td><td>{own?<span className="muted">Terlindungi</span>:<div className="row-actions"><button type="button" className="button outline small" disabled={busy} onClick={()=>start(a)}>Edit</button>{a.enabled&&!a.activated&&<button type="button" className="button outline small" disabled={busy} onClick={()=>setConfirm({account:a,action:'renew'})}>Undang ulang</button>}<button type="button" className={'button outline small'+(a.enabled?' admin-account-danger':'')} disabled={busy} onClick={()=>setConfirm({account:a,action:a.enabled?'disable':'enable'})}>{a.enabled?'Nonaktifkan':'Aktifkan'}</button></div>}</td></tr>
   })}</tbody></table>{loading?<div className="empty">Memuat administrator…</div>:!visible.length&&<div className="empty">Tidak ada administrator yang sesuai.</div>}</div>
  </section>
  {confirm&&<div className="modal-backdrop" onClick={()=>!busy&&setConfirm(null)}><section className="modal admin-account-confirm" role="dialog" aria-modal="true" aria-labelledby="confirm-admin-title" onClick={e=>e.stopPropagation()}><div className="modal-heading"><h2 id="confirm-admin-title">{confirm.action==='renew'?'Buat undangan baru':confirm.action==='disable'?'Nonaktifkan administrator':'Aktifkan administrator'}</h2><button type="button" aria-label="Tutup" onClick={()=>setConfirm(null)}><X size={20}/></button></div><p><strong>{confirm.account.name}</strong> · {confirm.account.email}</p><p>{confirm.action==='renew'?'Tautan yang lama tidak akan berlaku. Bagikan tautan baru hanya kepada administrator yang berhak.':confirm.action==='disable'?'Akses ke dashboard akan langsung ditolak, sesi login dicabut, dan undangan lama dibatalkan.':'Hak akses yang tercantum pada akun ini akan berlaku kembali. Jika belum aktivasi, buat undangan baru.'}</p>{draft&&<p className="notice">Melanjutkan aksi ini akan membatalkan perubahan formulir yang belum disimpan.</p>}<div className="row-actions"><button type="button" className={'button primary'+(confirm.action==='disable'?' admin-account-danger-solid':'')} onClick={()=>void act()} disabled={busy}>{confirm.action==='renew'?'Buat tautan baru':confirm.action==='disable'?'Nonaktifkan akses':'Aktifkan akses'}</button><button type="button" className="button outline" onClick={()=>setConfirm(null)} disabled={busy}>Batal</button></div></section></div>}
 </div>
}
