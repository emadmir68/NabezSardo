// Nabz Sardo "Vision Glass 2027" — server-rendered public pages.
// Spatial glass on a living colour field: layered frosted panels, floating cards, a luminous masthead.
// renderLuxe() returns {status, html} for a recognised public route, or null to let the caller fall through.
// Pure: no bindings, no I/O. Used by the production Worker (PUBLIC_PRESENTATION != "gemini") and the preview.
import {
  CATEGORIES, REGIONS, REGION_BY_SLUG, REGION_BY_ID, categoryForSlug, categoryOf, fa, esc, parseDate,
  persianDate, persianWeekdayDate, relativeTime, photoOf, hashOf, storyUrl, normalizeForSearch, clip,
  readableParagraphs, sortByDate, findArticle, faDigits
} from './data.mjs';
import { MOTIF_SPRITE, LOGO_MARK, MOTIFS, PULSE_LINE } from './art.mjs';

// Display typography for headlines and decks: Persian digits and no space after a time colon (9:30).
const fixColon = s => String(s || '').replace(/(\d)\s*:\s+(?=\d)/g, '$1:');
const T = s => faDigits(fixColon(s));

export const LUXE_VERSION = 'vision-glass-2027-01';
const SITE = 'https://nabzesardo.ir';
const NAV = [
  { href: '/', label: 'صفحه نخست', key: 'home' },
  { href: '/category/sardouiyeh', label: 'ساردوئیه', key: 'cat:sarduiyeh' },
  { href: '/category/social', label: 'اجتماعی', key: 'cat:social' },
  { href: '/category/incidents', label: 'حوادث', key: 'cat:incidents' },
  { href: '/category/weather', label: 'آب‌وهوا', key: 'cat:weather' },
  { href: '/category/politics', label: 'سیاسی', key: 'cat:politics' },
  { href: '/category/culture', label: 'فرهنگی', key: 'cat:culture' },
  { href: '/category/agriculture', label: 'کشاورزی', key: 'cat:agriculture' },
  { href: '/category/sports', label: 'ورزش', key: 'cat:sports' },
  { href: '/category/short-news', label: 'خبر کوتاه', key: 'cat:short-news' },
  { href: '/all-news', label: 'آرشیو', key: 'all' }
];
const FONTS = ['vazirmatn-var.woff2'];

function assetUrl(ctx, p) { return '/assets/luxe/' + p + '?v=' + encodeURIComponent(ctx.version || LUXE_VERSION); }
const gvars = g => `--g1:${g[0]};--g2:${g[1]};--g3:${g[2]}`;
const deskVars = c => `--c:${c.color};${gvars(c.g)}`;
const cssUrl = u => `url(&quot;${esc(String(u).replace(/["\\\n\r]/g, ''))}&quot;)`;

/* ---------- time ---------- */
const TEHRAN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
const TEHRAN_CLOCK = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false });
const TEHRAN_SHORT = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' });
// Clock time for today's items, otherwise "دیروز" or the short Persian date.
function stamp(d, now) {
  if (!d) return '';
  const day = TEHRAN_DAY.format(d), today = TEHRAN_DAY.format(now);
  if (day === today) return TEHRAN_CLOCK.format(d);
  const y = TEHRAN_DAY.format(new Date(now.getTime() - 86400000));
  if (day === y) return 'دیروز';
  return TEHRAN_SHORT.format(d);
}
function timeTag(d, now, mode = 'rel') {
  if (!d) return '';
  const text = mode === 'stamp' ? stamp(d, now) : relativeTime(d, now);
  return `<time datetime="${esc(d.toISOString())}" title="${esc(persianDate(d, true))}">${esc(text)}</time>`;
}

/* ---------- visual atoms ---------- */
// Upload URLs a host found to be empty (e.g. 1 KB solid-black covers) never become photos.
function photo(a, ctx) {
  const src = photoOf(a);
  return src && !(ctx.blank && ctx.blank.has(src)) ? src : '';
}
function placeOf(a) {
  const reg = REGION_BY_ID.get(a.region);
  return a.locationLabel || (reg ? reg.name : '');
}

// The designed glass cover: the desk's three-colour light field, two floating glass lenses, a fine
// abstract line motif and the dateline (place) set large. Every story gets its own composition.
function cover(a, ctx, size) {
  const c = categoryOf(a);
  const h = hashOf(a.id || fa(a.title));
  const place = placeOf(a);
  const motif = size === 'banner' || size === 'lead' ? c.motif : (h >>> 5) % 3 === 0 ? c.motif : MOTIFS[(h >>> 9) % MOTIFS.length];
  const style = `${gvars(c.g)};--gx:${12 + ((h >>> 11) % 60)}%;--gy:${8 + ((h >>> 3) % 40)}%;--ox:${8 + ((h >>> 17) % 55)}%;--oy:${-18 + ((h >>> 21) % 30)}%;--os:${(0.86 + ((h >>> 7) % 5) * 0.07).toFixed(2)};--rot:${-20 + ((h >>> 13) % 16)}deg`;
  const vb = size === 'thumb' ? '300 40 300 200' : size === 'card' ? '160 20 440 293' : '0 0 600 400';
  const word = size === 'thumb' ? '' : `<span class="nz-cover__word" aria-hidden="true">${esc(place || c.name)}</span>`;
  const desk = size === 'thumb' ? '' : `<span class="nz-cover__desk" aria-hidden="true">${esc(c.name)}</span>`;
  return `<div class="nz-cover nz-cover--${size}" style="${style}" data-motif="${motif}"><i class="nz-cover__lens"></i><i class="nz-cover__lens nz-cover__lens--2"></i><svg class="nz-cover__art" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><use href="#nz-${motif}" width="600" height="400"/></svg>${desk}${word}</div>`;
}

const MIN_W = { lead: 560, wide: 420, card: 300, feature: 460, thumb: 110, banner: 720 };
function figure(a, ctx, size = 'card', { eager = false } = {}) {
  const src = photo(a, ctx);
  const sizes = size === 'lead' || size === 'banner' ? '(min-width: 1100px) 860px, 100vw' : size === 'thumb' ? '128px' : size === 'feature' ? '(min-width: 1100px) 640px, 100vw' : '(min-width: 1100px) 400px, (min-width: 700px) 45vw, 100vw';
  if (!src) return `<div class="nz-fig nz-fig--${size} nz-fig--designed">${cover(a, ctx, size)}</div>`;
  // The designed cover waits underneath: it shows if the photo fails, is blank, or is too small for the slot.
  return `<div class="nz-fig nz-fig--${size} nz-fig--photo">${cover(a, ctx, size)}<img src="${esc(src)}" alt="${esc(fa(a.title))}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" sizes="${sizes}" data-guard data-min="${MIN_W[size] || 200}" onerror="this.parentNode.classList.add('nz-fig--designed');this.remove()"></div>`;
}

function kicker(a, { place = true } = {}) {
  const c = categoryOf(a);
  const loc = place ? placeOf(a) : '';
  return `<span class="nz-kicker" style="${deskVars(c)}"><b>${esc(c.name)}</b>${loc ? `<span>${esc(loc)}</span>` : ''}</span>`;
}

function deckOf(a, n) {
  const t = fa(a.title), d = fa(a.deck);
  if (!d || normalizeForSearch(d) === normalizeForSearch(t)) return '';
  return clip(d, n);
}

/* ---------- story components ---------- */
function storyLead(a, ctx, { eager = true } = {}) {
  const d = parseDate(a.publishedAt);
  const deck = deckOf(a, 220);
  const src = photo(a, ctx);
  const c = categoryOf(a);
  const text = `${kicker(a)}<h2 class="nz-lead__title">${esc(T(fa(a.title)))}</h2>${deck ? `<p class="nz-lead__deck">${esc(T(deck))}</p>` : ''}<div class="nz-meta">${timeTag(d, ctx.now)}${a.isBreaking ? '<span class="nz-flag">فوری</span>' : ''}<span class="nz-lead__go" aria-hidden="true">ادامه خبر${ARROW}</span></div>`;
  // The lead's light: a blurred, saturated copy of its photo (or its desk colours) glows behind the card.
  const ambient = src ? `<div class="nz-lead__ambient" style="background-image:${cssUrl(src)}" aria-hidden="true"></div>` : `<div class="nz-lead__ambient nz-lead__ambient--desk" style="${gvars(c.g)}" aria-hidden="true"></div>`;
  return `<article class="nz-lead${src ? '' : ' nz-lead--type'}" style="${deskVars(c)}">${ambient}<a class="nz-lead__link" href="${storyUrl(a)}">${figure(a, ctx, 'lead', { eager })}<div class="nz-lead__glass">${text}</div></a></article>`;
}
function storyCard(a, ctx, { size = 'card', deck = 0, cls = '' } = {}) {
  const d = parseDate(a.publishedAt);
  const dk = deck ? deckOf(a, deck) : '';
  return `<article class="nz-card${cls ? ' ' + cls : ''}" data-tilt><a class="nz-card__link" href="${storyUrl(a)}">${figure(a, ctx, size)}<div class="nz-card__text">${kicker(a)}<h3 class="nz-card__title">${esc(T(fa(a.title)))}</h3>${dk ? `<p class="nz-card__deck">${esc(T(dk))}</p>` : ''}<div class="nz-meta">${timeTag(d, ctx.now)}</div></div></a></article>`;
}
function storyRow(a, ctx, { thumb = true } = {}) {
  const d = parseDate(a.publishedAt);
  return `<li class="nz-row"><a href="${storyUrl(a)}">${thumb ? figure(a, ctx, 'thumb') : ''}<span class="nz-row__text"><b class="nz-row__title">${esc(T(fa(a.title)))}</b><span class="nz-meta">${esc(placeOf(a))}${placeOf(a) && d ? ' · ' : ''}${timeTag(d, ctx.now)}</span></span></a></li>`;
}
function timeline(items, ctx) {
  return `<ol class="nz-timeline">${items.map(a => {
    const d = parseDate(a.publishedAt);
    const c = categoryOf(a);
    return `<li style="${deskVars(c)}"><a href="${storyUrl(a)}"><span class="nz-timeline__t">${d ? `<time datetime="${esc(d.toISOString())}" title="${esc(persianDate(d, true))}">${esc(stamp(d, ctx.now))}</time>` : ''}</span><span class="nz-timeline__body"><span class="nz-timeline__desk">${esc(c.name)}</span><span class="nz-timeline__h">${esc(T(fa(a.title)))}</span></span></a></li>`;
  }).join('')}</ol>`;
}
function ranked(items, ctx) {
  return `<ol class="nz-ranked">${items.map((a, i) => `<li><a href="${storyUrl(a)}"><span class="nz-ranked__n" aria-hidden="true">${faDigits(i + 1)}</span><span class="nz-ranked__text">${kicker(a, { place: false })}<b>${esc(T(fa(a.title)))}</b></span></a></li>`).join('')}</ol>`;
}

const ARROW = '<svg class="nz-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6"/></svg>';
const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>';
function sectionHead(title, { href = '', link = 'همه', c = null, id = '', sub = '' } = {}) {
  return `<header class="nz-shead"${c ? ` style="${deskVars(c)}"` : ''}><h2${id ? ` id="${id}"` : ''}>${c ? '<i class="nz-dot" aria-hidden="true"></i>' : ''}${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}${href ? `<a class="nz-more" href="${href}">${esc(link)}${ARROW}</a>` : ''}</header>`;
}

/* ---------- shell ---------- */
function masthead(ctx, active, isHome) {
  const nav = NAV.map(n => `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`).join('');
  const now = ctx.now;
  const word = `<span class="nz-wordmark__text">نبض ساردو</span>`;
  const inner = `<a href="/" aria-label="نبض ساردو — صفحه نخست">${LOGO_MARK}${word}</a>`;
  const brand = isHome ? `<h1 class="nz-wordmark">${inner}</h1>` : `<div class="nz-wordmark">${inner}</div>`;
  return `<a class="nz-skip" href="#main">پرش به محتوا</a>
<header class="nz-masthead${isHome ? ' nz-masthead--home' : ''}" data-header>
<div class="nz-wrap">
<div class="nz-mast__row">
<div class="nz-mast__date"><span class="nz-chip-glass nz-mast__day"><b>${esc(persianWeekdayDate(now))}</b></span><span class="nz-chip-glass nz-mast__clock"><i class="nz-live" aria-hidden="true"></i><span data-clock>${esc(TEHRAN_CLOCK.format(now))}</span><span class="nz-mast__tz">به وقت تهران</span></span></div>
<div class="nz-mast__brand">${brand}<div class="nz-mast__beat">${PULSE_LINE}</div><p class="nz-mast__motto">روایت زنده ساردوئیه، جیرفت و جنوب کرمان</p></div>
<div class="nz-mast__tools">
<form class="nz-search" action="/search" method="get" role="search"><label class="nz-sr" for="nz-q">جستجو در خبرها</label><input id="nz-q" name="q" type="search" placeholder="جستجو در خبرها" autocomplete="off" value="${esc(ctx.query || '')}"><button type="submit" aria-label="جستجو">${SEARCH_ICON}</button></form>
<a class="nz-btn nz-btn--glow nz-mast__send" href="/send-news">ارسال خبر</a>
</div>
</div>
${ctx.withTicker ? ticker(ctx) : ''}
</div>
</header>
<nav class="nz-nav" aria-label="بخش‌های خبری" data-nav><div class="nz-wrap"><div class="nz-nav__in"><a class="nz-nav__brand" href="/" tabindex="-1" aria-hidden="true">${LOGO_MARK}<span>نبض ساردو</span></a><div class="nz-nav__track">${nav}</div><a class="nz-nav__search" href="/search" aria-label="جستجو">${SEARCH_ICON}</a></div></div></nav>`;
}

function ticker(ctx) {
  const items = ctx.latest.slice(0, 8);
  if (!items.length) return '';
  const li = (a, hidden) => `<li><a${hidden ? ' tabindex="-1"' : ''} href="${storyUrl(a)}">${esc(T(fa(a.title)))}</a></li>`;
  return `<section class="nz-ticker" aria-label="تازه‌ترین تیترها" data-ticker>
<span class="nz-ticker__label"><i class="nz-live" aria-hidden="true"></i>تازه‌ها</span>
<div class="nz-ticker__viewport"><ul class="nz-ticker__track">${items.map(a => li(a)).join('')}</ul><ul class="nz-ticker__track" aria-hidden="true">${items.map(a => li(a, true)).join('')}</ul></div>
<button class="nz-ticker__toggle" type="button" data-ticker-toggle aria-pressed="false" aria-label="توقف حرکت تیترها"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6v12M15 6v12"/></svg></button>
</section>`;
}

function footer(ctx) {
  const cats = CATEGORIES.map(c => `<a href="/category/${c.slug}">${esc(c.name)}</a>`).join('');
  const regs = REGIONS.map(r => `<a href="/local/${r.slug}">${esc(r.name)}</a>`).join('');
  const year = faDigits(new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', timeZone: 'Asia/Tehran' }).format(ctx.now).replace(/\D/g, '').slice(0, 4));
  return `<footer class="nz-footer"><div class="nz-wrap"><div class="nz-footer__glass">
<div class="nz-footer__grid">
<div class="nz-footer__brand"><a class="nz-wordmark nz-wordmark--sm" href="/">${LOGO_MARK}<span class="nz-wordmark__text">نبض ساردو</span></a><p>رسانه مستقل خبری ساردوئیه و جنوب کرمان؛ روایت دقیق و محلی از رویدادهای ساردوئیه، جیرفت، عنبرآباد، کهنوج و سراسر جنوب استان.</p><a class="nz-btn nz-btn--glow" href="/send-news">ارسال خبر مردمی</a></div>
<nav aria-label="سرویس‌ها"><h3>سرویس‌ها</h3>${cats}</nav>
<nav aria-label="مناطق"><h3>مناطق</h3>${regs}</nav>
<nav aria-label="نبض ساردو"><h3>نبض ساردو</h3><a href="/about">درباره ما</a><a href="/contact">تماس با تحریریه</a><a href="/editorial-policy">سیاست تحریریه</a><a href="/feed.xml">خوراک RSS</a><a href="/all-news">آرشیو خبرها</a></nav>
</div>
<div class="nz-footer__base"><span>© ${year} نبض ساردو. همه حقوق محفوظ است.</span><span>نقل مطالب با ذکر منبع آزاد است.</span></div>
</div></div></footer>`;
}

function page(ctx, { title, description = '', canonical = '/', active = '', body, og = {}, schema = null, bodyClass = '', scripts = '', isHome = false, ticker: withTicker = true, ambient = '' }) {
  const fullTitle = title ? `${title} | نبض ساردو` : 'نبض ساردو | اخبار ساردوئیه و جنوب کرمان';
  const desc = clip(description || 'نبض ساردو؛ تازه‌ترین اخبار ساردوئیه، جیرفت، عنبرآباد، کهنوج و جنوب کرمان.', 200);
  const canon = SITE + canonical;
  const image = og.image ? (og.image.startsWith('http') ? og.image : SITE + og.image) : SITE + '/assets/luxe/og-default.jpg';
  const robots = ctx.preview ? 'noindex,nofollow,noarchive' : 'index,follow,max-image-preview:large';
  ctx.withTicker = withTicker;
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="#1c3f86">
<meta name="color-scheme" content="light">
<link rel="canonical" href="${esc(canon)}">
<meta property="og:site_name" content="نبض ساردو">
<meta property="og:locale" content="fa_IR">
<meta property="og:type" content="${og.type || 'website'}">
<meta property="og:title" content="${esc(og.title || title || 'نبض ساردو')}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(og.url ? SITE + og.url : canon)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(og.title || title || 'نبض ساردو')}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="icon" href="/assets/favicon.png">
<link rel="alternate" type="application/rss+xml" title="نبض ساردو" href="/feed.xml">
${FONTS.map(f => `<link rel="preload" href="${assetUrl(ctx, 'fonts/' + f)}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${assetUrl(ctx, 'nabz.css')}">
${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="nz ${bodyClass}">
<div class="nz-scene" aria-hidden="true"><i class="nz-scene__blob nz-scene__blob--a"></i><i class="nz-scene__blob nz-scene__blob--b"></i><i class="nz-scene__blob nz-scene__blob--c"></i><i class="nz-scene__blob nz-scene__blob--d"></i><i class="nz-scene__grain"></i></div>
${ambient}
${MOTIF_SPRITE}
${masthead(ctx, active, isHome)}
<main id="main" class="nz-main">${body}</main>
${footer(ctx)}
<script src="${assetUrl(ctx, 'nabz.js')}" defer></script>
${scripts}
</body>
</html>`;
}

/* ---------- home ---------- */
// Top slots prefer reports: aphorisms and greetings usually end in a full stop or exclamation, headlines do not.
const newsy = a => !/[.!؟?]\s*$/.test(fa(a.title).trim());
const substantial = a => newsy(a) && (fa(a.deck) + ' ' + (Array.isArray(a.body?.fa) ? a.body.fa.join(' ') : '')).length >= 220 && !['short-news', 'opinion'].includes(a.category);

function home(ctx) {
  const list = ctx.latest;
  if (!list.length) return page(ctx, { body: '<div class="nz-wrap"><div class="nz-empty nz-glass">هنوز خبری منتشر نشده است.</div></div>', active: 'home', isHome: true });
  const used = new Set();
  const take = (arr, n, pred = () => true) => { const out = []; for (const a of arr) { if (out.length >= n) break; if (!used.has(a.id) && pred(a)) { used.add(a.id); out.push(a); } } return out; };
  // Lead: the editor's pick, else the newest substantial photo report from the last three days, else the newest report.
  const pick = list.find(a => a.featuredInHero);
  const newest = parseDate(list[0].publishedAt)?.getTime() || 0;
  const fresh = list.filter(a => (parseDate(a.publishedAt)?.getTime() || 0) >= newest - 3 * 86400000);
  const lead = pick || fresh.find(a => substantial(a) && photo(a, ctx)) || list.find(substantial) || list[0];
  used.add(lead.id);
  const latest = take(list, 7);
  // Bento: a feature (photo first) and four companions from different desks where possible.
  const featureA = list.find(a => !used.has(a.id) && substantial(a) && photo(a, ctx)) || list.find(a => !used.has(a.id) && substantial(a));
  if (featureA) used.add(featureA.id);
  const bentoA = [];
  for (const a of list) { if (bentoA.length >= 4) break; if (!used.has(a.id) && substantial(a) && !bentoA.some(x => x.category === a.category && a.category !== 'social')) { used.add(a.id); bentoA.push(a); } }
  if (bentoA.length < 4) bentoA.push(...take(list, 4 - bentoA.length, substantial));
  const popular = [...list].slice(0, 120).sort((a, b) => Number(b.views || 0) - Number(a.views || 0)).filter(a => a.id !== lead.id).slice(0, 5);
  const briefs = list.filter(a => a.category === 'short-news' && !used.has(a.id)).slice(0, 6);
  briefs.forEach(a => used.add(a.id));
  const lp = photo(lead, ctx);

  const top = `<section class="nz-top nz-wrap" aria-label="سرخط‌های امروز">
<div class="nz-top__lead">${storyLead(lead, ctx)}</div>
<aside class="nz-top__latest nz-glass" aria-labelledby="nz-latest-h"><header class="nz-mini-head"><h2 id="nz-latest-h"><i class="nz-live" aria-hidden="true"></i>تازه‌ترین</h2><a href="/all-news">همه${ARROW}</a></header>${timeline(latest, ctx)}</aside>
</section>`;

  const chips = `<nav class="nz-wrap nz-desk-chips" aria-label="سرویس‌های خبری">${CATEGORIES.map(c => `<a class="nz-chip" style="${deskVars(c)}" href="/category/${c.slug}"><i class="nz-dot" aria-hidden="true"></i>${esc(c.name)}</a>`).join('')}</nav>`;

  const bento = featureA ? `<section class="nz-wrap nz-section" aria-labelledby="nz-bento-h">${sectionHead('گزارش‌های امروز', { id: 'nz-bento-h', href: '/all-news', link: 'همه خبرها' })}<div class="nz-bento">${storyCard(featureA, ctx, { size: 'feature', deck: 200, cls: 'nz-card--feature' })}${bentoA.map(a => storyCard(a, ctx)).join('')}</div></section>` : '';

  const most = popular.length >= 3 ? `<section class="nz-wrap nz-section" aria-labelledby="nz-most-h"><div class="nz-glass nz-most">${sectionHead('پربازدیدترین‌ها', { id: 'nz-most-h', sub: 'خبرهایی که این روزها بیشتر خوانده شده‌اند' })}${ranked(popular, ctx)}</div></section>` : '';

  const deskIds = ['incidents', 'weather', 'social', 'politics', 'culture', 'agriculture', 'sports'];
  const desks = deskIds.map(id => {
    const c = CATEGORIES.find(x => x.id === id);
    const items = list.filter(a => a.category === id && !used.has(a.id)).slice(0, 4);
    return { c, items };
  }).filter(x => x.items.length >= 3);
  const deskHtml = desks.map(({ c, items }, k) => {
    items.forEach(a => used.add(a.id));
    const [first, ...rest] = items;
    // An odd last desk spans the full row, so the grid never leaves a hole.
    const full = desks.length % 2 === 1 && k === desks.length - 1;
    return `<section class="nz-desk nz-glass${full ? ' nz-desk--full' : ''}" style="${deskVars(c)}" aria-labelledby="nz-desk-${c.id}"><i class="nz-desk__glow" aria-hidden="true"></i>${sectionHead(c.name, { href: '/category/' + c.slug, link: 'همه', c, id: 'nz-desk-' + c.id })}${storyCard(first, ctx, { size: 'wide', deck: 140, cls: 'nz-card--inset' })}<ul class="nz-rows">${rest.slice(0, 3).map(a => storyRow(a, ctx)).join('')}</ul></section>`;
  }).join('');

  const regionCols = REGIONS.map(r => ({ r, items: list.filter(a => a.region === r.id) })).filter(x => x.items.length);
  const regions = regionCols.length >= 2 ? `<section class="nz-wrap nz-section" aria-labelledby="nz-reg-h">${sectionHead('از شهرهای جنوب کرمان', { id: 'nz-reg-h', sub: 'خبرهای هر شهر، جدا و مرتب' })}<div class="nz-regions">${regionCols.map(({ r, items }) => `<div class="nz-region nz-glass" data-tilt style="${gvars(r.g)}"><a class="nz-region__name" href="/local/${r.slug}"><i class="nz-cover__lens" aria-hidden="true"></i><b>${esc(r.name)}</b><span>${faDigits(items.length)} خبر</span></a><ul>${items.slice(0, 3).map(a => { const d = parseDate(a.publishedAt); return `<li><a href="${storyUrl(a)}">${esc(T(fa(a.title)))}</a>${timeTag(d, ctx.now, 'stamp')}</li>`; }).join('')}</ul></div>`).join('')}</div></section>` : '';

  const sn = CATEGORIES.find(c => c.id === 'short-news');
  const short = briefs.length >= 3 ? `<section class="nz-wrap nz-section" aria-labelledby="nz-brief-h"><div class="nz-glass nz-briefs">${sectionHead('خبر کوتاه', { href: '/category/short-news', id: 'nz-brief-h', c: sn })}<ol class="nz-briefs__list">${briefs.map(a => { const d = parseDate(a.publishedAt); return `<li><a href="${storyUrl(a)}">${timeTag(d, ctx.now, 'stamp')}<span>${esc(T(fa(a.title)))}</span></a></li>`; }).join('')}</ol></div></section>` : '';

  const cta = `<section class="nz-wrap nz-section"><div class="nz-cta"><i class="nz-cover__lens" aria-hidden="true"></i><i class="nz-cover__lens nz-cover__lens--2" aria-hidden="true"></i><div class="nz-cta__text"><span class="nz-cta__eyebrow">خبرنگار مردمی</span><h2>خبری دیده‌اید؟ برای ما بفرستید.</h2><p>عکس، ویدئو یا گزارش خود را برای تحریریه نبض ساردو بفرستید؛ پس از راستی‌آزمایی منتشر می‌شود.</p></div><div class="nz-cta__actions"><a class="nz-btn nz-btn--light" href="/send-news">ارسال خبر مردمی</a><a class="nz-btn nz-btn--line" href="/contact">تماس با تحریریه</a></div></div></section>`;

  const body = `${top}${chips}${bento}${most}${deskHtml ? `<div class="nz-wrap nz-section nz-desks">${deskHtml}</div>` : ''}${regions}${short}${cta}`;
  return page(ctx, {
    title: '', canonical: '/', active: 'home', body, bodyClass: 'nz-home', isHome: true,
    og: { image: lp || '' },
    schema: { '@context': 'https://schema.org', '@type': 'NewsMediaOrganization', name: 'نبض ساردو', url: SITE, logo: SITE + '/assets/logo.svg' }
  });
}

/* ---------- listings ---------- */
function pagination(base, params, pageNo, pages) {
  if (pages <= 1) return '';
  const link = n => { const q = new URLSearchParams(params); if (n > 1) q.set('page', String(n)); else q.delete('page'); const s = q.toString(); return base + (s ? '?' + s : ''); };
  const items = [];
  const win = new Set([1, pages, pageNo - 1, pageNo, pageNo + 1].filter(n => n >= 1 && n <= pages));
  let last = 0;
  for (const n of [...win].sort((a, b) => a - b)) {
    if (n - last > 1) items.push('<span class="nz-pg__gap">…</span>');
    items.push(n === pageNo ? `<span class="nz-pg__cur" aria-current="page">${faDigits(n)}</span>` : `<a href="${esc(link(n))}">${faDigits(n)}</a>`);
    last = n;
  }
  return `<nav class="nz-pg" aria-label="صفحه‌بندی">${pageNo > 1 ? `<a class="nz-pg__step" href="${esc(link(pageNo - 1))}" rel="prev">قبلی</a>` : ''}${items.join('')}${pageNo < pages ? `<a class="nz-pg__step" href="${esc(link(pageNo + 1))}" rel="next">بعدی</a>` : ''}</nav>`;
}

function pageHead({ title, eyebrow, intro = '', c = null, g = null, crumbs = [], extra = '' }) {
  const cr = [['/', 'خانه'], ...crumbs].map(([h, t], i, arr) => i === arr.length - 1 && !h ? `<span>${esc(t)}</span>` : `<a href="${h}">${esc(t)}</a>`).join('<span aria-hidden="true">/</span>');
  const style = c ? ` style="${deskVars(c)}"` : g ? ` style="${gvars(g)}"` : '';
  return `<section class="nz-wrap nz-phead-wrap"><div class="nz-phead nz-glass"${style}><div class="nz-phead__art" aria-hidden="true"><i class="nz-cover__lens"></i><i class="nz-cover__lens nz-cover__lens--2"></i></div><nav class="nz-crumbs" aria-label="مسیر">${cr}</nav>${eyebrow ? `<span class="nz-phead__eyebrow">${esc(eyebrow)}</span>` : ''}<h1>${esc(title)}</h1>${intro ? `<p class="nz-phead__intro">${esc(intro)}</p>` : ''}${extra}</div></section>`;
}

function listingPage(ctx, { title, eyebrow, intro, items, canonical, active, base, params = {}, filters = '', c = null, g = null }) {
  const per = 24;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const pageNo = Math.min(pages, Math.max(1, parseInt(params.page || '1', 10) || 1));
  const slice = items.slice((pageNo - 1) * per, pageNo * per);
  const count = `<div class="nz-phead__count"><span class="nz-chip-glass">${faDigits(items.length)} خبر</span>${pages > 1 ? `<span class="nz-chip-glass">صفحه ${faDigits(pageNo)} از ${faDigits(pages)}</span>` : ''}</div>`;
  let grid = '<div class="nz-empty nz-glass">خبری با این مشخصات پیدا نشد.</div>';
  if (slice.length) {
    let openers = [];
    if (pageNo === 1 && slice.length >= 6) {
      // The opener leads with the newest report among the first six; the rest keep their order.
      const li = Math.max(0, slice.slice(0, 6).findIndex(substantial));
      openers = [slice[li], ...slice.filter((x, i) => i !== li).slice(0, 2)];
    }
    const rest = slice.filter(x => !openers.includes(x));
    grid = `${openers.length ? `<div class="nz-opener">${storyLead(openers[0], ctx)}<div class="nz-opener__side">${openers.slice(1).map(a => storyCard(a, ctx, { cls: 'nz-card--side' })).join('')}</div></div>` : ''}<div class="nz-grid3">${rest.map(a => storyCard(a, ctx)).join('')}</div>`;
  }
  const body = `${pageHead({ title, eyebrow, intro, c, g, crumbs: [['', title]], extra: count + filters })}<div class="nz-wrap nz-listing">${grid}${pagination(base, params, pageNo, pages)}</div>`;
  return page(ctx, { title: pageNo > 1 ? `${title} — صفحه ${faDigits(pageNo)}` : title, description: intro, canonical: canonical + (pageNo > 1 ? '?page=' + pageNo : ''), active, body, bodyClass: 'nz-list-page', ticker: false });
}

function archive(ctx, params) {
  const q = normalizeForSearch(params.q || '');
  const cat = categoryForSlug(params.category || '');
  const reg = REGION_BY_SLUG.get(params.region || '') || REGION_BY_ID.get(params.region || '');
  let items = ctx.latest;
  if (cat) items = items.filter(a => a.category === cat.id);
  if (reg) items = items.filter(a => a.region === reg.id);
  if (q) items = items.filter(a => normalizeForSearch(fa(a.title) + ' ' + fa(a.deck)).includes(q));
  const keep = {};
  for (const k of ['q', 'category', 'region', 'page']) if (params[k]) keep[k] = params[k];
  const filters = `<form class="nz-filters" action="/all-news" method="get"><label><span>جستجو</span><input type="search" name="q" value="${esc(params.q || '')}" placeholder="عبارت مورد نظر"></label><label><span>سرویس</span><select name="category"><option value="">همه سرویس‌ها</option>${CATEGORIES.map(c => `<option value="${c.slug}"${cat && cat.id === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><label><span>منطقه</span><select name="region"><option value="">همه مناطق</option>${REGIONS.map(r => `<option value="${r.slug}"${reg && reg.id === r.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label><button class="nz-btn nz-btn--ink" type="submit">اعمال</button>${cat || reg || q ? '<a class="nz-btn nz-btn--ghost" href="/all-news">حذف فیلترها</a>' : ''}</form>`;
  return listingPage(ctx, { title: 'همه خبرها', eyebrow: 'آرشیو نبض ساردو', intro: 'آرشیو کامل خبرهای منتشرشده به ترتیب زمان انتشار.', items, canonical: '/all-news', active: 'all', base: '/all-news', params: keep, filters, g: ['#3d5ce0', '#22b4d0', '#9a63f2'] });
}

function categoryPage(ctx, c, params) {
  const items = ctx.latest.filter(a => a.category === c.id);
  return listingPage(ctx, { title: 'اخبار ' + c.name, eyebrow: 'سرویس ' + c.name, intro: `تازه‌ترین خبرها و گزارش‌های ${c.name} از ساردوئیه و جنوب کرمان.`, items, canonical: '/category/' + c.slug, active: 'cat:' + c.id, base: '/category/' + c.slug, params: params.page ? { page: params.page } : {}, c });
}

function regionPage(ctx, r, params) {
  const items = ctx.latest.filter(a => a.region === r.id);
  return listingPage(ctx, { title: 'اخبار ' + r.name, eyebrow: 'خبرهای محلی', intro: `آخرین رویدادها، گزارش‌ها و مطالبات مردم ${r.name}.`, items, canonical: '/local/' + r.slug, active: r.id === 'sarduiyeh' ? 'cat:sarduiyeh' : '', base: '/local/' + r.slug, params: params.page ? { page: params.page } : {}, g: r.g });
}

function searchPage(ctx, params) {
  const raw = String(params.q || '').slice(0, 120);
  const q = normalizeForSearch(raw);
  const items = q ? ctx.latest.filter(a => normalizeForSearch(fa(a.title) + ' ' + fa(a.deck) + ' ' + (Array.isArray(a.body?.fa) ? a.body.fa.join(' ') : '')).includes(q)) : [];
  ctx.query = raw;
  const keep = raw ? { q: raw } : {};
  if (params.page) keep.page = params.page;
  const form = `<form class="nz-filters nz-filters--search" action="/search" method="get" role="search"><label><span>عبارت جستجو</span><input type="search" name="q" value="${esc(raw)}" placeholder="مثلاً جیرفت یا بارش برف"></label><button class="nz-btn nz-btn--ink" type="submit">جستجو</button></form>`;
  return listingPage(ctx, { title: raw ? `نتایج جستجو: «${raw}»` : 'جستجو', eyebrow: 'جستجو در نبض ساردو', intro: raw ? '' : 'عبارت مورد نظر را بنویسید تا در همه خبرها جستجو شود.', items, canonical: '/search', active: '', base: '/search', params: keep, filters: form, g: ['#6d3ae6', '#22b4d0', '#3d5ce0'] });
}

/* ---------- article ---------- */
function articlePage(ctx, a) {
  const c = categoryOf(a);
  const title = fa(a.title);
  const deck = fa(a.deck);
  const paragraphs = readableParagraphs(a.body?.fa || []);
  const showDeck = deck && paragraphs.length && !normalizeForSearch(paragraphs[0]).startsWith(normalizeForSearch(deck).slice(0, 60)) && normalizeForSearch(deck) !== normalizeForSearch(title);
  const d = parseDate(a.publishedAt);
  const u = parseDate(a.updatedAt);
  const place = placeOf(a);
  const author = fa(a.author) || 'تحریریه نبض ساردو';
  const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  const src = photo(a, ctx);
  const illus = !src && a.illustrationUrl && !/\.svg(?:\?|$)/i.test(a.illustrationUrl) ? a.illustrationUrl : '';
  const url = storyUrl(a);
  const caption = fa(a.imageCaption);
  const gallery = (Array.isArray(a.gallery) ? a.gallery : []).map(x => (typeof x === 'string' ? x : x?.url || x?.src || '')).filter(Boolean).filter(s => s !== src);
  const related = ctx.latest.filter(x => x.id !== a.id && x.category === a.category).slice(0, 3);
  const more = related.length < 3 ? ctx.latest.filter(x => x.id !== a.id && !related.includes(x)).slice(0, 3 - related.length) : [];
  const popular = [...ctx.latest].slice(0, 120).filter(x => x.id !== a.id).sort((x, y) => Number(y.views || 0) - Number(x.views || 0)).slice(0, 5);
  const latest = ctx.latest.filter(x => x.id !== a.id).slice(0, 5);
  const meta = [
    `<span class="nz-byline">${esc(author)}</span>`,
    d ? `<time datetime="${esc(d.toISOString())}">${esc(persianDate(d, true))}</time>` : '',
    `<span>${faDigits(minutes)} دقیقه مطالعه</span>`,
    u && d && u.getTime() - d.getTime() > 3600000 ? `<span>به‌روزرسانی ${esc(relativeTime(u, ctx.now))}</span>` : ''
  ].filter(Boolean).join('');
  const video = a.videoUrl ? `<figure class="nz-art__video"><video controls preload="none" playsinline ${src ? `poster="${esc(src)}"` : ''}><source src="${esc(a.videoUrl)}" type="${esc(a.videoType || 'video/mp4')}"></video></figure>` : '';
  const hero = video || (src
    ? `<figure class="nz-art__hero">${figure(a, ctx, 'banner', { eager: true })}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`
    : `<figure class="nz-art__hero nz-art__hero--designed" aria-hidden="true">${cover(a, ctx, 'banner')}</figure>`);
  const illusFig = illus ? `<figure class="nz-art__illus"><div class="nz-art__illus-img"><img src="${esc(illus)}" alt="" loading="lazy" decoding="async" onerror="this.closest('figure').remove()"><span class="nz-badge-art">تصویرسازی</span></div><figcaption>تصویرسازی نمادین مرتبط با موضوع خبر؛ عکس واقعی رویداد نیست.</figcaption></figure>` : '';
  const share = `<div class="nz-share" role="group" aria-label="اشتراک‌گذاری خبر">
<button type="button" class="nz-share__btn nz-share__btn--main" data-share-native><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 13v6h14v-6"/></svg>اشتراک</button>
<a class="nz-share__btn" href="https://t.me/share/url?url=${encodeURIComponent(SITE + url)}&text=${encodeURIComponent(title)}" target="_blank" rel="noopener">تلگرام</a>
<a class="nz-share__btn" href="https://wa.me/?text=${encodeURIComponent(title + '\n' + SITE + url)}" target="_blank" rel="noopener">واتساپ</a>
<button type="button" class="nz-share__btn" data-copy-link><span data-copy-label>کپی پیوند</span></button>
<button type="button" class="nz-share__btn" data-article-instagram-post><span data-instagram-post-label>پست اینستاگرام</span></button>
<button type="button" class="nz-share__btn" data-article-text-story>استوری متن کامل</button>
</div>`;
  // The page's light comes from the story: its photo, blurred and saturated, or its desk colours.
  const ambient = src ? `<div class="nz-ambient" style="background-image:${cssUrl(src)}" aria-hidden="true"></div>` : `<div class="nz-ambient nz-ambient--desk" style="${gvars(c.g)}" aria-hidden="true"></div>`;
  const body = `<div class="nz-progress" data-progress aria-hidden="true"><i></i></div>
<article class="nz-art" style="${deskVars(c)}" data-article-root data-article-title="${esc(title)}" data-article-url="${esc(url)}" data-article-canonical="${esc(SITE + url)}" data-article-image="${esc(src || illus)}" data-article-image-kind="${src ? 'photo' : illus ? 'illustration' : 'none'}" data-article-video="${esc(a.videoUrl || '')}" data-article-video-type="${esc(a.videoType || 'video/mp4')}" data-article-category-id="${esc(c.slug)}" data-article-lead="${esc(clip(deck || paragraphs[0] || '', 190))}">
<div class="nz-wrap nz-art__grid">
<div class="nz-art__main">
<header class="nz-art__head nz-glass">
<nav class="nz-crumbs" aria-label="مسیر"><a href="/">خانه</a><span aria-hidden="true">/</span><a href="/category/${c.slug}">${esc(c.name)}</a></nav>
<div class="nz-art__kicker"><a class="nz-kicker nz-kicker--link article-category-pill" href="/category/${c.slug}" style="${deskVars(c)}"><b class="lang-fa">${esc(c.name)}</b></a>${place ? `<span class="nz-art__place">${esc(place)}</span>` : ''}${a.isBreaking ? '<span class="nz-flag">فوری</span>' : ''}</div>
<h1 class="nz-art__title"><span class="lang-fa">${esc(T(title))}</span></h1>
${showDeck ? `<p class="nz-art__deck article-deck"><span class="lang-fa">${esc(T(deck))}</span></p>` : ''}
<div class="nz-art__meta">${meta}</div>
</header>
<div class="nz-art__hero-wrap">${hero}</div>
${share}
<div class="nz-art__body article-body nz-glass nz-glass--read">${illusFig}<div class="lang-fa nz-prose" dir="rtl">${paragraphs.map(p => `<p>${esc(fixColon(p))}</p>`).join('')}</div>
${gallery.length ? `<div class="nz-gallery">${gallery.map(s => `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="" loading="lazy" decoding="async"></a>`).join('')}</div>` : ''}
<aside class="nz-art__note"><div><b>${esc(author)}</b><span>${esc(fa(a.authorRole) || 'تحریریه')} · نبض ساردو</span></div><a href="/contact?subject=${encodeURIComponent('درخواست اصلاح خبر: ' + title)}">گزارش خطا یا درخواست اصلاح</a></aside>
</div>
</div>
<aside class="nz-art__rail" aria-label="خبرهای دیگر">
<section class="nz-glass nz-rail-box">${sectionHead('پربازدیدترین‌ها')}${ranked(popular, ctx)}</section>
<section class="nz-glass nz-rail-box">${sectionHead('تازه‌ترین', { href: '/all-news' })}${timeline(latest, ctx)}</section>
</aside>
</div>
</article>
<section class="nz-wrap nz-section nz-related">${sectionHead('خبرهای مرتبط', { href: '/category/' + c.slug, link: 'همه خبرهای ' + c.name, c })}<div class="nz-grid3">${[...related, ...more].slice(0, 3).map(x => storyCard(x, ctx)).join('')}</div></section>`;
  const schema = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: clip(title, 110), datePublished: d ? d.toISOString() : undefined,
    dateModified: (u || d) ? (u || d).toISOString() : undefined, author: { '@type': 'Organization', name: author },
    publisher: { '@type': 'Organization', name: 'نبض ساردو', logo: { '@type': 'ImageObject', url: SITE + '/assets/logo.svg' } },
    image: src ? [src.startsWith('http') ? src : SITE + src] : undefined, mainEntityOfPage: SITE + url, articleSection: c.name, inLanguage: 'fa-IR'
  };
  return page(ctx, {
    title, description: deck || paragraphs[0] || title, canonical: url, active: 'cat:' + c.id, body, bodyClass: 'nz-article-page', ticker: false, ambient,
    og: { type: 'article', title, image: src || '', url }, schema,
    scripts: `<link rel="stylesheet" href="/assets/text-story.css"><script src="/assets/instagram-post.js" defer></script><script src="/assets/text-story.js" defer></script>`
  });
}

/* ---------- static pages ---------- */
function simplePage(ctx, kind) {
  const pages = {
    about: { title: 'درباره نبض ساردو', eyebrow: 'ما کیستیم', g: ['#0e9f9a', '#3d5ce0', '#9a63f2'], html: '<p class="nz-lede">نبض ساردو رسانه‌ای مستقل و محلی است که رویدادهای ساردوئیه، جیرفت، عنبرآباد، کهنوج و سراسر جنوب استان کرمان را دقیق، سریع و منصفانه روایت می‌کند.</p><p>تمرکز ما بر خبرهای محلی، مطالبات مردم، کشاورزی، آب‌وهوا، حوادث و فرهنگ منطقه است. هر خبر پیش از انتشار راستی‌آزمایی می‌شود و درخواست اصلاح از طریق صفحه تماس پیگیری می‌شود.</p><div class="nz-facts"><div><b>محلی</b><span>از دل ساردوئیه و جنوب کرمان</span></div><div><b>راستی‌آزمایی‌شده</b><span>هر خبر پیش از انتشار بررسی می‌شود</span></div><div><b>مردمی</b><span>گزارش‌های شما، با نام یا بی‌نام</span></div></div><p class="nz-actions"><a class="nz-btn nz-btn--glow" href="/send-news">ارسال خبر مردمی</a><a class="nz-btn nz-btn--ghost" href="/contact">تماس با تحریریه</a></p>' },
    'editorial-policy': { title: 'سیاست تحریریه', eyebrow: 'اصول حرفه‌ای', g: ['#3d5ce0', '#6d3ae6', '#22b4d0'], html: '<p class="nz-lede">نبض ساردو خبر را از منابع رسمی، خبرنگاران محلی و گزارش‌های مردمی دریافت می‌کند و پیش از انتشار، صحت آن را بررسی می‌کند.</p><ul><li>آگهی ترحیم، پیام‌های شخصی و محتوای تبلیغاتی به‌عنوان خبر منتشر نمی‌شود.</li><li>تصویرسازی‌های نمادین با برچسب «تصویرسازی» از عکس واقعی متمایز می‌شوند.</li><li>هر خطای گزارش‌شده بررسی و در صورت تأیید اصلاح می‌شود.</li><li>حریم خصوصی افراد، به‌ویژه کودکان و قربانیان حوادث، رعایت می‌شود.</li></ul>' }
  };
  const p = pages[kind];
  const body = `${pageHead({ title: p.title, eyebrow: p.eyebrow, g: p.g, crumbs: [['', p.title]] })}<div class="nz-wrap nz-static"><div class="nz-glass nz-glass--read nz-prose">${p.html}</div></div>`;
  return page(ctx, { title: p.title, canonical: '/' + kind, body, ticker: false });
}

// Display-only copy with the time-colon rule applied to title and deck (stored data is never changed).
function clean(a) {
  if (!a) return a;
  const fix = v => (v && typeof v === 'object' ? { ...v, fa: fixColon(v.fa) } : fixColon(v));
  return { ...a, title: fix(a.title), deck: fix(a.deck) };
}

// A public snapshot is immutable until invalidated. Keep request-specific time,
 // search filters and pagination out of this shared index.
const preparedLists=new WeakMap();
function prepareList(data){
  const list=data.articles||[];
  if(data.cacheList&&preparedLists.has(list))return preparedLists.get(list);
  const prepared=sortByDate(list.filter(a=>!a.status||a.status==='published')).map(clean);
  if(data.cacheList)preparedLists.set(list,prepared);
  return prepared;
}

function makeCtx(data, params = {}) {
  return { now: data.now || new Date(), preview: !!data.preview, version: data.version || LUXE_VERSION, config: data.config || {}, query: '', blank: data.blank instanceof Set ? data.blank : null, params, withTicker: true };
}

/**
 * @param {string} pathname decoded path
 * @param {URLSearchParams} searchParams
 * @param {{articles:object[], article?:object, config?:object, now?:Date, preview?:boolean, version?:string, blank?:Set<string>}} data
 */
export function renderLuxe(pathname, searchParams, data) {
  const p = String(pathname || '/').replace(/\/+$/, '') || '/';
  const params = Object.fromEntries(searchParams || []);
  const ctx = makeCtx(data, params);
  ctx.latest = prepareList(data);
  const ok = html => ({ status: 200, html });
  if (p === '/') return ok(home(ctx));
  if (p === '/all-news' || p === '/archive') return ok(archive(ctx, params));
  if (p === '/search') return ok(searchPage(ctx, params));
  if (p === '/about' || p === '/editorial-policy') return ok(simplePage(ctx, p.slice(1)));
  let m = p.match(/^\/category\/([^/]+)$/);
  if (m) { const c = categoryForSlug(m[1]); return c ? ok(categoryPage(ctx, c, params)) : null; }
  m = p.match(/^\/(?:local|region)\/([^/]+)$/);
  if (m) { const r = REGION_BY_SLUG.get(m[1]) || REGION_BY_ID.get(m[1]); return r ? ok(regionPage(ctx, r, params)) : null; }
  m = p.match(/^\/(?:news|n)\/(.+)$/);
  if (m) {
    const a = data.article ? clean(data.article) : findArticle(ctx.latest, m[1]);
    return a ? ok(articlePage(ctx, a)) : null;
  }
  return null;
}

export function notFoundLuxe(data) {
  const ctx = makeCtx(data, data.params || {});
  ctx.latest = prepareList(data);
  const body = `<section class="nz-wrap nz-404"><div class="nz-404__glass nz-glass"><span class="nz-404__code" aria-hidden="true">۴۰۴</span><div class="nz-404__text"><span class="nz-phead__eyebrow">خطای ۴۰۴</span><h1>این صفحه پیدا نشد</h1><p>ممکن است خبر حذف شده یا نشانی آن تغییر کرده باشد. از صفحه نخست یا جستجو ادامه دهید.</p><form class="nz-filters nz-filters--search" action="/search" method="get" role="search"><label><span>جستجو در خبرها</span><input type="search" name="q" placeholder="عبارت مورد نظر"></label><button class="nz-btn nz-btn--ink" type="submit">جستجو</button></form><p class="nz-actions"><a class="nz-btn nz-btn--glow" href="/">بازگشت به صفحه نخست</a></p></div></div></section><section class="nz-wrap nz-section">${sectionHead('تازه‌ترین خبرها', { href: '/all-news' })}<div class="nz-grid3">${ctx.latest.slice(0, 3).map(a => storyCard(a, ctx)).join('')}</div></section>`;
  return { status: 404, html: page(ctx, { title: 'صفحه پیدا نشد', canonical: '/', body, ticker: false }) };
}
