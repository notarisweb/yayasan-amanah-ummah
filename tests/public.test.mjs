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

test('site settings expose safe original defaults when there is no database',async()=>{const r=await req('/api/public/settings');assert.equal(r.status,200);const d=await r.json();assert.equal(d.settings.brand_name,'Amanah Ummah');assert.equal(d.settings.logo_url,'')});
test('invalid or unpublished article cannot render without database',async()=>{const r=await req('/berita/not-valid/');assert.equal(r.status,404);assert.match(await r.text(),/Berita tidak ditemukan/)});
test('public article endpoint rejects unknown article',async()=>{const r=await req('/api/public/posts/not-valid');assert.equal(r.status,404)});
test('change website settings is fail-closed without auth',async()=>{const r=await req('/api/admin/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,503)});
test('settings reject non-HTTPS and unsafe donation links',async()=>{const {settingsSchema,defaultSettings}=await import('../src/lib/settings.ts');for(const donate of ['javascript:alert(1)','http://example.test','https://user:pass@example.test'])assert.equal(settingsSchema.safeParse({...defaultSettings,donate}).success,false)});
test('article HTML escapes user-supplied text',async()=>{const {articleDocument}=await import('../src/lib/article.ts');const {defaultSettings}=await import('../src/lib/settings.ts');const h=String(await articleDocument({id:'x',title:'<script>alert(1)</script>',category:'Test',summary:'<img>',body:'<b>example</b>',image_url:null,image_alt:null,created_at:'2026-12-18'},defaultSettings,'https://example.test/berita/x/'));assert.doesNotMatch(h,/<script>alert/);assert.match(h,/&lt;script&gt;/);assert.match(h,/&lt;b&gt;example/);});
test('Gemini interactions uses stateless mode and reads only model text',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');let options;const r=await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Halo, email a@b.test 08123456789'],async(url,o)=>{assert.match(url,/v1beta\/interactions$/);options=JSON.parse(o.body);return Response.json({steps:[{type:'thought',content:[{type:'text',text:'private thought'}]},{type:'model_output',content:[{type:'text',text:'Waalaikumsalam!'}]}]})});assert.equal(options.store,false);assert.doesNotMatch(options.input,/a@b.test|08123456789/);assert.deepEqual(r,{ok:true,answer:'Waalaikumsalam!'})});
test('Gemini failure returns only safe reason codes',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');const r=await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Halo'],async()=>Response.json({error:{message:'secret not forwarded',details:[{reason:'API_KEY_INVALID'}]}},{status:400}));assert.deepEqual(r,{ok:false,reason:'invalid_key'})});

test('Gemini treats older questions as context for the latest question',async()=>{const {askGemini}=await import('../src/lib/gemini.ts');await askGemini('dummy-key','gemini-3.5-flash-lite','public info',['Daftar sekolah?','Berapa biaya RA 1?'],async(_url,o)=>{const body=JSON.parse(o.body);assert.deepEqual(JSON.parse(body.input),{previousQuestions:['Daftar sekolah?'],latestQuestion:'Berapa biaya RA 1?'});assert.match(body.system_instruction,/Jawab HANYA latestQuestion/);assert.match(body.system_instruction,/teks biasa/);return Response.json({steps:[{type:'model_output',content:[{type:'text',text:'Biaya belum dikonfirmasi.'}]}]})})});
