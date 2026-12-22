import {useEffect,useMemo,useState} from 'react';
import {Search,School as SchoolIcon,MapPin,ArrowUpRight,ArrowRight,BookOpen,GraduationCap,Shapes,ChevronDown,X} from 'lucide-react';
import type {School} from '../lib/content';
import {mediaId} from '../lib/mediaProtocol';
import './school-directory.css';

const levels=[
 {id:'RA',label:'RA',name:'Raudhatul Athfal',icon:Shapes,theme:'early'},
 {id:'SD / MI',label:'SD / MI',name:'Pendidikan dasar',icon:BookOpen,theme:'primary'},
 {id:'SMP',label:'SMP',name:'Pendidikan menengah',icon:GraduationCap,theme:'secondary'},
];
const otherLevel={id:'Lainnya',label:'Lainnya',name:'Unit pendidikan',icon:SchoolIcon,theme:'other'};
const levelFor=(id:string)=>levels.find(level=>level.id===id)||otherLevel;

// Present a cross-section of the network instead of showing only the first level.
export function diverseSchoolOrder(schools:School[]){
 const queues=[...levels.map(level=>schools.filter(s=>s.level===level.id)),schools.filter(s=>!levels.some(level=>level.id===s.level))];
 const ordered:School[]=[];
 for(let i=0;i<Math.max(0,...queues.map(q=>q.length));i++)for(const queue of queues)if(queue[i])ordered.push(queue[i]);
 return ordered;
}

export default function Directory({initial}:{initial:School[]}) {
 const [schools,setSchools]=useState(initial),[q,setQ]=useState(''),[filter,setFilter]=useState('Semua'),[more,setMore]=useState(false);
 useEffect(()=>{fetch('/api/public/schools').then(r=>r.ok?r.json():null).then(d=>{if(Array.isArray(d?.schools))setSchools(d.schools)}).catch(()=>{})},[]);
 const categories=[...levels,...(schools.some(s=>!levels.some(level=>level.id===s.level))?[otherLevel]:[])];
 const results=useMemo(()=>{
  const query=q.trim().toLowerCase();
  const filtered=schools.filter(s=>(filter==='Semua'||levelFor(s.level).id===filter)&&(s.name+' '+s.location).toLowerCase().includes(query));
  return filter==='Semua'?diverseSchoolOrder(filtered):filtered;
 },[schools,q,filter]);
 const shown=more?results:results.slice(0,6);
 return <div className="school-directory">
  <div className="school-directory-toolbar">
   <div className="school-filters" role="group" aria-label="Filter jenjang sekolah">
    <button type="button" className={filter==='Semua'?'selected':''} aria-pressed={filter==='Semua'} onClick={()=>{setFilter('Semua');setMore(false)}}>Semua <span>{schools.length}</span></button>
    {categories.map(level=><button type="button" key={level.id} className={filter===level.id?'selected':''} aria-pressed={filter===level.id} onClick={()=>{setFilter(level.id);setMore(false)}}><level.icon size={16}/>{level.label}<span>{schools.filter(s=>levelFor(s.level).id===level.id).length}</span></button>)}
   </div>
   <label className="school-search"><Search size={18}/><input aria-label="Cari unit sekolah" placeholder="Cari nama atau lokasi" value={q} onChange={e=>{setQ(e.target.value);setMore(false)}}/>{q&&<button type="button" aria-label="Hapus pencarian" onClick={()=>{setQ('');setMore(false)}}><X size={16}/></button>}</label>
  </div>
  <div className="school-result-summary" role="status">Menampilkan <strong>{shown.length} dari {results.length}</strong> unit sekolah</div>
  <div className="school-directory-grid">
   {shown.map(s=>{const level=levelFor(s.level),logo=mediaId(s.logo_url),photo=mediaId(s.photo_url);return <article className={'school-unit-card school-unit-'+level.theme} key={s.id}>
    {photo&&<div className="school-unit-photo"><img src={s.photo_url!} alt={'Foto '+s.name} loading="lazy" decoding="async" onError={e=>{e.currentTarget.parentElement!.hidden=true}}/></div>}
    <div className="school-unit-content">
     <div className={'school-unit-symbol'+(logo?' school-unit-logo':'')}><level.icon size={26} strokeWidth={1.7}/>{logo&&<img src={s.logo_url!} alt={'Logo '+s.name} loading="lazy" decoding="async" onError={e=>{e.currentTarget.hidden=true}}/>}</div>
     <div className="school-unit-info"><span className="school-unit-level">{level.id==='Lainnya'?s.level:level.name}</span><h3>{s.name}</h3><p><MapPin size={14} aria-hidden="true"/><span>{s.location||'Lokasi belum tersedia'}</span></p></div>
    </div>
    <div className="school-unit-actions"><a className="school-unit-ppdb" href={'/ppdb/?school='+encodeURIComponent(s.id)} aria-label={'Info PPDB '+s.name}>Info PPDB <ArrowRight size={15}/></a>{s.website&&<a className="school-unit-site" href={s.website} target="_blank" rel="noreferrer" aria-label={'Website '+s.name}>Website <ArrowUpRight size={15}/></a>}</div>
   </article>})}
  </div>
  {!results.length&&<div className="school-directory-empty"><Search size={26}/><strong>Tidak ada sekolah yang sesuai.</strong><button type="button" onClick={()=>{setQ('');setFilter('Semua');setMore(false)}}>Reset pencarian</button></div>}
  {results.length>6&&<div className="school-directory-footer"><button type="button" className="school-more" aria-expanded={more} onClick={()=>setMore(!more)}>{more?'Tampilkan lebih sedikit':'Lihat semua '+results.length+' unit'} <ChevronDown size={17} className={more?'is-open':''}/></button></div>}
 </div>;
}
