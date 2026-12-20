// Integration test against a fresh disposable Neon database only.
// No production FCM, Gemini, Fonnte or R2 bindings. Storage is memory-backed.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {neon,Pool} from '@neondatabase/serverless';
import {hashPassword} from 'better-auth/crypto';
import worker from '../src/worker.ts';
import {defaultSettings,websiteSettingsSchema} from '../src/lib/settings.ts';
import {verifySchoolQr} from '../src/lib/qrAttendance.ts';
const databaseURL=process.env.QA_DATABASE_URL;
assert(databaseURL && new URL(databaseURL).pathname==='/amanah_qa','Requires disposable amanah_qa database');
const sql=neon(databaseURL);
assert.equal((await sql`SELECT current_database() AS name`)[0].name,'amanah_qa');
// Reuse one real WebSocket pool for integration tests to avoid a new socket per
// request. QA_LOGIN_ONLY=1 exercises the unmodified production connection lifecycle.
let sharedPool,originalConnect,originalEnd;
if(process.env.QA_LOGIN_ONLY!=='1'||process.env.QA_REUSE_POOL==='1'){
 sharedPool=new Pool({connectionString:databaseURL,max:2});
 originalConnect=Pool.prototype.connect;originalEnd=Pool.prototype.end;
 Pool.prototype.connect=function(...args){return originalConnect.apply(sharedPool,args)};
 Pool.prototype.end=function(...args){return this===sharedPool?originalEnd.apply(this,args):Promise.resolve()};
}
const suffix=randomBytes(4).toString('hex'),school='qa-'+suffix,other='qa-other-'+suffix;
const origin='https://qa.example.test',password='QAtest-'+randomBytes(18).toString('hex');
const env={DATABASE_URL:databaseURL,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(48).toString('hex'),PPDB_ENABLED:'true',ASSETS:{fetch:async()=>new Response('not needed',{status:404})}};
function bucket(){const objects=new Map();return {put:async(key,value)=>objects.set(key,new Uint8Array(value)),get:async(key)=>objects.has(key)?{body:new Blob([objects.get(key)]).stream()}:null}}
env.MEDIA_PUBLIC=bucket();env.MEDIA_PRIVATE=bucket();
const context={waitUntil(){}};
const cookieJars=new Map();
let pass=0,fail=0;
async function call(path,body,actor='admin',expected=200,extras={}){
 const headers=new Headers(extras.headers||{});headers.set('Origin',origin);headers.set('CF-Connecting-IP','192.0.2.'+({admin:11,school:12,wrong:13,outsider:14,anonymous:15,anon:16}[actor]||17));
 const cookie=cookieJars.get(actor);if(cookie)headers.set('Cookie',cookie);
 if(body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
 const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:(body instanceof Uint8Array?body:JSON.stringify(body))}),env,context);
 const set=r.headers.getSetCookie?.()||[];if(set.length){const jar=new Map((cookie||'').split('; ').filter(Boolean).map(s=>[s.split('=')[0],s]));for(const line of set){const v=line.split(';')[0];jar.set(v.split('=')[0],v)}cookieJars.set(actor,[...jar.values()].join('; '));}
 const valid=Array.isArray(expected)?expected.includes(r.status):r.status===expected;
 const data=r.headers.get('content-type')?.includes('application/json')?await r.json():await r.text();
 if(!valid){fail++;console.log('FAIL',actor,path,'expected',expected,'actual',r.status,typeof data==='object'?(data.error||data.message||''):'');throw Error('Unexpected status for '+path)}
 pass++;console.log('PASS',actor,path,r.status);return data;
}
const hash=await hashPassword(password);
async function seedUser(actor,role,schoolId){
 const id=randomUUID(),email=actor+'-'+suffix+'@example.test';
 await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${id},${'QA '+actor},${email},true,now(),now())`;
 await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${id},'credential',${id},${hash},now(),now())`;
 if(role)await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${id},${role},${schoolId})`;
 return {id,email};
}
await sql`INSERT INTO schools(id,name,level,location) VALUES(${school},'QA School','RA','Synthetic'),(${other},'QA Other School','SD / MI','Synthetic')`;
const [admin,schoolAdmin,outsider]=await Promise.all([seedUser('admin','foundation_admin',null),seedUser('school','school_admin',school),seedUser('no-role',null,null)]);
try{
 await call('/api/admin/dashboard',undefined,'anonymous',401);
 await call('/api/auth/sign-in/email',{email:admin.email,password:'wrong-password'},'wrong',401);
 await call('/api/auth/sign-in/email',{email:admin.email,password},'admin');
 const dashboard=await call('/api/admin/dashboard');assert.equal(dashboard.member.role,'foundation_admin');
 await call('/api/auth/sign-in/email',{email:schoolAdmin.email,password},'school');
 const scoped=await call('/api/admin/dashboard',undefined,'school');assert.deepEqual(scoped.schools.map(s=>s.id),[school]);assert.equal(scoped.settings,null);
 await call('/api/auth/sign-in/email',{email:outsider.email,password},'outsider');
 await call('/api/admin/dashboard',undefined,'outsider',403);
 console.log('LOGIN FLOW OK');
 if(process.env.QA_LOGIN_ONLY==='1'){if(sharedPool)await sharedPool.end();process.exit(0)}
 await call('/api/admin/schools',{id:school,name:'QA School Edited',level:'RA',location:'Synthetic'},'admin');
 await call('/api/admin/schools',{id:other,name:'Denied',level:'RA',location:'Synthetic'},'school',403);
 await call('/api/admin/pages',{slug:'home-hero',title:'QA public page',body:'Synthetic page content',status:'published'});
 assert.equal((await call('/api/public/pages/home-hero',undefined,'anonymous')).page.title,'QA public page');
 await call('/api/admin/pages',{slug:'home-hero',title:'QA Draft',body:'Synthetic draft',status:'draft'});
 assert.equal((await call('/api/public/pages/home-hero',undefined,'anonymous')).page,null);
 await call('/api/admin/pages',{slug:'home-hero',title:'Denied',body:'Denied',status:'published'},'school',403);
 const settings=websiteSettingsSchema.parse({...defaultSettings,brand_name:'QA Amanah'});
 await call('/api/admin/settings',settings);
 assert.equal((await call('/api/public/settings',undefined,'anonymous')).settings.brand_name,'QA Amanah');
 await call('/api/admin/settings',settings,'school',403);
 const post={school_id:school,title:'QA post '+suffix,category:'Pendidikan',summary:'Synthetic summary',body:'QA article with https://www.youtube.com/watch?v=dQw4w9WgXcQ',image_url:'',status:'draft'};
 await call('/api/admin/posts',post);
 const postId=(await sql`SELECT id FROM posts WHERE title=${post.title}`)[0].id;
 assert.equal((await call('/api/public/posts/'+postId,undefined,'anonymous',404)).error,'Berita tidak ditemukan.');
 const preview=await call('/api/admin/posts/'+postId+'/preview');assert.match(preview,/QA post/);
 await call('/api/admin/posts/'+postId+'/preview',undefined,'anonymous',401);
 await call('/api/admin/posts',{...post,id:postId,status:'published',seo_title:'QA SEO',seo_description:'QA summary'},'school');
 assert.equal((await call('/api/public/posts/'+postId,undefined,'anonymous')).post.seo_title,'QA SEO');
 await call('/api/admin/posts',{...post,school_id:other},'school',403);
 const kb={school_id:school,title:'QA knowledge '+suffix,body:'Synthetic knowledge',source:'https://example.test/',published:true};
 await call('/api/admin/knowledge',kb,'school');
 const kbId=(await sql`SELECT id FROM knowledge WHERE title=${kb.title}`)[0].id;
 await call('/api/admin/knowledge',{...kb,id:kbId,published:false},'school');
 await call('/api/admin/knowledge',{...kb,school_id:other},'school',403);
 await call('/api/admin/people/employees',{school_id:school,name:'QA Teacher '+suffix,detail:'Guru',status:'aktif'},'school',201);
 await call('/api/admin/people/students',{school_id:school,name:'QA Student '+suffix,detail:'QA A',status:'aktif'},'school',201);
 await call('/api/admin/people/students',{school_id:other,name:'Denied',detail:'QA A',status:'aktif'},'school',403);
 const employee=(await sql`SELECT id FROM employees WHERE school_id=${school}`)[0].id,student=(await sql`SELECT id FROM students WHERE school_id=${school}`)[0].id;
 const [{day}]=await sql`SELECT to_char(now() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS day`;
 await call('/api/admin/cycles',{school_id:school,name:'QA Registration',opens_on:day,closes_on:day,description:'Synthetic',published:true},'school',201);
 const cycle=(await sql`SELECT id FROM admission_cycles WHERE school_id=${school}`)[0].id;
 await call('/api/public/applications',{cycle_id:cycle,applicant_name:'QA Applicant',guardian_name:'QA Guardian',guardian_phone:'00000000000',consent:true},'anon',201);
 const application=(await sql`SELECT id FROM applications WHERE cycle_id=${cycle}`)[0].id;
 await call('/api/admin/applications/status',{id:application,status:'reviewing'},'school');
 await call('/api/admin/applications/status',{id:application,status:'verified'},'school');
 await call('/api/admin/operations?school_id='+school,undefined,'school');
 await call('/api/admin/operations?school_id='+other,undefined,'school',403);
 const schedule={school_id:school,employee_id:employee,class_name:'QA A',subject:'QA subject',weekday:1,starts_at:'07:00',ends_at:'08:00',room:'QA',active:true};
 await call('/api/admin/operations/schedule',schedule,'school');
 await call('/api/admin/operations/schedule',schedule,'school',409);
 const sched=(await sql`SELECT id FROM teaching_schedule WHERE school_id=${school}`)[0].id;
 await call('/api/admin/operations/schedule',{...schedule,id:sched,ends_at:'08:30'},'school');
 await call('/api/admin/operations/student-event',{student_id:student,event_type:'picked_up'},'school',409);
 for(const event_type of ['arrived','in_class','ready','picked_up'])await call('/api/admin/operations/student-event',{student_id:student,event_type},'school');
 await call('/api/admin/operations/student-event',{student_id:student,event_type:'picked_up'},'school',409);
 await call('/api/admin/operations/employee-event',{employee_id:employee,event_type:'check_out'},'school',409);
 for(const event_type of ['check_in','check_out'])await call('/api/admin/operations/employee-event',{employee_id:employee,event_type},'school');
 await call('/api/admin/mobile-accounts',undefined,'school',403);
 const parentEmail='parent-'+suffix+'@example.test',teacherEmail='teacher-'+suffix+'@example.test';
 const parentInvite=await call('/api/admin/mobile-accounts',{name:'QA parent',email:parentEmail,role:'parent',student_ids:[student]},'admin',201);
 const teacherInvite=await call('/api/admin/mobile-accounts',{name:'QA teacher',email:teacherEmail,role:'teacher',employee_id:employee,student_ids:[]},'admin',201);
 const token=v=>new URLSearchParams(new URL(v.activationUrl).hash.slice(1)).get('token');
 await call('/api/activate-admin',{token:token(parentInvite),password},'anonymous');
 await call('/api/activate-admin',{token:token(parentInvite),password},'anonymous',400);
 await call('/api/activate-admin',{token:token(teacherInvite),password},'anonymous');
 const accounts=await call('/api/admin/mobile-accounts');const parent=accounts.accounts.find(a=>a.email===parentEmail),teacher=accounts.accounts.find(a=>a.email===teacherEmail);assert(parent.activated&&teacher.activated);
 await call('/api/admin/mobile-accounts/link',{user_id:parent.user_id,student_id:student,enabled:false});
 await call('/api/admin/mobile-accounts/link',{user_id:parent.user_id,student_id:student,enabled:true});
 // Create synthetic leave requested through the same database function as Android.
 const leave=(await sql`SELECT request_id FROM create_leave_request(${parent.user_id},${student}::uuid,'izin',${day}::date,${day}::date,'QA only')`)[0].request_id;
 assert((await call('/api/admin/leave-requests?school_id='+school,undefined,'school')).requests.some(r=>r.id===leave));
 await call('/api/admin/leave-requests/review',{id:leave,status:'rejected',note:''},'school',400);
 await call('/api/admin/leave-requests/review',{id:leave,status:'approved',note:'QA approved'},'school');
 await call('/api/admin/leave-requests/review',{id:leave,status:'approved',note:'QA duplicate'},'school',409);
 await call('/api/admin/qr-attendance?school_id='+school,undefined,'school');
 await call('/api/admin/qr-attendance/settings',{school_id:school,enabled:true,latitude:-7,longitude:110,radius_m:100,student_start:'07:00',staff_start:'06:45'},'school');
 await call('/api/admin/qr-attendance/cards',{school_id:school,action:'generate_all'},'school');
 const qrBefore=(await call('/api/admin/qr-attendance?school_id='+school,undefined,'school')).students.find(s=>s.id===student).token;assert(qrBefore);
 await call('/api/admin/qr-attendance/cards',{school_id:school,student_id:student,action:'rotate'},'school');
 assert.notEqual((await call('/api/admin/qr-attendance?school_id='+school,undefined,'school')).students.find(s=>s.id===student).token,qrBefore);
 await call('/api/admin/qr-attendance/cards',{school_id:school,student_id:student,action:'revoke'},'school');
 const station=await call('/api/admin/qr-attendance/station?school_id='+school,undefined,'school');assert.equal(await verifySchoolQr(env.BETTER_AUTH_SECRET,station.qr),school);
 await call('/api/admin/qr-attendance/duty',{school_id:school,employee_id:employee,duty_date:day,kind:'gate',class_name:'',enabled:true},'school');
 await call('/api/admin/biometric?school_id='+school,undefined,'school');
 await call('/api/admin/biometric/policy',{school_id:school,enabled:true},'admin',409);
 await call('/api/admin/biometric/policy',{school_id:school,enabled:false},'school',403);
 const bioId=randomUUID();
 await sql`INSERT INTO staff_biometric_challenges(actor,kind,id,session_id,school_id,expires_at) VALUES(${teacher.user_id},'enroll',${bioId}::uuid,'qa-session',${school},now()+interval '3 minutes')`;
 assert.equal((await sql`SELECT * FROM complete_staff_bio_enrollment(${teacher.user_id},'qa-session',${bioId}::uuid,${'A'.repeat(400)},'123456ABCDEF')`).length,1);
 await call('/api/admin/biometric/device',{id:bioId,approve:true,code:'000000ABCDEF'},'school',409);
 await call('/api/admin/biometric/device',{id:bioId,approve:true,code:'123456ABCDEF'},'school');
 await call('/api/admin/biometric/policy',{school_id:school,enabled:true});
 await call('/api/admin/qr-attendance/settings',{school_id:school,enabled:false,latitude:-7,longitude:110,radius_m:100,student_start:'07:00',staff_start:'06:45'},'school',409);
 await call('/api/admin/biometric/policy',{school_id:school,enabled:false});
 await call('/api/admin/biometric/device',{id:bioId,approve:false},'school');
 await call('/api/admin/media',undefined,'school');
 const pdf=new TextEncoder().encode('%PDF-1.4\nQA CONTENT\n%%EOF');
 const upload=await call('/api/admin/media/upload?purpose=document&school_id='+school+'&encoding=identity&original_bytes='+pdf.length+'&confirmed=yes',pdf,'school',201,{headers:{'Content-Type':'application/pdf','X-Media-Filename':'qa.pdf'}});
 assert.equal(await call('/api/admin/media/'+upload.id,undefined,'school'),new TextDecoder().decode(pdf));
 await call('/api/public/media/'+upload.id,undefined,'anonymous',404);
 await call('/api/admin/media/'+upload.id,undefined,'anonymous',401);
 await call('/api/admin/mobile-accounts/status',{user_id:parent.user_id,enabled:false},'admin');
 await call('/api/admin/mobile-accounts/status',{user_id:parent.user_id,enabled:true},'admin');
 await call('/api/admin/donations/transactions',undefined,'admin',410);
 await call('/api/auth/sign-out',{},'admin');
 await call('/api/admin/dashboard',undefined,'admin',401);
 console.log('QA complete');
}finally{console.log('SUMMARY',JSON.stringify({pass,fail}));if(sharedPool){Pool.prototype.connect=originalConnect;Pool.prototype.end=originalEnd;await sharedPool.end()}}
