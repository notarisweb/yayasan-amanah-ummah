/** Featured news starts rotating immediately; hovering never stops it. */
export const NEWS_SLIDE_INTERVAL=5000;
export function wrapSlideIndex(index,count){return count>0?((index%count)+count)%count:0}
export function canAutoAdvance({paused,articleFocused=false,hidden,count}){
 return count>1&&!paused&&!articleFocused&&!hidden;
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
 let index=0,paused=false,articleFocused=false,timer=null;
 function updateToggle(){
  toggle.setAttribute('aria-label',paused?'Putar berita otomatis':'Jeda perputaran berita otomatis');
  icon.textContent=paused?'▶':'Ⅱ';
 }
 function show(target,announce=false,direction=target<index?'back':'forward'){
  const previous=index;
  index=wrapSlideIndex(target,slides.length);
  slides.forEach((slide,i)=>{
   const current=i===index;
   slide.removeAttribute('data-slide-enter');slide.removeAttribute('data-slide-exit');
   if(previous!==index){
    if(current)slide.setAttribute('data-slide-enter',direction);
    else if(i===previous)slide.setAttribute('data-slide-exit',direction);
   }
   slide.setAttribute('aria-hidden',String(!current));
   slide.toggleAttribute('inert',!current);
   if(current)dots[i].setAttribute('aria-current','true');else dots[i].removeAttribute('aria-current');
  });
  if(announce)status.textContent='Berita '+(index+1)+' dari '+slides.length+': '+(slides[index].querySelector('h2')?.textContent||'');
 }
 function schedule(){
  if(timer!==null){view.clearTimeout(timer);timer=null}
  if(canAutoAdvance({paused,articleFocused,hidden:doc.hidden,count:slides.length})){
   timer=view.setTimeout(()=>{show(index+1,false,'forward');schedule()},NEWS_SLIDE_INTERVAL);
  }
 }
 function manual(target,direction){show(target,true,direction);schedule()}
 prev.addEventListener('click',()=>manual(index-1,'back'));
 next.addEventListener('click',()=>manual(index+1,'forward'));
 dots.forEach((dot,i)=>dot.addEventListener('click',()=>manual(i)));
 toggle.addEventListener('click',()=>{paused=!paused;updateToggle();schedule()});
 // Automatic rotation continues with a pointer over the image or focus on
 // a control. Only protect keyboard focus on article links from disappearing;
 // resume automatically as soon as focus leaves the article.
 function updateFocus(target){
  const focused=target instanceof view.Element&&!!target.closest('[data-news-slide]')&&target.matches(':focus-visible');
  if(focused!==articleFocused){articleFocused=focused;schedule()}
 }
 root.addEventListener('focusin',e=>updateFocus(e.target));
 root.addEventListener('focusout',e=>updateFocus(e.relatedTarget));
 root.addEventListener('keydown',e=>{
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&e.target instanceof view.Element&&e.target.closest('[data-news-controls]')){
   e.preventDefault();const back=e.key==='ArrowLeft';manual(index+(back?-1:1),back?'back':'forward');
  }
 });
 doc.addEventListener('visibilitychange',schedule);
 show(0);updateToggle();
 root.dataset.newsReady='true';nav.hidden=false;
 updateFocus(doc.activeElement);schedule();
 return {get index(){return index},get paused(){return paused}};
}
if(typeof document!=='undefined'){
 const start=()=>document.querySelectorAll('[data-news-carousel]').forEach(initNewsCarousel);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
