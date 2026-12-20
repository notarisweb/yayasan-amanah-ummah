// Test only the disposable amanah_qa database on an isolated Neon branch.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {neon,Pool} from '@neondatabase/serverless';
import {hashPassword} from 'better-auth/crypto';
import worker from '../src/worker.ts';
const databaseURL=process.env.QA_DATABASE_URL;
assert(databaseURL&&new URL(databaseURL).pathname==='/amanah_qa');
const sql=neon(databaseURL);assert.equal((await sql`SELECT current_database() AS db`)[0].db,'amanah_qa');
const pool=new Pool({connectionString:databaseURL,max:2}),connect=Pool.prototype.connect,end=Pool.prototype.end;
Pool.prototype.connect=function(...args){return connect.apply(pool,args)};Pool.prototype.end=function(...args){return this===pool?end.apply(this,args):Promise.resolve()};
const suffix=randomBytes(4).toString('hex'),school='student-qa-'+suffix,other='student-other-'+suffix,inactive='student-inactive-'+suffix;
const origin='https://qa.example.test',password='QA-'+randomBytes(20).toString('hex'),env={DATABASE_URL:databaseURL,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
const cookie=new Map();let pass=0;
async function call(path,body,actor='school',expected=200,binary=false){
 const h=new Headers({Origin:origin,'CF-Connecting-IP':actor==='school'?'192.0.2.55':'192.0.2.56'});if(cookie.has(actor))h.set('Cookie',cookie.get(actor));if(body!==undefined)h.set('Content-Type','application/json');
 const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:h,body:body===undefined?undefined:JSON.stringify(body)}),env,{});
 const sc=r.headers.getSetCookie?.()||[];if(sc.length)cookie.set(actor,sc.map(x=>x.split(';')[0]).join('; '));
 const d=binary?new Uint8Array(await r.arrayBuffer()):await r.json().catch(()=>({}));
 if(r.status!==expected){console.log('FAIL',path,r.status,d.error);throw Error('Unexpected status '+r.status+' expected '+expected)}
 pass++;console.log('PASS',path,r.status);return d;
}
try{
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic staff QA','RA','QA',true),(${other},'Other school QA','RA','QA',true),(${inactive},'Inactive school QA','RA','QA',false)`;
 const legacy=randomUUID();
 await sql`INSERT INTO students(id,school_id,name,class_name,status) VALUES(${legacy}::uuid,${school},'Legacy QA Student','QA A','aktif')`;
 const hashed=await hashPassword(password);
 for(const [role,unit,actor] of [['school_admin',school,'school'],['foundation_admin',null,'admin']]){
  const id=randomUUID(),email=actor+'-staff-'+suffix+'@example.test';
  await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${id},'Synthetic QA',${email},true,now(),now())`;
  await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${id},'credential',${id},${hashed},now(),now())`;
  await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${id},${role},${unit})`;
  await call('/api/auth/sign-in/email',{email,password},actor);
 }
 const path='/api/admin/people/students',imp=path+'/import';
 const make=(i)=>({row:i+2,name:'Synthetic QA Student '+i,nis:'NIS'+i,nisn:String(i+1).padStart(10,'0'),class_name:'QA A',gender:'P',birth_place:'QA',birth_date:'2018-01-01',address:'Synthetic QA only',guardian_name:'Synthetic QA Guardian',guardian_phone:'080000000000',guardian_relation:'Wali',guardian_email:'qa@example.test',enrolled_on:'2026-07-01',status:'aktif'});
 const rows=Array.from({length:500},(_,i)=>make(i));
 await call(path,undefined,'anon',401);await call(path+'?school_id='+other,undefined,'school',403);
 const file=await call(path+'/template',undefined,'school',200,true);assert.equal(file[0],80);assert.equal(file[1],75);
 await call(imp,{school_id:other,rows,commit:true},'school',403);
 await call(imp,{school_id:inactive,rows,commit:true},'admin',409);
 await call(imp,{school_id:school,rows:[{...make(0),nisn:'123'}],commit:true},'school',400);
 const preview=await call(imp,{school_id:school,rows,commit:false});assert.equal(preview.ready,500);assert.equal((await sql`SELECT count(*)::int AS count FROM students WHERE school_id=${school}`)[0].count,1);
 const commit=await call(imp,{school_id:school,rows,commit:true},'school',201);assert.equal(commit.inserted,500);
 const retry=await call(imp,{school_id:school,rows,commit:true},'school',201);assert.equal(retry.inserted,0);assert.equal(retry.skipped.length,500);
 const list=await call(path+'?school_id='+school+'&page=11');assert.equal(list.total,501);assert.equal(list.rows.length,1);assert(!('address' in list.rows[0]));assert(!('guardian_phone' in list.rows[0]));
 const old=await call(path+'/profile/'+legacy);assert.equal(old.student.birth_date,null);
 const updated={...make(900),id:legacy,school_id:school,name:'Legacy QA Edited'};
 await call(path+'/profile',updated,'school');
 const read=await call(path+'/profile/'+legacy);assert.equal(read.student.guardian_phone,'080000000000');assert.equal(read.student.birth_date,'2018-01-01');assert.equal(read.student.name,'Legacy QA Edited');
 await call(path+'/profile',{...make(0),school_id:school},'school',409);
 await call(path+'/profile',{...make(999),school_id:school},'school',201);
 const dash=await call('/api/admin/dashboard');assert(!('guardian_phone' in dash.students[0]));assert(!('address' in dash.students[0]));
 assert.equal((await sql`SELECT count(*)::int AS count FROM audit_log WHERE target=${school} AND action='students.import'`)[0].count,1);
 console.log('STUDENT QA COMPLETE',pass,'requests; 500 insert, retry skipped 500, pagination and profile privacy verified');
}finally{Pool.prototype.connect=connect;Pool.prototype.end=end;await pool.end()}
