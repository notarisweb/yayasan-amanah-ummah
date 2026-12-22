import {Image,ImagePlus,Trash2} from 'lucide-react';
import MediaUploader from './MediaUploader';
import {mediaId} from '../lib/mediaProtocol';
import type {SchoolMedia} from '../lib/schoolMedia';
export default function SchoolMediaFields({value,onChange,onBusy,disabled}:{value:SchoolMedia;onChange:(next:Partial<SchoolMedia>)=>void;onBusy:(busy:boolean)=>void;disabled:boolean}){
 return <section className="school-media-fields">
  <h3>Logo & foto frontpage</h3><p>Logo ditampilkan utuh, dan foto ditampilkan sebagai sampul kartu sekolah. Gambar baru tampil di website setelah Anda menekan Simpan.</p>
  {([{key:'logo_url',label:'Logo unit sekolah',icon:ImagePlus},{key:'photo_url',label:'Foto unit sekolah',icon:Image}] as const).map(({key,label,icon:Icon})=>{
   const id=mediaId(value[key]);return <div className="school-media-field" key={key}>
    <h4>{label}</h4><div className={'school-media-preview '+(key==='logo_url'?'logo':'photo')}>{id?<img src={'/api/admin/media/'+id} alt={label}/>:<Icon size={27}/>}</div>
    <MediaUploader purpose="brand" school={()=>null} disabled={disabled} onBusy={onBusy} showPreview={false} onUploaded={r=>{if(r.url)onChange({[key]:r.url})}}/>
    {id&&<button type="button" className="button outline small" disabled={disabled} onClick={()=>onChange({[key]:''})}><Trash2 size={15}/> Hapus gambar</button>}
   </div>
  })}
 </section>;
}
