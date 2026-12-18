import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  SlidersHorizontal,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
} from 'lucide-react';
import { StoryButton } from './StoryButton';
import { selectBriefs } from '../utils/briefs.mjs';
import { CATEGORIES, REGIONS } from '../data/initialData';
import type { Article, CategoryId, Locale, RegionId } from '../types/news';
import {
  formatNumber,
  formatRelativeTime,
  getCategoryLabel,
  getRegionLabel,
} from '../utils/formatters';
import {
  MagazineArticleCard,
  MagazineHairlineRow,
  MagazineIndexRowCard,
  MagazineWideFeatureCard,
} from './MagazineCards';

interface FrontPageEditorialProps {
  articles: Article[];
  feedComplete?: boolean;
  leadId?: string;
  lead?: React.ReactNode;
  locale: Locale;
  selectedCategory: CategoryId | 'all';
  onSelectCategory: (category: CategoryId | 'all') => void;
  selectedRegion: RegionId | 'all';
  onSelectRegion: (region: RegionId | 'all') => void;
  savedOnly: boolean;
  onToggleSavedOnly: () => void;
  bookmarkedIds: string[];
  onToggleBookmark: (id: string) => void;
  onOpenArticle: (article: Article) => void;
  onGoToSubmit: () => void;
  mode: 'home' | 'desks' | 'archive';
}

export function FrontPageEditorial({
  articles,
  feedComplete=true,
  leadId,
  lead,
  locale,
  selectedCategory,
  onSelectCategory,
  selectedRegion,
  onSelectRegion,
  savedOnly,
  onToggleSavedOnly,
  bookmarkedIds,
  onToggleBookmark,
  onOpenArticle,
  onGoToSubmit,
  mode,
}: FrontPageEditorialProps) {
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveSort, setArchiveSort] = useState<'latest' | 'popular'>('latest');
  const [archiveLayout, setArchiveLayout] = useState<'grid' | 'list'>('grid');
  const [filtersOpen,setFiltersOpen]=useState(false);
  const briefView=selectedCategory==='short-news' && mode!=='archive';
  const [standaloneOnly,setStandaloneOnly]=useState(false);
  useEffect(()=>{if(!briefView)setStandaloneOnly(false)},[briefView]);
  const pageSize = mode === 'home' ? 8 : 12;
  const [visibleCount, setVisibleCount] = useState(pageSize);

  useEffect(() => {
    setVisibleCount(mode === 'home' ? 8 : 12);
  }, [mode, selectedCategory, selectedRegion, savedOnly, archiveQuery, archiveSort, standaloneOnly]);

  const published = articles.filter((a) => a.status === 'published');

  const front=mode==='home' && selectedCategory==='all' && selectedRegion==='all' && !savedOnly;
  const now=Date.now();
  const {headlines,rows:quickDispatches,fromArchive}: {
    headlines: Article[]; rows: Article[]; fromArchive: boolean;
  }=selectBriefs(published,front,now);
  const fa=locale==='fa';
  const date=new Intl.DateTimeFormat(fa?'fa-IR-u-ca-persian':'en-GB',{timeZone:'Asia/Tehran',day:'numeric',month:'long',year:'numeric'});
  const clock=new Intl.DateTimeFormat(fa?'fa-IR':'en-GB',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const renderBriefs=(rows:Article[])=>(
    <ul className="brief-list">
      {rows.map(item=><li key={item.id}>
        <a href={'/news/'+encodeURIComponent(item.slug)} onClick={e=>{
          if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();onOpenArticle(item)}
        }}>
          <span className="brief-meta">
            <time dateTime={item.publishedAt} title={Number.isFinite(Date.parse(item.publishedAt)) ? date.format(new Date(item.publishedAt)) : undefined}>
              <b dir="ltr">{Number.isFinite(Date.parse(item.publishedAt)) ? clock.format(new Date(item.publishedAt)) : ''}</b>
              <span>{fromArchive ? date.format(new Date(item.publishedAt)) : formatRelativeTime(item.publishedAt,locale)}</span>
            </time>
            <strong>{getRegionLabel(item.region,locale)}</strong>
          </span>
          <span className="brief-title">{item.title[locale]}</span>
        </a>
        <div className="brief-tools">
          <button type="button" aria-label={(fa?'نشان کردن خبر ':'Bookmark ')+item.title[locale]}
            aria-pressed={bookmarkedIds.includes(item.id)} onClick={()=>onToggleBookmark(item.id)}>
            <Bookmark size={17} fill={bookmarkedIds.includes(item.id)?'currentColor':'none'}/>
          </button>
          <StoryButton article={item} locale={locale} position="card"/>
        </div>
      </li>)}
    </ul>
  );
  const regionalBriefs=<section className="brief-board luxury-panel" aria-labelledby="brief-heading">
    <div className="brief-head">
      <div className="py-2">
        <h2 id="brief-heading">{fa?'خبرهای کوتاه منطقه':'Regional briefs'}</h2>
        {fromArchive&&<span className="text-xs text-[var(--pg-muted)]">{fa?'از آرشیو نبض ساردو':'From the Nabz Sardo archive'}</span>}
      </div>
      <a href="/category/short-news">{fa?'همهٔ تیترها':'All headlines'}{fa?<ArrowLeft size={16}/>:<ArrowRight size={16}/>}</a>
    </div>
    {quickDispatches.length ? renderBriefs(quickDispatches) :
      <p>{fa?'در هفت روز گذشته خبر کوتاهی منتشر نشده است.':'No briefs published in the past seven days.'}</p>}
  </section>;

  const filteredArticles = (briefView ? headlines : published)
    .filter((article) => {
      // A regular story still gets its full card when its title appears above.
      if (front && (article.id===leadId ||
        (article.category==='short-news' && quickDispatches.some(b=>b.id===article.id)))) return false;
      if (briefView) {
        if (standaloneOnly && article.category!=='short-news') return false;
      } else if (selectedCategory !== 'all' && article.category !== selectedCategory) return false;
      if (selectedRegion !== 'all' && article.region !== selectedRegion) return false;
      if (savedOnly && !bookmarkedIds.includes(article.id)) return false;
      if (mode === 'archive' && archiveQuery.trim()) {
        const q = archiveQuery.trim().toLowerCase();
        const hay = `${article.title.fa} ${article.title.en} ${article.deck.fa} ${article.deck.en} ${article.author.fa}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (mode === 'archive' && archiveSort === 'popular') {
        return b.views - a.views;
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });

  const isRecent = (article: Article, days: number) => {
    const stamp = Date.parse(article.publishedAt);
    return Number.isFinite(stamp) && stamp <= now + 300000 && now - stamp <= days * 86400000;
  };
  const mostRead = published.filter((a) => (!front || a.id!==leadId || a.category==='short-news') && isRecent(a, 30))
    .sort((a, b) => b.views - a.views)
    .slice(0, 5);


  const hasActiveFilters =
    selectedCategory !== 'all' ||
    selectedRegion !== 'all' ||
    savedOnly ||
    (mode === 'archive' && archiveQuery.trim().length > 0);

  const resetFilters = () => {
    onSelectCategory('all');
    onSelectRegion('all');
    if (savedOnly) onToggleSavedOnly();
    setArchiveQuery('');
    setStandaloneOnly(false);
  };

  return (
    <div className="w-full pg-frontpage">
      {/* Dedicated Luxury Masthead for News Desks Page */}
      {mode === 'desks' && (
        <section
          className="w-full border-b-[0.75px] border-[#D9CEBC] dark:border-[#D4A85B]/20 bg-[#07090E] text-[#F6F2EA]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 20%, rgba(212, 168, 91, 0.18), transparent 50%)',
          }}
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-20">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold text-[#F0D496] mb-2.5">
                {locale === 'fa' ? 'میزهای تخصصی تحریریه نبض ساردو' : 'Nabz Sardo Editorial Desks'}
              </p>
              <h1
                className={`font-editorial-display text-3xl sm:text-5xl font-bold text-[#FDFBF7] mb-4 ${
                  locale === 'fa' ? 'leading-[1.4]' : 'leading-tight'
                }`}
              >
                {locale === 'fa'
                  ? 'روایت دقیق هفت حوزه کلیدی جنوب کرمان'
                  : 'Seven Dedicated Desks Covering South Kerman'}
              </h1>
              <p className="text-sm sm:text-base text-[#EDE6D8]/82 leading-[1.85]">
                {locale === 'fa'
                  ? 'میز موضوعی دلخواه خود را انتخاب کنید تا گزارش‌های میدانی، تحلیل‌ها و خبرهای تخصصی آن حوزه به‌صورت یکپارچه نمایش داده شوند.'
                  : 'Select an editorial desk below to explore dedicated field reporting, regional economics, climate alerts, and cultural essays.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {CATEGORIES.map((cat) => {
                const count = cat.id==='short-news' ? headlines.length : published.filter((a) => a.category === cat.id).length;
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(isSelected ? 'all' : cat.id)}
                    className={`group text-start rounded-2xl p-4 sm:p-6 border-[0.75px] backdrop-blur-md transition-all duration-200 cursor-pointer hover:-translate-y-0.5 ${
                      isSelected
                        ? 'bg-[#171F32]/92 border-[#E8C680] shadow-[0_18px_36px_-18px_rgba(212,168,91,0.55)]'
                        : 'bg-[#10141F]/78 border-[#F5F1E8]/14 hover:border-[#E8C680]/45 hover:bg-[#141B2B]/88'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] sm:text-xs mb-3">
                      <span className="inline-block w-2 h-2 rounded-full bg-[#F0D496]" aria-hidden="true" />
                      <span className="text-[#A1AAB9] font-mono-tabular">
                        {locale === 'fa'
                          ? `${formatNumber(count, locale)} روایت`
                          : `${count} stories`}
                      </span>
                    </div>
                    <p className="font-editorial-display text-[15px] sm:text-lg font-bold text-[#FDFBF7] group-hover:text-[#F0D496] transition-colors leading-snug">
                      {cat.label[locale]}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Dedicated Luxury Masthead for Archive Page */}
      {mode === 'archive' && (
        <section
          className="w-full border-b-[0.75px] border-[#D9CEBC] dark:border-[#D4A85B]/20 bg-[#07090E] text-[#F6F2EA]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 82% 18%, rgba(212, 168, 91, 0.18), transparent 50%)',
          }}
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-20">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
              <div className="max-w-2xl">
                <p className="text-xs font-bold text-[#F0D496] mb-2.5">
                  {locale === 'fa' ? 'بایگانی دیجیتال و فهرست مطالعه' : 'Digital Broadsheet Archive'}
                </p>
                <h1
                  className={`font-editorial-display text-3xl sm:text-5xl font-bold text-[#FDFBF7] mb-4 ${
                    locale === 'fa' ? 'leading-[1.4]' : 'leading-tight'
                  }`}
                >
                  {locale === 'fa'
                    ? 'آرشیو جامع روایت‌های نبض ساردو'
                    : 'Complete Nabz Sardo Archive'}
                </h1>
                <p className="text-sm sm:text-base text-[#EDE6D8]/82 leading-[1.85]">
                  {locale === 'fa'
                    ? 'جستجوی مستقیم در تمامی خبرها، مرتب‌سازی بر اساس تازه‌ترین یا پربازدیدترین‌ها، و دسترسی سریع به فهرست نشان‌شده‌ها.'
                    : 'Search every published dispatch, sort by recency or readership, and switch between magazine cards or compact broadsheet index.'}
                </p>
              </div>

              <div className="w-full lg:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative flex-1 sm:min-w-[260px]">
                  <Search className="w-4 h-4 text-[#F0D496] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={archiveQuery}
                    onChange={(e) => setArchiveQuery(e.target.value)}
                    placeholder={
                      locale === 'fa' ? 'جستجو در آرشیو...' : 'Filter archive...'
                    }
                    className="w-full min-h-[44px] ps-10 pe-4 py-2.5 text-sm rounded-xl bg-[#111624] border-[0.75px] border-[#F5F1E8]/18 text-[#F6F2EA] placeholder:text-[#A1AAB9] focus:outline-none focus:border-[#E8C680]"
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="inline-flex flex-1 sm:flex-none rounded-xl border-[0.75px] border-[#F5F1E8]/18 bg-[#111624] p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setArchiveSort('latest')}
                      className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                        archiveSort === 'latest'
                          ? 'bg-gradient-to-b from-[#F0D496] to-[#C69546] text-[#080A0F]'
                          : 'text-[#EDE6D8]/80 hover:text-[#F6F2EA]'
                      }`}
                    >
                      {locale === 'fa' ? 'تازه‌ترین' : 'Latest'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveSort('popular')}
                      className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                        archiveSort === 'popular'
                          ? 'bg-gradient-to-b from-[#F0D496] to-[#C69546] text-[#080A0F]'
                          : 'text-[#EDE6D8]/80 hover:text-[#F6F2EA]'
                      }`}
                    >
                      {locale === 'fa' ? 'پربازدیدترین' : 'Most Read'}
                    </button>
                  </div>

                  <div className="inline-flex rounded-xl border-[0.75px] border-[#F5F1E8]/18 bg-[#111624] p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setArchiveLayout('grid')}
                      aria-label={locale === 'fa' ? 'نمایش کارتی' : 'Card grid view'}
                      className={`p-2 rounded-lg transition-all cursor-pointer ${
                        archiveLayout === 'grid'
                          ? 'bg-gradient-to-b from-[#F0D496] to-[#C69546] text-[#080A0F]'
                          : 'text-[#EDE6D8]/80 hover:text-[#F6F2EA]'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveLayout('list')}
                      aria-label={locale === 'fa' ? 'نمایش فهرستی' : 'Compact list view'}
                      className={`p-2 rounded-lg transition-all cursor-pointer ${
                        archiveLayout === 'list'
                          ? 'bg-gradient-to-b from-[#F0D496] to-[#C69546] text-[#080A0F]'
                          : 'text-[#EDE6D8]/80 hover:text-[#F6F2EA]'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Tier 3: High-End Magazine Regional Desk Grid & Side Rail */}
      <section className="relative overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-55"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 55% 42% at 15% 18%, rgba(212, 168, 91, 0.08), transparent 70%), radial-gradient(ellipse 48% 38% at 85% 62%, rgba(154, 107, 39, 0.065), transparent 70%)',
          }}
        />
        <div className="desk-wrap relative z-10 max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        {lead&&<div className="edition-opening">
          {lead}
          {front&&quickDispatches.length>0&&regionalBriefs}
        </div>}
        {mode==='home'&&<div className="desk-heading">
          <h2>{locale==='fa'?'تازه‌ترین خبرها':'Latest news'}</h2>
          <i/>
          {hasActiveFilters&&<button type="button" onClick={resetFilters}><RotateCcw size={14}/>{locale==='fa'?'بازنشانی':'Reset'}</button>}
          <button type="button" onClick={()=>setFiltersOpen(v=>!v)} aria-expanded={filtersOpen} aria-controls="news-filters">
            <SlidersHorizontal size={16}/>{locale==='fa'?'فیلتر خبرها':'Filters'}
          </button>
        </div>}
        <div id="news-filters" hidden={mode==='home'&&!filtersOpen} className="luxury-panel rounded-2xl p-4 sm:p-6 mb-10 sm:mb-12 space-y-4">
          <div
            role="tablist"
            aria-label={locale === 'fa' ? 'فیلتر میزهای خبری' : 'Filter by news desk'}
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => onSelectCategory('all')}
              className={`min-h-[40px] px-4 py-2 text-xs sm:text-[13px] font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#141210] text-[#F6F2EA] dark:bg-gradient-to-b dark:from-[#F0D496] dark:to-[#C69546] dark:text-[#080A0F] shadow-sm'
                  : 'bg-[#F5F0E6] text-[#5A5247] hover:text-[#141210] dark:bg-[#0B0F18] dark:text-[#A1AAB9] dark:hover:text-[#F6F2EA] border-[0.75px] border-[#D9CEBC]/60 dark:border-[#D4A85B]/12 hover:border-[#9A6B27]/50 dark:hover:border-[#E8C680]/35'
              }`}
            >
              {locale === 'fa' ? 'همه میزها' : 'All Desks'}
            </button>
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectCategory(cat.id)}
                  className={`min-h-[40px] px-4 py-2 text-xs sm:text-[13px] font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#141210] text-[#F6F2EA] dark:bg-gradient-to-b dark:from-[#F0D496] dark:to-[#C69546] dark:text-[#080A0F] shadow-sm'
                      : 'bg-[#F5F0E6] text-[#5A5247] hover:text-[#141210] dark:bg-[#0B0F18] dark:text-[#A1AAB9] dark:hover:text-[#F6F2EA] border-[0.75px] border-[#D9CEBC]/60 dark:border-[#D4A85B]/12 hover:border-[#9A6B27]/50 dark:hover:border-[#E8C680]/35'
                  }`}
                >
                  {cat.label[locale]}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3.5 border-t-[0.75px] border-[#D9CEBC]/70 dark:border-[#D4A85B]/14">
            <div className="flex items-center gap-3.5 text-xs overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[#5A5247] dark:text-[#A1AAB9] font-bold shrink-0">
                {locale === 'fa' ? 'منطقه:' : 'Region:'}
              </span>
              <button
                type="button"
                onClick={() => onSelectRegion('all')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedRegion === 'all'
                    ? 'text-[#9A6B27] dark:text-[#E8C680] font-bold underline underline-offset-4'
                    : 'text-[#5A5247] dark:text-[#A1AAB9] hover:text-[#141210] dark:hover:text-[#F6F2EA]'
                }`}
              >
                {locale === 'fa' ? 'همه مناطق' : 'All Regions'}
              </button>
              {REGIONS.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => onSelectRegion(reg.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedRegion === reg.id
                      ? 'text-[#9A6B27] dark:text-[#E8C680] font-bold underline underline-offset-4'
                      : 'text-[#5A5247] dark:text-[#A1AAB9] hover:text-[#141210] dark:hover:text-[#F6F2EA]'
                  }`}
                >
                  {reg.label[locale]}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              {hasActiveFilters && mode !== 'home' && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs text-[#9A6B27] dark:text-[#E8C680] hover:underline font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{locale === 'fa' ? 'بازنشانی' : 'Reset'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleSavedOnly}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-xl border-[0.75px] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  savedOnly
                    ? 'border-[#9A6B27] bg-[#9A6B27]/12 text-[#9A6B27] dark:border-[#E8C680] dark:bg-[#E8C680]/15 dark:text-[#E8C680]'
                    : 'border-[#D9CEBC] dark:border-[#D4A85B]/20 text-[#5A5247] dark:text-[#A1AAB9] hover:text-[#141210] dark:hover:text-[#F6F2EA]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>
                  {locale === 'fa'
                    ? `نشان‌شده‌ها (${formatNumber(bookmarkedIds.length, locale)})`
                    : `Saved (${bookmarkedIds.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>

        {briefView&&<div className="brief-head mb-4 flex-wrap">
          <h2>{fa?'خبرهای کوتاه منطقه':'Regional briefs'}</h2>
          <label className="flex items-center gap-2 text-sm cursor-pointer py-2">
            <input type="checkbox" checked={standaloneOnly} onChange={e=>setStandaloneOnly(e.target.checked)}/>
            {fa?'فقط خبرهای کوتاه مستقل':'Standalone briefs only'}
          </label>
        </div>}
        {mode==='home'&&!hasActiveFilters&&filteredArticles.length>0&&
          <div className="desk-top">
            {filteredArticles.slice(0,4).map(article=>
              <MagazineArticleCard key={article.id} article={article} locale={locale}
                isSaved={bookmarkedIds.includes(article.id)} onOpen={onOpenArticle} onToggleBookmark={onToggleBookmark}/>
            )}
          </div>}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className={mode==='home'&&!hasActiveFilters&&(filteredArticles.length>0||quickDispatches.length>0)&&filteredArticles.length<=4?'hidden':'lg:col-span-8 min-w-0'}>
            {filteredArticles.length === 0 ? (
              <div className="luxury-panel rounded-2xl py-16 sm:py-20 px-6 sm:px-8 text-center">
                <p className="font-editorial-display text-2xl font-bold text-[#141210] dark:text-[#F6F2EA] mb-3">
                  {locale === 'fa'
                    ? 'خبری با این فیلترها یافت نشد'
                    : 'No stories match the current filters'}
                </p>
                <p className="text-sm text-[#5A5247] dark:text-[#A1AAB9] mb-7">
                  {locale === 'fa'
                    ? 'برای مشاهده تمام روایت‌های تحریریه، فیلترهای فعال را بازنشانی کنید.'
                    : 'Reset active category, region, or saved filters to view all published stories.'}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="btn-luxury-ink text-xs sm:text-sm"
                >
                  {locale === 'fa' ? 'نمایش همه خبرها' : 'Show All Stories'}
                </button>
              </div>
            ) : briefView ? (
              <div className="brief-board luxury-panel">{renderBriefs(filteredArticles.slice(0,visibleCount))}</div>
            ) : mode === 'archive' && archiveLayout === 'list' ? (
              <div className="space-y-6 sm:space-y-7">
                {filteredArticles.slice(0, visibleCount).map((article, idx) => (
                  <MagazineIndexRowCard
                    key={article.id}
                    article={article}
                    locale={locale}
                    index={idx}
                    isSaved={bookmarkedIds.includes(article.id)}
                    onOpen={onOpenArticle}
                    onToggleBookmark={onToggleBookmark}
                  />
                ))}
              </div>
            ) : mode === 'home' && !hasActiveFilters ? (
              <div className="space-y-10">
                {filteredArticles.length > 4 && visibleCount > 4 && (
                  <div>
                    <div className="flex items-center justify-between mb-3 px-1">
                      <span className="text-[11px] font-bold tracking-wider uppercase text-[#8F6321] dark:text-[#ECC983]">
                        {locale === 'fa' ? 'خبرهای بیشتر' : 'More news'}
                      </span>
                      <span className="text-xs text-[#5B5246] dark:text-[#A3ADBF] font-mono-tabular">
                        {formatNumber(Math.min(visibleCount, filteredArticles.length) - 4, locale)}
                      </span>
                    </div>
                    <div className="broadsheet-ledger">
                      {filteredArticles.slice(4, visibleCount).map((article, idx) => (
                        <MagazineHairlineRow
                          key={article.id}
                          article={article}
                          locale={locale}
                          index={idx + 4}
                          isSaved={bookmarkedIds.includes(article.id)}
                          onOpen={onOpenArticle}
                          onToggleBookmark={onToggleBookmark}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-7 sm:gap-8 lg:gap-9">
                {filteredArticles.slice(0, visibleCount).map((article, idx) =>
                  idx === 0 && filteredArticles.length >= 3 ? (
                    <MagazineWideFeatureCard
                      key={article.id}
                      article={article}
                      locale={locale}
                      index={idx}
                      className="md:col-span-2"
                      isSaved={bookmarkedIds.includes(article.id)}
                      onOpen={onOpenArticle}
                      onToggleBookmark={onToggleBookmark}
                    />
                  ) : (
                    <MagazineArticleCard
                      key={article.id}
                      article={article}
                      locale={locale}
                      index={idx}
                      isSaved={bookmarkedIds.includes(article.id)}
                      onOpen={onOpenArticle}
                      onToggleBookmark={onToggleBookmark}
                    />
                  ),
                )}
              </div>
            )}

            {filteredArticles.length > visibleCount && (
              <div className="mt-10 sm:mt-12 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + pageSize)}
                  className="btn-luxury-ink w-full sm:w-auto !px-7 text-xs sm:text-sm"
                >
                  <span>
                    {!feedComplete ? (fa ? 'نمایش خبرهای بیشتر' : 'Load more stories') : locale === 'fa'
                      ? `نمایش خبرهای بیشتر (${formatNumber(Math.min(visibleCount, filteredArticles.length), locale)} از ${formatNumber(filteredArticles.length, locale)})`
                      : `Load More Stories (${Math.min(visibleCount, filteredArticles.length)} of ${filteredArticles.length})`}
                  </span>
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* 4-Col Refined Side Rail */}
          <aside className={mode==='home'&&!hasActiveFilters&&(filteredArticles.length>0||quickDispatches.length>0)&&filteredArticles.length<=4?'lg:col-span-12 grid md:grid-cols-2 gap-6':'lg:col-span-4 space-y-6 sm:space-y-8'}>
            <div className="luxury-panel rounded-2xl overflow-hidden">
              <div className="h-[1px] w-full gold-hairline" />
              <div className="p-6 sm:p-7">
                <div className="flex items-center justify-between pb-4 mb-5 border-b-[0.75px] border-[#D9CEBC]/80 dark:border-[#D4A85B]/16">
                  <h3 className="font-editorial-display text-xl font-bold text-[#141210] dark:text-[#F6F2EA]">
                    {locale === 'fa' ? 'پربازدیدترین‌ها' : 'Most Read'}
                  </h3>
                  <span className="text-xs text-[#9A6B27] dark:text-[#E8C680]">
                    {locale === 'fa' ? '۳۰ روز اخیر' : 'Last 30 Days'}
                  </span>
                </div>

                <ol className="divide-y divide-[#D9CEBC]/65 dark:divide-[#D4A85B]/12">
                  {mostRead.length === 0 && <li className="text-sm text-[#5A5247] dark:text-[#A1AAB9]">{locale === 'fa' ? 'در ۳۰ روز اخیر خبری ثبت نشده است.' : 'No stories in the last 30 days.'}</li>}
                  {mostRead.map((item) => (
                    <li key={item.id} className="py-4 sm:py-5 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => onOpenArticle(item)}
                        className="group w-full text-start flex items-start gap-4 cursor-pointer"
                      >
                        <span
                          className="w-2 h-2 rounded-full bg-[#9A6B27] dark:bg-[#E8C680] mt-2 shrink-0 transition-transform duration-200 group-hover:scale-125"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p
                            className={`font-editorial-display text-[15px] font-bold text-[#141210] dark:text-[#F6F2EA] group-hover:text-[#9A6B27] dark:group-hover:text-[#E8C680] transition-colors mb-1.5 ${
                              locale === 'fa' ? 'leading-[1.52]' : 'leading-snug'
                            }`}
                          >
                            {item.title[locale]}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-[#5A5247] dark:text-[#A1AAB9]">
                            <span>{getRegionLabel(item.region, locale)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {locale === 'fa'
                                ? `${formatNumber(item.views, locale)} بازدید`
                                : `${formatNumber(item.views, locale)} views`}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {selectedCategory!=='short-news' && (!front||!quickDispatches.length) && regionalBriefs}

            <div
              className="relative overflow-hidden rounded-2xl p-7 sm:p-8 border-[0.75px] border-[#D4A85B]/42 bg-[#0E131E] text-[#F6F2EA] shadow-[0_28px_60px_-26px_rgba(0,0,0,0.72)]"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 85% 12%, rgba(212, 168, 91, 0.24), transparent 55%)',
              }}
            >
              <div className="absolute inset-3 rounded-xl border-[0.5px] border-[#D4A85B]/22 pointer-events-none" />
              <div className="relative z-10">
                <p className="text-xs font-bold text-[#F0D496] mb-2.5">
                  {locale === 'fa' ? 'میز شهروندخبرنگار جنوب کرمان' : 'Citizen Journalism Salon'}
                </p>
                <h4
                  className={`font-editorial-display text-2xl font-bold text-[#FDFBF7] mb-3.5 ${
                    locale === 'fa' ? 'leading-[1.45]' : 'leading-snug'
                  }`}
                >
                  {locale === 'fa'
                    ? 'از دل منطقه، برای آینده منطقه.'
                    : 'From the heart of the region, for its future.'}
                </h4>
                <p className="text-sm text-[#EDE6D8]/84 leading-[1.85] mb-7">
                  {locale === 'fa'
                    ? 'رویداد، مطالبه روستایی یا گزارش تصویری از ساردوئیه، جیرفت و شهرهای اطراف دارید؟ مستقیم به تحریریه بفرستید.'
                    : 'Share a field report, civic observation, or photograph from Sarduiyeh, Jiroft, and nearby towns directly with our editors.'}
                </p>
                <button
                  type="button"
                  onClick={onGoToSubmit}
                  className="btn-luxury-gold w-full sm:w-auto text-xs sm:text-[13px]"
                >
                  <span>{locale === 'fa' ? 'ارسال گزارش مردمی' : 'Submit a Field Report'}</span>
                  {locale === 'fa' ? (
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                  ) : (
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  )}
                </button>
              </div>
            </div>
          </aside>
        </div>
        </div>
      </section>
    </div>
  );
}
