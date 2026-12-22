import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {IMAGE_MAX,PDF_MAX,MEDIA_CAP,isPublicMedia,isDocument,isImageBytes,isPdfBytes,readLimited,mediaId,mediaPath,type MediaPurpose} from './mediaProtocol';
export interface MediaBucket {
 put(key:string,value:ArrayBuffer|Uint8Array,options?:{httpMetadata?:{contentType:string}}):Promise<unknown>;
 get(key:string):Promise<{body:ReadableStream<Uint8Array>}|null>;
}
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
type Asset={id:string;school_id:string|null;purpose:MediaPurpose;target_id:string|null;filename:string;mime:string;encoding:'gzip'|'identity';bytes:number;original_bytes:number};
const db=(env:Env)=>neon(env.DATABASE_URL!);
const scope=(m:Member,school:string|null)=>m.role==='foundation_admin'||(school!==null&&m.school_id===school);
const err=(c:any,message:string,status=400)=>c.json({error:message},status);
const objectKey=(id:string)=>'media/v1/'+id;
function decodeFilename(value:string|undefined){try{return decodeURIComponent(value||'')}catch{return ''}}
const purposeSchema=z.enum(['news','brand','employee_photo','student_photo','document','ppdb_document']);
const uploadSchema=z.object({purpose:purposeSchema,school_id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).nullable(),target_id:z.uuid().nullable(),filename:z.string().trim().min(1).max(120).refine(s=>!/[\x00-\x1f\x7f]/.test(s)),encoding:z.enum(['gzip','identity']),original_bytes:z.coerce.number().int().min(1).max(PDF_MAX),confirmed:z.literal('yes')}).strict();
export async function mediaReferenceAllowed(env:Env,value:string|undefined|null,purpose:'news'|'brand',school:string|null){
 const id=mediaId(value);if(!id)return !value||!value.startsWith('/'); // external HTTPS already validated
 const [row]=await db(env)`SELECT 1 AS ok FROM media_assets WHERE id=${id}::uuid AND purpose=${purpose} AND school_id IS NOT DISTINCT FROM ${school}::text AND status='ready'`;
 return !!row;
}
async function serve(env:Env,asset:Asset,publicAccess:boolean){
 const b=isPublicMedia(asset.purpose)?env.MEDIA_PUBLIC:env.MEDIA_PRIVATE;if(!b)return new Response('Media belum tersedia.',{status:503});
 const obj=await b.get(objectKey(asset.id));if(!obj)return new Response('Media tidak ditemukan.',{status:404});
 const body=asset.encoding==='gzip'?(obj.body as ReadableStream<BufferSource>).pipeThrough(new DecompressionStream('gzip')):obj.body;
 const headers:Record<string,string>={'Content-Type':asset.mime,'Content-Length':String(asset.original_bytes),'Cache-Control':publicAccess?'public, max-age=120':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'};
 if(asset.mime==='application/pdf')headers['Content-Disposition']='attachment; filename="dokumen.pdf"; filename*=UTF-8\'\''+encodeURIComponent(asset.filename.replace(/['()*]/g,'_'));
 return new Response(body,{headers});
}
export function registerMediaStorage(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get('/api/admin/media',async c=>{
  const m=c.get('member'),sql=db(c.env),rows=await sql`SELECT id,school_id,purpose,target_id,filename,mime,encoding,bytes,original_bytes,status,created_at FROM media_assets WHERE (${m.role}='foundation_admin' OR school_id=${m.school_id}) ORDER BY created_at DESC LIMIT 300`;
  const [budget]=await sql`SELECT allocated_bytes,allocated_objects FROM media_budget WHERE id`;
  return c.json({items:rows,used:Number(budget?.allocated_bytes||0),objects:Number(budget?.allocated_objects||0),cap:MEDIA_CAP,ready:!!(c.env.MEDIA_PUBLIC&&c.env.MEDIA_PRIVATE)});
 });
 app.post('/api/admin/media/upload',async c=>{
  const m=c.get('member'),p=uploadSchema.safeParse({purpose:c.req.query('purpose'),school_id:c.req.query('school_id')||null,target_id:c.req.query('target_id')||null,filename:decodeFilename(c.req.header('X-Media-Filename')),encoding:c.req.query('encoding'),original_bytes:c.req.query('original_bytes'),confirmed:c.req.query('confirmed')});
  if(!p.success)return err(c,'Metadata unggahan tidak valid.');
  const d=p.data;if(!scope(m,d.school_id)||(d.purpose==='brand'&&m.role!=='foundation_admin'))return err(c,'Akses unit ditolak.',403);
  if(['employee_photo','student_photo','ppdb_document'].includes(d.purpose)!==!!d.target_id)return err(c,'Pilih data yang sesuai.');
  const bucket=isPublicMedia(d.purpose)?c.env.MEDIA_PUBLIC:c.env.MEDIA_PRIVATE;if(!bucket)return err(c,'Penyimpanan media belum tersedia.',503);
  if(!await rate(c,'media-upload:'+m.userId,30,3600))return err(c,'Batas unggahan sementara tercapai.',429);
  const mime=c.req.header('content-type')?.toLowerCase()||'';
  if(isDocument(d.purpose)?mime!=='application/pdf':!['image/jpeg','image/webp',...(d.purpose==='brand'?['image/png']:[])].includes(mime))return err(c,'Gunakan foto atau dokumen PDF sesuai kategori.');
  let bytes:Uint8Array;
  try{
   if(!c.req.raw.body)return err(c,'Berkas kosong.');
   bytes=await readLimited(c.req.raw.body,isDocument(d.purpose)?PDF_MAX:IMAGE_MAX);
   if(isDocument(d.purpose)){
    const original=d.encoding==='gzip'?await readLimited(new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('gzip')),PDF_MAX):bytes;
    if(original.length!==d.original_bytes||!isPdfBytes(original)||(d.encoding==='gzip'&&bytes.length>=original.length))return err(c,'Dokumen PDF atau kompresi tidak valid.');
   }else if(d.encoding!=='identity'||d.original_bytes!==bytes.length||!isImageBytes(bytes,mime))return err(c,'Berkas foto tidak valid atau terlalu besar.');
  }catch{return err(c,'Berkas rusak atau melebihi batas ukuran.',413);}
  const id=crypto.randomUUID(),sql=db(c.env);
  const rows=await sql`SELECT * FROM reserve_media_asset(${id}::uuid,${m.userId},${d.school_id},${d.purpose},${d.target_id}::uuid,${d.filename},${mime},${d.encoding},${bytes.length},${d.original_bytes})`;
  if(!rows.length)return err(c,'Target/unit tidak valid atau batas penyimpanan tercapai.',409);
  // The reserved quota remains counted if upload or database confirmation fails:
  // no automatic release can allow untracked objects to breach the budget.
  await bucket.put(objectKey(id),bytes,{httpMetadata:{contentType:'application/octet-stream'}});
  await sql`WITH changed AS (UPDATE media_assets SET status='ready' WHERE id=${id}::uuid AND uploaded_by=${m.userId} AND status='reserved' RETURNING id) INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'media.upload',id::text FROM changed`;
  return c.json({id,url:isPublicMedia(d.purpose)?mediaPath(id):null,preview:'/api/admin/media/'+id,bytes:bytes.length},201);
 });
 app.get('/api/admin/media/:id',async c=>{
  const m=c.get('member'),id=z.uuid().safeParse(c.req.param('id'));if(!id.success)return err(c,'Media tidak ditemukan.',404);
  const [row]=await db(c.env)`SELECT * FROM media_assets WHERE id=${id.data}::uuid AND status='ready' AND (${m.role}='foundation_admin' OR school_id=${m.school_id})`;
  if(!row)return err(c,'Media tidak ditemukan.',404);
  return serve(c.env,row as Asset,false);
 });
 app.get('/api/public/media/:id',async c=>{
  const id=z.uuid().safeParse(c.req.param('id'));if(!id.success||!c.env.DATABASE_URL)return err(c,'Media tidak ditemukan.',404);
  const path=mediaPath(id.data);
  const [row]=await db(c.env)`SELECT a.* FROM media_assets a WHERE a.id=${id.data}::uuid AND a.status='ready' AND ((a.purpose='news' AND EXISTS(SELECT 1 FROM posts p WHERE p.status='published' AND (p.image_url=${path} OR strpos(p.body,']('||${path}||')')>0) AND p.school_id IS NOT DISTINCT FROM a.school_id)) OR (a.purpose='brand' AND a.school_id IS NULL AND EXISTS(SELECT 1 FROM site_settings s WHERE s.id='foundation' AND (EXISTS(SELECT 1 FROM schools u WHERE u.active=true AND (s.content->'school_media'->u.id->>'logo_url'=${path} OR s.content->'school_media'->u.id->>'photo_url'=${path})) OR s.content->>'logo_url'=${path} OR s.content->>'hero_image_url'=${path} OR (s.content->>'donation_qris_url'=${path} AND s.content->>'donation_enabled'='true') OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.content->'donation_campaigns')='array' THEN s.content->'donation_campaigns' ELSE '[]'::jsonb END) item WHERE item->>'image'=${path})))))`;
  if(!row)return err(c,'Media tidak ditemukan.',404);
  return serve(c.env,row as Asset,true);
 });
}
