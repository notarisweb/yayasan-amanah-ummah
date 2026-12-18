// Attendance evidence only. This module deliberately does not claim face matching or liveness.
export const PHOTO_RETENTION_DAYS = 60;
export const PHOTO_RETENTION_SECONDS = PHOTO_RETENTION_DAYS * 86400;
export const PHOTO_PREFIX = 'attendance-evidence/v1/';
export const MAX_PHOTO_BYTES = 384 * 1024;
export interface AttendancePhotoBucket {
  put(key:string, value:ArrayBuffer|Uint8Array, options?:{httpMetadata:{contentType:string}}):Promise<unknown>;
  get(key:string):Promise<{body:ReadableStream<Uint8Array>}|null>;
  delete(key:string):Promise<void>;
}
export function photoKey(id:string) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Invalid evidence ID');
  return PHOTO_PREFIX+id.toLowerCase()+'.jpg';
}
export function photoExpiresAt(created:Date):Date {return new Date(created.getTime()+PHOTO_RETENTION_SECONDS*1000);}
export function photoAvailable(expires:string|Date, now=new Date()) {
  const t=new Date(expires).getTime();
  return Number.isFinite(t)&&now.getTime()<t;
}
// Strip JPEG APP metadata and comments before storing, including EXIF/GPS.
// Only accept a bounded JPEG; this is not a detector of faces or fake images.
export function decodeAttendancePhoto(base64:string):Uint8Array {
  if(!base64||base64.length>Math.ceil(MAX_PHOTO_BYTES/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(base64))throw Error('Foto JPG terlalu besar atau tidak valid.');
  const data=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  if(data.length<16||data.length>MAX_PHOTO_BYTES||data[0]!==0xff||data[1]!==0xd8||data.at(-2)!==0xff||data.at(-1)!==0xd9)throw Error('Foto JPG tidak valid.');
  const out:number[]=[0xff,0xd8];let i=2,hasFrame=false;
  while(i+4<=data.length) {
    if(data[i]!==0xff)throw Error('Segmen JPG tidak valid.');
    const marker=data[i+1],len=(data[i+2]<<8)|data[i+3],end=i+2+len;
    if(len<2||end>data.length-2)throw Error('Segmen JPG tidak valid.');
    if(marker===0xc0||marker===0xc2){
      if(len<8)throw Error('Ukuran JPG tidak valid.');
      const h=(data[i+5]<<8)|data[i+6],w=(data[i+7]<<8)|data[i+8];
      if(!h||!w||h>1600||w>1600)throw Error('Resolusi JPG maksimal 1600 piksel.');
      hasFrame=true;
    }
    if(marker===0xda){
      if(!hasFrame)throw Error('Foto JPG tidak valid.');
      // Camera-generated baseline JPEG is expected; reject additional scans/segments
      // except escaped 0xff and restart markers to prevent trailing metadata.
      for(let j=end;j<data.length-2;j++)if(data[j]===0xff){
        const next=data[++j];if(next!==0&&!(next>=0xd0&&next<=0xd7))throw Error('Gunakan JPG kamera baseline.');
      }
      return Uint8Array.from([...out,...data.slice(i)]);
    }
    if(!(marker>=0xe0&&marker<=0xef)&&marker!==0xfe)out.push(...data.slice(i,end));
    i=end;
  }
  throw Error('Foto JPG tidak valid.');
}
export async function putAttendancePhoto(bucket:AttendancePhotoBucket,id:string,photo:Uint8Array){
  await bucket.put(photoKey(id),photo,{httpMetadata:{contentType:'image/jpeg'}});
}
export async function getAttendancePhoto(bucket:AttendancePhotoBucket,id:string,expires:string|Date,now=new Date()) {
  if(!photoAvailable(expires,now))return null;
  return bucket.get(photoKey(id));
}
