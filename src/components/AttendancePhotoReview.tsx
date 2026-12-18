import {useEffect,useState} from 'react';
type RequestRow={id:string;name:string;event_type:string;status:string;captured_at:string;photo_expires_at:string;photo_available:boolean;may_review:boolean;decision_reason?:string};
type Data={enabled:boolean;ready:boolean;requests:RequestRow[]};
async function invoke(path:string,body?:unknown){
 const r=await fetch('/api/admin/qr-attendance'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json();if(!r.ok)throw Error(d.error||'Permintaan gagal');return d;
}
export default function AttendancePhotoReview({school,day,isFoundation,onChanged}:{school:string;day:string;isFoundation:boolean;onChanged:()=>void}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[view,setView]=useState('');
 async function load(){setError('');try{setData(await invoke('/photos?school_id='+encodeURIComponent(school)+'&date='+encodeURIComponent(day)));}catch(e){setError(String(e));}}
 useEffect(()=>{setView('');setData(null);if(school&&day)void load();},[school,day]);
 async function action(path:string,body:unknown){setBusy(true);setError('');try{await invoke(path,body);await load();onChanged();}catch(e){setError(String(e));}finally{setBusy(false);}}
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
 return <section className="panel"><h2>Foto absensi karyawan</h2><p>Mode pemeriksaan oleh petugas, bukan pengenalan wajah otomatis. Foto disimpan secara privat selama 60 hari; pencatatan kehadiran tetap tersedia setelah foto dihapus.</p>
 {error&&<div className="notice" role="alert">{error}</div>}
 {!data?<p>Memuat status penyimpanan…</p>:<>
 <p className="notice">{data.ready?'Penyimpanan foto siap dikonfigurasi.':'R2 privat dan aturan penghapusan 60 hari belum dikonfirmasi; mode foto tidak dapat diaktifkan.'}</p>
 <p><strong>Mode foto:</strong> {data.enabled?'Aktif':'Nonaktif'}</p>
 {isFoundation&&<button className="button outline" disabled={busy||(!data.ready&&!data.enabled)} onClick={()=>{if(window.confirm(data.enabled?'Nonaktifkan syarat foto untuk unit ini?':'Aktifkan pemeriksaan selfie? Pastikan petugas siap memeriksa langsung, guru sudah diberi pemberitahuan privasi, dan APK baru terpasang.'))void action('/photo-policy',{school_id:school,enabled:!data.enabled})}}>{data.enabled?'Nonaktifkan':'Aktifkan pemeriksaan selfie'}</button>}
 <button className="button outline small" disabled={busy} onClick={()=>void load()}>Muat ulang daftar</button>
 <p className="muted">Setujui hanya setelah petugas memastikan identitas dan kehadiran langsung. Jangan menyetujui berdasarkan selfie saja; foto dapat dipalsukan. Permintaan hanya dapat diputuskan pada hari yang sama.</p>
 <div className="table-scroll"><table><thead><tr><th>Karyawan</th><th>Pengajuan</th><th>Status</th><th>Bukti</th><th>Keputusan</th></tr></thead><tbody>{data.requests.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.event_type==='check_in'?'Masuk':'Pulang'}<br/>{new Date(r.captured_at).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</td><td>{r.status==='approved'?'Disetujui petugas':r.status==='rejected'?'Ditolak':day===today?'Menunggu pemeriksaan':'Kedaluwarsa'}<br/>{r.decision_reason}</td><td>{r.photo_available?<button className="button outline small" onClick={()=>setView(view===r.id?'':r.id)}>{view===r.id?'Tutup':'Lihat foto'}</button>:'Dihapus / kedaluwarsa'}{view===r.id&&r.photo_available&&<img src={'/api/admin/qr-attendance/photo/'+r.id} alt="Foto bukti pengajuan absensi" style={{width:120,maxHeight:180,objectFit:'contain',display:'block'}}/>}</td><td>{r.status==='pending'&&r.may_review&&day===today&&<div className="row-actions">{[true,false].map(approve=><button key={String(approve)} className={'button small '+(approve?'primary':'outline')} disabled={busy||(approve&&(!r.photo_available||view!==r.id))} onClick={()=>{const reason=window.prompt(approve?'Konfirmasi identitas & kehadiran langsung. Masukkan catatan pemeriksaan:':'Alasan penolakan:');if(reason?.trim()&&reason.trim().length>=3)void action('/photo-decision',{id:r.id,approve,reason:reason.trim()})}}>{approve?'Setujui':'Tolak'}</button>)}</div>}</td></tr>)}</tbody></table></div>
 {!data.requests.length&&<p>Belum ada pengajuan pada tanggal ini.</p>}</>}
 </section>;
}
