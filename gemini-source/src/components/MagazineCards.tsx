import { useState, type MouseEvent } from 'react';
import { ArrowUpLeft, ArrowUpRight, Bookmark, BookmarkCheck, Play, Images, MapPin } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import { cleanEditorialDeck, formatRelativeTime, getCategoryLabel, getRegionLabel, isPlaceholderCoverUrl } from '../utils/formatters';

export interface MagazineCardProps {
  article: Article; locale: Locale; isBookmarked?: boolean; isSaved?: boolean;
  onToggleBookmark?: (id: string) => void; onOpenArticle?: (article: Article) => void;
  onOpen?: (article: Article) => void; index?: number; className?: string;
}

// Positions in the 3 x 4 illustration sheet. Never infer a fire or crash from a desk alone.
const subjects: [RegExp, number][] = [
  [/هوش مصنوعی|ایمیل|جمینای|فناوری|سایبری|رایانه/, 0],
  [/باران|بارش|برف|هواشناسی|سرما(?!یه)|سیلاب/, 1],
  [/حریق|آتش.?سوزی|طعمه.?ی? آتش|شعله.?ور/, 2],
  [/میلاد|مسجد|مذهبی|مراسم|میراث/, 3],
  [/گفت.?و.?گو|مصاحبه|نشست خبری/, 4],
  [/مدرسه|مدارس|معلم|دانش.?آموز|آموزش|دانشگاه/, 5],
  [/کشاورز|محصول|پیاز|مزرعه/, 6],
  [/راه.?ها|جاده|تردد|حمل.?و.?نقل|کامیون|محور /, 7],
  [/مجلس|وزارت|دولت|انتخابات/, 8],
  [/روستا|گردشگری|نخلستان/, 9],
  [/فوتبال|لیگ برتر/, 10],
  [/یادداشت|سرمقاله|بیانیه/, 11],
];
function panelFor(a: Article) {
  const match=subjects.find(([pattern])=>pattern.test(a.title.fa.replace(/ي/g,'ی').replace(/ك/g,'ک')));
  if(match)return match[1];
  const options = {
    sarduiyeh:[9,7], agriculture:[6,9], weather:[1], culture:[3,11],
    incidents:[7,9], sports:[10], opinion:[11,4], politics:[8,4],
    social:[9,11,4], 'short-news':[4,9,11],
  }[a.category] || [9];
  const seed=Array.from(a.id).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return options[seed%options.length];
}

export function NewsCover({article:a,locale,priority=false}:Pick<MagazineCardProps,'article'|'locale'> & {priority?:boolean}) {
  const [failed,setFailed]=useState<string[]>([]);
  const photo=[a.coverImage,...(a.gallery??[])].find(url=>
    !isPlaceholderCoverUrl(url) && !failed.includes(url)
  );
  if (photo) {
    return <img key={photo} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'}
      decoding="async" referrerPolicy="no-referrer" alt="" src={photo}
      className={priority?'pg-hero-photo':undefined}
      onError={()=>setFailed(prev=>[...prev,photo])}/>;
  }
  const tile=panelFor(a);
  // Crop out the car in the fire illustration unless the headline names a vehicle.
  const flamesOnly=tile===2 && !/خودرو|اتومبیل|سواری|وانت|ماشین سواری/.test(a.title.fa);
  return <>
    <span className="folio-art" data-flames={flamesOnly} style={{backgroundPosition:(tile%3)*50+'% '+Math.floor(tile/3)*100/3+'%'}}/>
    <span className="folio-label">{locale==='fa'?'تصویرسازی':'Illustration'}</span>
  </>;
}

function NewsCard({article:a,locale:l,isBookmarked,isSaved,onOpenArticle,onOpen,onToggleBookmark,
  className='',variant='grid'}: MagazineCardProps & {variant?:'row'|'grid'|'feature'}) {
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
      <div className="folio-media">
        <NewsCover key={a.id} article={a} locale={l}/>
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
  </article>;
}
export const MagazineArticleCard=(p:MagazineCardProps)=><NewsCard {...p}/>;
export const MagazineLeadCard=(p:MagazineCardProps)=><NewsCard {...p} variant="feature"/>;
export const MagazineSecondaryCard=MagazineArticleCard;
export const MagazinePortraitDossierCard=MagazineArticleCard;
export const MagazineWideFeatureCard=MagazineLeadCard;
export const MagazineIndexRowCard=(p:MagazineCardProps)=><NewsCard {...p} variant="row"/>;
export const MagazineHairlineRow=MagazineIndexRowCard;
