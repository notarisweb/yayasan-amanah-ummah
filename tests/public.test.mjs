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
