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
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic staff QA','RA','QA',true),(${other},'Other school QA','RA','QA',true),(${inactive},'Inactive school QA','RA','QA',false)`;
 const legacy=randomUUID(),foreign=randomUUID();
 await sql`INSERT INTO employees(id,school_id,name,position,status) VALUES(${legacy}::uuid,${school},' EXISTING  Staff ','Guru','aktif'),(${foreign}::uuid,${other},'Foreign QA Staff','Guru','aktif')`;
 const hashed=await hashPassword(password);
 for(const [role,unit,actor] of [['school_admin',school,'school'],['foundation_admin',null,'admin']]){
  const id=randomUUID(),email=actor+'-staff-'+suffix+'@example.test';
  await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${id},'Synthetic QA',${email},true,now(),now())`;
  await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${id},'credential',${id},${hashed},now(),now())`;
  await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${id},${role},${unit})`;
  await call('/api/auth/sign-in/email',{email,password},actor);
 }
 const path='/api/admin/people/employees',imp=path+'/import';
 const full=(i)=>({row:i+5,name:'Staff QA '+String(i).padStart(3,'0'),position:'Guru',status:'aktif',nip:String(i+1).padStart(18,'0'),gender:'L',birth_place:'QA',birth_date:'1995-01-01',address:'Synthetic QA address',whatsapp:'080000000000',email:'qa@example.test',unit_school:school});
 const rows=[{row:2,name:'existing staff',position:'Guru',status:'aktif'},{row:3,name:'Same QA',position:'Guru',status:'aktif',nip:'QA-01'},{row:4,name:'Other QA name',position:'guru',status:'aktif',nip:'QA-01'},...Array.from({length:497},(_,i)=>full(i))];
 await call(path,undefined,'anon',401);await call(path+'?school_id='+other,undefined,'school',403);
 const file=await call(path+'/template',undefined,'school',200,true);assert.equal(file[0],80);assert.equal(file[1],75);
 await call(imp,{school_id:other,rows,commit:true},'school',403);
 await call(imp,{school_id:inactive,rows,commit:true},'admin',409);
 await call(imp,{school_id:school,rows:[{row:2,name:'',position:'Guru',status:'aktif'}],commit:true},'school',400);
 await call(imp,{school_id:school,rows:[{...full(1),unit_school:other}],commit:true},'school',400);
 await call(imp,{school_id:school,rows:[{...full(1),whatsapp:'123'}],commit:true},'school',400);
 await call(imp,{school_id:school,rows:[...rows,{row:502,name:'extra',position:'Guru',status:'aktif'}],commit:true},'school',400);
 const preview=await call(imp,{school_id:school,rows,commit:false});assert.equal(preview.ready,498);assert.deepEqual(preview.skipped.sort((a,b)=>a-b),[2,4]);assert.equal((await sql`SELECT count(*)::int AS count FROM employees WHERE school_id=${school}`)[0].count,1);
 const commit=await call(imp,{school_id:school,rows,commit:true},'school',201);assert.equal(commit.inserted,498);assert.equal(commit.skipped.length,2);
 const retry=await call(imp,{school_id:school,rows,commit:true},'school',201);assert.equal(retry.inserted,0);assert.equal(retry.skipped.length,500);
 const list=await call(path+'?school_id='+school+'&page=10');assert.equal(list.total,499);assert.equal(list.rows.length,49);
 const searched=await call(path+'?q=Staff%20QA%20496');assert.equal(searched.total,1);assert.equal(searched.rows[0].school_id,school);assert(!('address' in searched.rows[0]));assert(!('whatsapp' in searched.rows[0]));
 const imported=await call(path+'/profile/'+searched.rows[0].id);assert.equal(imported.employee.nip,full(496).nip);assert.equal(imported.employee.whatsapp,'080000000000');assert.equal(imported.employee.birth_date,'1995-01-01');
 await call(path+'/profile/'+foreign,undefined,'school',404);
 await call(path+'/profile',{...full(800),id:foreign,school_id:other},'school',403);
 const old=await call(path+'/profile/'+legacy);assert.equal(old.employee.nip,null);
 const updated={...full(800),id:legacy,school_id:school,name:'Existing Staff edited'};await call(path+'/profile',updated,'school');
 const reloaded=await call(path+'/profile/'+legacy);assert.equal(reloaded.employee.id,legacy);assert.equal(reloaded.employee.nip,full(800).nip);assert.equal(reloaded.employee.address,'Synthetic QA address');
 await call(path+'/profile',{...full(496),school_id:school},'school',409);
 await call(path+'/profile',{...full(900),school_id:school},'school',201);
 const dashboard=await call('/api/admin/dashboard');assert(!('address' in dashboard.employees[0]));assert(!('email' in dashboard.employees[0]));
 assert.equal((await sql`SELECT count(*)::int AS count FROM audit_log WHERE target=${school} AND action='employees.import'`)[0].count,1);
 console.log('STAFF QA COMPLETE',pass,'requests; 500 input rows, 498 inserted, 2 duplicate, retry inserted 0, pagination, rich profile, unit validation and privacy verified');
}finally{Pool.prototype.connect=connect;Pool.prototype.end=end;await pool.end()}
