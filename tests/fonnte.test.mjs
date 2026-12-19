import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmationSchema} from '../src/lib/donationLedgerSchema.ts';
import {sendDonationNotification,donationNotification} from '../src/lib/fonnte.ts';
import worker from '../src/worker.ts';
const d={reference:'AU-0123456789ABCDEF',campaign_title:'Peduli Yatim',amount:25000,donor_name:'Identitas Rahasia',donor_phone:'628123456789'};
const config='https://wa.me/628111111111';
test('confirmation capability requires reference and private request key; no client-supplied recipient or money',()=>{
 const p={reference:d.reference,request_key:'00000000-0000-4000-8000-000000000001'};
 assert.equal(confirmationSchema.safeParse(p).success,true);
 for(const v of [{reference:d.reference},{...p,amount:1000},{...p,target:'6281'},{...p,reference:'other'}])assert.equal(confirmationSchema.safeParse(v).success,false);
});
test('Fonnte request sends minimal details only to verified configured admin, status is queued, not delivered',async()=>{
 const status=await sendDonationNotification('dummy',config,d,async(url,opts)=>{
  assert.equal(url,'https://api.fonnte.com/send');assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'dummy');
  assert.equal(opts.body.get('target'),'628111111111');assert.match(opts.body.get('message'),/AU-0123456789ABCDEF/);assert.match(opts.body.get('message'),/Rp25.000/);
  assert.doesNotMatch(opts.body.get('message'),/Identitas Rahasia|628123456789/);
  return Response.json({status:true,process:'pending'});
 });assert.equal(status,'queued');assert.match(donationNotification(d),/Menunggu verifikasi admin/);
});
test('provider failures and ambiguous responses cannot claim delivery; no invalid target calls',async()=>{
 assert.equal(await sendDonationNotification('dummy',config,d,async()=>Response.json({status:false,reason:'insufficient quota'})),'failed');
 assert.equal(await sendDonationNotification('dummy',config,d,async()=>{throw Error('offline')}),'unknown');
 assert.equal(await sendDonationNotification('dummy',config,d,async()=>Response.json({unexpected:true})),'unknown');
 assert.equal(await sendDonationNotification('dummy','https://evil.test/123',d,async()=>{throw Error('should not call')}),'failed');
});
test('confirmation routes reject unconfigured environment and cross origin requests',async()=>{
 const path='https://example.test/api/public/donations/confirm';
 assert.equal((await worker.fetch(new Request(path,{method:'POST',body:'{}'}),{},{})).status,503);
 assert.equal((await worker.fetch(new Request(path,{method:'POST',headers:{Origin:'https://untrusted.test'},body:'{}'}),{},{})).status,403);
 assert.equal((await worker.fetch(new Request('https://example.test/api/admin/donations/notification-status'),{},{})).status,503);
});
