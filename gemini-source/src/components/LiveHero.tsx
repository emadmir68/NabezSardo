import { StoryButton } from './StoryButton';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Pause, Play, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Article, BreakingWireConfig, Locale } from '../types/news';
import { cleanEditorialDeck, formatShortDate, getCategoryLabel, getRegionLabel } from '../utils/formatters';
import { NewsCover } from './MagazineCards';

interface LiveHeroProps {
  slides: Article[]; breakingArticles: Article[]; breakingWire?: BreakingWireConfig|null;
  locale:Locale; bookmarkedIds:string[]; onOpenArticle:(a:Article)=>void; onToggleBookmark:(id:string)=>void;
}
const motionQuery='(prefers-reduced-motion: reduce)';
export function LiveHero({slides,breakingArticles,breakingWire,locale:l,bookmarkedIds,onOpenArticle,onToggleBookmark}:LiveHeroProps) {
  const [selected,select]=useState<string>();
  const [playing,setPlaying]=useState(()=>!window.matchMedia(motionQuery).matches);
  const [visible,setVisible]=useState(!document.hidden);
  const [inView,setInView]=useState(true);
  const host=useRef<HTMLDivElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  const fa=l==='fa', count=slides.length;
  const current=Math.max(0,slides.findIndex(s=>s.id===selected)), a=slides[current];
  const rotating=playing && visible && inView && count>1;
  // Native lazy loading still requests every overlapping carousel slide.
  // Warm just the next slide, only when this lead is actually playing.
  const [warm,setWarm]=useState<string[]>([]);
  const next=count>1 ? slides[(current+1)%count].id : undefined;
  useEffect(()=>{
    // Keep previously seen frames for the fade, but bound memory to one rotation.
    const retain=(id:string)=>setWarm(ids=>ids.includes(id)?ids:[...ids.slice(-3),id]);
    if(a) retain(a.id);
    if(!rotating || !next)return;
    const timer=window.setTimeout(()=>retain(next),4000);
    return ()=>window.clearTimeout(timer);
  },[rotating,next,a?.id]);
  const step=(delta:number)=>{if(count>1)select(slides[(current+delta+count)%count].id)};
  const number=new Intl.NumberFormat(fa?'fa-IR':'en-US',{minimumIntegerDigits:2});

  useEffect(()=>{
    const motion=window.matchMedia(motionQuery);
    const change=()=>setPlaying(!motion.matches);
    const visibility=()=>setVisible(!document.hidden);
    motion.addEventListener('change',change);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      motion.removeEventListener('change',change);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[]);
  useEffect(()=>{
    if(!host.current||!('IntersectionObserver' in window))return;
    const observer=new IntersectionObserver(([entry])=>setInView(entry.isIntersecting));
    observer.observe(host.current);
    return ()=>observer.disconnect();
  },[count>0]);

  const wire=breakingWire?.enabled&&breakingWire.kind!=='off'?breakingWire:null;
  const urgent=wire?.kind==='breaking'||(!wire&&breakingArticles.length>0);
  const wireArticle=breakingArticles[0];
  const wireText=wire?(fa?wire.textFa:wire.textEn):wireArticle?.title[l];
  const placeholderWire = !!wire && /در حال حاضر خبر فوری تازه‌ای ثبت نشده است|no (new |fresh )?breaking/i.test(wireText||'');
  const Arrow=fa?ArrowLeft:ArrowRight;
  if(!a)return <section className="pg-hero-wrap"><div className="pg-hero-empty"><h1>{fa?'نبض ساردو':'Nabz Sardo'}</h1><p>{fa?'رسانه مستقل خبری و تحلیلی جنوب کرمان':'Independent newsroom of South Kerman'}</p></div></section>;
  const saved=bookmarkedIds.includes(a.id);
  const open=(e:React.MouseEvent<HTMLAnchorElement>)=>{
    if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0){
      e.preventDefault();
      onOpenArticle(a);
    }
  };
  const href='/news/'+encodeURIComponent(a.slug);
  return <section className="pg-hero-wrap" aria-label={fa?'گزیده تحریریه':'Editorial highlights'}>
    {wireText&&!placeholderWire&&<div className="pg-wire"><span className={urgent?'pg-urgent':''}><i/>{wire?.label||(urgent?(fa?'خبر فوری':'Breaking'):(fa?'نبض خبر':'News desk'))}</span>{wireArticle&&!wire?<button type="button" onClick={()=>onOpenArticle(wireArticle)}>{wireText}</button>:<p>{wireText}</p>}</div>}
    <div ref={host} className="pg-hero pg-hero-v2" data-running={rotating}
      onFocusCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&e.target.matches(':focus-visible'))setPlaying(false)}}
      onKeyDown={e=>{
        if(e.altKey||e.ctrlKey||e.metaKey||!e.currentTarget.contains(e.target as Node))return;
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
          e.preventDefault();
          step((e.key==='ArrowLeft')===fa?1:-1);
        }
      }}
      onTouchStart={e=>{
        const finger=e.touches[0];
        touch.current=e.touches.length===1&&e.currentTarget.contains(e.target as Node)?{x:finger.clientX,y:finger.clientY}:null;
      }}
      onTouchCancel={()=>{touch.current=null}}
      onTouchEnd={e=>{
        const start=touch.current;
        touch.current=null;
        if(!start)return;
        const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
        if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4)step((dx>0)===fa?1:-1);
      }}>
      <div className="pg-hero-image">
        <a href={href} onClick={open} aria-hidden="true" tabIndex={-1}>
          {slides.map((item,i)=><span className="lead-frame" key={item.id} data-active={current===i}>
            {(current===i || warm.includes(item.id)) && <NewsCover article={item} locale={l} homeCard priority={current===i}/>}
          </span>)}
          <span className="pg-hero-gradient"/>
        </a>
        {count>1&&<div className="pg-hero-controls">
          <button type="button" className="pg-icon lead-play" aria-label={playing?(fa?'توقف نمایش خودکار':'Pause slideshow'):(fa?'پخش خودکار':'Play slideshow')} onClick={()=>setPlaying(v=>!v)}>
            {playing?<Pause size={16} fill="currentColor"/>:<Play size={16} fill="currentColor"/>}
          </button>
          <span className="lead-count" dir="ltr" aria-hidden="true"><b>{number.format(current+1)}</b> / {number.format(count)}</span>
          <div className="lead-tracks">{slides.map((s,i)=>
            <button type="button" key={s.id} title={s.title[l]} aria-label={s.title[l]} aria-pressed={current===i}
              data-past={i<current} onClick={()=>select(s.id)}>
              {current===i&&<i onAnimationEnd={()=>step(1)}/>}
            </button>)}
          </div>
          <button type="button" className="pg-icon" aria-label={fa?'خبر قبلی':'Previous story'} onClick={()=>step(-1)}>{fa?<ChevronRight/>:<ChevronLeft/>}</button>
          <button type="button" className="pg-icon" aria-label={fa?'خبر بعدی':'Next story'} onClick={()=>step(1)}>{fa?<ChevronLeft/>:<ChevronRight/>}</button>
        </div>}
      </div>
      <div className="pg-hero-copy">
        <div className="aurum-selection"><span className="lead-signal" aria-hidden="true"/>{count>1?(fa?'مرور زندهٔ خبرها':'Live headlines'):(fa?'گزیده تحریریه':'Editor’s selection')}</div>
        <div className="lead-stack" aria-live={playing?'off':'polite'} aria-atomic="true">
          {slides.map((item,i)=>{
            const deck=cleanEditorialDeck(item.title[l],item.deck[l],220);
            return <div key={item.id} aria-hidden={i!==current} className="lead-text">
              <div className="pg-hero-eyebrow"><span>{getCategoryLabel(item.category,l)}</span><span>{getRegionLabel(item.region,l)}</span><time dateTime={item.publishedAt}>{formatShortDate(item.publishedAt,l)}</time></div>
              {item.kicker&&<div className="pg-kicker">{item.kicker}</div>}
              {i===current?<h1><a href={href} onClick={open}>{item.title[l]}</a></h1>:<div className="lead-size">{item.title[l]}</div>}
              {deck&&<p>{deck}</p>}
            </div>;
          })}
        </div>
        <div className="pg-hero-actions"><a className="pg-primary" href={href} onClick={open}>{fa?'مطالعه کامل خبر':'Read full story'}<Arrow size={18}/></a><button type="button" className="pg-icon" aria-pressed={saved} aria-label={fa?'نشان کردن خبر':'Bookmark story'} onClick={()=>onToggleBookmark(a.id)}>{saved?<BookmarkCheck size={20}/>:<Bookmark size={20}/>}</button><StoryButton article={a} locale={l} position="hero"/></div>
      </div>
    </div>
  </section>;
}
