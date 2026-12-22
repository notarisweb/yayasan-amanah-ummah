import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {schoolMediaSchema} from '../src/lib/schoolMedia.ts';
import SchoolMediaFields from '../src/components/SchoolMediaFields.tsx';
import worker from '../src/worker.ts';
const id='3188fb21-bd52-4cda-8c6c-7db86f484ec7',path='/api/public/media/'+id;
test('school media accepts only uploaded public image references or explicit removal',()=>{
 assert.equal(schoolMediaSchema.safeParse({logo_url:path,photo_url:''}).success,true);
 for(const bad of ['https://external.test/fake.png','/api/admin/media/'+id,'javascript:alert(1)','/logo-au.png'])assert.equal(schoolMediaSchema.safeParse({logo_url:bad,photo_url:''}).success,false);
 assert.equal(schoolMediaSchema.safeParse({logo_url:path}).success,false);
});
test('school editor uses private preview and independent image controls',()=>{
 const html=renderToStaticMarkup(React.createElement(SchoolMediaFields,{value:{logo_url:path,photo_url:''},onChange:()=>{},onBusy:()=>{},disabled:false}));
 assert.match(html,/Logo unit sekolah/);assert.match(html,/Foto unit sekolah/);assert.ok(html.includes('/api/admin/media/'+id));assert.match(html,/Hapus gambar/);
});
test('school media changes are not accessible without admin authorization',async()=>{
 const r=await worker.fetch(new Request('https://example.test/api/admin/schools',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:'ra-1',media:{logo_url:path,photo_url:path}})}),{},{});assert.equal(r.status,503);
});
