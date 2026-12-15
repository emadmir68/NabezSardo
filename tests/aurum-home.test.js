const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = file => fs.readFileSync(path.join(__dirname, '../gemini-source/src', file), 'utf8');

test('Premium homepage retains editorial covers, illustration fallback and navigation', () => {
  const hero = src('components/LiveHero.tsx');
  assert.match(hero, /<NewsCover .*priority/);
  assert.match(hero, /prefers-reduced-motion/);
  assert.match(hero, /onToggleBookmark\(a.id\)/);
  assert.match(src('main.tsx'), /aurum\.css/);
});

test('Headline refresh respects tab visibility and the admin boundary', () => {
  const app = src('App.tsx');
  assert.match(app, /if\(isAdminRoute\)return;[\s\S]*document.visibilityState==='visible'/);
  assert.match(app, /window.clearTimeout\(timer\)/);
  assert.match(src('components/TopBar.tsx'), /توقف تیترها/);
});

test('Editorial cards provide accessible links, labelled fallback art and separate save controls', () => {
  const card = src('components/MagazineCards.tsx');
  assert.match(card, /!isPlaceholderCoverUrl\(url\)/);
  assert.match(card, /تصویرسازی/);
  assert.match(card, /<\/a>\s*\{onToggleBookmark&&<button/);
  assert.match(src('components/FrontPageEditorial.tsx'), /aria-controls="news-filters"/);
  assert.ok(fs.statSync(path.join(__dirname, '../gemini-source/src/desk-art.webp')).size > 0);
});

test('Search, related news, the lead and listings share the labelled cover fallback', () => {
  for (const component of ['SearchModal', 'ArticleReader', 'LiveHero', 'MagazineCards']) {
    assert.match(src('components/'+component+'.tsx'), /<NewsCover /);
  }
  const cover = src('components/MagazineCards.tsx');
  assert.match(cover, /a.coverImage,.*a.gallery/);
  assert.match(cover, /!failed.includes\(url\)/);
  assert.match(cover, /onError=.*setFailed/);
});
