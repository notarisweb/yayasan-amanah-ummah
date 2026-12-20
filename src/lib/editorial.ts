// Editorial URLs and video embeds. No third-party API, arbitrary embed HTML, or server-side URL fetch.
export type EditorialItem={id?:string;title:string;category:string;summary:string;image?:string;image_url?:string|null;image_alt?:string|null;url?:string;created_at?:string|Date|null;published_at?:string|Date|null;updated_at?:string|Date|null;school_name?:string|null;tags?:string[]};
export type Embed={platform:'YouTube'|'Instagram'|'TikTok';id:string;src:string;url:string;vertical:boolean};
const hosts=(...names:string[])=>new Set(names);
const yt=hosts('youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com','youtube-nocookie.com');
const ig=hosts('instagram.com','www.instagram.com','m.instagram.com');
const tt=hosts('tiktok.com','www.tiktok.com','m.tiktok.com');
const videoId=/^[A-Za-z0-9_-]{11}$/;
const igId=/^[A-Za-z0-9_-]{5,40}$/;
const tiktokId=/^\d{10,25}$/;
export const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function safeHttps(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u:null}catch{return null}}
export function parseEmbed(value:string):Embed|null{
 const u=safeHttps(value.trim());if(!u)return null;
 const host=u.hostname.toLowerCase(),parts=u.pathname.split('/').filter(Boolean);
 if(yt.has(host)){
  let id=host==='youtu.be'&&parts.length===1?parts[0]:u.pathname==='/watch'?u.searchParams.get('v')||'':['shorts','embed','live'].includes(parts[0])&&parts.length===2?parts[1]:'';
  if(!videoId.test(id))return null;
  return {platform:'YouTube',id,src:'https://www.youtube-nocookie.com/embed/'+id,url:'https://www.youtube.com/watch?v='+id,vertical:parts[0]==='shorts'};
 }
 if(ig.has(host)&&['p','reel','reels','tv'].includes(parts[0])&&igId.test(parts[1]||'')&&(parts.length===2||parts.length===3&&parts[2]==='embed')){
  const kind=parts[0]==='reels'?'reel':parts[0],id=parts[1],url='https://www.instagram.com/'+kind+'/'+id+'/';
  return {platform:'Instagram',id,src:url+'embed/',url,vertical:true};
 }
 if(tt.has(host)){
  const id=parts[0]?.startsWith('@')&&parts[1]==='video'?parts[2]:parts[0]==='player'&&parts[1]==='v1'?parts[2]:'';
  if(parts.length!==3||!tiktokId.test(id||''))return null;
  return {platform:'TikTok',id,src:'https://www.tiktok.com/player/v1/'+id,url:parts[0].startsWith('@')?'https://www.tiktok.com/'+parts.join('/'):'https://www.tiktok.com/player/v1/'+id,vertical:true};
 }
 return null;
}
export function slug(title:string){return title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90).replace(/-+$/,'')||'berita'}
export function articlePath(post:{id:string;title:string}){return '/berita/'+slug(post.title)+'--'+post.id.toLowerCase()+'/'}
export function articleId(value:string){const candidate=value.includes('--')?value.slice(value.lastIndexOf('--')+2):value;return uuidRx.test(candidate)?candidate.toLowerCase():null}
export function itemHref(p:EditorialItem){return p.id?articlePath({id:p.id,title:p.title}):safeHttps(p.url||'')?.href||'/berita/'}
export function validImage(value?:string|null){if(!value)return null;return /^\/api\/public\/media\/[0-9a-f-]{36}$/i.test(value)?value:safeHttps(value)?.href||null}
export function dateText(value?:string|Date|null){if(!value)return '';const d=new Date(value);return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(d)}
export function dateIso(value?:string|Date|null){if(!value)return undefined;const d=new Date(value);return Number.isNaN(d.valueOf())?undefined:d.toISOString()}
export function linkTokens(text:string){const links:{text:string;url?:string}[]=[];const rx=/https:\/\/[^\s<>"']+/gi;let last=0;for(const m of text.matchAll(rx)){const start=m.index??0;const cleaned=m[0].replace(/[.,;:!?\])}]+$/,'');const u=safeHttps(cleaned);if(!u)continue;if(start>last)links.push({text:text.slice(last,start)});links.push({text:cleaned,url:u.href});last=start+cleaned.length}if(last<text.length)links.push({text:text.slice(last)});return links}
export function bodyEmbeds(body:string){const list:Embed[]=[];const seen=new Set<string>();for(const t of linkTokens(body)){if(!t.url)continue;const e=parseEmbed(t.url);const k=e?e.platform+e.id:'';if(e&&!seen.has(k)&&list.length<6){seen.add(k);list.push(e)}}return list}
export function jsonLd(value:unknown){return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))}
export function archiveHref(q='',category='',page=1,tag=''){const p=new URLSearchParams();if(q)p.set('q',q);if(category)p.set('kategori',category);if(tag)p.set('tag',tag);if(page>1)p.set('halaman',String(page));return '/berita/'+(p.size?'?'+p:'')}
export function seoTitle(p:{title:string;seo_title?:string|null},brand:string){return p.seo_title?.trim()||p.title+' | '+brand}
export function seoDescription(p:{summary:string;seo_description?:string|null}){return p.seo_description?.trim()||p.summary.slice(0,160)}

// Standalone CMS image blocks store only scoped, same-origin media references.
export function inlineImage(block:string){const m=/^!\[([^\]\r\n]{0,220})\]\((\/api\/public\/media\/([0-9a-f-]{36}))\)$/i.exec(block.trim());return m&&uuidRx.test(m[3])?{alt:m[1],path:m[2]}:null}
export function inlineMediaPaths(body:string){return [...new Set(body.replace(/\r\n/g,'\n').split(/\n\s*\n/).map(inlineImage).filter((v):v is NonNullable<typeof v>=>!!v).map(v=>v.path))]}
