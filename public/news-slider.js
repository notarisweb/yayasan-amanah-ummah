/** Autoplay only while the carousel is available to the reader. */
export const NEWS_SLIDE_INTERVAL=5500;
export function wrapSlideIndex(index,count){return count>0?((index%count)+count)%count:0}
export function canAutoAdvance({paused,hovered,hidden,inView,count}){
 return count>1&&!paused&&!hovered&&!hidden&&inView;
}
export function initNewsCarousel(root){
 const slides=Array.from(root.querySelectorAll('[data-news-slide]'));
 const prev=root.querySelector('[data-news-prev]'),next=root.querySelector('[data-news-next]');
 const dots=Array.from(root.querySelectorAll('[data-news-dot]'));
 const toggle=root.querySelector('[data-news-toggle]'),icon=root.querySelector('[data-news-toggle-icon]');
 const nav=root.querySelector('[data-news-controls]'),status=root.querySelector('[data-news-status]');
 if(slides.length<2||dots.length!==slides.length||!prev||!next||!toggle||!nav||!icon||!status||root.dataset.newsReady)return;
 const doc=root.ownerDocument,view=doc.defaultView;
 if(!view)return;
 const motion=view.matchMedia('(prefers-reduced-motion: reduce)');
 let index=0,paused=motion.matches,hovered=false,inView=true,timer=null;
 function updateToggle(){
  toggle.setAttribute('aria-label',paused?'Putar berita otomatis':'Jeda perputaran berita otomatis');
  icon.textContent=paused?'▶':'Ⅱ';
 }
 function show(target,announce=false){
  index=wrapSlideIndex(target,slides.length);
  slides.forEach((slide,i)=>{
   const current=i===index;
   slide.setAttribute('aria-hidden',String(!current));
   slide.toggleAttribute('inert',!current);
   if(current)dots[i].setAttribute('aria-current','true');else dots[i].removeAttribute('aria-current');
  });
  if(announce)status.textContent='Berita '+(index+1)+' dari '+slides.length+': '+(slides[index].querySelector('h2')?.textContent||'');
 }
 function schedule(){
  if(timer!==null){view.clearTimeout(timer);timer=null}
  if(canAutoAdvance({paused,hovered,hidden:doc.hidden,inView,count:slides.length})){
   timer=view.setTimeout(()=>{show(index+1);schedule()},NEWS_SLIDE_INTERVAL);
  }
 }
 function manual(target){show(target,true);schedule()}
 prev.addEventListener('click',()=>manual(index-1));
 next.addEventListener('click',()=>manual(index+1));
 dots.forEach((dot,i)=>dot.addEventListener('click',()=>manual(i)));
 toggle.addEventListener('click',()=>{paused=!paused;updateToggle();schedule()});
 // Hover pauses temporarily. Keyboard focus entering the carousel pauses until
 // the visitor explicitly presses Play, so a focused article never disappears.
 root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovered=true;schedule()}});
 root.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){hovered=false;schedule()}});
 root.addEventListener('focusin',e=>{
  if(!root.contains(e.relatedTarget)&&e.target instanceof view.Element&&e.target.matches(':focus-visible')){paused=true;updateToggle();schedule()}
 });
 root.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   // Navigate only while focused on slider buttons, not on article links.
   if(e.target instanceof view.Element&&e.target.closest('[data-news-controls]')){
    e.preventDefault();manual(index+(e.key==='ArrowLeft'?-1:1));
   }
  }
 });
 doc.addEventListener('visibilitychange',schedule);
 motion.addEventListener?.('change',e=>{if(e.matches){paused=true;updateToggle();schedule()}});
 if('IntersectionObserver' in view){
  const observer=new view.IntersectionObserver(entries=>{inView=!!entries[0]?.isIntersecting;schedule()},{threshold:0.1});
  observer.observe(root);
 }
 if(view.matchMedia('(hover: hover)').matches)hovered=root.matches(':hover');
 if(root.contains(doc.activeElement))paused=true;
 show(0);updateToggle();
 root.dataset.newsReady='true';nav.hidden=false;schedule();
 return {get index(){return index},get paused(){return paused}};
}
if(typeof document!=='undefined'){
 const start=()=>document.querySelectorAll('[data-news-carousel]').forEach(initNewsCarousel);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
