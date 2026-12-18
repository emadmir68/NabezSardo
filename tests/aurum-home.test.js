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

test('Regional briefs are fresh, published, limited to four and opt into the hero',async()=>{
  const {selectBriefs}=await import('../gemini-source/src/utils/briefs.mjs');
  const {selectHeroSlides}=await import('../gemini-source/src/utils/heroSlides.mjs');
  const now=Date.now();
  const brief=(id,age,extra={})=>({id,category:'short-news',status:'published',publishedAt:new Date(now-age*86400000).toISOString(),...extra});
  const rows=[brief(1,7),brief(2,8),brief(3,0,{status:'draft'}),brief(4,-1),brief(5,0,{category:'social'}),brief(6,1)];
  assert.deepEqual(selectBriefs(rows,true,now).rows.map(a=>a.id),[5,6,1]);
  assert.deepEqual(selectBriefs([...rows,brief(7,2),brief(8,3),brief(9,4)],true,now).rows.map(a=>a.id),[5,6,7,8]);
  const slides=selectHeroSlides([brief(10,0),rows[4],brief(11,1,{featuredInHero:true})],()=>false,now);
  assert.deepEqual(slides.map(a=>a.id),[11,5]);
});

test('A one-sentence brief round-trips through the newsroom and has no repeated summary',async()=>{
  const {isOneLineBrief}=await import('../gemini-source/src/utils/briefs.mjs');
  const bridge=require('../lib/gemini-bridge');
  const {sharePackage}=require('../lib/social');
  const title='ثبت‌نام دوره‌های تابستانی کتابخانه جیرفت از شنبه آغاز می‌شود.';
  const input={title:{fa:title},category:'short-news',region:'jiroft',body:{fa:[title]},status:'draft'};
  const changes=bridge.articleChanges(input);
  const mapped=bridge.mapArticle(changes);
  assert.equal(mapped.status,'draft');
  assert.equal(mapped.category,'short-news');
  assert.equal(mapped.region,'jiroft');
  assert.equal(mapped.deck.fa,'');
  assert.equal(isOneLineBrief(mapped),true);
  const kit=sharePackage(changes);
  for(const text of [kit.telegram,kit.rubika,kit.whatsapp])assert.equal(text.split(title).length,2);
  assert.equal(kit.story.lead,'');
  const detailed={...changes,body:'شرکت در دوره‌ها برای اعضای کتابخانه رایگان است.',bodyHtml:''};
  assert.equal(isOneLineBrief(bridge.mapArticle(detailed)),false);
  assert.equal(sharePackage(detailed).story.lead,detailed.body);
});

test('Homepage falls back to dated archived briefs only until a current brief arrives',async()=>{
  const {selectBriefs}=await import('../gemini-source/src/utils/briefs.mjs');
  const now=Date.now();
  const brief=days=>({id:days,category:'short-news',status:'published',publishedAt:new Date(now-days*86400000).toISOString()});
  const old=[32,9,10,26,12].map(brief);
  const invalid=[brief(-1),{...brief(8),status:'draft'},{...brief(1),publishedAt:'invalid'}];
  const items=[...invalid,...old];
  const archive=selectBriefs(items,true,now);
  assert.equal(archive.fromArchive,true);
  assert.deepEqual(archive.rows.map(a=>a.id),[9,10,12,26]);
  assert.deepEqual(selectBriefs(items,false,now).rows,[]);
  assert.deepEqual(selectBriefs(invalid,true,now),{headlines:[],rows:[],fromArchive:false});
  const today={...brief(0),category:'social'};
  const current=selectBriefs([...items,today],true,now);
  assert.deepEqual(current.rows,[today]);
  assert.equal(current.fromArchive,false);
});

test('Briefs share the original lead, regular articles and independent updates without duplicating them',async()=>{
  const {selectBriefs}=await import('../gemini-source/src/utils/briefs.mjs');
  const now=Date.now();
  const items=['weather','short-news','sports','social','opinion','culture'].map((category,i)=>
    Object.freeze({id:String(i),slug:'item-'+i,category,status:'published',featuredInHero:i===0,
      title:{fa:'خبر '+i},publishedAt:new Date(now-i*60000).toISOString()}));
  const feed=Object.freeze([...items].reverse().concat(items[1],items[0]));
  const {headlines,rows}=selectBriefs(feed,true,now);
  assert.deepEqual(headlines,items);
  assert.deepEqual(rows,items.slice(0,4));
  assert.equal(rows[0],items[0]);
  assert.equal(rows[1],items[1]);
  const edited={...items[0],title:{fa:'تیتر اصلاح‌شده'}};
  assert.equal(selectBriefs([edited,...items.slice(1)],true,now).rows[0],edited);
});

test('Editorial opening keeps the live lead beside briefs and preserves original cover colors',()=>{
  const front=src('components/FrontPageEditorial.tsx');
  assert.match(front,/className="edition-opening">\s*\{lead\}\s*\{front&&quickDispatches.length>0&&regionalBriefs\}/);
  assert.match(src('main.tsx'),/import '.\/edition.css'/);
  const css=src('edition.css');
  assert.match(css,/hero_sarduiyeh_highlands_/);
  assert.doesNotMatch(css,/(?:grayscale|sepia)\(/);
  assert.doesNotMatch(css,/\.folio-art[^{]*\{[^}]*opacity:\s*0?\./);
  assert.match(css,/img\[data-top-crop=true\] \{object-position:center top/);
  assert.match(src('components/TopBar.tsx'),/formatLiveClock\(now,l\)/);
});

test('Hero fills after editor picks with photography, then other headlines without reordering the feed',async()=>{
  const {selectHeroSlides}=await import('../gemini-source/src/utils/heroSlides.mjs');
  const now=Date.now();
  const stories=Object.freeze(Array.from({length:6},(_,id)=>Object.freeze({
    id, publishedAt:new Date(now-id*60000).toISOString(),
    featuredInHero:id===2, gallery:id===4?['gallery.jpg']:[],
    coverImage:id===5?'cover.jpg':''
  })));
  const hasPhoto=a=>a.coverImage||a.gallery.length;
  assert.deepEqual(selectHeroSlides(stories,hasPhoto,now).map(a=>a.id),[2,4,5,0]);
  assert.deepEqual(stories.map(a=>a.id),[0,1,2,3,4,5]);
});

test('Initial loading and retry stay separate from an empty news list',()=>{
  const app=src('App.tsx');
  assert.match(app,/!publishedArticles.length && feedState!=='ready'/);
  assert.match(app,/setRetryFeed\(i=>i\+1\)/);
  assert.match(src('components/MagazineCards.tsx'),/img.naturalHeight>=img.naturalWidth/);
});

test('The mountain moves independently of the header and respects motion preferences',()=>{
  const css=src('edition.css');
  assert.match(src('components/TopBar.tsx'),/className="mast-landscape" aria-hidden="true" data-paused=\{stopped\}/);
  assert.match(css,/@media \(prefers-reduced-motion:no-preference\) \{\s*\.mast-landscape::before \{animation:mountain-drift [\d.]+s ease-in-out infinite alternate/);
  assert.match(css,/\.mast-landscape\[data-paused=true\]::before \{animation-play-state:paused/);
  assert.match(css,/\.mast-landscape \{[^}]*overflow:hidden/);
});

test('Homepage card columns stay stable when a photograph or illustration arrives',()=>{
  const front=src('components/FrontPageEditorial.tsx');
  const css=src('edition.css');
  assert.doesNotMatch(css,/\.desk-top:has\(\.folio-art\)/);
  assert.match(css,/@media\(min-width:1051px\)\s*\{\s*\.pg-site\.aurum \.desk-top \{grid-template-columns:repeat\(4,/);
  assert.match(css,/@media\(max-width:1050px\) and \(min-width:651px\)\{\s*\.pg-site\.aurum \.desk-top \{grid-template-columns:repeat\(2,/);
  assert.match(css,/@media\(max-width:650px\)[\s\S]*\.desk-top/);
  assert.match(front,/className="read-rank"[^>]*>\{formatEditorialIndex\(index,locale\)\}/);
});

test('The opening edition defers unseen images and keeps full artwork for the reader',()=>{
  const hero=src('components/LiveHero.tsx');
  const card=src('components/MagazineCards.tsx');
  assert.match(hero,/current===i \|\| warm\.includes\(item\.id\)/);
  assert.match(hero,/if\(!rotating \|\| !next\)return/);
  assert.match(card,/\[a.coverImage,\.\.\.\(a.gallery[\s\S]*if\s*\(photo\)[\s\S]*!homeCard && a.illustrationUrl/);
  assert.match(card,/nearby&&<NewsCover/);
  assert.match(card,/observer\.disconnect\(\)/);
  const mast=path.join(__dirname,'../gemini-source/src/assets/images/hero_sarduiyeh_highlands_header.webp');
  assert.match(src('edition.css'),/hero_sarduiyeh_highlands_header\.webp/);
  assert.ok(fs.statSync(mast).size < 160*1024);
});
