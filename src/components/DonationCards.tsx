import {useEffect,useState} from 'react';
import {ArrowUpRight,HeartHandshake} from 'lucide-react';
import {rupiah} from '../lib/donations';
import '../styles/donation.css';
const base='https://amanah-ummah-crowdfunding.nhawari71.workers.dev';
type Campaign={slug:string;title:string;category:string;summary:string;image:string;goal:number;raised:number;status:'active'|'closed'};
function Card({c,home=false}:{c:Campaign;home?:boolean}){
  const[bad,B]=useState(false);
  const progress=Math.min(100,Math.max(0,100*c.raised/c.goal));
  const src=c.image?.startsWith('/')?base+c.image:c.image;
  return <article className="donation-card">
    <a className="donation-card-action" href={base+'/campaign/'+encodeURIComponent(c.slug)}>
      <div className="donation-card-media">
        {!bad&&src?<>{home&&<img className="donation-cover-ambient" src={src} alt="" aria-hidden="true" loading="lazy" decoding="async"/>}<img className="donation-cover" src={src} alt={c.title} loading="lazy" decoding="async" onError={()=>B(true)}/></>:<div className="donation-image-fallback"><HeartHandshake size={48}/></div>}
        <span className={'donation-tag '+(c.status==='closed'?'ended':'')}>{c.status==='closed'?'Berakhir':c.category}</span>
      </div>
      <div className="donation-card-copy">
        <h3 title={c.title}>{c.title}</h3>
        <p>{c.summary}</p>
        <div className="donation-progress" role="progressbar" aria-label="Progres donasi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{width:progress+'%'}}/></div>
        <div className="donation-amount-row"><div><small>Terkumpul</small><strong>{rupiah(c.raised)}</strong></div><div><small>Target</small><strong>{rupiah(c.goal)}</strong></div></div>
        <div className="editorial-read donation-card-link">Lihat program <ArrowUpRight size={17}/></div>
      </div>
    </a>
  </article>
}
export default function DonationCards({home=false}:{home?:boolean}){const [rows,R]=useState<Campaign[]>([]),[loading,L]=useState(true);useEffect(()=>{const ac=new AbortController();fetch(base+'/api/public/campaigns',{signal:ac.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(j=>R(Array.isArray(j.campaigns)?j.campaigns.filter((x:any)=>typeof x.slug==='string'&&Number.isFinite(x.raised)&&x.goal>0):[])).catch(()=>{}).finally(()=>L(false));return()=>ac.abort()},[]);return <section className={home?'donation-section donation-home':'donation-section'}><div className="donation-heading"><div><p className="section-kicker">Amanah Berbagi</p><h2>Program donasi</h2></div><a className="editorial-read" href={base}>Semua program <ArrowUpRight size={17}/></a></div><div className="donation-grid">{rows.slice(0,home?3:100).map(c=><Card c={c} key={c.slug} home={home}/>)}</div>{!rows.length&&<p>{loading?'Memuat program donasi…':'Lihat program resmi di website Amanah Berbagi.'} <a href={base}>Buka website donasi</a></p>}</section>}
