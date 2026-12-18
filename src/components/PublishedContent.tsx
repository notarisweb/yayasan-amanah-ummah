import {useEffect,useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
type Item={title:string;category:string;summary:string;image?:string;url?:string;body?:string;id?:string};
export default function PublishedContent({initial}:{initial:Item[]}) {
 const [items,setItems]=useState(initial),[selected,setSelected]=useState<Item|null>(null);
 useEffect(()=>{fetch('/api/public/posts').then(r=>r.ok?r.json():null).then(d=>{if(d?.posts?.length)setItems([...d.posts,...initial])}).catch(()=>{})},[]);
 return <><div className="news-grid">{items.map((p,i)=><article className="news-card" key={p.id??i}>{p.image?<img src={p.image} alt="" loading="lazy"/>:<div className="news-placeholder">Amanah Ummah</div>}<div className="news-content"><span className="eyebrow">{p.category}</span><h3>{p.title}</h3><p>{p.summary}</p>{p.url?<a className="text-link" href={p.url} target="_blank" rel="noreferrer">Selengkapnya <ArrowUpRight size={15}/></a>:<button className="text-link" onClick={()=>setSelected(p)}>Baca berita <ArrowUpRight size={15}/></button>}</div></article>)}</div>{selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><button className="button outline small" onClick={()=>setSelected(null)}>Tutup</button><h2>{selected.title}</h2><p style={{whiteSpace:'pre-wrap'}}>{selected.body||selected.summary}</p></div></div>}</>;
}
