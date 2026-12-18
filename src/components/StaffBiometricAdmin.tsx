import {useEffect,useState} from 'react';
type Device={employee_id:string;name:string;position:string;account_active:boolean;device_id:string|null;status:'pending'|'active'|null;requested_at:string|null;reviewed_at:string|null;may_review:boolean};
type Status={enabled:boolean;qr_enabled:boolean;devices:Device[]};
async function request(path:string,body?:unknown){
 const r=await fetch('/api/admin/biometric'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json();if(!r.ok)throw Error(d.error||'Permintaan gagal.');return d;
}
export default function StaffBiometricAdmin({school,isFoundation}:{school:string;isFoundation:boolean}){
 const [data,setData]=useState<Status|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setBusy(true);try{setData(await request('?school_id='+encodeURIComponent(school)));}catch(e){setMessage(String(e));setData(null);}finally{setBusy(false);}}
 useEffect(()=>{setData(null);setMessage('');void load();},[school]);
 async function save(path:string,body:unknown){setBusy(true);setMessage('');try{await request(path,body);setMessage('Perubahan tersimpan.');await load();}catch(e){setMessage(String(e));}finally{setBusy(false);}}
 const eligible=data?.devices.filter(d=>d.account_active)??[],active=eligible.filter(d=>d.status==='active').length;
 return <section className="panel"><h2>Biometrik HP guru dan karyawan</h2><p>Wajah atau sidik jari diverifikasi oleh Android. Yayasan tidak menerima atau menyimpan foto maupun template biometrik.</p>
 {message&&<div role="status" className="notice">{message}</div>}
 {!data?<p>{busy?'Memuat perangkat…':'Status belum tersedia.'}</p>:<>
 <div className="table-toolbar"><p><strong>Kebijakan biometrik:</strong> {data.enabled?'Aktif':'Nonaktif'} · {active}/{eligible.length} perangkat akun aktif disetujui</p><button className="button outline small" disabled={busy} onClick={()=>void load()}>Muat ulang</button></div>
 {isFoundation&&<button className="button primary" disabled={busy||(!data.enabled&&(!data.qr_enabled||!active))} onClick={()=>{if(window.confirm(data.enabled?'Nonaktifkan syarat biometrik unit? Absensi QR + GPS biasa kembali tersedia.':'Aktifkan biometrik unit? Pastikan guru telah mendaftarkan HP, APK terbaru terpasang, dan ada petugas untuk kasus perangkat tidak kompatibel. APK lama tidak dapat absen mandiri.'))void save('/policy',{school_id:school,enabled:!data.enabled});}}>{data.enabled?'Nonaktifkan biometrik':'Aktifkan biometrik unit'}</button>}
 <p className="muted">Setujui perangkat hanya ketika karyawan hadir langsung, HP menggunakan APK resmi, dan kode pasangan ditampilkan di aplikasi. Kode berlaku hingga 24 jam. Satu akun hanya memiliki satu perangkat pending atau aktif. Cabut perangkat lama jika HP hilang, diganti, atau biometrik berubah. Verifikasi perangkat tidak sama dengan pengenalan wajah terhadap database yayasan.</p>
 <div className="table-scroll"><table><thead><tr><th>Karyawan</th><th>Akun aplikasi</th><th>Perangkat</th><th>Aksi</th></tr></thead><tbody>{data.devices.map(d=><tr key={d.employee_id}><td>{d.name}<br/>{d.position}</td><td>{d.account_active?'Aktif':'Belum tersedia'}</td><td>{d.status==='active'?'Disetujui':d.status==='pending'?'Menunggu verifikasi':'Belum terdaftar'}</td><td>{d.device_id&&d.may_review&&<div className="row-actions">
 {d.status==='pending'&&<button className="button primary small" disabled={busy} onClick={()=>{const code=window.prompt('Periksa identitas karyawan secara langsung dan masukkan 12 karakter kode dari HP resminya:')?.trim().toUpperCase().replace(/[ -]/g,'');if(code)void save('/device',{id:d.device_id,approve:true,code});}}>Setujui perangkat</button>}
 <button className="button outline small" disabled={busy} onClick={()=>{if(window.confirm('Cabut perangkat ini? Karyawan harus mendaftarkan HP kembali.'))void save('/device',{id:d.device_id,approve:false});}}>Cabut</button></div>}</td></tr>)}</tbody></table></div>
 {!data.devices.length&&<p>Belum ada karyawan aktif.</p>}</>}
 </section>;
}
