import {Filter} from 'lucide-react';
import {matchesSchoolMediaFilter,schoolMediaFilters,type SchoolMediaFilter} from '../lib/schoolMediaFilter';
type SchoolImages={logo_url?:string|null;photo_url?:string|null};
export default function SchoolMediaFilterBar({schools,value,onChange,shown}:{schools:SchoolImages[];value:SchoolMediaFilter;onChange:(value:SchoolMediaFilter)=>void;shown:number}){
 return <div className="school-media-filter-bar">
  <div className="school-media-filter-heading"><strong><Filter size={16}/> Kelengkapan gambar</strong><small role="status">{shown} dari {schools.length} unit sekolah</small></div>
  <div className="school-media-filter-options" role="group" aria-label="Filter kelengkapan gambar sekolah">
   {schoolMediaFilters.map(f=><button type="button" key={f.id} aria-pressed={value===f.id} className={value===f.id?'selected':''} onClick={()=>onChange(f.id)}>{f.label}<span>{schools.filter(s=>matchesSchoolMediaFilter(s,f.id)).length}</span></button>)}
  </div>
 </div>
}
