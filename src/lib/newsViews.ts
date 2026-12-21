import {html,raw} from 'hono/html';
import {officialLogo,type SiteSettings} from './settings';
import {type EditorialItem,articlePath,archiveHref,dateText,dateIso,itemHref,validImage,jsonLd} from './editorial';
export function newsImage(p:EditorialItem,high=false){
 const image=validImage(p.image_url||p.image);
 return image?html`<img src="${image}" alt="${p.image_alt||p.title}" loading="${high?'eager':'lazy'}" fetchpriority="${high?'high':'auto'}" referrerpolicy="no-referrer" decoding="async">`:html`<div class="editorial-placeholder" aria-hidden="true"><span>AU</span><small>Amanah Ummah</small></div>`;
}
export function newsMeta(p:EditorialItem){const d=dateText(p.published_at||p.created_at);return html`<div class="news-meta"><span>${p.category}</span>${d?html`<time>${d}</time>`:''}${p.school_name?html`<small>${p.school_name}</small>`:''}</div>`}
function leadCard(p:EditorialItem,slideIndex?:number,slideCount?:number){
 const slider=slideIndex!==undefined,active=slideIndex===0;
 return html`<article class="editorial-lead${slider?' editorial-slide':''}"${slider?html` data-news-slide data-slide-index="${slideIndex}" role="group" aria-roledescription="slide" aria-label="${(slideIndex??0)+1} dari ${slideCount}" aria-hidden="${active?'false':'true'}"${active?'':raw(' inert')}`:''}><a class="lead-image" href="${itemHref(p)}">${newsImage(p,!slider||active)}</a><div class="lead-copy">${newsMeta(p)}<h2><a href="${itemHref(p)}">${p.title}</a></h2><p>${p.summary}</p><a href="${itemHref(p)}" class="editorial-read">Baca selengkapnya <span aria-hidden="true">↗</span></a></div></article>`;
}
function leadSlider(items:EditorialItem[]){
 if(items.length===1)return leadCard(items[0]);
 return html`<section class="editorial-carousel" data-news-carousel aria-label="Berita pilihan" aria-roledescription="karusel"><div class="editorial-slider-stage">${items.map((p,i)=>leadCard(p,i,items.length))}
 <div class="editorial-slider-overlay" data-news-controls hidden>
  <div class="editorial-slider-arrows"><button type="button" class="editorial-slider-arrow" data-news-prev aria-label="Berita sebelumnya"><span aria-hidden="true">‹</span></button><button type="button" class="editorial-slider-arrow" data-news-next aria-label="Berita berikutnya"><span aria-hidden="true">›</span></button></div>
  <div class="editorial-slider-nav"><div class="editorial-slider-dots" role="group" aria-label="Pilih berita">${items.map((_,i)=>html`<button type="button" class="editorial-slider-dot" data-news-dot="${i}" aria-label="Tampilkan berita ${i+1}"${i===0?raw(' aria-current="true"'):''}></button>`)}</div><button type="button" class="editorial-slider-pause" data-news-toggle aria-label="Jeda perputaran berita otomatis"><span aria-hidden="true" data-news-toggle-icon>Ⅱ</span></button></div>
 </div></div><span class="sr-only" data-news-status aria-live="polite" aria-atomic="true"></span></section>`;
}
export function newsListItem(p:EditorialItem){return html`<article class="editorial-list-item"><a class="list-image" href="${itemHref(p)}">${newsImage(p)}</a><div>${newsMeta(p)}<h3><a href="${itemHref(p)}">${p.title}</a></h3><p>${p.summary}</p></div></article>`}
export function newsTimeLabel(value?:string|Date|null,now=Date.now()){
 const iso=dateIso(value);if(!iso)return '';
 const elapsed=now-Date.parse(iso);
 if(elapsed<0)return dateText(value);
 const minutes=Math.floor(elapsed/60000);
 if(minutes<1)return 'Baru saja';
 if(minutes<60)return minutes+' menit lalu';
 const hours=Math.floor(minutes/60);if(hours<24)return hours+' jam lalu';
 const days=Math.floor(hours/24);return days<7?days+' hari lalu':dateText(value);
}
export function newsGridCard(p:EditorialItem){
 const date=p.published_at||p.created_at,iso=dateIso(date),label=newsTimeLabel(date);
 return html`<article class="editorial-grid-card"><a class="grid-image" href="${itemHref(p)}" aria-label="${p.title}">${newsImage(p)}</a><h3><a href="${itemHref(p)}">${p.title}</a></h3>${iso&&label?html`<time class="editorial-grid-time" datetime="${iso}" title="${dateText(date)}">${label}</time>`:''}</article>`;
}
export function homepageNewsGroups(items:EditorialItem[],chosen:EditorialItem[]=[]){
 const unique=Array.from(new Map(chosen.map(p=>[p.id,p])).values()).slice(0,5);
 if(!unique.length)return {featured:items.slice(0,5),others:items.slice(1,5),more:items.slice(5,13)};
 const ids=new Set(unique.map(p=>p.id));const remaining=items.filter(p=>!ids.has(p.id));
 return {featured:unique,others:remaining.slice(0,4),more:remaining.slice(4,12)};
}
export function homeEditorial(items:EditorialItem[],chosen:EditorialItem[]=[]){
 const {featured,others,more}=homepageNewsGroups(items,chosen);const lead=featured[0];
 return html`<div class="editorial-heading"><div><p class="section-kicker">Kabar Yayasan</p><h1>Berita &amp; informasi</h1></div><a class="editorial-read" href="/berita/">Semua berita <span aria-hidden="true">↗</span></a></div>
 ${!lead?html`<div class="editorial-empty"><p>Belum ada berita yang tersedia.</p></div>`:html`<div class="editorial-feature">${leadSlider(featured)}<section class="editorial-side"><div class="side-heading"><h2>Berita terbaru</h2><span></span></div>${others.length?others.map(newsListItem):html`<p class="editorial-empty">Belum ada artikel lain.</p>`}<a class="side-all" href="/berita/">Lihat arsip berita <span>→</span></a></section></div>
  ${more.length?html`<section class="editorial-more"><div class="side-heading"><h2>Informasi lainnya</h2><span></span></div><div class="editorial-grid">${more.map(newsGridCard)}</div></section>`:''}`}`;
}
export function portalHeader(s:SiteSettings){return html`<header class="portal-header"><div class="portal-top"><div class="wrap"><span>${s.location}</span><a href="${s.humas_whatsapp}">Hubungi humas ↗</a></div></div><div class="wrap portal-masthead"><a class="portal-brand" href="/"><img class="au-brand-logo" src="${s.logo_url||officialLogo}" alt="" referrerpolicy="no-referrer"><span><strong>${s.brand_name}</strong><small>${s.tagline}</small></span></a><form class="portal-search" action="/berita/" method="get"><label class="sr-only" for="portal-q">Cari berita</label><input id="portal-q" type="search" name="q" maxlength="100" placeholder="Cari berita atau informasi"><button type="submit" aria-label="Cari berita">Cari</button></form><a class="portal-ppdb" href="/ppdb/">PPDB Online ↗</a></div><nav class="portal-nav" aria-label="Navigasi"><div class="wrap"><a href="/">Beranda</a><a href="/berita/">Berita</a>${['Pendidikan','Dakwah','Kemanusiaan','Ekonomi'].map(cat=>html`<a href="${archiveHref('',cat)}">${cat}</a>`)}<a href="/#sekolah">Unit sekolah</a><a href="/#profil">Profil</a><a href="/donasi/">Donasi</a></div></nav></header>`}
export function portalFooter(s:SiteSettings){return html`<footer class="portal-footer"><div class="wrap"><div><strong>${s.full_name}</strong><p>${s.tagline}</p></div><div><p>${s.address}</p><a href="mailto:${s.email}">${s.email}</a> · <a href="${s.humas_whatsapp}">Humas yayasan</a></div></div></footer>`}
export function archiveDocument(s:SiteSettings,items:EditorialItem[],q:string,category:string,page:number,hasNext:boolean,canonical:string,categories:string[],tag=''){
 const title=q?'Hasil pencarian: '+q:tag?'Tag: '+tag:category?'Berita '+category:'Berita & Informasi';
 const noIndex=!!q;const description='Berita, kegiatan, prestasi dan informasi dari jaringan '+s.full_name+'.';
 return html`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | ${s.brand_name}</title><meta name="description" content="${description}"><meta property="og:title" content="${title} | ${s.brand_name}"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><link rel="canonical" href="${canonical}">${noIndex?html`<meta name="robots" content="noindex,follow">`:''}<link rel="stylesheet" href="/article.css"><link rel="stylesheet" href="/editorial.css"></head><body class="portal-page">${portalHeader(s)}<main class="wrap archive"><div class="breadcrumb"><a href="/">Beranda</a> / Berita</div><div class="archive-heading"><p class="section-kicker">Kabar Yayasan</p><h1>${title}</h1><p>${description}</p></div><div class="archive-filter"><a class="${!category?'active':''}" href="${archiveHref(q,'',1,tag)}">Semua</a>${[...new Set(['Pendidikan','Dakwah','Kemanusiaan','Ekonomi','Informasi',...categories])].map(cat=>html`<a class="${category===cat?'active':''}" href="${archiveHref(q,cat,1,tag)}">${cat}</a>`)}</div>${tag?html`<div class="tag-filter"><span>Tag: ${tag}</span><a href="${archiveHref(q,category)}">Hapus filter ×</a></div>`:''}${items.length?html`<div class="archive-layout"><div class="archive-list">${items.map(newsListItem)}</div><aside class="archive-aside"><h2>Informasi sekolah</h2><p>Kenali unit pendidikan, program sekolah, dan jalur pendaftaran.</p><a class="portal-ppdb" href="/ppdb/">Informasi PPDB ↗</a><a class="editorial-read" href="/#sekolah">Jaringan sekolah →</a></aside></div>`:html`<div class="editorial-empty"><h2>Belum ada berita yang sesuai.</h2><p>Coba kata kunci atau kategori lain.</p><a class="editorial-read" href="/berita/">Lihat semua berita →</a></div>`}<div class="pagination">${page>1?html`<a href="${archiveHref(q,category,page-1,tag)}" rel="prev">← Sebelumnya</a>`:''}<span>Halaman ${page}</span>${hasNext?html`<a href="${archiveHref(q,category,page+1,tag)}" rel="next">Berikutnya →</a>`:''}</div></main>${portalFooter(s)}</body></html>`;
}
