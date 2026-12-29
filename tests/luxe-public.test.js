'use strict';
// Luxe Glass 2026 public design contract.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/luxe.css'),'utf8');
const sample=[
  {id:'a1',shortCode:'abc123',slug:'تیتر-یک',title:{fa:'بارش برف در محور ساردوئیه'},deck:{fa:'هواشناسی از بارش برف خبر داد.'},body:{fa:['هواشناسی از بارش برف در محور ساردوئیه خبر داد. رانندگان احتیاط کنند.']},category:'weather',region:'sarduiyeh',coverImage:'/uploads/featured-x.jpg',gallery:[],publishedAt:'2026-12-28T10:00:00Z',status:'published',author:{fa:'تحریریه نبض ساردو'}},
  {id:'a2',shortCode:'def456',title:{fa:'مهار حریق در جیرفت'},deck:{fa:''},body:{fa:['آتش‌نشانان حریق را مهار کردند.']},category:'incidents',region:'jiroft',coverImage:'/uploads/auto-cover-1.svg',gallery:[],publishedAt:'Mon 2026-12-28 2:14 PM PST (UTC-08:00)',status:'published'},
  {id:'a3',shortCode:'ghi789',title:{fa:'برداشت خرما'},deck:{fa:''},body:{fa:['برداشت آغاز شد.']},category:'agriculture',region:'jiroft',coverImage:'',illustrationUrl:'/uploads/ns-art-v1.jpg',gallery:[],publishedAt:'2026-12-27T10:00:00Z',status:'published'}
];
let R;
test.before(async()=>{R=await import('../src/luxe/render.mjs');});
const render=(p,q='')=>R.renderLuxe(p,new URLSearchParams(q),{articles:sample,now:new Date('2026-12-29T00:00:00Z')});

test('home is fully server-rendered with real links and an in-flow ticker',()=>{
  const {html,status}=render('/');
  assert.equal(status,200);
  assert.match(html,/href="\/news\/abc123"/);
  assert.match(html,/class="lx-ticker"/);
  assert.doesNotMatch(html,/<div id="root"><\/div>/);
  assert.match(html,/aria-current="page"[^>]*>خانه</);
  assert.doesNotMatch(css,/\.lx-ticker\{[^}]*position:(sticky|fixed)/);
});
test('active navigation follows the section',()=>{
  const {html}=render('/category/incidents');
  assert.match(html,/href="\/category\/incidents" aria-current="page"/);
  assert.match(html,/<h1>اخبار حوادث<\/h1>/);
});
test('coverless stories get designed, labelled fallbacks and illustrations are marked',()=>{
  const {html}=render('/all-news');
  assert.match(html,/lx-media--designed/);
  assert.match(html,/use href="#m-alert"/);
  assert.match(html,/تصویرسازی/);
  assert.doesNotMatch(html,/auto-cover-1\.svg/);
});
test('article has one share bar, story tools and balanced reading column',()=>{
  const {html}=render('/news/abc123');
  assert.equal((html.match(/class="lx-share"/g)||[]).length,1);
  assert.match(html,/data-article-root/);
  assert.match(html,/data-article-instagram-post/);
  assert.match(html,/data-article-text-story/);
  assert.match(html,/rel="canonical" href="https:\/\/nabzesardo.ir\/news\/abc123"/);
  assert.match(css,/\.lx-wrap--read\{width:min\(100% - 32px,760px\)\}/);
});
test('unknown routes fall through and legacy dates parse',()=>{
  assert.equal(render('/category/nope'),null);
  assert.equal(render('/news/missing'),null);
  assert.ok(R.renderLuxe('/',new URLSearchParams(),{articles:sample}).html.includes('مهار حریق'));
});
test('motion and transparency preferences are respected',()=>{
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/prefers-reduced-transparency:reduce/);
  assert.match(css,/font-display:swap/);
});
test('luxe noir: one restrained accent, no per-category colour, no clip-art covers',()=>{
  const {html}=render('/');
  assert.match(css,/--gold:#c8a96a/);
  assert.doesNotMatch(css,/hsl\(var\(--hue/);
  assert.doesNotMatch(html,/--hue:/);
  assert.doesNotMatch(css,/Estedad/);
  assert.match(css,/font-family:"Naskh Luxe"/);
  assert.match(html,/class="lx-hero[^"]*" data-hero/);
  assert.match(html,/<h1 class="lx-hero__title">نبض ساردو<\/h1>/);
});
test('design looks: Pearl Glass (A) is the default; ?look=b|c|noir stay reachable and carry while browsing',()=>{
  const base=render('/').html;
  assert.equal(R.DEFAULT_LOOK,'a');
  assert.match(base,/look-a\.css/);
  assert.doesNotMatch(base,/look-[bc]\.css/);
  assert.match(base,/class="lx [^"]*lx-look lx-look-a"/);
  assert.match(base,/class="lx-ambient"/);
  assert.match(base,/href="\/news\/abc123"/);
  assert.doesNotMatch(base,/[?&]look=/);
  const noir=render('/','look=noir').html;
  assert.doesNotMatch(noir,/look-[abc]\.css/);
  assert.doesNotMatch(noir,/lx-ambient/);
  assert.match(noir,/href="\/news\/abc123\?look=noir"/);
  assert.match(noir,/<input type="hidden" name="look" value="noir">/);
  const cssA=fs.readFileSync(path.join(__dirname,'../public/assets/luxe/look-a.css'),'utf8');
  assert.match(cssA,/\.lx-look-a \.lx-hero__title\{[^}]*font-weight:800/);
  assert.match(cssA,/\.lx-look-a \.lx-brand__text b\{[^}]*font-weight:800/);
  for(const l of ['a','b','c']){
    const {html}=render('/','look='+l);
    assert.match(html,new RegExp(`look-${l}\\.css`));
    assert.match(html,new RegExp(`class="lx [^"]*lx-look lx-look-${l}"`));
    assert.match(html,/class="lx-ambient"/);
    assert.match(html,new RegExp(`href="/news/abc123\\?look=${l}"`));
    assert.match(html,new RegExp(`<input type="hidden" name="look" value="${l}">`));
    assert.match(html,/rel="canonical" href="https:\/\/nabzesardo.ir\/"/);
    assert.doesNotMatch(html,/href="\/assets\/[^"]*look=/);
    const cssL=fs.readFileSync(path.join(__dirname,`../public/assets/luxe/look-${l}.css`),'utf8');
    assert.match(cssL,/backdrop-filter:blur\(/);
    assert.match(cssL,/prefers-reduced-motion:reduce/);
    assert.doesNotMatch(cssL,/grayscale/);
  }
  assert.doesNotMatch(render('/','look=zzz').html,/look-zzz/);
  assert.match(render('/','look=zzz').html,/look-a\.css/);
  const page2=render('/all-news','look=b&page=1').html;
  assert.match(page2,/href="\/category\/incidents\?look=b"/);
});
test('photos and illustrations are always shown in full colour',()=>{
  assert.doesNotMatch(css,/filter:grayscale/);
});
