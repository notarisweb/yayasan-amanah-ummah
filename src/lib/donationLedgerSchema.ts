import {z} from 'zod';
import {donorSchema,normalizeDonorPhone,type Campaign} from './donations';
const campaignId=z.string().regex(/^[a-z0-9-]{1,60}$/);
const date=z.iso.date();
const note=z.string().trim().max(500).refine(s=>!/[\x00-\x08\x0b-\x1f\x7f]/.test(s));
const fields=donorSchema.extend({campaign_id:campaignId,request_key:z.uuid()});
export const confirmationSchema=z.object({request_key:z.uuid(),reference:z.string().regex(/^AU-[0-9A-F]{16}$/)}).strict();
export const webDonationSchema=fields.extend({consent:z.literal(true)}).strict();
export const adminDonationSchema=fields.extend({payment_method:z.enum(['qris','transfer','cash'])}).strict();
export const statuses=['pending','verified','rejected','voided'] as const;
export type DonationStatus=typeof statuses[number];
export const statusLabel:Record<DonationStatus,string>={pending:'Menunggu',verified:'Terverifikasi',rejected:'Ditolak',voided:'Dibatalkan'};
export const paymentLabel={qris:'QRIS',transfer:'Transfer bank',cash:'Tunai'} as const;
export function todayJakarta(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
export const reviewDonationSchema=z.discriminatedUnion('action',[
 z.object({id:z.uuid(),action:z.literal('verify'),payment_reference:z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9 ./_:-]*$/),payment_date:date,verified:z.literal(true),note:note.default('')}).strict(),
 z.object({id:z.uuid(),action:z.literal('reject'),note:note.pipe(z.string().min(3))}).strict(),
 z.object({id:z.uuid(),action:z.literal('void'),note:note.pipe(z.string().min(3))}).strict(),
]).refine(d=>d.action!=='verify'||d.payment_date<=todayJakarta(),'Tanggal pembayaran tidak boleh di masa depan.');
export const filtersSchema=z.object({campaign:z.union([campaignId,z.literal('')]).default(''),from:z.union([date,z.literal('')]).default(''),to:z.union([date,z.literal('')]).default(''),status:z.enum(['all',...statuses]).default('all'),q:z.string().trim().max(100).default(''),page:z.coerce.number().int().min(1).max(10000).default(1)}).refine(d=>!d.from||!d.to||d.from<=d.to,'Rentang tanggal tidak valid.');
export type LedgerFilters=z.infer<typeof filtersSchema>;
export const normalizedPhone=(s:string)=>normalizeDonorPhone(s)!;
export const paymentRef=(s:string)=>s.trim().replace(/\s+/g,'').toUpperCase();
export const generateReference=()=> 'AU-'+crypto.randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
export function allowedCampaignChange(old:Campaign[],next:Campaign[]){
 const previous=new Map(old.map(c=>[c.id,c]));
 // Legacy totals are opening amounts, never editable transaction amounts.
 return next.every(c=>c.raised===(previous.get(c.id)?.raised??0))&&old.every(c=>next.some(n=>n.id===c.id));
}
export function csvField(value:unknown){
 const raw=String(value??'');
 const safe=/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replaceAll('"','""')+'"';
}
