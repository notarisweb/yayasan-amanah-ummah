import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Hono} from 'hono';
import worker from '../src/worker.ts';
import {adminInviteSchema,adminEditSchema,adminStatusSchema,registerAdministratorManagement} from '../src/lib/administratorManagement.ts';
import {administratorState} from '../src/components/AdministratorManagement.tsx';

const endpoint='/api/admin/administrators';
const roleBody={name:'Administrator Contoh',email:' ADMIN@example.org ',role:'school_admin',school_id:'unit-1'};
const post=(body)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const scopedApp=(role,userId='self')=>{
 const app=new Hono();let rateCalls=0;
 app.use('*',async(c,next)=>{c.set('member',{role,userId,name:'Demo',school_id:role==='school_admin'?'unit-1':null});await next()});
 registerAdministratorManagement(app,async()=>{rateCalls++;return false});
 return {app,rateCalls:()=>rateCalls};
};
test('administrator invitation validates roles and mandatory school scope before any write',()=>{
 const d=adminInviteSchema.parse(roleBody);assert.equal(d.email,'admin@example.org');
 assert.ok(adminInviteSchema.safeParse({...roleBody,role:'foundation_admin',school_id:null}).success);
 assert.equal(adminInviteSchema.safeParse({...roleBody,role:'foundation_admin'}).success,false);
 assert.equal(adminInviteSchema.safeParse({...roleBody,school_id:null}).success,false);
 assert.equal(adminInviteSchema.safeParse({...roleBody,role:'staff'}).success,false);
 assert.equal(adminInviteSchema.safeParse({...roleBody,email:'not-email'}).success,false);
 assert.equal(adminInviteSchema.safeParse({...roleBody,enabled:false}).success,false);
});
test('edit accepts existing Better Auth non-UUID identifiers but does not change identity email',()=>{
 const d={user_id:'legacy-better-auth-id',name:'Admin',role:'school_admin',school_id:'unit-1'};
 assert.ok(adminEditSchema.safeParse(d).success);
 assert.equal(adminEditSchema.safeParse({...d,email:'new@example.org'}).success,false);
 assert.equal(adminStatusSchema.safeParse({user_id:'x',enabled:'false'}).success,false);
});
test('all administrator endpoints reject school admins before rate or database access',async()=>{
 const {app,rateCalls}=scopedApp('school_admin');
 assert.equal((await app.request(endpoint)).status,403);
 for(const suffix of ['/invite','/edit','/status','/renew-invitation'])assert.equal((await app.request(endpoint+suffix,post({}))).status,403);
 assert.equal(rateCalls(),0);
});
test('administrator mutation routes reject self edit, self status, and self reissue',async()=>{
 const {app,rateCalls}=scopedApp('foundation_admin');
 assert.equal((await app.request(endpoint+'/edit',post({user_id:'self',name:'Demo',role:'school_admin',school_id:'unit-1'}))).status,403);
 assert.equal((await app.request(endpoint+'/status',post({user_id:'self',enabled:false}))).status,403);
 assert.equal((await app.request(endpoint+'/renew-invitation',post({user_id:'self'}))).status,403);
 assert.equal(rateCalls(),0);
});
test('foundation admin invitation routes reject invalid payload and rate-limit valid invite/renew',async()=>{
 const {app,rateCalls}=scopedApp('foundation_admin');
 assert.equal((await app.request(endpoint+'/invite',post({}))).status,400);
 assert.equal((await app.request(endpoint+'/invite',post(roleBody))).status,429);
 assert.equal((await app.request(endpoint+'/renew-invitation',post({user_id:'other'}))).status,429);
 assert.equal(rateCalls(),2);
});
test('deployed worker admin management routes fail closed without configured authentication',async()=>{
 for(const suffix of ['','/invite','/edit','/status','/renew-invitation']){
  const r=await worker.fetch(new Request('https://example.test'+endpoint+suffix,suffix?post({}):{}),{},{});
  assert.equal(r.status,503);
 }
});
test('administrator state differentiates disabled, activated, valid invite, and expired invite',()=>{
 const future='2026-12-22T12:00:00Z',now=Date.parse('2026-12-21T12:00:00Z');
 const a={enabled:true,activated:false,invitation_expires_at:future};
 assert.equal(administratorState(a,now),'pending');
 assert.equal(administratorState({...a,enabled:false,activated:true},now),'disabled');
 assert.equal(administratorState({...a,activated:true},now),'active');
 assert.equal(administratorState({...a,invitation_expires_at:null},now),'expired');
 assert.equal(administratorState({...a,invitation_expires_at:'2026-12-20T12:00:00Z'},now),'expired');
});

test('invite atomically checks and locks acting membership, inserts records and audit in one database request',async()=>{
 const {neonConfig}=await import('@neondatabase/serverless');
 const original=neonConfig.fetchFunction;let requests=0;
 const app=new Hono();
 app.use('*',async(c,next)=>{c.set('member',{role:'foundation_admin',userId:'actor',school_id:null});await next()});
 registerAdministratorManagement(app,async()=>true);
 try{
  neonConfig.fetchFunction=async(_url,init)=>{
   requests++;const payload=JSON.parse(init.body);
   assert.equal(payload.queries,undefined,'invitation must not use HTTP batch');
   assert.match(payload.query,/role='foundation_admin' AND enabled FOR UPDATE/);
   assert.match(payload.query,/INSERT INTO "user"/);
   assert.match(payload.query,/INSERT INTO "account"/);
   assert.match(payload.query,/INSERT INTO memberships/);
   assert.match(payload.query,/INSERT INTO "verification"/);
   assert.match(payload.query,/INSERT INTO audit_log/);
   assert.ok(payload.params.includes('admin@example.org'));
   return Response.json({fields:[{name:'expires_at',dataTypeID:25}],rows:requests===1?[['2026-12-23T12:00:00Z']]:[]});
  };
  const env={DATABASE_URL:'postgresql://qa:qa@localhost/qa'};
  const body={...roleBody,role:'foundation_admin',school_id:null};
  const success=await app.request(endpoint+'/invite',post(body),env);
  assert.equal(success.status,201);
  const result=await success.json();
  assert.match(result.activationUrl,/activate-admin\/#token=[a-f0-9]{64}$/);
  assert.equal((await app.request(endpoint+'/invite',post(body),env)).status,409);
  assert.equal(requests,2);
 }finally{neonConfig.fetchFunction=original}
});
