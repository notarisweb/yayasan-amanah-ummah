import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowUpRight,HeartHandshake,X,MessageCircle,QrCode,ShieldCheck} from 'lucide-react';
import {useSiteSettings} from '../lib/useSiteSettings';
import {type Campaign,donationReady,donorSchema,confirmationUrl,presets,rupiah} from '../lib/donations';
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
 const dialog=useRef<HTMLDialogElement>(null);
 const campaign=settings.donation_campaigns.find(c=>c.id===campaignId);
 const ready=donationReady(settings),donor={name,phone,amount:Number(amount)};
 const link=campaign&&step==='pay'&&qrisLoaded&&!qrisFailed?confirmationUrl(settings,campaign,donor):null;
 const ordered=[...settings.donation_campaigns].sort((a,b)=>Number(b.active)-Number(a.active));
 const visible=home?ordered.slice(0,3):ordered.filter(c=>filter==='all'||(filter==='active'?c.active:!c.active));
 function open(c:Campaign){setCampaignId(c.id);setStep('form');setName('');setPhone('');setAmount('50000');setError('');setQrisLoaded(false);setQrisFailed(false)}
 function close(){dialog.current?.close();setCampaignId('');setName('');setPhone('');setStep('form');setError('')}
 useEffect(()=>{if(campaignId&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[campaignId]);
 useEffect(()=>{setQrisLoaded(false);setQrisFailed(false)},[settings.donation_qris_url,step]);
 function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setError('');if(!campaign?.active||!ready){setError('Pembayaran QRIS belum tersedia.');return}const parsed=donorSchema.safeParse(donor);if(!parsed.success){setError('Periksa nama, nomor WhatsApp, dan nominal (minimal Rp1.000).');return}setName(parsed.data.name);setStep('pay')}
 return <section className={'donation-section '+(home?'donation-home':'donation-page-section')} aria-labelledby={home?'donation-home-heading':'donation-page-heading'}>
  {home?<div className="donation-heading"><div><p className="section-kicker">Lumbung Sedekah</p><h2 id="donation-home-heading">Program donasi</h2></div><a className="editorial-read" href="/donasi/">Semua program <ArrowUpRight size={17}/></a></div>:<div className="donation-heading"><h2 id="donation-page-heading">Pilih program kebaikan</h2><div className="donation-filters" aria-label="Filter program">{[['all','Semua'],['active','Aktif'],['closed','Berakhir']].map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</div></div>}
  <div className="donation-grid">{visible.map(c=><CampaignCard key={c.id} campaign={c} open={()=>open(c)}/>)}</div>
  {!visible.length&&<p className="donation-empty">Belum ada program pada kategori ini.</p>}
  <div className="donation-source"><span>Dana tercatat berdasarkan laporan yayasan, bukan transaksi real-time.</span><a href={settings.donate} target="_blank" rel="noopener noreferrer">Situs donasi resmi <ArrowUpRight size={14}/></a></div>
  <dialog ref={dialog} className="donation-dialog" aria-labelledby="donation-dialog-title" onClose={close} onClick={e=>{if(e.target===dialog.current)close()}}>
   {campaign&&<div className="donation-modal">
    <div className="donation-modal-header"><div><span className="donation-modal-kicker">{step==='pay'?'Pembayaran QRIS':campaign.active?'Donasi untuk':'Arsip kampanye'}</span><h2 id="donation-dialog-title">{campaign.title}</h2></div><button type="button" className="donation-close" aria-label="Tutup formulir donasi" onClick={close}><X size={23}/></button></div>
    {!campaign.active?<div className="donation-modal-body"><p>{campaign.summary}</p><div className="donation-notice">Program ini telah berakhir dan tidak menerima donasi melalui formulir ini.</div><button className="donation-primary" type="button" onClick={close}>Tutup</button></div>:step==='form'?<form className="donation-modal-body donation-form" onSubmit={submit}>
     {!ready&&<div className="donation-notice" role="status">Pembayaran QRIS belum diaktifkan. Anda dapat melihat pilihan donasi sementara menunggu konfirmasi yayasan.</div>}
     <fieldset><legend>Pilih nominal donasi</legend><div className="donation-presets">{presets.map(v=><button key={v} type="button" onClick={()=>setAmount(String(v))} aria-pressed={Number(amount)===v}>{rupiah(v)}</button>)}</div><label htmlFor="donation-amount">Nominal lainnya (Rp)</label><div className="donation-nominal"><span>Rp</span><input id="donation-amount" inputMode="numeric" type="number" min="1000" max="100000000" step="1" required value={amount} onChange={e=>setAmount(e.target.value)} /></div></fieldset>
     <label htmlFor="donor-name">Nama donatur</label><input id="donor-name" autoComplete="name" maxLength={100} placeholder="Nama lengkap" required value={name} onChange={e=>setName(e.target.value)}/>
     <label htmlFor="donor-phone">Nomor WhatsApp</label><input id="donor-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="08xxxxxxxxxx" required value={phone} onChange={e=>setPhone(e.target.value)}/>
     <div className="donation-total"><span>Total donasi</span><strong>{rupiah(Number(amount)||0)}</strong></div>
     {error&&<p className="donation-error" role="alert">{error}</p>}
     <button className="donation-primary" type="submit" disabled={!ready}>Donasi Sekarang <ArrowRight size={19}/></button>
     <p className="donation-privacy"><ShieldCheck size={15}/> Nama &amp; nomor hanya disiapkan untuk pesan konfirmasi WhatsApp Anda; tidak disimpan oleh website.</p>
    </form>:<div className="donation-modal-body donation-payment">
     {ready?<><div className="donation-total"><span>Nominal yang harus dibayar</span><strong>{rupiah(donor.amount)}</strong></div>
      <div className="donation-qris"><div><QrCode size={20}/> QRIS resmi yayasan</div>{qrisFailed?<p className="donation-error">QRIS gagal dimuat. Jangan lakukan pembayaran.</p>:<img src={settings.donation_qris_url} alt="QRIS resmi Yayasan Amanah Ummah" onLoad={()=>setQrisLoaded(true)} onError={()=>{setQrisFailed(true);setQrisLoaded(false)}}/>}</div>
      <ol className="donation-instructions"><li>Pindai atau buka gambar QRIS dengan aplikasi pembayaran Anda.</li><li>Pastikan penerima adalah yayasan, lalu masukkan nominal persis seperti di atas.</li><li>Setelah berhasil, konfirmasi ke admin melalui WhatsApp. Dana akan diverifikasi oleh admin.</li></ol>
      {qrisLoaded&&<a href={settings.donation_qris_url} target="_blank" rel="noopener noreferrer" className="donation-qr-link">Buka gambar QRIS <ArrowUpRight size={15}/></a>}
      {link?<a className="donation-primary" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><MessageCircle size={20}/> Konfirmasi via WhatsApp</a>:<button className="donation-primary" disabled>Konfirmasi via WhatsApp</button>}
      <p className="donation-privacy">Periksa pesan yang sudah diisi otomatis lalu tekan Kirim di WhatsApp. Konfirmasi ini bukan bukti pembayaran terverifikasi.</p></>:<p className="donation-notice">Pembayaran QRIS sedang tidak tersedia. Jangan lakukan pembayaran.</p>}
      <button className="donation-back" type="button" onClick={()=>setStep('form')}>← Ubah data donasi</button>
    </div>}
   </div>}
  </dialog>
 </section>
}
