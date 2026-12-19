import {useState} from 'react';
import {HeartHandshake,Plus,QrCode} from 'lucide-react';
import type {SiteSettings} from '../lib/settings';
import {donationReady,type Campaign} from '../lib/donations';
import {mediaId} from '../lib/mediaProtocol';
import MediaUploader from './MediaUploader';

export default function DonationSettings({values,onChange}:{values:SiteSettings;onChange:(v:Partial<SiteSettings>)=>void}){
 const [expanded,setExpanded]=useState('');
 const update=(id:string,change:Partial<Campaign>)=>onChange({donation_campaigns:values.donation_campaigns.map(c=>c.id===id?{...c,...change}:c)});
 const add=()=>{const id='program-'+crypto.randomUUID().slice(0,12);onChange({donation_campaigns:[...values.donation_campaigns,{id,title:'Program baru',category:'Sosial',summary:'Deskripsi program',image:'',goal:1000000,raised:0,active:false,source:''}]});setExpanded(id)};
 const qr=mediaId(values.donation_qris_url);
 return <fieldset className="settings-group"><legend><HeartHandshake size={18} style={{verticalAlign:'middle',marginRight:6}}/>Donasi &amp; QRIS</legend>
  <div className="settings-grid"><label className="wide">WhatsApp admin donasi (https://wa.me/62...)<input type="url" value={values.donation_admin_whatsapp} onChange={e=>onChange({donation_admin_whatsapp:e.target.value,donation_enabled:false})} placeholder="https://wa.me/62..."/></label>
  <div className="wide"><strong><QrCode size={17} style={{verticalAlign:'middle'}}/> QRIS resmi yayasan</strong>
   <MediaUploader purpose="brand" preserveOriginal school={()=>null} onUploaded={r=>{if(r.url)onChange({donation_qris_url:r.url,donation_enabled:false})}}/>
   {qr&&<div style={{display:'flex',alignItems:'center',gap:12}}><img src={'/api/admin/media/'+qr} alt="QRIS yang akan dipublikasikan" style={{width:180,maxWidth:'45%',height:'auto',background:'#fff'}}/><button className="button secondary" type="button" onClick={()=>onChange({donation_qris_url:'',donation_enabled:false})}>Lepas QRIS</button></div>}
   <label style={{display:'flex',gap:8,alignItems:'flex-start',marginTop:12}}><input type="checkbox" style={{width:'auto'}} checked={values.donation_enabled} disabled={!values.donation_qris_url||!values.donation_admin_whatsapp} onChange={e=>onChange({donation_enabled:e.target.checked})}/> Aktifkan pembayaran setelah memastikan QRIS resmi dapat dipindai, nama merchant benar, dan nomor WhatsApp admin sudah diverifikasi.</label>
   <p className="editor-hint">{donationReady(values)?'Pembayaran aktif setelah disimpan.':'Pembayaran QRIS belum aktif.'}</p>
  </div></div>
  <div className="editor-title" style={{marginTop:24}}><h3>Kampanye donasi</h3><button className="button secondary small" type="button" disabled={values.donation_campaigns.length>=12} onClick={add}><Plus size={16}/> Tambah kampanye</button></div>
  {values.donation_campaigns.map(c=><div key={c.id} className="editor-section" style={{marginTop:10}}><button type="button" className="button secondary" style={{width:'100%',justifyContent:'space-between',textAlign:'left'}} onClick={()=>setExpanded(v=>v===c.id?'':c.id)} aria-expanded={expanded===c.id}><span>{c.title}</span><span>{c.active?'Aktif':'Ditutup'} {expanded===c.id?'−':'+'}</span></button>
   {expanded===c.id&&<div className="settings-grid" style={{marginTop:12}}><label className="wide">Judul<input value={c.title} maxLength={160} required onChange={e=>update(c.id,{title:e.target.value})}/></label><label>Kategori<input value={c.category} maxLength={40} required onChange={e=>update(c.id,{category:e.target.value})}/></label><label>Status<select value={c.active?'open':'closed'} onChange={e=>update(c.id,{active:e.target.value==='open'})}><option value="open">Aktif</option><option value="closed">Ditutup</option></select></label><label className="wide">Deskripsi<textarea value={c.summary} maxLength={360} required onChange={e=>update(c.id,{summary:e.target.value})}/></label><label>Target (Rp)<input type="number" min="1" step="1" value={c.goal} required onChange={e=>update(c.id,{goal:Number(e.target.value)})}/></label><label>Dana tercatat (Rp)<input type="number" min="0" step="1" value={c.raised} required onChange={e=>update(c.id,{raised:Number(e.target.value)})}/></label><label className="wide">URL gambar kampanye<input value={c.image} onChange={e=>update(c.id,{image:e.target.value})}/></label><div className="wide"><MediaUploader purpose="brand" school={()=>null} onUploaded={r=>{if(r.url)update(c.id,{image:r.url})}}/></div><label className="wide">Tautan sumber (opsional)<input type="url" value={c.source} onChange={e=>update(c.id,{source:e.target.value})}/></label><button type="button" className="button secondary" onClick={()=>{if(confirm('Hapus kartu kampanye dari katalog? Dana yang sudah tercatat di luar katalog tidak berubah.'))onChange({donation_campaigns:values.donation_campaigns.filter(v=>v.id!==c.id)})}}>Hapus kartu</button></div>}
  </div>)}
  <p className="editor-hint">Perbarui dana tercatat setelah admin memverifikasi transaksi. Angka tidak bertambah dari klik konfirmasi WhatsApp.</p>
 </fieldset>
}
