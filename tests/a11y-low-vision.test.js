'use strict';
// Accessibility panel for low-vision readers («دسترس‌پذیری»): markup contract, pre-paint script, CSS modes, panel script.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const css = fs.readFileSync(path.join(__dirname, '../public/assets/luxe/nabz.css'), 'utf8');
const a11yJs = fs.readFileSync(path.join(__dirname, '../public/assets/luxe/a11y.js'), 'utf8');
const sample = [
  { id: 'a1', shortCode: 'abc123', title: { fa: 'بارش برف در محور ساردوئیه' }, deck: { fa: 'هواشناسی از بارش برف خبر داد.' }, body: { fa: ['هواشناسی از بارش برف در محور ساردوئیه خبر داد. رانندگان احتیاط کنند.'] }, category: 'weather', region: 'sarduiyeh', coverImage: '/uploads/featured-x.jpg', gallery: ['/uploads/g1.jpg', '/uploads/g2.jpg'], publishedAt: '2026-12-28T10:00:00Z', status: 'published' },
  { id: 'a2', shortCode: 'def456', title: { fa: 'مهار حریق در جیرفت' }, deck: { fa: '' }, body: { fa: ['آتش‌نشانان حریق را مهار کردند.'] }, category: 'incidents', region: 'jiroft', coverImage: '', gallery: [], publishedAt: '2026-12-28T09:00:00Z', status: 'published' }
];
let R;
test.before(async () => { R = await import('../src/luxe/render.mjs'); });
const now = new Date('2026-12-28T16:00:00Z');
const render = p => R.renderLuxe(p, new URLSearchParams(''), { articles: sample, now });

test('header carries the «دسترس‌پذیری» button wired to the dialog on home, article and static pages', () => {
  for (const p of ['/', '/news/abc123', '/contact', '/all-news']) {
    const { html } = render(p);
    assert.match(html, /<button type="button" class="nz-a11y-btn" data-a11y-open aria-haspopup="dialog" aria-controls="nz-a11y" aria-expanded="false">/, p);
    assert.match(html, /<span>دسترس‌پذیری<\/span>/, p);
    assert.match(html, /id="nz-a11y" role="dialog" aria-modal="true" aria-labelledby="nz-a11y-h"[^>]*hidden data-a11y-panel/, p);
    assert.match(html, /\/assets\/luxe\/a11y\.js\?v=/, p);
  }
});

test('panel offers the three text sizes, four switches, reset and close', () => {
  const { html } = render('/');
  for (const v of ['""', '"lg"', '"xl"']) assert.match(html, new RegExp(`name="nz-a11y-text" value=${v} data-a11y-text`));
  for (const k of ['contrast', 'motion', 'spacing', 'links']) assert.match(html, new RegExp(`role="switch" class="nz-a11y-switch" data-a11y-key="${k}"`));
  assert.match(html, /data-a11y-reset/);
  assert.match(html, /class="nz-a11y__x" data-a11y-close aria-label="بستن پنل دسترس‌پذیری"/);
  assert.match(html, /معمولی[\s\S]*درشت[\s\S]*خیلی درشت/);
});

test('pre-paint script sits in <head> before the stylesheet and applies saved preferences', () => {
  const { html } = render('/');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes("localStorage.getItem('nz-a11y')"));
  assert.ok(head.indexOf("nz-a11y") < head.indexOf('nabz.css'), 'preferences applied before CSS loads (no flash)');
  // Execute the inline script against a fake <html> element.
  const src = R.A11Y_HEAD.replace(/^<script>|<\/script>$/g, '');
  const run = stored => {
    const attrs = {}, classes = new Set();
    const h = { setAttribute: (k, v) => { attrs[k] = v; }, classList: { add: c => classes.add(c) } };
    vm.runInNewContext(src, { document: { documentElement: h }, localStorage: { getItem: () => stored } });
    return { attrs, classes };
  };
  const all = run(JSON.stringify({ text: 'xl', contrast: 1, motion: 1, spacing: 1, links: 1 }));
  assert.deepEqual(all.attrs, { 'data-a11y-text': 'xl', 'data-a11y-contrast': 'high', 'data-a11y-motion': 'off', 'data-a11y-spacing': 'on', 'data-a11y-links': 'on' });
  assert.ok(all.classes.has('nz-a11y-js'));
  assert.deepEqual(run(JSON.stringify({ text: 'huge' })).attrs, {}, 'unknown sizes are ignored');
  assert.deepEqual(run('not json').attrs, {}, 'broken storage never throws');
  assert.deepEqual(run(null).attrs, {});
});

test('gallery images get Persian alt text', () => {
  const { html } = render('/news/abc123');
  assert.match(html, /alt="تصویر ۱ از گالری خبر: بارش برف در محور ساردوئیه"/);
});

test('CSS modes: text sizes, high contrast, stop motion + prefers-reduced-motion, readable spacing without letter-spacing, underlined links', () => {
  assert.match(css, /html\[data-a11y-text="lg"\]\{--fs:1\.18\}/);
  assert.match(css, /html\[data-a11y-text="xl"\]\{--fs:1\.36\}/);
  assert.match(css, /html\[data-a11y-contrast\]/);
  assert.match(css, /html\[data-a11y-motion\][^{]*\{[^}]*transform:none!important/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(css, /html\[data-a11y-spacing\] body,html\[data-a11y-spacing\] body \*\{letter-spacing:0!important\}/);
  const spacing = css.split('\n').filter(l => l.startsWith('html[data-a11y-spacing]'));
  assert.ok(spacing.length >= 4);
  assert.ok(!spacing.some(l => /letter-spacing:(?!0!important)/.test(l)), 'Persian must never get letter-spacing (breaks joined letters)');
  assert.match(css, /html\[data-a11y-links\]/);
  assert.match(css, /:focus-visible\{outline:3px solid/);
  assert.match(css, /\.nz-a11y-js \.nz-a11y-btn\{display:inline-flex\}/, 'button only shows when JS can run the panel');
});

test('390 px phones: header row may shrink so the new button never widens the page', () => {
  const m = css.match(/@media \(max-width:760px\)\{\n  \/\* phone header row[\s\S]*?\n\}/);
  assert.ok(m, 'phone header block present');
  assert.match(m[0], /\.nz-mast__row\{grid-template-columns:auto minmax\(0,1fr\)/);
  assert.match(m[0], /\.nz-mast__date,\.nz-mast__tools\{min-width:0\}/);
  assert.match(css, /@media \(max-width:480px\)\{\n  \.nz-mast__tz\{display:none\}/);
  assert.match(css, /@media \(max-width:360px\)\{[\s\S]*?\.nz-mast__date\{display:none\}/);
});

test('panel script: modal focus trap, Esc closes and returns focus, storage key, reset, reduced motion honoured', () => {
  assert.match(a11yJs, /KEY = 'nz-a11y'/);
  assert.match(a11yJs, /e\.key === 'Escape'/);
  assert.match(a11yJs, /e\.key !== 'Tab'/);
  assert.match(a11yJs, /lastOpener\.focus\(\)/);
  assert.match(a11yJs, /prefers-reduced-motion: reduce/);
  assert.match(a11yJs, /data-a11y-reset/);
  assert.match(a11yJs, /addEventListener\('storage'/);
  assert.doesNotThrow(() => new vm.Script(a11yJs));
});
