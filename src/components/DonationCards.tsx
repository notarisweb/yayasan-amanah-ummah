import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowUpRight,HeartHandshake,X,MessageCircle,QrCode,ShieldCheck} from 'lucide-react';
import {useSiteSettings} from '../lib/useSiteSettings';
import {type Campaign,donationReady,donorSchema,confirmationUrl,presets,rupiah} from '../lib/donations';
import type {NotificationStatus} from '../lib/fonnte';
import '../styles/donation.css';

function CampaignCard({campaign:c,open}:{campaign:Campaign;open:()=>void}){
 const [broken,setBroken]=useState(false);
 useEffect(()=>setBroken(false),[c.image]);
 const progress=Math.max(0,Math.min(100,c.raised/c.goal*100));
 return <article className="donation-card">
  <button type="button" className="donation-card-action" aria-label={(c.active?'Donasi untuk ':'Lihat arsip ')+c.title} onClick={open}>
   <div className="donation-card-media">{c.image&&!broken?<img src={c.image} alt={c.title} loading="lazy" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>:<div className="donation-image-fallback"><HeartHandshake size={48}/><span>{c.category}</span></div>}<span className={'donation-tag '+(!c.active?'ended':'')}>{c.active?c.category:'Berakhir'}</span></div>
   <div className="donation-card-copy"><h3>{c.title}</h3><p>{c.summary}</p>
    <div className="donation-progress"><span style={{width:progress+'%'}}/></div>
    <div className="donation-amount-row"><div><small>Dana tercatat</small><strong>{rupiah(c.raised)}</strong></div><div><small>Target</small><strong>{rupiah(c.goal)}</strong></div></div>
    <div className={'donation-card-cta '+(!c.active?'ended':'')}>{c.active?'Donasi Sekarang':'Lihat program'} <ArrowRight size={18}/></div>
   </div>
  </button>
 </article>
}

export default function DonationCards({home=false}:{home?:boolean}){
 const settings=useSiteSettings(),[campaignId,setCampaignId]=useState(''),[filter,setFilter]=useState('all');
 const [amount,setAmount]=useState('50000'),[name,setName]=useState(''),[phone,setPhone]=useState(''),[step,setStep]=useState<'form'|'pay'>('form'),[error,setError]=useState(''),[qrisLoaded,setQrisLoaded]=useState(false),[qrisFailed,setQrisFailed]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),requestKey=useRef(''),inFlight=useRef(false);
 const [confirmation,setConfirmation]=useState<NotificationStatus|null>(null);
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<{reference:string;qris_url:string;admin_whatsapp:string}|null>(null);
 const campaign=settings.donation_campaigns.find(c=>c.id===campaignId);
 const ready=donationReady(settings),donor={name,phone,amount:Number(amount)};
 const paymentSettings=receipt?{donation_enabled:true,donation_qris_url:receipt.qris_url,donation_admin_whatsapp:receipt.admin_whatsapp}:null;
 const link=campaign&&paymentSettings&&step==='pay'&&qrisLoaded&&!qrisFailed?confirmationUrl(paymentSettings,campaign,donor,receipt!.reference):null;
 const ordered=[...settings.donation_campaigns].sort((a,b)=>Number(b.active)-Number(a.active));
 const visible=home?ordered.slice(0,3):ordered.filter(c=>filter==='all'||(filter==='active'?c.active:!c.active));
 function open(c:Campaign){if(inFlight.current)return;requestKey.current=crypto.randomUUID();setConsent(false);setReceipt(null);setConfirmation(null);setCampaignId(c.id);setStep('form');setName('');setPhone('');setAmount('50000');setError('');setQrisLoaded(false);setQrisFailed(false)}
 function close(){if(inFlight.current)return;dialog.current?.close();setReceipt(null);setConfirmation(null);setConsent(false);setCampaignId('');setName('');setPhone('');setStep('form');setError('')}
 useEffect(()=>{if(campaignId&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[campaignId]);
 useEffect(()=>{setQrisLoaded(false);setQrisFailed(false)},[settings.donation_qris_url,step]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(inFlight.current)return;setError('');
  if(!campaign?.active||!ready){setError('Pembayaran QRIS belum tersedia.');return}
  const parsed=donorSchema.safeParse(donor);
  if(!parsed.success||!consent){setError('Periksa nama, nomor WhatsApp, nominal dan persetujuan pencatatan.');return}
  inFlight.current=true;setBusy(true);
  try{
   const r=await fetch('/api/public/donations/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...parsed.data,campaign_id:campaign.id,request_key:requestKey.current,consent:true})});
   const d=await r.json();
   if(!r.ok)throw Error(d.error||'Pencatatan donasi gagal.');
   if(!/^AU-[0-9A-F]{16}$/.test(d.reference)||!donationReady({donation_enabled:true,donation_qris_url:d.qris_url,donation_admin_whatsapp:d.admin_whatsapp}))throw Error('Informasi pembayaran tidak valid.');
   setReceipt(d);setName(parsed.data.name);setStep('pay');
  }catch(err){setError(err instanceof Error?err.message:'Pencatatan gagal. Silakan coba lagi.')}
  finally{inFlight.current=false;setBusy(false)}
 }
 async function confirmPayment(){
  if(inFlight.current||!receipt||!qrisLoaded||qrisFailed||confirmation)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const r=await fetch('/api/public/donations/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request_key:requestKey.current,reference:receipt.reference})});
   const d=await r.json();
   if(!r.ok||d.confirmed!==true)throw Error(d.error||'Konfirmasi gagal. Silakan coba lagi.');
   if(!['sending','queued','failed','unknown','unconfigured','limited'].includes(d.notification))throw Error('Status konfirmasi tidak dapat dipastikan.');
   setConfirmation(d.notification);
  }catch(err){setError(err instanceof Error?err.message:'Konfirmasi gagal. Silakan coba lagi.')}
  finally{inFlight.current=false;setBusy(false)}
 }
 return <section className={'donation-section '+(home?'donation-home':'donation-page-section')} aria-labelledby={home?'donation-home-heading':'donation-page-heading'}>
  {home?<div className="donation-heading"><div><p className="section-kicker">Lumbung Sedekah</p><h2 id="donation-home-heading">Program donasi</h2></div><a className="editorial-read" href="/donasi/">Semua program <ArrowUpRight size={17}/></a></div>:<div className="donation-heading"><h2 id="donation-page-heading">Pilih program kebaikan</h2><div className="donation-filters" aria-label="Filter program">{[['all','Semua'],['active','Aktif'],['closed','Berakhir']].map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</div></div>}
  <div className="donation-grid">{visible.map(c=><CampaignCard key={c.id} campaign={c} open={()=>open(c)}/>)}</div>
  {!visible.length&&<p className="donation-empty">Belum ada program pada kategori ini.</p>}
  <div className="donation-source"><span>Dana tercatat berdasarkan saldo awal dan pembayaran terverifikasi.</span><a href={settings.donate} target="_blank" rel="noopener noreferrer">Situs donasi resmi <ArrowUpRight size={14}/></a></div>
  <dialog ref={dialog} className="donation-dialog" aria-labelledby="donation-dialog-title" onClose={close} onCancel={e=>{if(inFlight.current)e.preventDefault()}} onClick={e=>{if(e.target===dialog.current)close()}}>
   {campaign&&<div className="donation-modal">
    <div className="donation-modal-header"><div><span className="donation-modal-kicker">{step==='pay'?'Pembayaran QRIS':campaign.active?'Donasi untuk':'Arsip kampanye'}</span><h2 id="donation-dialog-title">{campaign.title}</h2></div><button disabled={busy} type="button" className="donation-close" aria-label="Tutup formulir donasi" onClick={close}><X size={23}/></button></div>
    {!campaign.active?<div className="donation-modal-body"><p>{campaign.summary}</p><div className="donation-notice">Program ini telah berakhir dan tidak menerima donasi melalui formulir ini.</div><button className="donation-primary" type="button" onClick={close}>Tutup</button></div>:step==='form'?<form className="donation-modal-body donation-form" onSubmit={submit}>
     {!ready&&<div className="donation-notice" role="status">Pembayaran QRIS belum diaktifkan. Anda dapat melihat pilihan donasi sementara menunggu konfirmasi yayasan.</div>}
     <fieldset><legend>Pilih nominal donasi</legend><div className="donation-presets">{presets.map(v=><button key={v} type="button" disabled={busy} onClick={()=>setAmount(String(v))} aria-pressed={Number(amount)===v}>{rupiah(v)}</button>)}</div><label htmlFor="donation-amount">Nominal lainnya (Rp)</label><div className="donation-nominal"><span>Rp</span><input id="donation-amount" disabled={busy} inputMode="numeric" type="number" min="1000" max="100000000" step="1" required value={amount} onChange={e=>setAmount(e.target.value)} /></div></fieldset>
     <label htmlFor="donor-name">Nama donatur</label><input id="donor-name" disabled={busy} autoComplete="name" maxLength={100} placeholder="Nama lengkap" required value={name} onChange={e=>setName(e.target.value)}/>
     <label htmlFor="donor-phone">Nomor WhatsApp</label><input id="donor-phone" disabled={busy} type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="08xxxxxxxxxx" required value={phone} onChange={e=>setPhone(e.target.value)}/>
     <div className="donation-total"><span>Total donasi</span><strong>{rupiah(Number(amount)||0)}</strong></div>
     {error&&<p className="donation-error" role="alert">{error}</p>}
     <label className="donor-consent"><input type="checkbox" checked={consent} disabled={busy} required onChange={e=>setConsent(e.target.checked)}/><span>Saya setuju nama, nomor WhatsApp, dan nominal dicatat secara internal oleh yayasan untuk administrasi dan verifikasi donasi.</span></label>
     <button className="donation-primary" type="submit" disabled={!ready||!consent||busy}>{busy?'Mencatat donasi…':'Donasi Sekarang'} <ArrowRight size={19}/></button>
     <p className="donation-privacy"><ShieldCheck size={15}/> Data donatur hanya dapat diakses admin yayasan. Pencatatan belum berarti pembayaran berhasil.</p>
    </form>:<div className="donation-modal-body donation-payment">
     {paymentSettings&&receipt?<><div className="donation-notice"><strong>Referensi {receipt.reference}</strong><br/>Simpan referensi ini untuk konfirmasi pembayaran.</div><div className="donation-total"><span>Nominal yang harus dibayar</span><strong>{rupiah(donor.amount)}</strong></div>
      <div className="donation-qris"><div><QrCode size={20}/> QRIS resmi yayasan</div>{qrisFailed?<p className="donation-error">QRIS gagal dimuat. Jangan lakukan pembayaran.</p>:<img src={receipt.qris_url} alt="QRIS resmi Yayasan Amanah Ummah" onLoad={()=>setQrisLoaded(true)} onError={()=>{setQrisFailed(true);setQrisLoaded(false)}}/>}</div>
      <ol className="donation-instructions"><li>Pindai atau buka gambar QRIS dengan aplikasi pembayaran Anda.</li><li>Pastikan penerima adalah yayasan, lalu masukkan nominal persis seperti di atas.</li><li>Setelah berhasil, konfirmasikan pembayaran. Dana akan diverifikasi oleh admin.</li></ol>
      {qrisLoaded&&<a href={receipt.qris_url} target="_blank" rel="noopener noreferrer" className="donation-qr-link">Buka gambar QRIS <ArrowUpRight size={15}/></a>}
      {!confirmation?<><p style={{fontWeight:600,textAlign:'center',margin:'8px 0 0'}}>Sudah Transfer? Silahkan klik konfirmasi</p><button className="donation-primary" type="button" disabled={!qrisLoaded||qrisFailed||busy} onClick={confirmPayment}><MessageCircle size={20}/> {busy?'Mengonfirmasi…':'Konfirmasi'}</button></>:<div className="donation-notice" role="status"><strong>Konfirmasi tercatat.</strong><p>{confirmation==='queued'?'Notifikasi telah diterima antrean WhatsApp admin.':confirmation==='sending'?'Notifikasi otomatis sedang diproses.':'Notifikasi otomatis belum dapat dipastikan.'} Pembayaran masih menunggu verifikasi admin.</p>{confirmation!=='queued'&&confirmation!=='sending'&&link&&<a className="donation-primary" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><MessageCircle size={20}/> Hubungi admin via WhatsApp</a>}</div>}
      {error&&<p className="donation-error" role="alert">{error}</p>}
      <p className="donation-privacy">Konfirmasi bukan bukti pembayaran terverifikasi.</p></>:<p className="donation-notice">Pembayaran QRIS sedang tidak tersedia. Jangan lakukan pembayaran.</p>}
      <button className="donation-back" type="button" disabled={busy} onClick={close}>Tutup</button>
    </div>}
   </div>}
  </dialog>
 </section>
}
