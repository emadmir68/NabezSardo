import { useState } from 'react';
import { Instagram } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import { fetchLiveArticleByKey } from '../services/api';
import './story.css';

/* Opens the shared Vision Glass media studio (public/assets/media/nabz-media-studio.js): Reels, Story posters,
   Instagram posts and full-text Story pages, all rendered in the browser. The studio script loads on first use. */
type Studio = { open: (input: unknown, opts?: { tab?: string; returnFocus?: Element | null }) => Promise<unknown>; fromApiArticle: (a: unknown) => unknown };
declare global { interface Window { NabzMediaStudio?: Studio } }
let loading: Promise<Studio> | null = null;
function studio(): Promise<Studio> {
  if (window.NabzMediaStudio) return Promise.resolve(window.NabzMediaStudio);
  loading ||= new Promise<Studio>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/assets/media/nabz-media-studio.js'; s.async = true;
    s.onload = () => window.NabzMediaStudio ? resolve(window.NabzMediaStudio) : reject(new Error('studio-missing'));
    s.onerror = () => { loading = null; reject(new Error('studio-load')); };
    document.head.appendChild(s);
  });
  return loading;
}

export function StoryButton({article,locale,position='reader'}:{article:Article;locale:Locale;position?:'card'|'reader'|'hero'}){
  const [busy,setBusy]=useState(false);
  const fa=locale==='fa';
  const label=fa?'ساخت ریلز و استوری اینستاگرام':'Create Instagram Reel or Story';
  async function open(event:React.MouseEvent<HTMLButtonElement>){
    const trigger=event.currentTarget;
    if(busy)return;
    setBusy(true);
    try{
      const full=article._summaryOnly?await fetchLiveArticleByKey(article.slug||article.id).catch(()=>null):null;
      const s=await studio();
      await s.open(s.fromApiArticle(full?.id===article.id?full:article),{tab:'reel',returnFocus:trigger});
    }catch(error){console.warn('media studio unavailable',error)}
    finally{setBusy(false)}
  }
  return <button type="button" className={'story-trigger story-'+position} title={label} aria-haspopup="dialog" aria-busy={busy}
      aria-label={label+' — '+article.title[locale]} onClick={open}>
      <Instagram size={position==='card'?17:19}/>{position==='hero'&&<span>{fa?'ریلز و استوری':'Reel & Story'}</span>}{position==='reader'&&<span>{fa?'ریلز و استوری اینستاگرام':'Instagram Reel & Story'}</span>}
    </button>;
}
