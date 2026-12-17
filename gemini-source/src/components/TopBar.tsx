import { useEffect, useState } from 'react';
import { Pause, Play, Bookmark, Globe, Menu, Moon, Search, Sun, X, PenSquare } from 'lucide-react';
import type { ActiveView, Article, Locale, ThemeMode } from '../types/news';
import { formatJalaliDate, formatLiveClock, formatNumber, formatRelativeTime } from '../utils/formatters';
import { BrandMark } from './BrandMark';
interface TopBarProps {latestArticles?:Article[]; onOpenArticle?:(article:Article)=>void;activeView:ActiveView;onNavigate:(v:ActiveView)=>void;locale:Locale;onToggleLocale:()=>void;theme:ThemeMode;onToggleTheme:()=>void;onOpenSearch:()=>void;bookmarkCount:number;pendingReportsCount:number;onOpenSavedArchive:()=>void;}
export function TopBar({activeView,onNavigate,locale:l,onToggleLocale,theme,onToggleTheme,onOpenSearch,bookmarkCount,pendingReportsCount,onOpenSavedArchive,latestArticles=[],onOpenArticle}:TopBarProps) {
  const [now,setNow]=useState(()=>new Date()),[menu,setMenu]=useState(false);const fa=l==='fa';
  const [stopped,setStopped]=useState(false);
  const [scrolled,setScrolled]=useState(false),[ticker,setTicker]=useState(0),[paused,setPaused]=useState(false);
  useEffect(()=>{const f=()=>setScrolled(window.scrollY>80);f();window.addEventListener('scroll',f,{passive:true});return()=>window.removeEventListener('scroll',f);},[]);
  const latest=latestArticles.slice(0,6);const story=latest[ticker%Math.max(1,latest.length)];
  useEffect(()=>{if(stopped||paused||latest.length<2||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const id=window.setInterval(()=>setTicker(i=>i+1),6500);return()=>window.clearInterval(id);},[stopped,paused,latest.length]);
  useEffect(()=>{const t=window.setInterval(()=>setNow(new Date()),1000);return()=>window.clearInterval(t);},[]);
  const links:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'home',fa:'صفحه نخست',en:'Home',url:'/'},{id:'desks',fa:'موضوعات',en:'Desks',url:'/desks'},{id:'regions',fa:'مناطق',en:'Regions',url:'/regions'},{id:'archive',fa:'آرشیو',en:'Archive',url:'/all-news'},{id:'studio',fa:'تحریریه',en:'Studio',url:'/admin'}];
  const extras:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'search',fa:'جست‌وجو',en:'Search',url:'/search'},{id:'about',fa:'درباره ما',en:'About',url:'/about'},{id:'contact',fa:'تماس',en:'Contact',url:'/contact'}];
  const nav=(v:ActiveView)=>{setMenu(false);onNavigate(v);};
  return <div className={"pg-header-shell pg-live-header "+(scrolled?"pg-header-compact":"")}>
    <span className="mast-landscape" aria-hidden="true" data-paused={stopped}/>
    <header className="pg-header">
      <div className="edition-info">
        <button className="pg-icon pg-menu-toggle" type="button" aria-expanded={menu} aria-controls="pg-mobile-menu" aria-label={fa?'فهرست':'Menu'} onClick={()=>setMenu(v=>!v)}>{menu?<X size={22}/>:<Menu size={22}/>}</button>
        <div><span>{fa?'ساردوئیه · جنوب کرمان':'Sarduiyeh · South Kerman'}</span>
          <time>{formatJalaliDate(now,l)} <b dir="ltr">{formatLiveClock(now,l)}</b></time>
        </div>
      </div>
      <a className="pg-brand" href="/" onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav('home');}}}><BrandMark locale={l} size="lg"/><span className="edition-signature" aria-hidden="true">{fa?'NABZ SARDO':'نبض ساردو'}</span></a>
      <div className="pg-header-tools">
        <button className="pg-icon" type="button" onClick={onOpenSearch} aria-label={fa?'جست‌وجو':'Search'}><Search size={20}/></button>
        <button className="pg-icon pg-desktop-tool" type="button" onClick={onOpenSavedArchive} aria-label={fa?'اخبار ذخیره‌شده':'Saved stories'}><Bookmark size={19}/>{bookmarkCount>0&&<sup>{formatNumber(bookmarkCount,l)}</sup>}</button>
        <button className="pg-icon pg-desktop-tool" type="button" onClick={onToggleLocale} aria-label={fa?'تغییر زبان':'Switch language'}><Globe size={19}/></button>
        <button className="pg-icon" type="button" onClick={onToggleTheme} aria-label={fa?'تغییر پوسته':'Switch theme'}>{theme==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button>
        <button className="pg-primary pg-submit" type="button" onClick={()=>nav('submit')}><PenSquare size={17}/><span>{fa?'ارسال خبر':'Submit news'}</span></button>
      </div>
    </header>
    <div className="edition-wire">
      <nav className="pg-nav" aria-label={fa?'ناوبری اصلی':'Main navigation'}>{links.map(x=><a key={x.id} href={x.url} aria-current={activeView===x.id?'page':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(x.id);}}}>{fa?x.fa:x.en}{x.id==='studio'&&pendingReportsCount>0?<sup>{formatNumber(pendingReportsCount,l)}</sup>:null}</a>)}</nav>
    {story&&<div className="pg-ticker" onPointerEnter={()=>setPaused(true)} onPointerLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false);}}><span className="pg-ticker-label"><svg className="wire-pulse" width="36" height="22" viewBox="0 0 36 22" fill="none" aria-hidden="true"><path d="M1 12H8L12 6L17 20L22 2L26 12H35" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>{fa?"نبض اخبار":"News pulse"}</span><a key={story.id} href={"/news/"+encodeURIComponent(story.slug)} onClick={e=>{if(onOpenArticle&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onOpenArticle(story);}}}>{story.title[l]}</a><time>{formatRelativeTime(story.publishedAt,l)}</time>{latest.length>1&&<button type="button" className="ticker-pause" aria-label={stopped?(fa?'ادامه تیترها':'Resume headlines'):(fa?'توقف تیترها':'Pause headlines')} onClick={()=>setStopped(!stopped)}>{stopped?<Play size={14}/>:<Pause size={14}/>}</button>}<button type="button" className="pg-ticker-next" aria-label={fa?"خبر بعدی":"Next headline"} onClick={()=>setTicker(i=>i+1)}>{fa?"‹":"›"}</button></div>}
    </div>
    {menu&&<nav id="pg-mobile-menu" className="pg-mobile-menu" aria-label={fa?'فهرست موبایل':'Mobile navigation'}><time className="menu-time">{formatJalaliDate(now,l)} · {formatLiveClock(now,l)}</time>{[...links,...extras,{id:'submit' as ActiveView,fa:'ارسال خبر مردمی',en:'Submit report',url:'/send-news'}].map(x=><a href={x.url} key={x.id} aria-current={activeView===x.id?'page':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(x.id);}}}>{fa?x.fa:x.en}</a>)}<button type="button" onClick={()=>{setMenu(false);onOpenSavedArchive();}}>{fa?'اخبار ذخیره‌شده':'Saved stories'} ({formatNumber(bookmarkCount,l)})</button><button type="button" onClick={onToggleLocale}>{fa?'English':'فارسی'}</button></nav>}
  </div>;
}
