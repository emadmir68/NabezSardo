import {useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, X} from 'lucide-react';
import type {Article, Locale} from '../types/news';
import {resolveArticleCoverImage} from '../utils/formatters';
import {EditorialImage} from './EditorialImage';

const topics = [
  ['sarduiyeh','ساردوئیه','Sarduiyeh'], ['agriculture','کشاورزی','Agriculture'],
  ['weather','هواشناسی','Weather'], ['incidents','حوادث','Incidents'],
  ['sports','ورزش','Sport'], ['social','مردم','Society'],
  ['culture','فرهنگ','Culture'], ['politics','سیاست','Politics'],
  ['opinion','تحلیل','Analysis'], ['short-news','کوتاه','Briefs']
];

export function StoryStrip({articles,locale,onOpen}:{
  articles:Article[]; locale:Locale; onOpen:(article:Article)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [index,setIndex]=useState(0);
  const fa=locale==='fa';
  const stories=topics.flatMap(([id,faLabel,enLabel])=>{
    const article=articles.find(a=>a.category===id);
    return article?[{article,label:fa?faLabel:enLabel}]:[];
  });
  const active=stories[index%Math.max(1,stories.length)];
  const move=(step:number)=>setIndex(i=>(i+stories.length+step)%stories.length);
  if(!active)return null;
  return <>
    <div className="v-strip" aria-label={fa?'داستان‌های خبری':'News stories'}>
      {stories.map(({article,label},i)=><button key={article.id} onClick={()=>{setIndex(i);dialog.current?.showModal()}}>
        <EditorialImage src={resolveArticleCoverImage(article)} alt=""/>{label}
      </button>)}
    </div>
    <dialog ref={dialog} className="v-dialog" aria-label={active.label}
      onKeyDown={e=>{if(e.key==='ArrowLeft')move(fa?1:-1);if(e.key==='ArrowRight')move(fa?-1:1)}}>
      <div><button aria-label={fa?'بستن':'Close'} onClick={()=>dialog.current?.close()}><X/></button>
        <strong>{active.label}</strong>
        <button aria-label={fa?'قبلی':'Previous'} onClick={()=>move(-1)}>{fa?<ChevronRight/>:<ChevronLeft/>}</button>
        <button aria-label={fa?'بعدی':'Next'} onClick={()=>move(1)}>{fa?<ChevronLeft/>:<ChevronRight/>}</button>
      </div>
      <EditorialImage src={resolveArticleCoverImage(active.article)} alt=""/>
      <h2>{active.article.title[locale]}</h2>
      <button onClick={()=>{dialog.current?.close();onOpen(active.article)}}>{fa?'خواندن خبر':'Read story'}</button>
    </dialog>
  </>;
}
