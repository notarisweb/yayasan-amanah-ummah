import type {Hono} from 'hono';
import {neon} from '@neondatabase/serverless';
import type {Env,Member} from '../worker';
import type {MobileMember} from './schoolOperations';
import {type SiteSettings} from './settings';
import {donationReady} from './donations';
import {webDonationSchema,adminDonationSchema,reviewDonationSchema,filtersSchema,confirmationSchema,normalizedPhone,generateReference,paymentRef} from './donationLedgerSchema';

import {fonnteConfigured,sendDonationNotification,type NotificationStatus} from './fonnte';

type App=Hono<{Bindings:Env;Variables:{member:Member;mobile:MobileMember}}>;
const db=(e:Env)=>neon(e.DATABASE_URL!);
const err=(c:any,message:string,status=400)=>c.json({error:message},status);
const auth=(e:Env)=>!!(e.DATABASE_URL&&e.BETTER_AUTH_SECRET&&e.BETTER_AUTH_URL);
const uniqueError=(e:unknown)=>(e as {code?:string})?.code==='23505';
export async function verifiedTotals(env:Env){
 if(!env.DATABASE_URL)return {};
 const r=await db(env)`SELECT campaign_id,sum(amount)::bigint AS total FROM donation_transactions WHERE status='verified' GROUP BY campaign_id`;
 return Object.fromEntries(r.map(v=>[String(v.campaign_id),Number(v.total)]));
}
export async function publicDonationSettings(env:Env,settings:SiteSettings):Promise<SiteSettings>{
 const totals=await verifiedTotals(env);
 return {...settings,donation_campaigns:settings.donation_campaigns.map(c=>({...c,raised:c.raised+(totals[c.id]||0)}))};
}
export function registerDonationLedger(app:App,getSettings:(e:Env)=>Promise<SiteSettings>,rate:(c:any,scope:string,max:number,seconds:number)=>Promise<boolean>){
 // All admin routes are behind the existing session/membership middleware.
 app.post('/api/public/donations/create',async c=>{
  if(!auth(c.env))return err(c,'Pencatatan donasi belum tersedia.',503);
  const p=webDonationSchema.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Periksa data donatur dan persetujuan.');
  const d=p.data,s=await getSettings(c.env);const campaign=s.donation_campaigns.find(v=>v.id===d.campaign_id&&v.active);
  if(!campaign||!donationReady(s))return err(c,'Pembayaran program ini belum tersedia.',403);
  if(!await rate(c,'donation-create',10,3600))return err(c,'Terlalu banyak permintaan. Coba kembali nanti.',429);
  if(!await rate({...c,env:c.env,req:{header:()=> 'global'}},'donation-create-global',2000,86400))return err(c,'Pencatatan sementara penuh. Hubungi admin.',429);
  const sql=db(c.env),phone=normalizedPhone(d.phone),ref=generateReference();
  const [inserted]=await sql`INSERT INTO donation_transactions(request_key,reference,campaign_id,campaign_title,donor_name,donor_phone,amount,payment_method,source)
   VALUES(${d.request_key}::uuid,${ref},${campaign.id},${campaign.title},${d.name},${phone},${d.amount},'qris','web') ON CONFLICT(request_key) DO NOTHING RETURNING reference`;
  const payment={qris_url:s.donation_qris_url,admin_whatsapp:s.donation_admin_whatsapp};
  if(inserted)return c.json({reference:inserted.reference,...payment},201);
  const [same]=await sql`SELECT reference FROM donation_transactions WHERE request_key=${d.request_key}::uuid AND campaign_id=${campaign.id} AND donor_name=${d.name} AND donor_phone=${phone} AND amount=${d.amount} AND status='pending' AND source='web'`;
  return same?c.json({reference:same.reference,...payment}):err(c,'Permintaan ini sudah digunakan. Buka kembali formulir donasi.',409);
 });
 // A confirmation is an assertion by the donor, not a verified payment.
 app.post('/api/public/donations/confirm',async c=>{
  if(!auth(c.env))return err(c,'Konfirmasi donasi belum tersedia.',503);
  const p=confirmationSchema.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Referensi konfirmasi tidak valid.');
  const d=p.data,sql=db(c.env);
  if(!await rate(c,'donation-confirm',20,3600))return err(c,'Terlalu banyak permintaan. Coba lagi nanti.',429);
  const [existing]=await sql`SELECT notification_status,confirmed_at,status FROM donation_transactions WHERE reference=${d.reference} AND request_key=${d.request_key}::uuid AND source='web'`;
  if(!existing)return err(c,'Referensi konfirmasi tidak ditemukan.',404);
  if(existing.confirmed_at)return c.json({confirmed:true,notification:existing.notification_status});
  if(existing.status!=='pending')return err(c,'Transaksi sudah diperiksa admin.',409);
  const s=await getSettings(c.env);
  let notification:NotificationStatus='unconfigured';
  if(fonnteConfigured(c.env.FONNTE_TOKEN)&&donationReady(s)){
   // Cap notification attempts to reduce abuse and protect messaging quota.
   notification=await rate({...c,env:c.env,req:{header:()=> 'global'}},'donation-fonnte-global',50,86400)?'sending':'limited';
  }
  const [claimed]=await sql`UPDATE donation_transactions SET confirmed_at=now(),notification_status=${notification} WHERE reference=${d.reference} AND request_key=${d.request_key}::uuid AND source='web' AND status='pending' AND confirmed_at IS NULL RETURNING reference,campaign_title,amount`;
  if(!claimed){
   const [same]=await sql`SELECT notification_status,confirmed_at FROM donation_transactions WHERE reference=${d.reference} AND request_key=${d.request_key}::uuid AND source='web'`;
   return same?.confirmed_at?c.json({confirmed:true,notification:same.notification_status}):err(c,'Transaksi sudah diperiksa admin.',409);
  }
  if(notification==='sending'){
   const result=await sendDonationNotification(c.env.FONNTE_TOKEN!,s.donation_admin_whatsapp,{reference:String(claimed.reference),campaign_title:String(claimed.campaign_title),amount:String(claimed.amount)});
   await sql`UPDATE donation_transactions SET notification_status=${result} WHERE reference=${d.reference} AND request_key=${d.request_key}::uuid AND notification_status='sending'`;
   notification=result;
  }
  return c.json({confirmed:true,notification});
 });
 app.get('/api/admin/donations/notification-status',async c=>{
  if(c.get('member').role!=='foundation_admin')return err(c,'Akses yayasan diperlukan.',403);
  return c.json({configured:fonnteConfigured(c.env.FONNTE_TOKEN),daily_limit:50});
 });
 app.post('/api/admin/donations/transactions',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses yayasan diperlukan.',403);
  const p=adminDonationSchema.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Periksa data transaksi.');
  const d=p.data,s=await getSettings(c.env),campaign=s.donation_campaigns.find(v=>v.id===d.campaign_id);
  if(!campaign)return err(c,'Program tidak ditemukan.',404);
  const sql=db(c.env),phone=normalizedPhone(d.phone),ref=generateReference();
  const [row]=await sql`WITH created AS (
    INSERT INTO donation_transactions(request_key,reference,campaign_id,campaign_title,donor_name,donor_phone,amount,payment_method,source,created_by)
     VALUES(${d.request_key}::uuid,${ref},${campaign.id},${campaign.title},${d.name},${phone},${d.amount},${d.payment_method},'admin',${m.userId}) ON CONFLICT(request_key) DO NOTHING RETURNING id,reference
   ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'donation.create',id::text FROM created)
   SELECT id,reference FROM created`;
  if(row)return c.json({ok:true,reference:row.reference},201);
  const [exists]=await sql`SELECT reference FROM donation_transactions WHERE request_key=${d.request_key}::uuid AND campaign_id=${campaign.id} AND donor_name=${d.name} AND donor_phone=${phone} AND amount=${d.amount} AND source='admin' AND created_by=${m.userId} AND payment_method=${d.payment_method}`;
  return exists?c.json({ok:true,reference:exists.reference}):err(c,'Permintaan transaksi sudah digunakan.',409);
 });
 app.post('/api/admin/donations/review',async c=>{
  const m=c.get('member');if(m.role!=='foundation_admin')return err(c,'Akses yayasan diperlukan.',403);
  const p=reviewDonationSchema.safeParse(await c.req.json().catch(()=>null));if(!p.success)return err(c,'Periksa referensi, tanggal dan catatan verifikasi.');
  const d=p.data,sql=db(c.env);let rows;
  try{
   if(d.action==='verify'){
    const ref=paymentRef(d.payment_reference);if(ref.length<3)return err(c,'Referensi pembayaran tidak valid.');
    rows=await sql`WITH changed AS (
      UPDATE donation_transactions SET status='verified',payment_reference=${ref},payment_date=${d.payment_date}::date,reviewed_at=now(),reviewed_by=${m.userId},review_note=${d.note}
      WHERE id=${d.id}::uuid AND status='pending' AND ${d.payment_date}::date<=(now() AT TIME ZONE 'Asia/Jakarta')::date RETURNING id,status
     ), logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'donation.verify',id::text FROM changed)
     SELECT id,status FROM changed`;
   }else if(d.action==='reject'){
    rows=await sql`WITH changed AS (UPDATE donation_transactions SET status='rejected',reviewed_at=now(),reviewed_by=${m.userId},review_note=${d.note} WHERE id=${d.id}::uuid AND status='pending' RETURNING id,status),
      logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'donation.reject',id::text FROM changed) SELECT id,status FROM changed`;
   }else{
    rows=await sql`WITH changed AS (UPDATE donation_transactions SET status='voided',voided_at=now(),voided_by=${m.userId},void_reason=${d.note} WHERE id=${d.id}::uuid AND status='verified' RETURNING id,status),
      logged AS (INSERT INTO audit_log(actor,action,target) SELECT ${m.userId},'donation.void',id::text FROM changed) SELECT id,status FROM changed`;
   }
  }catch(e){if(uniqueError(e))return err(c,'Referensi pembayaran telah digunakan pada transaksi terverifikasi lain.',409);throw e}
  return rows.length?c.json({ok:true,status:rows[0].status}):err(c,'Status transaksi sudah berubah atau data tidak ditemukan. Muat ulang daftar.',409);
 });
 app.get('/api/admin/donations/transactions',async c=>{
  if(c.get('member').role!=='foundation_admin')return err(c,'Akses yayasan diperlukan.',403);
  const p=filtersSchema.safeParse(c.req.query());if(!p.success)return err(c,'Filter tidak valid.');
  const d=p.data,sql=db(c.env),offset=(d.page-1)*25;
  const rows=await sql`SELECT id,reference,campaign_id,campaign_title,donor_name,donor_phone,amount,payment_method,source,status,created_at,payment_date,payment_reference,reviewed_at,review_note,voided_at,void_reason,confirmed_at,notification_status
   FROM donation_transactions WHERE (${d.campaign}='' OR campaign_id=${d.campaign})
   AND (${d.status}='all' OR status=${d.status})
   AND (NULLIF(${d.from},'')::date IS NULL OR COALESCE(payment_date,(created_at AT TIME ZONE 'Asia/Jakarta')::date)>=NULLIF(${d.from},'')::date)
   AND (NULLIF(${d.to},'')::date IS NULL OR COALESCE(payment_date,(created_at AT TIME ZONE 'Asia/Jakarta')::date)<=NULLIF(${d.to},'')::date)
   AND (${d.q}='' OR strpos(lower(donor_name||' '||donor_phone||' '||reference||' '||coalesce(payment_reference,'')),lower(${d.q}))>0)
   ORDER BY created_at DESC,id DESC LIMIT 26 OFFSET ${offset}`;
  return c.json({items:rows.slice(0,25),page:d.page,hasMore:rows.length>25});
 });
 app.get('/api/admin/donations/reports',async c=>{
  if(c.get('member').role!=='foundation_admin')return err(c,'Akses yayasan diperlukan.',403);
  const p=filtersSchema.safeParse(c.req.query());if(!p.success)return err(c,'Filter tidak valid.');
  const d=p.data,sql=db(c.env);
  const rows=await sql`SELECT campaign_id,max(campaign_title) AS campaign_title,
   count(*) FILTER(WHERE status='verified')::int AS verified_count,coalesce(sum(amount) FILTER(WHERE status='verified'),0)::bigint AS verified_total,
   count(*) FILTER(WHERE status='pending')::int AS pending_count,coalesce(sum(amount) FILTER(WHERE status='pending'),0)::bigint AS pending_total,
   count(*) FILTER(WHERE status='rejected')::int AS rejected_count,count(*) FILTER(WHERE status='voided')::int AS voided_count,
   coalesce(sum(amount) FILTER(WHERE status='voided'),0)::bigint AS voided_total
   FROM donation_transactions WHERE (${d.campaign}='' OR campaign_id=${d.campaign})
   AND (NULLIF(${d.from},'')::date IS NULL OR COALESCE(payment_date,(created_at AT TIME ZONE 'Asia/Jakarta')::date)>=NULLIF(${d.from},'')::date)
   AND (NULLIF(${d.to},'')::date IS NULL OR COALESCE(payment_date,(created_at AT TIME ZONE 'Asia/Jakarta')::date)<=NULLIF(${d.to},'')::date)
   GROUP BY campaign_id ORDER BY verified_total DESC,campaign_id`;
  const keys=['verified_count','verified_total','pending_count','pending_total','rejected_count','voided_count','voided_total'];
  const summary=Object.fromEntries(keys.map(k=>[k,rows.reduce((sum,row)=>sum+Number(row[k]),0)]));
  return c.json({rows,summary,from:d.from,to:d.to});
 });
}
