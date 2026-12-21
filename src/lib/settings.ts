import {z} from 'zod';
import {foundation,news} from './content';
import {campaignsSchema,sourceCampaigns,qrisImage,donationWhatsApp} from './donations';
const publicHttps=z.string().trim().max(1000).refine(value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}},'Gunakan URL HTTPS yang valid.');
const whatsappUrl=z.string().trim().regex(/^https:\/\/wa\.me\/[1-9][0-9]{7,14}$/);
const internalImage=z.string().regex(/^\/api\/public\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const imageUrl=z.union([z.literal(''),publicHttps,internalImage]);
export const officialLogo='/logo-au.png';
export const featuredNewsLimit=5;
export const featuredNewsIdsSchema=z.array(z.uuid().transform(v=>v.toLowerCase())).max(featuredNewsLimit).refine(ids=>new Set(ids).size===ids.length,'Pilih berita yang berbeda.');
export const featuredNewsSettingsSchema=z.object({featured_news_ids:featuredNewsIdsSchema}).strict();
export const settingsSchema=z.object({
 brand_name:z.string().trim().min(2).max(40),
 full_name:z.string().trim().min(2).max(120),
 location:z.string().trim().min(2).max(100),
 tagline:z.string().trim().min(2).max(180),
 address:z.string().trim().min(2).max(250),
 email:z.email().max(160),
 phone:z.string().trim().regex(/^[+0-9 ()-]{7,25}$/),
 whatsapp:whatsappUrl,
 humas_whatsapp:whatsappUrl.default('https://wa.me/6285700700135'),
 donate:publicHttps,
 donation_enabled:z.boolean().default(false),
 donation_qris_url:qrisImage.default(''),
 donation_admin_whatsapp:donationWhatsApp.default(''),
 donation_campaigns:campaignsSchema.default(sourceCampaigns),
 featured_news_ids:featuredNewsIdsSchema.default([]),
 logo_url:z.union([z.literal(officialLogo),imageUrl]),
 hero_image_url:z.union([publicHttps,internalImage]),
 hero_image_alt:z.string().trim().min(2).max(220),
 hero_caption_label:z.string().trim().max(80),
 hero_caption:z.string().trim().max(140),
});
// Separate write scopes: one dashboard module cannot overwrite another's data.
export const websiteSettingsSchema=settingsSchema.omit({donation_enabled:true,donation_qris_url:true,donation_admin_whatsapp:true,donation_campaigns:true,featured_news_ids:true});
export const donationCampaignSettingsSchema=z.object({donation_campaigns:campaignsSchema}).strict();
export const donationPaymentSettingsSchema=z.object({donation_enabled:z.boolean(),donation_qris_url:qrisImage,donation_admin_whatsapp:donationWhatsApp}).strict();
export const postImageSchema=imageUrl.optional();
export type SiteSettings=z.infer<typeof settingsSchema>;
export const defaultSettings:SiteSettings={
 brand_name:'Amanah Ummah',
 full_name:foundation.name,
 location:'Surakarta, Jawa Tengah',
 tagline:foundation.tagline,
 address:foundation.address,
 email:foundation.email,
 phone:foundation.phone,
 whatsapp:foundation.whatsapp,
 humas_whatsapp:'https://wa.me/6285700700135',
 donate:'https://amanah-ummah-crowdfunding.nhawari71.workers.dev',
 donation_enabled:false,
 donation_qris_url:'',
 donation_admin_whatsapp:'',
 donation_campaigns:sourceCampaigns,
 featured_news_ids:[],
 logo_url:officialLogo,
 hero_image_url:news[0].image,
 hero_image_alt:'Dokumentasi kegiatan pendidik Yayasan Amanah Ummah dari situs resmi',
 hero_caption_label:'Pengembangan pendidikan',
 hero_caption:'Bersama, bertumbuh untuk umat.',
};
export function readSettings(raw:unknown):SiteSettings{
 const p=settingsSchema.safeParse(raw);return p.success?p.data:defaultSettings;
}
