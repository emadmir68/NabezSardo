'use strict';
// Nabz Sardo 2027 "Masterpiece" public design contract (src/luxe/render.mjs + public/assets/luxe/nabz.css).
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

test('home is fully server-rendered: masthead wordmark h1, sticky nav, real links, in-flow ticker',()=>{
  const {html,status}=render('/');
  assert.equal(status,200);
  assert.match(html,/<h1 class="nz-wordmark">/);
  assert.match(html,/href="\/news\/abc123"/);
  assert.match(html,/class="nz-ticker"/);
  assert.match(html,/class="nz-nav"[^>]*data-nav/);
  assert.doesNotMatch(html,/<div id="root"><\/div>/);
  assert.match(html,/aria-current="page">صفحه نخست</);
  assert.doesNotMatch(css,/\.nz-ticker\{[^}]*position:(sticky|fixed)/);
  assert.match(css,/\.nz-nav\{position:sticky/);
});
test('home has the editorial architecture: lead, latest timeline with times, regions',()=>{
  const {html}=render('/');
  assert.match(html,/class="nz-top nz-wrap"/);
  assert.match(html,/class="nz-lead/);
  assert.match(html,/class="nz-timeline"/);
  assert.match(html,/<time datetime="[^"]+"[^>]*>[۰-۹]{2}:[۰-۹]{2}<\/time>/);
  assert.match(html,/از شهرهای جنوب کرمان/);
});
test('active navigation follows the section and category pages carry the desk colour',()=>{
  const {html}=render('/category/incidents');
  assert.match(html,/href="\/category\/incidents" aria-current="page"/);
  assert.match(html,/<h1>اخبار حوادث<\/h1>/);
  assert.match(html,/class="nz-phead" style="--c:#b42318"/);
});
test('AI illustrations are never covers: designed typographic covers instead, no svg placeholders',()=>{
  const {html}=render('/all-news');
  assert.match(html,/nz-fig--designed/);
  assert.match(html,/class="nz-cover nz-cover--/);
  assert.match(html,/<use href="#nz-[a-z]+"/);
  assert.doesNotMatch(html,/auto-cover-1\.svg/);
  assert.doesNotMatch(html,/ns-art-v1\.jpg/);
});
test('a story without a photo leads with its headline set on the desk colour field',()=>{
  const only=[sample[1],{...sample[0],coverImage:'',id:'z9',shortCode:'zzz'}];
  const {html}=R.renderLuxe('/',new URLSearchParams(),{articles:only,now});
  assert.match(html,/class="nz-lead nz-lead--type"/);
});
test('blank uploads named by the host fall back to the designed cover',()=>{
  const {html}=render('/','',{blank:new Set(['/uploads/featured-x.jpg'])});
  assert.doesNotMatch(html,/src="\/uploads\/featured-x\.jpg"/);
  assert.match(js,/sd < 4/);
  assert.match(js,/naturalWidth \* 1\.6 < slot/);
});
test('article keeps one share bar, story tools, the illustration label and the reading hooks',()=>{
  const {html}=render('/news/abc123');
  assert.equal((html.match(/class="nz-share"/g)||[]).length,1);
  assert.match(html,/data-article-root/);
  assert.match(html,/data-article-instagram-post/);
  assert.match(html,/data-article-text-story/);
  assert.match(html,/class="nz-art__title"><span class="lang-fa">/);
  assert.match(html,/class="nz-art__body article-body">/);
  assert.match(html,/rel="canonical" href="https:\/\/nabzesardo.ir\/news\/abc123"/);
  const illus=render('/news/ghi789').html;
  assert.match(illus,/class="nz-badge-art">تصویرسازی</);
  assert.match(illus,/data-article-image-kind="illustration"/);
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
});
test('design system: self-hosted Vazirmatn, desk palette, motion and transparency preferences respected',()=>{
  assert.match(css,/font-family:"Vazirmatn";src:url\("fonts\/vazirmatn-var\.woff2"\)/);
  assert.match(css,/font-display:swap/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/prefers-reduced-transparency:reduce/);
  assert.doesNotMatch(css,/filter:grayscale/);
  assert.doesNotMatch(css,/@import|fonts\.googleapis/);
  const ids=R.LUXE_VERSION;
  assert.match(ids,/^masterpiece-2027/);
});
