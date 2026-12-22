import {useState,useRef} from 'react';
import {UploadCloud,FileImage} from 'lucide-react';
import {uploadMedia} from '../lib/mediaUpload';
import {isDocument,isPublicMedia,type MediaPurpose} from '../lib/mediaProtocol';
export default function MediaUploader({purpose,school,target,onUploaded,disabled=false,preserveOriginal=false,onBusy,showPreview=true}:{purpose:MediaPurpose;school:()=>string|null;target?:()=>string|null;onUploaded:(r:{id:string;url:string|null;preview:string;bytes:number})=>void;disabled?:boolean;preserveOriginal?:boolean;onBusy?:(busy:boolean)=>void;showPreview?:boolean}){
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false),[preview,setPreview]=useState(''),[approved,setApproved]=useState(false);const input=useRef<HTMLInputElement>(null);
 async function upload(file:File){
  const scope=school(),id=target?.()||null;
  if(['student_photo','employee_photo','ppdb_document'].includes(purpose)&&!id){setStatus('Pilih siswa, karyawan atau pendaftar terlebih dahulu.');return;}
  if(isPublicMedia(purpose)&&!approved){setStatus('Konfirmasi izin publikasi dahulu.');return;}
  setBusy(true);onBusy?.(true);setStatus(preserveOriginal?'Mengunggah QRIS asli…':'Mengompresi dan mengunggah…');
  try{const data=await uploadMedia(file,{purpose,school_id:scope,target_id:id,preserveOriginal});setStatus('Tersimpan · '+Math.ceil(data.bytes/1024)+' KiB');setPreview(isDocument(purpose)?'':data.preview);onUploaded(data);}
  catch(e){setStatus(e instanceof Error?e.message:'Gagal mengunggah.');}
  finally{setBusy(false);onBusy?.(false);setApproved(false);if(input.current)input.current.value='';}
 }
 return <div className="notice" style={{padding:'12px',margin:'6px 0'}}>{isPublicMedia(purpose)&&<label style={{display:'flex',alignItems:'flex-start',gap:8,marginBottom:9,fontSize:13}}><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} disabled={busy||disabled} style={{width:'auto',marginTop:3}}/>Saya memastikan foto tidak berisi dokumen pribadi dan izin publikasi telah diperoleh.</label>}<div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><input ref={input} type="file" accept={isDocument(purpose)?'application/pdf,.pdf':'image/jpeg,image/png,image/webp'} disabled={busy||disabled||(isPublicMedia(purpose)&&!approved)} aria-label="Pilih file untuk diunggah" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}} style={{maxWidth:'100%'}}/><span style={{display:'inline-flex',gap:6,alignItems:'center'}}><UploadCloud size={17}/>{isDocument(purpose)?'PDF ≤ 3 MiB, kompresi lossless bila lebih kecil':preserveOriginal?'Gambar asli ≤ 320 KiB':'Kompresi otomatis ≤ 320 KiB'}</span></div>{status&&<p role="status" style={{margin:'8px 0 0'}}>{status}</p>}{showPreview&&preview&&<img src={preview} alt="Pratinjau unggahan" style={{maxWidth:120,maxHeight:100,objectFit:'contain',marginTop:8}}/>}{!isPublicMedia(purpose)&&<span className="muted" style={{display:'flex',gap:6,alignItems:'center',fontSize:12}}><FileImage size={14}/> Akses file dibatasi untuk administrator unit.</span>}</div>;
}
