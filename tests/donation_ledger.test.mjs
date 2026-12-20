import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.ts';
import {sourceCampaigns,confirmationUrl,normalizeDonorPhone} from '../src/lib/donations.ts';
import {webDonationSchema,adminDonationSchema,reviewDonationSchema,filtersSchema,allowedCampaignChange,generateReference,paymentRef,todayJakarta,csvField} from '../src/lib/donationLedgerSchema.ts';
const id='00000000-0000-4000-8000-000000000001';
const valid={name:'Donatur Uji',phone:'081234567890',amount:25000,campaign_id:'peduli-yatim',request_key:id};
test('public donation requires consent and rejects client-controlled status, method and invalid money',()=>{
 assert.equal(webDonationSchema.safeParse({...valid,consent:true}).success,true);
 for(const d of [{...valid,consent:false},{...valid,consent:true,status:'verified'},{...valid,consent:true,payment_method:'cash'},{...valid,consent:true,amount:0},{...valid,consent:true,amount:1000.5},{...valid,consent:true,phone:'012345678901234'}])assert.equal(webDonationSchema.safeParse(d).success,false);
 assert.equal(normalizeDonorPhone('081234567890'),'6281234567890');
 assert.equal(adminDonationSchema.safeParse({...valid,payment_method:'cash'}).success,true);
 assert.equal(adminDonationSchema.safeParse({...valid,payment_method:'cash',status:'verified'}).success,false);
});
test('review needs actual payment reference/date and explicit confirmation; corrections need reason',()=>{
 const p={id,action:'verify',payment_reference:'QRIS-TEST-123',payment_date:todayJakarta(),verified:true,note:''};
 assert.equal(reviewDonationSchema.safeParse(p).success,true);
 for(const v of [{...p,verified:false},{...p,payment_reference:''},{...p,payment_date:'2999-01-01'},{...p,amount:4},{id,action:'void',note:''},{id,action:'reject',note:''}])assert.equal(reviewDonationSchema.safeParse(v).success,false);
 assert.equal(reviewDonationSchema.safeParse({id,action:'void',note:'Koreksi duplikat'}).success,true);
 assert.equal(paymentRef(' AbC 123 '),'ABC123');assert.match(generateReference(),/^AU-[0-9A-F]{16}$/);
});
test('published campaign ids and legacy balances are immutable; new campaign starts at zero',()=>{
 assert.equal(allowedCampaignChange(sourceCampaigns,sourceCampaigns.map(c=>({...c,active:false}))),true);
 assert.equal(allowedCampaignChange(sourceCampaigns,sourceCampaigns.slice(1)),false);
 assert.equal(allowedCampaignChange(sourceCampaigns,sourceCampaigns.map(c=>({...c,raised:1}))),false);
 assert.equal(allowedCampaignChange(sourceCampaigns,[...sourceCampaigns,{...sourceCampaigns[0],id:'new',raised:0}]),true);
});
test('report filters reject invalid periods; CSV prevents formula injection',()=>{
 assert.equal(filtersSchema.safeParse({from:'2026-12-01',to:'2026-12-31',page:'2'}).success,true);
 assert.equal(filtersSchema.safeParse({from:'2026-12-31',to:'2026-12-01'}).success,false);
 assert.equal(filtersSchema.safeParse({page:'-1'}).success,false);
 assert.equal(csvField('=1+1'),"\"'=1+1\"");assert.equal(csvField('hello "world"'),'"hello ""world"""');
});
test('WhatsApp confirmation carries its ledger reference',()=>{
 const official={donation_enabled:true,donation_qris_url:'/api/public/media/00000000-0000-4000-8000-000000000001',donation_admin_whatsapp:'https://wa.me/6281234567890'};
 const link=confirmationUrl(official,sourceCampaigns[0],valid,'AU-0123456789ABCDEF');assert.match(new URL(link).searchParams.get('text'),/Referensi donasi: AU-0123456789ABCDEF/);
});
test('retired donation routes fail closed and reject cross-origin creation',async()=>{
 const req=(p,options={})=>worker.fetch(new Request('https://example.test'+p,options),{},{});
 for(const path of ['transactions','reports'])assert.equal((await req('/api/admin/donations/'+path)).status,503);
 for(const path of ['/api/admin/donations/transactions','/api/admin/donations/review','/api/public/donations/create']){
  assert.equal((await req(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,path.startsWith('/api/public/')?410:503);
  assert.equal((await req(path,{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:'{}'})).status,403);
 }
});
