import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Pause, Play, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Article, BreakingWireConfig, Locale } from '../types/news';
import {StoryStrip} from "./StoryStrip";
import { resolveArticleCoverImage, formatRelativeTime, cleanEditorialDeck, formatShortDate, getCategoryLabel, getRegionLabel, hasRealEditorialPhoto } from '../utils/formatters';
import { EditorialImage } from './EditorialImage';

interface LiveHeroProps {
  articles: Article[]; onArchive:()=>void; slides: Article[]; breakingArticles: Article[]; breakingWire?: BreakingWireConfig|null;
  locale:Locale; bookmarkedIds:string[]; onOpenArticle:(a:Article)=>void; onToggleBookmark:(id:string)=>void;
}
export function LiveHero({articles,onArchive,slides,breakingArticles,breakingWire,locale:l,bookmarkedIds,onOpenArticle,onToggleBookmark}:LiveHeroProps) {
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [engaged,setEngaged]=useState(false);
  const touch=useRef<number|null>(null);
  const fa=l==='fa', count=slides.length, current=count?index%count:0, a=slides[current];
  useEffect(()=>{
    if(!playing||engaged||count<2||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const id=window.setInterval(()=>setIndex(i=>(i+1)%count),7800);
    return ()=>window.clearInterval(id);
  },[playing,engaged,count]);
  const wire=breakingWire?.enabled&&breakingWire.kind!=='off'?breakingWire:null;
  const urgent=wire?.kind==='breaking'||(!wire&&breakingArticles.length>0);
  const wireArticle=breakingArticles[0];
  const wireText=wire?(fa?wire.textFa:wire.textEn):wireArticle?.title[l];
  const Arrow=fa?ArrowLeft:ArrowRight;
  if(!a)return <section className="pg-hero-wrap"><div className="pg-hero-empty"><h1>{fa?'نبض ساردو':'Nabz Sardo'}</h1><p>{fa?'رسانه مستقل خبری و تحلیلی جنوب کرمان':'Independent newsroom of South Kerman'}</p></div></section>;
  const saved=bookmarkedIds.includes(a.id);
  const image=resolveArticleCoverImage(a);
  const others=articles.filter(item=>!slides.some(slide=>slide.id===item.id));
  const picks=[...others.filter(hasRealEditorialPhoto),...others.filter(item=>!hasRealEditorialPhoto(item))].slice(0,2);
  const videos=articles.filter(item=>item.videoUrl).slice(0,4);
  const deck=cleanEditorialDeck(a.title[l],a.deck[l],220);
  return <section className="pg-hero-wrap" aria-label={fa?'گزیده تحریریه':'Editorial highlights'}>
    <StoryStrip articles={articles} locale={l} onOpen={onOpenArticle}/>
    {wireText&&<div className="pg-wire"><span className={urgent?'pg-urgent':''}><i/>{wire?.label||(urgent?(fa?'خبر فوری':'Breaking'):(fa?'نبض خبر':'News desk'))}</span>{wireArticle&&!wire?<button type="button" onClick={()=>onOpenArticle(wireArticle)}>{wireText}</button>:<p>{wireText}</p>}</div>}
    <div className={picks.length?"v-grid":"v-grid v-sparse"}>
    <div className={"pg-hero pg-hero-v2 "+(image?"pg-hero-has-photo":"pg-hero-no-photo")} onTouchStart={e=>{touch.current=e.touches[0]?.clientX??null;}} onTouchEnd={e=>{if(touch.current===null)return;const delta=(e.changedTouches[0]?.clientX??touch.current)-touch.current;touch.current=null;if(Math.abs(delta)>50)setIndex(i=>(i+(delta>0?(fa?1:-1):(fa?-1:1))+count)%count);}} onPointerEnter={()=>setEngaged(true)} onPointerLeave={()=>setEngaged(false)} onFocusCapture={()=>setEngaged(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setEngaged(false);}}>
      <div className="pg-hero-image"><button onClick={()=>onOpenArticle(a)}><EditorialImage key={a.id} src={image} alt={a.title[l]} className="pg-hero-photo" priority/></button><span className="pg-hero-gradient"/><div className="pg-hero-label"><span className="pg-live-dot"/>{fa?'گزیده تحریریه':'Editor’s selection'}</div></div>
      <div className="pg-hero-copy" key={a.id}>
        <div className="pg-hero-eyebrow"><span>{getCategoryLabel(a.category,l)}</span><span>{getRegionLabel(a.region,l)}</span></div>
        {a.kicker&&<div className="pg-kicker">{a.kicker}</div>}
        <h1><button onClick={()=>onOpenArticle(a)}>{a.title[l]}</button></h1>{deck&&<p>{deck}</p>}
        <time dateTime={a.publishedAt}>{formatShortDate(a.publishedAt,l)}</time>
        <div className="pg-hero-actions"><a className="pg-primary" href={'/news/'+encodeURIComponent(a.slug)} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();onOpenArticle(a);}}}>{fa?'مطالعه کامل خبر':'Read full story'}<Arrow size={18}/></a><button type="button" className="pg-icon" aria-pressed={saved} aria-label={fa?'نشان کردن خبر':'Bookmark story'} onClick={()=>onToggleBookmark(a.id)}>{saved?<BookmarkCheck size={20}/>:<Bookmark size={20}/>}</button></div>
      </div>
      {count>1&&<div className="pg-hero-controls">
        <button type="button" className="pg-icon" aria-label={fa?'خبر قبلی':'Previous story'} onClick={()=>setIndex(i=>(i-1+count)%count)}>{fa?<ChevronRight/>:<ChevronLeft/>}</button>
        <div className="pg-dots">{slides.map((s,i)=><button type="button" key={s.id} aria-label={(fa?'خبر ':'Story ')+(i+1)} aria-pressed={current===i} onClick={()=>setIndex(i)}/>)}</div>
        <button type="button" className="pg-icon" aria-label={fa?'خبر بعدی':'Next story'} onClick={()=>setIndex(i=>(i+1)%count)}>{fa?<ChevronLeft/>:<ChevronRight/>}</button>
        <button type="button" className="pg-icon" aria-label={playing?(fa?'توقف':'Pause'):(fa?'پخش خودکار':'Autoplay')} aria-pressed={playing} onClick={()=>setPlaying(v=>!v)}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
      </div>}
    </div>
      {picks.length>0&&<div className="v-picks">
        {picks.map(item=><button key={item.id} onClick={()=>onOpenArticle(item)}>
          <EditorialImage src={resolveArticleCoverImage(item)} alt=""/>
          <strong>{item.title[l]}</strong>
        </button>)}
      </div>}
      <aside className="v-latest">
        <h2>{fa?'تازه‌ترین‌ها':'Latest'}</h2>
        {articles.slice(0,6).map(item=><button key={item.id} onClick={()=>onOpenArticle(item)}>
          <strong>{item.title[l]}</strong>
          <time dateTime={item.publishedAt}>{formatRelativeTime(item.publishedAt,l)}</time>
        </button>)}
        <button onClick={onArchive}>{fa?'همه اخبار':'All news'} <Arrow size={16}/></button>
      </aside>
    </div>
    {videos.length>0&&<section id="v-videos">
      <h2>{fa?'ویدیوها':'Videos'}</h2>
      {videos.map(item=><button key={item.id} onClick={()=>onOpenArticle(item)}>
        <EditorialImage src={resolveArticleCoverImage(item)} alt=""/>
        <Play size={30} fill="currentColor"/><strong>{item.title[l]}</strong>
      </button>)}
    </section>}
  </section>;
}
