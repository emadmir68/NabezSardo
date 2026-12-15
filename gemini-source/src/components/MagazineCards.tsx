import type { Article, Locale } from '../types/news';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Play, Images } from 'lucide-react';
import { cleanEditorialDeck, formatShortDate, getCategoryLabel, getRegionLabel, hasRealEditorialPhoto } from '../utils/formatters';
import { EditorialImage } from './EditorialImage';

export interface MagazineCardProps {
  article: Article; locale: Locale; isBookmarked?: boolean; isSaved?: boolean;
  onToggleBookmark?: (id: string) => void; onOpenArticle?: (article: Article) => void;
  onOpen?: (article: Article) => void; index?: number; className?: string;
}
function GlassNewsCard(props: MagazineCardProps & { variant?: 'grid'|'row'|'feature' }) {
  const {article:a, locale:l, variant='grid'}=props;
  const fa=l==='fa', saved=Boolean(props.isBookmarked ?? props.isSaved);
  const title=a.title[l], deck=cleanEditorialDeck(title,a.deck[l],155);
  const href='/news/'+encodeURIComponent(a.slug);
  const open=props.onOpenArticle ?? props.onOpen;
  const Arrow=fa?ArrowLeft:ArrowRight;
  const image=hasRealEditorialPhoto(a)?a.coverImage:'';
  const urgent=Boolean(a.isBreaking)&&Date.now()-Date.parse(a.publishedAt)<72*3600000&&Date.now()>=Date.parse(a.publishedAt);
  return <article className={'pg-card pg-card--'+variant+(image?' pg-card-photo':' pg-card-text')+(urgent?' pg-card-urgent':'')+' '+(props.className||'')}>
    <a className="pg-card-media" href={href} tabIndex={-1} aria-hidden="true" onClick={e=>{if(open&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();open(a);}}}>
      {image?<EditorialImage src={image} alt="" className="pg-card-image"/>:<div className="pg-crystal-art" data-desk={a.category} aria-hidden="true"><svg viewBox="0 0 240 100" fill="none" preserveAspectRatio="xMidYMid slice"><path d="M-20 58H48L63 37L78 78L104 16L124 66L143 46L160 58H260" stroke="currentColor" strokeWidth="1.5"/><path d="M-30 98L80 0M45 115L170 -10M135 115L260 -10" stroke="currentColor" opacity=".14"/></svg><span>نبض ساردو</span></div>}
      <span className="pg-media-shade"/>
      <span className="pg-category">{urgent?(fa?"خبر فوری":"Breaking"):getCategoryLabel(a.category,l)}</span>
      {a.videoUrl?<span className="pg-media-icon"><Play size={16}/></span>:a.gallery&&a.gallery.length>1?<span className="pg-media-icon"><Images size={16}/></span>:null}
    </a>
    <div className="pg-card-copy">
      <div className="pg-meta"><span>{getRegionLabel(a.region,l)}</span><time dateTime={a.publishedAt}>{formatShortDate(a.publishedAt,l)}</time></div>
      {a.kicker&&<span className="pg-kicker">{a.kicker}</span>}
      <h3><a href={href} onClick={e=>{if(open&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();open(a);}}}>{title}</a></h3>
      {deck&&<p className="pg-deck">{deck}</p>}
      <div className="pg-card-bottom"><a className="pg-read" href={href} onClick={e=>{if(open&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();open(a);}}}>{fa?'مطالعه خبر':'Read story'} <Arrow size={16}/></a>
        {props.onToggleBookmark&&<button className="pg-icon" type="button" aria-label={fa?(saved?'حذف نشان خبر':'نشان کردن خبر'):(saved?'Remove bookmark':'Bookmark story')} aria-pressed={saved} onClick={()=>props.onToggleBookmark?.(a.id)}>{saved?<BookmarkCheck size={18}/>:<Bookmark size={18}/>}</button>}
      </div>
    </div>
  </article>;
}
// One visual system, compatibility exports for all existing public views.
export const MagazineArticleCard=(p:MagazineCardProps)=><GlassNewsCard {...p}/>;
export const MagazineLeadCard=(p:MagazineCardProps)=><GlassNewsCard {...p} variant="feature"/>;
export const MagazineSecondaryCard=MagazineArticleCard;
export const MagazinePortraitDossierCard=MagazineArticleCard;
export const MagazineWideFeatureCard=MagazineLeadCard;
export const MagazineIndexRowCard=(p:MagazineCardProps)=><GlassNewsCard {...p} variant="row"/>;
export const MagazineHairlineRow=MagazineIndexRowCard;
