// Integration tests are restricted to the isolated amanah_qa database. No production comments.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {neon,Pool} from '@neondatabase/serverless';
import {hashPassword} from 'better-auth/crypto';
import worker from '../src/worker.ts';
import {articlePath} from '../src/lib/editorial.ts';
const db=process.env.QA_DATABASE_URL;assert(db&&new URL(db).pathname==='/amanah_qa');const sql=neon(db);assert.equal((await sql`SELECT current_database() AS db`)[0].db,'amanah_qa');
const pool=new Pool({connectionString:db,max:2}),connect=Pool.prototype.connect,end=Pool.prototype.end;Pool.prototype.connect=function(...args){return connect.apply(pool,args)};Pool.prototype.end=function(...args){return this===pool?end.apply(this,args):Promise.resolve()};
const suffix=randomBytes(4).toString('hex'),school='news-a-'+suffix,other='news-b-'+suffix,origin='https://qa.example.test',password='QA-'+randomBytes(20).toString('hex'),env={DATABASE_URL:db,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};const cookies=new Map();
let n=0;const test=(v,name)=>{assert(v,name);console.log('PASS',++n,name)};
async function call(path,{body,actor='public',status=200,form=false,ip='192.0.2.50',site='same-origin'}={}){
 const h=new Headers({Origin:origin,'CF-Connecting-IP':ip,'Sec-Fetch-Site':site});if(cookies.has(actor))h.set('Cookie',cookies.get(actor));if(body!==undefined)h.set('Content-Type',form?'application/x-www-form-urlencoded':'application/json');
 const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:h,body:body===undefined?undefined:form?new URLSearchParams(body):JSON.stringify(body)}),env,{});const sc=r.headers.getSetCookie?.()||[];if(sc.length)cookies.set(actor,sc.map(x=>x.split(';')[0]).join('; '));const raw=await r.text();let d;try{d=JSON.parse(raw)}catch{d=raw}
 if(r.status!==status){console.log('FAIL',path,r.status,typeof d==='object'?d.error:'HTML');throw Error('Expected '+status)}return {d,r}
}
try{
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic news QA','RA','QA',true),(${other},'Other news QA','RA','QA',true)`;
 const hashed=await hashPassword(password);for(const [actor,unit] of [['school',school],['other',other],['foundation',null]]){const uid=randomUUID(),email=actor+'-'+suffix+'@example.test';await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${uid},'Synthetic QA',${email},true,now(),now())`;await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${uid},'credential',${uid},${hashed},now(),now())`;await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${uid},${unit?'school_admin':'foundation_admin'},${unit})`;await call('/api/auth/sign-in/email',{body:{email,password},actor})}
 const postId=randomUUID(),foreignId=randomUUID(),draftId=randomUUID(),title='Synthetic news '+suffix,tag='QA Tag '+suffix;
 await sql`INSERT INTO posts(id,school_id,title,category,summary,body,status,published_at,tags) VALUES(${postId},${school},${title},'Pendidikan','QA summary','QA body','published',now(),ARRAY[${tag}]::text[]),(${foreignId},${other},'Other QA','Pendidikan','QA summary','QA body','published',now(),'{}'),(${draftId},${school},'QA Draft','Pendidikan','QA summary','QA body','draft',null,'{}')`;
 const endpoint='/api/public/posts/'+postId+'/comments',article=articlePath({id:postId,title}),comment={author_name:'QA '+suffix,body:'<script>QA'+suffix+'</script>'},admin='/api/admin/news-comments';
 await call(admin,{status:401});test(true,'unauthenticated moderation denied');
 await call('/api/public/posts/'+draftId+'/comments',{body:comment,status:404});test(true,'draft comments denied');
 await call(endpoint,{body:{...comment,status:'approved'},status:400});test(true,'cannot self-approve');
 await call(endpoint,{body:comment,site:'cross-site',status:403});test(true,'cross-site submission denied');
 await call(endpoint,{body:{...comment,website:'spam'},status:201});test(!(await sql`SELECT 1 FROM news_comments WHERE post_id=${postId}`).length,'honeypot silently drops spam');
 const submitted=await call(endpoint,{body:comment,form:true,status:303});test(submitted.r.headers.get('location')===article+'?komentar=terkirim#komentar','native form success redirect');
 const pending=(await call(admin+'?q='+suffix,{actor:'school'})).d;test(pending.items.length===1&&pending.items[0].status==='pending','pending in school moderation dashboard');
 const id=pending.items[0].id;
 test(!(await call(article)).d.includes('QA'+suffix+'&lt;/script&gt;'),'pending is not public');
 test((await call(admin+'?status=all&q='+suffix,{actor:'other'})).d.items.length===0,'other school cannot list comment');
 await call(admin+'/moderate',{body:{id,status:'approved'},actor:'other',status:404});test(true,'other school cannot approve');
 await call(admin+'/moderate',{body:{id,status:'approved'},actor:'foundation'});const approved=(await call(article)).d;test(approved.includes('&lt;script&gt;QA'+suffix+'&lt;/script&gt;')&&!approved.includes('<script>QA'+suffix),'approved public, escaped XSS');
 await call(admin+'/moderate',{body:{id,status:'rejected'},actor:'school'});test(!(await call(article)).d.includes('QA'+suffix+'&lt;/script&gt;'),'rejected hidden');
 test((await call(admin+'?status=rejected&q='+suffix,{actor:'foundation'})).d.items.some(x=>x.id===id),'foundation sees rejected');
 await call(admin+'/moderate',{body:{id,status:'pending'},actor:'foundation'});test((await call(admin+'?q='+suffix,{actor:'school'})).d.items[0].status==='pending','hold pending again');
 test((await call('/berita/?tag='+encodeURIComponent(tag.toUpperCase()))).d.includes(title),'case-insensitive tag filter');
 const postBody={id:postId,school_id:school,title,category:'Pendidikan',summary:'QA summary',body:'QA body',image_url:'',status:'draft',tags:'Tag baru, tag Baru, lain',comments_enabled:false};
 await call('/api/admin/posts',{actor:'school',body:postBody});let [saved]=await sql`SELECT tags,comments_enabled FROM posts WHERE id=${postId}`;test(saved.tags.join('|')==='Tag baru|lain'&&!saved.comments_enabled,'CMS saves tags and disabled comments');
 await sql`UPDATE posts SET status='published' WHERE id=${postId}`;await call(endpoint,{body:comment,status:409});test(!(await call(article)).d.includes('name="author_name"'),'closed comments deny submission and hide form');
 delete postBody.tags;delete postBody.comments_enabled;await call('/api/admin/posts',{actor:'school',body:postBody});[saved]=await sql`SELECT tags,comments_enabled FROM posts WHERE id=${postId}`;test(saved.tags.join('|')==='Tag baru|lain'&&!saved.comments_enabled,'old clients preserve settings');
 await call('/api/admin/posts',{actor:'school',body:{...postBody,tags:'',comments_enabled:true}});[saved]=await sql`SELECT tags,comments_enabled FROM posts WHERE id=${postId}`;test(saved.tags.length===0&&saved.comments_enabled,'CMS clears tags and reopens comments');
 await sql`UPDATE posts SET status='published' WHERE id=${postId}`;for(let i=0;i<3;i++)await call(endpoint,{body:comment,ip:'192.0.2.51',status:201});await call(endpoint,{body:comment,ip:'192.0.2.51',status:429});test(true,'spam rate limit');
 test((await sql`SELECT count(*)::int AS count FROM audit_log WHERE target=${id} AND action LIKE 'news-comment.%'`)[0].count===3,'audit logs moderation');
 console.log('Integration pass:',n);
}finally{await end.call(pool)}
