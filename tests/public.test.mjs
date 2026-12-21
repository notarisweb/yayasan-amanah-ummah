import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.ts';
import {schools,knowledge} from '../src/lib/content.ts';
const env={PPDB_ENABLED:'false'};
const req=(path,options={})=>worker.fetch(new Request('https://example.test'+path,options),env,{});
test('13 school entries use unique IDs',()=>{assert.equal(schools.length,13);assert.equal(new Set(schools.map(s=>s.id)).size,13)});
test('public directory works without credentials',async()=>{const r=await req('/api/public/schools');assert.equal(r.status,200);assert.equal((await r.json()).schools.length,13)});
test('PPDB is closed by default',async()=>{const r=await req('/api/public/applications',{method:'POST',body:'{}',headers:{'Content-Type':'application/json'}});assert.equal(r.status,403)});
test('admin is fail-closed without auth configuration',async()=>{assert.equal((await req('/api/admin/dashboard')).status,503)});
test('cross-origin mutation denied',async()=>{assert.equal((await req('/api/public/chat',{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:'{}'})).status,403)});
test('chat fallback is labeled as non-Gemini',async()=>{const r=await req('/api/public/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',text:'Biaya PPDB?'}]})});assert.equal(r.status,200);assert.match((await r.json()).answer,/Gemini belum aktif/)});
test('invalid chat rejected',async()=>{assert.equal((await req('/api/public/chat',{method:'POST',body:'{}'})).status,400)});
test('no fake admission dates or fees in knowledge',()=>{assert.match(knowledge.find(k=>k.title==='PPDB dan biaya').body,/belum dikonfirmasi/)});

test('activation cannot run without database and auth credentials',async()=>{const r=await req('/api/activate-admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:'a'.repeat(64),password:'example-not-a-real-password'})});assert.equal(r.status,503)});

test('site settings expose safe original defaults when there is no database',async()=>{const r=await req('/api/public/settings');assert.equal(r.status,200);const d=await r.json();assert.equal(d.settings.brand_name,'Amanah Ummah');assert.equal(d.settings.logo_url,'/logo-au.png');assert.equal(d.settings.tagline,'Berkhidmat untuk Kemajuan Umat.')});
test('invalid or unpublished article cannot render without database',async()=>{const r=await req('/berita/not-valid/');assert.equal(r.status,404);assert.match(await r.text(),/Berita tidak ditemukan/)});
test('public article endpoint rejects unknown article',async()=>{const r=await req('/api/public/posts/not-valid');assert.equal(r.status,404)});
test('change website settings is fail-closed without auth',async()=>{const r=await req('/api/admin/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,503)});
test('settings reject non-HTTPS and unsafe donation links',async()=>{const {settingsSchema,defaultSettings}=await import('../src/lib/settings.ts');for(const donate of ['javascript:alert(1)','http://example.test','https://user:pass@example.test'])assert.equal(settingsSchema.safeParse({...defaultSettings,donate}).success,false)});
test('article HTML escapes user-supplied text',async()=>{const {articleDocument}=await import('../src/lib/article.ts');const {defaultSettings}=await import('../src/lib/settings.ts');const h=String(await articleDocument({id:'x',title:'<script>alert(1)</script>',category:'Test',summary:'<img>',body:'<b>example</b>',image_url:null,image_alt:null,created_at:'2026-12-18'},defaultSettings,'https://example.test/berita/x/'));assert.doesNotMatch(h,/<script>alert/);assert.match(h,/&lt;script&gt;/);assert.match(h,/&lt;b&gt;example/);});
test('Gemini interactions uses stateless mode and reads only model text',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');let options;const r=await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Halo, email a@b.test 08123456789'],async(url,o)=>{assert.match(url,/v1beta\/interactions$/);options=JSON.parse(o.body);return Response.json({steps:[{type:'thought',content:[{type:'text',text:'private thought'}]},{type:'model_output',content:[{type:'text',text:'Waalaikumsalam!'}]}]})});assert.equal(options.store,false);assert.doesNotMatch(options.input,/a@b.test|08123456789/);assert.deepEqual(r,{ok:true,answer:'Waalaikumsalam!'})});
test('Gemini failure returns only safe reason codes',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');const r=await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Halo'],async()=>Response.json({error:{message:'secret not forwarded',details:[{reason:'API_KEY_INVALID'}]}},{status:400}));assert.deepEqual(r,{ok:false,reason:'invalid_key'})});

test('Gemini treats older questions as context for the latest question',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Daftar sekolah?','Berapa biaya RA 1?'],async(_url,o)=>{const body=JSON.parse(o.body);assert.deepEqual(JSON.parse(body.input),{previousQuestions:['Daftar sekolah?'],latestQuestion:'Berapa biaya RA 1?'});assert.match(body.system_instruction,/Jawab HANYA latestQuestion/);assert.match(body.system_instruction,/teks biasa/);return Response.json({steps:[{type:'model_output',content:[{type:'text',text:'Biaya belum dikonfirmasi.'}]}]})})});
test('Humas contact is separate from office WhatsApp and legacy CMS settings remain readable',async()=>{const {defaultSettings,readSettings}=await import('../src/lib/settings.ts');const {humas_whatsapp,...legacy}=defaultSettings;const d=readSettings({...legacy,brand_name:'Uji CMS'});assert.equal(d.brand_name,'Uji CMS');assert.equal(d.humas_whatsapp,'https://wa.me/6285700700135');assert.notEqual(d.humas_whatsapp,d.whatsapp)});
test('Mobile route and school operation endpoints fail closed without credentials',async()=>{for(const path of ['/api/mobile/home','/api/admin/operations?school_id=ra-1','/api/admin/mobile-accounts'])assert.equal((await req(path)).status,503);assert.equal((await req('/api/mobile/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,503)});

test('Notification routes fail closed without credentials',async()=>{for(const path of ['/api/mobile/notifications','/api/mobile/notifications/read','/api/mobile/notifications/device'])assert.equal((await req(path,{method:path.endsWith('notifications')?'GET':'POST',...(path.endsWith('notifications')?{}:{body:'{}'})})).status,503)});
test('Remote push is disabled without credentials and uses generic content',async()=>{const {sendPendingPush,genericPush}=await import('../src/lib/notifications.ts');assert.deepEqual(await sendPendingPush({}),{processed:0,configured:false});assert.match(genericPush('student_event').body,/Masuk ke aplikasi/);assert.match(genericPush('post').body,/Buka aplikasi/)});

test('public FCM commissioning route is disabled by default',async()=>{assert.equal((await req('/api/health/push-check')).status,404)});
test('FCM provider validation uses fresh OAuth and validate_only with no real device',async()=>{
 const {verifyPushProvider}=await import('../src/lib/notifications.ts');
 const {generateKeyPairSync}=await import('node:crypto');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const key=privateKey.export({type:'pkcs8',format:'pem'});
 const env={DATABASE_URL:'postgres://example.invalid/test',FCM_PROJECT_ID:'example-test',FCM_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'example-test',client_email:'test@example-test.iam.gserviceaccount.com',private_key:key,private_key_id:'test'})};
 let calls=0;
 const result=await verifyPushProvider(env,async(url,o)=>{
  calls++;
  if(calls===1){assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(o.body.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');return Response.json({access_token:'fake-token',expires_in:3600})}
  assert.equal(url,'https://fcm.googleapis.com/v1/projects/example-test/messages:send');
  assert.equal(o.headers.Authorization,'Bearer fake-token');
  const body=JSON.parse(o.body);assert.equal(body.validate_only,true);assert.equal(body.message.topic,'amanah-smart-provider-validation');assert.equal(body.message.token,undefined);
  return Response.json({name:'validated'});
 });
 assert.equal(calls,2);assert.deepEqual(result,{configured:true,verified:true,reason:'validated'});
});
test('invalid FCM credentials never call Google',async()=>{
 const {verifyPushProvider}=await import('../src/lib/notifications.ts');
 assert.deepEqual(await verifyPushProvider({DATABASE_URL:'unused',FCM_PROJECT_ID:'expected',FCM_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'other'})},async()=>{throw new Error('Unexpected network request')}),{configured:true,verified:false,reason:'oauth_or_credentials_failed'});
});

test('Leave routes require authenticated membership or mobile profile',async()=>{
 for(const path of ['/api/mobile/leave-requests','/api/admin/leave-requests?school_id=ra-1'])assert.equal((await req(path)).status,503);
 for(const path of ['/api/mobile/leave-requests','/api/admin/leave-requests/review'])assert.equal((await req(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,503);
});
test('Leave request schemas reject invalid dates, injected actor fields and empty rejection notes',async()=>{
 const {leaveCreate,leaveReview}=await import('../src/lib/leaveRequests.ts');
 const good={student_id:null,kind:'cuti',starts_on:'2026-12-20',ends_on:'2026-12-21',note:'Contoh'};
 assert.equal(leaveCreate.safeParse(good).success,true);
 assert.equal(leaveCreate.safeParse({...good,ends_on:'2026-12-19'}).success,false);
 assert.equal(leaveCreate.safeParse({...good,starts_on:'2026-02-30'}).success,false);
 assert.equal(leaveCreate.safeParse({...good,requester_id:'other'}).success,false);
 const review={id:'00000000-0000-4000-8000-000000000001',status:'rejected',note:' '};
 assert.equal(leaveReview.safeParse(review).success,false);
 assert.equal(leaveReview.safeParse({...review,note:'Contoh alasan'}).success,true);
});

test('dedicated donation writes require authenticated admin and same origin',async()=>{
 for(const route of ['/api/admin/donations/campaigns','/api/admin/donations/payment']){
  assert.equal((await req(route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,503);
  assert.equal((await req(route,{method:'POST',headers:{Origin:'https://unrelated.test','Content-Type':'application/json'},body:'{}'})).status,403);
 }
});

test('public donation routes are retired, destination stays crowdfunding',async()=>{
 for(const p of ['/donasi','/donasi/']){
  const r=await req(p);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'https://amanah-ummah-crowdfunding.nhawari71.workers.dev');
 }
 assert.equal((await req('/api/public/donations/create',{method:'POST',body:'{}'})).status,410);
});
test('chat fallback prioritizes PPDB questions containing the word sekolah',async()=>{
 const r=await req('/api/public/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',text:'Berapa biaya sekolah untuk PPDB?'}]})});
 assert.equal(r.status,200);const d=await r.json();assert.equal(d.mode,'fallback');assert.match(d.answer,/Jadwal, biaya dan kuota PPDB/);assert.match(d.answer,/6285700700135/);
});
test('public settings, admissions, news archive and chat degrade safely with invalid database connection',async()=>{
 // Intentionally invalid URL, no outbound database call.
 const offline={DATABASE_URL:'invalid-database-url',GEMINI_API_KEY:'unused',GEMINI_MODEL:'gemini-test',BETTER_AUTH_SECRET:'unused',BETTER_AUTH_URL:'https://example.test',PPDB_ENABLED:'true'};
 const get=(p,options={})=>worker.fetch(new Request('https://example.test'+p,options),offline,{});
 const settings=await get('/api/public/settings');assert.equal(settings.status,200);assert.equal((await settings.json()).settings.humas_whatsapp,'https://wa.me/6285700700135');
 const admissions=await get('/api/public/admissions');assert.equal(admissions.status,200);assert.equal((await admissions.json()).enabled,false);
 const archive=await get('/berita/?q=kompetensi');assert.equal(archive.status,200);assert.match(await archive.text(),/Hasil pencarian: kompetensi/);
 const chat=await get('/api/public/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',text:'Kontak humas'}]})});assert.equal(chat.status,200);assert.equal((await chat.json()).reason,'service_unavailable');
 const sitemap=await get('/sitemap.xml');assert.equal(sitemap.status,200);assert.match(await sitemap.text(),/\/berita\//);
});
