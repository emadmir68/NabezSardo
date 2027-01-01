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

// Pass 2, "Kerman Press" (public/assets/luxe/press.css): the layer that removes the glass/mesh "AI look".
const press=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/press.css'),'utf8');
test('press.css loads last on every public page, after taste.css',()=>{
  for(const p of ['/','/all-news','/news/tst111','/about']){
    const {html}=R.renderLuxe(p,new URLSearchParams(),{articles:sample,now:new Date('Mon 2026-12-28 4:00 PM PST (UTC-08:00)')});
    const b=html.indexOf('/assets/luxe/taste.css'), c=html.indexOf('/assets/luxe/press.css');
    assert.ok(b>0&&c>b,p+': press.css must follow taste.css');
    assert.doesNotMatch(html,/nz-scene__blob|nz-cover__lens|nzm-g|nzb-g/,p+': no mesh blobs, glass lenses or gradient logo');
  }
});
test('press.css keeps the anti-slop floor: no backdrop blur, no gradient text, no tracked Persian, no pills, a11y text size kept',()=>{
  assert.doesNotMatch(press,/backdrop-filter:\s*blur/);
  assert.doesNotMatch(press,/background-clip:\s*text/);
  assert.doesNotMatch(press,/border-radius:\s*999px/);
  assert.doesNotMatch(press,/radial-gradient/);
  for(const m of press.matchAll(/letter-spacing:\s*([^;}]+)/g)) assert.equal(m[1].trim(),'0');
  for(const m of press.matchAll(/font-size:\s*([^;}]+)/g)) assert.match(m[1],/var\(--fs,1\)/,'font-size without --fs: '+m[1]);
});
test('a story without a photo gets an editorial typographic cover (desk ink or paper), never decoration',()=>{
  const {html}=R.renderLuxe('/news/tst111',new URLSearchParams(),{articles:sample,now:new Date('Mon 2026-12-28 4:00 PM PST (UTC-08:00)')});
  assert.match(html,/class="nz-cover nz-cover--banner nz-cover--ink" style="--c:#0b5ea8" aria-hidden="true"><span class="nz-cover__desk">آب‌وهوا<\/span><i class="nz-cover__rule"><\/i><span class="nz-cover__word">ساردوئیه<\/span>/);
});
