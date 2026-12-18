import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signSchoolQr,verifySchoolQr,studentScan,employeeScan,qrSettings} from '../src/lib/qrAttendance.ts';
import worker from '../src/worker.ts';
const epoch=1797630000,secret='synthetic-qr-signing-key-not-production';
test('school QR signature is scoped, short lived, and not forgeable by editing fields',async()=>{
 const qr=await signSchoolQr(secret,'ra-1',epoch);
 assert.equal(await verifySchoolQr(secret,qr,epoch+59),'ra-1');
 assert.equal(await verifySchoolQr(secret,qr,epoch+60),null);
 assert.equal(await verifySchoolQr(secret,qr,epoch-1),null);
 assert.equal(await verifySchoolQr(secret,qr.replace('ra-1','ra-2'),epoch),null);
 assert.equal(await verifySchoolQr(secret,qr.replace(String(epoch),String(epoch+1)),epoch+1),null);
 assert.equal(await verifySchoolQr('different synthetic key',qr,epoch),null);
 assert.equal(await verifySchoolQr(secret,'AUS1:fake',epoch),null);
});
test('student QR requires opaque identifier and pickup confirmation',()=>{
 const qr='AUS1:3188fb21-bd52-4cda-8c6c-7db86f484ec7';
 assert.equal(studentScan.safeParse({qr,event_type:'in_class'}).success,true);
 assert.equal(studentScan.safeParse({qr,event_type:'picked_up'}).success,false);
 assert.equal(studentScan.safeParse({qr,event_type:'picked_up',pickup_confirmed:true}).success,true);
 assert.equal(studentScan.safeParse({qr,event_type:'absent'}).success,false);
 assert.equal(studentScan.safeParse({qr:'nama-siswa',event_type:'in_class'}).success,false);
});
test('GPS settings and scans reject malformed locations and mocked flag',()=>{
 const scan={qr:'dummy',event_type:'check_in',latitude:-7,longitude:110,accuracy:10,mocked:false};
 assert.equal(employeeScan.safeParse(scan).success,true);
 for(const patch of [{latitude:91},{accuracy:101},{mocked:true},{longitude:Infinity}])assert.equal(employeeScan.safeParse({...scan,...patch}).success,false);
 const cfg={school_id:'ra-1',enabled:true,latitude:-7,longitude:110,radius_m:150,student_start:'07:00',staff_start:'06:45'};
 assert.equal(qrSettings.safeParse(cfg).success,true);assert.equal(qrSettings.safeParse({...cfg,radius_m:2}).success,false);
});
test('QR routes fail closed without authenticated admin or mobile sessions',async()=>{
 const env={PPDB_ENABLED:'false'};
 for(const path of ['/api/admin/qr-attendance','/api/admin/qr-attendance/station','/api/mobile/qr-attendance/access']){
  const r=await worker.fetch(new Request('https://example.test'+path),env,{});assert.equal(r.status,503);
 }
 for(const path of ['/api/admin/qr-attendance/cards','/api/mobile/qr-attendance/employee','/api/mobile/qr-attendance/student']){
  const r=await worker.fetch(new Request('https://example.test'+path,{method:'POST',body:'{}',headers:{'content-type':'application/json'}}),env,{});assert.equal(r.status,503);
 }
});
