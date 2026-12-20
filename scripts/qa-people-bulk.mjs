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
const suffix=randomBytes(4).toString('hex'),school='staff-qa-'+suffix,other='staff-other-'+suffix,inactive='staff-inactive-'+suffix;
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
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic bulk QA','RA','QA',true),(${other},'Other bulk QA','RA','QA',true)`;
 const hashed=await hashPassword(password),uid=randomUUID(),email='bulk-'+suffix+'@example.test';
 await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${uid},'Synthetic QA',${email},true,now(),now())`;
 await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${uid},'credential',${uid},${hashed},now(),now())`;
 await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${uid},'school_admin',${school})`;
 await call('/api/auth/sign-in/email',{email,password},'school');
 for(const kind of ['students','employees']){
  const path='/api/admin/people/'+kind,student=kind==='students';
  const a=randomUUID(),b=randomUUID(),foreign=randomUUID(),ids=[a,b];
  if(student)await sql`INSERT INTO students(id,school_id,name,class_name,status,nisn,guardian_phone) VALUES(${a},${school},'Bulk QA A','1A','aktif','0012345678','081234567890'),(${b},${school},'Bulk QA B','1A','aktif','0012345679','081234567891'),(${foreign},${other},'Foreign QA','1A','aktif',null,null)`;
  else await sql`INSERT INTO employees(id,school_id,name,position,status,nip,whatsapp) VALUES(${a},${school},'Bulk QA A','Guru','aktif','000000000000012345','081234567890'),(${b},${school},'Bulk QA B','Guru','aktif','000000000000012346','081234567891'),(${foreign},${other},'Foreign QA','Guru','aktif',null,null)`;
  if(student)await sql`INSERT INTO student_events(student_id,event_type,recorded_by) VALUES(${a},'arrived',${uid})`;
  else await sql`INSERT INTO employee_events(employee_id,event_type,source,recorded_by) VALUES(${a},'check_in','administrator',${uid})`;
  const exported=await call(path+'/export');assert.equal(exported.rows.length,2);assert.equal(exported.rows[0][student?'nisn':'nip'],student?'0012345678':'000000000000012345');
  await call(path+'/export?school_id='+other,undefined,'school',403);
  await call(path+'/bulk',{action:'edit',ids:[a,foreign],changes:{status:'nonaktif'}},'school',409);
  const first=await call(path+'/profile/'+a);assert.equal(first[student?'student':'employee'].status,'aktif');
  const edited=await call(path+'/bulk',{action:'edit',ids,changes:{detail:student?'2A':'Wali Kelas',gender:'P'}});assert.equal(edited.affected,2);
  const list=await call(path);assert.equal(list.total,2);assert(list.rows.every(r=>r.gender==='P'&&r[student?'class_name':'position']===(student?'2A':'Wali Kelas')));
  await call(path+'/bulk',{action:'archive',ids},'school',400);
  const archive=await call(path+'/bulk',{action:'archive',ids,confirm:true});assert.equal(archive.affected,2);
  assert.equal((await call(path)).total,0);const archived=await call(path+'?archived=true');assert.equal(archived.total,2);assert(archived.rows.every(r=>r.status==='nonaktif'));
  await call(path+'/profile/'+a,undefined,'school',404);
  await call(path+'/bulk',{action:'edit',ids,changes:{status:'aktif'}},'school',409);
  const events=student?await sql`SELECT count(*)::int count FROM student_events WHERE student_id=${a}`:await sql`SELECT count(*)::int count FROM employee_events WHERE employee_id=${a}`;assert.equal(events[0].count,1);
  assert.equal((await call(path+'/export?archived=true')).rows.length,2);
  await call(path+'/bulk',{action:'restore',ids,confirm:true});
  assert.equal((await call(path)).total,2);assert.equal((await call(path+'?archived=true')).total,0);
  const restored=await call(path+'/profile/'+a);assert.equal(restored[student?'student':'employee'].status,'nonaktif');
 }
 console.log('BULK QA COMPLETE',pass,'requests, both directories, all-or-nothing scope, export, archive, preserved attendance, restore');
}finally{Pool.prototype.connect=connect;Pool.prototype.end=end;await pool.end()}
