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

test('One featured photograph does not leave the live hero stuck on one headline', async () => {
  const {selectHeroSlides} = await import('../gemini-source/src/utils/heroSlides.mjs');
  const now=Date.now();
  const stories=Array.from({length:6},(_,id)=>({
    id, publishedAt:new Date(now-id*60000).toISOString(),
    featuredInHero:id===3, coverImage:id===3?'lead.jpg':''
  }));
  const slides=rows=>selectHeroSlides(rows,a=>!!a.coverImage,now).map(a=>a.id);
  assert.deepEqual(slides(stories),[3,0,1,2]);
  assert.deepEqual(slides([]),[]);
  assert.deepEqual(slides([stories[0],stories[0]]),[0]);
  assert.deepEqual(slides([stories[2],stories[0]]),[2,0]);
  stories[1].featuredInHero=true;
  assert.deepEqual(slides(stories),[3,1,0,2]);
  stories[1].publishedAt=new Date(now+3600000).toISOString();
  stories[3].publishedAt=new Date(now-9*86400000).toISOString();
  assert.deepEqual(slides(stories),[0,2,4,5]);
  assert.deepEqual(slides([stories[3]]),[3]);
});

test('Hero shares its visual clock with playback, including visibility and dialog pauses',()=>{
  const hero=src('components/LiveHero.tsx');
  assert.match(hero,/visibilitychange/);
  assert.match(hero,/IntersectionObserver/);
  assert.match(hero,/onAnimationEnd/);
  assert.match(hero,/ArrowLeft/);
  assert.match(src('aurum.css'),/body:has\(dialog\[open\]\).*--lead-state:paused/);
});
