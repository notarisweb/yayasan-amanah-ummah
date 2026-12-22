import {ArrowUpRight,Building2,Users,GraduationCap,ClipboardList,Newspaper,Plus,ChevronRight,LayoutDashboard} from 'lucide-react';
import {visibleAdminGroups} from './AdminNavigation';

type Row=Record<string,any>;
const metrics=[
 {key:'schools',label:'Unit sekolah aktif',icon:Building2},
 {key:'employees',label:'Guru & karyawan',icon:Users,limit:200},
 {key:'students',label:'Data siswa',icon:GraduationCap,limit:200},
 {key:'applications',label:'Pendaftar PPDB',icon:ClipboardList,limit:200},
];
function count(n:number,limit?:number){return (limit&&n>=limit?'≥':'')+n.toLocaleString('id-ID')}
export default function AdminOverview({data,onSelect,onNewPost,onEditPost}:{data:Row;onSelect:(id:string)=>void;onNewPost:()=>void;onEditPost:(row:Row)=>void}){
 const groups=visibleAdminGroups(data.member.role);
 const posts:Row[]=data.posts;
 return <div className="workspace-overview">
  <section className="workspace-summary" aria-label="Ringkasan data">
   {metrics.map(metric=>{
    const rows:Row[]=data[metric.key];
    const n=metric.key==='schools'?rows.filter(s=>s.active).length:rows.length;
    return <button type="button" className="workspace-metric" key={metric.key} onClick={()=>onSelect(metric.key)}>
     <span className="workspace-metric-icon"><metric.icon size={21}/></span><span className="workspace-metric-copy"><small>{metric.label}</small><strong>{count(n,metric.limit)}</strong></span><ChevronRight className="workspace-metric-arrow" size={16}/>
    </button>
   })}
  </section>
  <div className="workspace-columns">
   <div className="workspace-stack">
    {groups.filter(group=>['publication','database'].includes(group.id)).map(group=>
     <section className="workspace-panel" key={group.id}>
      <header><h2><group.icon size={19}/>{group.label}</h2>{group.id==='publication'&&<button type="button" className="workspace-new" onClick={onNewPost}><Plus size={16}/> Tulis berita</button>}</header>
      <div className="workspace-tiles">{group.items.map(item=><button type="button" className="workspace-tile" key={item.id} onClick={()=>onSelect(item.id)}><span className="workspace-tile-icon"><item.icon size={24}/></span><span>{item.label}</span><ArrowUpRight className="workspace-tile-arrow" size={14}/></button>)}</div>
     </section>)}
   <section className="workspace-panel workspace-recent">
    <header><h2><Newspaper size={19}/> Berita terakhir diubah</h2><button type="button" className="workspace-text-action" onClick={()=>onSelect('posts')}>Lihat semua <ChevronRight size={15}/></button></header>
    <div className="workspace-recent-list">
    {posts.slice(0,5).map(post=><button type="button" className="workspace-article" key={post.id} onClick={()=>onEditPost(post)}><span><strong>{post.title}</strong><small>{post.updated_at?new Date(post.updated_at).toLocaleDateString('id-ID'):'—'}</small></span><span className={'publication-badge '+(post.status==='published'?'published':'draft')}>{post.status==='published'?'Terbit':'Draf'}</span><ChevronRight size={16}/></button>)}
    {posts.length===0&&<p className="workspace-empty">Belum ada berita.</p>}
    </div>
   </section>
   </div>
   <div className="workspace-stack">
    {groups.filter(group=>!['publication','database'].includes(group.id)).map(group=>
     <section className="workspace-panel" key={group.id}>
      <header><h2><group.icon size={19}/>{group.label}</h2></header>
      <div className="workspace-tiles">{group.items.map(item=><button type="button" className="workspace-tile" key={item.id} onClick={()=>onSelect(item.id)}><span className="workspace-tile-icon"><item.icon size={24}/></span><span>{item.label}</span><ArrowUpRight className="workspace-tile-arrow" size={14}/></button>)}</div>
     </section>)}
    <section className="workspace-panel">
     <header><h2><LayoutDashboard size={19}/> Ringkasan publikasi</h2></header>
     <div className="workspace-publication">
      <div><strong>{posts.filter(p=>p.status==='published').length.toLocaleString('id-ID')}</strong><span>Terbit</span></div>
      <div><strong>{posts.filter(p=>p.status==='draft').length.toLocaleString('id-ID')}</strong><span>Draf</span></div>
      <button type="button" onClick={()=>onSelect('posts')} className="workspace-text-action">Kelola berita <ChevronRight size={15}/></button>
     </div>
     {posts.length>=100&&<p className="workspace-empty">Berdasarkan 100 berita terakhir.</p>}
    </section>
   </div>
  </div>
 </div>
}
