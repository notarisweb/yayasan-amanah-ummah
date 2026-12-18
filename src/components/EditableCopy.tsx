import {useEffect,useState} from 'react';
type Copy={title:string;body:string};
export default function EditableCopy({slug,initial,hero=false}:{slug:string;initial:Copy;hero?:boolean}){
 const [content,setContent]=useState(initial);
 useEffect(()=>{fetch('/api/public/pages/'+encodeURIComponent(slug)).then(r=>r.ok?r.json():null).then(d=>{if(d?.page)setContent(d.page)}).catch(()=>{})},[slug]);
 return <>{hero?<h1>{content.title}</h1>:<h2>{content.title}</h2>}<p className={hero?'':'lead'} style={{whiteSpace:'pre-line'}}>{content.body}</p></>;
}
