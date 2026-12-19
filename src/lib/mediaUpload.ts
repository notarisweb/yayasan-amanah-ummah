import {IMAGE_MAX,PDF_MAX,isDocument,isProfile,type MediaPurpose} from './mediaProtocol';
type UploadOptions={purpose:MediaPurpose;school_id:string|null;target_id?:string|null;preserveOriginal?:boolean};
async function encodeCanvas(canvas:HTMLCanvasElement,mime:string,quality:number):Promise<Blob>{
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Kompresi foto tidak didukung.')),mime,quality));
}
export async function prepareMedia(file:File,purpose:MediaPurpose,preserveOriginal=false){
 if(preserveOriginal){
  if(purpose!=='brand'||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size<16||file.size>IMAGE_MAX)throw Error('Gunakan gambar QRIS asli PNG/JPG/WebP maksimal 320 KiB.');
  return {body:file,mime:file.type,encoding:'identity',originalBytes:file.size};
 }
 if(isDocument(purpose)){
  if(file.size>PDF_MAX||file.size<12||file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf'))throw Error('Gunakan dokumen PDF maksimal 3 MiB.');
  let body:Blob=file,encoding='identity';
  if(typeof CompressionStream!=='undefined'){
   const compressed=await new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
   if(compressed.size<file.size){body=compressed;encoding='gzip';}
  }
  return {body,mime:'application/pdf',encoding,originalBytes:file.size};
 }
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error('Gunakan foto JPG, PNG, atau WebP maksimal 16 MiB sebelum kompresi.');
 const image=await createImageBitmap(file);
 try{
  if(!image.width||!image.height||image.width*image.height>40_000_000)throw Error('Resolusi foto terlalu besar.');
  let dimension=isProfile(purpose)?512:1500;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Kompresi gambar tidak didukung.');
  for(let pass=0;pass<6;pass++){
   const scale=Math.min(1,dimension/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   ctx.clearRect(0,0,canvas.width,canvas.height);if(isProfile(purpose)){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [0.82,0.70,0.58]){
    let blob=await encodeCanvas(canvas,'image/webp',quality);
    if(blob.type!=='image/webp'){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation='source-over';blob=await encodeCanvas(canvas,'image/jpeg',quality);}
    if(blob.size>0&&blob.size<=IMAGE_MAX&&['image/webp','image/jpeg'].includes(blob.type))return {body:blob,mime:blob.type,encoding:'identity',originalBytes:blob.size};
   }
   dimension=Math.max(120,Math.floor(dimension*0.72));
  }
  throw Error('Foto belum cukup kecil. Pilih foto lain.');
 }finally{image.close();}
}
export async function uploadMedia(file:File,options:UploadOptions){
 const prepared=await prepareMedia(file,options.purpose,options.preserveOriginal);
 const params=new URLSearchParams({purpose:options.purpose,school_id:options.school_id||'',target_id:options.target_id||'',encoding:prepared.encoding,original_bytes:String(prepared.originalBytes),confirmed:'yes'});
 const r=await fetch('/api/admin/media/upload?'+params,{method:'POST',headers:{'Content-Type':prepared.mime,'X-Media-Filename':encodeURIComponent(file.name.replace(/[\x00-\x1f\x7f]/g,'_').slice(0,120)||'media')},body:prepared.body});
 const d=await r.json().catch(()=>({error:'Server belum merespons.'}));
 if(!r.ok)throw Error(d.error||'Unggahan gagal.');
 return d as {id:string;url:string|null;preview:string;bytes:number};
}
