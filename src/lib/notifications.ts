import {neon} from '@neondatabase/serverless';
import type {Env} from '../worker';
type PushKind='student_event'|'post';
export const genericPush=(kind:PushKind)=>kind==='student_event'
 ? {title:'Amanah Smart',body:'Ada pembaruan kehadiran. Masuk ke aplikasi untuk melihat informasi.'}
 : {title:'Amanah Smart',body:'Ada informasi baru dari yayasan atau sekolah. Buka aplikasi untuk membaca.'};
export const pushConfigured=(e:Env)=>!!(e.FCM_PROJECT_ID&&e.FCM_SERVICE_ACCOUNT_JSON&&e.DATABASE_URL);
const encode=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const b64json=(v:unknown)=>encode(new TextEncoder().encode(JSON.stringify(v)));
let cached:{access:string;until:number;key:string}|undefined;
async function accessToken(e:Env,request:typeof fetch=fetch,force=false){
 const account=JSON.parse(e.FCM_SERVICE_ACCOUNT_JSON!) as {project_id?:string;client_email:string;private_key:string;private_key_id?:string};
 if(account.project_id!==e.FCM_PROJECT_ID||!account.client_email||!account.private_key)throw Error('Invalid push credentials');
 const keyId=account.client_email+':'+e.FCM_PROJECT_ID+':'+(account.private_key_id||'');
 const now=Math.floor(Date.now()/1000);
 if(!force&&cached&&cached.key===keyId&&cached.until>now+120)return cached.access;
 const jwt=b64json({alg:'RS256',typ:'JWT'})+'.'+b64json({iss:account.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
 const pk=Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('pkcs8',pk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(jwt));
 const res=await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt+'.'+encode(new Uint8Array(signature))}),signal:AbortSignal.timeout(10000)});
 const data=await res.json() as {access_token?:string;expires_in?:number};
 if(!res.ok||!data.access_token)throw Error('Push OAuth unavailable');
 cached={key:keyId,access:data.access_token,until:now+(data.expires_in||3600)};return cached.access;
}
// Confirm both Google OAuth and the actual FCM IAM permission, without delivery.
export async function verifyPushProvider(e:Env,request:typeof fetch=fetch){
 if(!pushConfigured(e))return {configured:false,verified:false,reason:'not_configured'};
 let access:string;
 try{access=await accessToken(e,request,true)}
 catch{return {configured:true,verified:false,reason:'oauth_or_credentials_failed'}}
 try{
  const response=await request('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(e.FCM_PROJECT_ID!)+'/messages:send',{
   method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
   body:JSON.stringify({validate_only:true,message:{topic:'amanah-smart-provider-validation',notification:{title:'Amanah Smart',body:'Connection validation only'}}}),
   signal:AbortSignal.timeout(10000)
  });
  return response.ok?{configured:true,verified:true,reason:'validated'}:
   {configured:true,verified:false,reason:response.status===401||response.status===403?'fcm_permission_denied':'fcm_validation_failed',httpStatus:response.status};
 }catch{return {configured:true,verified:false,reason:'fcm_unavailable'}}
}
export async function sendPendingPush(e:Env,limit=24){
 if(!pushConfigured(e))return {processed:0,configured:false};
 const sql=neon(e.DATABASE_URL!);
 const [pending]=await sql`SELECT EXISTS(SELECT 1 FROM mobile_push_jobs WHERE state IN ('pending','sending') AND next_attempt_at<=now() AND created_at>now()-interval '1 day' AND attempts<5) AS ready`;
 if(!pending?.ready)return {processed:0,configured:true};
 const access=await accessToken(e);
 // A lease prevents overlapping requests from claiming the same queued delivery.
 const jobs=await sql`WITH take AS (
   SELECT id FROM mobile_push_jobs WHERE state IN ('pending','sending') AND next_attempt_at<=now()
   AND created_at>now()-interval '1 day' AND attempts<5 ORDER BY next_attempt_at,id LIMIT ${limit} FOR UPDATE SKIP LOCKED
 ) UPDATE mobile_push_jobs j SET state='sending',attempts=j.attempts+1,next_attempt_at=now()+interval '5 minutes'
 FROM take WHERE j.id=take.id RETURNING j.id,j.kind,j.source_id,j.device_id,j.attempts`;
 let processed=0;
 for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(async job=>{
  const [device]=await sql`SELECT d.token,d.id FROM mobile_push_devices d JOIN "session" s ON s.id=d.session_id AND s."userId"=d.user_id
   WHERE d.id=${job.device_id}::uuid AND d.enabled AND s."expiresAt">now() AND mobile_can_receive(d.user_id,${job.kind},${job.source_id}::uuid)`;
  if(!device){await sql`UPDATE mobile_push_jobs SET state='skipped' WHERE id=${job.id}::uuid`;return;}
  let state='pending';
  try{
   const message={token:device.token,notification:genericPush(job.kind),android:{priority:'high',ttl:'900s',notification:{channel_id:'amanah_updates',sound:'default',visibility:'PRIVATE',tag:job.id}}};
   const res=await fetch('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(e.FCM_PROJECT_ID!)+'/messages:send',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({message}),signal:AbortSignal.timeout(10000)});
   if(res.ok){state='sent';processed++;}
   else {
    const result=await res.json().catch(()=>({})) as {error?:{details?:{errorCode?:string}[]}};
    if(result.error?.details?.some(x=>x.errorCode==='UNREGISTERED')){
      await sql`UPDATE mobile_push_devices SET enabled=false WHERE id=${device.id}::uuid AND token=${device.token}`;state='skipped';
    }else if(res.status===400||res.status===404)state='skipped';
   }
  }catch{/* Retry via lease; no credential, token or child data in logs. */}
  if(job.attempts>=5&&state==='pending')state='skipped';
  await sql`UPDATE mobile_push_jobs SET state=${state},next_attempt_at=now()+interval '5 minutes' WHERE id=${job.id}::uuid AND state='sending' AND attempts=${job.attempts}`;
 }));
 return {processed,configured:true};
}
// Retry a transient failure before waiting for the next scheduled drain. The
// database lease in sendPendingPush protects jobs already claimed by a worker.
// Never log exceptions: upstream errors can contain device or credential data.
export async function runPushWake(e:Env,process:typeof sendPendingPush=sendPendingPush){
 try{return await process(e)}
 catch{
  console.warn('Amanah push drain failed; retrying once');
  try{return await process(e)}
  catch{console.warn('Amanah push drain deferred; pending jobs remain retryable');return undefined}
 }
}
export function wakePush(c:any){
 if(!pushConfigured(c.env))return;
 // DB writes succeed independently of push delivery; failure leaves a retryable job.
 try{c.executionCtx.waitUntil(runPushWake(c.env))}catch{/* Local test runner has no execution context. */}
}
