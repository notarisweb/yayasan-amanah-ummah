export const IMAGE_MAX=320*1024, PDF_MAX=3*1024*1024, MEDIA_CAP=7_000_000_000;
export const mediaPath=(id:string)=>'/api/public/media/'+id;
export const mediaId=(value:string|undefined|null)=>/^\/api\/public\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(value||'')?.[1]||null;
export type MediaPurpose='news'|'brand'|'employee_photo'|'student_photo'|'document'|'ppdb_document';
export const isPublicMedia=(p:MediaPurpose)=>p==='news'||p==='brand';
export const isDocument=(p:MediaPurpose)=>p==='document'||p==='ppdb_document';
export const isProfile=(p:MediaPurpose)=>p==='student_photo'||p==='employee_photo';
export function isImageBytes(bytes:Uint8Array,mime:string){
 if(bytes.length<16||bytes.length>IMAGE_MAX)return false;
 if(mime==='image/png'){
  if(bytes.length<45||!bytes.slice(0,8).every((v,i)=>v===[137,80,78,71,13,10,26,10][i]))return false;
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),tag=(i:number)=>String.fromCharCode(...bytes.slice(i,i+4));
  const w=v.getUint32(16),h=v.getUint32(20);return v.getUint32(8)===13&&tag(12)==='IHDR'&&w>0&&h>0&&w*h<=40_000_000&&v.getUint32(bytes.length-12)===0&&tag(bytes.length-8)==='IEND';
 }
 if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;
 if(mime==='image/webp'){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),ascii=(i:number)=>String.fromCharCode(...bytes.slice(i,i+4));
  return ascii(0)==='RIFF'&&ascii(8)==='WEBP'&&view.getUint32(4,true)===bytes.length-8&&['VP8 ','VP8L','VP8X'].includes(ascii(12));
 }
 return false;
}
export function isPdfBytes(bytes:Uint8Array){
 return bytes.length<=PDF_MAX&&bytes.length>=12&&String.fromCharCode(...bytes.slice(0,5))==='%PDF-'&&new TextDecoder().decode(bytes.slice(-1024)).includes('%%EOF');
}
export async function readLimited(stream:ReadableStream<Uint8Array>,limit:number){
 const reader=stream.getReader();const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Berkas melebihi batas ukuran.');chunks.push(value);}}
 catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return bytes;
}
