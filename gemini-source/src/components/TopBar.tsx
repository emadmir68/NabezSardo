import { useEffect, useState } from 'react';
import { Home, Play, Bookmark, Globe, Menu, Moon, Search, Sun, X, PenSquare } from 'lucide-react';
import type { ActiveView, Article, Locale, ThemeMode } from '../types/news';
import { formatJalaliDate, formatLiveClock, formatNumber, formatRelativeTime } from '../utils/formatters';
import { BrandMark } from './BrandMark';
interface TopBarProps {front?:boolean;latestArticles?:Article[]; onOpenArticle?:(article:Article)=>void;activeView:ActiveView;onNavigate:(v:ActiveView)=>void;locale:Locale;onToggleLocale:()=>void;theme:ThemeMode;onToggleTheme:()=>void;onOpenSearch:()=>void;bookmarkCount:number;pendingReportsCount:number;onOpenSavedArchive:()=>void;}
export function TopBar({front,activeView,onNavigate,locale:l,onToggleLocale,theme,onToggleTheme,onOpenSearch,bookmarkCount,pendingReportsCount,onOpenSavedArchive,latestArticles=[],onOpenArticle}:TopBarProps) {
  const [now,setNow]=useState(()=>new Date()),[menu,setMenu]=useState(false);const fa=l==='fa';
  const [scrolled,setScrolled]=useState(false),[ticker,setTicker]=useState(0),[paused,setPaused]=useState(false);
  useEffect(()=>{const f=()=>setScrolled(window.scrollY>80);f();window.addEventListener('scroll',f,{passive:true});return()=>window.removeEventListener('scroll',f);},[]);
  const latest=latestArticles.slice(0,6);const story=latest[ticker%Math.max(1,latest.length)];
  useEffect(()=>{if(front||paused||latest.length<2||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const id=window.setInterval(()=>setTicker(i=>i+1),6500);return()=>window.clearInterval(id);},[front,paused,latest.length]);
  useEffect(()=>{if(front)return;const t=window.setInterval(()=>setNow(new Date()),1000);return()=>window.clearInterval(t);},[front]);
  const links:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'home',fa:'صفحه نخست',en:'Home',url:'/'},{id:'desks',fa:'موضوعات',en:'Desks',url:'/desks'},{id:'regions',fa:'مناطق',en:'Regions',url:'/regions'},{id:'archive',fa:'آرشیو',en:'Archive',url:'/all-news'},{id:'studio',fa:'تحریریه',en:'Studio',url:'/admin'}];
  const extras:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'search',fa:'جست‌وجو',en:'Search',url:'/search'},{id:'about',fa:'درباره ما',en:'About',url:'/about'},{id:'contact',fa:'تماس',en:'Contact',url:'/contact'}];
  const nav=(v:ActiveView)=>{setMenu(false);onNavigate(v);};
  return <div className={"pg-header-shell pg-live-header "+(scrolled?"pg-header-compact":"")}>
    {!front&&<div className="pg-edition"><span><i className="pg-live-dot"/>{fa?'رسانه مستقل جنوب کرمان':'Independent South Kerman newsroom'}</span><span className="pg-edition-time">{formatJalaliDate(now,l)} · <b>{formatLiveClock(now,l)}</b></span></div>}
    <header className="pg-header">
      <a className="pg-brand" href="/" onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav('home');}}}>{front?<span className="v-logo"><svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true"><path fill="#7130ff" d="M1 32 6 4h8L9 32zm21 0 5-28h8l-5 28z"/><path fill="#984bff" d="M6 4h8l16 28h-8z"/></svg>{fa?'نبض ساردو':'Nabz Sardo'}</span>:<BrandMark locale={l} size="lg"/>}</a>
      <nav className="pg-nav" aria-label={fa?'ناوبری اصلی':'Main navigation'}>{links.map(x=><a key={x.id} href={x.url} aria-current={activeView===x.id?'page':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(x.id);}}}>{fa?x.fa:x.en}{x.id==='studio'&&pendingReportsCount>0?<sup>{formatNumber(pendingReportsCount,l)}</sup>:null}</a>)}</nav>
      <div className="pg-header-tools">
        <button className="pg-icon" type="button" onClick={onOpenSearch} aria-label={fa?'جست‌وجو':'Search'}><Search size={20}/></button>
        <button className="pg-icon pg-desktop-tool" type="button" onClick={onOpenSavedArchive} aria-label={fa?'اخبار ذخیره‌شده':'Saved stories'}><Bookmark size={19}/>{bookmarkCount>0&&<sup>{formatNumber(bookmarkCount,l)}</sup>}</button>
        <button className="pg-icon pg-desktop-tool" type="button" onClick={onToggleLocale} aria-label={fa?'تغییر زبان':'Switch language'}><Globe size={19}/></button>
        <button className="pg-icon" type="button" onClick={onToggleTheme} aria-label={fa?'تغییر پوسته':'Switch theme'}>{theme==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button>
        <button className="pg-primary pg-submit" type="button" onClick={()=>nav('submit')}><PenSquare size={17}/><span>{fa?'ارسال خبر':'Submit news'}</span></button>
        <button className="pg-icon pg-menu-toggle" type="button" aria-expanded={menu} aria-controls="pg-mobile-menu" aria-label={fa?'فهرست':'Menu'} onClick={()=>setMenu(v=>!v)}>{menu?<X size={22}/>:<Menu size={22}/>}</button>
      </div>
    </header>
    {!front&&story&&<div className="pg-ticker" onPointerEnter={()=>setPaused(true)} onPointerLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false);}}><span className="pg-ticker-label"><i className="pg-live-dot"/>{fa?"نبض اخبار":"News pulse"}</span><a key={story.id} href={"/news/"+encodeURIComponent(story.slug)} onClick={e=>{if(onOpenArticle&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onOpenArticle(story);}}}>{story.title[l]}</a><time>{formatRelativeTime(story.publishedAt,l)}</time><button type="button" className="pg-ticker-next" aria-label={fa?"خبر بعدی":"Next headline"} onClick={()=>setTicker(i=>i+1)}>{fa?"‹":"›"}</button></div>}
    {menu&&<nav id="pg-mobile-menu" className="pg-mobile-menu" aria-label={fa?'فهرست موبایل':'Mobile navigation'}>{[...links,...extras,{id:'submit' as ActiveView,fa:'ارسال خبر مردمی',en:'Submit report',url:'/send-news'}].map(x=><a href={x.url} key={x.id} aria-current={activeView===x.id?'page':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(x.id);}}}>{fa?x.fa:x.en}</a>)}<button type="button" onClick={()=>{setMenu(false);onOpenSavedArchive();}}>{fa?'اخبار ذخیره‌شده':'Saved stories'} ({formatNumber(bookmarkCount,l)})</button><button type="button" onClick={onToggleLocale}>{fa?'English':'فارسی'}</button></nav>}
    {front&&<nav className="v-dock" aria-label={fa?'دسترسی سریع':'Quick access'}>
      <button aria-label={fa?'خانه':'Home'} onClick={()=>nav('home')}><Home/></button>
      {latestArticles.some(a=>a.videoUrl)&&<button aria-label={fa?'ویدیوها':'Videos'} onClick={()=>document.getElementById('v-videos')?.scrollIntoView()}><Play/></button>}
      <button aria-label={fa?'ذخیره‌ها':'Bookmarks'} onClick={onOpenSavedArchive}><Bookmark/></button>
      <button aria-label={fa?'منو':'Menu'} aria-expanded={menu} aria-controls="pg-mobile-menu" onClick={()=>{window.scrollTo(0,0);setMenu(!menu)}}>{menu?<X/>:<Menu/>}</button>
    </nav>}
  </div>;
}
