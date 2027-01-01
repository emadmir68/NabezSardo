'use strict';
// «ریلز خبرهای روز» — Tehran-day grouping, selection model, 90-second cap, safe zones, cover-photo rule, wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const M = require('../public/assets/media/nabz-media.js');

const measure = (s, size, weight = 500) => Array.from(String(s)).length * size * (weight >= 800 ? .52 : .48);
const story = (id, title, publishedAt, extra = {}) => Object.assign({ id, shortCode: id, title: { fa: title }, deck: { fa: 'خلاصه کوتاه خبر ' + title + ' برای مرور روز.' }, body: { fa: [] }, category: 'social', region: 'jiroft', status: 'published', publishedAt }, extra);
const NOW = Date.parse('2027-01-01T12:00:00Z'); // 15:30 Tehran, 1 Jan 2027

test('a day is the Tehran calendar day (UTC+03:30): boundaries at 20:30 UTC', () => {
  assert.equal(M.tehranDay('2026-12-31T20:29:59Z'), '2026-12-31');
  assert.equal(M.tehranDay('2026-12-31T20:30:00Z'), '2027-01-01');
  assert.equal(M.tehranDay('2027-01-01T20:29:59Z'), '2027-01-01');
  assert.equal(M.tehranDay(Date.parse('2026-12-31T21:00:00Z')), '2027-01-01');
  // The site's own "Fri 2027-01-01 ... PST" stamps parse too: 13:00 PST = 00:30 Tehran next day.
  assert.equal(M.tehranDay('Thu 2026-12-31 1:00 PM PST (UTC-08:00)'), '2027-01-01');
  assert.equal(M.tehranDay('Thu 2026-12-31 11:00 AM PST (UTC-08:00)'), '2026-12-31');
  assert.equal(M.shiftDay('2027-01-01', -1), '2026-12-31');
  assert.equal(M.shiftDay('2026-03-01', -1), '2026-02-28');
  assert.equal(M.tehranTime('2026-12-31T20:41:00Z'), '۰۰:۱۱');
});

test('day stories: only published, never future-dated, no duplicate headline, newest first', () => {
  const list = [
    story('a', 'بارش برف در ساردوئیه', '2027-01-01T05:00:00Z'),
    story('b', 'مهار حریق در جیرفت', '2027-01-01T08:00:00Z'),
    story('c', 'مهار حریق در جیرفت.', '2027-01-01T07:00:00Z'), // same headline, punctuation only
    story('d', 'پیش‌نویس', '2027-01-01T06:00:00Z', { status: 'draft' }),
    story('e', 'خبر آینده', '2027-01-01T18:00:00Z'), // after NOW
    story('f', 'دیروز', '2026-12-31T20:29:00Z'),
    story('g', 'بامداد امروز', '2026-12-31T20:31:00Z')
  ];
  const today = M.dayStories(list, '2027-01-01', { now: NOW }).map(a => a.id);
  assert.deepEqual(today, ['b', 'a', 'g']);
  assert.deepEqual(M.dayStories(list, '2026-12-31', { now: NOW }).map(a => a.id), ['f']);
  const days = M.recentDays(list, { now: NOW });
  assert.equal(days[0].key, '2027-01-01'); assert.equal(days[0].rel, 'today'); assert.equal(days[0].count, 3);
  assert.equal(days[1].key, '2026-12-31'); assert.equal(days[1].rel, 'yesterday'); assert.equal(days[1].count, 1);
  // today and yesterday are always offered, even when empty
  const empty = M.recentDays([], { now: NOW });
  assert.deepEqual(empty.map(d => [d.key, d.count]), [['2027-01-01', 0], ['2026-12-31', 0]]);
  assert.equal(M.dayInfo('2027-01-01', NOW).label, 'خبرهای امروز');
  assert.equal(M.dayInfo('2026-12-31', NOW).label, 'خبرهای دیروز');
  assert.equal(M.dayInfo('2026-12-20', NOW).label, 'خبرهای روز');
});

test('selection model: tick, untick, all/none, move keeps ticks, chosen follows list order', () => {
  let s = M.selInit(['1', '2', '3', '4']);
  assert.deepEqual(M.selChosen(s), ['1', '2', '3', '4']);
  s = M.selToggle(s, '2', false);
  assert.deepEqual(M.selChosen(s), ['1', '3', '4']);
  s = M.selMove(s, '4', -3);
  assert.deepEqual(s.order, ['4', '1', '2', '3']);
  assert.deepEqual(M.selChosen(s), ['4', '1', '3']);
  s = M.selMove(s, '4', -1); // already first: no-op
  assert.deepEqual(s.order, ['4', '1', '2', '3']);
  assert.deepEqual(M.selChosen(M.selNone(s)), []);
  assert.deepEqual(M.selChosen(M.selAll(s)), ['4', '1', '2', '3']);
  const before = M.selInit(['x', 'y']); M.selToggle(before, 'x', false);
  assert.deepEqual(M.selChosen(before), ['x', 'y'], 'state is immutable');
  assert.deepEqual(M.selChosen(M.selToggle(before, 'nope', true)), ['x', 'y'], 'unknown ids ignored');
});

test('timeline: 3.2 s intro, 4/5/6 s per story, never longer than 90 s (Instagram Reel cap)', () => {
  assert.equal(M.ROUNDUP.intro, 3.2);
  assert.deepEqual(M.ROUNDUP.perChoices, [4, 5, 6]);
  assert.equal(M.ROUNDUP.max, 90);
  const items = Array.from({ length: 40 }, (_, i) => ({ id: 's' + i, title: 'خبر شماره ' + (i + 1) + ' از جنوب کرمان', lead: 'خلاصه خبر برای مرور روز.', category: 'social' }));
  for (const per of M.ROUNDUP.perChoices) {
    const limit = M.roundupLimit(per);
    assert.ok(M.roundupDuration(limit, per) <= 90 + 1e-9, `per ${per}`);
    assert.ok(M.roundupDuration(limit + 1, per) > 90, `per ${per} limit is tight`);
    const plan = M.planRoundup({ day: '2027-01-01', now: NOW, items }, measure, { per });
    assert.equal(plan.scenes.length, limit);
    assert.equal(plan.dropped, items.length - limit);
    assert.ok(plan.duration <= 90);
    assert.equal(plan.frames, Math.round(plan.duration * 30));
    assert.equal(plan.scenes[0].start, 3.2);
    plan.scenes.forEach((s, i) => { assert.ok(Math.abs(s.end - s.start - per) < 1e-9); if (i) assert.ok(Math.abs(s.start - plan.scenes[i - 1].end) < 1e-9); });
  }
  const five = M.planRoundup({ day: '2027-01-01', now: NOW, items: items.slice(0, 5) }, measure, { per: 5 });
  assert.ok(Math.abs(five.duration - (3.2 + 25 + M.ROUNDUP.outro)) < 1e-9);
  assert.equal(five.dropped, 0);
  assert.equal(M.roundupPer(99), M.ROUNDUP.maxPer);
  assert.equal(M.roundupPer('x'), M.ROUNDUP.per);
});

test('safe zones: every story text block stays inside Instagram Reel safe area', () => {
  const S = M.FORMATS.reel.safe;
  const long = 'گزارش تفصیلی درباره برگزاری جلسه شورای اداری شهرستان جیرفت با حضور فرماندار و مدیران دستگاه‌های اجرایی برای بررسی مشکلات آب آشامیدنی روستاهای بخش ساردوئیه و راهکارهای فوری';
  const items = [long, 'کوتاه', long + ' ' + long, 'مهار حریق در جیرفت'].map((t, i) => ({ id: 'k' + i, title: t, lead: long, category: 'social' }));
  for (const summary of [true, false]) {
    const plan = M.planRoundup({ day: '2027-01-01', now: NOW, items }, measure, { per: 5, summary });
    for (const s of plan.scenes) {
      assert.ok(s.panelTop >= S.top, 'below top UI');
      assert.ok(s.panelBottom <= S.bottom, 'above caption/buttons');
      assert.ok(s.head.lines.length >= 1 && s.head.lines.length <= 4);
      assert.ok(s.head.lines.every(l => measure(l, s.head.size, 900) <= 820), 'headline within width');
      if (s.sum) assert.ok(s.sum.lines.every(l => measure(l, s.sum.size, 500) <= 820));
      const contentH = 64 + 40 + s.head.lines.length * s.head.size * 1.4 + 26 + (s.sum ? s.sum.lines.length * s.sum.size * 1.6 + 12 : 0) + 44;
      assert.ok(s.panelTop + contentH <= S.bottom + 1, 'content fits between panel top and safe bottom');
      if (!summary) assert.equal(s.sum, null);
    }
  }
  assert.ok(S.right - 820 >= S.left, '820 px text column fits inside left/right safe margins');
});

test('caption lists the headlines in order with the site link; file name carries the day', () => {
  const cap = M.roundupCaption({ day: '2027-01-01', now: NOW, items: [{ title: 'اول' }, { title: 'دوم' }] });
  assert.match(cap, /خبرهای امروز/);
  assert.match(cap, /۱\. اول\n۲\. دوم/);
  assert.match(cap, /nabzesardo\.ir/);
  assert.equal(M.roundupFileBase({ day: '2027-01-01' }), 'nabz-sardo-roundup-2027-01-01');
  assert.equal(M.roundupFileBase({ day: 'bad' }), 'nabz-sardo-roundup-day');
});

// Load the studio with a minimal DOM stub to read its public API.
function loadStudio() {
  const doc = { currentScript: null, readyState: 'complete', querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, head: { appendChild() {} }, documentElement: { style: {} } };
  const g = { document: doc, location: { origin: 'https://nabzesardo.ir' }, console };
  g.globalThis = g;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/assets/media/nabz-media-studio.js'), 'utf8'), g);
  return g.NabzMediaStudio;
}

test('cover photo rule: real photo or nothing — never an AI illustration, auto cover, SVG or stock hero', () => {
  const S = loadStudio();
  assert.equal(typeof S.openDaily, 'function');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/featured-abc.jpg' }), '/uploads/featured-abc.jpg');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/ns-art-v1-1a2b-3c4d.jpg' }), '');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/photo.jpg', illustrationUrl: '/uploads/photo.jpg' }), '', 'same file as the story illustration');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/auto-cover-12.svg' }), '');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/auto-cover-12.png' }), '');
  assert.equal(S.coverPhoto({ coverImage: 'data:image/png;base64,AAAA' }), '');
  assert.equal(S.coverPhoto({ coverImage: '/assets/gemini-design/hero_sarduiyeh_highlands_2.jpg' }), '');
  assert.equal(S.coverPhoto({ coverImage: '/uploads/auto-cover-1.svg', gallery: ['/uploads/ns-art-v1-x.jpg', { url: '/uploads/g2.jpg' }] }), '/uploads/g2.jpg', 'falls back to the first real gallery photo');
  const a = S.fromApiArticle(story('abc', 'تیتر', '2027-01-01T05:00:00Z', { coverImage: '/uploads/ns-art-v1-z.jpg', illustrationUrl: '/uploads/ns-art-v1-z.jpg' }));
  assert.equal(a.image, '');
  assert.equal(a.id, 'abc');
  assert.equal(a.url, 'https://nabzesardo.ir/news/abc');
});

test('studio wiring: [data-daily-reel] handler, Reels-tab entry, share-kit button, openDaily API', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/assets/media/nabz-media-studio.js'), 'utf8');
  assert.match(src, /closest\('\[data-daily-reel\]'\)/);
  assert.match(src, /data-daily-entry/);
  assert.match(src, /'data-daily-reel': ''[^\n]*'ریلز خبرهای روز'/);
  assert.match(src, /openDaily: opts => loadEngine\(\)\.then\(\(\) => openDaily\(opts\)\)/);
  assert.match(src, /async function openDaily\(opts\)/);
  assert.match(src, /'\/api\/gemini\/articles\?summary=1'/, 'reads the public, edge-cached list only');
  assert.doesNotMatch(src.slice(src.indexOf('async function openDaily')), /method:\s*'(POST|PUT|DELETE)'/, 'builder never writes');
  const css = fs.readFileSync(path.join(__dirname, '../public/assets/media/nabz-media-studio.css'), 'utf8');
  assert.match(css, /\.nzm--daily/);
  assert.match(css, /@media \(max-width:760px\)\{\n  \.nzm--daily \.nzm__body\{grid-template-columns:1fr\}/);
});

test('listing button: hidden server-side, lazy loader on /all-news and home, not on article pages', async () => {
  const R = await import('../src/luxe/render.mjs');
  const arts = [story('aaa111', 'بارش برف در محور ساردوئیه و جیرفت', '2026-12-31T08:00:00Z', { coverImage: '/uploads/featured-x.jpg', body: { fa: ['متن خبر بارش برف در محور ساردوئیه برای آزمون.'] } })];
  const longBody = 'فرماندار جیرفت در نشست شورای اداری شهرستان از آغاز عملیات اجرایی طرح آبرسانی به روستاهای بخش ساردوئیه خبر داد و گفت این طرح با اعتبار استانی و مشارکت دهیاری‌ها تا پایان سال به بهره‌برداری می‌رسد و مشکل کم‌آبی تابستان را برطرف می‌کند.';
  for (let i = 0; i < 8; i++) arts.push(story('bbb' + i, 'خبر آزمایشی شماره ' + (i + 1) + ' در جنوب کرمان', '2026-12-31T0' + (i % 9) + ':10:00Z', { body: { fa: [longBody] }, coverImage: '/uploads/featured-' + i + '.jpg' }));
  const now = new Date('2027-01-01T10:00:00Z');
  for (const p of ['/all-news', '/']) {
    const { html, status } = R.renderLuxe(p, new URLSearchParams(''), { articles: arts, now });
    assert.equal(status, 200);
    assert.match(html, /<button type="button" class="nz-daily-btn[^"]*" data-daily-reel-lazy hidden aria-haspopup="dialog">/, p);
    assert.match(html, /<span>ریلز خبرهای روز<\/span>/, p);
    assert.match(html, /\/assets\/media\/daily-reel-button\.js\?v=/, p);
    assert.doesNotMatch(html, /nabz-media-studio\.js/, p + ': studio loads only on press');
  }
  const art = R.renderLuxe('/news/aaa111', new URLSearchParams(''), { articles: arts, now }).html;
  assert.doesNotMatch(art, /data-daily-reel-lazy/);
  const btn = fs.readFileSync(path.join(__dirname, '../public/assets/media/daily-reel-button.js'), 'utf8');
  assert.ok(btn.length < 2600, 'loader stays tiny');
  assert.match(btn, /openDaily\(\{ returnFocus: b \}\)/);
  assert.doesNotThrow(() => new vm.Script(btn));
});
