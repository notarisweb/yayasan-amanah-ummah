import {z} from 'zod';
import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {articleId,articlePath} from './editorial';
type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
type Rate=(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>;
export type NewsComment={id:string;author_name:string;body:string;created_at:string|Date;reply_body?:string|null;reply_at?:string|Date|null;reply_author?:string|null};
export const COMMENT_STATES=['pending','approved','rejected'] as const;
export const commentsSchema=z.object({
 author_name:z.string().trim().min(1).max(60).refine(v=>!/[\x00-\x1f\x7f]/.test(v)),
 body:z.string().trim().min(3).max(1000).refine(v=>!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)),
 website:z.string().max(200).optional()
}).strict();
export const replySchema=z.object({id:z.uuid(),reply_body:z.string().trim().min(3).max(1000).refine(v=>!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)).nullable()}).strict();
export const deleteCommentSchema=z.object({id:z.uuid()}).strict();
export const moderateSchema=z.object({id:z.uuid(),status:z.enum(COMMENT_STATES)}).strict();
export const tagsSchema=z.string().max(2500).transform(input=>{
 const seen=new Set<string>(),out:string[]=[];
 for(const s of input.split(/[,\n]/)){const t=s.trim().replace(/\s+/g,' '),key=t.toLowerCase();if(t&&!seen.has(key)){seen.add(key);out.push(t)}}
 return out;
}).refine(v=>v.length<=30&&v.every(t=>t.length<=80),'Maksimal 30 tag, setiap tag maksimal 80 karakter.');
const db=(env:Env)=>neon(env.DATABASE_URL!);
export async function approvedComments(env:Env,postId:string):Promise<NewsComment[]>{
 return await db(env)`SELECT id,author_name,body,created_at,reply_body,reply_at,reply_author FROM news_comments WHERE post_id=${postId}::uuid AND status='approved' ORDER BY created_at DESC,id DESC LIMIT 50` as NewsComment[];
}
export function registerPublicNewsComments(app:App,rate:Rate){
 app.post('/api/public/posts/:id/comments',async c=>{
  if(!c.env.DATABASE_URL||!c.env.BETTER_AUTH_SECRET)return c.json({error:'Komentar belum tersedia.'},503);
  const id=articleId(c.req.param('id')||'');if(!id)return c.json({error:'Berita tidak ditemukan.'},404);
  if(c.req.header('Sec-Fetch-Site')==='cross-site')return c.json({error:'Permintaan tidak diizinkan.'},403);
  const form=(c.req.header('content-type')||'').split(';')[0].trim().toLowerCase()==='application/x-www-form-urlencoded';
  const value=form?await c.req.parseBody().catch(()=>null):await c.req.json().catch(()=>null);
  const p=commentsSchema.safeParse(value);
  if(!p.success)return c.json({error:'Nama panggilan atau komentar tidak valid.'},400);
  const sql=db(c.env),[post]=await sql`SELECT id,title,comments_enabled FROM posts WHERE id=${id}::uuid AND status='published'`;
  if(!post)return c.json({error:'Berita tidak ditemukan.'},404);
  const path=articlePath({id:String(post.id),title:String(post.title)});
  const finish=(status:string,http:number,message:string)=>form?c.redirect(path+'?komentar='+status+'#komentar',303):c.json({ok:http===201,message},http as 201|409|429);
  if(!post.comments_enabled)return finish('ditutup',409,'Komentar untuk berita ini ditutup.');
  if(p.data.website)return finish('terkirim',201,'Komentar menunggu moderasi.');
  if(!await rate(c,'news-comment',3,600))return finish('dibatasi',429,'Terlalu banyak komentar. Coba lagi nanti.');
  const rows=await sql`INSERT INTO news_comments(post_id,author_name,body) SELECT id,${p.data.author_name},${p.data.body} FROM posts WHERE id=${id}::uuid AND status='published' AND comments_enabled RETURNING id`;
  if(!rows.length)return finish('ditutup',409,'Komentar untuk berita ini ditutup.');
  return finish('terkirim',201,'Komentar menunggu moderasi.');
 });
}
export function registerAdminNewsComments(app:App){
 app.get('/api/admin/news-comments',async c=>{
  const m=c.get('member'),status=c.req.query('status')||'pending',statusOk=['all',...COMMENT_STATES].includes(status);
  const q=(c.req.query('q')||'').trim().slice(0,100),page=Number(c.req.query('page')||1);
  if(!statusOk||!Number.isSafeInteger(page)||page<1||page>10000)return c.json({error:'Filter tidak valid.'},400);
  const offset=(page-1)*20,sql=db(c.env),school=m.school_id;
  const [items,counts]=await Promise.all([
   sql`SELECT c.id,c.post_id,c.author_name,c.body,c.status,c.created_at,c.moderated_at,c.reply_body,c.reply_at,c.reply_author,p.title AS post_title,p.status AS post_status,s.name AS school_name FROM news_comments c JOIN posts p ON p.id=c.post_id LEFT JOIN schools s ON s.id=p.school_id WHERE (${m.role}='foundation_admin' OR p.school_id=${school}) AND (${status}='all' OR c.status=${status}) AND (${q}='' OR strpos(lower(c.author_name||' '||c.body||' '||coalesce(c.reply_body,'')||' '||p.title),lower(${q}))>0) ORDER BY c.created_at DESC,c.id DESC LIMIT 21 OFFSET ${offset}`,
   sql`SELECT c.status,count(*)::int AS count FROM news_comments c JOIN posts p ON p.id=c.post_id WHERE (${m.role}='foundation_admin' OR p.school_id=${school}) GROUP BY c.status`
  ]);
  return c.json({items:items.slice(0,20),hasNext:items.length>20,page,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.count)]))});
 });
 app.post('/api/admin/news-comments/moderate',async c=>{
  const m=c.get('member'),p=moderateSchema.safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return c.json({error:'Data moderasi tidak valid.'},400);
  const sql=db(c.env),d=p.data;
  const rows=await sql`WITH changed AS (UPDATE news_comments c SET status=${d.status},moderated_at=now(),moderated_by=${m.userId} FROM posts p WHERE c.post_id=p.id AND c.id=${d.id}::uuid AND (${m.role}='foundation_admin' OR p.school_id=${m.school_id}) RETURNING c.id), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},${'news-comment.'+d.status},id::text FROM changed) SELECT id FROM changed`;
  if(!rows.length)return c.json({error:'Komentar tidak ditemukan atau akses ditolak.'},404);
  return c.json({ok:true});
 });
 app.post('/api/admin/news-comments/reply',async c=>{
  const m=c.get('member'),p=replySchema.safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return c.json({error:'Balasan harus berisi 3–1000 karakter.'},400);
  const sql=db(c.env),{id,reply_body}=p.data;
  const [existing]=await sql`SELECT c.status FROM news_comments c JOIN posts p ON p.id=c.post_id WHERE c.id=${id}::uuid AND (${m.role}='foundation_admin' OR p.school_id=${m.school_id})`;
  if(!existing)return c.json({error:'Komentar tidak ditemukan atau akses ditolak.'},404);
  if(reply_body!==null&&existing.status!=='approved')return c.json({error:'Setujui komentar sebelum membalas.'},409);
  const author=reply_body===null?null:m.role==='foundation_admin'?'Admin Yayasan':'Admin Sekolah';
  const rows=await sql`WITH changed AS (
   UPDATE news_comments c SET reply_body=${reply_body},reply_at=CASE WHEN ${reply_body}::text IS NULL THEN NULL ELSE now() END,reply_author=${author},reply_by=${reply_body===null?null:m.userId}
   FROM posts p WHERE c.post_id=p.id AND c.id=${id}::uuid AND (${m.role}='foundation_admin' OR p.school_id=${m.school_id}) AND (${reply_body}::text IS NULL OR c.status='approved') RETURNING c.id
  ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},${reply_body===null?'news-comment.reply-remove':'news-comment.reply-save'},id::text FROM changed) SELECT id FROM changed`;
  if(!rows.length)return c.json({error:'Status telah berubah atau akses ditolak. Muat ulang daftar.'},409);
  return c.json({ok:true});
 });
 app.post('/api/admin/news-comments/delete',async c=>{
  const m=c.get('member'),p=deleteCommentSchema.safeParse(await c.req.json().catch(()=>null));
  if(!p.success)return c.json({error:'ID komentar tidak valid.'},400);
  const sql=db(c.env);
  // Remove the selected comment and its embedded reply atomically; retain only audit metadata.
  const rows=await sql`WITH removed AS (DELETE FROM news_comments c USING posts p WHERE c.post_id=p.id AND c.id=${p.data.id}::uuid AND (${m.role}='foundation_admin' OR p.school_id=${m.school_id}) RETURNING c.id), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'news-comment.delete',id::text FROM removed) SELECT id FROM removed`;
  if(!rows.length)return c.json({error:'Komentar tidak ditemukan atau akses ditolak.'},404);
  return c.json({ok:true});
 });
}
