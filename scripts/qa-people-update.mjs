// Test only the disposable amanah_qa database on an isolated Neon branch.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {neon,Pool} from '@neondatabase/serverless';
import {hashPassword} from 'better-auth/crypto';
import worker from '../src/worker.ts';
import {makePeopleXlsx} from '../src/lib/peopleExport.ts';
import {parseUpdateSheet} from '../src/lib/peopleUpdate.ts';
import {readSheet} from 'read-excel-file/node';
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
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic Excel QA','RA','QA',true),(${other},'Other Excel QA','RA','QA',true)`;
 const hashed=await hashPassword(password),uid=randomUUID(),email='excel-'+suffix+'@example.test';
 await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${uid},'Synthetic QA',${email},true,now(),now())`;
 await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${uid},'credential',${uid},${hashed},now(),now())`;
 await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${uid},'school_admin',${school})`;
 await call('/api/auth/sign-in/email',{email,password},'school');
 for(const kind of ['students','employees']){
  const path='/api/admin/people/'+kind,endpoint=path+'/update-excel',student=kind==='students',a=randomUUID(),b=randomUUID(),foreign=randomUUID();
  if(student)await sql`INSERT INTO students(id,school_id,name,class_name,status,nisn,guardian_phone) VALUES(${a},${school},'Excel QA A','1A','aktif','0012345678','081234567890'),(${b},${school},'Excel QA B','1A','aktif','0012345679','081234567891'),(${foreign},${other},'Foreign QA','1A','aktif',null,null)`;
  else await sql`INSERT INTO employees(id,school_id,name,position,status,nip,whatsapp) VALUES(${a},${school},'Excel QA A','Guru','aktif','000000000000012345','081234567890'),(${b},${school},'Excel QA B','Guru','aktif','000000000000012346','081234567891'),(${foreign},${other},'Foreign QA','Guru','aktif',null,null)`;
  if(student)await sql`INSERT INTO student_events(student_id,event_type,recorded_by) VALUES(${a},'arrived',${uid})`;
  else await sql`INSERT INTO employee_events(employee_id,event_type,source,recorded_by) VALUES(${a},'check_in','administrator',${uid})`;
  const exportRows=async()=>{const {rows}=await call(path+'/export');const xlsx=makePeopleXlsx(kind,rows);const sheet=await readSheet(Buffer.from(xlsx),1);return parseUpdateSheet(kind,sheet).map(r=>{assert.equal(r.state,'ready');return r.data})};
  const original=await exportRows();assert.equal(original.length,2);assert.equal(original[0].id,a);assert(original[0].version);
  const input=structuredClone(original);input[0].name='Updated QA A';input[0][student?'class_name':'position']=student?'2B':'Wali kelas';input[0].gender='P';input[1].address='Alamat QA baru';
  let preview=await call(endpoint,{rows:input,commit:false});assert.equal(preview.changed,2);assert.equal(preview.invalid,0);
  const duplicate=structuredClone(input);duplicate[0][student?'nisn':'nip']=duplicate[1][student?'nisn':'nip'];preview=await call(endpoint,{rows:duplicate,commit:false});assert(preview.invalid>0);await call(endpoint,{rows:duplicate,commit:true},'school',409);
  const cross=structuredClone(input);cross[1].id=foreign;preview=await call(endpoint,{rows:cross,commit:false});assert.equal(preview.invalid,1);await call(endpoint,{rows:cross,commit:true},'school',409);
  const modifiedUnit=structuredClone(input);modifiedUnit[0].school_name='Unit lain';preview=await call(endpoint,{rows:modifiedUnit,commit:false});assert.equal(preview.invalid,1);
  await call(endpoint,{rows:[input[0],input[0]],commit:true},'school',400);
  const saved=await call(endpoint,{rows:input,commit:true});assert.equal(saved.updated,2);
  const retry=await call(endpoint,{rows:input,commit:true});assert.equal(retry.updated,0);assert.equal(retry.unchanged,2);
  const list=await call(path);assert.equal(list.total,2);assert(list.rows.some(r=>r.id===a&&r.name==='Updated QA A'));
  const stale=structuredClone(original);stale[0].name='Old export replacement';preview=await call(endpoint,{rows:stale,commit:false});assert(preview.invalid>0);await call(endpoint,{rows:stale,commit:true},'school',409);
  const events=student?await sql`SELECT count(*)::int count FROM student_events WHERE student_id=${a}`:await sql`SELECT count(*)::int count FROM employee_events WHERE employee_id=${a}`;assert.equal(events[0].count,1);
  const archived=await exportRows();await call(path+'/bulk',{action:'archive',ids:[a],confirm:true});archived.find(r=>r.id===a).name='Archived edit';preview=await call(endpoint,{rows:archived,commit:false});assert(preview.invalid>0);await call(endpoint,{rows:archived,commit:true},'school',409);
 }
 console.log('EXCEL UPDATE QA COMPLETE',pass,'requests, both directories; real exported XLSX, update-only, duplicate & scope protection, stale version, idempotence, archives, history');
}finally{Pool.prototype.connect=connect;Pool.prototype.end=end;await pool.end()}
