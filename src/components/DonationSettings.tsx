import {useState} from 'react';
import {Plus,QrCode,ChevronDown,Image as ImageIcon} from 'lucide-react';
import type {SiteSettings} from '../lib/settings';
import {donationReady,rupiah,type Campaign} from '../lib/donations';
import {mediaId} from '../lib/mediaProtocol';
import MediaUploader from './MediaUploader';

export default function DonationSettings({values,onChange,section,savedIds,totals}:{values:SiteSettings;onChange:(v:Partial<SiteSettings>|((old:SiteSettings)=>Partial<SiteSettings>))=>void;section:'campaigns'|'payment';savedIds:string[];totals:Record<string,number>}){
 const [expanded,setExpanded]=useState('');
 const update=(id:string,change:Partial<Campaign>)=>onChange(old=>({donation_campaigns:old.donation_campaigns.map(c=>c.id===id?{...c,...change}:c)}));
 const add=()=>{const id='program-'+crypto.randomUUID().slice(0,12);onChange(old=>({donation_campaigns:[{id,title:'',category:'Sosial',summary:'',image:'',goal:1000000,raised:0,active:true,source:''},...old.donation_campaigns]}));setExpanded(id)};
 const qr=mediaId(values.donation_qris_url);
 if(section==='payment')return <fieldset className="settings-group"><legend><QrCode size={18} style={{verticalAlign:'middle',marginRight:6}}/>Pengaturan pembayaran</legend>
  <div className="settings-grid"><label className="wide">WhatsApp admin donasi (https://wa.me/62...)<input type="url" value={values.donation_admin_whatsapp} onChange={e=>onChange({donation_admin_whatsapp:e.target.value,donation_enabled:false})} placeholder="https://wa.me/62..."/></label>
  <div className="wide"><strong><QrCode size={17} style={{verticalAlign:'middle'}}/> QRIS resmi yayasan</strong>
   <MediaUploader purpose="brand" preserveOriginal school={()=>null} onUploaded={r=>{if(r.url)onChange({donation_qris_url:r.url,donation_enabled:false})}}/>
   {qr&&<div style={{display:'flex',alignItems:'center',gap:12}}><img src={'/api/admin/media/'+qr} alt="QRIS yang akan dipublikasikan" style={{width:180,maxWidth:'45%',height:'auto',background:'#fff'}}/><button className="button secondary" type="button" onClick={()=>onChange({donation_qris_url:'',donation_enabled:false})}>Lepas QRIS</button></div>}
   <label style={{display:'flex',gap:8,alignItems:'flex-start',marginTop:12}}><input type="checkbox" style={{width:'auto'}} checked={values.donation_enabled} disabled={!values.donation_qris_url||!values.donation_admin_whatsapp} onChange={e=>onChange({donation_enabled:e.target.checked})}/> Aktifkan pembayaran setelah memastikan QRIS resmi dapat dipindai, nama merchant benar, dan nomor WhatsApp admin sudah diverifikasi.</label>
   <p className="editor-hint">{donationReady(values)?'Pembayaran aktif setelah disimpan.':'Pembayaran QRIS belum aktif.'}</p>
  </div></div>
 </fieldset>;
 return <div className="donation-admin-campaigns">
  <div className="donation-admin-toolbar"><h2>Program Donasi</h2><button className="button primary small" type="button" disabled={values.donation_campaigns.length>=60} onClick={add}><Plus size={17}/> Tambah Program</button></div>
  {values.donation_campaigns.length===0&&<p className="empty">Belum ada program donasi.</p>}
  {values.donation_campaigns.length>=60&&<p className="editor-hint">Maksimal 60 program dalam katalog.</p>}
  {values.donation_campaigns.map(c=><div key={c.id} className="editor-section" style={{marginTop:10}}><button type="button" className="donation-admin-program" onClick={()=>setExpanded(v=>v===c.id?'':c.id)} aria-expanded={expanded===c.id}><span className="donation-admin-thumb">{c.image&&(/^https:\/\//i.test(c.image)||mediaId(c.image))?<img src={mediaId(c.image)?'/api/admin/media/'+mediaId(c.image):c.image} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<ImageIcon size={24}/>}</span><span className="donation-admin-program-name"><strong>{c.title||'Program baru'}</strong><small>{c.category||'Kategori'} · {rupiah(c.raised+(totals[c.id]||0))} / {rupiah(c.goal)}</small></span><span className={'publication-badge '+(c.active?'published':'draft')}>{c.active?'Aktif':'Ditutup'}</span><ChevronDown size={18} className={expanded===c.id?'donation-admin-chevron open':'donation-admin-chevron'}/></button>
   {expanded===c.id&&<div className="settings-grid" style={{marginTop:12}}><label className="wide">Judul<input value={c.title} maxLength={160} required onChange={e=>update(c.id,{title:e.target.value})}/></label><label>Kategori<input value={c.category} maxLength={40} required onChange={e=>update(c.id,{category:e.target.value})}/></label><label>Status<select value={c.active?'open':'closed'} onChange={e=>update(c.id,{active:e.target.value==='open'})}><option value="open">Aktif</option><option value="closed">Ditutup</option></select></label><label className="wide">Deskripsi<textarea value={c.summary} maxLength={360} required onChange={e=>update(c.id,{summary:e.target.value})}/></label><label>Target (Rp)<input type="number" min="1" step="1" value={c.goal} required onChange={e=>update(c.id,{goal:Number(e.target.value)})}/></label><label>Saldo awal (Rp)<input type="number" value={c.raised} readOnly/></label><label>Dana terverifikasi (Rp)<input value={totals[c.id]||0} readOnly/></label><label className="wide">URL gambar kampanye<input value={c.image} onChange={e=>update(c.id,{image:e.target.value})}/></label><div className="wide"><MediaUploader purpose="brand" school={()=>null} onUploaded={r=>{if(r.url)update(c.id,{image:r.url})}}/></div><label className="wide">Tautan sumber (opsional)<input type="url" value={c.source} onChange={e=>update(c.id,{source:e.target.value})}/></label>{!savedIds.includes(c.id)&&<button type="button" className="button secondary" onClick={()=>onChange(old=>({donation_campaigns:old.donation_campaigns.filter(v=>v.id!==c.id)}))}>Hapus draf</button>}</div>}
  </div>)}
  <p className="editor-hint">Dana terverifikasi diperbarui melalui menu Verifikasi. Program yang sudah disimpan dapat ditutup tanpa menghapus riwayat.</p>
 </div>
}
