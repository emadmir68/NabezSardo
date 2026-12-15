import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { Instagram } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import './story.css';

const StoryStudio=lazy(()=>import('./StoryStudio'));

export function StoryButton({article,locale,position='reader'}:{article:Article;locale:Locale;position?:'card'|'reader'|'hero'}){
  const [selected,select]=useState<Article|null>(null);
  const fa=locale==='fa';
  const label=fa?'ساخت استوری اینستاگرام':'Create Instagram Story';
  return <>
    <button type="button" className={'story-trigger story-'+position} title={label} aria-haspopup="dialog"
      aria-label={label+' — '+article.title[locale]} onClick={()=>select(article)}>
      <Instagram size={position==='card'?17:19}/>{position==='hero'&&<span>{fa?'استوری':'Story'}</span>}{position==='reader'&&<span>{fa?'استوری اینستاگرام':'Instagram Story'}</span>}
    </button>
    {selected&&createPortal(<Suspense fallback={<div role="status" className="story-wait">{fa?'در حال باز کردن استوری…':'Opening studio…'}</div>}>
      <StoryStudio article={selected} locale={locale} close={()=>select(null)}/>
    </Suspense>,document.body)}
  </>;
}
