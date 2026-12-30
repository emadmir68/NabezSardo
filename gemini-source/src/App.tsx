import { relevant } from './utils/relevant.mjs';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { decorateFeed } from './utils/editorialArt.mjs';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
const AboutView=lazy(()=>import('./components/AboutView').then(m=>({default:m.AboutView})));
const AdminLoginView=lazy(()=>import('./components/AdminLoginView').then(m=>({default:m.AdminLoginView})));
const AdminStudio=lazy(()=>import('./components/AdminStudio').then(m=>({default:m.AdminStudio})));
import { ArticleReader } from './components/ArticleReader';
const CitizenReportView=lazy(()=>import('./components/CitizenReportView').then(m=>({default:m.CitizenReportView})));
const ContactView=lazy(()=>import('./components/ContactView').then(m=>({default:m.ContactView})));
const EditorialPolicyView=lazy(()=>import('./components/EditorialPolicyView').then(m=>({default:m.EditorialPolicyView})));
const FollowUpView=lazy(()=>import('./components/FollowUpView').then(m=>({default:m.FollowUpView})));
import { Footer } from './components/Footer';
import { FrontPageEditorial } from './components/FrontPageEditorial';
import { LiveHero } from './components/LiveHero';
import { NotFoundView } from './components/NotFoundView';
const RegionsView=lazy(()=>import('./components/RegionsView').then(m=>({default:m.RegionsView})));
import { SearchModal } from './components/SearchModal';
const SearchPageView=lazy(()=>import('./components/SearchPageView').then(m=>({default:m.SearchPageView})));
import { TopBar } from './components/TopBar';
import {
  CATEGORIES,
  INITIAL_ARTICLES,
  REGIONS,
} from './data/initialData';
import {
  DEFAULT_MEDIA_ASSETS,
  DEFAULT_SITE_SETTINGS,
  approveCitizenFromApi,
  archiveCitizenFromApi,
  deleteArticleFromApi,
  deleteCitizenFromApi,
  deleteContactFromApi,
  fetchAdminAuthStatus,
  fetchAdminState,
  fetchFollowUps,
  requestStory,
  fetchLiveArticles,
  readFrontEdition,
  fetchPublicConfig,
  logoutAdmin,
  runNewsMonitorFromApi,
  submitCitizenReportToApi,
  submitContactToApi,
  syncArticleToApi,
  syncMediaToApi,
  syncSettingsToApi,
  toggleNewsMonitorFromApi,
  trackArticleView,
} from './services/api';
import type { MonitorSnapshot } from './services/api';
import type {
  ActiveView,
  Article,
  BreakingWireConfig,
  CategoryId,
  CitizenReport,
  ContactSubmission,
  FollowUpCase,
  Locale,
  MediaAsset,
  RegionId,
  SiteSettings,
  ThemeMode,
  ToastMessage,
} from './types/news';
import { checkEditorialPolicy } from './utils/editorialPolicy';
import { hasRealEditorialPhoto, isPlaceholderCoverUrl } from './utils/formatters';
import { selectHeroSlides } from './utils/heroSlides.mjs';
import { syncPageSeo } from './utils/seo';

const STORAGE_KEYS = {
  articles: 'nabzesardo_v4_articles',
  reports: 'nabzesardo_v4_citizen_reports',
  bookmarks: 'nabzesardo_v4_bookmarks',
  media: 'nabzesardo_v4_media',
  settings: 'nabzesardo_v4_settings',
  contacts: 'nabzesardo_v4_contacts',
  theme: 'nabzesardo_v4_theme',
  locale: 'nabzesardo_v4_locale',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface ParsedRoute {
  view: ActiveView;
  articleSlug?: string;
  category?: CategoryId | 'all';
  region?: RegionId | 'all';
  searchQuery?: string;
}

function decodePath(value:string){
  try{return decodeURIComponent(value)}catch{return ''}
}

function parseUrlPath(pathname: string, search: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if ((clean === '/' || clean === '/gemini') && params.get('studio') === '1') return { view: 'studio' };
  if ((clean === '/' || clean === '/gemini') && params.get('desks') === '1') return { view: 'desks' };
  if ((clean === '/' || clean === '/gemini') && params.get('regions') === '1') return { view: 'regions' };
  if (clean === '/' || clean === '/gemini') return { view: 'home' };
  if (clean === '/archive' || clean === '/all-news') return { view: 'archive' };
  if (clean === '/desks' || clean === '/categories') return { view: 'desks', category: 'all' };
  if (clean.startsWith('/category/')) {
    const slug = decodePath(clean.slice('/category/'.length)).toLowerCase();
    const aliasMap: Record<string, CategoryId> = {
      sardouiyeh: 'sarduiyeh',
      'city-village': 'politics',
      economy: 'agriculture',
      tourism: 'culture',
      kerman: 'social',
      roads: 'incidents',
    };
    const mapped = (aliasMap[slug] || slug) as CategoryId;
    if (CATEGORIES.some((c) => c.id === mapped)) return { view: 'desks', category: mapped };
    return { view: 'desks', category: 'all' };
  }
  if (clean === '/regions' || params.get('regions') === '1') return { view: 'regions', region: 'all' };
  if (clean.startsWith('/region/') || clean.startsWith('/local/')) {
    const slug = decodePath(clean.slice(clean.startsWith('/local/') ? '/local/'.length : '/region/'.length)).toLowerCase();
    const mappedReg = (slug === 'sardouiyeh' ? 'sarduiyeh' : slug) as RegionId;
    if (REGIONS.some((r) => r.id === mappedReg)) return { view: 'regions', region: mappedReg };
    return { view: 'regions', region: 'all' };
  }
  if (clean === '/search') {
    return { view: 'search', searchQuery: params.get('q') || '' };
  }
  if (clean === '/submit' || clean === '/send-news') return { view: 'submit' };
  if (clean === '/about') return { view: 'about' };
  if (clean === '/contact') return { view: 'contact' };
  if (clean === '/editorial-policy') return { view: 'editorial-policy' };
  if (clean === '/follow-up') return { view: 'follow-up' };
  if (clean === '/admin/login') return { view: 'admin-login' };
  if (clean === '/admin' || clean === '/studio') return { view: 'studio' };
  if (clean.startsWith('/news/') || clean.startsWith('/n/')) {
    const slug = decodePath(clean.slice(clean.startsWith('/n/') ? '/n/'.length : '/news/'.length));
    if (slug) return { view: 'home', articleSlug: slug };
  }
  return { view: 'not-found' };
}

function pushBrowserPath(path: string) {
  try {
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
  } catch {
    // Ignore history API errors inside restricted sandboxes
  }
}

function publicFeed(rows: Article[]) {
  return rows.filter(a => a.status === 'published' && checkEditorialPolicy([a.title.fa, a.deck.fa]).allowed);
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    loadJson<ThemeMode>(STORAGE_KEYS.theme, 'dark')
  );
  const [locale, setLocale] = useState<Locale>(() =>
    loadJson<Locale>(STORAGE_KEYS.locale, 'fa')
  );
  // Only the homepage can start from the Worker’s public edition. Never use
  // sample data, persisted summaries, or an authenticated newsroom snapshot.
  const [articles, setArticles] = useState<Article[]>(() => publicFeed(readFrontEdition()));
  const [feedState,setFeedState]=useState<'loading'|'ready'|'failed'>('loading');
  const [retryFeed,setRetryFeed]=useState(0);
  const [dataSource, setDataSource] = useState<'worker-d1' | 'fallback'>('fallback');
  const [citizenReports, setCitizenReports] = useState<CitizenReport[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>(() =>
    loadJson<MediaAsset[]>(STORAGE_KEYS.media, DEFAULT_MEDIA_ASSETS)
  );
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() =>
    loadJson<SiteSettings>(STORAGE_KEYS.settings, DEFAULT_SITE_SETTINGS)
  );
  const [contactMessages, setContactMessages] = useState<ContactSubmission[]>([]);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.bookmarks, [])
  );
  const [followups, setFollowups] = useState<FollowUpCase[]>([]);
  const [breakingWire, setBreakingWire] = useState<BreakingWireConfig | null>(null);
  const [correctionPrefill, setCorrectionPrefill] = useState<{ subject: string; message: string }>({
    subject: '',
    message: '',
  });

  // Admin auth token lives strictly in React memory (never persisted in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [monitorSnapshot, setMonitorSnapshot] = useState<MonitorSnapshot | null>(null);
  const [monitorBusy, setMonitorBusy] = useState(false);

  // Only check admin session when visiting Studio/Admin login routes so public readers avoid unnecessary auth probes.
  const wantsStudioAuth =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/admin' ||
      window.location.pathname === '/studio' ||
      window.location.pathname === '/admin/login' ||
      window.location.search.includes('studio=1'));
  const [adminAuthChecked, setAdminAuthChecked] = useState(false);

  const initialRoute = useMemo(
    () => parseUrlPath(window.location.pathname, window.location.search),
    []
  );
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);

  useEffect(() => {
    if (adminToken || adminAuthChecked) return;
    if (activeView !== 'studio' && activeView !== 'admin-login') return;
    let active = true;
    fetchAdminAuthStatus(null).then(async (status) => {
      if (!active) return;
      if (!status.authenticated) {setAdminAuthChecked(true);return;}
      const state = await fetchAdminState();
      if (!active) return;
      setAdminAuthChecked(true);
      if (!state) return;
      setDataSource('worker-d1');
      setAdminToken('signed-cookie-session');
      setCitizenReports(state.citizenReports);
      setContactMessages(state.contactMessages);
      setArticles(state.articles);
      if (state.monitor) setMonitorSnapshot(state.monitor);
      if (state.siteSettings) {
        setSiteSettings((prev) => ({ ...prev, ...state.siteSettings }));
      }
    });
    return () => { active = false; };
  }, [activeView, adminAuthChecked, adminToken, wantsStudioAuth]);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [storyFailed,setStoryFailed]=useState(false);
  const [storyAttempt,retryStory]=useState(0);
  const [detail,setDetail]=useState<Article|null>(null);
  const [pendingSlug, setPendingSlug] = useState<string | null>(initialRoute.articleSlug ?? null);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>(
    initialRoute.category ?? 'all'
  );
  const [selectedRegion, setSelectedRegion] = useState<RegionId | 'all'>(
    initialRoute.region ?? 'all'
  );
  const [searchPageQuery, setSearchPageQuery] = useState<string>(initialRoute.searchQuery ?? '');
  const [savedOnly, setSavedOnly] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}`;
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    // Failure messages carry recovery steps (e.g. sign in again); keep them readable.
    }, tone === 'warning' ? Math.min(15000, Math.max(6000, text.length * 70)) : 3400);
  }, []);

  // Public feed must not overwrite the authenticated newsroom snapshot.
  const isAdminRoute=activeView==='studio'||activeView==='admin-login';
  useEffect(() => {
    if(isAdminRoute)return;
    let active = true;
    let timer:number;
    let pending:AbortController | undefined;
    const refresh = async (initial=false) => {
      if (!active || pending) return;
      const controller = new AbortController();
      pending = controller;
      const deadline = window.setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetchLiveArticles({summary:true, signal:controller.signal});
        if (!active || (!initial && window.location.pathname !== '/')) return;
        if (!res) {
          if (initial) setFeedState('failed');
          return;
        }
        const cleanFeed = publicFeed(res.articles);
        setArticles(prev => {
          const full = new Map(prev.filter(a => !a._summaryOnly).map(a => [a.id,a]));
          return cleanFeed.map(a => {
            const old = full.get(a.id);
            return old && old.updatedAt === a.updatedAt ? {...a,body:old.body,_summaryOnly:false} : a;
          });
        });
        setDataSource('worker-d1');
        setFeedState('ready');
      } finally {
        window.clearTimeout(deadline);
        pending = undefined;
      }
    };
    void refresh(true);
    const onReconnect = () => {
      if (document.visibilityState==='visible' && window.location.pathname==='/') void refresh();
    };
    window.addEventListener('online',onReconnect);
    const schedule=()=>{
      if(!active)return;
      timer=window.setTimeout(async()=>{
        if(document.visibilityState==='visible' && window.location.pathname==='/') await refresh();
        schedule();
      },60000);
    };
    schedule();
    fetchPublicConfig().then((cfg) => {
      if (!active || !cfg) return;
      if (cfg.breaking) setBreakingWire(cfg.breaking);
      if (cfg.siteSettings) {
        setSiteSettings((prev) => ({ ...prev, ...cfg.siteSettings }));
      }
    });
    return () => {
      active = false;
      pending?.abort();
      window.removeEventListener('online',onReconnect);
      window.clearTimeout(timer);
    };
  }, [isAdminRoute,retryFeed]);

  useEffect(()=>{if(activeView!=='follow-up')return;let active=true;fetchFollowUps().then(rows=>{if(active)setFollowups(rows);});return()=>{active=false;};},[activeView]);

  // Resolve deep-linked /news/:slug or /n/:shortCode once articles are loaded
  // Opening one article must not depend on loading the full archive.
  useEffect(()=>{
    if(!pendingSlug)return;
    const request=new AbortController();
    setStoryFailed(false);
    requestStory(pendingSlug,request.signal).then(result=>{
      if(request.signal.aborted)return;
      if(!result){setStoryFailed(true);return}
      setPendingSlug(null);
      if(result==='missing'||!publicFeed([result]).length){
        setSelectedArticleId(null);setActiveView('not-found');return;
      }
      setDetail(result);
      setSelectedArticleId(result.id);
      setArticles(prev=>prev.map(row=>row.id===result.id?{...result,views:Math.max(row.views,result.views)}:row));
      trackArticleView(result.slug);
    });
    return ()=>request.abort();
  },[pendingSlug,storyAttempt]);

  useEffect(()=>{
    const back=()=>{
      const parsed=parseUrlPath(location.pathname,location.search);
      setSelectedArticleId(null);
      setPendingSlug(parsed.articleSlug??null);
      setActiveView(parsed.view);
      setSelectedCategory(parsed.category??'all');
      setSelectedRegion(parsed.region??'all');
      setSearchPageQuery(parsed.searchQuery??'');
      setSavedOnly(false);
    };
    window.addEventListener('popstate',back);
    return ()=>window.removeEventListener('popstate',back);
  },[]);

  useEffect(()=>{
    if(!storyFailed||!pendingSlug)return;
    const retry=()=>retryStory(n=>n+1);
    window.addEventListener('online',retry);
    return ()=>window.removeEventListener('online',retry);
  },[pendingSlug,storyFailed]);

  // Sync dark/light class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
  }, [theme]);

  // Sync RTL/LTR & lang attribute on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === 'fa' ? 'rtl' : 'ltr';
    window.localStorage.setItem(STORAGE_KEYS.locale, JSON.stringify(locale));
  }, [locale]);

  // Never retain authenticated drafts or private inbox data in browser storage.
  useEffect(()=>{try{[STORAGE_KEYS.articles,STORAGE_KEYS.reports,STORAGE_KEYS.contacts].forEach(k=>window.localStorage.removeItem(k));}catch{}},[]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.media, JSON.stringify(mediaAssets));
  }, [mediaAssets]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(siteSettings));
  }, [siteSettings]);


  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarkedIds));
  }, [bookmarkedIds]);

  // Global Cmd/Ctrl + K search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const publishedArticles = useMemo<Article[]>(
    () => decorateFeed(
      articles
        .filter((a) => a.status === 'published')
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())),
    [articles]
  );

  const heroSlides = useMemo<Article[]>(
    () => selectHeroSlides(publishedArticles, (a: Article) => hasRealEditorialPhoto(a) || a.gallery?.some(url => !isPlaceholderCoverUrl(url))),
    [publishedArticles]
  );

  const breakingArticles = useMemo(() => {
    if (!siteSettings.showBreakingWire) return [];
    const now = Date.now();
    return publishedArticles.filter((a) => {
      const stamp = Date.parse(a.publishedAt);
      return a.isBreaking && Number.isFinite(stamp) && stamp <= now + 300000 && now - stamp <= 72 * 3600000;
    });
  }, [publishedArticles, siteSettings.showBreakingWire]);

  const activeArticle = useMemo(
    () => {
      const row=articles.find(a=>a.id===selectedArticleId);
      return row&&!row._summaryOnly?row:detail?.id===selectedArticleId?detail:row??null;
    },[articles,selectedArticleId,detail]
  );

  // Sync dynamic SEO meta tags, Canonical URL, Open Graph, and Schema.org NewsArticle JSON-LD
  useEffect(() => {
    syncPageSeo({
      activeView: activeView === 'studio' && !adminToken ? 'admin-login' : activeView,
      activeArticle,
      selectedCategory,
      selectedRegion,
      locale,
      settings: siteSettings,
    });
  }, [activeView, activeArticle, selectedCategory, selectedRegion, locale, siteSettings, adminToken]);

  const relatedArticles = useMemo(() => activeArticle
    ? relevant(publishedArticles,activeArticle,locale) : [], [activeArticle,publishedArticles,locale]);

  const pendingReportsCount = useMemo(
    () => citizenReports.filter((r) => r.status === 'pending').length,
    [citizenReports]
  );

  const handleOpenArticle = (article: Article) => {
    setSelectedArticleId(article.id);
    setArticles((prev) =>
      prev.map((a) => (a.id === article.id ? { ...a, views: a.views + 1 } : a))
    );
    setStoryFailed(false);
    setPendingSlug(article._summaryOnly?(article.shortCode||article.slug||article.id):null);
    if(!article._summaryOnly)trackArticleView(article.slug);
    pushBrowserPath(`/news/${encodeURIComponent(article.slug)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (view: ActiveView) => {
    setSelectedArticleId(null);setPendingSlug(null);
    if(view==='home'||view==='archive'){setSelectedCategory('all');setSelectedRegion('all')}
    if (view !== 'archive') setSavedOnly(false);

    if (view === 'studio' && adminToken) {void refreshStudio();}
    if (view === 'studio' && !adminToken) {
      setActiveView('admin-login');
      pushBrowserPath('/admin/login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setActiveView(view);
    const pathMap: Record<ActiveView, string> = {
      home: '/',
      desks: selectedCategory !== 'all' ? `/category/${selectedCategory}` : '/?desks=1',
      regions: selectedRegion !== 'all' ? `/local/${selectedRegion}` : '/?regions=1',
      archive: '/all-news',
      search: '/search',
      submit: '/send-news',
      about: '/about',
      contact: '/contact',
      'editorial-policy': '/editorial-policy',
      'follow-up': '/follow-up',
      'admin-login': '/admin/login',
      studio: '/?studio=1',
      'not-found': '/404',
    };
    pushBrowserPath(pathMap[view]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleBookmark = (id: string) => {
    setBookmarkedIds((prev) => {
      const exists = prev.includes(id);
      pushToast(
        exists
          ? locale === 'fa'
            ? 'خبر از فهرست نشان‌شده‌ها حذف شد.'
            : 'Removed from saved stories.'
          : locale === 'fa'
            ? 'خبر به فهرست نشان‌شده‌ها اضافه شد.'
            : 'Saved to your reading list.',
        'info'
      );
      return exists ? prev.filter((item) => item !== id) : [id, ...prev];
    });
  };

  const handleSubmitCitizenReport = async (reportData: Omit<CitizenReport, 'id' | 'submittedAt' | 'status'>) => {
    const newReport: CitizenReport = {
      ...reportData,
      id: `cit-${Date.now()}`,
      submittedAt: new Date().toISOString(),
      status: 'pending',
    };
    const result = await submitCitizenReportToApi(newReport);
    if (!result.ok) { pushToast(result.error || 'خبر مردمی ذخیره نشد.', 'warning'); return false; }
    setCitizenReports((prev) => [newReport, ...prev]);
    pushToast('خبر مردمی در سامانه تحریریه ثبت شد.', 'success');
    return true;
  };

  const handleSaveArticle = async (article: Article, isNew: boolean) => {
    const result = await syncArticleToApi(article, isNew, adminToken);
    if (!result.ok) { pushToast(result.error || 'ذخیره خبر انجام نشد.', 'warning'); return false; }
    const state = await fetchAdminState();
    if (state) { setArticles(state.articles); setCitizenReports(state.citizenReports); }
    else {
      const live = await fetchLiveArticles();
      if (live) setArticles(live.articles);
    }
    pushToast(article.status==='draft' ? 'پیش‌نویس ذخیره شد.' : isNew ? 'خبر در سامانه اصلی ثبت شد.' : 'تغییرات خبر در سامانه اصلی ذخیره شد.', 'success');
    return true;
  };

  const handleDeleteArticle = async (id: string) => {
    const result = await deleteArticleFromApi(id, adminToken);
    if (!result.ok) { pushToast(result.error || 'حذف خبر انجام نشد.', 'warning'); return; }
    setArticles((prev) => prev.filter((a) => a.id !== id));
    if (selectedArticleId === id) {setSelectedArticleId(null);setPendingSlug(null);}
    pushToast('خبر از سامانه اصلی حذف شد.', 'success');
  };

  const handleApproveCitizenReport = async (report: CitizenReport) => {
    const policy = checkEditorialPolicy([report.title, report.description]);
    if (!policy.allowed) { pushToast(policy.message?.[locale] || 'این محتوا مطابق منشور تحریریه قابل انتشار نیست.', 'warning'); return; }
    const result = await approveCitizenFromApi(report.id, adminToken);
    if (!result.ok) { pushToast(result.error || 'تأیید خبر مردمی انجام نشد.', 'warning'); return; }
    const live = await fetchLiveArticles();
    if (live) setArticles(live.articles);
    const state = await fetchAdminState();
    if (state) setCitizenReports(state.citizenReports);
    pushToast('خبر مردمی در سامانه اصلی تأیید و منتشر شد.', 'success');
  };

  const handleArchiveCitizenReport = async (id: string) => {
    const result = await archiveCitizenFromApi(id, adminToken);
    if (!result.ok) { pushToast(result.error || 'بایگانی خبر مردمی انجام نشد.', 'warning'); return; }
    setCitizenReports((prev) => prev.map((r) => r.id === id ? { ...r, status: 'archived' } : r));
    pushToast('گزارش در سامانه اصلی بایگانی شد.', 'info');
  };

  const handleDeleteCitizenReport = async (id: string) => {
    const result = await deleteCitizenFromApi(id, adminToken);
    if (!result.ok) { pushToast(result.error || 'حذف گزارش مردمی انجام نشد.', 'warning'); return; }
    setCitizenReports((prev) => prev.filter((r) => r.id !== id));
    pushToast('گزارش مردمی حذف شد.', 'info');
  };

  const handleDeleteContactMessage = async (id: string) => {
    const result = await deleteContactFromApi(id, adminToken);
    if (!result.ok) { pushToast(result.error || 'حذف پیام انجام نشد.', 'warning'); return; }
    setContactMessages((prev) => prev.filter((m) => m.id !== id));
    pushToast('پیام حذف شد.', 'info');
  };

  const handleAddMediaAsset = async (asset: MediaAsset) => {
    const result = await syncMediaToApi(asset, adminToken);
    if (!result.ok) {
      pushToast(result.error || 'آپلود تصویر انجام نشد.', 'warning');
      return;
    }
    const storedAsset: MediaAsset = { ...asset, url: result.url || asset.url };
    setMediaAssets((prev) => [storedAsset, ...prev]);
    pushToast('فایل رسانه با موفقیت در کتابخانه ذخیره شد.', 'success');
  };

  const handleDeleteMediaAsset = (id: string) => {
    setMediaAssets((prev) => prev.filter((item) => item.id !== id));
    pushToast('فایل از فهرست رسانه حذف شد.', 'info');
  };

  const handleSaveSiteSettings = async (nextSettings: SiteSettings) => {
    const result = await syncSettingsToApi(nextSettings, adminToken);
    if (!result.ok) {
      pushToast(result.error || 'ذخیره تنظیمات سایت انجام نشد.', 'warning');
      return;
    }
    setSiteSettings(nextSettings);
    if (result.monitor) setMonitorSnapshot(result.monitor);
    pushToast('تنظیمات عمومی سایت و پایش در سرور کلودفلر ذخیره شد.', 'success');
  };

  const refreshStudio = async () => {
    const state=await fetchAdminState();
    if(!state){pushToast(locale==='fa'?'دریافت اطلاعات مدیریت ناموفق بود.':'Unable to refresh admin data.','warning');return;}
    setArticles(state.articles);setCitizenReports(state.citizenReports);setContactMessages(state.contactMessages);if(state.monitor)setMonitorSnapshot(state.monitor);if(state.siteSettings)setSiteSettings(prev=>({...prev,...state.siteSettings}));
  };
  const handleRunMonitor = async () => {
    setMonitorBusy(true);
    try {
      const res = await runNewsMonitorFromApi(adminToken);
      if (!res.ok) {
        pushToast(res.error || 'اجرای رصد انجام نشد.', 'warning');
        return;
      }
      if (res.monitor) setMonitorSnapshot(res.monitor);
      const runRes = res.result || {};
      if (runRes.ok === false && runRes.reason === 'disabled') {
        pushToast('رصد هوشمند در وضعیت توقف است؛ ابتدا آن را فعال کنید.', 'warning');
        return;
      }
      const state = await fetchAdminState();
      if (state) {
        setArticles(state.articles);
        if (state.monitor) setMonitorSnapshot(state.monitor);
      }
      pushToast(`چرخه رصد: ${runRes.discovered || 0} دریافتی، ${runRes.queued || 0} پذیرفته‌شده، ${runRes.filtered || 0} ردشده${Number(runRes.errors||0)>0?'، '+runRes.errors+' خطای دریافت':''}.`, runRes.ok===false||Number(runRes.errors||0)>0?'warning':'success');
    } finally {
      setMonitorBusy(false);
    }
  };

  const handleToggleMonitor = async () => {
    const next = !(monitorSnapshot?.settings?.enabled !== false);
    const res = await toggleNewsMonitorFromApi(next, adminToken);
    if (!res.ok) {
      pushToast(res.error || 'تغییر وضعیت رصد انجام نشد.', 'warning');
      return;
    }
    if (res.monitor) setMonitorSnapshot(res.monitor);
    setSiteSettings((prev) => ({ ...prev, monitoringEnabled: next }));
    pushToast(next ? 'سامانه رصد هوشمند فعال شد.' : 'سامانه رصد هوشمند متوقف شد.', 'info');
  };

  const handleSubmitContact = async (payload: Omit<ContactSubmission, 'id' | 'createdAt'>) => {
    const submission: ContactSubmission = { ...payload, id: `msg-${Date.now()}`, createdAt: new Date().toISOString() };
    const result = await submitContactToApi(submission);
    if (!result.ok) { pushToast(result.error || 'پیام ارسال نشد.', 'warning'); return false; }
    setContactMessages((prev) => [submission, ...prev]);
    pushToast('پیام در سامانه اصلی ثبت شد.', 'success');
    return true;
  };

  const handleAdminLogout = async () => {
    await logoutAdmin(adminToken);
    setAdminToken(null);setAdminAuthChecked(false);setMonitorSnapshot(null);setCitizenReports([]);setContactMessages([]);setArticles([]);
    setActiveView('home');
    pushBrowserPath('/');
    pushToast(
      locale === 'fa' ? 'با موفقیت از پنل مدیریت خارج شدید.' : 'Signed out of Editorial Studio.',
      'info'
    );
  };

  const handleExportJson = () => {
    // Production-grade full backup comes from the authenticated D1-backed newsroom.
    // Never present a browser-side snapshot as a complete database backup.
    if (!adminToken) {
      pushToast(locale === 'fa' ? 'برای دریافت بکاپ ابتدا وارد مدیریت شوید.' : 'Sign in to download a backup.', 'warning');
      return;
    }
    window.location.assign('/admin/backup/download');
  };

  const handleResetDefaults = () => {
    pushToast('بازنشانی داده‌های نمونه در نسخه متصل به D1 غیرفعال است.', 'warning');
  };

  const effectiveView: ActiveView =
    activeView === 'studio' && !adminToken ? 'admin-login' : activeView;

  const adminSurface=!activeArticle&&(effectiveView==='studio'||effectiveView==='admin-login');
  return (
    <div className={`min-h-screen flex flex-col ${adminSurface?'ca-app bg-[#edf2f7] text-[#172333] dark:bg-[#0a111d] dark:text-[#f3f6fb]':activeView==='home'&&!activeArticle?'pg-site aurum':'pg-site'}`}>
      {!adminSurface&&<TopBar
        latestArticles={publishedArticles}
        onOpenArticle={handleOpenArticle}
        activeView={effectiveView}
        onNavigate={handleNavigate}
        locale={locale}
        onToggleLocale={() => setLocale((l) => (l === 'fa' ? 'en' : 'fa'))}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenSearch={() => setSearchOpen(true)}
        bookmarkCount={bookmarkedIds.length}
        pendingReportsCount={pendingReportsCount}
        onOpenSavedArchive={() => {
          setSelectedArticleId(null);setPendingSlug(null);
          setActiveView('archive');
          setSelectedCategory('all');setSelectedRegion('all');
          setSavedOnly(true);
          pushBrowserPath('/all-news');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />}

      <main className="flex-1 w-full"><Suspense fallback={<div role="status" className="p-8 text-center">{locale==="fa"?"در حال بارگذاری…":"Loading…"}</div>}>
        {pendingSlug&&<div role="status" className="edition-retry" aria-busy={!storyFailed}>
          {storyFailed?<><span>{locale==='fa'?'متن کامل خبر دریافت نشد.':'Full story unavailable.'}</span>
            <button type="button" data-retry-story onClick={()=>{setStoryFailed(false);retryStory(n=>n+1)}}>{locale==='fa'?'دریافت دوبارهٔ خبر':'Retry story'}</button></>
          :<span>{locale==='fa'?'در حال دریافت متن کامل خبر…':'Loading the full story…'}</span>}
        </div>}
        {pendingSlug&&!activeArticle?null:activeArticle ? (
          <ArticleReader
            article={activeArticle}
            relatedArticles={relatedArticles}
            locale={locale}
            isBookmarked={bookmarkedIds.includes(activeArticle.id)}
            onToggleBookmark={handleToggleBookmark}
            onClose={() => {
              handleNavigate('home');
            }}
            onSelectRelated={handleOpenArticle}
            onReportCorrection={(art) => {
              const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nabzesardo.ir';
              const link = `${origin}/news/${encodeURIComponent(art.slug)}`;
              setCorrectionPrefill({
                subject: locale === 'fa' ? `درخواست اصلاح خبر: ${art.title.fa}` : `Correction request: ${art.title.en}`,
                message:
                  locale === 'fa'
                    ? `لینک خبر: ${link}\n\nشرح خطا یا اصلاحیه موردنظر:\n`
                    : `Article URL: ${link}\n\nRequested correction details:\n`,
              });
              setSelectedArticleId(null);setPendingSlug(null);
              setActiveView('contact');
              pushBrowserPath('/contact');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onNotify={(msg) => pushToast(msg, 'success')}
          />
        ) : effectiveView === 'regions' ? (
          <RegionsView
            articles={publishedArticles}
            locale={locale}
            selectedRegion={selectedRegion}
            onSelectRegion={(reg) => {
              setSelectedRegion(reg);
              pushBrowserPath(reg === 'all' ? '/?regions=1' : `/local/${reg}`);
            }}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenArticle={handleOpenArticle}
          />
        ) : effectiveView === 'search' ? (
          <SearchPageView
            articles={publishedArticles}
            locale={locale}
            initialQuery={searchPageQuery}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenArticle={handleOpenArticle}
          />
        ) : effectiveView === 'submit' ? (
          <CitizenReportView
            locale={locale}
            onSubmitReport={handleSubmitCitizenReport}
            onGoToStudio={() => handleNavigate('studio')}
          />
        ) : effectiveView === 'about' ? (
          <AboutView locale={locale} settings={siteSettings} onNavigate={handleNavigate} />
        ) : effectiveView === 'editorial-policy' ? (
          <EditorialPolicyView locale={locale} onNavigate={handleNavigate} />
        ) : effectiveView === 'follow-up' ? (
          <FollowUpView followups={followups} locale={locale} onNavigate={handleNavigate} />
        ) : effectiveView === 'contact' ? (
          <ContactView
            locale={locale}
            settings={siteSettings}
            prefilledSubject={correctionPrefill.subject}
            prefilledMessage={correctionPrefill.message}
            onSubmitContact={handleSubmitContact}
          />
        ) : effectiveView === 'admin-login' && activeView==='studio' && !adminAuthChecked ? (
          <div role="status" className="p-10 text-center">{locale==='fa'?'در حال بررسی نشست تحریریه…':'Checking newsroom session…'}</div>
        ) : effectiveView === 'admin-login' ? (
          <AdminLoginView
            locale={locale}
            onAuthenticated={(token) => {
              setAdminToken(token);
              setActiveView('studio');
              pushBrowserPath('/?studio=1');
              pushToast(
                locale === 'fa' ? 'به داشبورد تحریریه خوش آمدید.' : 'Welcome to Editorial Studio.',
                'success'
              );
            }}
            onCancel={() => handleNavigate('home')}
          />
        ) : effectiveView === 'studio' ? (
          <AdminStudio
            articles={articles}
            citizenReports={citizenReports}
            mediaAssets={mediaAssets}
            siteSettings={siteSettings}
            contactMessages={contactMessages}
            monitorSnapshot={monitorSnapshot}
            monitorBusy={monitorBusy}
            dataSource={dataSource}
            locale={locale}
            theme={theme}
            onToggleTheme={()=>setTheme(t=>t==='dark'?'light':'dark')}
            onRefresh={refreshStudio}
            onSaveArticle={handleSaveArticle}
            onDeleteArticle={handleDeleteArticle}
            onApproveCitizenReport={handleApproveCitizenReport}
            onArchiveCitizenReport={handleArchiveCitizenReport}
            onDeleteCitizenReport={handleDeleteCitizenReport}
            onDeleteContactMessage={handleDeleteContactMessage}
            onAddMediaAsset={handleAddMediaAsset}
            onDeleteMediaAsset={handleDeleteMediaAsset}
            onSaveSiteSettings={handleSaveSiteSettings}
            onRunMonitor={handleRunMonitor}
            onToggleMonitor={handleToggleMonitor}
            onPreviewArticle={handleOpenArticle}
            onExportJson={handleExportJson}
            onResetDefaults={handleResetDefaults}
            onLogout={handleAdminLogout}
            onNotify={pushToast}
          />
        ) : effectiveView === 'not-found' ? (
          <NotFoundView
            locale={locale}
            attemptedPath={window.location.pathname}
            onNavigate={handleNavigate}
          />
        ) : ['home','archive','desks'].includes(effectiveView) && !publishedArticles.length && feedState!=='ready' ? (
          <section className="edition-wait" role="status" aria-busy={feedState==='loading'}>
            {feedState==='loading' ? <p>{locale==='fa'?'در حال دریافت خبرها…':'Loading headlines…'}</p> :
              <>
                <p>{locale==='fa'?'دریافت خبرها ممکن نشد.':'Could not load the news.'}</p>
                <button type="button" onClick={()=>{setFeedState('loading');setRetryFeed(i=>i+1)}}>
                  {locale==='fa'?'تلاش دوباره':'Try again'}
                </button>
              </>}
          </section>
        ) : (
          <>
            {feedState==='failed' && publishedArticles.length>0 && (
              <div role="status" className="edition-retry">
                <span>{locale==='fa'?'فقط بخشی از خبرها بارگیری شد.':'Only some headlines loaded.'}</span>
                <button type="button" onClick={()=>{setFeedState('loading');setRetryFeed(i=>i+1)}}>
                  {locale==='fa'?'تلاش دوباره':'Retry'}
                </button>
              </div>
            )}
            <FrontPageEditorial
              feedComplete={feedState==='ready'}
              lead={effectiveView === 'home' && (
                <LiveHero
                  slides={heroSlides}
                  breakingArticles={breakingArticles}
                  breakingWire={breakingWire}
                  locale={locale}
                  bookmarkedIds={bookmarkedIds}
                  onOpenArticle={handleOpenArticle}
                  onToggleBookmark={handleToggleBookmark}
                />
              )}
              articles={publishedArticles}
              leadId={heroSlides[0]?.id}
              locale={locale}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                if (effectiveView === 'desks') {
                  pushBrowserPath(cat === 'all' ? '/desks' : `/category/${cat}`);
                }
              }}
              selectedRegion={selectedRegion}
              onSelectRegion={setSelectedRegion}
              savedOnly={savedOnly}
              onToggleSavedOnly={() => setSavedOnly((v) => !v)}
              bookmarkedIds={bookmarkedIds}
              onToggleBookmark={handleToggleBookmark}
              onOpenArticle={handleOpenArticle}
              onGoToSubmit={() => handleNavigate('submit')}
              mode={effectiveView === 'desks' || effectiveView === 'archive' ? effectiveView : 'home'}
            />
          </>
        )}
      </Suspense></main>

      {!adminSurface&&<Footer
        locale={locale}
        onNavigate={handleNavigate}
        onSelectCategory={(cat) => {
          setSelectedArticleId(null);setPendingSlug(null);
          setSelectedCategory(cat);
          setActiveView('desks');
          pushBrowserPath(`/category/${cat}`);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSelectRegion={(reg) => {
          setSelectedArticleId(null);setPendingSlug(null);
          setSelectedRegion(reg);
          setActiveView('regions');
          pushBrowserPath(`/region/${reg}`);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />}

      <SearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        articles={publishedArticles}
        locale={locale}
        onSelectArticle={handleOpenArticle}
        onSelectCategory={(cat) => {
          setSelectedArticleId(null);setPendingSlug(null);
          setSelectedCategory(cat);
          setActiveView('desks');
          pushBrowserPath(`/category/${cat}`);
        }}
      />

      {/* Accessible Completion Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 start-6 z-50 max-w-sm px-4 py-3 rounded-xl border-[0.5px] border-[#D9CEBC] dark:border-[#D4A85B]/30 bg-[#141210] text-[#F6F2EA] dark:bg-[#F6F2EA] dark:text-[#141210] text-xs sm:text-sm font-medium shadow-2xl"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
