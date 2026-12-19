import {useState} from 'react';
import {HeartHandshake,QrCode,ExternalLink,Save} from 'lucide-react';
import {donationCampaignSettingsSchema,donationPaymentSettingsSchema,readSettings,type SiteSettings} from '../lib/settings';
import {donationReady,rupiah} from '../lib/donations';
import DonationSettings from './DonationSettings';

type Section='campaigns'|'payment';
const pickPayment=(s:SiteSettings)=>({donation_enabled:s.donation_enabled,donation_qris_url:s.donation_qris_url,donation_admin_whatsapp:s.donation_admin_whatsapp});
export default function DonationAdmin({initial,onSaved}:{initial:unknown;onSaved:(settings:SiteSettings)=>void}){
 const [values,setValues]=useState(()=>readSettings(initial));
 const [section,setSection]=useState<Section>('campaigns'),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [saved,setSaved]=useState(()=>readSettings(initial));
 const active=saved.donation_campaigns.filter(c=>c.active).length;
 const changed=section==='campaigns'?JSON.stringify(values.donation_campaigns)!==JSON.stringify(saved.donation_campaigns):JSON.stringify(pickPayment(values))!==JSON.stringify(pickPayment(saved));
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setNotice('');
  const result=section==='campaigns'?donationCampaignSettingsSchema.safeParse({donation_campaigns:values.donation_campaigns}):donationPaymentSettingsSchema.safeParse(pickPayment(values));
  if(!result.success){setNotice(section==='campaigns'?'Lengkapi judul, kategori, deskripsi, target dan URL gambar yang valid pada setiap program.':'Periksa kembali QRIS dan tautan WhatsApp admin.');return}
  setBusy(true);
  try{
   const r=await fetch('/api/admin/donations/'+section,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(result.data)});
   const d=await r.json();if(!r.ok||!d.settings)throw Error(d.error||'Gagal menyimpan donasi.');
   const next=readSettings(d.settings);
   setSaved(next);
   setValues(old=>section==='campaigns'?{...old,donation_campaigns:next.donation_campaigns}:{...old,...pickPayment(next)});
   onSaved(next);setNotice(section==='campaigns'?'Program donasi berhasil dipublikasikan.':'Pengaturan pembayaran berhasil disimpan.');
  }catch(err){setNotice(err instanceof Error?err.message:'Gagal menyimpan donasi.')}
  finally{setBusy(false)}
 }
 return <div className="donation-admin">
  <div className="donation-admin-stats" aria-label="Ringkasan donasi">
   <div className="panel donation-admin-stat"><span>Program aktif</span><strong>{active}</strong><small>{saved.donation_campaigns.length-active} program ditutup</small></div>
   <div className="panel donation-admin-stat"><span>Total dana tercatat</span><strong>{rupiah(saved.donation_campaigns.reduce((sum,c)=>sum+c.raised,0))}</strong><small>Berdasarkan input admin</small></div>
   <div className="panel donation-admin-stat"><span>Pembayaran QRIS</span><strong className={donationReady(saved)?'payment-on':''}>{donationReady(saved)?'Aktif':'Belum aktif'}</strong><small>{donationReady(saved)?'Siap menerima donasi':'Menunggu verifikasi QRIS & WhatsApp'}</small></div>
  </div>
  <div className="panel donation-admin-panel">
   <div className="donation-admin-navigation"><div className="donation-admin-switch" role="group" aria-label="Pengelolaan donasi">
    <button type="button" aria-pressed={section==='campaigns'} disabled={busy} onClick={()=>{setSection('campaigns');setNotice('')}}><HeartHandshake size={18}/> Program Donasi</button>
    <button type="button" aria-pressed={section==='payment'} disabled={busy} onClick={()=>{setSection('payment');setNotice('')}}><QrCode size={18}/> QRIS & WhatsApp</button>
   </div><a className="button outline small" href="/donasi/" target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> Lihat halaman donasi</a></div>
   <form className="fields" onSubmit={save}>
    <fieldset className="donation-admin-fields" disabled={busy}><DonationSettings values={values} section={section} onChange={patch=>setValues(old=>({...old,...(typeof patch==='function'?patch(old):patch)}))}/></fieldset>
    <div className="settings-actions"><small>{changed?'Perubahan belum disimpan.':'Tidak ada perubahan baru.'}</small><button type="submit" className="button primary" disabled={busy||!changed}><Save size={17}/>{busy?'Menyimpan…':section==='campaigns'?'Simpan dan publikasikan':'Simpan pengaturan'}</button></div>
    {notice&&<div className="notice" role="status">{notice}</div>}
   </form>
  </div>
 </div>
}
