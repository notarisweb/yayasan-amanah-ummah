import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEmbed,bodyEmbeds,articlePath,articleId,jsonLd,seoTitle,seoDescription,validImage} from '../src/lib/editorial.ts';
import {articleDocument} from '../src/lib/article.ts';
import {archiveDocument,homeEditorial,newsTimeLabel} from '../src/lib/newsViews.ts';
import {defaultSettings} from '../src/lib/settings.ts';
import worker from '../src/worker.ts';
const id='12345678-1234-4234-9234-123456789012';
const article={id,title:'Kegiatan Pendidikan Amanah',category:'Pendidikan',summary:'Ringkasan contoh',body:'Paragraf.\n\n## Subjudul\n\nhttps://youtu.be/dQw4w9WgXcQ\n\nhttps://www.instagram.com/reel/ABCdef123/\n\nhttps://www.tiktok.com/@demo/video/1234567890123456789\n\n<script>alert(1)</script>',created_at:'2026-12-19T01:00:00Z',updated_at:'2026-12-19T02:00:00Z',published_at:'2026-12-19T01:30:00Z',image_url:null,image_alt:null,seo_title:'Judul khusus SEO',seo_description:'Deskripsi khusus'};
test('canonical slugs preserve existing UUID and handle non-ASCII title',()=>{assert.equal(articlePath({id,title:'Kegiatan Qur’an & الإيمان'}),'/berita/kegiatan-qur-an--'+id+'/');assert.equal(articleId(id),id);assert.equal(articleId('judul-lama--'+id),id);assert.equal(articleId('evil'),null)});
test('official video URL forms and exact allowlisted domains',()=>{for(const url of ['https://youtu.be/dQw4w9WgXcQ','https://www.youtube.com/watch?v=dQw4w9WgXcQ','https://www.youtube.com/shorts/dQw4w9WgXcQ'])assert.equal(parseEmbed(url).src,'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');assert.equal(parseEmbed('https://www.instagram.com/reel/ABCdef123/').src,'https://www.instagram.com/reel/ABCdef123/embed/');assert.equal(parseEmbed('https://www.tiktok.com/@demo/video/1234567890123456789').src,'https://www.tiktok.com/player/v1/1234567890123456789');for(const url of ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ','https://evil.test@youtube.com/watch?v=dQw4w9WgXcQ','http://youtu.be/dQw4w9WgXcQ','javascript:alert(1)','https://vm.tiktok.com/Zabcdef/','https://www.instagram.com/accounts/login/'])assert.equal(parseEmbed(url),null)});
test('embeds deduplicate and cap at six',()=>{const urls=['https://youtu.be/dQw4w9WgXcQ','https://www.youtube.com/watch?v=dQw4w9WgXcQ',...Array.from({length:12},(_,i)=>'https://www.tiktok.com/@demo/video/'+String(1234567890123456000n+BigInt(i)))];assert.equal(bodyEmbeds(urls.join('\n')).length,6)});
test('safe HTML with SEO, known players and JSON-LD',async()=>{const h=String(await articleDocument(article,defaultSettings,'https://example.test'+articlePath(article)));assert.match(h,/<title>Judul khusus SEO<\/title>/);assert.match(h,/Deskripsi khusus/);assert.match(h,/application\/ld\+json/);assert.equal((h.match(/<iframe/g)||[]).length,3);assert.match(h,/youtube-nocookie\.com\/embed/);assert.match(h,/instagram\.com\/reel\/ABCdef123\/embed/);assert.match(h,/tiktok\.com\/player\/v1/);assert.match(h,/&lt;script&gt;alert/);assert.doesNotMatch(h,/<script>alert/);assert.match(jsonLd({x:'</script><script>'}),/\\u003c/);assert.equal(validImage('javascript:alert(1)'),null)});
test('draft preview is private and not canonical or shared',async()=>{const h=String(await articleDocument(article,defaultSettings,'https://example.test'+articlePath(article),[],true));assert.match(h,/noindex,nofollow/);assert.match(h,/Pratinjau internal/);assert.doesNotMatch(h,/rel="canonical"|application\/ld\+json|Bagikan berita/)});
test('public archive and sitemap render without client JS',async()=>{const req=(path)=>worker.fetch(new Request('https://example.test'+path),{},{});const r=await req('/berita/');assert.equal(r.status,200);assert.match(await r.text(),/Berita &amp; Informasi/);const sitemap=await req('/sitemap.xml');assert.equal(sitemap.status,200);assert.match(await sitemap.text(),/https:\/\/example.test\/berita\//);const robots=await req('/robots.txt');assert.match(await robots.text(),/Disallow: \/admin\//);const draft=await req('/api/admin/posts/'+id+'/preview');assert.equal(draft.status,503)});
test('home feed uses published items and no fabricated article date',async()=>{const h=String(await homeEditorial([article]));assert.match(h,/kegiatan-pendidikan-amanah--12345678/);assert.match(h,/Kegiatan Pendidikan Amanah/);const a=String(await archiveDocument(defaultSettings,[article],'','','1',false,'https://example.test/berita/',[]));assert.match(a,/Kegiatan Pendidikan Amanah/);});

test('legacy article image blocks render only validated local media and private preview uses scoped URLs',async()=>{
 const imagePath='/api/public/media/'+id;
 const h=String(await articleDocument({...article,body:'Awal.\n\n![Foto kegiatan]('+imagePath+')\n\nAkhir.'},defaultSettings,'https://example.test'+articlePath(article)));
 assert.match(h,/class="article-inline-image"/);assert.match(h,/src="\/api\/public\/media\/12345678-1234-4234-9234-123456789012"/);assert.match(h,/<figcaption>Foto kegiatan<\/figcaption>/);
 const preview=String(await articleDocument({...article,body:'![Foto kegiatan]('+imagePath+')'},defaultSettings,'https://example.test'+articlePath(article),[],true));
 assert.match(preview,/src="\/api\/admin\/media\/12345678-1234-4234-9234-123456789012"/);
 const invalid=String(await articleDocument({...article,body:'![Foto](https://not-local.example/test.png)'},defaultSettings,'https://example.test'+articlePath(article)));assert.doesNotMatch(invalid,/class="article-inline-image"/);
});
test('empty home and empty archive never link to legacy posts',async()=>{const h=String(await homeEditorial([]));assert.match(h,/Belum ada berita/);assert.doesNotMatch(h,/yayasanamanahummah\.id\//);const r=await worker.fetch(new Request('https://example.test/berita/?q=kompetensi'),{},{});assert.equal(r.status,200);assert.match(await r.text(),/Belum ada berita yang sesuai/);});

import {wrapSlideIndex,canAutoAdvance,NEWS_SLIDE_INTERVAL,initNewsCarousel} from '../public/news-slider.js';
test('homepage features five slides and eight additional article cards',async()=>{
 const items=Array.from({length:15},(_,i)=>({...article,title:'Berita '+(i+1)+' & amanah',id:'12345678-1234-4234-9234-'+String(i+1).padStart(12,'0')}));
 const h=String(await homeEditorial(items));
 assert.equal((h.match(/data-news-slide data-slide-index=/g)||[]).length,5);
 assert.equal((h.match(/data-news-dot="/g)||[]).length,5);
 assert.equal((h.match(/aria-hidden="false"/g)||[]).length,1);
 assert.equal((h.match(/aria-hidden="true" inert/g)||[]).length,4);
 assert.equal((h.match(/class="editorial-list-item"/g)||[]).length,4);
 assert.equal((h.match(/class="editorial-grid-card"/g)||[]).length,8);
 assert.equal((h.match(/class="editorial-grid-time"/g)||[]).length,8);
 assert.match(h,/Berita 13 &amp; amanah/);assert.doesNotMatch(h,/Berita 14 &amp; amanah/);
 assert.match(h,/data-news-controls hidden/);
 const one=String(await homeEditorial([article]));assert.doesNotMatch(one,/data-news-carousel/);
});
test('publication time stays honest about dates',()=>{
 const now=Date.parse('2026-12-21T12:00:00Z');
 assert.equal(newsTimeLabel('2026-12-21T11:59:45Z',now),'Baru saja');
 assert.equal(newsTimeLabel('2026-12-21T11:00:00Z',now),'1 jam lalu');
 assert.equal(newsTimeLabel('2026-12-19T12:00:00Z',now),'2 hari lalu');
 assert.equal(newsTimeLabel('2026-12-01T12:00:00Z',now),'1 Desember 2026');
 assert.equal(newsTimeLabel('not a date',now),'');
 assert.equal(newsTimeLabel('2026-12-22T12:00:00Z',now),'22 Desember 2026');
});
test('autoplay wraps, ignores hover and only pauses on explicit request, hidden tab or article keyboard focus',()=>{
 assert.equal(NEWS_SLIDE_INTERVAL,5000);assert.equal(wrapSlideIndex(-1,5),4);assert.equal(wrapSlideIndex(5,5),0);assert.equal(wrapSlideIndex(0,0),0);
 const state={paused:false,articleFocused:false,hidden:false,count:5};
 assert.equal(canAutoAdvance(state),true);assert.equal(canAutoAdvance({...state,hovered:true,inView:false}),true);
 for(const k of ['paused','articleFocused','hidden'])assert.equal(canAutoAdvance({...state,[k]:true}),false);
 assert.equal(canAutoAdvance({...state,count:1}),false);
});
test('carousel starts without interaction and continues through hover, wrap and manual navigation',()=>{
 class Elem {
  constructor(){this.attrs=new Map();this.listeners={};this.dataset={};this.hidden=true;this.focusVisible=false;this.slideLink=false}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}
  emit(type,e={}){for(const fn of this.listeners[type]??[])fn(e)}
  setAttribute(k,v){this.attrs.set(k,v)}
  getAttribute(k){return this.attrs.get(k)}
  removeAttribute(k){this.attrs.delete(k)}
  toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k)}
  querySelector(){return {textContent:'Judul berita'}}
  closest(s){return s==='[data-news-slide]'&&this.slideLink?this:null}
  matches(s){return s===':focus-visible'&&this.focusVisible}
 }
 const root=new Elem(),slides=[new Elem(),new Elem(),new Elem()],dots=[new Elem(),new Elem(),new Elem()];
 const prev=new Elem(),next=new Elem(),toggle=new Elem(),icon=new Elem(),nav=new Elem(),status=new Elem();
 const elements={'[data-news-prev]':prev,'[data-news-next]':next,'[data-news-toggle]':toggle,'[data-news-toggle-icon]':icon,'[data-news-controls]':nav,'[data-news-status]':status};
 root.querySelectorAll=s=>s==='[data-news-slide]'?slides:dots;
 root.querySelector=s=>elements[s];
 let pending=null,clock=0;const doc=new Elem();doc.hidden=false;doc.activeElement=new Elem();
 doc.defaultView={Element:Elem,setTimeout(fn,ms){assert.equal(ms,5000);pending=fn;return ++clock},clearTimeout(){pending=null}};
 root.ownerDocument=doc;
 const tick=()=>{assert.ok(pending);const fn=pending;pending=null;fn()};
 const slider=initNewsCarousel(root);assert.equal(root.dataset.newsReady,'true');assert.equal(nav.hidden,false);assert.equal(slider.index,0);
 root.emit('pointerenter',{pointerType:'mouse'});tick();assert.equal(slider.index,1);
 assert.equal(slides[1].getAttribute('aria-hidden'),'false');assert.equal(slides[0].getAttribute('data-slide-exit'),'forward');
 tick();tick();assert.equal(slider.index,0);
 prev.emit('click');assert.equal(slider.index,2);assert.equal(slides[2].getAttribute('data-slide-enter'),'back');tick();assert.equal(slider.index,0);
 toggle.emit('click');assert.equal(slider.paused,true);assert.equal(pending,null);
 toggle.emit('click');tick();assert.equal(slider.index,1);
 const articleLink=new Elem();articleLink.slideLink=true;articleLink.focusVisible=true;
 root.emit('focusin',{target:articleLink});assert.equal(pending,null);
 root.emit('focusout',{relatedTarget:next});tick();assert.equal(slider.index,2);
 doc.hidden=true;doc.emit('visibilitychange');assert.equal(pending,null);
 doc.hidden=false;doc.emit('visibilitychange');tick();assert.equal(slider.index,0);
});

import {homepageNewsGroups,portalHeader} from '../src/lib/newsViews.ts';
import {featuredNewsSettingsSchema,websiteSettingsSchema,settingsSchema,readSettings,officialLogo} from '../src/lib/settings.ts';
test('manual slider order is exact, supports older items and does not duplicate cards',async()=>{
 const recent=Array.from({length:17},(_,i)=>({...article,id:'12345678-1234-4234-9234-'+String(i+1).padStart(12,'0'),title:'Berita terbaru '+(i+1)}));
 const old={...article,id:'12345678-1234-4234-9234-999999999999',title:'Berita lama pilihan'};
 const selected=[old,recent[2],recent[0]];
 const group=homepageNewsGroups(recent,selected);
 assert.deepEqual(group.featured.map(p=>p.id),selected.map(p=>p.id));assert.equal(group.others.length,4);assert.equal(group.more.length,8);
 assert.deepEqual(group.others.map(p=>p.id),[recent[1],recent[3],recent[4],recent[5]].map(p=>p.id));
 assert.equal(new Set([...group.featured,...group.others,...group.more].map(p=>p.id)).size,15);
 const h=String(await homeEditorial(recent,selected));
 assert.equal((h.match(/data-news-slide data-slide-index=/g)||[]).length,3);
 assert.ok(h.indexOf('Berita lama pilihan')<h.indexOf('Berita terbaru 3'));
 assert.match(h,/aria-label="1 dari 3" aria-hidden="false"/);
 assert.equal(homepageNewsGroups(recent).featured.length,5);
 assert.equal(homepageNewsGroups(recent,[]).more.length,8);
});
test('featured news schema limits distinct published IDs and settings scopes cannot overwrite it',()=>{
 const ids=Array.from({length:6},(_,i)=>'12345678-1234-4234-9234-'+String(i+1).padStart(12,'0'));
 assert.equal(featuredNewsSettingsSchema.safeParse({featured_news_ids:ids.slice(0,5)}).success,true);
 assert.equal(featuredNewsSettingsSchema.safeParse({featured_news_ids:[]}).success,true);
 for(const v of [ids,[ids[0],ids[0]],['bad']])assert.equal(featuredNewsSettingsSchema.safeParse({featured_news_ids:v}).success,false);
 assert.equal(featuredNewsSettingsSchema.safeParse({featured_news_ids:[],tagline:'Unauthorized'}).success,false);
 const patch=websiteSettingsSchema.parse({...defaultSettings,featured_news_ids:ids.slice(0,2)});assert.ok(!('featured_news_ids' in patch));
 const {featured_news_ids,...legacy}=defaultSettings;assert.deepEqual(readSettings(legacy).featured_news_ids,[]);
 assert.equal(settingsSchema.safeParse({...defaultSettings,logo_url:officialLogo}).success,true);
 assert.equal(settingsSchema.safeParse({...defaultSettings,logo_url:'/api/admin/private'}).success,false);
});
test('featured-news API fails closed without authorization and logo/tagline are in server-rendered headers',async()=>{
 for(const method of ['GET','POST']){
 const r=await worker.fetch(new Request('https://example.test/api/admin/featured-news',{method,headers:{'Content-Type':'application/json'},...(method==='POST'?{body:'{"featured_news_ids":[]}'}:{})}),{},{});
 assert.equal(r.status,503);
 }
 const h=String(await portalHeader(defaultSettings));assert.match(h,/src="\/logo-au\.png"/);assert.match(h,/Berkhidmat untuk Kemajuan Umat\./);
});
