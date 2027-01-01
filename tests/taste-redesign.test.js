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
