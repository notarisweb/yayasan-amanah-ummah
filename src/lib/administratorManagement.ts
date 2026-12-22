import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';

type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const base='/api/admin/administrators';
const db=(env:Env)=>neon(env.DATABASE_URL!);
const err=(c:any,message:string,status=400)=>c.json({error:message},status);
const parse=async<T extends z.ZodType>(c:any,s:T)=>s.safeParse(await c.req.json().catch(()=>null));
const name=z.string().trim().min(1).max(100);
const userId=z.string().trim().min(1).max(200);
const role=z.enum(['foundation_admin','school_admin']);
const school=z.string().trim().min(1).max(80).nullable();
const scopeValid=(d:{role:z.infer<typeof role>;school_id:string|null})=>d.role==='foundation_admin'?d.school_id===null:d.school_id!==null;
export const adminInviteSchema=z.strictObject({name,email:z.string().trim().toLowerCase().pipe(z.email().max(160)),role,school_id:school}).refine(scopeValid);
export const adminEditSchema=z.strictObject({user_id:userId,name,role,school_id:school}).refine(scopeValid);
export const adminStatusSchema=z.strictObject({user_id:userId,enabled:z.boolean()});
export const adminRenewSchema=z.strictObject({user_id:userId});
export const ADMIN_MUTATION_LOCK=208421791;
// A dedicated transaction lock serializes existing-account mutations and activation.
// Re-check the acting administrator after the lock, not just in HTTP middleware.
async function invitation(){
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
 return {token,hash};
}
const link=(url:string,token:string)=>new URL('/activate-admin/#token='+token,url).href;

export function registerAdministratorManagement(app:App,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 app.get(base,async c=>{
  const m=c.get('member');if(m?.role!=='foundation_admin')return err(c,'Hanya Admin Yayasan yang dapat mengelola administrator.',403);
  const sql=db(c.env);
  const rows=await sql`SELECT m.user_id,u.name,u.email,m.role,m.school_id,m.enabled,s.name AS school_name,
   EXISTS(SELECT 1 FROM "account" a WHERE a."userId"=m.user_id AND a."providerId"='credential' AND a.password IS NOT NULL) AS activated,
   (SELECT max(v."expiresAt") FROM "verification" v JOIN "account" a ON a.id=v.id WHERE a."userId"=m.user_id AND a."providerId"='credential' AND a.password IS NULL AND v.identifier='admin-activation:v1') AS invitation_expires_at,
   u."createdAt" AS created_at
   FROM memberships m JOIN "user" u ON u.id=m.user_id LEFT JOIN schools s ON s.id=m.school_id ORDER BY m.enabled DESC,u.name,u.email`;
  return c.json({accounts:rows,currentUserId:m.userId});
 });
 app.post(base+'/invite',async c=>{
  const m=c.get('member');if(m?.role!=='foundation_admin')return err(c,'Hanya Admin Yayasan yang dapat mengundang administrator.',403);
  const p=await parse(c,adminInviteSchema);if(!p.success)return err(c,'Nama, email, peran, dan unit wajib valid.');
  if(!await rate(c,'administrator-invite',20,3600))return err(c,'Terlalu banyak undangan. Coba lagi nanti.',429);
  const d=p.data,sql=db(c.env),id=crypto.randomUUID(),accountId=crypto.randomUUID(),{token,hash}=await invitation();
  // A single atomic statement avoids a separate batch/lock query. Lock the
  // actor's membership so a concurrent disable or demotion must serialize
  // with invitation creation, while unique email constraints prevent races.
  const rows=await sql`WITH actor AS (
    SELECT user_id FROM memberships WHERE user_id=${m.userId} AND role='foundation_admin' AND enabled FOR UPDATE
   ), u AS (
    INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt")
    SELECT ${id},${d.name},${d.email},false,now(),now() FROM actor
    WHERE (${d.school_id}::text IS NULL OR EXISTS(SELECT 1 FROM schools WHERE id=${d.school_id} AND active))
      AND NOT EXISTS(SELECT 1 FROM "user" WHERE lower(email)=${d.email})
    ON CONFLICT(email) DO NOTHING RETURNING id
   ), a AS (
    INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
    SELECT ${accountId},id,'credential',id,NULL,now(),now() FROM u RETURNING id,"userId"
   ), member AS (
    INSERT INTO memberships(user_id,role,school_id,enabled) SELECT id,${d.role},${d.school_id},true FROM u RETURNING user_id
   ), v AS (
    INSERT INTO "verification"(id,identifier,value,"expiresAt","createdAt","updatedAt")
    SELECT a.id,'admin-activation:v1',${hash},now()+interval '24 hours',now(),now() FROM a JOIN member ON member.user_id=a."userId" RETURNING "expiresAt"
   ), logged AS (
    INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'administrator.invite',user_id FROM member RETURNING id
   ) SELECT "expiresAt" AS expires_at FROM v`;
  if(!rows.length)return err(c,'Undangan gagal: email sudah digunakan, unit tidak aktif, atau akses Anda berubah. Gunakan email administrator yang belum terdaftar.',409);
  return c.json({ok:true,activationUrl:link(c.req.url,token),expiresAt:rows[0].expires_at},201);
 });
 app.post(base+'/edit',async c=>{
  const m=c.get('member');if(m?.role!=='foundation_admin')return err(c,'Hanya Admin Yayasan yang dapat mengubah administrator.',403);
  const p=await parse(c,adminEditSchema);if(!p.success)return err(c,'Nama, peran, dan unit wajib valid.');
  const d=p.data;if(d.user_id===m.userId)return err(c,'Anda tidak dapat mengubah akun administrator sendiri dari menu ini.',403);
  const sql=db(c.env);
  const [,rows]=await sql.transaction([
   sql`SELECT pg_advisory_xact_lock(${ADMIN_MUTATION_LOCK}::bigint)`,
   sql`WITH actor AS (
    SELECT user_id FROM memberships WHERE user_id=${m.userId} AND role='foundation_admin' AND enabled
   ), target AS (
    SELECT user_id,role,school_id FROM memberships WHERE user_id=${d.user_id} AND user_id<>${m.userId}
    AND EXISTS(SELECT 1 FROM actor) AND (${d.school_id}::text IS NULL OR EXISTS(SELECT 1 FROM schools WHERE id=${d.school_id} AND active))
   ), changed AS (
    UPDATE memberships mem SET role=${d.role},school_id=${d.school_id} FROM target t WHERE mem.user_id=t.user_id
    RETURNING mem.user_id,(t.role IS DISTINCT FROM ${d.role} OR t.school_id IS DISTINCT FROM ${d.school_id}) AS scope_changed
   ), renamed AS (
    UPDATE "user" u SET name=${d.name},"updatedAt"=now() FROM changed WHERE u.id=changed.user_id RETURNING u.id
   ), revoked AS (
    DELETE FROM "session" WHERE "userId" IN (SELECT user_id FROM changed WHERE scope_changed) RETURNING id
   ), logged AS (
    INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'administrator.edit',id FROM renamed RETURNING id
   ) SELECT id FROM renamed`
  ]);
  return rows.length?c.json({ok:true}):err(c,'Administrator tidak ditemukan, unit tidak aktif, atau akses Anda berubah.',409);
 });
 app.post(base+'/status',async c=>{
  const m=c.get('member');if(m?.role!=='foundation_admin')return err(c,'Hanya Admin Yayasan yang dapat mengubah status.',403);
  const p=await parse(c,adminStatusSchema);if(!p.success)return err(c,'Status administrator tidak valid.');
  const d=p.data;if(d.user_id===m.userId)return err(c,'Anda tidak dapat menonaktifkan akun sendiri.',403);
  const sql=db(c.env);
  const [,rows]=await sql.transaction([
   sql`SELECT pg_advisory_xact_lock(${ADMIN_MUTATION_LOCK}::bigint)`,
   sql`WITH actor AS (
    SELECT user_id FROM memberships WHERE user_id=${m.userId} AND role='foundation_admin' AND enabled
   ), changed AS (
    UPDATE memberships mem SET enabled=${d.enabled}
    WHERE mem.user_id=${d.user_id} AND mem.user_id<>${m.userId} AND EXISTS(SELECT 1 FROM actor)
    AND (NOT ${d.enabled} OR mem.role='foundation_admin' OR EXISTS(SELECT 1 FROM schools s WHERE s.id=mem.school_id AND s.active))
    RETURNING mem.user_id
   ), revoked AS (
    DELETE FROM "session" WHERE "userId" IN (SELECT user_id FROM changed) AND NOT ${d.enabled} RETURNING id
   ), expired AS (
    UPDATE "verification" v SET "expiresAt"=now(),"updatedAt"=now() FROM "account" a,changed
    WHERE a."userId"=changed.user_id AND a.id=v.id AND v.identifier='admin-activation:v1' AND NOT ${d.enabled} RETURNING v.id
   ), logged AS (
    INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},CASE WHEN ${d.enabled} THEN 'administrator.enable' ELSE 'administrator.disable' END,user_id FROM changed RETURNING id
   ) SELECT user_id FROM changed`
  ]);
  return rows.length?c.json({ok:true}):err(c,'Administrator tidak ditemukan, unit tidak aktif, atau akses Anda berubah.',409);
 });
 app.post(base+'/renew-invitation',async c=>{
  const m=c.get('member');if(m?.role!=='foundation_admin')return err(c,'Hanya Admin Yayasan yang dapat memperbarui undangan.',403);
  const p=await parse(c,adminRenewSchema);if(!p.success)return err(c,'Administrator tidak valid.');
  if(p.data.user_id===m.userId)return err(c,'Akun sendiri tidak dapat diundang kembali.',403);
  if(!await rate(c,'administrator-invite',20,3600))return err(c,'Terlalu banyak undangan. Coba lagi nanti.',429);
  const sql=db(c.env),{token,hash}=await invitation();
  const [,rows]=await sql.transaction([
   sql`SELECT pg_advisory_xact_lock(${ADMIN_MUTATION_LOCK}::bigint)`,
   sql`WITH actor AS (
    SELECT user_id FROM memberships WHERE user_id=${m.userId} AND role='foundation_admin' AND enabled
   ), target AS (
    SELECT a.id,a."userId" FROM "account" a JOIN memberships mem ON mem.user_id=a."userId"
    WHERE a."userId"=${p.data.user_id} AND a."providerId"='credential' AND a.password IS NULL AND mem.enabled
    AND (mem.role='foundation_admin' OR EXISTS(SELECT 1 FROM schools s WHERE s.id=mem.school_id AND s.active))
    AND EXISTS(SELECT 1 FROM actor)
   ), v AS (
    INSERT INTO "verification"(id,identifier,value,"expiresAt","createdAt","updatedAt")
    SELECT id,'admin-activation:v1',${hash},now()+interval '24 hours',now(),now() FROM target
    ON CONFLICT(id) DO UPDATE SET identifier='admin-activation:v1',value=excluded.value,"expiresAt"=excluded."expiresAt","updatedAt"=now()
    RETURNING id,"expiresAt"
   ), logged AS (
    INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'administrator.renew',t."userId" FROM v JOIN target t ON t.id=v.id RETURNING id
   ) SELECT "expiresAt" AS expires_at FROM v`
  ]);
  return rows.length?c.json({ok:true,activationUrl:link(c.req.url,token),expiresAt:rows[0].expires_at}):err(c,'Undangan hanya dapat diperbarui untuk akun aktif yang belum membuat kata sandi.',409);
 });
}
