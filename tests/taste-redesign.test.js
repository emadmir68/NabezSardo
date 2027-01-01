'use strict';
// "Vision Glass · Kerman Light" refinement layer (public/assets/luxe/taste.css, docs/DESIGN.md).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const taste=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/taste.css'),'utf8');
let R;
test.before(async()=>{R=await import('../src/luxe/render.mjs');});
const sample=[{id:'t1',shortCode:'tst111',title:{fa:'بارش برف در ساردوئیه'},deck:{fa:'هواشناسی از بارش برف خبر داد.'},body:{fa:['هواشناسی از بارش برف در محور ساردوئیه خبر داد.']},category:'weather',region:'sarduiyeh',coverImage:'',gallery:[],publishedAt:'Mon 2026-12-28 2:00 AM PST (UTC-08:00)',status:'published'}];

test('every public page loads taste.css right after nabz.css (static asset, no server work)',()=>{
  for(const p of ['/','/all-news','/news/tst111','/about']){
    const {html}=R.renderLuxe(p,new URLSearchParams(),{articles:sample,now:new Date('2026-12-29T00:00:00Z')});
    const a=html.indexOf('/assets/luxe/nabz.css'), b=html.indexOf('/assets/luxe/taste.css');
    assert.ok(a>0&&b>a,p+': taste.css must follow nabz.css');
  }
});

test('taste.css removes generic-AI tells: no gradient text fills, no tracked Persian, no bounce easing',()=>{
  assert.doesNotMatch(taste,/background-clip:\s*text/);
  for(const m of taste.matchAll(/letter-spacing:\s*([^;}]+)/g)) assert.equal(m[1].trim(),'0');
  assert.doesNotMatch(taste,/cubic-bezier\([^)]*1\.[0-9]+/);
  assert.match(taste,/\.nz-wordmark__text\{[^}]*color:#fff/);
  assert.match(taste,/\.nz-card::before\{display:none\}/);
});

test('font sizes in taste.css scale with the low-vision text-size setting (var(--fs))',()=>{
  for(const m of taste.matchAll(/font-size:\s*([^;}]+)/g)){
    const v=m[1];
    if(/^var\(--t-/.test(v)) continue;
    assert.match(v,/var\(--fs,1\)/,'font-size without --fs: '+v);
  }
});

test('docs/DESIGN.md documents the system',()=>{
  const d=fs.readFileSync(path.join(__dirname,'../docs/DESIGN.md'),'utf8');
  for(const s of ['## 2. Colours','## 3. Typography','## 6. Components','letter-spaced','Vazirmatn']) assert.ok(d.includes(s),s);
});

// Pass 3: designed covers (stories without a real photo) are Kerman tile covers, not floating glass shapes.
test('a story without a photo gets a Kerman tile cover: desk colours, tile pattern, place name; no glass lenses or motif sprite',()=>{
  const now=new Date('Mon 2026-12-28 4:00 PM PST (UTC-08:00)');
  for(const p of ['/','/news/tst111','/all-news']){
    const {html}=R.renderLuxe(p,new URLSearchParams(),{articles:sample,now});
    assert.doesNotMatch(html,/<div class="nz-cover[^"]*"[^>]*><i class="nz-cover__lens/,p+': no floating glass lenses on covers');
    assert.doesNotMatch(html,/class="nz-sprite"|<use href="#nz-/,p+': the old motif sprite is gone');
  }
  const {html}=R.renderLuxe('/news/tst111',new URLSearchParams(),{articles:sample,now});
  assert.match(html,/<div class="nz-cover nz-cover--banner nz-cover--bannai" style="--c:#0b5ea8;--g1:#1f6fe0;--g2:#2fc6e0;--g3:#1d3f8f;--tx:\d+px;--ty:\d+px;--ga:\d+deg"><span class="nz-cover__desk" aria-hidden="true">آب‌وهوا<\/span><span class="nz-cover__word" aria-hidden="true">ساردوئیه<\/span><\/div>/);
});
test('a real photo always wins over the designed cover; AI illustrations never become covers',()=>{
  const now=new Date('Mon 2026-12-28 4:00 PM PST (UTC-08:00)');
  const withPhoto=[{...sample[0],coverImage:'/uploads/real-photo.jpg',illustrationUrl:'/uploads/ns-art-v1-x.jpg'}];
  const {html}=R.renderLuxe('/news/tst111',new URLSearchParams(),{articles:withPhoto,now});
  assert.match(html,/src="\/uploads\/real-photo\.jpg"/);
  const gal=[{...sample[0],coverImage:'/uploads/auto-cover-abc.svg',gallery:['/uploads/gallery-1.jpg'],illustrationUrl:'/uploads/ns-art-v1-y.jpg'}];
  const g=R.renderLuxe('/',new URLSearchParams(),{articles:gal,now}).html;
  assert.match(g,/src="\/uploads\/gallery-1\.jpg"/);
  assert.doesNotMatch(g,/ns-art-v1-y\.jpg"[^>]*fetchpriority|class="nz-cover[^>]*ns-art/);
});
test('tile covers are static CSS: three data-URI tiles, grain, no backdrop blur or gradient text on covers',()=>{
  const sec=taste.slice(taste.indexOf('5 · designed covers'),taste.indexOf('6 · home'));
  for(const t of ['khatam','bannai','shamseh']) assert.match(sec,new RegExp('\\.nz-cover--'+t+'\\{[^}]*--tile:url\\("data:image/svg\\+xml,'));
  assert.match(sec,/feTurbulence/);
  assert.match(sec,/\.nz-cover__lens,\.nz-cover__art\{display:none\}/);
  assert.doesNotMatch(sec,/radial-gradient/);
  assert.doesNotMatch(sec,/backdrop-filter:\s*blur/);
  assert.doesNotMatch(sec,/background-clip:\s*text/);
});
