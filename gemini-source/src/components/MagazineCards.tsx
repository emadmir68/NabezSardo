import { StoryButton } from './StoryButton';
import { useState, useRef, useEffect, type MouseEvent } from 'react';
import { ArrowUpLeft, ArrowUpRight, Bookmark, BookmarkCheck, Play, Images, MapPin } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import { cleanEditorialDeck, formatRelativeTime, getCategoryLabel, getRegionLabel, isPlaceholderCoverUrl } from '../utils/formatters';

export interface MagazineCardProps {
  article: Article; locale: Locale; homeCard?: boolean; isBookmarked?: boolean; isSaved?: boolean;
  onToggleBookmark?: (id: string) => void; onOpenArticle?: (article: Article) => void;
  onOpen?: (article: Article) => void; index?: number; className?: string;
}

import { tileFor } from '../utils/editorialArt.mjs';

// The reading page and Story export retain the full-size artwork. On the
// front page use the small, labelled topic covers for stories without a photo.
function topicTile(a:Article) {
  const title=a.title.fa;
  if (/شاهنامه|فردوسی|شعر|ادبیات/.test(title)) return 88;
  if (/حکایت|درویش|سعدی|تمثیل/.test(title)) return 11;
  if (/حکیمان|دست‌نوشته|خاطرات/.test(title)) return 5;
  if (/مسیر سفر|سفرنامه|گردشگری/.test(title)) return 115;
  if (/برف|باران/.test(title) && /انسداد|مسدود/.test(title)) return 1;
  return a.coverTile ?? tileFor(a);
}

export function NewsCover({article:a,locale,priority=false,homeCard=false}:Pick<MagazineCardProps,'article'|'locale'|'homeCard'> & {priority?:boolean}) {
  const [failed,setFailed]=useState<string[]>([]);
  const photo=[a.coverImage,...(a.gallery??[])].find(url=>
    !isPlaceholderCoverUrl(url) && !failed.includes(url)
  );
  if (photo) {
    return <img key={photo} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'}
      decoding="async" referrerPolicy="no-referrer" alt="" src={photo}
      className={priority?'pg-hero-photo':undefined}
      onLoad={({currentTarget:img})=>{img.dataset.topCrop=String(img.naturalHeight>=img.naturalWidth)}}
      onError={()=>setFailed(prev=>[...prev,photo])}/>;
  }
  const generated=!homeCard && a.illustrationUrl && !failed.includes(a.illustrationUrl) ? a.illustrationUrl : '';
  const src=generated || '/assets/editorial-v1/'+(homeCard ? topicTile(a) : a.coverTile??tileFor(a))+'.webp';
  const backup=({sarduiyeh:9,agriculture:6,social:8,politics:4,culture:3,
    weather:1,incidents:2,sports:10,opinion:11,'short-news':5})[a.category]??5;
  const label=locale==='fa'?'تصویرسازی':'Illustration';
  return <>
    {!failed.includes(src) ? <img key={src} className="folio-art" alt="" src={src}
      loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"
      onError={()=>setFailed(prev=>[...prev,src])}/> : <span className="folio-art folio-emergency" style={{backgroundPosition:(backup%3)*50+'% '+Math.floor(backup/3)*100/3+'%'}}/>}
    <span className="folio-label">{label}{generated && <span className="art-extra">{locale==='fa'?' با هوش مصنوعی':' by AI'}</span>}</span>
  </>;
}

function NewsCard({article:a,locale:l,homeCard=false,isBookmarked,isSaved,onOpenArticle,onOpen,onToggleBookmark,
  className='',variant='grid'}: MagazineCardProps & {variant?:'row'|'grid'|'feature'}) {
  const media=useRef<HTMLDivElement>(null);
  const [nearby,setNearby]=useState(()=>!homeCard || !('IntersectionObserver' in window));
  useEffect(()=>{
    if(nearby || !media.current)return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        setNearby(true);
        observer.disconnect();
      }
    },{rootMargin:'220px 0px'});
    observer.observe(media.current);
    return ()=>observer.disconnect();
  },[nearby]);
  const fa=l==='fa', saved=isBookmarked??isSaved??false;
  const title=a.title[l], deck=cleanEditorialDeck(title,a.deck[l],155);
  const age=Date.now()-Date.parse(a.publishedAt);
  const urgent=a.isBreaking && age>=0 && age<72*3600000;
  const Arrow=fa?ArrowUpLeft:ArrowUpRight;
  const open=onOpenArticle??onOpen;
  function follow(e:MouseEvent<HTMLAnchorElement>){
    if(open && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button===0){
      e.preventDefault();
      open(a);
    }
  }
  return <article className={'folio folio-'+variant+' '+className}>
    <a className="folio-link" href={'/news/'+encodeURIComponent(a.slug)} onClick={follow}>
      <div className="folio-media" ref={media}>
        {nearby&&<NewsCover key={a.id} article={a} locale={l} homeCard={homeCard}/>}
        {(a.videoUrl || (a.gallery?.length??0)>1) && <span className="folio-kind">
          {a.videoUrl?<Play size={16}/>:<Images size={16}/>}
          <span className="sr-only">{a.videoUrl?(fa?'ویدیو':'Video'):(fa?'گالری':'Gallery')}</span>
        </span>}
      </div>
      <div className="folio-text">
        <div className="folio-meta">
          <span data-urgent={urgent}>{urgent?(fa?'خبر فوری':'Breaking'):getCategoryLabel(a.category,l)}</span>
          <time dateTime={a.publishedAt}>{formatRelativeTime(a.publishedAt,l)}</time>
        </div>
        {a.kicker&&<small>{a.kicker}</small>}
        <h3>{title}</h3>
        {deck&&variant!=='row'&&<p>{deck}</p>}
        <div className="folio-end"><MapPin size={14}/>{getRegionLabel(a.region,l)}
          <Arrow size={19}/>
        </div>
      </div>
    </a>
    {onToggleBookmark&&<button type="button" className="folio-save" aria-pressed={saved}
      aria-label={(saved?(fa?'حذف نشان خبر':'Remove bookmark'):(fa?'نشان کردن خبر':'Bookmark story'))+' '+title}
      onClick={()=>onToggleBookmark(a.id)}>{saved?<BookmarkCheck size={18}/>:<Bookmark size={18}/>}</button>}
    <StoryButton article={a} locale={l} position="card"/>
  </article>;
}
export const MagazineArticleCard=(p:MagazineCardProps)=><NewsCard {...p}/>;
export const MagazineLeadCard=(p:MagazineCardProps)=><NewsCard {...p} variant="feature"/>;
export const MagazineSecondaryCard=MagazineArticleCard;
export const MagazinePortraitDossierCard=MagazineArticleCard;
export const MagazineWideFeatureCard=MagazineLeadCard;
export const MagazineIndexRowCard=(p:MagazineCardProps)=><NewsCard {...p} variant="row"/>;
export const MagazineHairlineRow=MagazineIndexRowCard;
