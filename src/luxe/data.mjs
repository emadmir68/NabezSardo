// Nabz Sardo "Luxe Glass 2026" presentation — shared data helpers.
// Pure functions: no bindings, no I/O. Used by the production Worker and the isolated preview.

// Each desk has one deliberate editorial colour (deep enough for white text, WCAG AA) and a motif
// for its designed typographic cover. The palette is the site's colour; photos stay untouched.
export const CATEGORIES = [
  { id: 'sarduiyeh', slug: 'sardouiyeh', name: 'ساردوئیه', motif: 'contour', color: '#0f6b63', hue: 174 },
  { id: 'incidents', slug: 'incidents', name: 'حوادث', motif: 'ripple', color: '#b42318', hue: 4 },
  { id: 'weather', slug: 'weather', name: 'آب‌وهوا', motif: 'rain', color: '#0b5f8f', hue: 202 },
  { id: 'social', slug: 'social', name: 'اجتماعی', motif: 'girih', color: '#34489a', hue: 228 },
  { id: 'politics', slug: 'politics', name: 'سیاسی', motif: 'arch', color: '#6a2c68', hue: 302 },
  { id: 'culture', slug: 'culture', name: 'فرهنگی', motif: 'star', color: '#9a4f0c', hue: 28 },
  { id: 'sports', slug: 'sports', name: 'ورزش', motif: 'track', color: '#2c7239', hue: 132 },
  { id: 'agriculture', slug: 'agriculture', name: 'کشاورزی', motif: 'palm', color: '#5f6b12', hue: 68 },
  { id: 'short-news', slug: 'short-news', name: 'خبر کوتاه', motif: 'pulse', color: '#1d2a45', hue: 222 },
  { id: 'opinion', slug: 'opinion', name: 'یادداشت', motif: 'quote', color: '#a8401c', hue: 16 }
];
export const CATEGORY_BY_ID = new Map(CATEGORIES.map(c => [c.id, c]));
export const CATEGORY_BY_SLUG = new Map(CATEGORIES.map(c => [c.slug, c]));
// Older database category ids that still appear in links.
const LEGACY_SLUGS = { 'city-village': 'social', kerman: 'social', tourism: 'culture', video: 'culture' };

export const REGIONS = [
  { id: 'sarduiyeh', slug: 'sardouiyeh', name: 'ساردوئیه' },
  { id: 'jiroft', slug: 'jiroft', name: 'جیرفت' },
  { id: 'anbarabad', slug: 'anbarabad', name: 'عنبرآباد' },
  { id: 'kahnuj', slug: 'kahnuj', name: 'کهنوج' },
  { id: 'south-kerman', slug: 'south-kerman', name: 'جنوب کرمان' }
];
export const REGION_BY_SLUG = new Map(REGIONS.map(r => [r.slug, r]));
export const REGION_BY_ID = new Map(REGIONS.map(r => [r.id, r]));

export function categoryForSlug(slug) {
  const s = String(slug || '').toLowerCase();
  return CATEGORY_BY_SLUG.get(s) || CATEGORY_BY_ID.get(s) || CATEGORY_BY_ID.get(LEGACY_SLUGS[s]) || null;
}
export function categoryOf(a) {
  return CATEGORY_BY_ID.get(String(a?.category || '')) || CATEGORY_BY_ID.get('social');
}

export const fa = v => (v && typeof v === 'object' ? String(v.fa || '') : String(v || ''));

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function parseDate(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?[^()]*\(UTC([+-]\d{2}):(\d{2})\)/i);
  if (m) {
    let h = Number(m[4]) % 12;
    if (/pm/i.test(m[6] || '')) h += 12;
    if (!m[6]) h = Number(m[4]);
    const iso = `${m[1]}-${m[2]}-${m[3]}T${String(h).padStart(2, '0')}:${m[5]}:00${m[7]}:${m[8]}`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const faDigits = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
export { faDigits };

export function persianDate(d, withTime = false) {
  if (!d) return '';
  try {
    const opts = { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', year: 'numeric' };
    if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit', hour12: false });
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', opts).format(d);
  } catch {
    return faDigits(d.toISOString().slice(0, 10));
  }
}
export function persianWeekdayDate(d) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d).map(x => [x.type, x.value]));
    return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}`;
  } catch { return persianDate(d); }
}
export function relativeTime(d, now = new Date()) {
  if (!d) return '';
  const diff = Math.max(0, now.getTime() - d.getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'هم‌اکنون';
  if (min < 60) return faDigits(min) + ' دقیقه پیش';
  const h = Math.floor(min / 60);
  if (h < 24) return faDigits(h) + ' ساعت پیش';
  const days = Math.floor(h / 24);
  if (days < 7) return faDigits(days) + ' روز پیش';
  return persianDate(d);
}

const FALLBACK_IMAGE = /(?:auto-cover-|news-cover|placeholder|\/assets\/gemini-design\/|\/src\/assets\/images\/|hero_[a-z_]+_\d+|hero-mosque|header-mosque)/i;
export function isRealImage(url) {
  const u = String(url || '').trim();
  if (!u) return false;
  if (/^data:/i.test(u) || /\.svg(?:\?|$)/i.test(u)) return false;
  return !FALLBACK_IMAGE.test(u);
}

// Real photograph only (cover, then gallery): AI illustrations are never used as covers.
export function photoOf(a) {
  if (isRealImage(a.coverImage)) return a.coverImage;
  const g = (Array.isArray(a.gallery) ? a.gallery : []).map(x => (typeof x === 'string' ? x : x?.url || x?.src || '')).find(isRealImage);
  return g || '';
}

// Picks the strongest visual: real photo → gallery photo → labelled AI illustration → designed cover.
export function visualOf(a) {
  if (isRealImage(a.coverImage)) return { kind: 'photo', src: a.coverImage };
  const g = (Array.isArray(a.gallery) ? a.gallery : []).map(x => (typeof x === 'string' ? x : x?.url || x?.src || '')).find(isRealImage);
  if (g) return { kind: 'photo', src: g };
  if (a.illustrationUrl && !/\.svg(?:\?|$)/i.test(a.illustrationUrl)) return { kind: 'illustration', src: a.illustrationUrl };
  return { kind: 'designed', src: '' };
}

export function hashOf(s) {
  let h = 2166136261 >>> 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  return h;
}

export function storyUrl(a) {
  const code = a.shortCode || a.id || a.slug;
  return '/news/' + encodeURIComponent(String(code));
}

export function normalizeForSearch(s) {
  return String(s || '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u065F\u0640]/g, '').replace(/[\u200c\u200f\u200e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut) + '…';
}

// Presentation-only paragraphing: long single blocks are split at sentence ends. Text is unchanged.
export function readableParagraphs(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : [list]) {
    const p = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!p) continue;
    if (p.length < 560) { out.push(p); continue; }
    const sentences = p.match(/[^.!?؟]+(?:[.!?؟]+(?=\s|$)|$)\s*/g) || [p];
    let buf = '';
    for (const s of sentences) {
      buf += s;
      if (buf.length > 340) { out.push(buf.trim()); buf = ''; }
    }
    if (buf.trim()) {
      if (buf.trim().length < 120 && out.length) out[out.length - 1] += ' ' + buf.trim();
      else out.push(buf.trim());
    }
  }
  return out;
}

export function sortByDate(list) {
  return [...list].map(a => ({ a, t: parseDate(a.publishedAt)?.getTime() || 0 }))
    .sort((x, y) => y.t - x.t).map(x => x.a);
}

export function findArticle(list, key) {
  const k = String(key || '');
  let decoded = k;
  try { decoded = decodeURIComponent(k); } catch {}
  return list.find(a => a.shortCode === k || a.id === k || a.slug === k || a.slug === decoded || a.id === decoded) || null;
}
