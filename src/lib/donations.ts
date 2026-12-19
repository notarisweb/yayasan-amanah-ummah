import {z} from 'zod';

const base='https://donasi.yayasanamanahummah.id/';
const img=base+'wp-content/uploads/2026/04/';
const safeHttps=z.string().trim().max(1000).refine(s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}});
export const donationImage=z.union([z.literal(''),safeHttps,z.string().regex(/^\/api\/public\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)]);
export const qrisImage=z.union([z.literal(''),z.string().regex(/^\/api\/public\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)]);
export const donationWhatsApp=z.union([z.literal(''),z.string().regex(/^https:\/\/wa\.me\/[1-9][0-9]{7,14}$/)]);
export const campaignSchema=z.object({
 id:z.string().regex(/^[a-z0-9-]{1,60}$/),title:z.string().trim().min(2).max(160),category:z.string().trim().min(2).max(40),
 summary:z.string().trim().min(2).max(360),image:donationImage,goal:z.number().int().positive().max(1_000_000_000_000),raised:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
 active:z.boolean(),source:z.union([z.literal(''),safeHttps]),
});
export type Campaign=z.infer<typeof campaignSchema>;
export const sourceCampaigns:Campaign[]=[
 {id:'peduli-yatim',title:'Peduli Yatim',category:'Sosial',summary:'Bantu mendukung kebutuhan dan kesejahteraan anak yatim melalui program kepedulian yayasan.',image:img+'Yayasan-Amanah-Ummah-Surakarta-2-scaled-300x300.png',goal:100000000,raised:0,active:true,source:base+'product/36/'},
 {id:'masjid-sumatera',title:'Sedekah Untuk Kebersihan Masjid Daerah Terdampak Bencana Sumatera',category:'Kemanusiaan',summary:'Dukung pemulihan kebersihan masjid di wilayah Sumatera yang terdampak banjir dan longsor.',image:img+'Yayasan-Amanah-Ummah-Surakarta-3-scaled-300x300.png',goal:100000000,raised:0,active:true,source:base+'product/sedekah-untuk-kebersihan-masjid-daerah-terdampak-bencana-sumatera/'},
 {id:'kurban-1447',title:'Tebar Kurban Tebar Kebaikan 1447 H',category:'Kurban',summary:'Program kurban Iduladha 1447 H. Periode penggalangan dana ini telah berakhir.',image:img+'Putih-HIjau-Simple-Harga-Hewan-Qurban-Banner-scaled-300x300.png',goal:245000000,raised:0,active:false,source:base+'product/tebar-kurban-tebar-kebaikan-1447-h/'},
];
export const campaignsSchema=z.array(campaignSchema).max(60).refine(c=>new Set(c.map(v=>v.id)).size===c.length,'ID kampanye harus unik.');
export const presets=[10000,25000,50000,100000,250000,500000];
export const rupiah=(v:number)=>'Rp'+new Intl.NumberFormat('id-ID',{maximumFractionDigits:0}).format(v);
export const normalizeDonorPhone=(s:string)=>{const value=s.trim().replace(/^\+/,'').replace(/[\s()-]/g,'');const normalized=value.startsWith('0')?'62'+value.slice(1):value;return /^[1-9]\d{7,14}$/.test(normalized)?normalized:null;};
export const donorSchema=z.object({name:z.string().trim().min(2).max(100).refine(s=>!/[\x00-\x1f\x7f]/.test(s)),phone:z.string().max(30).refine(s=>!!normalizeDonorPhone(s),'Nomor WhatsApp tidak valid.'),amount:z.number().int().min(1000).max(100_000_000)});
export type Donor=z.infer<typeof donorSchema>;
export type DonationSettings={donation_enabled:boolean;donation_qris_url:string;donation_admin_whatsapp:string};
export function donationReady(s:DonationSettings){return s.donation_enabled&&qrisImage.safeParse(s.donation_qris_url).success&&!!s.donation_qris_url&&donationWhatsApp.safeParse(s.donation_admin_whatsapp).success&&!!s.donation_admin_whatsapp;}
export function confirmationUrl(s:DonationSettings,c:Campaign,d:Donor,reference?:string){
 if(!donationReady(s)||!c.active||!donorSchema.safeParse(d).success)return null;
 const msg=['Assalamu’alaikum, Admin Lumbung Sedekah Amanah Ummah.','Saya ingin mengonfirmasi pembayaran donasi melalui QRIS.','','Program: '+c.title,...(reference?['Referensi donasi: '+reference]:[]),'Nama donatur: '+d.name.trim(),'WhatsApp: +'+normalizeDonorPhone(d.phone),'Nominal: '+rupiah(d.amount),'','Mohon verifikasi pembayaran saya. Saya akan melampirkan bukti transfer bila diperlukan.','Terima kasih.'].join('\n');
 return s.donation_admin_whatsapp+'?text='+encodeURIComponent(msg);
}
