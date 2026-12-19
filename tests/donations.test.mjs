import {test} from 'node:test';
import assert from 'node:assert/strict';
import {donationReady,sourceCampaigns,confirmationUrl,donorSchema,normalizeDonorPhone,campaignsSchema} from '../src/lib/donations.ts';
import {defaultSettings,readSettings,settingsSchema} from '../src/lib/settings.ts';
import {isImageBytes} from '../src/lib/mediaProtocol.ts';

const official={donation_enabled:true,donation_qris_url:'/api/public/media/00000000-0000-4000-8000-000000000001',donation_admin_whatsapp:'https://wa.me/6281234567890'};
const donor={name:'Nama Uji',phone:'081234567890',amount:25000};
test('source campaigns imported with closed kurban and unique ids',()=>{assert.equal(sourceCampaigns.length,3);assert.equal(sourceCampaigns.find(c=>c.id==='kurban-1447').active,false);assert.equal(campaignsSchema.safeParse(sourceCampaigns).success,true);assert.equal(sourceCampaigns.filter(c=>c.active).length,2)});
test('legacy settings remain readable and payment stays off until explicit approval',()=>{const {donation_enabled,donation_qris_url,donation_admin_whatsapp,donation_campaigns,...old}=defaultSettings;const settings=readSettings({...old,brand_name:'Yayasan Uji'});assert.equal(settings.brand_name,'Yayasan Uji');assert.equal(settings.donation_campaigns.length,3);assert.equal(donationReady(settings),false)});
test('only approved official internally hosted QRIS and exact WhatsApp link enable payment',()=>{assert.equal(donationReady(official),true);for(const o of [{...official,donation_enabled:false},{...official,donation_qris_url:''},{...official,donation_qris_url:'https://example.test/qris.jpg'},{...official,donation_admin_whatsapp:'https://wa.me.evil.test/6281234567890'}])assert.equal(donationReady(o),false);assert.equal(settingsSchema.safeParse({...defaultSettings,donation_qris_url:'javascript:alert(1)'}).success,false)});
test('confirmation builds correctly encoded user-initiated message with exact amount and approved recipient',()=>{const result=confirmationUrl(official,sourceCampaigns[0],donor);assert.ok(result);const u=new URL(result);assert.equal(u.hostname,'wa.me');assert.equal(u.pathname,'/6281234567890');const message=u.searchParams.get('text');assert.match(message,/Peduli Yatim/);assert.match(message,/Nama Uji/);assert.match(message,/\+6281234567890/);assert.match(message,/Rp25\.000/);assert.match(message,/Mohon verifikasi/);assert.equal(confirmationUrl(official,sourceCampaigns[2],donor),null);assert.equal(confirmationUrl(defaultSettings,sourceCampaigns[0],donor),null)});
test('donation form rejects invalid numbers and control characters',()=>{for(const data of [{...donor,amount:-1},{...donor,amount:1000.5},{...donor,amount:1},{...donor,phone:'abc'},{...donor,name:'abc\nadmin'}])assert.equal(donorSchema.safeParse(data).success,false);assert.equal(normalizeDonorPhone('+62 857-0070-0135'),'6285700700135')});
test('invalid PNG signature rejected',()=>{assert.equal(isImageBytes(new Uint8Array(50),'image/png'),false)});

test('website changes cannot overwrite donation settings; each donation write is independently validated',async()=>{
 const {websiteSettingsSchema,donationCampaignSettingsSchema,donationPaymentSettingsSchema}=await import('../src/lib/settings.ts');
 const existing={...defaultSettings,...official};
 const general=websiteSettingsSchema.parse({...existing,brand_name:'Nama Baru',donation_enabled:false,donation_campaigns:[]});
 assert.equal('donation_enabled' in general,false);assert.equal('donation_campaigns' in general,false);
 assert.equal(donationReady({...existing,...general}),true);
 const newProgram={...sourceCampaigns[0],id:'program-baru',title:'Program Baru'};
 const campaigns=donationCampaignSettingsSchema.parse({donation_campaigns:[newProgram,...sourceCampaigns]});
 assert.equal(campaigns.donation_campaigns.length,4);assert.equal(campaigns.donation_campaigns[0].id,'program-baru');
 assert.equal(donationCampaignSettingsSchema.safeParse({}).success,false);
 assert.equal(donationCampaignSettingsSchema.safeParse({...campaigns,donation_enabled:false}).success,false);
 assert.equal(donationCampaignSettingsSchema.safeParse({donation_campaigns:[newProgram,newProgram]}).success,false);
 assert.equal(donationPaymentSettingsSchema.safeParse(official).success,true);
 assert.equal(donationPaymentSettingsSchema.safeParse({}).success,false);
 assert.equal(donationPaymentSettingsSchema.safeParse({...official,donation_campaigns:[]}).success,false);
 assert.deepEqual({...existing,...campaigns}.donation_qris_url,official.donation_qris_url);
});
