import {useEffect,useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
type Item={title:string;category:string;summary:string;image?:string;image_url?:string|null;image_alt?:string|null;url?:string;id?:string};
export default function PublishedContent({initial}:{initial:Item[]}) {
 const [items,setItems]=useState(initial);
 useEffect(()=>{fetch('/api/public/posts').then(r=>r.ok?r.json():null).then(d=>{if(d?.posts?.length)setItems([...d.posts,...initial])}).catch(()=>{})},[]);
 return <div className="news-grid">{items.map((p,i)=>{const image=p.image_url||p.image;return <article className="news-card" key={p.id??i}>{image?<img src={image} alt={p.image_alt||''} loading="lazy" referrerPolicy="no-referrer"/>:<div className="news-placeholder">Amanah Ummah</div>}<div className="news-content"><span className="eyebrow">{p.category}</span><h3>{p.title}</h3><p>{p.summary}</p>{p.url?<a className="text-link" href={p.url} target="_blank" rel="noreferrer">Selengkapnya <ArrowUpRight size={15}/></a>:<a className="text-link" href={'/berita/'+encodeURIComponent(p.id||'')+'/'}>Baca berita <ArrowUpRight size={15}/></a>}</div></article>})}</div>;
}
