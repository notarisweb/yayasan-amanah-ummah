import {Hono} from 'hono';
import {bodyLimit} from 'hono/body-limit';
import {neon} from '@neondatabase/serverless';
import {z} from 'zod';
import {schools,knowledge,foundation} from './lib/content';
import {makeAuth} from './lib/auth';
import {hashPassword} from 'better-auth/crypto';
import {defaultSettings,readSettings,websiteSettingsSchema,donationCampaignSettingsSchema,donationPaymentSettingsSchema,postImageSchema,type SiteSettings} from './lib/settings';
import {donationReady} from './lib/donations';
import {registerDonationLedger,publicDonationSettings} from './lib/donationLedger';
import {allowedCampaignChange} from './lib/donationLedgerSchema';
import {articleDocument,type Article} from './lib/article';
import {articlePath,articleId,archiveHref,dateIso,type EditorialItem} from './lib/editorial';
import {archiveDocument,homeEditorial} from './lib/newsViews';
import {news} from './lib/content';
import {askGemini,geminiFallbackMessage} from './lib/gemini';
import {sendPendingPush,wakePush,pushConfigured,verifyPushProvider} from './lib/notifications';
import {registerMediaStorage,mediaReferenceAllowed,type MediaBucket} from './lib/mediaStorage';
export type Env={FONNTE_TOKEN?:string;MEDIA_PUBLIC?:MediaBucket;MEDIA_PRIVATE?:MediaBucket;FCM_DIAGNOSTIC_ENABLED?:string;FCM_PROJECT_ID?:string;FCM_SERVICE_ACCOUNT_JSON?:string;DATABASE_URL?:string;BETTER_AUTH_SECRET?:string;BETTER_AUTH_URL?:string;GEMINI_API_KEY?:string;GEMINI_MODEL?:string;PPDB_ENABLED?:string;ASSETS:{fetch:(req:Request)=>Promise<Response>}};
export type Member={role:'foundation_admin'|'school_admin';school_id:string|null;userId:string;name:string};
import {registerSchoolOperations,type MobileMember} from './lib/schoolOperations';
import {registerLeaveRequests} from './lib/leaveRequests';
import {registerQrAttendance} from './lib/qrAttendance';
import {registerStaffBiometrics} from './lib/staffBiometrics';
const app=new Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>();
const db=(e:Env)=>neon(e.DATABASE_URL!);
async function getSettings(e:Env):Promise<SiteSettings>{if(!e.DATABASE_URL)return defaultSettings;const rows=await db(e)`SELECT content FROM site_settings WHERE id='foundation'`;return readSettings(rows[0]?.content)}
const authReady=(e:Env)=>Boolean(e.DATABASE_URL&&e.BETTER_AUTH_SECRET&&e.BETTER_AUTH_URL);
const limit=(n=200)=>z.string().trim().min(1).max(n);
const url=z.union([z.literal(''),z.url().refine(s=>s.startsWith('https://'))]).optional();
const schoolId=limit(80);
const scoped=(m:Member,id:string|null)=>m.role==='foundation_admin'||(id!==null&&m.school_id===id);
const error=(c:any,message:string,status=400)=>c.json({error:message},status);
async function data<T extends z.ZodType>(c:any,schema:T){const obj=await c.req.json().catch(()=>null);return schema.safeParse(obj)}
async function audit(sql:ReturnType<typeof db>,m:Member,action:string,id:string){await sql`INSERT INTO audit_log(actor,action,target) VALUES(${m.userId},${action},${id})`}
app.use('/api/*',async(c,next)=>{if(c.req.method!=='GET'&&c.req.method!=='HEAD'){
 const origin=c.req.header('Origin');if(origin&&origin!==new URL(c.req.url).origin)return error(c,'Origin tidak diizinkan',403);
 if(Number(c.req.header('content-length')||0)>requestSize(c.req.path))return error(c,'Permintaan terlalu besar',413);
 }await next();if(!c.res.headers.has('Cache-Control'))c.header('Cache-Control','no-store');c.header('X-Content-Type-Options','nosniff');c.header('Referrer-Policy','strict-origin-when-cross-origin');});
const requestSize=(path:string)=>path==='/api/admin/media/upload'?3145728:path==='/api/admin/donations/campaigns'?200000:30000;
app.use('/api/*',(c,next)=>bodyLimit({maxSize:requestSize(c.req.path),onError:c=>error(c,'Permintaan terlalu besar',413)})(c,next));
app.onError((_e,c)=>error(c,'Layanan sedang tidak tersedia. Hubungi administrator.',503));
app.get('/api/health',c=>c.json({ok:true,databaseConfigured:!!c.env.DATABASE_URL,authConfigured:authReady(c.env),geminiConfigured:!!(c.env.GEMINI_API_KEY&&c.env.GEMINI_MODEL),pushConfigured:pushConfigured(c.env),mediaConfigured:!!(c.env.MEDIA_PUBLIC&&c.env.MEDIA_PRIVATE)}));
app.get('/api/public/schools',async c=>{if(!c.env.DATABASE_URL)return c.json({schools});const rows=await db(c.env)`SELECT id,name,level,location,website,phone,description FROM schools WHERE active=true ORDER BY level,name`;return c.json({schools:rows.length?rows:schools})});
app.get('/api/public/pages/:slug',async c=>{if(!c.env.DATABASE_URL)return c.json({page:null});const rows=await db(c.env)`SELECT title,body FROM pages WHERE slug=${c.req.param('slug')} AND status='published'`;return c.json({page:rows[0]||null})});
app.get('/api/public/settings',async c=>c.json({settings:await publicDonationSettings(c.env,await getSettings(c.env))}));
// Public editorial routes use only published content; legacy UUID article URLs redirect to the canonical slug.
async function latestPosts(e:Env,limit=12):Promise<EditorialItem[]>{
 if(!e.DATABASE_URL)return [];
 return await db(e)`SELECT p.id,p.title,p.category,p.summary,p.image_url,p.image_alt,p.created_at,p.updated_at,p.published_at,s.name AS school_name FROM posts p LEFT JOIN schools s ON s.id=p.school_id WHERE p.status='published' ORDER BY COALESCE(p.published_at,p.created_at) DESC,p.id DESC LIMIT ${limit}` as EditorialItem[];
}
app.get('/api/public/posts',async c=>c.json({posts:await latestPosts(c.env,30)}));
async function getPublishedPost(e:Env,id:string){if(!e.DATABASE_URL||!z.uuid().safeParse(id).success)return null;const rows=await db(e)`SELECT p.id,p.title,p.category,p.summary,p.body,p.image_url,p.image_alt,p.created_at,p.updated_at,p.published_at,p.seo_title,p.seo_description,s.name AS school_name FROM posts p LEFT JOIN schools s ON s.id=p.school_id WHERE p.id=${id}::uuid AND p.status='published'`;return (rows[0] as Article|undefined)||null}
app.get('/api/public/posts/:id',async c=>{const post=await getPublishedPost(c.env,articleId(c.req.param('id')||'')||'');return post?c.json({post}):error(c,'Berita tidak ditemukan.',404)});
app.get('/',async c=>{
 const res=await c.env.ASSETS.fetch(c.req.raw);if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))return res;
 // A short-lived browser cache and edge cache for anonymous HTML keep repeated reads light.
 let text=await res.text();const origin=new URL(c.req.url).origin;
 try{const items=await latestPosts(c.env);const editorial=String(await homeEditorial(items));text=text.replace(/<!--editorial-start-->[\s\S]*?<!--editorial-end-->/,()=> '<!--editorial-start-->'+editorial+'<!--editorial-end-->')}
 catch{/* Static official-source news stays available if Neon is temporarily asleep. */}
 text=text.replace('<!--canonical-home-->','<link rel="canonical" href="'+origin+'/">');
 const headers=new Headers(res.headers);headers.delete('content-length');headers.delete('content-encoding');headers.delete('etag');headers.set('Cache-Control','public, max-age=60');headers.set('X-Content-Type-Options','nosniff');
 return new Response(text,{status:res.status,headers});
});
app.on('GET',['/berita','/berita/'],async c=>{
 if(new URL(c.req.url).pathname==='/berita')return c.redirect('/berita/'+new URL(c.req.url).search,301);
 const q=(c.req.query('q')||'').trim().slice(0,100),category=(c.req.query('kategori')||'').trim().slice(0,60);
 const rawPage=Number(c.req.query('halaman')||'1'),page=Number.isSafeInteger(rawPage)?Math.max(1,Math.min(100,rawPage)):1,offset=(page-1)*12;
 let items:EditorialItem[]=[],categories:string[]=[];
 if(c.env.DATABASE_URL){
  const sql=db(c.env),[rows,cats]=await Promise.all([
    sql`SELECT p.id,p.title,p.category,p.summary,p.image_url,p.image_alt,p.created_at,p.updated_at,p.published_at,s.name AS school_name FROM posts p LEFT JOIN schools s ON s.id=p.school_id WHERE p.status='published' AND (${category}='' OR lower(p.category)=lower(${category})) AND (${q}='' OR strpos(lower(p.title||' '||p.summary||' '||p.category),lower(${q}))>0) ORDER BY COALESCE(p.published_at,p.created_at) DESC,p.id DESC LIMIT 13 OFFSET ${offset}`,
    sql`SELECT category FROM posts WHERE status='published' GROUP BY category ORDER BY category LIMIT 30`
  ]);items=rows as EditorialItem[];categories=cats.map(r=>String(r.category));
 }
 if(!items.length&&page===1){items=news.filter(p=>(!category||p.category.toLowerCase()===category.toLowerCase())&&(!q||[p.title,p.summary,p.category].join(' ').toLowerCase().includes(q.toLowerCase())));}
 const site=await getSettings(c.env),canonical=new URL(archiveHref(q,category,page),c.req.url).href;c.header('Cache-Control','public, max-age=60');return c.html(archiveDocument(site,items.slice(0,12),q,category,page,items.length>12&&page<100,canonical,categories));
});
app.on('GET',['/berita/:id','/berita/:id/'],async c=>{
 const post=await getPublishedPost(c.env,articleId(c.req.param('id')||'')||'');
 if(!post)return c.html('<!doctype html><html lang="id"><title>Berita tidak ditemukan</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/article.css"><main class="wrap article"><h1>Berita tidak ditemukan.</h1><a href="/berita/">Kembali ke berita yayasan</a></main></html>',404);
 const path=articlePath(post);if(new URL(c.req.url).pathname!==path)return c.redirect(path,301);
 const [site,related]=await Promise.all([getSettings(c.env),latestPosts(c.env,7)]);const canonical=new URL(path,c.req.url).href;
 c.header('X-Content-Type-Options','nosniff');c.header('Referrer-Policy','strict-origin-when-cross-origin');c.header('Cache-Control','public, max-age=60');
 c.header('Content-Security-Policy',"default-src 'self'; img-src 'self' https: data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://www.youtube-nocookie.com https://www.instagram.com https://www.tiktok.com; script-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
 return c.html(articleDocument(post,site,canonical,related.filter(p=>p.id!==post.id).slice(0,5)));
});
app.get('/robots.txt',c=>{const origin=new URL(c.req.url).origin;return c.text('User-agent: *\nDisallow: /admin/\nDisallow: /activate-admin/\nDisallow: /api/admin/\nDisallow: /api/mobile/\nDisallow: /api/auth/\nSitemap: '+origin+'/sitemap.xml\n')});
const xml=(s:string)=>s.replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[v]||v));
app.get('/sitemap.xml',async c=>{
 const origin=new URL(c.req.url).origin;
 const rows=c.env.DATABASE_URL?await db(c.env)`SELECT id,title,updated_at FROM posts WHERE status='published' ORDER BY updated_at DESC LIMIT 10000`:[];
 const entries=['/','/berita/','/ppdb/','/donasi/'].map(path=>'<url><loc>'+xml(origin+path)+'</loc></url>').concat(rows.map(p=>'<url><loc>'+xml(origin+articlePath({id:p.id,title:p.title}))+'</loc>'+(dateIso(p.updated_at)?'<lastmod>'+dateIso(p.updated_at)+'</lastmod>':'')+'</url>'));
 return c.body('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries.join('')+'</urlset>',200,{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300'});
});
app.get('/api/public/admissions',async c=>{
 if(!c.env.DATABASE_URL)return c.json({schools,cycles:[],enabled:false});
 const sql=db(c.env);const rows=await sql`SELECT id,name,level,location,website FROM schools WHERE active ORDER BY name`;
 const enabled=c.env.PPDB_ENABLED==='true';
 const cycles=enabled?await sql`SELECT id,school_id,name,opens_on,closes_on,description FROM admission_cycles WHERE published AND current_date BETWEEN opens_on AND closes_on ORDER BY opens_on`:[];
 return c.json({schools:rows,cycles,enabled});
});
const bytesToHex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function rate(c:any,scope:string,max:number,seconds:number){
 const sql=db(c.env);const ip=c.req.header('CF-Connecting-IP')||'local';
 const slot=Math.floor(Date.now()/1000/seconds);
 const key=bytesToHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope+':'+ip+':'+slot+':'+c.env.BETTER_AUTH_SECRET)));
 const rows=await sql`INSERT INTO api_usage(key,count,expires_at) VALUES(${key},1,now()+(${seconds} * interval '1 second')) ON CONFLICT(key) DO UPDATE SET count=api_usage.count+1 RETURNING count`;
 return Number(rows[0].count)<=max;
}
// The normally disabled operator commissioning route only performs a fixed FCM dry run.
app.get('/api/health/push-check',async c=>{
 if(c.env.FCM_DIAGNOSTIC_ENABLED!=='true')return error(c,'Endpoint tidak ditemukan.',404);
 if(!authReady(c.env))return error(c,'Layanan belum dikonfigurasi.',503);
 if(!await rate({...c,req:{header:()=> 'global'},env:c.env},'fcm-commissioning',2,300))return error(c,'Pemeriksaan sementara dibatasi.',429);
 const result=await verifyPushProvider(c.env);
 return c.json(result,result.verified?200:503);
});
// Invitation is provisioned by the operator; no public signup or role assignment.
app.post('/api/activate-admin',async c=>{
 if(!authReady(c.env))return error(c,'Aktivasi belum tersedia.',503);
 const p=await data(c,z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(12).max(128)}));
 if(!p.success)return error(c,'Kode aktivasi atau kata sandi tidak valid.');
 if(!await rate(c,'admin-activation',5,900))return error(c,'Terlalu banyak percobaan. Coba lagi nanti.',429);
 const digest=bytesToHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.data.token)));
 const sql=db(c.env);
 const pending=await sql`SELECT v.id FROM "verification" v JOIN "account" a ON a.id=v.id WHERE v.identifier IN ('admin-activation:v1','mobile-activation:v1') AND v.value=${digest} AND v."expiresAt">now() AND a."providerId"='credential' AND a.password IS NULL AND ((v.identifier='admin-activation:v1' AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=a."userId" AND m.role IN ('foundation_admin','school_admin'))) OR (v.identifier='mobile-activation:v1' AND EXISTS(SELECT 1 FROM mobile_profiles p WHERE p.user_id=a."userId" AND p.enabled)))`;
 if(!pending.length)return error(c,'Tautan aktivasi tidak valid, kedaluwarsa, atau sudah digunakan.',400);
 const passwordHash=await hashPassword(p.data.password);
 const rows=await sql`WITH claim AS (
 UPDATE "verification" SET "expiresAt"=now(),"updatedAt"=now()
 WHERE id=${pending[0].id} AND identifier IN ('admin-activation:v1','mobile-activation:v1') AND value=${digest} AND "expiresAt">now()
 RETURNING id
 ) UPDATE "account" a SET password=${passwordHash},"updatedAt"=now()
 FROM claim WHERE a.id=claim.id AND a.password IS NULL AND a."providerId"='credential' RETURNING a."userId"`;
 if(!rows.length)return error(c,'Tautan sudah digunakan atau kedaluwarsa.',400);
 return c.json({ok:true});
});
app.post('/api/public/applications',async c=>{
 if(c.env.PPDB_ENABLED!=='true'||!authReady(c.env))return error(c,'Pendaftaran belum dibuka.',403);
 if(!await rate(c,'ppdb',4,3600))return error(c,'Terlalu banyak permintaan. Coba lagi nanti.',429);
 const p=await data(c,z.object({cycle_id:z.uuid(),applicant_name:limit(100),guardian_name:limit(100),guardian_phone:z.string().regex(/^[+0-9 ()-]{7,25}$/),consent:z.literal(true)}));if(!p.success)return error(c,'Data pendaftaran tidak lengkap atau tidak valid.');
 const d=p.data;const reference='AU-'+crypto.randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
 const rows=await db(c.env)`INSERT INTO applications(reference,cycle_id,applicant_name,guardian_name,guardian_phone) SELECT ${reference},id,${d.applicant_name},${d.guardian_name},${d.guardian_phone} FROM admission_cycles WHERE id=${d.cycle_id}::uuid AND published AND current_date BETWEEN opens_on AND closes_on RETURNING reference`;
 return rows.length?c.json({reference},201):error(c,'Gelombang pendaftaran tidak tersedia.',409);
});
const fallback=(q:string,site:SiteSettings=defaultSettings)=>{
 const s=q.toLowerCase();if(/sekolah|unit|ra |smp|sd|mi /.test(s))return 'Unit yang tercantum di situs yayasan: '+schools.map(s=>s.name).join(', ')+'. Silakan gunakan menu Unit sekolah.';
 if(/ppdb|spmb|daftar|biaya|kuota|jadwal/.test(s))return 'Jadwal, biaya dan kuota PPDB belum dikonfirmasi di portal ini. Silakan pilih sekolah di menu PPDB atau hubungi petugas humas melalui '+site.humas_whatsapp+'.';
 if(/kontak|alamat|nomor|telepon|whatsapp|humas|\bwa\b/.test(s))return 'Kantor pusat: '+site.address+'. Kontak kantor '+site.phone+'. WhatsApp petugas Humas '+site.humas_whatsapp+'. Email '+site.email+'.';
 if(/donasi|sumbang/.test(s))return 'Tautan donasi resmi: '+site.donate+'. Pastikan informasi tujuan donasi benar sebelum melanjutkan.';
 return foundation.description+' Untuk informasi lebih lengkap silakan hubungi humas resmi.';
};
app.post('/api/public/chat',async c=>{
 const p=await data(c,z.object({messages:z.array(z.object({role:z.enum(['user','assistant']),text:limit(1000)})).min(1).max(8)}));if(!p.success)return error(c,'Pertanyaan tidak valid.');
 const question=p.data.messages.at(-1);if(!question||question.role!=='user')return error(c,'Pertanyaan tidak valid.');
 const site=await getSettings(c.env).catch(()=>defaultSettings);
 if(!c.env.GEMINI_API_KEY||!c.env.GEMINI_MODEL||!authReady(c.env))return c.json({answer:'Mode informasi dasar (Gemini belum aktif). '+fallback(question.text,site),mode:'fallback',reason:'not_configured',sources:['https://yayasanamanahummah.id/']});
 if(!await rate(c,'chat',12,3600))return error(c,'Batas percakapan sementara tercapai.',429);
 if(!await rate({...c,req:{header:()=> 'global'},env:c.env},'chat-global',200,86400))return error(c,'Layanan chat mencapai batas harian.',429);
 // Only approved public data, never student, employee, applicant or auth tables.
 const sql=db(c.env);const k=await sql`SELECT title,body,source FROM knowledge WHERE published ORDER BY updated_at DESC LIMIT 100`;
 const units=await sql`SELECT name,level,location,website,phone,description FROM schools WHERE active ORDER BY name`;
 const posts=await sql`SELECT title,summary,category FROM posts WHERE status='published' ORDER BY updated_at DESC LIMIT 15`;
 const cycles=await sql`SELECT s.name AS school,ac.name,ac.opens_on,ac.closes_on,ac.description FROM admission_cycles ac JOIN schools s ON s.id=ac.school_id WHERE ac.published AND current_date BETWEEN ac.opens_on AND ac.closes_on LIMIT 30`;
 const context=JSON.stringify({currentContact:{name:site.full_name,address:site.address,email:site.email,phone:site.phone,officeWhatsapp:site.whatsapp,humasWhatsapp:site.humas_whatsapp,humasPhone:'+'+site.humas_whatsapp.split('/').pop(),donate:site.donate},profile:knowledge,schools:units,knowledge:k,posts,ppdb:c.env.PPDB_ENABLED==='true'?cycles:[]}).slice(0,45000);
 const model=c.env.GEMINI_MODEL.replace(/^models\//,'');
 if(!/^gemini-[a-z0-9.-]+$/i.test(model))return error(c,'Model AI belum dikonfigurasi.',503);
 const result=await askGemini(c.env.GEMINI_API_KEY,model,context,p.data.messages.filter(m=>m.role==='user').map(m=>m.text));
 if(result.ok)return c.json({answer:result.answer,mode:'gemini',sources:['https://yayasanamanahummah.id/']});
 // Safe reason codes only; never return Google error details or the API key.
 console.warn('Humas Gemini fallback:',result.reason);
 return c.json({answer:geminiFallbackMessage[result.reason]+' Mode informasi dasar: '+fallback(question.text,site),mode:'fallback',reason:result.reason,sources:['https://yayasanamanahummah.id/']});
});
app.on(['GET','POST'],'/api/auth/*',async c=>{
 if(!authReady(c.env))return error(c,'Autentikasi belum dikonfigurasi.',503);
 if(!['/api/auth/sign-in/email','/api/auth/sign-out','/api/auth/get-session'].includes(new URL(c.req.url).pathname))return error(c,'Rute autentikasi tidak tersedia.',404);
 const {auth,pool}=makeAuth(c.env.DATABASE_URL!,c.env.BETTER_AUTH_SECRET!,c.env.BETTER_AUTH_URL!);
 try{return await auth.handler(c.req.raw)}finally{await pool.end()}
});
app.use('/api/admin/*',async(c,next)=>{
 if(!authReady(c.env))return error(c,'Database dan autentikasi belum dikonfigurasi.',503);
 const {auth,pool}=makeAuth(c.env.DATABASE_URL!,c.env.BETTER_AUTH_SECRET!,c.env.BETTER_AUTH_URL!);
 try{const session=await auth.api.getSession({headers:c.req.raw.headers});if(!session)return error(c,'Silakan masuk terlebih dahulu.',401);
 const rows=await db(c.env)`SELECT role,school_id FROM memberships WHERE user_id=${session.user.id}`;if(!rows.length)return error(c,'Akun belum memiliki hak akses.',403);c.set('member',{role:rows[0].role,school_id:rows[0].school_id,userId:session.user.id,name:session.user.name} as Member);await next();}finally{await pool.end()}
});
// Durable, foundation-admin-only support check. Does not send a notification.
app.post('/api/admin/notifications/provider-check',async c=>{
 if(c.get('member').role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);
 if(!await rate({...c,req:{header:()=> 'global'},env:c.env},'fcm-admin-check',2,300))return error(c,'Pemeriksaan sementara dibatasi.',429);
 const result=await verifyPushProvider(c.env);return c.json(result,result.verified?200:503);
});
app.get('/api/admin/dashboard',async c=>{
 const sql=db(c.env),m=c.get('member'),id=m.school_id;
 const [units,staff,students,posts,kb,cycles,applications,pages,settings]=await Promise.all([
 sql`SELECT * FROM schools WHERE (${id}::text IS NULL OR id=${id}) ORDER BY name`,
 sql`SELECT e.*,(SELECT a.id FROM media_assets a WHERE a.target_id=e.id AND a.school_id=e.school_id AND a.purpose='employee_photo' AND a.status='ready' ORDER BY a.created_at DESC LIMIT 1) AS profile_photo_id FROM employees e WHERE (${id}::text IS NULL OR e.school_id=${id}) ORDER BY e.created_at DESC LIMIT 200`,
 sql`SELECT s.*,(SELECT a.id FROM media_assets a WHERE a.target_id=s.id AND a.school_id=s.school_id AND a.purpose='student_photo' AND a.status='ready' ORDER BY a.created_at DESC LIMIT 1) AS profile_photo_id FROM students s WHERE (${id}::text IS NULL OR s.school_id=${id}) ORDER BY s.created_at DESC LIMIT 200`,
 sql`SELECT * FROM posts WHERE (${id}::text IS NULL OR school_id=${id}) ORDER BY updated_at DESC LIMIT 100`,
 sql`SELECT * FROM knowledge WHERE (${id}::text IS NULL OR school_id=${id}) ORDER BY updated_at DESC LIMIT 100`,
 sql`SELECT * FROM admission_cycles WHERE (${id}::text IS NULL OR school_id=${id}) ORDER BY opens_on DESC LIMIT 100`,
 sql`SELECT a.*,s.school_id FROM applications a JOIN admission_cycles s ON s.id=a.cycle_id WHERE (${id}::text IS NULL OR s.school_id=${id}) ORDER BY a.created_at DESC LIMIT 200`,
 m.role==='foundation_admin'?sql`SELECT * FROM pages ORDER BY slug`:Promise.resolve([]),
 m.role==='foundation_admin'?getSettings(c.env):Promise.resolve(null)
 ]);return c.json({member:m,schools:units,employees:staff,students,posts,knowledge:kb,cycles,applications,pages,settings});
});
app.post('/api/admin/schools',async c=>{const m=c.get('member');if(m.role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);
 const p=await data(c,z.object({id:z.string().regex(/^[a-z0-9-]{2,80}$/),name:limit(100),level:z.enum(['RA','SD / MI','SMP','Lainnya']),location:limit(150),website:url,description:z.string().max(1500).optional()}));if(!p.success)return error(c,'Data sekolah tidak valid.');const d=p.data;
 const sql=db(c.env);await sql`INSERT INTO schools(id,name,level,location,website,description) VALUES(${d.id},${d.name},${d.level},${d.location},${d.website||null},${d.description||''}) ON CONFLICT(id) DO UPDATE SET name=excluded.name,level=excluded.level,location=excluded.location,website=excluded.website,description=excluded.description`;await audit(sql,m,'school.save',d.id);return c.json({ok:true})});
app.post('/api/admin/people/:kind',async c=>{const m=c.get('member'),kind=c.req.param('kind');const p=await data(c,z.object({school_id:schoolId,name:limit(100),detail:limit(100),status:z.enum(['aktif','nonaktif']).default('aktif')}));if(!p.success)return error(c,'Data tidak valid.');const d=p.data;if(!scoped(m,d.school_id))return error(c,'Akses unit ditolak.',403);const sql=db(c.env),id=crypto.randomUUID();
 if(kind==='employees')await sql`INSERT INTO employees(id,school_id,name,position,status) VALUES(${id},${d.school_id},${d.name},${d.detail},${d.status})`;
 else if(kind==='students')await sql`INSERT INTO students(id,school_id,name,class_name,status) VALUES(${id},${d.school_id},${d.name},${d.detail},${d.status})`;else return error(c,'Tipe tidak valid.',404);
 await audit(sql,m,kind+'.create',id);return c.json({ok:true},201)});
app.post('/api/admin/pages',async c=>{const m=c.get('member');if(m.role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);const p=await data(c,z.object({slug:z.enum(['home-hero','home-profile','home-cta']),title:limit(120),body:limit(1000),status:z.enum(['draft','published'])}));if(!p.success)return error(c,'Data halaman tidak valid.');const d=p.data,sql=db(c.env);await sql`INSERT INTO pages(slug,title,body,status) VALUES(${d.slug},${d.title},${d.body},${d.status}) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,body=excluded.body,status=excluded.status,updated_at=now()`;await audit(sql,m,'page.save',d.slug);return c.json({ok:true})});
// Persist only this module's keys. JSONB merge is atomic, so changing website
// branding, campaign records or QRIS cannot accidentally overwrite each other.
async function saveSettingScope(sql:ReturnType<typeof db>,m:Member,patch:Partial<SiteSettings>,action:string){
 const initial=JSON.stringify({...defaultSettings,...patch});
 const [row]=await sql`INSERT INTO site_settings(id,content) VALUES('foundation',${initial}::jsonb) ON CONFLICT(id) DO UPDATE SET content=site_settings.content||${JSON.stringify(patch)}::jsonb,updated_at=now() RETURNING content`;
 await audit(sql,m,action,'foundation');return readSettings(row.content);
}
app.post('/api/admin/settings',async c=>{
 const m=c.get('member');if(m.role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);
 const p=await data(c,websiteSettingsSchema);if(!p.success)return error(c,'Pengaturan website tidak valid.');
 if(!(await Promise.all([p.data.logo_url,p.data.hero_image_url].map(v=>mediaReferenceAllowed(c.env,v,'brand',null)))).every(Boolean))return error(c,'Media publik tidak valid.',403);
 return c.json({ok:true,settings:await saveSettingScope(db(c.env),m,p.data,'settings.save')});
});
app.post('/api/admin/donations/campaigns',async c=>{
 const m=c.get('member');if(m.role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);
 const p=await data(c,donationCampaignSettingsSchema);if(!p.success)return error(c,'Periksa data program donasi.');
 if(!(await Promise.all([...new Set(p.data.donation_campaigns.map(v=>v.image))].map(v=>mediaReferenceAllowed(c.env,v,'brand',null)))).every(Boolean))return error(c,'Media program tidak valid.',403);
 const sql=db(c.env),[current]=await sql`SELECT content FROM site_settings WHERE id='foundation'`;
 const old=readSettings(current?.content);if(!allowedCampaignChange(old.donation_campaigns,p.data.donation_campaigns))return error(c,'Program yang sudah disimpan hanya dapat ditutup. Saldo awal tidak dapat diubah.',409);
 const patch=JSON.stringify(p.data),initial=JSON.stringify({...defaultSettings,...p.data});
 const previous=JSON.stringify(current?.content?.donation_campaigns??null);
 const [row]=await sql`INSERT INTO site_settings(id,content) VALUES('foundation',${initial}::jsonb)
 ON CONFLICT(id) DO UPDATE SET content=site_settings.content||${patch}::jsonb,updated_at=now()
 WHERE coalesce(site_settings.content->'donation_campaigns','null'::jsonb)=${previous}::jsonb RETURNING content`;
 if(!row)return error(c,'Program telah diubah admin lain. Muat ulang dashboard.',409);
 await audit(sql,m,'donations.campaigns.save','foundation');return c.json({ok:true,settings:readSettings(row.content)});
});
app.post('/api/admin/donations/payment',async c=>{
 const m=c.get('member');if(m.role!=='foundation_admin')return error(c,'Akses yayasan diperlukan.',403);
 const p=await data(c,donationPaymentSettingsSchema);if(!p.success)return error(c,'Periksa pengaturan QRIS dan WhatsApp.');
 if(p.data.donation_enabled&&!donationReady(p.data))return error(c,'Lengkapi QRIS dan WhatsApp admin donasi sebelum aktivasi.');
 if(!await mediaReferenceAllowed(c.env,p.data.donation_qris_url,'brand',null))return error(c,'Media QRIS tidak valid.',403);
 return c.json({ok:true,settings:await saveSettingScope(db(c.env),m,p.data,'donations.payment.save')});
});
registerDonationLedger(app,getSettings,rate);
app.get('/api/admin/posts/:id/preview',async c=>{
 const id=articleId(c.req.param('id')||''),m=c.get('member');if(!id)return error(c,'Berita tidak ditemukan.',404);
 const rows=await db(c.env)`SELECT p.id,p.title,p.category,p.summary,p.body,p.image_url,p.image_alt,p.created_at,p.updated_at,p.published_at,p.seo_title,p.seo_description,s.name AS school_name FROM posts p LEFT JOIN schools s ON s.id=p.school_id WHERE p.id=${id}::uuid AND (${m.role}='foundation_admin' OR p.school_id=${m.school_id})`;
 if(!rows.length)return error(c,'Berita tidak ditemukan.',404);
 const post=rows[0] as Article,site=await getSettings(c.env);c.header('Cache-Control','private, no-store');c.header('X-Robots-Tag','noindex, nofollow');
 c.header('Content-Security-Policy',"default-src 'self'; img-src 'self' https: data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://www.youtube-nocookie.com https://www.instagram.com https://www.tiktok.com; script-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
 return c.html(articleDocument(post,site,new URL(articlePath(post),c.req.url).href,[],true));
});
app.post('/api/admin/posts',async c=>{const m=c.get('member'),p=await data(c,z.object({id:z.uuid().optional(),school_id:schoolId.nullable(),title:limit(160),category:limit(60),summary:limit(400),body:limit(12000),image_url:postImageSchema,image_alt:z.string().trim().max(220).optional(),seo_title:z.string().trim().max(70).optional(),seo_description:z.string().trim().max(160).optional(),status:z.enum(['draft','published'])}));if(!p.success)return error(c,'Konten tidak valid.');const d=p.data;if(!scoped(m,d.school_id))return error(c,'Akses unit ditolak.',403);const sql=db(c.env),id=d.id||crypto.randomUUID();const old=d.id?await sql`SELECT school_id FROM posts WHERE id=${id}::uuid`:[];if(d.id&&(!old.length||!scoped(m,old[0].school_id)))return error(c,'Akses ditolak.',403);
 if(!await mediaReferenceAllowed(c.env,d.image_url,'news',d.school_id))return error(c,'Media berita bukan untuk unit ini.',403);
 await sql`INSERT INTO posts(id,school_id,title,category,summary,body,image_url,image_alt,status,seo_title,seo_description,published_at) VALUES(${id},${d.school_id},${d.title},${d.category},${d.summary},${d.body},${d.image_url||null},${d.image_alt||null},${d.status},${d.seo_title||null},${d.seo_description||null},CASE WHEN ${d.status}='published' THEN now() ELSE NULL END) ON CONFLICT(id) DO UPDATE SET school_id=excluded.school_id,title=excluded.title,category=excluded.category,summary=excluded.summary,body=excluded.body,image_url=excluded.image_url,image_alt=excluded.image_alt,status=excluded.status,seo_title=excluded.seo_title,seo_description=excluded.seo_description,published_at=COALESCE(posts.published_at,CASE WHEN posts.status='draft' AND excluded.status='published' THEN now() END),updated_at=now()`;await audit(sql,m,'post.save',id);if(d.status==='published')wakePush(c);return c.json({ok:true})});
app.post('/api/admin/knowledge',async c=>{const m=c.get('member'),p=await data(c,z.object({id:z.uuid().optional(),school_id:schoolId.nullable(),title:limit(160),body:limit(6000),source:url,published:z.boolean()}));if(!p.success)return error(c,'Pengetahuan tidak valid.');const d=p.data;if(!scoped(m,d.school_id))return error(c,'Akses unit ditolak.',403);const sql=db(c.env),id=d.id||crypto.randomUUID();const old=d.id?await sql`SELECT school_id FROM knowledge WHERE id=${id}::uuid`:[];if(d.id&&(!old.length||!scoped(m,old[0].school_id)))return error(c,'Akses ditolak.',403);
 await sql`INSERT INTO knowledge(id,school_id,title,body,source,published) VALUES(${id},${d.school_id},${d.title},${d.body},${d.source||null},${d.published}) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,source=excluded.source,published=excluded.published,updated_at=now()`;await audit(sql,m,'knowledge.save',id);return c.json({ok:true})});
app.post('/api/admin/cycles',async c=>{const m=c.get('member'),p=await data(c,z.object({school_id:schoolId,name:limit(100),opens_on:z.iso.date(),closes_on:z.iso.date(),description:z.string().max(2000),published:z.boolean()}));if(!p.success||p.data.closes_on<p.data.opens_on)return error(c,'Tanggal atau data gelombang tidak valid.');const d=p.data;if(!scoped(m,d.school_id))return error(c,'Akses unit ditolak.',403);const sql=db(c.env);const rows=await sql`INSERT INTO admission_cycles(school_id,name,opens_on,closes_on,description,published) VALUES(${d.school_id},${d.name},${d.opens_on},${d.closes_on},${d.description},${d.published}) RETURNING id`;await audit(sql,m,'cycle.create',rows[0].id);return c.json({ok:true},201)});
app.post('/api/admin/applications/status',async c=>{const m=c.get('member'),p=await data(c,z.object({id:z.uuid(),status:z.enum(['submitted','reviewing','verified','withdrawn'])}));if(!p.success)return error(c,'Status tidak valid.');const d=p.data,sql=db(c.env);const rows=await sql`UPDATE applications a SET status=${d.status} FROM admission_cycles ac WHERE a.cycle_id=ac.id AND a.id=${d.id}::uuid AND (${m.school_id}::text IS NULL OR ac.school_id=${m.school_id}) RETURNING a.id`;if(!rows.length)return error(c,'Pendaftaran tidak ditemukan.',404);await audit(sql,m,'application.status',d.id);return c.json({ok:true})});
registerSchoolOperations(app,rate);
registerLeaveRequests(app,rate);
registerQrAttendance(app,rate);
registerStaffBiometrics(app,rate);
registerMediaStorage(app,rate);
app.notFound(c=>error(c,'Endpoint tidak ditemukan.',404));
export default {fetch:app.fetch,scheduled(_controller:unknown,env:Env,ctx:{waitUntil:(p:Promise<unknown>)=>void}){ctx.waitUntil(sendPendingPush(env))}};
