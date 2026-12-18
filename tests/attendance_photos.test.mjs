import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PHOTO_RETENTION_SECONDS,photoKey,photoExpiresAt,photoAvailable,decodeAttendancePhoto,getAttendancePhoto,putAttendancePhoto} from '../src/lib/attendancePhotos.ts';
const id='3188fb21-bd52-4cda-8c6c-7db86f484ec7';
test('60-day retention including exact cutoff and invalid timestamps',()=>{
 const start=new Date('2026-12-19T00:00:00Z'),end=photoExpiresAt(start);
 assert.equal(end-start,60*86400*1000);assert.equal(PHOTO_RETENTION_SECONDS,5184000);
 assert.equal(photoAvailable(end,new Date(end-1)),true);
 assert.equal(photoAvailable(end,end),false);assert.equal(photoAvailable('bad',start),false);
});
test('private photo storage only uses opaque, namespaced keys; does not read expired objects',async()=>{
 let calls=[];const b={put:async(...a)=>calls.push(a),get:async(k)=>{calls.push(k);return {body:'mock'}},delete:async()=>{}};
 assert.throws(()=>photoKey('../../private'));
 await putAttendancePhoto(b,id,new Uint8Array([1,2]));
 assert.equal(calls[0][0],'attendance-evidence/v1/'+id+'.jpg');
 const expires=new Date('2027-02-17T00:00:00Z');
 assert.equal(await getAttendancePhoto(b,id,expires,new Date(expires)),null);
 assert.equal(calls.length,1);
 assert.deepEqual(await getAttendancePhoto(b,id,expires,new Date(expires-1)),{body:'mock'});
});
test('malformed images rejected and EXIF/comment metadata stripped from bounded JPG',()=>{
 const jpeg=Uint8Array.from([255,216,255,225,0,5,1,2,3,255,254,0,4,4,5,255,192,0,8,8,0,1,0,1,1,255,218,0,2,12,255,217]);
 const out=decodeAttendancePhoto(Buffer.from(jpeg).toString('base64'));
 assert.deepEqual([...out],[255,216,255,192,0,8,8,0,1,0,1,1,255,218,0,2,12,255,217]);
 for(const bad of ['','dGV4dA==','a'.repeat(600000),'data:image/jpeg;base64,AA=='])assert.throws(()=>decodeAttendancePhoto(bad));
});
test('photo endpoints fail closed without authenticated sessions',async()=>{
 const {default:worker}=await import('../src/worker.ts');
 const env={PPDB_ENABLED:'false'};
 for(const path of ['/api/admin/qr-attendance/photos','/api/admin/qr-attendance/photo/'+id]){
  assert.equal((await worker.fetch(new Request('https://example.test'+path),env,{})).status,503);
 }
 for(const path of ['/api/admin/qr-attendance/photo-policy','/api/admin/qr-attendance/photo-decision','/api/mobile/qr-attendance/photo']){
  const req=new Request('https://example.test'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal((await worker.fetch(req,env,{})).status,503);
 }
});
