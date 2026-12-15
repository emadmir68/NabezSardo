import { useEffect, useState } from 'react';
import { Bookmark, Globe, Menu, Moon, Search, Sun, X, PenSquare } from 'lucide-react';
import type { ActiveView, Locale, ThemeMode } from '../types/news';
import { formatJalaliDate, formatLiveClock, formatNumber } from '../utils/formatters';
import { BrandMark } from './BrandMark';
interface TopBarProps {activeView:ActiveView;onNavigate:(v:ActiveView)=>void;locale:Locale;onToggleLocale:()=>void;theme:ThemeMode;onToggleTheme:()=>void;onOpenSearch:()=>void;bookmarkCount:number;pendingReportsCount:number;onOpenSavedArchive:()=>void;}
export function TopBar({activeView,onNavigate,locale:l,onToggleLocale,theme,onToggleTheme,onOpenSearch,bookmarkCount,pendingReportsCount,onOpenSavedArchive}:TopBarProps) {
  const [now,setNow]=useState(()=>new Date()),[menu,setMenu]=useState(false);const fa=l==='fa';
  useEffect(()=>{const t=window.setInterval(()=>setNow(new Date()),60000);return()=>window.clearInterval(t);},[]);
  const links:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'home',fa:'صفحه نخست',en:'Home',url:'/'},{id:'desks',fa:'موضوعات',en:'Desks',url:'/desks'},{id:'regions',fa:'مناطق',en:'Regions',url:'/regions'},{id:'archive',fa:'آرشیو',en:'Archive',url:'/all-news'},{id:'studio',fa:'تحریریه',en:'Studio',url:'/admin'}];
  const extras:{id:ActiveView;fa:string;en:string;url:string}[]=[{id:'search',fa:'جست‌وجو',en:'Search',url:'/search'},{id:'about',fa:'درباره ما',en:'About',url:'/about'},{id:'contact',fa:'تماس',en:'Contact',url:'/contact'}];
  const nav=(v:ActiveView)=>{setMenu(false);onNavigate(v);};
  return <div className="pg-header-shell">
    <div className="pg-edition"><span><i className="pg-live-dot"/>{fa?'رسانه مستقل جنوب کرمان':'Independent South Kerman newsroom'}</span><span>{formatJalaliDate(now,l)} · {formatLiveClock(now,l)}</span></div>
    <header className="pg-header">
      <a className="pg-brand" href="/" onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav('home');}}}><BrandMark locale={l} size="lg"/></a>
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
    {menu&&<nav id="pg-mobile-menu" className="pg-mobile-menu" aria-label={fa?'فهرست موبایل':'Mobile navigation'}>{[...links,...extras,{id:'submit' as ActiveView,fa:'ارسال خبر مردمی',en:'Submit report',url:'/send-news'}].map(x=><a href={x.url} key={x.id} aria-current={activeView===x.id?'page':undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(x.id);}}}>{fa?x.fa:x.en}</a>)}<button type="button" onClick={()=>{setMenu(false);onOpenSavedArchive();}}>{fa?'اخبار ذخیره‌شده':'Saved stories'} ({formatNumber(bookmarkCount,l)})</button><button type="button" onClick={onToggleLocale}>{fa?'English':'فارسی'}</button></nav>}
  </div>;
}
