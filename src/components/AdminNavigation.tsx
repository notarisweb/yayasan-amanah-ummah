import {useEffect,useState} from 'react';
import {LayoutDashboard,Building2,Newspaper,Users,GraduationCap,ClipboardList,BookOpen,Settings,QrCode,MessageSquare,Database,CalendarCheck,ChevronDown,Menu,Images,ShieldCheck} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';

type AdminTab={id:string;label:string;icon:LucideIcon;foundationOnly?:boolean};
type NavGroup={id:string;label:string;icon:LucideIcon;items:AdminTab[]};
export const dashboardTab:AdminTab={id:'dashboard',label:'Ringkasan',icon:LayoutDashboard};
export const navGroups:NavGroup[]=[
 {id:'publication',label:'Publikasi',icon:Newspaper,items:[
  {id:'pages',label:'CMS Halaman',icon:LayoutDashboard,foundationOnly:true},
  {id:'posts',label:'CMS Berita',icon:Newspaper},
  {id:'featured-news',label:'Slider Beranda',icon:Images,foundationOnly:true},
  {id:'news-comments',label:'Komentar Berita',icon:MessageSquare},
  {id:'media',label:'Pustaka Media',icon:Images},
 ]},
 {id:'database',label:'Database',icon:Database,items:[
  {id:'schools',label:'Unit Sekolah',icon:Building2},
  {id:'employees',label:'Guru & Karyawan',icon:Users},
  {id:'students',label:'Data Siswa',icon:GraduationCap},
 ]},
 {id:'attendance',label:'Absensi & Perizinan',icon:CalendarCheck,items:[
  {id:'operations',label:'Jadwal, Absensi & Aplikasi',icon:ClipboardList},
  {id:'qr',label:'Absensi QR Code',icon:QrCode},
  {id:'leave',label:'Perizinan Online',icon:ClipboardList},
 ]},
 {id:'admissions',label:'PPDB',icon:GraduationCap,items:[
  {id:'cycles',label:'Gelombang PPDB',icon:ClipboardList},
  {id:'applications',label:'Pendaftar PPDB',icon:ClipboardList},
 ]},
 {id:'system',label:'Sistem & AI',icon:Settings,items:[
  {id:'knowledge',label:'Knowledge Base AI',icon:BookOpen},
  {id:'settings',label:'Pengaturan Website',icon:Settings,foundationOnly:true},
  {id:'administrators',label:'Manajemen Administrator',icon:ShieldCheck,foundationOnly:true},
 ]},
];
export const tabs=[dashboardTab,...navGroups.flatMap(group=>group.items)];
export function visibleAdminGroups(role:string){
 return navGroups.map(group=>({...group,items:group.items.filter(item=>!item.foundationOnly||role==='foundation_admin')})).filter(group=>group.items.length>0);
}
export function visibleAdminTabs(role:string){return [dashboardTab,...visibleAdminGroups(role).flatMap(group=>group.items)];}
export function groupForTab(tab:string){return navGroups.find(group=>group.items.some(item=>item.id===tab))?.id??null;}

export default function AdminNavigation({tab,role,onSelect}:{tab:string;role:string;onSelect:(id:string)=>void}){
 const [openGroup,setOpenGroup]=useState<string|null>(()=>groupForTab(tab));
 const [mobileOpen,setMobileOpen]=useState(false);
 const activeGroup=groupForTab(tab);
 useEffect(()=>{setOpenGroup(groupForTab(tab))},[tab]);
 const select=(id:string)=>{setOpenGroup(groupForTab(id));setMobileOpen(false);onSelect(id)};
 const itemButton=(item:AdminTab)=>(
  <button type="button" key={item.id} aria-current={tab===item.id?'page':undefined} className={'admin-nav-item'+(tab===item.id?' selected':'')} onClick={()=>select(item.id)}>
   <item.icon size={17}/><span>{item.label}</span>
  </button>
 );
 return <>
  <button type="button" className="admin-nav-mobile-toggle" aria-expanded={mobileOpen} aria-controls="admin-sidebar-navigation" onClick={()=>setMobileOpen(value=>!value)}>
   <Menu size={19}/><span>Menu administrator</span><ChevronDown size={17} className="admin-nav-chevron"/>
  </button>
  <nav id="admin-sidebar-navigation" className={'admin-nav'+(mobileOpen?' mobile-open':'')} aria-label="Navigasi administrasi">
   {itemButton(dashboardTab)}
   {visibleAdminGroups(role).map(group=>{
    const expanded=openGroup===group.id;
    return <div className="admin-nav-group" key={group.id}>
     <button type="button" className={'admin-nav-trigger'+(activeGroup===group.id?' contains-active':'')} aria-expanded={expanded} aria-controls={'admin-nav-group-'+group.id} onClick={()=>setOpenGroup(current=>current===group.id?null:group.id)}>
      <group.icon size={18}/><span>{group.label}</span><ChevronDown size={16} className="admin-nav-chevron"/>
     </button>
     <div className="admin-nav-children" id={'admin-nav-group-'+group.id} hidden={!expanded}>
      {group.items.map(itemButton)}
     </div>
    </div>
   })}
  </nav>
 </>;
}
