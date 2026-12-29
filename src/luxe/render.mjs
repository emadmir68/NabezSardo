// Nabz Sardo "Luxe Glass 2026" — server-rendered public pages.
// renderLuxe() returns {status, html} for a recognised public route, or null to let the caller fall through.
import {
  CATEGORIES, REGIONS, REGION_BY_SLUG, REGION_BY_ID, categoryForSlug, categoryOf, fa, esc, parseDate,
  persianDate, persianWeekdayDate, relativeTime, visualOf, hashOf, storyUrl, normalizeForSearch, clip,
  readableParagraphs, sortByDate, findArticle, faDigits
} from './data.mjs';

// A host may pass `blank`: upload URLs it has found to be empty (e.g. 1 KB solid-black covers).
function visual(a, ctx) {
  const v = visualOf(a);
  return v.kind !== 'designed' && ctx && ctx.blank && ctx.blank.has(v.src) ? { kind: 'designed', src: '' } : v;
}
import { MOTIF_SPRITE, mastheadArt, LOGO_MARK } from './art.mjs';

export const LUXE_VERSION = 'luxe-look-a-default-2026-12-29';

// Three design directions layered over the shared templates. The owner picked A "Pearl Glass" (2026-12-29),
// so no ?look shows A; ?look=b|c still show the other candidates and ?look=noir the original Luxe Noir base.
// Only the stylesheet, fonts, ambient layer and theme colour differ.
export const LOOKS = {
  a: { name: 'Pearl Glass', theme: '#f4f3f8', fonts: ['vazirmatn-var.woff2'] },
  b: { name: 'Royal Night', theme: '#141043', fonts: ['vazirmatn-var.woff2', 'parastoo-bold.woff2'] },
  c: { name: 'Sunset Editorial', theme: '#f6a96b', fonts: ['vazirmatn-var.woff2', 'markazi-var.woff2'] }
};
export const DEFAULT_LOOK = 'a';
// The ?look value the reader chose explicitly ('' when none or unknown); 'noir' selects the plain Luxe Noir base.
function lookParam(params) { const v = String((params && params.look) || '').toLowerCase(); return v === 'noir' || Object.prototype.hasOwnProperty.call(LOOKS, v) ? v : ''; }
// The look actually styled: an explicit choice, else the default. '' = Luxe Noir (no look stylesheet).
function lookOf(params) { const v = lookParam(params); return v === 'noir' ? '' : (v || DEFAULT_LOOK); }

// Keep the chosen look while browsing: internal page links and on-site forms carry ?look=.
function carryLook(html, look) {
  if (!look) return html;
  const skip = /^\/(?:assets|uploads|admin|api|studio|send-news|contact|feed\.xml|favicon)/;
  return html
    .replace(/href="(\/(?!\/)[^"#]*)(#[^"]*)?"/g, (m, u, hash = '') => {
      if (skip.test(u) || /[?&]look=/.test(u)) return m;
      return `href="${u}${u.includes('?') ? '&amp;' : '?'}look=${look}${hash}"`;
    })
    .replace(/(<form class="lx-(?:search|filters)"[^>]*>)/g, `$1<input type="hidden" name="look" value="${look}">`);
}
const SITE = 'https://nabzesardo.ir';
const NAV = [
  { href: '/', label: 'خانه', key: 'home' },
  { href: '/category/sardouiyeh', label: 'ساردوئیه', key: 'cat:sarduiyeh' },
  { href: '/category/incidents', label: 'حوادث', key: 'cat:incidents' },
  { href: '/category/weather', label: 'آب‌وهوا', key: 'cat:weather' },
  { href: '/category/social', label: 'اجتماعی', key: 'cat:social' },
  { href: '/category/culture', label: 'فرهنگی', key: 'cat:culture' },
  { href: '/category/sports', label: 'ورزش', key: 'cat:sports' },
  { href: '/category/agriculture', label: 'کشاورزی', key: 'cat:agriculture' },
  { href: '/category/short-news', label: 'خبر کوتاه', key: 'cat:short-news' },
  { href: '/all-news', label: 'همه خبرها', key: 'all' }
];

function assetUrl(ctx, p) { return '/assets/luxe/' + p + '?v=' + encodeURIComponent(ctx.version || LUXE_VERSION); }

/* ---------- visual atoms ---------- */
function media(a, ctx, { size = 'card', eager = false } = {}) {
  const v = visual(a, ctx);
  const c = categoryOf(a);
  const title = fa(a.title);
  const h = hashOf(a.id || title);
  // Fallback covers vary by story through light direction and depth only: never by colour.
  const style = `--fx:${20 + (h % 60)}%;--fy:${10 + ((h >> 6) % 50)}%;--fd:${(h >> 12) % 3}`;
  const sizes = size === 'hero' ? '(min-width: 1000px) 62vw, 100vw' : size === 'wide' ? '(min-width: 900px) 50vw, 100vw' : '(min-width: 1100px) 30vw, (min-width: 700px) 45vw, 100vw';
  const art = `<svg class="lx-media__art" viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#m-${c.motif}"/></svg><span class="lx-media__label">${esc(c.name)}</span>`;
  if (v.kind === 'designed') {
    return `<div class="lx-media lx-media--designed" style="${style}" data-cat="${esc(c.id)}">${art}</div>`;
  }
  // The designed cover sits underneath: it shows if the upload fails or turns out to be blank.
  const illus = v.kind === 'illustration';
  const badge = illus ? '<span class="lx-badge-art" title="تصویرسازی نمادین؛ عکس واقعی خبر نیست">تصویرسازی</span>' : '';
  return `<div class="lx-media lx-media--photo${illus ? ' lx-media--illus' : ''}" style="${style}" data-cat="${esc(c.id)}">${art}<img src="${esc(v.src)}" alt="${esc(v.kind === 'photo' ? title : '')}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" sizes="${sizes}" data-guard onerror="this.parentNode.classList.add('lx-media--designed');this.remove()">${badge}</div>`;
}

const SEP = '<i class="lx-sep" aria-hidden="true"></i>';
function metaLine(a, ctx, { region = true } = {}) {
  const d = parseDate(a.publishedAt);
  const c = categoryOf(a);
  const reg = REGION_BY_ID.get(a.region);
  const loc = a.locationLabel || (region && reg ? reg.name : '');
  const parts = [`<span class="lx-chip">${esc(c.name)}</span>`];
  if (loc) parts.push(`<span>${esc(loc)}</span>`);
  if (d) parts.push(`<time datetime="${esc(d.toISOString())}" title="${esc(persianDate(d, true))}">${esc(relativeTime(d, ctx.now))}</time>`);
  return `<div class="lx-meta">${parts.join(SEP)}</div>`;
}

function card(a, ctx, variant = 'std', i = 0) {
  const title = fa(a.title);
  const deck = fa(a.deck);
  const showDeck = variant === 'feature' || variant === 'wide';
  const soft = variant === 'feature' || variant === 'wide' ? ' data-tilt-soft' : '';
  return `<article class="lx-card lx-card--${variant}" data-tilt${soft} style="--i:${i}">
<a class="lx-card__link" href="${storyUrl(a)}">
${media(a, ctx, { size: variant === 'wide' || variant === 'feature' ? 'wide' : 'card' })}
<div class="lx-card__body">${metaLine(a, ctx)}<h3 class="lx-card__title">${esc(title)}</h3>${showDeck && deck && normalizeForSearch(deck) !== normalizeForSearch(title) ? `<p class="lx-card__deck">${esc(clip(deck, 180))}</p>` : ''}</div>
<span class="lx-card__sheen" aria-hidden="true"></span>
</a></article>`;
}

function row(a, ctx, i, { ranked = false } = {}) {
  const d = parseDate(a.publishedAt);
  return `<li class="lx-row"><a href="${storyUrl(a)}">${ranked ? `<span class="lx-row__n" aria-hidden="true">${faDigits(i + 1)}</span>` : ''}<span class="lx-row__t">${esc(fa(a.title))}</span>${d ? `<time datetime="${esc(d.toISOString())}">${esc(relativeTime(d, ctx.now))}</time>` : ''}</a></li>`;
}

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 7l-5 5 5 5"/></svg>';
function sectionHead(title, kicker, href, linkText = 'همه') {
  return `<header class="lx-sec-head"><h2>${esc(title)}</h2><span class="lx-sec-head__rule" aria-hidden="true"></span>${href ? `<a class="lx-more" href="${href}">${esc(linkText)}${ARROW}</a>` : ''}</header>`;
}

/* ---------- shell ---------- */
function header(ctx, active) {
  const nav = NAV.map(n => `<a href="${n.href}"${n.key === active ? ' aria-current="page" class="is-active"' : ''}>${esc(n.label)}</a>`).join('');
  const now = ctx.now;
  return `<a class="lx-skip" href="#main">پرش به محتوا</a>
<header class="lx-header" data-header>
<div class="lx-header__bar">
<a class="lx-brand" href="/" aria-label="نبض ساردو — صفحه اصلی">${LOGO_MARK}<span class="lx-brand__text"><b>نبض ساردو</b><small>ساردوئیه و جنوب کرمان</small></span></a>
<nav class="lx-nav" aria-label="بخش‌های خبری"><div class="lx-nav__track">${nav}</div></nav>
<div class="lx-header__tools">
<span class="lx-clock" aria-label="ساعت تهران"><span class="lx-clock__t" data-clock>${esc(new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false }).format(now))}</span><small>${esc(persianWeekdayDate(now))}</small></span>
<form class="lx-search" action="/search" method="get" role="search"><label class="lx-sr" for="lx-q">جستجو در خبرها</label><input id="lx-q" name="q" type="search" placeholder="جستجو…" autocomplete="off" value="${esc(ctx.query || '')}"><button type="submit" aria-label="جستجو"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button></form>
</div>
</div>
</header>`;
}

function ticker(ctx) {
  const items = ctx.latest.slice(0, 10);
  if (!items.length) return '';
  const list = items.map(a => `<li><a href="${storyUrl(a)}">${esc(fa(a.title))}</a></li>`).join('');
  return `<section class="lx-ticker" aria-label="تازه‌ترین تیترها" data-ticker>
<div class="lx-ticker__label"><span class="lx-live" aria-hidden="true"></span>تازه‌ها</div>
<div class="lx-ticker__viewport"><ul class="lx-ticker__track">${list}</ul><ul class="lx-ticker__track" aria-hidden="true">${items.map(a => `<li><a tabindex="-1" href="${storyUrl(a)}">${esc(fa(a.title))}</a></li>`).join('')}</ul></div>
<button class="lx-ticker__toggle" type="button" data-ticker-toggle aria-pressed="false" aria-label="توقف حرکت تیترها"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="p" d="M8 5v14M16 5v14"/></svg></button>
</section>`;
}

function footer(ctx) {
  const cats = CATEGORIES.map(c => `<a href="/category/${c.slug}">${esc(c.name)}</a>`).join('');
  const regs = REGIONS.map(r => `<a href="/local/${r.slug}">${esc(r.name)}</a>`).join('');
  return `<footer class="lx-footer">
<div class="lx-wrap lx-footer__grid">
<div class="lx-footer__brand"><a class="lx-brand" href="/">${LOGO_MARK}<span class="lx-brand__text"><b>نبض ساردو</b><small>رسانه مستقل خبری ساردوئیه و جنوب کرمان</small></span></a><p>روایت دقیق و محلی از رویدادهای ساردوئیه، جیرفت، عنبرآباد، کهنوج و سراسر جنوب استان کرمان.</p><a class="lx-btn lx-btn--gold" href="/send-news">ارسال خبر مردمی</a></div>
<nav aria-label="سرویس‌ها"><h3>سرویس‌ها</h3>${cats}</nav>
<nav aria-label="مناطق"><h3>مناطق</h3>${regs}</nav>
<nav aria-label="نبض ساردو"><h3>نبض ساردو</h3><a href="/about">درباره ما</a><a href="/contact">تماس با تحریریه</a><a href="/editorial-policy">سیاست تحریریه</a><a href="/feed.xml">خوراک RSS</a><a href="/all-news">آرشیو خبرها</a></nav>
</div>
<div class="lx-wrap lx-footer__base"><span>© ${faDigits(new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', timeZone: 'Asia/Tehran' }).format(ctx.now).replace(/\D/g, '').slice(0, 4))} نبض ساردو — همه حقوق محفوظ است.</span><span>نقل مطالب با ذکر منبع آزاد است.</span></div>
</footer>`;
}

function page(ctx, { title, description = '', canonical = '/', active = '', body, og = {}, schema = null, bodyClass = '', scripts = '', ownTicker = false }) {
  const fullTitle = title ? `${title} | نبض ساردو` : 'نبض ساردو | اخبار ساردوئیه و جنوب کرمان';
  const desc = clip(description || 'نبض ساردو؛ تازه‌ترین اخبار ساردوئیه، جیرفت، عنبرآباد، کهنوج و جنوب کرمان.', 200);
  const canon = SITE + canonical;
  const image = og.image ? (og.image.startsWith('http') ? og.image : SITE + og.image) : SITE + '/assets/luxe/og-default.jpg';
  const robots = ctx.preview ? 'noindex,nofollow,noarchive' : 'index,follow,max-image-preview:large';
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="${ctx.look ? LOOKS[ctx.look].theme : '#0b0b0d'}">
<link rel="canonical" href="${esc(canon)}">
<meta property="og:site_name" content="نبض ساردو">
<meta property="og:locale" content="fa_IR">
<meta property="og:type" content="${og.type || 'website'}">
<meta property="og:title" content="${esc(og.title || title || 'نبض ساردو')}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(og.url ? SITE + og.url : canon)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.png">
<link rel="alternate" type="application/rss+xml" title="نبض ساردو" href="/feed.xml">
${(ctx.look ? LOOKS[ctx.look].fonts : ['vazirmatn-var.woff2', 'naskh-var.woff2']).map(f => `<link rel="preload" href="${assetUrl(ctx, 'fonts/' + f)}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${assetUrl(ctx, 'luxe.css')}">
${ctx.look ? `<link rel="stylesheet" href="${assetUrl(ctx, 'look-' + ctx.look + '.css')}">` : ''}
${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="lx ${bodyClass}${ctx.look ? ' lx-look lx-look-' + ctx.look : ''}"${ctx.look ? ` data-look="${ctx.look}"` : ''}>
${ctx.look ? '<div class="lx-ambient" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' : ''}
${MOTIF_SPRITE}
${header(ctx, active)}
${ownTicker ? '' : ticker(ctx)}
<main id="main" class="lx-main">${body}</main>
${footer(ctx)}
<script src="${assetUrl(ctx, 'luxe.js')}" defer></script>
${scripts}
</body>
</html>`;
}

/* ---------- pages ---------- */
function home(ctx) {
  const list = ctx.latest;
  const withPhoto = list.slice(0, 14).filter(a => visual(a, ctx).kind === 'photo');
  const lead = list.find(a => a.featuredInHero) || withPhoto[0] || list[0];
  if (!lead) return page(ctx, { body: '<div class="lx-wrap lx-empty">هنوز خبری منتشر نشده است.</div>', active: 'home' });
  const used = new Set([lead.id]);
  const take = (arr, n) => { const out = []; for (const a of arr) { if (out.length >= n) break; if (!used.has(a.id)) { used.add(a.id); out.push(a); } } return out; };
  const side = take([...withPhoto, ...list], 3);
  const latest = take(list, 5);
  // The feature slot opens on imagery when one of the newest stories has it.
  const fi = latest.findIndex(a => visual(a, ctx).kind !== 'designed');
  if (fi > 0) latest.unshift(latest.splice(fi, 1)[0]);
  const more = take(list, 4);
  const briefs = list.filter(a => a.category === 'short-news').slice(0, 6);
  const popular = [...list].slice(0, 80).sort((a, b) => Number(b.views || 0) - Number(a.views || 0)).slice(0, 5);
  const leadDeck = fa(lead.deck);
  const lv = visual(lead, ctx);
  const lc = categoryOf(lead);
  const ld = parseDate(lead.publishedAt);
  const lreg = REGION_BY_ID.get(lead.region);
  const desks = ['incidents', 'weather', 'culture', 'agriculture', 'sports', 'politics']
    .map(id => ({ c: CATEGORIES.find(x => x.id === id), items: list.filter(a => a.category === id && !used.has(a.id)).slice(0, 4) }))
    .filter(x => x.items.length >= 2);
  const sideRow = a => {
    const v = visual(a, ctx);
    const d = parseDate(a.publishedAt);
    return `<li><a href="${storyUrl(a)}">${v.kind !== 'designed' ? `<span class="lx-side__thumb${v.kind === 'illustration' ? ' lx-media--illus' : ''}"><img src="${esc(v.src)}" alt="" loading="lazy" decoding="async" data-guard onerror="this.parentNode.remove()"></span>` : ''}<span class="lx-side__text"><span class="lx-chip">${esc(categoryOf(a).name)}</span><b>${esc(fa(a.title))}</b>${d ? `<time datetime="${esc(d.toISOString())}">${esc(relativeTime(d, ctx.now))}</time>` : ''}</span></a></li>`;
  };

  const hero = `<section class="lx-hero${lv.kind === 'designed' ? ' lx-hero--plain' : ''}${lv.kind === 'illustration' ? ' lx-hero--illus' : ''}" data-hero>
${mastheadArt(lv.kind === 'designed' ? '' : esc(lv.src))}
<div class="lx-hero__inner">
<div class="lx-hero__mast lx-wrap"><span class="lx-hero__date">${esc(persianWeekdayDate(ctx.now))}</span><h1 class="lx-hero__title">نبض ساردو</h1><p class="lx-hero__motto">روایت روزانه ساردوئیه و جنوب کرمان</p></div>
<div class="lx-hero__stage lx-wrap">
<article class="lx-lead" data-tilt data-tilt-soft>
<a class="lx-lead__link" href="${storyUrl(lead)}">
<div class="lx-meta"><span class="lx-chip">${esc(lc.name)}</span>${lreg || lead.locationLabel ? `${SEP}<span>${esc(lead.locationLabel || lreg.name)}</span>` : ''}${ld ? `${SEP}<time datetime="${esc(ld.toISOString())}">${esc(relativeTime(ld, ctx.now))}</time>` : ''}${lv.kind === 'illustration' ? `${SEP}<span class="lx-badge-art lx-badge-art--inline">تصویرسازی</span>` : ''}</div>
<h2 class="lx-lead__title">${esc(fa(lead.title))}</h2>${leadDeck && normalizeForSearch(leadDeck) !== normalizeForSearch(fa(lead.title)) ? `<p class="lx-lead__deck">${esc(clip(leadDeck, 200))}</p>` : ''}<span class="lx-read">خواندن گزارش${ARROW}</span>
<span class="lx-card__sheen" aria-hidden="true"></span>
</a></article>
<aside class="lx-side" aria-label="دیگر سرخط‌ها"><h2 class="lx-side__head">سرخط‌ها</h2><ul>${side.map(sideRow).join('')}</ul></aside>
</div>
${ticker(ctx)}
</div>
</section>`;

  const body = `${hero}
<div class="lx-wrap lx-home">
<section class="lx-sec">${sectionHead('تازه‌ترین خبرها', '', '/all-news', 'آرشیو کامل')}<div class="lx-grid lx-grid--edit">${latest.map((a, i) => card(a, ctx, i === 0 ? 'feature' : 'std', i)).join('')}</div>${more.length ? `<ol class="lx-rows lx-rows--cols">${more.map((a, i) => row(a, ctx, i)).join('')}</ol>` : ''}</section>
<div class="lx-split">
${briefs.length ? `<section class="lx-sec lx-sec--list">${sectionHead('خبر کوتاه', '', '/category/short-news')}<ol class="lx-rows">${briefs.map((a, i) => row(a, ctx, i)).join('')}</ol></section>` : ''}
<section class="lx-sec lx-sec--list">${sectionHead('پربازدیدها', '', '/all-news')}<ol class="lx-rows lx-rows--ranked">${popular.map((a, i) => row(a, ctx, i, { ranked: true })).join('')}</ol></section>
</div>
${desks.map(({ c, items }, k) => `<section class="lx-sec lx-desk${k % 2 ? ' lx-desk--flip' : ''}">${sectionHead(c.name, '', '/category/' + c.slug, 'همه خبرهای ' + c.name)}<div class="lx-desk__grid">${card(items[0], ctx, 'wide', 0)}<ol class="lx-rows">${items.slice(1).map((a, i) => row(a, ctx, i)).join('')}</ol></div></section>`).join('')}
<section class="lx-sec lx-regions-sec" aria-labelledby="lx-reg-h"><header class="lx-sec-head"><h2 id="lx-reg-h">مناطق</h2><span class="lx-sec-head__rule" aria-hidden="true"></span></header><div class="lx-regions">${REGIONS.map(r => `<a class="lx-region" href="/local/${r.slug}"><span>${esc(r.name)}</span><small>${faDigits(list.filter(a => a.region === r.id).length)} خبر</small></a>`).join('')}</div></section>
<section class="lx-cta"><div><h2>خبری دیده‌اید؟</h2><p>عکس، ویدئو یا گزارش خود را برای تحریریه نبض ساردو بفرستید. پس از راستی‌آزمایی منتشر می‌شود.</p></div><a class="lx-btn lx-btn--gold" href="/send-news">ارسال خبر مردمی</a></section>
</div>`;
  return page(ctx, {
    title: '', canonical: '/', active: 'home', body, bodyClass: 'lx-home-page', ownTicker: true,
    og: { image: lv.kind === 'photo' ? lv.src : '' },
    schema: { '@context': 'https://schema.org', '@type': 'NewsMediaOrganization', name: 'نبض ساردو', url: SITE, logo: SITE + '/assets/logo.svg' }
  });
}

function pagination(base, params, pageNo, pages) {
  if (pages <= 1) return '';
  const link = n => { const q = new URLSearchParams(params); if (n > 1) q.set('page', String(n)); else q.delete('page'); const s = q.toString(); return base + (s ? '?' + s : ''); };
  const items = [];
  const win = new Set([1, pages, pageNo - 1, pageNo, pageNo + 1].filter(n => n >= 1 && n <= pages));
  let last = 0;
  for (const n of [...win].sort((a, b) => a - b)) {
    if (n - last > 1) items.push('<span class="lx-pg__gap">…</span>');
    items.push(n === pageNo ? `<span class="lx-pg__cur" aria-current="page">${faDigits(n)}</span>` : `<a href="${esc(link(n))}">${faDigits(n)}</a>`);
    last = n;
  }
  return `<nav class="lx-pg" aria-label="صفحه‌بندی">${pageNo > 1 ? `<a class="lx-pg__step" href="${esc(link(pageNo - 1))}" rel="prev">قبلی</a>` : ''}${items.join('')}${pageNo < pages ? `<a class="lx-pg__step" href="${esc(link(pageNo + 1))}" rel="next">بعدی</a>` : ''}</nav>`;
}

function listingPage(ctx, { title, kicker, intro, items, canonical, active, base, params = {}, filters = '' }) {
  const per = 24;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const pageNo = Math.min(pages, Math.max(1, parseInt(params.page || '1', 10) || 1));
  const slice = items.slice((pageNo - 1) * per, pageNo * per);
  const body = `<section class="lx-pagehead"><div class="lx-wrap"><nav class="lx-crumbs" aria-label="مسیر"><a href="/">خانه</a><span aria-hidden="true">/</span><span>${esc(title)}</span></nav><span class="lx-kicker">${esc(kicker)}</span><h1>${esc(title)}</h1>${intro ? `<p>${esc(intro)}</p>` : ''}<div class="lx-pagehead__count">${faDigits(items.length)} خبر${pages > 1 ? `<i class="lx-sep" aria-hidden="true"></i>صفحه ${faDigits(pageNo)} از ${faDigits(pages)}` : ''}</div>${filters}</div></section>
<div class="lx-wrap lx-listing">${slice.length ? `<div class="lx-grid lx-grid--uniform">${slice.map((a, i) => card(a, ctx, 'std', i)).join('')}</div>` : '<div class="lx-empty">خبری با این مشخصات پیدا نشد.</div>'}${pagination(base, params, pageNo, pages)}</div>`;
  return page(ctx, { title: pageNo > 1 ? `${title} — صفحه ${faDigits(pageNo)}` : title, description: intro, canonical: canonical + (pageNo > 1 ? '?page=' + pageNo : ''), active, body });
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
  const filters = `<form class="lx-filters" action="/all-news" method="get"><label><span>جستجو</span><input type="search" name="q" value="${esc(params.q || '')}" placeholder="عبارت مورد نظر"></label><label><span>سرویس</span><select name="category"><option value="">همه سرویس‌ها</option>${CATEGORIES.map(c => `<option value="${c.slug}"${cat && cat.id === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><label><span>منطقه</span><select name="region"><option value="">همه مناطق</option>${REGIONS.map(r => `<option value="${r.slug}"${reg && reg.id === r.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label><button class="lx-btn lx-btn--gold" type="submit">اعمال</button>${cat || reg || q ? '<a class="lx-btn lx-btn--ghost" href="/all-news">حذف فیلترها</a>' : ''}</form>`;
  return listingPage(ctx, { title: 'همه خبرها', kicker: 'آرشیو نبض ساردو', intro: 'آرشیو کامل خبرهای منتشرشده به ترتیب زمان انتشار.', items, canonical: '/all-news', active: 'all', base: '/all-news', params: keep, filters });
}

function categoryPage(ctx, c, params) {
  const items = ctx.latest.filter(a => a.category === c.id);
  return listingPage(ctx, { title: 'اخبار ' + c.name, kicker: 'سرویس ' + c.name, intro: `تازه‌ترین خبرها و گزارش‌های ${c.name} از ساردوئیه و جنوب کرمان.`, items, canonical: '/category/' + c.slug, active: 'cat:' + c.id, base: '/category/' + c.slug, params: params.page ? { page: params.page } : {}, });
}

function regionPage(ctx, r, params) {
  const items = ctx.latest.filter(a => a.region === r.id);
  return listingPage(ctx, { title: 'اخبار ' + r.name, kicker: 'خبرهای محلی', intro: `آخرین رویدادها، گزارش‌ها و مطالبات مردم ${r.name}.`, items, canonical: '/local/' + r.slug, active: r.id === 'sarduiyeh' ? 'cat:sarduiyeh' : '', base: '/local/' + r.slug, params: params.page ? { page: params.page } : {} });
}

function searchPage(ctx, params) {
  const raw = String(params.q || '').slice(0, 120);
  const q = normalizeForSearch(raw);
  const items = q ? ctx.latest.filter(a => normalizeForSearch(fa(a.title) + ' ' + fa(a.deck) + ' ' + (Array.isArray(a.body?.fa) ? a.body.fa.join(' ') : '')).includes(q)) : [];
  ctx.query = raw;
  const keep = raw ? { q: raw } : {};
  if (params.page) keep.page = params.page;
  return listingPage(ctx, { title: raw ? `نتایج جستجو: «${raw}»` : 'جستجو', kicker: 'جستجو در نبض ساردو', intro: raw ? '' : 'عبارت مورد نظر را در کادر جستجوی بالای صفحه وارد کنید.', items, canonical: '/search', active: '', base: '/search', params: keep });
}

function articlePage(ctx, a) {
  const c = categoryOf(a);
  const title = fa(a.title);
  const deck = fa(a.deck);
  const paragraphs = readableParagraphs(a.body?.fa || []);
  const showDeck = deck && paragraphs.length && !normalizeForSearch(paragraphs[0]).startsWith(normalizeForSearch(deck).slice(0, 60)) && normalizeForSearch(deck) !== normalizeForSearch(title);
  const d = parseDate(a.publishedAt);
  const u = parseDate(a.updatedAt);
  const reg = REGION_BY_ID.get(a.region);
  const author = fa(a.author) || 'تحریریه نبض ساردو';
  const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  const v = visual(a, ctx);
  const url = storyUrl(a);
  const kicker = a.kicker && fa(a.kicker) && fa(a.kicker) !== 'None' ? fa(a.kicker) : '';
  const caption = fa(a.imageCaption);
  const gallery = (Array.isArray(a.gallery) ? a.gallery : []).map(x => (typeof x === 'string' ? x : x?.url || x?.src || '')).filter(Boolean).filter(s => s !== v.src);
  const related = ctx.latest.filter(x => x.id !== a.id && x.category === a.category).slice(0, 4);
  const more = related.length < 4 ? ctx.latest.filter(x => x.id !== a.id && !related.includes(x)).slice(0, 4 - related.length) : [];
  const meta = [
    `<span class="lx-byline">${esc(author)}</span>`,
    d ? `<time datetime="${esc(d.toISOString())}">${esc(persianDate(d, true))}</time>` : '',
    `<span>${faDigits(minutes)} دقیقه مطالعه</span>`,
    a.locationLabel || reg ? `<span>${esc(a.locationLabel || reg.name)}</span>` : '',
    u && d && u.getTime() - d.getTime() > 3600000 ? `<span>به‌روزرسانی ${esc(relativeTime(u, ctx.now))}</span>` : ''
  ].filter(Boolean).join(SEP);
  const video = a.videoUrl ? `<figure class="lx-article__video"><video controls preload="none" playsinline ${v.kind === 'photo' ? `poster="${esc(v.src)}"` : ''}><source src="${esc(a.videoUrl)}" type="${esc(a.videoType || 'video/mp4')}"></video></figure>` : '';
  const figure = video || `<figure class="lx-article__figure">${media(a, ctx, { size: 'hero', eager: true })}${caption ? `<figcaption>${esc(caption)}</figcaption>` : v.kind === 'illustration' ? '<figcaption>تصویرسازی نمادین مرتبط با موضوع خبر؛ عکس واقعی رویداد نیست.</figcaption>' : ''}</figure>`;
  const share = `<div class="lx-share" role="group" aria-label="اشتراک‌گذاری خبر">
<span class="lx-share__label">اشتراک‌گذاری</span>
<button type="button" class="lx-share__btn lx-share__btn--main" data-share-native><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 14v5h14v-5"/></svg>ارسال</button>
<a class="lx-share__btn" href="https://t.me/share/url?url=${encodeURIComponent(SITE + url)}&text=${encodeURIComponent(title)}" target="_blank" rel="noopener">تلگرام</a>
<a class="lx-share__btn" href="https://wa.me/?text=${encodeURIComponent(title + '\n' + SITE + url)}" target="_blank" rel="noopener">واتساپ</a>
<button type="button" class="lx-share__btn" data-copy-link><span data-copy-label>کپی پیوند</span></button>
<button type="button" class="lx-share__btn" data-article-instagram-post><span data-instagram-post-label>پست اینستاگرام</span></button>
<button type="button" class="lx-share__btn" data-article-text-story>استوری متن کامل</button>
</div>`;
  const body = `<div class="lx-progress" data-progress aria-hidden="true"><i></i></div>
<article class="lx-article" data-article-root data-article-title="${esc(title)}" data-article-url="${esc(url)}" data-article-canonical="${esc(SITE + url)}" data-article-image="${esc(v.kind === 'designed' ? '' : v.src)}" data-article-image-kind="${v.kind === 'photo' ? 'photo' : v.kind === 'illustration' ? 'illustration' : 'none'}" data-article-video="${esc(a.videoUrl || '')}" data-article-video-type="${esc(a.videoType || 'video/mp4')}" data-article-category-id="${esc(c.slug)}" data-article-lead="${esc(clip(deck || paragraphs[0] || '', 190))}">
<header class="lx-article__head">
<div class="lx-wrap lx-wrap--read">
<nav class="lx-crumbs" aria-label="مسیر"><a href="/">خانه</a><span aria-hidden="true">/</span><a href="/category/${c.slug}">${esc(c.name)}</a></nav>
<div class="lx-article__kickers"><a class="lx-chip article-category-pill" href="/category/${c.slug}"><span class="lang-fa">${esc(c.name)}</span></a>${kicker ? `<span class="lx-kicker">${esc(kicker)}</span>` : ''}</div>
<h1 class="lx-article__title"><span class="lang-fa">${esc(title)}</span></h1>
${showDeck ? `<p class="lx-article__deck article-deck"><span class="lang-fa">${esc(deck)}</span></p>` : ''}
<div class="lx-article__meta">${meta}</div>
</div>
</header>
<div class="lx-wrap lx-wrap--figure">${figure}</div>
<div class="lx-wrap lx-wrap--read lx-article__layout">
<div class="lx-article__body article-body"><div class="lang-fa lx-prose" dir="rtl">${paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}</div>
${gallery.length ? `<div class="lx-gallery">${gallery.map(s => `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="" loading="lazy" decoding="async"></a>`).join('')}</div>` : ''}
</div>
${share}
<aside class="lx-article__note"><b>${esc(author)}</b><span>${esc(fa(a.authorRole) || 'تحریریه')} · نبض ساردو</span><a href="/contact?subject=${encodeURIComponent('درخواست اصلاح خبر: ' + title)}">گزارش خطا یا درخواست اصلاح</a></aside>
</div>
</article>
<section class="lx-wrap lx-sec lx-related">${sectionHead('خبرهای مرتبط', '', '/category/' + c.slug, 'همه خبرهای ' + c.name)}<div class="lx-grid lx-grid--3">${[...related, ...more].slice(0, 3).map((x, i) => card(x, ctx, 'std', i)).join('')}</div></section>`;
  const schema = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: clip(title, 110), datePublished: d ? d.toISOString() : undefined,
    dateModified: (u || d) ? (u || d).toISOString() : undefined, author: { '@type': 'Organization', name: author },
    publisher: { '@type': 'Organization', name: 'نبض ساردو', logo: { '@type': 'ImageObject', url: SITE + '/assets/logo.svg' } },
    image: v.kind !== 'designed' ? [v.src.startsWith('http') ? v.src : SITE + v.src] : undefined, mainEntityOfPage: SITE + url, articleSection: c.name, inLanguage: 'fa-IR'
  };
  return page(ctx, {
    title, description: deck || paragraphs[0] || title, canonical: url, active: 'cat:' + c.id, body, bodyClass: 'lx-article-page',
    og: { type: 'article', title, image: v.kind !== 'designed' ? v.src : '', url }, schema,
    scripts: `<link rel="stylesheet" href="/assets/text-story.css"><script src="/assets/instagram-post.js" defer></script><script src="/assets/text-story.js" defer></script>`
  });
}

function simplePage(ctx, kind) {
  const pages = {
    about: { title: 'درباره نبض ساردو', kicker: 'ما کیستیم', html: '<p>نبض ساردو رسانه‌ای مستقل و محلی است که رویدادهای ساردوئیه، جیرفت، عنبرآباد، کهنوج و سراسر جنوب استان کرمان را دقیق، سریع و منصفانه روایت می‌کند.</p><p>تمرکز ما بر خبرهای محلی، مطالبات مردم، کشاورزی، آب‌وهوا، حوادث و فرهنگ منطقه است. هر خبر پیش از انتشار راستی‌آزمایی می‌شود و درخواست اصلاح از طریق صفحه تماس پیگیری می‌شود.</p><p><a class="lx-btn lx-btn--gold" href="/send-news">ارسال خبر مردمی</a> <a class="lx-btn lx-btn--ghost" href="/contact">تماس با تحریریه</a></p>' },
    'editorial-policy': { title: 'سیاست تحریریه', kicker: 'اصول حرفه‌ای', html: '<p>نبض ساردو خبر را از منابع رسمی، خبرنگاران محلی و گزارش‌های مردمی دریافت می‌کند و پیش از انتشار، صحت آن را بررسی می‌کند.</p><ul><li>آگهی ترحیم، پیام‌های شخصی و محتوای تبلیغاتی به‌عنوان خبر منتشر نمی‌شود.</li><li>تصویرسازی‌های نمادین با برچسب «تصویرسازی» از عکس واقعی متمایز می‌شوند.</li><li>هر خطای گزارش‌شده بررسی و در صورت تأیید اصلاح می‌شود.</li><li>حریم خصوصی افراد، به‌ویژه کودکان و قربانیان حوادث، رعایت می‌شود.</li></ul>' }
  };
  const p = pages[kind];
  const body = `<section class="lx-pagehead"><div class="lx-wrap"><nav class="lx-crumbs" aria-label="مسیر"><a href="/">خانه</a><span aria-hidden="true">/</span><span>${esc(p.title)}</span></nav><span class="lx-kicker">${esc(p.kicker)}</span><h1>${esc(p.title)}</h1></div></section><div class="lx-wrap lx-wrap--read"><div class="lx-glass lx-prose lx-static">${p.html}</div></div>`;
  return page(ctx, { title: p.title, canonical: '/' + kind, body });
}

/**
 * @param {string} pathname decoded path
 * @param {URLSearchParams} searchParams
 * @param {{articles:object[], config?:object, now?:Date, preview?:boolean, version?:string}} data
 */
export function renderLuxe(pathname, searchParams, data) {
  const p = String(pathname || '/').replace(/\/+$/, '') || '/';
  const params = Object.fromEntries(searchParams || []);
  const look = lookOf(params);
  const ctx = { now: data.now || new Date(), preview: !!data.preview, version: data.version || LUXE_VERSION, config: data.config || {}, query: '', blank: data.blank instanceof Set ? data.blank : null, look };
  ctx.latest = sortByDate((data.articles || []).filter(a => !a.status || a.status === 'published'));
  const ok = html => ({ status: 200, html: carryLook(html, lookParam(params)) });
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
    const a = data.article || findArticle(ctx.latest, m[1]);
    return a ? ok(articlePage(ctx, a)) : null;
  }
  return null;
}

export function notFoundLuxe(data) {
  const look = lookOf(data.params || {});
  const ctx = { now: data.now || new Date(), preview: !!data.preview, version: data.version || LUXE_VERSION, latest: sortByDate(data.articles || []), query: '', look };
  const body = `<section class="lx-pagehead"><div class="lx-wrap"><span class="lx-kicker">خطای ۴۰۴</span><h1>این صفحه پیدا نشد</h1><p>ممکن است خبر حذف شده یا نشانی آن تغییر کرده باشد.</p><p><a class="lx-btn lx-btn--gold" href="/">بازگشت به صفحه اصلی</a></p></div></section><div class="lx-wrap lx-sec"><div class="lx-grid lx-grid--3">${ctx.latest.slice(0, 3).map((a, i) => card(a, ctx, 'std', i)).join('')}</div></div>`;
  return { status: 404, html: carryLook(page(ctx, { title: 'صفحه پیدا نشد', canonical: '/', body }), lookParam(data.params || {})) };
}
