/* Nabz Sardo media engine — Vision Glass 2027.
 * One renderer for every shareable image and video the site makes: Instagram Reels (1080×1920 MP4),
 * Story posters (1080×1920), feed posts (1080×1350 and 1080×1080) and full-text Story pages.
 * Everything runs in the reader's browser (never on the Worker). Layout helpers are pure and shared with
 * the Node regression tests; drawing and encoding only run where a canvas exists.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ constants */
  const FONT = '"NabzVazir", Vazirmatn, Tahoma, sans-serif';
  const FONT_URL = '/assets/luxe/fonts/vazirmatn-var.woff2';
  const SITE = 'nabzesardo.ir';
  const WORDMARK = 'نبض ساردو';
  const TAGLINE = 'روایت زنده ساردوئیه، جیرفت و جنوب کرمان';
  // The living colour field behind every template (same family as public/assets/luxe/nabz.css).
  const FIELD = { base: '#1e3f8e', base2: '#2a2f8f', teal: '#14a8c4', violet: '#7c4ef0', rose: '#e45096', amber: '#f69852', sky: '#4f8cf0' };
  const INK = '#0b1630', INK2 = '#26324f', INK3 = '#46526e';
  // Desk palettes: deep ink (text on light glass) + a three-colour light field (src/luxe/data.mjs).
  const DESKS = {
    sardouiyeh: { name: 'ساردوئیه', ink: '#0b6e6e', g: ['#0e9f9a', '#38d6c4', '#2a5fe0'] },
    incidents: { name: 'حوادث', ink: '#b3261e', g: ['#d6363a', '#ff9353', '#7d1f63'] },
    weather: { name: 'آب‌وهوا', ink: '#0b5ea8', g: ['#1f6fe0', '#2fc6e0', '#6a4ff0'] },
    social: { name: 'اجتماعی', ink: '#3446a8', g: ['#3d5ce0', '#9a63f2', '#22b4d0'] },
    politics: { name: 'سیاسی', ink: '#6b2fa8', g: ['#6d3ae6', '#d0458a', '#2f2c8f'] },
    culture: { name: 'فرهنگی', ink: '#a14a0d', g: ['#ee8a2a', '#e65a82', '#8a3fd6'] },
    sports: { name: 'ورزش', ink: '#14733f', g: ['#14a868', '#2cd3b0', '#1f6fe0'] },
    agriculture: { name: 'کشاورزی', ink: '#4d6b0a', g: ['#6fb51c', '#f0b52e', '#178a5a'] },
    'short-news': { name: 'خبر کوتاه', ink: '#3a35b8', g: ['#4f46e5', '#14b8d6', '#a855f7'] },
    opinion: { name: 'یادداشت و مطالبه', ink: '#a8401c', g: ['#ea6a1c', '#f0457a', '#7a2c8f'] }
  };
  const DESK_ALIAS = { sarduiyeh: 'sardouiyeh', 'city-village': 'social', kerman: 'social', tourism: 'culture', video: 'culture' };
  /* Output formats. `safe` is where text may sit: Instagram draws its own UI over the rest
     (Reels: top bar and the caption/actions column at the bottom-right; Stories: profile bar and reply bar). */
  const FORMATS = {
    reel: { w: 1080, h: 1920, safe: { top: 250, bottom: 1460, left: 96, right: 952 } },
    story: { w: 1080, h: 1920, safe: { top: 230, bottom: 1650, left: 90, right: 990 } },
    post45: { w: 1080, h: 1350, safe: { top: 40, bottom: 1310, left: 40, right: 1040 } },
    post11: { w: 1080, h: 1080, safe: { top: 40, bottom: 1040, left: 40, right: 1040 } }
  };
  const VARIANTS = [
    { id: 'glass', name: 'شیشه‌ای' },
    { id: 'immersive', name: 'تمام‌قاب' },
    { id: 'headline', name: 'تیتر درخشان' }
  ];

  /* ------------------------------------------------------------------ text helpers (pure) */
  function clean(value) { return String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/[ \t\r]+/g, ' ').trim(); }
  // Times and ratios never get a space after the colon (9:30, not 9: 30).
  function fixColon(value) { return String(value || '').replace(/([0-9۰-۹٠-٩]) *: +(?=[0-9۰-۹٠-٩])/g, '$1:'); }
  function faDigits(value) { return String(value).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]); }
  function deskOf(slug) {
    const s = String(slug || '').toLowerCase();
    const id = DESKS[s] ? s : DESK_ALIAS[s] && DESKS[DESK_ALIAS[s]] ? DESK_ALIAS[s] : 'social';
    return Object.assign({ id }, DESKS[id]);
  }
  function graphemes(value) {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') return Array.from(new Intl.Segmenter('fa', { granularity: 'grapheme' }).segment(value), x => x.segment);
    return Array.from(value);
  }
  /* Word wrap that keeps every Persian word whole (the browser shapes each whole line at once, so joins,
     numbers and embedded Latin keep their order). Only a single word wider than the line is split, by grapheme. */
  function wrapText(value, maxWidth, measure) {
    const result = []; let line = '';
    function flush() { if (line) { result.push(line); line = ''; } }
    for (const paragraph of String(value || '').split(/\n+/)) {
      for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (measure(next) <= maxWidth) { line = next; continue; }
        flush();
        if (measure(word) <= maxWidth) { line = word; continue; }
        for (const part of graphemes(word)) {
          if (line && measure(line + part) > maxWidth) flush();
          line += part;
        }
      }
      flush();
    }
    return result;
  }
  // Narrow the measure while the line count stays the same, so the last line is never a lone word.
  function balance(text, maxWidth, measure, count) {
    if (count < 2) return wrapText(text, maxWidth, measure);
    let low = maxWidth * 0.55, high = maxWidth;
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) / 2;
      if (wrapText(text, mid, measure).length === count) high = mid; else low = mid;
    }
    return wrapText(text, high, measure);
  }
  /* Fit text into at most `maxLines` lines, trying each size from largest to smallest. At the smallest size,
     the last line ends with an ellipsis instead of overflowing. Never returns a line wider than maxWidth. */
  function fitText(text, opts) {
    const { maxWidth, maxLines, sizes, measure } = opts;
    const t = clean(fixColon(text));
    if (!t) return { size: sizes[sizes.length - 1], lines: [], clipped: false };
    const lh = opts.lineHeight || 1.4;
    const cap = size => Math.max(1, Math.min(maxLines, opts.maxHeight ? Math.floor((opts.maxHeight + size * (lh - 1)) / (size * lh)) : maxLines));
    for (const size of sizes) {
      const m = s => measure(s, size);
      const lines = wrapText(t, maxWidth, m);
      if (lines.length <= cap(size)) return { size, lines: opts.balance === false ? lines : balance(t, maxWidth, m, lines.length), clipped: false };
    }
    const size = sizes[sizes.length - 1], m = s => measure(s, size), max = cap(size);
    const lines = wrapText(t, maxWidth, m).slice(0, max);
    let last = lines[max - 1] || '';
    while (last && m(last + '…') > maxWidth) last = last.split(' ').slice(0, -1).join(' ') || last.slice(0, -1);
    lines[max - 1] = last.replace(/[،,؛:.\s]+$/, '') + '…';
    return { size, lines, clipped: true };
  }
  function sentences(text) {
    const t = clean(fixColon(text));
    if (!t) return [];
    return (t.match(/[^.!?؟؛]+(?:[.!?؟؛]+|$)/g) || [t]).map(s => s.trim()).filter(Boolean);
  }
  // The lead for social templates: the deck, or the first paragraph, never a repeat of the headline.
  function leadOf(input) {
    const title = clean(input.title);
    const norm = s => clean(s).replace(/[\s\u200c.،:؛!؟?…«»"]+/g, '');
    for (const c of [input.lead, ...(input.paragraphs || [])]) {
      const v = clean(c);
      if (v && norm(v) !== norm(title) && !(norm(title).length > 12 && norm(v) === norm(title).slice(0, norm(v).length))) return v;
    }
    return '';
  }
  // Up to `limit` characters of whole sentences for the Reel summary.
  function summaryOf(input, limit) {
    const out = []; let n = 0;
    // A deck cut short with an ellipsis is a teaser: read the full paragraphs first and skip cut sentences.
    const lead = leadOf(input), cut = /…|\.\.\./.test(lead);
    const src = (cut ? [...(input.paragraphs || []), lead] : [lead, ...(input.paragraphs || [])]).filter(Boolean);
    const seen = new Set();
    for (const p of src) for (const s of sentences(p)) {
      const k = s.replace(/[\s\u200c]+/g, '');
      if (/…|\.\.\./.test(s)) continue;
      if (seen.has(k) || k === clean(input.title).replace(/[\s\u200c]+/g, '')) continue;
      seen.add(k);
      if (n && n + s.length > limit) return out.join(' ');
      out.push(s); n += s.length + 1;
      if (n >= limit) return out.join(' ');
    }
    return out.join(' ');
  }
  function parseDate(value) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const s = String(value || '').trim();
    if (!s) return null;
    const m = s.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?[^()]*\(UTC([+-]\d{2}):(\d{2})\)/i);
    if (m) {
      let h = Number(m[4]);
      if (m[6]) { h %= 12; if (/pm/i.test(m[6])) h += 12; }
      const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${String(h).padStart(2, '0')}:${m[5]}:00${m[7]}:${m[8]}`);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function persianDate(value) {
    const d = parseDate(value);
    if (!d) return '';
    try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', year: 'numeric' }).format(d); } catch { return ''; }
  }
  function caption(input) {
    const lead = leadOf(input);
    const tags = ['#نبض_ساردو'];
    const place = clean(input.place).replace(/\s+/g, '_');
    if (place) tags.push('#' + place);
    tags.push('#جنوب_کرمان');
    return [clean(input.title), lead, '🔗 متن کامل خبر در نبض ساردو:\n' + input.url, tags.join(' ')].filter(Boolean).join('\n\n');
  }
  function fileBase(input) {
    const code = String(input.code || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 26);
    return 'nabz-sardo' + (code ? '-' + code : '');
  }

  /* ------------------------------------------------------------------ Reel plan (pure) */
  const REEL = { fps: 30, intro: 2.6, outro: 3.6, headline: 4.2, page: 4.4, perLine: 0.32, min: 15, max: 30 };
  /* The Reel's timeline: intro (wordmark + heartbeat), headline, one to three summary pages, outro (site + CTA).
     A digest Reel shows up to four headlines instead of a summary. Always 15–30 seconds. */
  function planReel(input, measure) {
    const m = (s, size, weight) => measure(s, size, weight || 900);
    const digest = Array.isArray(input.items) && input.items.length > 0;
    const scenes = [];
    let t = REEL.intro;
    if (digest) {
      const items = input.items.slice(0, 4);
      const per = Math.max(4.2, Math.min(6, (REEL.min - REEL.intro - REEL.outro) / items.length));
      items.forEach((item, i) => {
        const head = fitText(item.title, { maxWidth: 820, maxLines: 4, maxHeight: 320, lineHeight: 1.42, sizes: [66, 62, 58, 54, 50, 46], measure: (s, z) => m(s, z) });
        scenes.push({ kind: 'item', index: i, count: items.length, start: t, end: t + per, head });
        t += per;
      });
    } else {
      const head = fitText(input.title, { maxWidth: 820, maxLines: 4, maxHeight: 320, lineHeight: 1.42, sizes: [72, 68, 64, 60, 56, 52, 48], measure: (s, z) => m(s, z) });
      const small = fitText(input.title, { maxWidth: 820, maxLines: 2, sizes: [44, 42, 40, 38], measure: (s, z) => m(s, z, 800) });
      scenes.push({ kind: 'headline', start: t, end: t + REEL.headline, head });
      t += REEL.headline;
      // Summary pages break at sentence ends: up to five lines a page, three pages at most.
      const text = summaryOf(input, 420), per = 5, pages = [];
      let page = [];
      for (const sentence of sentences(text)) {
        const rows = wrapText(sentence, 820, s => measure(s, 42, 500));
        if (page.length && page.length + rows.length > per) { pages.push(page); page = []; }
        for (const r of rows) { if (page.length === per) { pages.push(page); page = []; } page.push(r); }
      }
      if (page.length) pages.push(page);
      // No page holds a single orphan line: borrow the previous page's last line.
      for (let i = 1; i < pages.length; i++) if (pages[i].length === 1 && pages[i - 1].length >= 3) pages[i].unshift(pages[i - 1].pop());
      if (pages.length > 3) {
        pages.length = 3;
        const last = pages[2]; let tail = last[last.length - 1];
        while (tail && measure(tail + '…', 42, 500) > 820) tail = tail.split(' ').slice(0, -1).join(' ');
        last[last.length - 1] = tail.replace(/[،,؛:.\s]+$/, '') + '…';
      }
      pages.forEach((rows, i) => {
        const d = Math.min(6, REEL.page + rows.length * REEL.perLine);
        scenes.push({ kind: 'summary', index: i, count: pages.length, start: t, end: t + d, rows, small });
        t += d;
      });
      // A short story holds its headline/summary longer rather than ending before 15 seconds.
      const missing = REEL.min - (t + REEL.outro);
      if (missing > 0) {
        const share = missing / scenes.length;
        let shift = 0;
        for (const s of scenes) { s.start += shift; shift += share; s.end += shift; }
        t += missing;
      }
    }
    const duration = Math.min(REEL.max, Math.max(REEL.min, t + REEL.outro));
    const outroStart = duration - REEL.outro;
    for (const s of scenes) { if (s.end > outroStart) s.end = outroStart; }
    return { digest, duration, fps: REEL.fps, frames: Math.round(duration * REEL.fps), intro: [0, REEL.intro], outro: [outroStart, duration], scenes: scenes.filter(s => s.end - s.start > 0.5) };
  }

  /* ------------------------------------------------------------------ full-text Story pages (pure) */
  const PAGE = { width: 1080, height: 1920, top: 346, bottom: 1650, measure: 820 };
  function storyParagraphs(input) {
    const body = String(input.body || '').split(/\n+/).map(clean).filter(Boolean);
    const lead = clean(input.lead);
    const first = body.join(' ').replace(/\s+/g, ' ').trim();
    if (lead && !(first === lead || first.startsWith(lead + ' '))) body.unshift(lead);
    return body;
  }
  function paginateStory(input, measure) {
    const blocks = [];
    if (clean(input.title)) blocks.push({ text: input.title, kind: 'title', font: 76, height: 110, weight: 800 });
    storyParagraphs(input).forEach(text => blocks.push({ text, kind: 'body', font: 52, height: 78, weight: 500 }));
    const pages = []; let page = { items: [] }, y = PAGE.top;
    function nextPage() { if (page.items.length) pages.push(page); page = { items: [] }; y = PAGE.top; }
    blocks.forEach((block, index) => {
      if (index && page.items.length) y += 22;
      const lines = wrapText(block.text, PAGE.measure, text => measure(text, block.font, block.weight));
      for (const [lineIndex, text] of lines.entries()) {
        if (y + block.height > PAGE.bottom) nextPage();
        page.items.push(Object.assign({}, block, { text, y, justify: block.kind === 'body' && lineIndex < lines.length - 1 }));
        y += block.height;
      }
    });
    nextPage();
    return pages.length ? pages : [{ items: [] }];
  }
  // Keep the whole shaped line together; hair spaces widen the word gaps evenly.
  function justifyText(text, maxWidth, measure) {
    const gaps = (text.match(/ /g) || []).length, extra = maxWidth - measure(text);
    if (!gaps || extra <= 0 || extra / gaps > 52) return text;
    const step = measure(' \u200a') - measure(' ');
    if (!(step > 0)) return text;
    for (let count = Math.floor(extra / step); count > 0; count--) {
      let gap = 0;
      const padded = text.replace(/ /g, () => { const before = Math.floor(gap * count / gaps); gap++; return ' ' + '\u200a'.repeat(Math.floor(gap * count / gaps) - before); });
      if (measure(padded) <= maxWidth) return padded;
    }
    return text;
  }
  function extractText(node) {
    if (!node) return '';
    const blockTags = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'TR', 'TABLE', 'PRE', 'FIGCAPTION', 'TD', 'TH']);
    function visit(n) {
      if (n.nodeType === 3) return n.nodeValue || '';
      if (n.nodeType !== 1) return '';
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(n.tagName) || n.hidden || (n.getAttribute && n.getAttribute('aria-hidden') === 'true')) return '';
      if (n.tagName === 'BR') return '\n';
      const text = Array.from(n.childNodes || []).map(visit).join('');
      return blockTags.has(n.tagName) ? '\n' + text + '\n' : text;
    }
    return visit(node).replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function zipFiles(files) {
    const chunks = [], directory = []; let offset = 0;
    for (const file of files) {
      const name = new TextEncoder().encode(file.name), data = new Uint8Array(await file.arrayBuffer()), crc = crc32(data);
      const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x800, true);
      lv.setUint16(12, 33, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); local.set(name, 30);
      const entry = new Uint8Array(46 + name.length), ev = new DataView(entry.buffer);
      ev.setUint32(0, 0x02014b50, true); ev.setUint16(4, 20, true); ev.setUint16(6, 20, true); ev.setUint16(8, 0x800, true);
      ev.setUint16(14, 33, true); ev.setUint32(16, crc, true); ev.setUint32(20, data.length, true); ev.setUint32(24, data.length, true);
      ev.setUint16(28, name.length, true); ev.setUint32(42, offset, true); entry.set(name, 46);
      chunks.push(local, data); directory.push(entry); offset += local.length + data.length;
    }
    if (files.length > 65535 || offset > 0xffffffff) throw new Error('story-archive-too-large');
    const size = directory.reduce((n, x) => n + x.length, 0), end = new Uint8Array(22), view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true); view.setUint16(8, files.length, true); view.setUint16(10, files.length, true);
    view.setUint32(12, size, true); view.setUint32(16, offset, true);
    return new Blob([...chunks, ...directory, end], { type: 'application/zip' });
  }
  /* The digest Reel: the newest Tehran publication day, no drafts, no future items, no repeated headline. */
  function dailyHeadlines(articles, locale, now) {
    const loc = locale || 'fa', at = now == null ? Date.now() : now;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
    const title = a => clean(a && a.title && typeof a.title === 'object' ? a.title[loc] : a && a.title);
    const when = a => { const d = parseDate(a.publishedAt); return d ? d.getTime() : NaN; };
    const ready = (articles || []).filter(a => a && a.status === 'published' && when(a) <= at && title(a)).sort((a, b) => when(b) - when(a));
    if (!ready.length) return [];
    const date = day.format(new Date(when(ready[0])));
    const seen = new Set();
    return ready.filter(a => {
      const k = title(a).replace(/[\s\u200c]+/g, '');
      if (seen.has(k) || day.format(new Date(when(a))) !== date) return false;
      seen.add(k); return true;
    }).slice(0, 4);
  }

  /* ------------------------------------------------------------------ daily roundup Reel (pure)
     A day is a Tehran calendar day (Asia/Tehran, 00:00–24:00). Only published, already-public stories,
     never future-dated, never the same headline twice. */
  const ROUNDUP = { fps: 30, intro: 3.2, outro: 3.8, per: 5, perChoices: [4, 5, 6], minPer: 3, maxPer: 8, max: 90, warn: 60, fade: 0.45 };
  const TEHRAN_PARTS = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : null;
  function toDate(value) { return typeof value === 'number' ? (Number.isFinite(value) ? new Date(value) : null) : parseDate(value); }
  function tehranParts(value) {
    const d = toDate(value);
    if (!d || !TEHRAN_PARTS) return null;
    const p = {}; for (const x of TEHRAN_PARTS.formatToParts(d)) p[x.type] = x.value;
    return { day: p.year + '-' + p.month + '-' + p.day, time: (p.hour === '24' ? '00' : p.hour) + ':' + p.minute };
  }
  // 'YYYY-MM-DD' of the Tehran day the moment falls on ('' when unreadable).
  function tehranDay(value) { const p = tehranParts(value); return p ? p.day : ''; }
  function shiftDay(key, delta) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + delta)).toISOString().slice(0, 10);
  }
  const storyTitle = (a, loc) => clean(a && a.title && typeof a.title === 'object' ? a.title[loc || 'fa'] : a && a.title);
  const storyTime = a => { const d = parseDate(a && a.publishedAt); return d ? d.getTime() : NaN; };
  const titleKey = s => clean(s).replace(/[\s\u200c.،:؛!؟?…«»"]+/g, '');
  function publicStories(articles, at, loc) {
    const seen = new Set();
    return (articles || []).filter(a => a && a.status === 'published' && storyTitle(a, loc) && storyTime(a) <= at)
      .sort((a, b) => storyTime(b) - storyTime(a))
      .filter(a => { const k = titleKey(storyTitle(a, loc)); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  // Every public story of one Tehran day, newest first.
  function dayStories(articles, key, opts) {
    const o = opts || {}, at = o.now == null ? Date.now() : o.now;
    return publicStories(articles, at, o.locale).filter(a => tehranDay(storyTime(a)) === key);
  }
  // The days the picker offers: today and yesterday always, then the recent days that have stories (newest first).
  function recentDays(articles, opts) {
    const o = opts || {}, at = o.now == null ? Date.now() : o.now, limit = o.limit || 14, span = o.span || 30;
    const today = tehranDay(at), oldest = shiftDay(today, -span), counts = new Map();
    for (const a of publicStories(articles, at, o.locale)) { const k = tehranDay(storyTime(a)); if (k >= oldest) counts.set(k, (counts.get(k) || 0) + 1); }
    const keys = new Set([today, shiftDay(today, -1), ...[...counts.keys()].sort().reverse()]);
    return [...keys].sort().reverse().slice(0, Math.max(2, limit)).map(key => Object.assign({ key, count: counts.get(key) || 0 }, dayInfo(key, at)));
  }
  // Labels for one day: «خبرهای امروز» / «خبرهای دیروز» / «خبرهای روز», the Persian date and weekday.
  function dayInfo(key, now) {
    const at = now == null ? Date.now() : now, today = tehranDay(at);
    const rel = key === today ? 'today' : key === shiftDay(today, -1) ? 'yesterday' : '';
    const noon = new Date(key + 'T12:00:00+03:30');
    let date = '', short = '', weekday = '';
    try {
      date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', year: 'numeric' }).format(noon);
      short = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' }).format(noon);
      weekday = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long' }).format(noon);
    } catch { /* keep blanks */ }
    return { rel, label: rel === 'today' ? 'خبرهای امروز' : rel === 'yesterday' ? 'خبرهای دیروز' : 'خبرهای روز', chip: rel === 'today' ? 'امروز' : rel === 'yesterday' ? 'دیروز' : short, date, short, weekday };
  }
  // Publication time on the Tehran clock (۲۱:۴۱), no space after the colon.
  function tehranTime(value) { const p = tehranParts(value); return p ? faDigits(p.time) : ''; }

  /* Selection model for the builder: an ordered list of ids plus the picked ones. Every call returns a new state. */
  function selInit(ids, picked) { const order = Array.from(new Set((ids || []).map(String))); return { order, picked: new Set((picked == null ? order : picked).map(String).filter(id => order.includes(id))) }; }
  function selToggle(s, id, on) { const p = new Set(s.picked), k = String(id); if (!s.order.includes(k)) return s; if (on == null ? !p.has(k) : on) p.add(k); else p.delete(k); return { order: s.order.slice(), picked: p }; }
  function selAll(s) { return { order: s.order.slice(), picked: new Set(s.order) }; }
  function selNone(s) { return { order: s.order.slice(), picked: new Set() }; }
  function selMoveTo(s, from, to) {
    const order = s.order.slice(), n = order.length;
    if (from < 0 || from >= n) return { order, picked: new Set(s.picked) };
    const t = Math.max(0, Math.min(n - 1, to)); const [x] = order.splice(from, 1); order.splice(t, 0, x);
    return { order, picked: new Set(s.picked) };
  }
  function selMove(s, id, delta) { const i = s.order.indexOf(String(id)); return i < 0 ? s : selMoveTo(s, i, i + delta); }
  function selChosen(s) { return s.order.filter(id => s.picked.has(id)); }

  function roundupPer(per) { const v = Number(per); return Number.isFinite(v) ? Math.max(ROUNDUP.minPer, Math.min(ROUNDUP.maxPer, v)) : ROUNDUP.per; }
  // How many stories fit in Instagram's 90-second limit at `per` seconds each.
  function roundupLimit(per) { return Math.max(1, Math.floor((ROUNDUP.max - ROUNDUP.intro - ROUNDUP.outro) / roundupPer(per) + 1e-9)); }
  function roundupDuration(count, per) { return ROUNDUP.intro + Math.max(0, count) * roundupPer(per) + ROUNDUP.outro; }
  /* The roundup timeline: intro (wordmark, heartbeat, «خبرهای امروز» and the date), one segment per story in the
     chosen order, outro (nabzesardo.ir). Each segment's text block is laid out here so tests can check the safe zone. */
  function planRoundup(input, measure, opts) {
    const o = opts || {}, per = roundupPer(o.per == null ? input.per : o.per), withSummary = o.summary == null ? input.summary !== false : !!o.summary;
    const all = Array.isArray(input.items) ? input.items.filter(it => it && clean(it.title)) : [];
    const limit = roundupLimit(per), items = all.slice(0, limit);
    const S = FORMATS.reel.safe, bottom = S.bottom, minTop = 820;
    const scenes = []; let t = ROUNDUP.intro;
    items.forEach((item, i) => {
      const head = fitText(item.title, { maxWidth: 820, maxLines: 4, maxHeight: 340, lineHeight: 1.4, sizes: [68, 64, 60, 56, 52, 48, 46], measure: (s, z) => measure(s, z, 900) });
      const text = withSummary ? summaryOf(item, 170) : '';
      let sum = text ? fitText(text, { maxWidth: 820, maxLines: head.lines.length >= 4 ? 1 : 2, lineHeight: 1.6, sizes: [36, 34, 32], measure: (s, z) => measure(s, z, 500) }) : null;
      if (sum && !sum.lines.length) sum = null;
      const contentH = 64 + 40 + head.lines.length * head.size * 1.4 + 26 + (sum ? sum.lines.length * sum.size * 1.6 + 12 : 0) + 44;
      const panelTop = Math.max(minTop, Math.round(bottom - contentH));
      scenes.push({ kind: 'story', index: i, count: items.length, start: t, end: t + per, head, sum, panelTop, panelBottom: bottom });
      t += per;
    });
    const duration = t + ROUNDUP.outro;
    return {
      roundup: true, duration, fps: ROUNDUP.fps, frames: Math.round(duration * ROUNDUP.fps), per, summary: withSummary,
      intro: [0, ROUNDUP.intro], outro: [t, duration], scenes, dropped: all.length - items.length, limit, warn: duration > ROUNDUP.warn
    };
  }
  function roundupCaption(input) {
    const info = dayInfo(input.day, input.now);
    const list = (input.items || []).map((it, i) => faDigits(i + 1) + '. ' + clean(it.title));
    const tags = ['#نبض_ساردو', '#جنوب_کرمان', '#ساردوئیه', '#جیرفت'];
    return [info.label + (info.date ? '، ' + info.date : ''), list.join('\n'), '🔗 همه خبرها در ' + SITE, tags.join(' ')].filter(Boolean).join('\n\n');
  }
  function roundupFileBase(input) { return 'nabz-sardo-roundup-' + (/^\d{4}-\d{2}-\d{2}$/.test(String(input.day || '')) ? input.day : 'day'); }

  /* ================================================================== browser-only: drawing */
  const ease = x => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };
  const easeOut = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const lerp = (a, b, t) => a + (b - a) * t;
  function font(size, weight) { return (weight || 500) + ' ' + size + 'px ' + FONT; }
  function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); } }
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function measurer(c) { return (s, size, weight) => { c.font = font(size, weight); return c.measureText(s).width; }; }

  /* The living colour field: ocean blue base with drifting teal, violet, rose and amber light. */
  function mesh(c, W, H, t, desk) {
    const g = c.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, '#2453b4'); g.addColorStop(0.5, FIELD.base); g.addColorStop(1, FIELD.base2);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const s = Math.max(W, H);
    const blob = (x, y, r, col, a) => { const rg = c.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, hexA(col, a)); rg.addColorStop(1, hexA(col, 0)); c.fillStyle = rg; c.fillRect(0, 0, W, H); };
    const k = t * 0.35;
    blob(W * (0.88 + 0.06 * Math.sin(k)), H * (0.12 + 0.05 * Math.cos(k * 0.8)), s * 0.42, FIELD.teal, 0.85);
    blob(W * (0.06 + 0.07 * Math.cos(k * 0.9)), H * (0.5 + 0.06 * Math.sin(k * 0.7)), s * 0.46, FIELD.violet, 0.8);
    blob(W * (0.82 + 0.06 * Math.cos(k * 1.1)), H * (0.9 + 0.03 * Math.sin(k)), s * 0.4, FIELD.rose, 0.62);
    blob(W * (0.14 + 0.05 * Math.sin(k * 1.2)), H * (1.0 + 0.02 * Math.cos(k)), s * 0.34, FIELD.amber, 0.58);
    if (desk) blob(W * (0.5 + 0.2 * Math.sin(k * 0.6)), H * (0.32 + 0.04 * Math.cos(k * 0.5)), s * 0.3, desk.g[1], 0.32);
    // fine luminous arcs
    c.save(); c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 2;
    for (let i = 0; i < 8; i++) { c.beginPath(); const y0 = H * 0.72 + i * H * 0.018; c.moveTo(0, y0); c.bezierCurveTo(W * 0.33, y0 - H * 0.06 + Math.sin(k + i) * 8, W * 0.66, y0 + H * 0.07, W, y0 - H * 0.02); c.stroke(); }
    c.restore();
  }
  /* A frosted glass pane: ≥86% white behind text (WCAG AA), luminous 1.5px rim, specular top sheen, depth shadow. */
  function glass(c, x, y, w, h, r, opts) {
    const o = opts || {}, a = o.alpha == null ? 0.9 : o.alpha;
    c.save();
    c.shadowColor = 'rgba(10,20,70,.38)'; c.shadowBlur = o.shadow == null ? 60 : o.shadow; c.shadowOffsetY = 22;
    const f = c.createLinearGradient(0, y, 0, y + h);
    f.addColorStop(0, 'rgba(255,255,255,' + Math.min(1, a + 0.05) + ')'); f.addColorStop(1, 'rgba(244,247,255,' + a + ')');
    c.fillStyle = f; rr(c, x, y, w, h, r); c.fill();
    c.restore();
    c.save(); rr(c, x, y, w, h, r); c.clip();
    if (o.tint) { const tg = c.createRadialGradient(x + w * 0.85, y, 0, x + w * 0.85, y, w * 0.7); tg.addColorStop(0, hexA(o.tint, 0.16)); tg.addColorStop(1, hexA(o.tint, 0)); c.fillStyle = tg; c.fillRect(x, y, w, h); }
    const sheen = c.createLinearGradient(0, y, 0, y + Math.min(h, 160));
    sheen.addColorStop(0, 'rgba(255,255,255,.55)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sheen; c.fillRect(x, y, w, Math.min(h, 160));
    c.restore();
    const edge = c.createLinearGradient(x, y, x + w, y + h);
    edge.addColorStop(0, 'rgba(255,255,255,1)'); edge.addColorStop(0.5, 'rgba(255,255,255,.35)'); edge.addColorStop(1, 'rgba(255,255,255,.85)');
    c.strokeStyle = edge; c.lineWidth = 2; rr(c, x, y, w, h, r); c.stroke();
  }
  // A clear (tinted) glass pill on the colour field.
  function pill(c, x, y, w, h, opts) {
    const o = opts || {};
    c.save(); c.shadowColor = 'rgba(10,20,70,.3)'; c.shadowBlur = 24; c.shadowOffsetY = 8;
    if (o.grad) { const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, o.grad[0]); g.addColorStop(1, o.grad[o.grad.length - 1]); c.fillStyle = g; }
    else c.fillStyle = o.fill || 'rgba(255,255,255,.2)';
    rr(c, x, y, w, h, h / 2); c.fill(); c.restore();
    c.strokeStyle = o.stroke || 'rgba(255,255,255,.62)'; c.lineWidth = 1.5; rr(c, x, y, w, h, h / 2); c.stroke();
  }
  // Heartbeat polyline in a 163×64 box, drawn up to `progress`.
  const BEAT = [[0, 38], [38, 38], [49, 23], [64, 57], [82, 6], [99, 49], [114, 31], [129, 38], [163, 38]];
  function heartbeat(c, x, y, scale, opts) {
    const o = opts || {}, p = o.progress == null ? 1 : o.progress;
    if (p <= 0) return;
    const pts = BEAT.map(([a, b]) => [x + a * scale, y + b * scale]);
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); total += d; }
    let left = total * Math.min(1, p);
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = o.width || 6;
    if (o.glow) { c.shadowColor = o.glow; c.shadowBlur = o.blur || 24; }
    const g = c.createLinearGradient(pts[0][0], 0, pts[pts.length - 1][0], 0);
    (o.colors || ['#7ee7ff', '#ffffff', '#ff9fd0']).forEach((col, i, arr) => g.addColorStop(i / (arr.length - 1), col));
    c.strokeStyle = o.color || g;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && left > 0; i++) {
      const d = segs[i - 1], k = Math.min(1, left / d);
      c.lineTo(lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)); left -= d;
    }
    c.stroke(); c.restore();
  }
  // Brand tile: gradient glass square with the heartbeat.
  function brandTile(c, x, y, s) {
    const g = c.createLinearGradient(x, y, x + s, y + s);
    g.addColorStop(0, '#22c6e0'); g.addColorStop(0.5, '#3f5ee8'); g.addColorStop(1, '#c447a0');
    c.save(); c.shadowColor = 'rgba(63,94,232,.55)'; c.shadowBlur = s * 0.4; c.fillStyle = g; rr(c, x, y, s, s, s * 0.3); c.fill(); c.restore();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2; rr(c, x, y, s, s, s * 0.3); c.stroke();
    heartbeat(c, x + s * 0.11, y + s * 0.3, s * 0.0048, { width: Math.max(2.5, s * 0.07), color: '#ffffff' });
  }
  /* The luminous wordmark «نبض ساردو» (Vazirmatn 900) with a soft cyan/violet glow. Right-aligned at x. */
  function wordmark(c, x, y, size, opts) {
    const o = opts || {};
    c.save(); c.direction = 'rtl'; c.textAlign = o.align || 'right'; c.textBaseline = 'alphabetic'; c.font = font(size, 900);
    c.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    if (o.glow !== false) { c.shadowColor = 'rgba(126,231,255,.75)'; c.shadowBlur = size * 0.45; c.fillStyle = '#ffffff'; c.fillText(WORDMARK, x, y); c.shadowColor = 'rgba(196,71,160,.55)'; c.shadowBlur = size * 0.9; }
    c.fillStyle = o.color || '#ffffff'; c.fillText(WORDMARK, x, y);
    c.restore();
    c.font = font(size, 900);
    return c.measureText(WORDMARK).width;
  }
  // Compact brand pill (tile + wordmark), right edge at `right`.
  function brandPill(c, right, y, h, opts) {
    const o = opts || {};
    c.font = font(h * 0.44, 900);
    const tw = c.measureText(WORDMARK).width, w = tw + h * 1.55;
    const x = right - w;
    if (o.light) { c.save(); c.shadowColor = 'rgba(10,20,60,.3)'; c.shadowBlur = 26; c.shadowOffsetY = 8; c.fillStyle = 'rgba(255,255,255,.9)'; rr(c, x, y, w, h, h / 2); c.fill(); c.restore(); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1.5; rr(c, x, y, w, h, h / 2); c.stroke(); }
    else pill(c, x, y, w, h, { fill: 'rgba(255,255,255,.16)' });
    brandTile(c, right - h * 0.86, y + h * 0.14, h * 0.72);
    c.save(); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.font = font(h * 0.44, 900);
    c.fillStyle = o.light ? INK : '#ffffff'; if (!o.light) { c.shadowColor = 'rgba(126,231,255,.6)'; c.shadowBlur = 16; }
    c.fillText(WORDMARK, right - h * 1.05, y + h * 0.53); c.restore();
    return w;
  }
  // Desk/city chip, right edge at `right`; returns its width.
  function chip(c, text, right, y, h, grad, opts) {
    const o = opts || {};
    c.font = font(h * 0.42, 800);
    const w = Math.max(h * 2.4, c.measureText(text).width + h * 1.1);
    const x = o.align === 'left' ? right : right - w;
    pill(c, x, y, w, h, grad ? { grad } : { fill: o.fill || 'rgba(255,255,255,.2)' });
    c.save(); c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = o.color || '#fff'; c.font = font(h * 0.42, 800);
    c.fillText(text, x + w / 2, y + h * 0.54); c.restore();
    return w;
  }
  function drawCover(c, img, x, y, w, h, zoom, fx, fy) {
    const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    const s = Math.max(w / iw, h / ih) * (zoom || 1);
    const dw = iw * s, dh = ih * s;
    c.drawImage(img, x + (w - dw) * (fx == null ? 0.5 : fx), y + (h - dh) * (fy == null ? 0.42 : fy), dw, dh);
  }
  /* A designed glass cover (never an AI illustration): the desk's colour field, floating glass panes,
     a fine abstract line motif and the place set large. `t` gently drifts the panes in video. */
  function designedCover(c, x, y, w, h, desk, place, t) {
    const k = t || 0;
    const f = c.createLinearGradient(x, y, x + w, y + h); f.addColorStop(0, desk.g[0]); f.addColorStop(1, desk.g[2]); c.fillStyle = f; c.fillRect(x, y, w, h);
    const glow = (gx, gy, r, col, a) => { const g = c.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0)); c.fillStyle = g; c.fillRect(x, y, w, h); };
    glow(x + w * (0.25 + 0.04 * Math.sin(k * 0.5)), y + h * 0.22, Math.max(w, h) * 0.6, desk.g[1], 0.9);
    glow(x + w * 0.85, y + h * (0.85 + 0.04 * Math.cos(k * 0.4)), Math.max(w, h) * 0.55, desk.g[2], 0.75);
    glow(x + w * 0.6, y + h * 0.1, w * 0.4, '#ffffff', 0.18);
    const pane = (px, py, pw, ph, rot, a) => {
      c.save(); c.translate(px, py); c.rotate(rot);
      const pg = c.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2); pg.addColorStop(0, 'rgba(255,255,255,' + (a + 0.2) + ')'); pg.addColorStop(1, 'rgba(255,255,255,' + a * 0.35 + ')');
      c.shadowColor = 'rgba(10,20,70,.25)'; c.shadowBlur = 40; c.shadowOffsetY = 16;
      c.fillStyle = pg; rr(c, -pw / 2, -ph / 2, pw, ph, Math.min(pw, ph) * 0.14); c.fill(); c.shadowColor = 'transparent';
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2; c.stroke(); c.restore();
    };
    const u = Math.min(w, h);
    pane(x + w * 0.27, y + h * 0.36 + Math.sin(k * 0.6) * u * 0.015, u * 0.42, u * 0.52, -0.26 + Math.sin(k * 0.3) * 0.02, 0.2);
    pane(x + w * 0.46, y + h * 0.58 + Math.cos(k * 0.5) * u * 0.02, u * 0.26, u * 0.3, 0.2 - Math.sin(k * 0.4) * 0.02, 0.15);
    pane(x + w * 0.8, y + h * 0.22, u * 0.16, u * 0.18, 0.32, 0.12);
    c.save(); c.strokeStyle = 'rgba(255,255,255,.24)'; c.lineWidth = 2;
    for (let i = 0; i < 7; i++) { c.beginPath(); const yy = y + h * 0.7 + i * h * 0.03; c.moveTo(x, yy); c.bezierCurveTo(x + w * 0.33, yy - h * 0.1, x + w * 0.66, yy + h * 0.1, x + w, yy - h * 0.02); c.stroke(); }
    c.restore();
    heartbeat(c, x + w * 0.06, y + h * 0.1, u * 0.0042, { width: 5, color: 'rgba(255,255,255,.55)' });
    const label = clean(place) || desk.name;
    c.save(); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(255,255,255,.96)';
    let size = Math.round(u * 0.16); c.font = font(size, 900);
    while (size > 40 && c.measureText(label).width > w * 0.82) { size -= 4; c.font = font(size, 900); }
    c.shadowColor = 'rgba(10,10,60,.3)'; c.shadowBlur = 30; c.fillText(label, x + w - w * 0.08, y + h * 0.74); c.restore();
  }
  // Full-bleed designed cover that dissolves into the colour field (no hard edge).
  function fadedCover(c, W, h, desk, place) {
    const off = document.createElement('canvas'); off.width = W; off.height = h;
    const oc = off.getContext('2d'); designedCover(oc, 0, 0, W, h, desk, place, 0);
    oc.globalCompositeOperation = 'destination-in';
    const g = oc.createLinearGradient(0, h - 360, 0, h); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    oc.fillStyle = g; oc.fillRect(0, 0, W, h);
    c.drawImage(off, 0, 0); off.width = off.height = 0;
  }
  // Photo or designed cover inside a rounded glass frame, with optional Ken Burns (zoom/pan).
  function coverCard(c, art, input, desk, x, y, w, h, r, kb) {
    c.save(); rr(c, x, y, w, h, r); c.clip();
    if (art && art.image) {
      const z = kb ? kb.zoom : 1;
      drawCover(c, art.image, x, y, w, h, z, kb ? kb.fx : 0.5, kb ? kb.fy : 0.42);
      const shade = c.createLinearGradient(0, y, 0, y + h);
      shade.addColorStop(0, 'rgba(8,14,40,.30)'); shade.addColorStop(0.3, 'rgba(8,14,40,0)'); shade.addColorStop(0.75, 'rgba(8,14,40,0)'); shade.addColorStop(1, 'rgba(8,14,40,.38)');
      c.fillStyle = shade; c.fillRect(x, y, w, h);
    } else designedCover(c, x, y, w, h, desk, input.place, kb ? kb.t : 0);
    c.restore();
    c.save(); c.shadowColor = 'rgba(10,20,70,.0)'; c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2; rr(c, x, y, w, h, r); c.stroke(); c.restore();
  }
  function textLines(c, lines, right, y, size, step, color, weight, opts) {
    const o = opts || {};
    c.save(); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'top'; c.font = font(size, weight);
    lines.forEach((line, i) => {
      const p = o.reveal ? o.reveal(i) : 1;
      if (p <= 0) return;
      c.globalAlpha = p; c.fillStyle = typeof color === 'function' ? color(i) : color;
      c.fillText(line, right, y + i * step + (1 - p) * (o.rise || 0));
    });
    c.restore();
  }
  function ltr(c, text, x, y, size, color, weight, align) {
    c.save(); c.direction = 'ltr'; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.font = font(size, weight || 800); c.fillStyle = color; c.fillText(text, x, y); c.restore();
  }
  function rtl(c, text, x, y, size, color, weight, align, base) {
    c.save(); c.direction = 'rtl'; c.textAlign = align || 'right'; c.textBaseline = base || 'middle'; c.font = font(size, weight || 700); c.fillStyle = color; c.fillText(text, x, y); c.restore();
  }
  function accentRule(c, x, y, w) {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(126,231,255,0)'); g.addColorStop(0.25, '#7ee7ff'); g.addColorStop(0.5, '#3f5ee8'); g.addColorStop(0.75, '#ff9fd0'); g.addColorStop(1, 'rgba(255,159,208,0)');
    c.fillStyle = g; c.fillRect(x, y, w, 3);
  }

  /* ------------------------------------------------------------------ still templates */
  function metaLine(input, desk) { return [clean(input.place), persianDate(input.date)].filter(Boolean).join('  •  '); }
  function renderStill(c, input, art, opts) {
    const o = Object.assign({ format: 'story', variant: 'glass' }, opts || {});
    const F = FORMATS[o.format] || FORMATS.story, W = F.w, H = F.h;
    const desk = deskOf(input.category), m = measurer(c);
    const deskName = clean(input.categoryName) || desk.name;
    const hasPhoto = !!(art && art.image);
    const variant = o.variant === 'immersive' || o.variant === 'headline' ? o.variant : 'glass';
    c.save(); c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0);
    c.direction = 'rtl';
    mesh(c, W, H, 1.3, desk);
    const lead = leadOf(input);
    const vertical = o.format === 'story';
    if (vertical) {
      const S = F.safe, R = S.right - 6, L = S.left + 6, TW = R - L - 72;
      if (variant === 'headline') {
        // Editorial poster: the photo (or designed cover) on top, the headline glowing on the colour field.
        brandPill(c, R, S.top, 84);
        coverCard(c, art, input, desk, L, S.top + 110, R - L, 520, 44);
        let cw = chip(c, deskName, R - 30, S.top + 600, 64, desk.g);
        if (clean(input.place)) chip(c, clean(input.place), R - 30 - cw - 14, S.top + 600, 64, null, { fill: 'rgba(255,255,255,.92)', color: desk.ink, stroke: '#fff' });
        let y = S.top + 720;
        const date = persianDate(input.date);
        if (date) { rtl(c, date, R, y, 30, 'rgba(255,255,255,.92)', 800); y += 40; }
        const foot = S.bottom - 84;
        const head = fitText(input.title, { maxWidth: R - L, maxLines: 5, maxHeight: foot - 150 - y, lineHeight: 1.36, sizes: [88, 82, 76, 70, 64, 58, 54], measure: (s, z) => m(s, z, 900) });
        c.save(); c.shadowColor = 'rgba(10,20,80,.5)'; c.shadowBlur = 34;
        textLines(c, head.lines, R, y, head.size, head.size * 1.36, '#ffffff', 900); c.restore();
        y += head.lines.length * head.size * 1.36 + 18;
        heartbeat(c, R - 330, y, 2, { width: 7, glow: 'rgba(126,231,255,.8)' });
        y += 150;
        if (lead && foot - 30 - y >= 52) { const lf = fitText(lead, { maxWidth: R - L, maxLines: 3, maxHeight: foot - 30 - y, lineHeight: 1.6, sizes: [36, 34, 32], measure: (s, z) => m(s, z, 500) }); textLines(c, lf.lines, R, y, lf.size, lf.size * 1.6, 'rgba(255,255,255,.94)', 500); }
        const cta = 'متن کامل خبر در ' + SITE; c.font = font(30, 800); const pw = c.measureText(cta).width + 80;
        pill(c, (W - pw) / 2, foot, pw, 72, { fill: 'rgba(255,255,255,.18)' });
        rtl(c, cta, W / 2, foot + 38, 30, '#ffffff', 800, 'center');
      } else {
        const immersive = variant === 'immersive';
        const panelTop = immersive ? 980 : 1010;
        if (immersive) {
          c.save();
          if (hasPhoto) drawCover(c, art.image, 0, 0, W, H, 1.02, 0.5, 0.35); else fadedCover(c, W, panelTop + 160, desk, input.place);
          if (hasPhoto) { const sh = c.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(10,18,60,.55)'); sh.addColorStop(0.2, 'rgba(10,18,60,0)'); sh.addColorStop(0.5, 'rgba(10,18,60,0)'); sh.addColorStop(0.62, 'rgba(30,63,142,.55)'); sh.addColorStop(1, 'rgba(30,47,122,.92)'); c.fillStyle = sh; c.fillRect(0, 0, W, H); }
          c.restore();
        } else coverCard(c, art, input, desk, L, S.top + 110, R - L, panelTop - S.top - 140, 44);
        brandPill(c, R, S.top, 84, { light: !immersive });
        const ph = S.bottom - panelTop;
        glass(c, L, panelTop, R - L, ph, 40, { tint: desk.g[1] });
        let cw = chip(c, deskName, R - 36, panelTop - 32, 64, desk.g);
        if (clean(input.place)) chip(c, clean(input.place), R - 36 - cw - 14, panelTop - 32, 64, null, { fill: 'rgba(255,255,255,.92)', color: desk.ink, stroke: 'rgba(255,255,255,1)' });
        const date = persianDate(input.date);
        let y = panelTop + 64;
        if (date) { rtl(c, date, R - 40, y, 28, desk.ink, 800); y += 34; }
        const footY = S.bottom - 70;
        const head = fitText(input.title, { maxWidth: TW, maxLines: 4, maxHeight: footY - 60 - y - (lead ? 70 : 0), lineHeight: 1.42, sizes: [74, 70, 66, 62, 58, 54, 50, 46], measure: (s, z) => m(s, z, 900) });
        y += 6;
        textLines(c, head.lines, R - 40, y, head.size, head.size * 1.42, INK, 900);
        y += head.lines.length * head.size * 1.42 + 10;
        if (lead) {
          const room = Math.floor((footY - 30 - y) / (36 * 1.6));
          if (room >= 1) { const lf = fitText(lead, { maxWidth: TW, maxLines: Math.min(4, room), sizes: [36, 34, 32], measure: (s, z) => m(s, z, 500) }); textLines(c, lf.lines, R - 40, y, lf.size, lf.size * 1.6, INK2, 500); }
        }
        accentRule(c, L + 40, footY - 32, R - L - 80);
        rtl(c, 'متن کامل خبر در', R - 40, footY + 8, 28, INK2, 700);
        ltr(c, SITE, L + 40, footY + 8, 30, desk.ink, 900);
      }
    } else {
      // Feed posts: 4:5 and 1:1.
      const sq = o.format === 'post11', M = 40, R = W - M, L = M;
      const coverH = sq ? 560 : 780, panelTop = coverH - 40;
      if (variant === 'headline') {
        const S = 70;
        brandPill(c, W - S, S, 76);
        const head = fitText(input.title, { maxWidth: W - 2 * S - 20, maxLines: sq ? 4 : 5, sizes: sq ? [74, 68, 62, 56, 50] : [84, 78, 72, 66, 60, 54], measure: (s, z) => m(s, z, 900) });
        let y = S + 120;
        chip(c, deskName, W - S, y, 56, desk.g); y += 90;
        c.save(); c.shadowColor = 'rgba(10,20,80,.45)'; c.shadowBlur = 28; textLines(c, head.lines, W - S, y, head.size, head.size * 1.38, '#ffffff', 900); c.restore();
        y += head.lines.length * head.size * 1.38 + 20;
        const bottom = H - S - 70, cardW = sq ? 360 : 420;
        const cardH = Math.max(160, bottom - y - 20);
        if (cardH >= 200) coverCard(c, art, input, desk, S, bottom - cardH, cardW, cardH, 30);
        heartbeat(c, W - S - 330, bottom - 150, 2, { width: 7, glow: 'rgba(126,231,255,.8)' });
        ltr(c, SITE, S, H - S - 20, 30, '#ffffff', 900);
        rtl(c, 'متن کامل خبر در کپشن', W - S, H - S - 20, 28, '#ffffff', 800);
      } else {
        const immersive = variant === 'immersive';
        if (immersive) {
          if (hasPhoto) { drawCover(c, art.image, 0, 0, W, H, 1.02, 0.5, 0.35); const sh = c.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(10,18,60,.5)'); sh.addColorStop(0.22, 'rgba(10,18,60,0)'); sh.addColorStop(0.55, 'rgba(10,18,60,0)'); sh.addColorStop(1, 'rgba(30,47,122,.85)'); c.fillStyle = sh; c.fillRect(0, 0, W, H); }
          else fadedCover(c, W, (sq ? 520 : 700) + 160, desk, input.place);
        } else coverCard(c, art, input, desk, L, M, R - L, coverH - M, 44);
        brandPill(c, R - 26, M + 26, 76, { light: true });
        const top = immersive ? (sq ? 520 : 700) : panelTop;
        glass(c, L, top, R - L, H - M - top, 44, { tint: desk.g[1] });
        let cw = chip(c, deskName, R - 40, top - 30, 60, desk.g);
        if (clean(input.place)) chip(c, clean(input.place), R - 40 - cw - 12, top - 30, 60, null, { fill: 'rgba(255,255,255,.92)', color: desk.ink, stroke: '#fff' });
        let y = top + 58;
        const date = persianDate(input.date);
        if (date) { rtl(c, date, R - 56, y, 24, desk.ink, 800); y += 28; }
        const foot = H - M - 64;
        const head = fitText(input.title, { maxWidth: R - L - 112, maxLines: 3, maxHeight: foot - 50 - y - (lead ? 46 : 0), lineHeight: 1.38, sizes: sq ? [56, 52, 48, 44, 40, 38] : [60, 56, 52, 48, 44, 40], measure: (s, z) => m(s, z, 900) });
        textLines(c, head.lines, R - 56, y, head.size, head.size * 1.38, INK, 900);
        y += head.lines.length * head.size * 1.38 + 8;
        if (lead) {
          const room = Math.floor((foot - 40 - y) / (30 * 1.55));
          if (room >= 1) { const lf = fitText(lead, { maxWidth: R - L - 112, maxLines: Math.min(3, room), sizes: [30, 28, 26], measure: (s, z) => m(s, z, 500) }); textLines(c, lf.lines, R - 56, y, lf.size, lf.size * 1.55, INK2, 500); }
        }
        accentRule(c, L + 56, foot - 26, R - L - 112);
        ltr(c, SITE, L + 56, foot + 14, 26, desk.ink, 900);
        rtl(c, input.category === 'opinion' ? 'متن کامل مطالبه در کپشن' : 'متن کامل خبر در کپشن', R - 56, foot + 14, 25, INK, 800);
      }
    }
    c.restore();
  }

  /* ------------------------------------------------------------------ Reel frames */
  function renderReelFrame(c, input, art, plan, time) {
    const W = 1080, H = 1920, S = FORMATS.reel.safe, R = S.right, L = S.left + 0;
    const desk = deskOf(input.category);
    c.save(); c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0); c.direction = 'rtl';
    mesh(c, W, H, time, desk);
    const [o0] = plan.outro;
    const introOut = ease((time - (plan.intro[1] - 0.5)) / 0.6);           // 0 → 1 as the intro hands over
    const outroIn = ease((time - o0) / 0.7);
    const mainAlpha = Math.min(introOut, 1 - outroIn);
    if (mainAlpha > 0.001) {
      c.save(); c.globalAlpha = mainAlpha;
      const scene = plan.scenes.find(s => time >= s.start && time < s.end) || (time < (plan.scenes[0] || {}).start ? plan.scenes[0] : plan.scenes[plan.scenes.length - 1]);
      if (scene) drawReelScene(c, input, art, plan, scene, time, desk);
      c.restore();
    }
    // Intro: glowing wordmark, heartbeat drawing across, desk chip.
    if (time < plan.intro[1] + 0.2) {
      const a = 1 - introOut;
      if (a > 0.001) {
        c.save(); c.globalAlpha = a;
        const s = 0.92 + 0.08 * easeOut(time / 1.2) + 0.04 * introOut;
        c.translate(W / 2, 900); c.scale(s, s); c.translate(-W / 2, -900);
        c.globalAlpha = a * ease(time / 0.6);
        wordmark(c, W / 2, 900, 150, { align: 'center' });
        c.globalAlpha = a;
        heartbeat(c, W / 2 - 330, 960, 4.05, { progress: easeOut((time - 0.35) / 1.4), width: 9, glow: 'rgba(126,231,255,.9)', blur: 30 });
        c.globalAlpha = a * ease((time - 1.1) / 0.5);
        c.font = font(34, 700);
        rtl(c, TAGLINE, W / 2, 1270, 34, 'rgba(255,255,255,.92)', 700, 'center');
        c.globalAlpha = a * ease((time - 1.4) / 0.5);
        const label = plan.digest ? 'مرور خبرهای امروز' : (input.breaking ? 'خبر فوری' : (clean(input.categoryName) || desk.name));
        c.font = font(30, 800); const cw = Math.max(170, c.measureText(label).width + 80);
        chip(c, label, W / 2 + cw / 2, 1330, 70, plan.digest ? ['#22c6e0', '#3f5ee8', '#c447a0'] : desk.g);
        c.restore();
      }
    }
    // Outro: site and call to action on a glass card.
    if (outroIn > 0.001) {
      const p = outroIn, lt = time - o0;
      c.save(); c.globalAlpha = p;
      const y = 640 + (1 - easeOut(lt / 0.9)) * 60;
      glass(c, 110, y, 860, 640, 48, { alpha: 0.18, shadow: 50 });
      c.save(); c.globalAlpha = p; wordmark(c, W / 2, y + 190, 124, { align: 'center' }); c.restore();
      heartbeat(c, W / 2 - 180, y + 222, 2.2, { progress: easeOut((lt - 0.2) / 1.2), width: 8, glow: 'rgba(126,231,255,.9)' });
      c.globalAlpha = p * ease((lt - 0.6) / 0.5);
      rtl(c, plan.digest ? 'همه خبرهای امروز در' : 'متن کامل خبر در', W / 2, y + 412, 36, 'rgba(255,255,255,.95)', 700, 'center');
      c.save(); c.shadowColor = 'rgba(126,231,255,.8)'; c.shadowBlur = 24; ltr(c, SITE, W / 2, y + 482, 62, '#ffffff', 900, 'center'); c.restore();
      c.globalAlpha = p * ease((lt - 1.1) / 0.5);
      c.font = font(30, 800); const cta = 'نبض ساردو را دنبال کنید'; const cw = c.measureText(cta).width + 90;
      chip(c, cta, W / 2 + cw / 2, y + 548, 72, ['#22c6e0', '#3f5ee8', '#c447a0']);
      c.restore();
    }
    // Progress rail, inside the safe width, above Instagram's caption area.
    const prog = Math.min(1, time / plan.duration);
    c.save(); c.globalAlpha = 0.9; c.fillStyle = 'rgba(255,255,255,.22)'; rr(c, 330, 1500, 420, 6, 3); c.fill();
    const pg = c.createLinearGradient(330, 0, 750, 0); pg.addColorStop(0, '#7ee7ff'); pg.addColorStop(1, '#ff9fd0'); c.fillStyle = pg; rr(c, 750 - Math.max(6, 420 * prog), 1500, Math.max(6, 420 * prog), 6, 3); c.fill(); c.restore();
    c.restore();
  }
  function drawReelScene(c, input, art, plan, scene, time, desk) {
    const W = 1080, S = FORMATS.reel.safe, R = S.right, L = 72, CR = 1008;
    const lt = time - scene.start, dur = scene.end - scene.start;
    const enter = easeOut(lt / 0.7), leave = ease((lt - (dur - 0.45)) / 0.45);
    brandPill(c, R, S.top, 76);
    const date = persianDate(scene.kind === 'item' ? scene.item && scene.item.date : input.date);
    const item = scene.kind === 'item' ? input.items[scene.index] : null;
    const itArt = item ? item.art : art;
    const itDesk = item ? deskOf(item.category) : desk;
    // Cover card geometry: tall during the headline, shorter while the summary reads.
    const sumMode = scene.kind === 'summary';
    const morph = sumMode ? (scene.index === 0 ? easeOut(lt / 0.8) : 1) : 0;
    const top = 360, coverH = lerp(600, 420, morph);
    const kbT = (time - plan.intro[1] + 0.5) / Math.max(1, plan.outro[0] - plan.intro[1]);
    const kb = { zoom: 1.06 + 0.12 * Math.max(0, Math.min(1, kbT)), fx: 0.5 + 0.08 * Math.sin(kbT * 2.4), fy: 0.38 + 0.06 * kbT, t: time };
    c.save();
    if (scene.kind === 'item') { const slide = (1 - enter) * 80 - leave * 80; c.translate(slide, 0); c.globalAlpha *= Math.min(enter, 1 - leave); }
    coverCard(c, itArt, item || input, itDesk, L, top + (1 - Math.min(enter, scene.kind === 'item' ? 1 : enter)) * 40, CR - L, coverH, 44, kb);
    // chips over the cover's lower edge
    const chipY = top + coverH - 38;
    const deskName = item ? (clean(item.categoryName) || itDesk.name) : (clean(input.categoryName) || desk.name);
    let cw = chip(c, deskName, R - 10, chipY, 66, itDesk.g);
    const place = clean((item || input).place);
    if (place) chip(c, place, R - 10 - cw - 14, chipY, 66, null, { fill: 'rgba(255,255,255,.92)', color: itDesk.ink, stroke: '#fff' });
    if (scene.kind === 'item') {
      c.save(); c.direction = 'ltr'; ltr(c, faDigits(scene.index + 1) + ' / ' + faDigits(scene.count), L + 30, top + 50, 30, '#ffffff', 800); c.restore();
    }
    // glass reading panel
    const pTop = top + coverH + 50, pBottom = S.bottom;
    glass(c, L, pTop, CR - L, pBottom - pTop, 44, { tint: itDesk.g[1] });
    let y = pTop + 52;
    const dateText = item ? persianDate(item.date) : date;
    if (dateText) { rtl(c, dateText, R - 20, y, 28, itDesk.ink, 800); y += 30; }
    if (scene.kind === 'headline' || scene.kind === 'item') {
      const h = scene.head, step = h.size * 1.42;
      textLines(c, h.lines, R - 20, y + 6, h.size, step, INK, 900, { rise: 26, reveal: i => easeOut((lt - 0.35 - i * 0.22) / 0.55) });
      const ly = y + 6 + h.lines.length * step + 14;
      if (lt > 0.2) { const g = c.createLinearGradient(R - 20 - 200, 0, R - 20, 0); g.addColorStop(0, hexA(itDesk.g[2], 0)); g.addColorStop(1, itDesk.g[0]); c.fillStyle = g; c.fillRect(R - 20 - 200 * easeOut((lt - 0.4) / 0.8), ly, 200 * easeOut((lt - 0.4) / 0.8), 5); }
    } else {
      const sm = scene.small, sstep = sm.size * 1.4;
      textLines(c, sm.lines, R - 20, y + 4, sm.size, sstep, itDesk.ink, 800);
      y += 4 + sm.lines.length * sstep + 18;
      accentRule(c, L + 40, y, CR - L - 80);
      y += 28;
      textLines(c, scene.rows, R - 20, y, 42, 42 * 1.68, INK2, 500, { rise: 20, reveal: i => easeOut((lt - 0.45 - i * 0.32) / 0.5) });
      if (scene.count > 1) ltr(c, faDigits(scene.index + 1) + '/' + faDigits(scene.count), L + 40, pTop + 52, 26, INK3, 800);
    }
    c.restore();
  }

  /* ------------------------------------------------------------------ daily roundup Reel frames */
  let heroCv = null;
  // Full-bleed photo (Ken Burns) or designed cover that dissolves into the colour field above the reading panel.
  function roundupHero(c, item, desk, W, h, kb, time, index) {
    if (!heroCv) heroCv = document.createElement('canvas');
    if (heroCv.width !== W || heroCv.height !== h) { heroCv.width = W; heroCv.height = h; }
    const oc = heroCv.getContext('2d');
    oc.setTransform(1, 0, 0, 1, 0, 0); oc.globalCompositeOperation = 'source-over'; oc.globalAlpha = 1; oc.direction = 'rtl';
    oc.clearRect(0, 0, W, h);
    const art = item.art;
    if (art && art.image) {
      drawCover(oc, art.image, 0, 0, W, h, kb.zoom, kb.fx, kb.fy);
      const sh = oc.createLinearGradient(0, 0, 0, h);
      sh.addColorStop(0, 'rgba(8,14,46,.58)'); sh.addColorStop(0.24, 'rgba(8,14,46,.08)'); sh.addColorStop(0.62, 'rgba(8,14,46,0)'); sh.addColorStop(1, 'rgba(20,40,110,.35)');
      oc.fillStyle = sh; oc.fillRect(0, 0, W, h);
    } else {
      oc.save(); oc.translate(W / 2, h / 2); oc.scale(kb.zoom * 0.96, kb.zoom * 0.96); oc.translate(-W / 2, -h / 2);
      designedCover(oc, 0, 0, W, h, desk, item.place, time + index * 3.1); oc.restore();
      const sh = oc.createLinearGradient(0, 0, 0, h * 0.3); sh.addColorStop(0, 'rgba(8,14,46,.42)'); sh.addColorStop(1, 'rgba(8,14,46,0)');
      oc.fillStyle = sh; oc.fillRect(0, 0, W, h * 0.3);
    }
    oc.globalCompositeOperation = 'destination-in';
    const m = oc.createLinearGradient(0, h - 420, 0, h); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    oc.fillStyle = m; oc.fillRect(0, 0, W, h);
    oc.globalCompositeOperation = 'source-over';
    c.drawImage(heroCv, 0, 0);
  }
  function drawRoundupStory(c, input, plan, s, time, alpha) {
    const W = 1080, S = FORMATS.reel.safe, R = S.right, L = 72, CR = 1008, F = ROUNDUP.fade;
    const item = input.items[s.index], desk = deskOf(item.category);
    const lt = time - s.start, u = Math.max(0, Math.min(1, (time - s.start + F) / (s.end - s.start + 2 * F)));
    const enter = easeOut((lt + F) / 0.9);
    c.save(); c.globalAlpha *= alpha;
    const dir = s.index % 2 ? -1 : 1;
    roundupHero(c, item, desk, W, s.panelTop + 280, { zoom: 1.05 + 0.11 * u, fx: 0.5 + dir * 0.12 * (u - 0.5), fy: 0.4 + 0.06 * u }, time, s.index);
    // top: brand, day label, story counter (all inside Instagram's safe area)
    brandPill(c, R, S.top, 76);
    const info = dayInfo(input.day, input.now);
    c.font = font(28, 800);
    // «امروز، ۱۱ دی» / «دیروز، ۱۰ دی» / «۱ دی» (no bullet next to digits: in Vazirmatn «•» reads like the Persian zero «۰»)
    const dayText = info.rel ? info.chip + (info.short ? '، ' + info.short : '') : (info.short || info.label);
    chip(c, dayText, R, S.top + 96, 60, null, { fill: 'rgba(255,255,255,.18)' });
    const count = 'خبر ' + faDigits(s.index + 1) + ' از ' + faDigits(s.count);
    c.font = font(28, 800); const cw0 = c.measureText(count).width + 60;
    pill(c, S.left, S.top + 8, cw0, 60, { fill: 'rgba(255,255,255,.9)', stroke: '#fff' });
    rtl(c, count, S.left + cw0 / 2, S.top + 40, 28, INK, 800, 'center');
    // reading panel
    const rise = (1 - enter) * 46, top = s.panelTop + rise;
    glass(c, L, top, CR - L, s.panelBottom - top, 44, { tint: desk.g[1] });
    const deskName = clean(item.categoryName) || desk.name;
    const cw = chip(c, deskName, R - 10, top - 32, 64, desk.g);
    if (clean(item.place) && clean(item.place) !== deskName) chip(c, clean(item.place), R - 10 - cw - 14, top - 32, 64, null, { fill: 'rgba(255,255,255,.94)', color: desk.ink, stroke: '#fff' });
    let y = top + 64;
    const when = tehranTime(item.date), meta = [when ? 'ساعت ' + when : '', info.weekday].filter(Boolean).join('، ');
    if (meta) rtl(c, meta, R - 20, y, 28, desk.ink, 800);
    y += 40;
    const h = s.head, step = h.size * 1.4;
    textLines(c, h.lines, R - 20, y, h.size, step, INK, 900, { rise: 24, reveal: i => easeOut((lt + 0.1 - i * 0.16) / 0.5) });
    y += h.lines.length * step + 10;
    const bar = easeOut((lt - 0.2) / 0.8);
    if (bar > 0) { const g = c.createLinearGradient(R - 20 - 200, 0, R - 20, 0); g.addColorStop(0, hexA(desk.g[2], 0)); g.addColorStop(1, desk.g[0]); c.fillStyle = g; c.fillRect(R - 20 - 200 * bar, y, 200 * bar, 5); }
    y += 16;
    if (s.sum) textLines(c, s.sum.lines, R - 20, y, s.sum.size, s.sum.size * 1.6, INK2, 500, { rise: 16, reveal: i => easeOut((lt - 0.45 - i * 0.2) / 0.5) });
    c.restore();
  }
  function roundupThumb(c, item, x, y, w, h, r, t) {
    const desk = deskOf(item.category);
    c.save(); c.shadowColor = 'rgba(10,20,70,.4)'; c.shadowBlur = 30; c.shadowOffsetY = 12; c.fillStyle = '#1e3f8e'; rr(c, x, y, w, h, r); c.fill(); c.restore();
    c.save(); rr(c, x, y, w, h, r); c.clip();
    if (item.art && item.art.image) drawCover(c, item.art.image, x, y, w, h, 1.02, 0.5, 0.42);
    else designedCover(c, x, y, w, h, desk, item.place, t || 0);
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; rr(c, x, y, w, h, r); c.stroke();
  }
  function renderRoundupFrame(c, input, plan, time) {
    const W = 1080, H = 1920, F = ROUNDUP.fade;
    c.save(); c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0); c.direction = 'rtl';
    mesh(c, W, H, time, null);
    const i1 = plan.intro[1], o0 = plan.outro[0];
    for (const s of plan.scenes) {
      if (time < s.start - F || time > s.end + F) continue;
      const a = Math.min(ease((time - (s.start - F)) / (2 * F)), 1 - ease((time - (s.end - F)) / (2 * F)));
      if (a > 0.002) drawRoundupStory(c, input, plan, s, time, a);
    }
    const info = dayInfo(input.day, input.now);
    // Intro: wordmark + heartbeat, «خبرهای امروز», the date, the story count and a strip of the day's covers.
    const introA = 1 - ease((time - (i1 - F)) / (2 * F));
    if (introA > 0.002) {
      c.save(); c.globalAlpha = introA;
      const s = 0.92 + 0.08 * easeOut(time / 1.2);
      c.save(); c.translate(W / 2, 720); c.scale(s, s); c.translate(-W / 2, -720);
      c.globalAlpha = introA * ease(time / 0.6);
      wordmark(c, W / 2, 720, 140, { align: 'center' });
      c.globalAlpha = introA;
      heartbeat(c, W / 2 - 310, 772, 3.8, { progress: easeOut((time - 0.3) / 1.3), width: 9, glow: 'rgba(126,231,255,.9)', blur: 30 });
      c.restore();
      c.globalAlpha = introA * ease((time - 0.8) / 0.5);
      c.save(); c.shadowColor = 'rgba(10,20,80,.55)'; c.shadowBlur = 30;
      rtl(c, info.label, W / 2, 1040 + (1 - easeOut((time - 0.8) / 0.6)) * 30, 84, '#ffffff', 900, 'center'); c.restore();
      c.globalAlpha = introA * ease((time - 1.05) / 0.5);
      rtl(c, [info.weekday, info.date].filter(Boolean).join('، '), W / 2, 1132, 42, 'rgba(255,255,255,.95)', 700, 'center');
      c.globalAlpha = introA * ease((time - 1.3) / 0.5);
      const cnt = faDigits(plan.scenes.length) + ' خبر'; c.font = font(30, 800); const cw = Math.max(170, c.measureText(cnt).width + 80);
      chip(c, cnt, W / 2 + cw / 2, 1188, 66, ['#22c6e0', '#3f5ee8', '#c447a0']);
      const thumbs = plan.scenes.slice(0, 5), tw = 150, th = 176, gap = 18, total = thumbs.length * tw + (thumbs.length - 1) * gap;
      thumbs.forEach((sc, k) => {
        const p = easeOut((time - 1.5 - k * 0.12) / 0.6); if (p <= 0) return;
        c.save(); c.globalAlpha = introA * p;
        const x = W / 2 + total / 2 - (k + 1) * tw - k * gap; // right to left
        roundupThumb(c, input.items[sc.index], x, 1282 + (1 - p) * 40, tw, th, 26, k);
        c.restore();
      });
      c.restore();
    }
    // Outro: site and call to action on a glass card.
    const outA = ease((time - (o0 - F)) / (2 * F));
    if (outA > 0.002) {
      const lt = time - o0 + F;
      c.save(); c.globalAlpha = outA;
      const y = 640 + (1 - easeOut(lt / 0.9)) * 60;
      glass(c, 110, y, 860, 640, 48, { alpha: 0.18, shadow: 50 });
      wordmark(c, W / 2, y + 190, 124, { align: 'center' });
      heartbeat(c, W / 2 - 180, y + 222, 2.2, { progress: easeOut((lt - 0.2) / 1.2), width: 8, glow: 'rgba(126,231,255,.9)' });
      c.globalAlpha = outA * ease((lt - 0.6) / 0.5);
      rtl(c, info.rel === 'today' ? 'همه خبرهای امروز در' : 'همه خبرهای روز در', W / 2, y + 412, 36, 'rgba(255,255,255,.95)', 700, 'center');
      c.save(); c.shadowColor = 'rgba(126,231,255,.8)'; c.shadowBlur = 24; ltr(c, SITE, W / 2, y + 482, 62, '#ffffff', 900, 'center'); c.restore();
      c.globalAlpha = outA * ease((lt - 1.1) / 0.5);
      c.font = font(30, 800); const cta = 'نبض ساردو را دنبال کنید'; const cw = c.measureText(cta).width + 90;
      chip(c, cta, W / 2 + cw / 2, y + 548, 72, ['#22c6e0', '#3f5ee8', '#c447a0']);
      c.restore();
    }
    // Segmented progress rail (one segment per story), above Instagram's caption area.
    const n = Math.max(1, plan.scenes.length), x0 = 300, x1 = 780, gap = n > 12 ? 4 : 8, sw = (x1 - x0 - gap * (n - 1)) / n;
    c.save(); c.globalAlpha = 0.92;
    plan.scenes.forEach((s, k) => {
      const x = x1 - (k + 1) * sw - k * gap, p = Math.max(0, Math.min(1, (time - s.start) / (s.end - s.start)));
      c.fillStyle = 'rgba(255,255,255,.24)'; rr(c, x, 1500, sw, 6, 3); c.fill();
      if (p > 0) { const g = c.createLinearGradient(x + sw, 0, x, 0); g.addColorStop(0, '#7ee7ff'); g.addColorStop(1, '#ff9fd0'); c.fillStyle = g; rr(c, x + sw - Math.max(4, sw * p), 1500, Math.max(4, sw * p), 6, 3); c.fill(); }
    });
    c.restore();
    c.restore();
  }
  /* The roundup cover / Story still (1080×1920). Everything important sits inside the central 3:4 crop
     (y 240–1680), so it also works as the Reel's grid cover. */
  function renderRoundupStill(c, input) {
    const W = 1080, H = 1920, S = FORMATS.story.safe, R = S.right, L = S.left, m = measurer(c);
    const info = dayInfo(input.day, input.now), items = input.items || [];
    c.save(); c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0); c.direction = 'rtl';
    mesh(c, W, H, 1.6, null);
    brandPill(c, R - 6, 262, 84);
    c.save(); c.shadowColor = 'rgba(10,20,80,.5)'; c.shadowBlur = 30;
    rtl(c, info.label, R - 6, 446, 92, '#ffffff', 900); c.restore();
    rtl(c, [info.weekday, info.date].filter(Boolean).join('، '), R - 6, 532, 40, 'rgba(255,255,255,.95)', 700);
    heartbeat(c, L + 10, 404, 1.9, { width: 7, glow: 'rgba(126,231,255,.85)' });
    const shown = items.slice(0, 6), n = Math.max(1, shown.length), top = 600, avail = 1530 - top, gap = 18;
    const rh = Math.min(176, (avail - gap * (n - 1)) / n), th = rh - 24;
    shown.forEach((it, i) => {
      const y = top + i * (rh + gap), desk = deskOf(it.category);
      glass(c, L, y, R - L, rh, 30, { tint: desk.g[1], shadow: 34 });
      const tx = R - 12 - th;
      roundupThumb(c, it, tx, y + 12, th, th, 22, i);
      c.save(); c.font = font(24, 900); const nb = faDigits(i + 1), bw = Math.max(44, c.measureText(nb).width + 24); c.restore();
      pill(c, tx + th - bw - 8, y + 20, bw, 44, { grad: desk.g });
      rtl(c, faDigits(i + 1), tx + th - 8 - bw / 2, y + 43, 24, '#ffffff', 900, 'center');
      const right = tx - 24, maxW = right - (L + 28);
      const head = fitText(it.title, { maxWidth: maxW, maxLines: rh >= 150 ? 2 : 1, sizes: [40, 38, 36, 34, 32, 30], lineHeight: 1.36, measure: (s, z) => m(s, z, 900) });
      const meta = [clean(it.categoryName) || desk.name, clean(it.place), tehranTime(it.date)].filter(Boolean).join('، ');
      const blockH = head.lines.length * head.size * 1.36 + 36;
      let yy = y + (rh - blockH) / 2;
      textLines(c, head.lines, right, yy, head.size, head.size * 1.36, INK, 900);
      yy += head.lines.length * head.size * 1.36 + 4;
      rtl(c, meta, right, yy + 16, 24, desk.ink, 800);
    });
    const more = items.length - shown.length;
    const fy = 1590;
    if (more > 0) rtl(c, 'و ' + faDigits(more) + ' خبر دیگر در ریلز', R - 6, fy - 18, 30, '#ffffff', 800);
    accentRule(c, L + 40, fy + 14, R - L - 80);
    rtl(c, 'مرور کامل در', R - 6, fy + 58, 30, 'rgba(255,255,255,.95)', 700);
    c.save(); c.shadowColor = 'rgba(126,231,255,.8)'; c.shadowBlur = 20; ltr(c, SITE, L + 6, fy + 58, 40, '#ffffff', 900); c.restore();
    c.restore();
  }

  /* ------------------------------------------------------------------ full-text Story page drawing */
  function drawStoryPage(ctx, page, index, total, input) {
    const W = PAGE.width, H = PAGE.height, edge = 950;
    ctx.save(); ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
    const desk = deskOf(input.categoryId || input.category);
    mesh(ctx, W, H, 1.3 + index * 0.7, desk);
    ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    brandPill(ctx, 990, 150, 92);
    rtl(ctx, TAGLINE, 990, 268, 25, 'rgba(235,242,255,.92)', 600);
    glass(ctx, 90, 322, 900, 1346, 36, { tint: desk.g[1] });
    const titleItems = page.items.filter(item => item.kind === 'title');
    if (titleItems.length) {
      const last = titleItems[titleItems.length - 1];
      const bar = ctx.createLinearGradient(0, 350, 0, 460); bar.addColorStop(0, '#22c6e0'); bar.addColorStop(0.5, '#3f5ee8'); bar.addColorStop(1, '#c447a0');
      ctx.fillStyle = bar; ctx.fillRect(965, 350, 5, Math.min(110, last.y + last.height - 350));
    }
    for (const item of page.items) {
      ctx.font = font(item.font, item.weight);
      const text = item.justify ? justifyText(item.text, PAGE.measure, v => ctx.measureText(v).width) : item.text;
      ctx.fillStyle = item.kind === 'title' ? INK : '#17213b'; ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillText(text, edge, item.y);
    }
    const category = clean(input.category && DESKS[input.category] ? DESKS[input.category].name : input.categoryName || input.category) || 'گزارش محلی';
    chip(ctx, category, 960, 296, 56, desk.g);
    rtl(ctx, index === total - 1 ? 'پایان خبر' : 'ادامه در استوری بعدی ←', edge, 1712, 28, '#ffffff', 800);
    ltr(ctx, faDigits(index + 1) + ' / ' + faDigits(total), 130, 1712, 29, 'rgba(255,255,255,.92)', 800);
    accentRule(ctx, 130, 1750, 820);
    ltr(ctx, String(input.url || '').replace(/^https?:\/\//, ''), 540, 1784, 24, 'rgba(255,255,255,.9)', 600, 'center');
    ctx.fillStyle = 'rgba(255,255,255,.3)'; rr(ctx, 320, 1844, 440, 6, 3); ctx.fill();
    const prog = ctx.createLinearGradient(320, 0, 760, 0); prog.addColorStop(0, '#7ee7ff'); prog.addColorStop(1, '#ff9fd0');
    ctx.fillStyle = prog; rr(ctx, 320, 1844, Math.max(6, 440 * ((index + 1) / total)), 6, 3); ctx.fill();
    ctx.restore();
  }

  /* ================================================================== browser-only: assets */
  let fontPromise = null;
  function loadFonts() {
    if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
    if (!fontPromise) {
      fontPromise = (async () => {
        try {
          if (typeof FontFace === 'function' && !Array.from(document.fonts).some(f => f.family.replace(/"/g, '') === 'NabzVazir')) {
            const face = new FontFace('NabzVazir', 'url(' + FONT_URL + ') format("woff2")', { weight: '100 900', style: 'normal' });
            document.fonts.add(face);
            await Promise.race([face.load(), new Promise(r => setTimeout(r, 6000))]);
          }
          await Promise.race([Promise.all([500, 700, 800, 900].map(w => document.fonts.load(w + ' 40px NabzVazir', 'نبض ساردو ۱۲۳'))), new Promise(r => setTimeout(r, 4000))]);
        } catch { /* fall back to the page font */ }
      })();
    }
    return fontPromise;
  }
  /* Load a real photo for the templates. Returns {image, kind:'photo'} or {kind:'none', reason}.
     Rejects blank (solid-colour or black) uploads and images too small for a 1080px frame. */
  async function loadArt(url, opts) {
    const o = opts || {};
    if (!url) return { kind: 'none', reason: 'no-photo' };
    if (/\.svg(?:[?#]|$)/i.test(url) || /auto-cover-|news-cover|placeholder\.svg/i.test(url)) return { kind: 'none', reason: 'designed-cover' };
    let bitmap = null;
    const abs = new URL(url, location.href).href;
    try {
      const r = await fetch(abs, { mode: new URL(abs).origin === location.origin ? 'same-origin' : 'cors', credentials: 'omit', cache: 'force-cache', signal: o.signal });
      if (r.ok) { const b = await r.blob(); if (/^image\//i.test(b.type) && typeof createImageBitmap === 'function') bitmap = await createImageBitmap(b); }
    } catch { /* try an <img> next */ }
    if (!bitmap) {
      bitmap = await new Promise(resolve => {
        const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
        const t = setTimeout(() => resolve(null), 8000);
        img.onload = () => { clearTimeout(t); resolve(img.naturalWidth ? img : null); };
        img.onerror = () => { clearTimeout(t); resolve(null); };
        img.src = abs;
      });
    }
    if (!bitmap) return { kind: 'none', reason: 'unreachable' };
    const w = bitmap.width || bitmap.naturalWidth, h = bitmap.height || bitmap.naturalHeight;
    if (Math.min(w, h) < 360) return { kind: 'none', reason: 'too-small', width: w, height: h };
    try {
      const probe = document.createElement('canvas'); probe.width = probe.height = 24;
      const pc = probe.getContext('2d', { willReadFrequently: true }); pc.drawImage(bitmap, 0, 0, 24, 24);
      const d = pc.getImageData(0, 0, 24, 24).data; let sum = 0, sq = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; sq += l * l; }
      const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
      if (sd < 7 || mean < 12) return { kind: 'none', reason: 'blank', mean, sd };
    } catch { return { kind: 'none', reason: 'cross-origin' }; } // a tainted canvas could not be exported anyway
    return { image: bitmap, kind: 'photo', width: w, height: h };
  }

  /* ================================================================== browser-only: export */
  function canvasFor(W, H) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; }
  async function stillFile(input, art, opts) {
    await loadFonts();
    const o = Object.assign({ format: 'story', variant: 'glass' }, opts || {});
    const F = FORMATS[o.format];
    const cv = canvasFor(F.w, F.h), c = cv.getContext('2d', { alpha: false });
    renderStill(c, input, art, o);
    const png = o.format === 'story';
    const blob = await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('export-failed')), png ? 'image/png' : 'image/jpeg', png ? undefined : 0.93));
    cv.width = cv.height = 0;
    const name = fileBase(input) + '-' + (o.format === 'story' ? 'story' : o.format === 'post11' ? 'post-1x1' : 'post-4x5') + '-' + o.variant + (png ? '.png' : '.jpg');
    return new File([blob], name, { type: blob.type });
  }
  async function renderStoryPages(input, onProgress, isCancelled) {
    await loadFonts();
    const canvas = canvasFor(PAGE.width, PAGE.height), ctx = canvas.getContext('2d', { alpha: false });
    try {
      const pages = paginateStory(input, (text, size, weight) => { ctx.font = font(size, weight); return ctx.measureText(text).width; });
      const files = [];
      for (let i = 0; i < pages.length; i++) {
        if (isCancelled && isCancelled()) return null;
        drawStoryPage(ctx, pages[i], i, pages.length, input);
        const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('story-png-failed')), 'image/png'));
        files.push(new File([blob], 'nabze-sardo-text-story-' + String(i + 1).padStart(3, '0') + '-of-' + String(pages.length).padStart(3, '0') + '.png', { type: 'image/png' }));
        if (onProgress) onProgress(i + 1, pages.length);
      }
      return files;
    } finally { canvas.width = 0; canvas.height = 0; }
  }

  /* A soft, original soundtrack synthesised on the device (no recorded or copyrighted music):
     a warm pad, a quiet double heartbeat under the intro and a gentle chime on each new scene. */
  async function soundtrack(plan, sampleRate) {
    const OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OAC) return null;
    const sr = sampleRate || 48000, dur = plan.duration;
    const ctx = new OAC(2, Math.ceil(sr * dur), sr);
    const master = ctx.createGain(); master.gain.value = 0;
    master.gain.setValueAtTime(0, 0); master.gain.linearRampToValueAtTime(0.34, 1.6);
    master.gain.setValueAtTime(0.34, Math.max(1.7, dur - 2.2)); master.gain.linearRampToValueAtTime(0, dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.4;
    lp.connect(master); master.connect(ctx.destination);
    const chords = [[174.61, 220, 261.63, 329.63], [146.83, 220, 261.63, 349.23], [130.81, 196, 246.94, 329.63], [155.56, 233.08, 293.66, 349.23]];
    // Four chords over a short Reel; a long roundup cycles them so the harmony keeps moving (~8 s each).
    const steps = Math.max(chords.length, Math.ceil(dur / 8)), span = dur / steps;
    Array.from({ length: steps }, (_, k) => chords[k % chords.length]).forEach((ch, ci) => ch.forEach((f, i) => {
      for (const det of [-4, 4]) {
        const o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); const st = ci * span, en = st + span + 1.2;
        g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.07, st + 1.4); g.gain.setValueAtTime(i === 0 ? 0.16 : 0.07, Math.max(st + 1.5, en - 1.6)); g.gain.linearRampToValueAtTime(0, en);
        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        o.connect(g); if (pan) { pan.pan.value = det < 0 ? -0.35 : 0.35; g.connect(pan); pan.connect(lp); } else g.connect(lp);
        o.start(st); o.stop(Math.min(dur, en));
      }
    }));
    const thump = at => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(92, at); o.frequency.exponentialRampToValueAtTime(48, at + 0.18); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.9, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28); o.connect(g); g.connect(master); o.start(at); o.stop(at + 0.3); };
    thump(0.55); thump(0.8); thump(1.75); thump(2.0);
    const chime = (at, f) => { if (at >= dur - 0.5) return; const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.05, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6); o.connect(g); g.connect(master); o.start(at); o.stop(at + 1.7); };
    plan.scenes.forEach((s, i) => chime(s.start + 0.3, [659.25, 783.99, 880, 987.77][i % 4]));
    chime(plan.outro[0] + 0.2, 1046.5);
    return ctx.startRendering();
  }

  let muxerPromise = null;
  function loadMuxer() {
    if (global.Mp4Muxer) return Promise.resolve(global.Mp4Muxer);
    if (!muxerPromise) muxerPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = '/assets/media/mp4-muxer.min.js'; s.async = true;
      s.onload = () => global.Mp4Muxer ? resolve(global.Mp4Muxer) : reject(new Error('muxer-missing'));
      s.onerror = () => { muxerPromise = null; reject(new Error('muxer-load')); };
      document.head.appendChild(s);
    });
    return muxerPromise;
  }
  async function pickVideoCodec(W, H, fps) {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032', 'avc1.42e032']) {
      try {
        const cfg = { codec, width: W, height: H, bitrate: 5000000, framerate: fps, avc: { format: 'avc' } };
        const r = await VideoEncoder.isConfigSupported(cfg);
        if (r && r.supported) return cfg;
      } catch { /* next */ }
    }
    return null;
  }
  async function pickAudioCodec() {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
    try {
      const cfg = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
      const r = await AudioEncoder.isConfigSupported(cfg);
      return r && r.supported ? cfg : null; // AAC only: Instagram rejects other audio inside MP4.
    } catch { return null; }
  }
  /* What this browser can make: 'mp4' (WebCodecs, offline, fast), 'record' (MediaRecorder, real time) or null. */
  async function videoSupport() {
    const cfg = await pickVideoCodec(1080, 1920, 30);
    if (cfg) return { mode: 'mp4', audio: !!(await pickAudioCodec()) };
    if (typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && HTMLCanvasElement.prototype.captureStream) {
      const mp4 = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
      return { mode: 'record', container: mp4 ? 'mp4' : 'webm', audio: true };
    }
    return null;
  }
  /* Make the Reel. Returns a File (video/mp4, or video/webm where the browser cannot write MP4). */
  async function makeReel(input, art, opts) {
    return encodeReel(opts, c => planReel(input, measurer(c)), (c, plan, t) => renderReelFrame(c, input, art, plan, t), plan => fileBase(input) + (plan.digest ? '-digest' : '-reel'));
  }
  /* The daily roundup Reel (up to 90 s): same encoder, same fallbacks, same AAC-only rule. */
  async function makeRoundupReel(input, opts) {
    const o = opts || {};
    return encodeReel(o, c => planRoundup(input, measurer(c), { per: o.per, summary: o.summary }), (c, plan, t) => renderRoundupFrame(c, input, plan, t), () => roundupFileBase(input));
  }
  async function roundupStillFile(input) {
    await loadFonts();
    const cv = canvasFor(1080, 1920), c = cv.getContext('2d', { alpha: false });
    renderRoundupStill(c, input);
    const blob = await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('export-failed')), 'image/png'));
    cv.width = cv.height = 0;
    return new File([blob], roundupFileBase(input) + '-cover.png', { type: 'image/png' });
  }
  async function encodeReel(opts, planFor, drawFor, nameFor) {
    const o = Object.assign({ audio: true, onProgress: () => {}, signal: null }, opts || {});
    await loadFonts();
    const W = 1080, H = 1920;
    const cv = canvasFor(W, H), c = cv.getContext('2d', { alpha: false });
    const plan = planFor(c);
    const draw = t => drawFor(c, plan, t);
    const total = plan.frames, fps = plan.fps;
    const check = () => { if (o.signal && o.signal.aborted) throw new DOMException('cancelled', 'AbortError'); };
    const name = nameFor(plan);
    const vcfg = await pickVideoCodec(W, H, fps);
    // Long roundups use a slightly lower bitrate so a 90-second file stays light on phones.
    if (vcfg && plan.duration > 45) vcfg.bitrate = 4000000;
    try {
      if (vcfg) {
        const Mp4Muxer = await loadMuxer();
        const acfg = o.audio ? await pickAudioCodec() : null;
        const audioBuffer = acfg ? await soundtrack(plan, acfg.sampleRate).catch(() => null) : null;
        const muxer = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
          video: { codec: 'avc', width: W, height: H, frameRate: fps },
          audio: audioBuffer ? { codec: 'aac', numberOfChannels: 2, sampleRate: acfg.sampleRate } : undefined
        });
        let failure = null;
        const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failure = e; } });
        venc.configure(vcfg);
        for (let i = 0; i < total; i++) {
          check(); if (failure) throw failure;
          draw(i / fps);
          const frame = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
          venc.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close();
          while (venc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
          if (i % 15 === 0) { o.onProgress(Math.floor(i * 92 / total)); await new Promise(r => setTimeout(r, 0)); }
        }
        await venc.flush(); venc.close();
        if (failure) throw failure;
        if (audioBuffer) {
          const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: e => { failure = e; } });
          aenc.configure(acfg);
          const sr = audioBuffer.sampleRate, n = audioBuffer.length, block = 1024;
          const L = audioBuffer.getChannelData(0), Rr = audioBuffer.getChannelData(1);
          for (let s = 0; s < n; s += block) {
            const len = Math.min(block, n - s), data = new Float32Array(len * 2);
            data.set(L.subarray(s, s + len), 0); data.set(Rr.subarray(s, s + len), len);
            const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(s * 1e6 / sr), data });
            aenc.encode(ad); ad.close();
          }
          await aenc.flush(); aenc.close();
          if (failure) throw failure;
        }
        o.onProgress(97);
        muxer.finalize();
        const buf = muxer.target.buffer;
        if (!buf || buf.byteLength < 4096) throw new Error('empty-mp4');
        o.onProgress(100);
        return { file: new File([buf], name + '.mp4', { type: 'video/mp4' }), plan, audio: !!audioBuffer, mode: 'mp4' };
      }
      return await recordReel(cv, draw, plan, name, o);
    } finally { cv.width = cv.height = 0; }
  }
  // Real-time fallback (MediaRecorder) for browsers without WebCodecs H.264.
  async function recordReel(cv, draw, plan, name, o) {
    if (typeof MediaRecorder === 'undefined' || !cv.captureStream) throw new Error('video-unsupported');
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const type = types.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
    const stream = cv.captureStream(plan.fps);
    let actx = null;
    if (o.audio) {
      try {
        const buf = await soundtrack(plan, 48000);
        const AC = global.AudioContext || global.webkitAudioContext;
        if (buf && AC) { actx = new AC(); const src = actx.createBufferSource(); src.buffer = buf; const dest = actx.createMediaStreamDestination(); src.connect(dest); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t)); src.start(); }
      } catch { actx = null; }
    }
    try {
      return await new Promise((resolve, reject) => {
        const rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 6000000 }, type ? { mimeType: type } : {}));
        const chunks = []; let done = false; const start = performance.now();
        const stop = () => { try { if (rec.state !== 'inactive') rec.stop(); } catch { } };
        const fail = e => { if (done) return; done = true; stop(); reject(e); };
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onerror = () => fail(new Error('recorder'));
        rec.onstop = () => {
          if (done) return; done = true;
          const mime = rec.mimeType || type || 'video/webm', blob = new Blob(chunks, { type: mime });
          if (!blob.size) { reject(new Error('empty-video')); return; }
          const ext = /mp4/i.test(mime) ? 'mp4' : 'webm';
          resolve({ file: new File([blob], name + '.' + ext, { type: mime.split(';')[0] }), plan, audio: !!actx, mode: 'record' });
        };
        const tick = () => {
          if (done) return;
          if (o.signal && o.signal.aborted) { fail(new DOMException('cancelled', 'AbortError')); return; }
          if (document.hidden) { fail(new Error('page-hidden')); return; }
          const t = (performance.now() - start) / 1000;
          draw(Math.min(plan.duration, t));
          o.onProgress(Math.min(99, Math.floor(t * 100 / plan.duration)));
          if (t >= plan.duration) { stop(); return; }
          requestAnimationFrame(tick);
        };
        rec.start(1000); tick();
      });
    } finally { stream.getTracks().forEach(t => t.stop()); if (actx) actx.close().catch(() => {}); }
  }

  /* ------------------------------------------------------------------ input from a page */
  function fromArticleRoot(root) {
    const ds = root.dataset || {};
    const q = s => root.querySelector(s);
    const body = extractText(q('.article-body .lang-fa') || q('.article-body'));
    const kind = ds.articleImageKind || 'none';
    return {
      title: clean(ds.articleTitle || (q('h1') && q('h1').textContent) || document.title),
      lead: clean(ds.articleLead || (q('.article-deck') && q('.article-deck').textContent) || ''),
      body, paragraphs: body.split(/\n+/).map(clean).filter(Boolean),
      category: ds.articleCategoryId || '',
      categoryName: clean((q('.article-category-pill') && q('.article-category-pill').textContent) || ''),
      place: clean(ds.articlePlace || ''),
      image: (kind === 'photo' || kind === 'real') && ds.articleImage ? ds.articleImage : '',
      video: ds.articleVideo || '', videoType: ds.articleVideoType || 'video/mp4',
      date: ds.articleDate || ((q('time[datetime]') || {}).getAttribute ? q('time[datetime]').getAttribute('datetime') : ''),
      url: new URL(ds.articleUrl || location.pathname, location.origin).href,
      code: String(ds.articleUrl || location.pathname).split('/').pop(),
      breaking: !!q('.nz-flag')
    };
  }

  const api = {
    FONT, FORMATS, VARIANTS, DESKS, REEL, PAGE, SITE, WORDMARK,
    clean, fixColon, faDigits, deskOf, wrapText, balance, fitText, sentences, leadOf, summaryOf, parseDate, persianDate, caption, fileBase,
    planReel, storyParagraphs, paginateStory, justifyText, extractText, zipFiles, crc32, dailyHeadlines,
    ROUNDUP, tehranDay, tehranTime, shiftDay, dayInfo, dayStories, recentDays, planRoundup, roundupLimit, roundupDuration, roundupPer, roundupCaption, roundupFileBase,
    selInit, selToggle, selAll, selNone, selMove, selMoveTo, selChosen,
    // browser
    loadFonts, loadArt, renderStill, renderReelFrame, renderRoundupFrame, renderRoundupStill, drawStoryPage, stillFile, roundupStillFile, renderStoryPages, makeReel, makeRoundupReel, videoSupport, soundtrack, fromArticleRoot, measurer
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') global.NabzMedia = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
