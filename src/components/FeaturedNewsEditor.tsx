import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Check,Image as ImageIcon,Plus,Search,Trash2,Save,RotateCcw} from 'lucide-react';
import {featuredNewsLimit} from '../lib/settings';
import {dateText,validImage} from '../lib/editorial';
import './featuredNews.css';

type Post={id:string;title:string;category:string;image_url?:string|null;image_alt?:string|null;published_at?:string|null;created_at?:string|null;school_name?:string|null};
type Page={ids:string[];selected:Post[];posts:Post[];page:number;hasNext:boolean};
const endpoint='/api/admin/featured-news';
function NewsThumb({post}:{post?:Post}){
 const src=validImage(post?.image_url||'');
 return <span className="featured-thumb">{src?<img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<ImageIcon size={22} aria-hidden="true"/>}</span>;
}
export default function FeaturedNewsEditor(){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1);
 const [posts,setPosts]=useState<Post[]>([]),[hasNext,setHasNext]=useState(false),[known,setKnown]=useState<Record<string,Post>>({});
 const [ids,setIds]=useState<string[]>([]),[savedIds,setSavedIds]=useState<string[]>([]),[ready,setReady]=useState(false),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const initialized=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');
  const params=new URLSearchParams({q:search,page:String(page)});
  fetch(endpoint+'?'+params,{signal:controller.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Gagal memuat berita.');return d as Page}).then(d=>{
   if(controller.signal.aborted)return;
   setPosts(d.posts);setHasNext(d.hasNext);setKnown(old=>({...old,...Object.fromEntries([...d.selected,...d.posts].map(p=>[p.id,p]))}));
   if(!initialized.current){setIds(d.ids);setSavedIds(d.ids);initialized.current=true;setReady(true)}
  }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Gagal memuat berita.')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[search,page]);
 const changed=JSON.stringify(ids)!==JSON.stringify(savedIds);
 function edit(next:string[]){setIds(next);setStatus('');setError('')}
 function add(id:string){if(!ready||ids.includes(id)||ids.length>=featuredNewsLimit||saving)return;edit([...ids,id])}
 function remove(id:string){if(saving)return;edit(ids.filter(x=>x!==id))}
 function move(index:number,delta:number){
  const target=index+delta;if(target<0||target>=ids.length||saving)return;
  const next=[...ids];[next[index],next[target]]=[next[target],next[index]];edit(next);
 }
 async function save(){
  if(!ready||!changed||saving)return;setSaving(true);setError('');setStatus('');
  try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({featured_news_ids:ids})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Gagal menyimpan slider.');setSavedIds(d.ids);setIds(d.ids);setKnown(old=>({...old,...Object.fromEntries((d.selected as Post[]).map(p=>[p.id,p]))}));setStatus('Slider beranda disimpan. Perubahan tampil di website dalam waktu maksimal sekitar satu menit.')}
  catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan slider.')}finally{setSaving(false)}
 }
 return <div className="featured-news-admin">
  <section className="panel featured-news-intro"><div><h2>Slider Beranda</h2><p>Atur berita pilihan yang muncul di slider halaman utama. Hanya berita yang sudah terbit dapat dipilih.</p></div><span className={'featured-mode'+(ids.length?' manual':'')}>{ids.length?'Pilihan manual':'Otomatis · 5 terbaru'}</span></section>
  {error&&<div className="notice featured-error" role="alert">{error}</div>}
  {status&&<div className="notice" role="status">{status}</div>}
  <div className="featured-layout">
   <section className="panel featured-selected">
    <div className="featured-section-head"><div><h2>Urutan slider</h2><p>Urutkan dari berita yang tampil pertama.</p></div><strong>{ids.length} / {featuredNewsLimit}</strong></div>
    {!ready&&<div className="empty">{loading?'Memuat pengaturan…':'Pengaturan belum berhasil dimuat.'}</div>}
    {ready&&!ids.length&&<div className="featured-auto"><RotateCcw size={22}/><div><strong>Mode otomatis</strong><p>Slider menampilkan hingga lima berita terbaru. Pilih berita dari daftar untuk mengganti mode ini.</p></div></div>}
    {ids.map((id,i)=>{const p=known[id];return <div className="featured-picked" key={id}><span className="featured-order">{i+1}</span><NewsThumb post={p}/><div className="featured-item-copy"><strong>{p?.title||'Berita tidak tersedia atau belum terbit'}</strong><small>{p?.category||'Hapus dari pilihan untuk menyimpan'}</small></div><div className="featured-reorder"><button type="button" disabled={i===0||saving} onClick={()=>move(i,-1)} aria-label={'Naikkan berita '+(i+1)}><ArrowUp size={17}/></button><button type="button" disabled={i===ids.length-1||saving} onClick={()=>move(i,1)} aria-label={'Turunkan berita '+(i+1)}><ArrowDown size={17}/></button><button type="button" disabled={saving} onClick={()=>remove(id)} aria-label={'Hapus berita '+(i+1)+' dari slider'}><Trash2 size={17}/></button></div></div>})}
    <div className="featured-save"><button type="button" className="button outline" disabled={!ids.length||saving||!ready} onClick={()=>edit([])}><RotateCcw size={16}/> Gunakan otomatis</button><button type="button" className="button primary" disabled={!ready||!changed||saving} onClick={save}><Save size={17}/>{saving?'Menyimpan…':'Simpan slider'}</button></div>
    {changed&&<p className="featured-unsaved">Perubahan belum disimpan.</p>}
   </section>
   <section className="panel featured-catalog"><div className="featured-section-head"><div><h2>Pilih berita</h2><p>Cari berita terbit dari seluruh unit yayasan.</p></div></div>
    <form className="featured-search" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(query.trim())}}><label className="search"><Search size={17}/><input aria-label="Cari berita terbit" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cari judul, kategori atau unit…" maxLength={160}/></label><button className="button outline" type="submit">Cari</button></form>
    {loading?<div className="empty">Memuat berita…</div>:posts.length===0?<div className="empty">Tidak ada berita yang sesuai.</div>:<div className="featured-results">{posts.map(post=>{const selected=ids.includes(post.id);return <div className={'featured-result'+(selected?' selected':'')} key={post.id}><NewsThumb post={post}/><div className="featured-item-copy"><strong>{post.title}</strong><small>{[post.category,post.school_name,dateText(post.published_at||post.created_at)].filter(Boolean).join(' · ')}</small></div><button type="button" className={'button small '+(selected?'outline':'primary')} disabled={!ready||saving||(!selected&&ids.length>=featuredNewsLimit)} onClick={()=>selected?remove(post.id):add(post.id)} aria-label={(selected?'Hapus ':'Pilih ')+post.title}>{selected?<><Check size={16}/> Dipilih</>:<><Plus size={16}/> Pilih</>}</button></div>})}</div>}
    <div className="featured-pagination"><button type="button" className="button outline small" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><span>Halaman {page}</span><button type="button" className="button outline small" disabled={!hasNext||loading} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></div>
   </section>
  </div>
 </div>
}
