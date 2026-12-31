'use strict';
// Derived public index (src/public-index.mjs): the reader path must give byte-identical pages and API bodies to
// the full-snapshot path, update incrementally, fall back cleanly, and never touch the editorial 'db' row.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const store=require('../lib/store.js');
const gb=require('../lib/gemini-bridge.js');
const {d1}=require('./d1-shim.js');

let PI,R,EG;
test.before(async()=>{
  PI=await import('../src/public-index.mjs');
  R=await import('../src/luxe/render.mjs');
  EG=await import('../src/editorial-generator.mjs');
});

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const para='هواشناسی از بارش برف در محور ساردوئیه و دلفارد خبر داد و از رانندگان خواست با زنجیر چرخ و تجهیزات زمستانی تردد کنند؛ گردنه‌ها لغزنده است و احتمال انسداد موقت در ساعات شب وجود دارد. ';
function fixture(){
  const articles=[];
  const cats=['weather','incidents','social','agriculture','sports','culture','short-news','opinion','sarduiyeh'];
  const places=['ساردوئیه','جیرفت','عنبرآباد','کهنوج','جنوب کرمان'];
  for(let i=1;i<=36;i++){
    articles.push({
      id:i%9===0?'legacy-'+i:uuid(i),slug:'story-'+i,title:'گزارش شماره '+i+' از '+places[i%5]+' ساعت 9: 30',
      lead:para.slice(0,120+i),body:para.repeat(1+(i%4)),categoryId:cats[i%cats.length],location:places[i%5],
      image:i%3?'/uploads/photo-'+i+'.jpg':'',gallery:i%7===0?['/uploads/g-'+i+'.jpg']:[],status:'published',
      publishedAt:new Date(Date.UTC(2026,11,1+i%28,i%24)).toISOString(),createdAt:new Date(Date.UTC(2026,11,1)).toISOString(),
      author:'تحریریه',views:i*3,imported:i%2===0,sourceFingerprint:'fp-'+i,featuredInHero:i===5
    });
  }
  // Not public: obituary (hard block), draft, duplicate slug and duplicate fingerprint (deduped away).
  articles.push({...articles[3],id:uuid(101),slug:'obit-1',title:'آگهی ترحیم مرحوم',lead:'مراسم ختم',sourceFingerprint:'x1'});
  articles.push({...articles[4],id:uuid(102),slug:'draft-1',status:'draft',sourceFingerprint:'x2'});
  articles.push({...articles[5],id:uuid(103),sourceFingerprint:'x3'});
  articles.push({...articles[6],id:uuid(104),slug:'dup-fp'});
  return {settings:{breakingText:'خبر فوری آزمایشی',breakingUpdatedAt:new Date().toISOString()},categories:[],articles,contacts:[],citizens:[],followups:[{id:'f1',title:'پیگیری',updatedAt:'2026-12-20T00:00:00Z'},{id:'f2',title:'پیگیری ۲',updatedAt:'2026-12-25T00:00:00Z'}]};
}
function legacy(dbObj,counts=new Map(),artNames=new Set()){
  const db=store.normalizeEditorialDb(structuredClone(dbObj));
  for(const a of db.articles)a.views=Number(a.views||0)+Number(counts.get(String(a.id))||0);
  const pl=store.published(db);
  return {
    summary:JSON.stringify({ok:true,articles:pl.map(a=>EG.withArt(gb.mapArticle(a,{summary:true}),artNames)),source:'cloudflare-d1'}),
    full:pl.map(a=>EG.withArt(gb.mapArticle(a,{summary:false}),artNames)),
    followups:JSON.stringify({ok:true,followups:[...db.followups].sort((a,b)=>new Date(b.updatedAt||b.createdAt||0)-new Date(a.updatedAt||a.createdAt||0))}),
    db
  };
}
function seed(dbObj){
  const D=d1();
  D.raw.prepare("INSERT INTO app_state(key,value) VALUES('db',?)").run(JSON.stringify(dbObj));
  return D;
}
async function buildAll(D,opts={}){
  let out;
  for(let i=0;i<60;i++){out=await PI.refreshPublicIndex({DB:D,artNames:new Set(),...opts});if(out.meta?.complete||out.skipped)break;}
  PI.resetPublicIndexMemo();
  return out;
}
const now=new Date('2026-12-31T12:00:00Z');

test('index pages, story pages and API bodies are identical to the full-snapshot path',async()=>{
  const src=fixture();
  const D=seed(src);
  D.raw.prepare("INSERT INTO article_view_counts VALUES(?,?,?)").run(uuid(2),40,'x');
  const before=D.raw.prepare("SELECT value FROM app_state WHERE key='db'").get().value;
  const out=await buildAll(D);
  assert.equal(out.meta.complete,true);
  const L=legacy(src,new Map([[uuid(2),40]]));
  assert.ok(L.full.length>=30&&L.full.length<src.articles.length,'fixture has hidden and duplicate stories');
  assert.equal(await PI.readDerivedRow(D,PI.KEYS.summary),L.summary);
  assert.equal(await PI.readDerivedRow(D,PI.KEYS.followups),L.followups);
  const idx=await PI.loadPublicIndex(D);
  assert.equal(idx.articles.length,L.full.length);
  assert.equal(JSON.stringify(JSON.parse(await PI.fullArticlesJson(D,idx)).articles),JSON.stringify(L.full));
  for(const p of ['/','/all-news','/all-news?page=2','/all-news?q=جیرفت','/category/weather','/local/jiroft','/regions','/categories','/search?q=ساردوئیه','/search?q=زنجیر چرخ']){
    const [route,qs]=p.split('?');const sp=new URLSearchParams(qs||'');
    const searchMatches=route==='/search'?await PI.searchPublicIds(D,R.searchQueryOf(sp.get('q'))):undefined;
    assert.equal(R.renderLuxe(route,sp,{articles:idx.articles,now,searchMatches,cacheList:true}).html,R.renderLuxe(route,sp,{articles:L.full,now}).html,p);
  }
  for(const a of L.full){
    for(const key of [a.shortCode,a.id,a.slug]){
      const story=await PI.loadPublicArticle(D,idx,key);
      assert.ok(story,key);
      assert.equal(R.renderLuxe('/news/'+key,new URLSearchParams(),{articles:idx.articles,article:story,now}).html,R.renderLuxe('/news/'+key,new URLSearchParams(),{articles:L.full,article:a,now}).html);
    }
  }
  // The editorial document is never written.
  assert.equal(D.raw.prepare("SELECT value FROM app_state WHERE key='db'").get().value,before);
});

test('story keys: compact, previous and legacy codes resolve; hidden stories answer 410, unknown 404',async()=>{
  const src=fixture();const D=seed(src);await buildAll(D);
  const idx=await PI.loadPublicIndex(D);
  const id=uuid(1);
  const hex=id.replace(/-/g,'');
  const previous=Buffer.from(hex,'hex').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  assert.equal(idx.byKey.get(previous),id);
  assert.equal(idx.byKey.get(BigInt('0x'+hex).toString(36).padStart(25,'0')),id);
  assert.equal(idx.byKey.get('story-1'),id);
  assert.equal(await PI.storyGoneStatus(D,'obit-1'),410);
  assert.equal(await PI.storyGoneStatus(D,uuid(102)),410);
  assert.equal(await PI.storyGoneStatus(D,PI.shortCode(uuid(102))),410);
  assert.equal(await PI.storyGoneStatus(D,'no-such-story'),404);
  assert.equal(idx.byKey.has('obit-1'),false);
});

test('incremental refresh: an edit rewrites one story, an unpublish removes it, views move the list, nothing else is rewritten',async()=>{
  const src=fixture();const D=seed(src);await buildAll(D);
  const rowsAt=()=>Object.fromEntries(D.raw.prepare("SELECT key,updated_at||'#'||length(value) v FROM app_state WHERE key LIKE 'pub:v1:a:%'").all().map(r=>[r.key,r.v]));
  // Unchanged document: the refresh is skipped with two small reads.
  const skip=await PI.refreshPublicIndex({DB:D,artNames:new Set()});
  assert.equal(skip.skipped,true);
  const edited=structuredClone(src);
  edited.articles[0].title='گزارش ویرایش‌شده از ساردوئیه';
  edited.articles[1].status='draft';
  D.raw.prepare("UPDATE app_state SET value=?,updated_at=datetime('now','+1 minute') WHERE key='db'").run(JSON.stringify(edited));
  const out=await PI.refreshPublicIndex({DB:D,artNames:new Set()});
  assert.equal(out.stats.processed,1,'only the edited story is re-mapped (the unpublished one just leaves the list)');
  assert.ok(out.stats.deletes>=1);
  assert.equal(out.stats.pending,0);
  PI.resetPublicIndexMemo();
  const idx=await PI.loadPublicIndex(D);
  assert.equal(idx.byKey.has('story-2'),false);
  assert.equal(await PI.storyGoneStatus(D,'story-2'),410);
  assert.equal(D.raw.prepare("SELECT COUNT(*) n FROM app_state WHERE key=?").get(PI.KEYS.article(uuid(2))).n,0);
  const story=await PI.loadPublicArticle(D,idx,'story-1');
  assert.equal(story.title.fa,'گزارش ویرایش‌شده از ساردوئیه');
  assert.equal(await PI.readDerivedRow(D,PI.KEYS.summary),legacy(edited).summary);
  // View counts reach the list (most read) without rewriting story rows.
  const before=rowsAt();
  D.raw.prepare("INSERT INTO article_view_counts VALUES(?,?,?)").run(uuid(3),500,'x');
  await PI.refreshPublicIndex({DB:D,artNames:new Set(),force:true});
  PI.resetPublicIndexMemo();
  const idx2=await PI.loadPublicIndex(D);
  assert.equal(idx2.byId.get(uuid(3)).views,9+500);
  assert.deepEqual(rowsAt(),before);
});

test('first build is split into bounded chunks; the reader path waits for a complete build and keeps it while catching up',async()=>{
  const src=fixture();const D=seed(src);
  const first=await PI.refreshPublicIndex({DB:D,artNames:new Set()});
  assert.equal(first.meta.ready,false);
  assert.ok(first.stats.processed<=PI.DEFAULT_CHUNK);
  PI.resetPublicIndexMemo();
  if(!first.meta.complete)assert.equal(await PI.loadPublicIndex(D),null,'no partial index on the reader path');
  // Pure builder with a tiny chunk: every run is bounded and the result converges to the full list.
  let state=null,list=null,out,runs=0;
  do{
    out=PI.buildUpdate({dbText:JSON.stringify(src),prevState:state,prevList:list,chunk:5});
    assert.ok(out.stats.processed<=5);
    state=out.state;const w=out.writes.find(x=>x.key===PI.KEYS.list);if(w)list=JSON.parse(w.value);
    runs++;
  }while(!out.meta.complete&&runs<50);
  assert.ok(runs>3);
  assert.equal(list.articles.length,legacy(src).full.length);
  // While a later edit is pending (chunk exhausted), the previous card stays public.
  const big=structuredClone(src);for(const a of big.articles)a.views=Number(a.views)+1;
  const partial=PI.buildUpdate({dbText:JSON.stringify(big),prevState:state,prevList:list,chunk:3});
  assert.ok(partial.stats.pending>0);
  assert.equal(partial.meta.ready,true);
  assert.equal(JSON.parse(partial.writes.find(x=>x.key===PI.KEYS.list).value).articles.length,list.articles.length);
});

test('an index that has not been refreshed for 30 minutes is ignored (readers fall back to the full document)',async()=>{
  const src=fixture();const D=seed(src);await buildAll(D);
  PI.resetPublicIndexMemo();
  assert.ok(await PI.loadPublicIndex(D));
  PI.resetPublicIndexMemo();
  assert.equal(await PI.loadPublicIndex(D,{now:Date.now()+31*60*1000}),null);
});

test('a refresh that dies before its batch leaves an attempt marker and the next run halves its chunk',async()=>{
  const src=fixture();const D=seed(src);
  D.raw.prepare("INSERT INTO app_state(key,value) VALUES(?,?)").run(PI.KEYS.attempt,JSON.stringify({chunk:16,at:'x'}));
  const out=await PI.refreshPublicIndex({DB:D,artNames:new Set()});
  assert.ok(out.stats.processed<=8);
  assert.equal(D.raw.prepare("SELECT COUNT(*) n FROM app_state WHERE key=?").get(PI.KEYS.attempt).n,0);
});

test('derived rows are rebuildable: deleting every pub:v1 row and refreshing restores the same index',async()=>{
  const src=fixture();const D=seed(src);await buildAll(D);
  const snap=()=>D.raw.prepare("SELECT key,value FROM app_state WHERE key LIKE 'pub:v1:%' AND key NOT IN ('pub:v1:meta','pub:v1:state') ORDER BY key").all();
  const a=snap();
  D.raw.exec("DELETE FROM app_state WHERE key LIKE 'pub:v1:%'");
  PI.resetPublicIndexMemo();
  assert.equal(await PI.loadPublicIndex(D),null);
  await buildAll(D);
  assert.deepEqual(snap(),a);
});

test('worker: reader pages, cached hits and APIs read the public index first and keep the snapshot path as fallback',()=>{
  const w=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');
  assert.match(w,/async function luxeFromIndex\(url,p\)/);
  assert.match(w,/const viaIndex=await luxeFromIndex\(url,p\);\s*if\(viaIndex===null\)return null;/);
  assert.match(w,/const readerIndex=luxeEnabled\(\)\?await publicIndexOrNull\(\):null;\s*if\(articleRoute&&!readerIndex\)\{/);
  // The cron invocation enqueues the newsroom maintenance first, then refreshes the index in its own budget.
  assert.match(w,/await env\.BACKGROUND_QUEUE\.send\(\{[\s\S]*?\}\);[\s\S]*?await runPublicIndexRefresh\(\);\s*return;/);
  assert.match(w,/PUBLIC_INDEX_ONLY_CRON/);
  // Stale-while-revalidate: deploys do not empty the HTML cache; taken-down stories are never served from it.
  assert.match(w,/const LUXE_CACHE_FORMAT="luxe2";/);
  assert.doesNotMatch(w,/function luxeCacheKey\(url\)\{\s*const ver=encodeURIComponent\(String\(env\.CLOUDFLARE_ASSET_VERSION/);
  assert.match(w,/if\(m&&!index\.byKey\.has\(m\[1\]\)\)\{try\{await caches\.default\.delete\(luxeCacheKey\(url\)\);\}catch\{\}return null;\}/);
  assert.match(w,/if\(!fresh\)luxeRevalidate\(request,url,p,ctx\);/);
  assert.match(w,/await edgeSwr\('crawl',request,url,ctx,\(\)=>handleFastPublic\(request,url,p,null\)\)/);
  assert.match(w,/EDGE_SWR_FEEDS=new Set\(\["\/sitemap\.xml","\/news-sitemap\.xml","\/feed\.xml","\/robots\.txt"\]\)/);
  // The legacy snapshot path still exists for when no index is ready.
  assert.match(w,/const snap=await getPublicSnapshot\(\);\s*payload=summary\?getCachedSummaryJson\(snap\):getCachedFullArticlesJson\(snap\);/);
  // The index never writes the editorial document.
  const idx=fs.readFileSync(path.join(__dirname,'../src/public-index.mjs'),'utf8');
  assert.doesNotMatch(idx,/key\s*=\s*'db'[^)]*UPDATE|UPDATE app_state SET value=\? WHERE key='db'|INSERT[^;]*VALUES\('db'/);
});

test('reader detection: iPhone/Safari and in-app browsers get Vision Glass even with Accept */*; crawlers and curl keep crawler HTML',()=>{
  const w=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');
  const grab=name=>w.match(new RegExp('function '+name+'\\([^)]*\\)\\{[\\s\\S]*?\\n\\}'))[0];
  const fns=new Function(grab('requiresSeoHtml')+'\n'+grab('realBrowserUa')+'\n'+grab('wantsReaderHtml')+'\nreturn {requiresSeoHtml,wantsReaderHtml};')();
  const req=(ua,accept)=>({headers:{get:k=>k==='user-agent'?ua:k==='accept'?accept:null}});
  const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  const insta='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0';
  const cubot='Mozilla/5.0 (Linux; Android 12; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
  assert.equal(fns.wantsReaderHtml(req(iphone,'text/html,application/xhtml+xml,*/*;q=0.8')),true);
  assert.equal(fns.wantsReaderHtml(req(iphone,'*/*')),true);
  assert.equal(fns.wantsReaderHtml(req(iphone,null)),true);
  assert.equal(fns.wantsReaderHtml(req(insta,'*/*')),true);
  assert.equal(fns.wantsReaderHtml(req(cubot,'text/html')),true);
  assert.equal(fns.wantsReaderHtml(req('Mozilla/5.0 HeadlessChrome/130.0.0.0 Safari/537.36','text/html')),true);
  assert.equal(fns.wantsReaderHtml(req('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)','*/*')),false);
  assert.equal(fns.wantsReaderHtml(req('Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36 (compatible; Googlebot/2.1)','text/html')),false);
  assert.equal(fns.wantsReaderHtml(req('TelegramBot (like TwitterBot)','*/*')),false);
  assert.equal(fns.wantsReaderHtml(req('curl/8.5.0','*/*')),false);
  assert.equal(fns.wantsReaderHtml(req('Mozilla/5.0 (iPhone)', 'application/json')),false);
});
