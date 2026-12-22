import {useState} from 'react';
import {Image,ImageOff} from 'lucide-react';
import {mediaId} from '../lib/mediaProtocol';

export default function SchoolMediaThumbnail({value,kind,schoolName,foundationAdmin}:{value:string|null|undefined;kind:'logo'|'photo';schoolName:string;foundationAdmin:boolean}){
 const id=mediaId(value),[failed,setFailed]=useState(false);
 const label=kind==='logo'?'Logo':'Foto';
 return <div className={'school-table-thumb '+kind}>
  {id&&!failed?<img src={foundationAdmin?'/api/admin/media/'+id:value!} alt={label+' '+schoolName} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<span className="school-table-thumb-empty">{failed?<ImageOff size={16}/>:<Image size={16}/>}<small>{failed?'Gagal dimuat':'Belum upload'}</small></span>}
 </div>
}
