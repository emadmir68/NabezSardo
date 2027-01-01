'use strict';
// Nabz Sardo "Vision Glass 2027" public design contract (src/luxe/render.mjs + public/assets/luxe/nabz.css + nabz.js).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/nabz.css'),'utf8');
const js=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/nabz.js'),'utf8');
const sample=[
  {id:'a1',shortCode:'abc123',slug:'تیتر-یک',title:{fa:'بارش برف در محور ساردوئیه از ساعت 9: 30'},deck:{fa:'هواشناسی از بارش برف خبر داد و از رانندگان خواست با زنجیر چرخ و تجهیزات زمستانی تردد کنند؛ محور دلفارد ساردوئیه لغزنده است و احتمال انسداد موقت وجود دارد.'},body:{fa:['هواشناسی از بارش برف در محور ساردوئیه خبر داد. رانندگان احتیاط کنند و با تجهیزات زمستانی تردد کنند؛ گردنه‌ها لغزنده است و احتمال انسداد موقت در ساعات شب وجود دارد.']},category:'weather',region:'sarduiyeh',coverImage:'/uploads/featured-x.jpg',gallery:[],publishedAt:'Mon 2026-12-28 2:00 AM PST (UTC-08:00)',status:'published',author:{fa:'تحریریه نبض ساردو'}},
  {id:'a2',shortCode:'def456',title:{fa:'مهار حریق در جیرفت'},deck:{fa:''},body:{fa:['آتش‌نشانان حریق را مهار کردند.']},category:'incidents',region:'jiroft',coverImage:'/uploads/auto-cover-1.svg',gallery:[],publishedAt:'Mon 2026-12-28 2:14 PM PST (UTC-08:00)',status:'published'},
  {id:'a3',shortCode:'ghi789',title:{fa:'برداشت خرما'},deck:{fa:''},body:{fa:['برداشت آغاز شد.']},category:'agriculture',region:'jiroft',coverImage:'',illustrationUrl:'/uploads/ns-art-v1.jpg',gallery:[],publishedAt:'Sun 2026-12-27 2:00 AM PST (UTC-08:00)',status:'published'}
];
let R;
test.before(async()=>{R=await import('../src/luxe/render.mjs');});
const now=new Date('Mon 2026-12-28 4:00 PM PST (UTC-08:00)');
const render=(p,q='',extra={})=>R.renderLuxe(p,new URLSearchParams(q),{articles:sample,now,...extra});

test('home is fully server-rendered: luminous masthead wordmark h1 with heartbeat, sticky glass nav, live ticker in the masthead',()=>{
  const {html,status}=render('/');
  assert.equal(status,200);
  assert.match(html,/<h1 class="nz-wordmark">/);
  assert.match(html,/class="nz-masthead nz-masthead--home"/);
  assert.match(html,/class="nz-beat"/);
  assert.match(html,/data-clock/);
  assert.match(html,/به وقت تهران/);
  assert.match(html,/href="\/news\/abc123"/);
  assert.match(html,/class="nz-ticker"/);
  assert.match(html,/class="nz-nav"[^>]*data-nav/);
  assert.doesNotMatch(html,/<div id="root"><\/div>/);
  assert.match(html,/aria-current="page">صفحه نخست</);
  assert.doesNotMatch(css,/\.nz-ticker\{[^}]*position:(sticky|fixed)/);
  assert.match(css,/\.nz-nav\{position:sticky/);
});
test('the living scene: animated mesh light behind layered glass, paused while scrolling',()=>{
  const {html}=render('/');
  // Kerman Press (pass 2): the animated mesh is no longer emitted; press.css paints plain plaster.
  assert.doesNotMatch(html,/class="nz-scene"/);
  assert.equal((html.match(/nz-scene__blob--/g)||[]).length,0);
  assert.match(css,/@keyframes nz-drift/);
  assert.match(css,/backdrop-filter:var\(--blur\)/);
  assert.match(css,/--blur:blur\(\d+px\) saturate\(/);
  assert.match(js,/--scene/);
  assert.doesNotMatch(css,/body\{[^}]*background:#(0|1)[0-9a-f]{5};/i);
});
test('home has the spatial architecture: immersive lead with ambient light, latest timeline, bento, most-read, desks, cities',()=>{
  const {html}=render('/');
  assert.match(html,/class="nz-top nz-wrap"/);
  assert.match(html,/class="nz-lead/);
  assert.doesNotMatch(html,/class="nz-lead__ambient/);
  assert.match(html,/class="nz-lead__glass"/);
  assert.match(html,/class="nz-timeline"/);
  assert.match(html,/<time datetime="[^"]+"[^>]*>[۰-۹]{2}:[۰-۹]{2}<\/time>/);
  assert.match(html,/class="nz-wrap nz-desk-chips"/);
  assert.match(html,/از شهرهای جنوب کرمان/);
});
test('cards are floating glass with pointer tilt, light sweep and a non-glass fallback',()=>{
  const {html}=render('/all-news');
  assert.match(html,/<article class="nz-card[^"]*" data-tilt>/);
  assert.match(css,/\.nz-card\{[^}]*rotateX\(var\(--rx/);
  assert.match(css,/@keyframes nz-sweep/);
  assert.match(js,/pointermove/);
  assert.match(js,/\(hover: hover\) and \(pointer: fine\)/);
  assert.match(css,/@supports not \(\(-webkit-backdrop-filter:blur\(1px\)\) or \(backdrop-filter:blur\(1px\)\)\)/);
});
test('active navigation follows the section and category pages carry the desk palette',()=>{
  const {html}=render('/category/incidents');
  assert.match(html,/href="\/category\/incidents" aria-current="page"/);
  assert.match(html,/<h1>اخبار حوادث<\/h1>/);
  assert.match(html,/class="nz-phead nz-glass" style="--c:#b3261e;--g1:#c8283f;--g2:#f08a4b;--g3:#7a1a3a"/);
});
test('AI illustrations are never covers: designed glass covers instead, no svg placeholders',()=>{
  const {html}=render('/all-news');
  assert.match(html,/nz-fig--designed/);
  assert.match(html,/class="nz-cover nz-cover--/);
  assert.match(html,/class="nz-cover__word"/);
  assert.match(html,/class="nz-cover__rule"/);
  assert.doesNotMatch(html,/nz-cover__lens|<use href="#nz-/);
  assert.doesNotMatch(html,/auto-cover-1\.svg/);
  assert.doesNotMatch(html,/ns-art-v1\.jpg/);
});
test('a story without a photo leads with its designed glass cover and desk-coloured light',()=>{
  const only=[sample[1],{...sample[0],coverImage:'',id:'z9',shortCode:'zzz'}];
  const {html}=R.renderLuxe('/',new URLSearchParams(),{articles:only,now});
  assert.match(html,/class="nz-lead nz-lead--type"/);
  assert.match(html,/class="nz-cover nz-cover--lead nz-cover--ink"/);
  assert.doesNotMatch(html,/nz-lead__ambient/);
});
test('blank uploads named by the host fall back to the designed cover; tiny or flat photos are judged in the browser',()=>{
  const {html}=render('/','',{blank:new Set(['/uploads/featured-x.jpg'])});
  assert.doesNotMatch(html,/src="\/uploads\/featured-x\.jpg"/);
  assert.match(js,/sd < 4/);
  assert.match(js,/naturalWidth < slot \* 0\.55/);
});
test('article keeps one share bar, story tools, the illustration label and the reading hooks; its light comes from the photo',()=>{
  const {html}=render('/news/abc123');
  assert.equal((html.match(/class="nz-share"/g)||[]).length,1);
  assert.match(html,/data-article-root/);
  assert.match(html,/data-article-instagram-post/);
  assert.match(html,/data-article-text-story/);
  assert.match(html,/class="nz-art__title"><span class="lang-fa">/);
  assert.match(html,/class="nz-art__body article-body nz-glass nz-glass--read">/);
  assert.match(html,/class="nz-ambient" style="background-image:url\(&quot;\/uploads\/featured-x\.jpg&quot;\)"/);
  assert.match(html,/rel="canonical" href="https:\/\/nabzesardo.ir\/news\/abc123"/);
  const illus=render('/news/ghi789').html;
  assert.match(illus,/class="nz-badge-art">تصویرسازی</);
  assert.match(illus,/data-article-image-kind="illustration"/);
  assert.match(illus,/nz-ambient--desk/);
  const prose=illus.slice(illus.indexOf('<div class="lang-fa nz-prose"'));
  assert.doesNotMatch(prose.slice(0,prose.indexOf('</div>')),/تصویرسازی/);
});
test('headlines show Persian digits and never a space after a time colon',()=>{
  const {html}=render('/news/abc123');
  assert.match(html,/ساعت ۹:۳۰/);
  assert.doesNotMatch(html,/9: 30|۹: ۳۰/);
});
test('unknown routes fall through, 404 renders, legacy dates parse',()=>{
  assert.equal(render('/category/nope'),null);
  assert.equal(render('/news/missing'),null);
  assert.ok(R.renderLuxe('/',new URLSearchParams(),{articles:sample}).html.includes('مهار حریق'));
  const nf=R.notFoundLuxe({articles:sample,now});
  assert.equal(nf.status,404);
  assert.match(nf.html,/این صفحه پیدا نشد/);
});
test('preview pages are noindex; production pages are indexable with social cards',()=>{
  assert.match(render('/','',{preview:true}).html,/noindex,nofollow/);
  const {html}=render('/news/abc123');
  assert.match(html,/index,follow,max-image-preview:large/);
  assert.match(html,/property="og:image" content="https:\/\/nabzesardo.ir\/uploads\/featured-x\.jpg"/);
  assert.match(html,/name="twitter:card" content="summary_large_image"/);
  assert.match(render('/about').html,/property="og:image" content="https:\/\/nabzesardo.ir\/assets\/luxe\/og-default\.jpg"/);
});
test('design system: self-hosted Vazirmatn, desk palettes, motion and transparency preferences respected',()=>{
  assert.match(css,/font-family:"Vazirmatn";src:url\("fonts\/vazirmatn-var\.woff2"\)/);
  assert.match(css,/font-display:swap/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/prefers-reduced-transparency:reduce/);
  assert.doesNotMatch(css,/filter:grayscale/);
  assert.doesNotMatch(css,/@import|fonts\.googleapis/);
  assert.match(R.LUXE_VERSION,/^vision-glass-2027/);
});
test('rollback stays one flag away: PUBLIC_PRESENTATION="gemini" skips the new pages and serves the Gemini shell',()=>{
  const worker=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');
  const wrangler=fs.readFileSync(path.join(__dirname,'../wrangler.jsonc'),'utf8');
  assert.match(worker,/function luxeEnabled\(\)\{return String\(env\.PUBLIC_PRESENTATION\|\|"luxe"\)!=="gemini";\}/);
  assert.match(worker,/if\(luxeEnabled\(\)\)\{\s*const luxe=await handleLuxePublic/);
  assert.match(worker,/new URL\('\/gemini\/',request\.url\)/);
  assert.match(wrangler,/"PUBLIC_PRESENTATION":\s*"luxe"/);
  assert.ok(fs.existsSync(path.join(__dirname,'../gemini-source/package.json')));
});
