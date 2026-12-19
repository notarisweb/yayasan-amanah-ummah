import {donationWhatsApp,rupiah} from './donations';
export type NotificationStatus='not_requested'|'sending'|'queued'|'failed'|'unknown'|'unconfigured'|'limited';
export const notificationLabel:Record<NotificationStatus,string>={not_requested:'Belum dikonfirmasi',sending:'Sedang diproses',queued:'Masuk antrean Fonnte',failed:'Fonnte menolak permintaan',unknown:'Pengiriman belum dapat dipastikan',unconfigured:'Notifikasi otomatis belum aktif',limited:'Batas notifikasi tercapai'};
export type NoticeDonation={reference:string;campaign_title:string;amount:number|string};
export function donationNotification(d:NoticeDonation){
 return ['🔔 *Konfirmasi Donasi Amanah Ummah*','','Program: '+d.campaign_title,'Nominal: '+rupiah(Number(d.amount)),'Referensi: '+d.reference,'','Donatur menyatakan telah melakukan pembayaran QRIS. Mohon periksa transaksi dan mutasi rekening pada dashboard Donasi.','Status: Menunggu verifikasi admin.'].join('\n');
}
export function fonnteConfigured(token?:string){return !!token?.trim()}
export async function sendDonationNotification(token:string,adminUrl:string,donation:NoticeDonation,send:typeof fetch=fetch):Promise<'queued'|'failed'|'unknown'>{
 if(!fonnteConfigured(token)||!adminUrl||!donationWhatsApp.safeParse(adminUrl).success)return 'failed';
 const target=new URL(adminUrl).pathname.slice(1);
 try{
  const response=await send('https://api.fonnte.com/send',{method:'POST',redirect:'error',headers:{Authorization:token.trim()},body:new URLSearchParams({target,message:donationNotification(donation)}),signal:AbortSignal.timeout(8000)});
  const data=await response.json().catch(()=>null);
  if(response.ok&&data?.status===true)return 'queued';
  if(data?.status===false||data?.Status===false)return 'failed';
  return 'unknown';
 }catch{return 'unknown'}
}
