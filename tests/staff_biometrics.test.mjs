import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bioMessage,verifyStaffSignature,pairingCode} from '../src/lib/staffBiometrics.ts';
import worker from '../src/worker.ts';
const b64=v=>Buffer.from(v).toString('base64url');
const id='3188fb21-bd52-4cda-8c6c-7db86f484ec7';
test('device signature binds action and challenge; wrong key, forged, and replayed message fails',async()=>{
 const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:Uint8Array.of(1,0,1),hash:'SHA-256'},true,['sign','verify']);
 const pub=b64(await crypto.subtle.exportKey('spki',key.publicKey)),msg=bioMessage('attendance',id,'check_in');
 const proof=b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(msg)));
 assert.equal(await verifyStaffSignature(pub,proof,msg),true);
 assert.equal(await verifyStaffSignature(pub,proof,bioMessage('attendance',id,'check_out')),false);
 assert.equal(await verifyStaffSignature(pub,proof,bioMessage('attendance',crypto.randomUUID(),'check_in')),false);
 assert.equal(await verifyStaffSignature(pub,proof,bioMessage('enroll',id)),false);
 assert.equal(await verifyStaffSignature(pub,'fake',msg),false);
 assert.equal(await verifyStaffSignature('fake',proof,msg),false);
 assert.match(await pairingCode(pub),/^[A-F0-9]{12}$/);
});
test('biometric API requires authenticated staff/admin sessions',async()=>{
 for(const path of ['/api/admin/biometric','/api/admin/biometric/policy','/api/admin/biometric/device','/api/mobile/biometric/enroll/start','/api/mobile/biometric/enroll/finish','/api/mobile/biometric/attendance/start','/api/mobile/biometric/attendance/finish']){
  const opts=path==='/api/admin/biometric'?{}:{method:'POST',body:'{}',headers:{'content-type':'application/json'}};
  assert.equal((await worker.fetch(new Request('https://example.test'+path,opts),{},{})).status,503);
 }
});
