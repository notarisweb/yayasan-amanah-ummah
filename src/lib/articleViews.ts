import {neon} from '@neondatabase/serverless';
import type {Env} from '../worker';
// Aggregate, approximate article views; no IP/device records, no third-party analytics.
// A short-lived first-party cookie suppresses repeat views within 30 minutes.
const COOKIE='au_news_recent';
export const VIEW_WINDOW=1800;
const MAX_RECENT=20;
type Recent={id:string;at:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bot=/bot\b|crawler|spider|slurp|facebookexternalhit|headless|preview|curl\/|wget\/|python-requests|monitoring/i;
export function viewEligible(req:Request){
 if(req.method!=='GET'||new URL(req.url).searchParams.has('komentar'))return false;
 const ua=req.headers.get('user-agent')||'',accept=req.headers.get('accept')||'';
 if(!ua||bot.test(ua)||!accept.includes('text/html'))return false;
 if(/prefetch|prerender|preview/i.test([req.headers.get('purpose'),req.headers.get('sec-purpose'),req.headers.get('x-purpose')].join(' ')))return false;
 const mode=req.headers.get('sec-fetch-mode'),dest=req.headers.get('sec-fetch-dest');
 return (!mode||mode==='navigate')&&(!dest||dest==='document');
}
export function recentViews(cookie:string|null,now=Math.floor(Date.now()/1000)):Recent[]{
 const value=(cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
 return value.slice(0,1500).split('.').map(s=>{const [id,t]=s.split('_');return {id,at:Number(t)}}).filter(s=>uuid.test(s.id)&&Number.isSafeInteger(s.at)&&s.at<=now&&s.at>now-VIEW_WINDOW).slice(0,MAX_RECENT);
}
export function nextView(req:Request,id:string,now=Math.floor(Date.now()/1000)){
 if(!viewEligible(req)||!uuid.test(id))return null;
 const recent=recentViews(req.headers.get('cookie'),now);
 if(recent.some(x=>x.id===id))return null;
 const value=[{id,at:now},...recent].slice(0,MAX_RECENT).map(x=>x.id+'_'+x.at).join('.');
 return COOKIE+'='+value+'; Path=/berita/; Max-Age='+VIEW_WINDOW+'; HttpOnly; Secure; SameSite=Lax';
}
export async function countArticleView(env:Env,req:Request,id:string):Promise<{count:string;cookie:string}|null>{
 const cookie=nextView(req,id);
 if(!cookie||!env.DATABASE_URL)return null;
 // Atomic increment; do not change the editorial update timestamp.
 const [row]=await neon(env.DATABASE_URL)`UPDATE posts SET view_count=view_count+1 WHERE id=${id}::uuid AND status='published' RETURNING view_count::text AS view_count`;
 return row?{count:String(row.view_count),cookie}:null;
}
export function formatViewCount(value:unknown):string{
 const text=String(value??0);return /^\d{1,19}$/.test(text)?BigInt(text).toLocaleString('id-ID'):'0';
}
