import {useEffect,useState} from 'react';
export default function ActivateAdmin(){
 const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(false);
 useEffect(()=>{const value=new URLSearchParams(window.location.hash.slice(1)).get('token');if(value&&/^[a-f0-9]{64}$/.test(value)){setToken(value);history.replaceState(null,'',window.location.pathname)}},[]);
 async function activate(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setMessage('');
  const form=new FormData(e.currentTarget),password=String(form.get('password')||'');
  if(password!==form.get('confirm')){setMessage('Konfirmasi kata sandi tidak sama.');return}
  setBusy(true);
  try{
   const r=await fetch('/api/activate-admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password})});
   const d=await r.json().catch(()=>({error:'Server tidak merespons.'}));
   if(!r.ok)throw Error(d.error||'Aktivasi gagal.');
   setToken('');setDone(true);setMessage('');
  }catch(err){setMessage(err instanceof Error?err.message:'Aktivasi gagal.')}finally{setBusy(false)}
 }
 return <div className="login-layout"><div className="login-visual"><span className="brand"><span className="brand-mark">AU</span><strong>Amanah Ummah</strong></span><h1>Aktivasi akun.</h1><p>Pengguna resmi yayasan dapat menyiapkan akses pribadi melalui undangan sekali pakai.</p><a href="/admin/">← Kembali ke portal</a></div><div className="login-form"><div className="panel"><span className="eyebrow">AKSES RESMI</span>{done?<><h2>Akun berhasil diaktifkan</h2><p>Kata sandi telah disimpan. Silakan masuk melalui dashboard (administrator) atau aplikasi Amanah Smart (wali murid, guru, dan karyawan) menggunakan email dan kata sandi baru Anda.</p><a className="button primary" href="/admin/">Masuk ke dashboard</a></>:<><h2>Buat kata sandi</h2><p>Tautan aktivasi berlaku sekali. Jangan bagikan kode kepada orang lain.</p><form className="fields" onSubmit={activate}><label>Kode aktivasi<input type="password" value={token} onChange={e=>setToken(e.target.value.trim())} autoComplete="off" minLength={64} maxLength={64} required/></label><label>Kata sandi baru<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label><label>Konfirmasi kata sandi<input type="password" name="confirm" autoComplete="new-password" minLength={12} maxLength={128} required/></label><p className="muted">Minimal 12 karakter. Gunakan kata sandi yang unik.</p><button className="button primary" disabled={busy}>{busy?'Mengaktifkan…':'Aktifkan akun'}</button></form>{message&&<p role="status" className="notice">{message}</p>}</>}</div></div></div>
}
