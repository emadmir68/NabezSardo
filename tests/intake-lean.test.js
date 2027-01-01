'use strict';
// Free-plan intake: one source per tick, compact D1 reads, one compare-and-swap json_set write.
// The key property: the lean step produces exactly the newsroom state the original full-document path
// (newsMonitor.run on the parsed document) produces for the same source and the same feed, while every byte
// outside newsMonitor stays untouched.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
process.env.DATA_DIR=process.env.DATA_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'nabz-intake-lean-'));
const newsMonitor=require('../lib/news-monitor.js');
const {d1}=require('./d1-shim.js');
const worker=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');
let lean;
test.before(async()=>{lean=await import('../src/intake-lean.mjs');});

const T0=Date.now();
const iso=minAgo=>new Date(T0-minAgo*60000).toISOString();
const long='این طرح با حضور فرماندار و مدیرکل آب و فاضلاب استان در روستاهای بخش مرکزی اجرا می‌شود و به گفته مسئولان، عملیات اجرایی آن از هفته آینده آغاز خواهد شد و تا پایان سال به بهره‌برداری می‌رسد.';
function tgMessage(post,text,minAgo){
  return '<div class="tgme_widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="'+post+'"><div class="tgme_widget_message_text js-message_text" dir="auto">'+text+'</div><time datetime="'+iso(minAgo)+'"></time></div></div>';
}
function telegramPage(){
  return [
    tgMessage('konarsandal/9001','⭕️ فرماندار جیرفت از آغاز طرح آب‌رسانی به ۱۲ روستای جنوب کرمان خبر داد<br>'+long,20),
    tgMessage('konarsandal/9002','هر که نصیحت خودرای می‌کند خود به نصیحتگری محتاج است و این سخن بزرگان را همیشه باید به یاد داشت.',25),
    tgMessage('konarsandal/9003','⭕️ بازگشایی جاده جیرفت به بم پس از بارش برف سنگین در ارتفاعات جبالبارز<br>'+long,30),
    tgMessage('konarsandal/9004','⭕️ برگزاری جلسه شورای اداری شهرستان عنبرآباد با حضور معاون استاندار کرمان<br>'+long,700),
  ].join('');
}
function rssFeed(){
  const item=(n,title,min)=>'<item><title>'+title+'</title><link>https://www.isna.ir/news/14050'+n+'/x</link><description>'+title+'</description><pubDate>'+new Date(T0-min*60000).toUTCString()+'</pubDate></item>';
  return '<?xml version="1.0"?><rss><channel>'+
    item(1001,'افتتاح مدرسه جدید در ساردوئیه با حضور مدیرکل آموزش و پرورش استان کرمان',15)+
    item(1002,'مهار آتش‌سوزی در نخلستان‌های جیرفت توسط آتش‌نشانی',18)+
    item(1003,'افزایش قیمت طلا در بازار تهران',19)+
    item(1004,'برگزاری مسابقات کشتی جوانان در کهنوج',21)+
    '</channel></rss>';
}
function articlePage(title){
  return '<html><head><title>'+title+'</title><meta property="og:title" content="'+title+'"></head><body><article><h1>'+title+'</h1><p>'+long+'</p><p>'+long+'</p></article></body></html>';
}
function installFetch(){
  const calls=[];
  globalThis.fetch=async(url)=>{
    const u=String(url);calls.push(u);
    let body='';
    if(u.includes('t.me/s/'))body=telegramPage();
    else if(u.includes('isna.ir/rss')||u.endsWith('/rss'))body=rssFeed();
    else if(u.includes('isna.ir/news/'))body=articlePage(u.includes('1001')?'افتتاح مدرسه جدید در ساردوئیه با حضور مدیرکل آموزش و پرورش استان کرمان':'مهار آتش‌سوزی در نخلستان‌های جیرفت توسط آتش‌نشانی');
    else return new Response('nope',{status:404});
    return new Response(body,{status:200,headers:{'content-type':'text/html; charset=utf-8'}});
  };
  return calls;
}

function baseDoc({overdue='telegram'}={}){
  const doc={settings:{siteName:'نبض ساردو'},categories:[{id:'social',name:'اجتماعی'},{id:'incidents',name:'حوادث'},{id:'sardouiyeh',name:'ساردوئیه'},{id:'weather',name:'هواشناسی'},{id:'sports',name:'ورزش'},{id:'city-village',name:'شهر و روستا'}],
    articles:[
      {id:'a-old',status:'published',title:'خبر قدیمی درباره جاده جیرفت',slug:'old',lead:'لید قدیمی',body:'متن قدیمی '+long,bodyHtml:'<p>متن</p>',publishedAt:iso(60*24*20),createdAt:iso(60*24*20),categoryId:'social',location:'جیرفت'},
      {id:'a-dup',status:'published',imported:true,title:'بازگشایی جاده جیرفت به بم پس از بارش برف سنگین در ارتفاعات جبالبارز',slug:'dup',lead:'',body:long,bodyHtml:'<p>'+long+'</p>',publishedAt:iso(90),createdAt:iso(90),sourceUrl:'https://example.org/other',categoryId:'social',location:'جیرفت'},
    ],
    contacts:[],citizens:[]};
  newsMonitor.ensure(doc);
  const m=doc.newsMonitor;
  m.monitorRecoveryVersion=1;
  m.regionalCadenceVersion=m.regionalCadenceVersion||1;
  m.sources=[
    {id:'telegram-konarsandal',name:'کنارصندل',url:'https://t.me/s/konarsandal',type:'telegram',scope:'jiroft',topic:'local',enabled:true,initializedAt:iso(5000),lastCheckedAt:iso(overdue==='telegram'?50:1)},
    {id:'isna-kerman',name:'ایسنا کرمان',url:'https://www.isna.ir/rss',type:'rss',scope:'jiroft',topic:'local',enabled:true,initializedAt:iso(5000),lastCheckedAt:iso(overdue==='rss'?50:2)},
    {id:'off',name:'off',url:'https://example.org/off',type:'html',scope:'kerman',enabled:false},
  ];
  m.queue=[
    {id:'q-exp',status:'pending',sourceId:'isna-kerman',url:'https://www.isna.ir/news/1/old',title:'خبر منقضی',lead:'لید',body:long,bodyHtml:'<p>x</p>',publishedAt:iso(60*9),createdAt:iso(60*9),intakeDecision:'auto',imageUrl:'https://img/x.jpg'},
    {id:'q-pend',status:'pending',sourceId:'isna-kerman',url:'https://www.isna.ir/news/2/p',title:'خبر در انتظار بررسی سردبیر در جیرفت',lead:'لید',body:long,publishedAt:iso(60),createdAt:iso(60),intakeDecision:'review',manualReviewRequired:true},
    {id:'q-rej',status:'rejected',sourceId:'isna-kerman',url:'https://www.isna.ir/news/3/r',title:'[محتوای مسدودشده]',lead:'',body:'',fingerprint:'abc',redacted:true},
  ];
  m.seenUrls=['https://www.isna.ir/news/3/r'];
  m.logs=Array.from({length:99},(_,i)=>({id:'l'+i,at:iso(i),type:'run',message:'old '+i}));
  m.stats={totalDiscovered:10,totalAccepted:3,totalRejected:4,totalPublished:1};
  return doc;
}
const VOLATILE=new Set(['id','createdAt','updatedAt','at','lastCheckedAt','lastSuccessAt','rejectedAt','initializedAt','lastRunAt','durationMs','lastRunDurationMs','candidateId']);
function norm(v){
  if(Array.isArray(v))return v.map(norm);
  if(v&&typeof v==='object'){const o={};for(const k of Object.keys(v).sort())if(!VOLATILE.has(k))o[k]=norm(v[k]);return o;}
  return v;
}
async function seed(doc){
  const DB=d1();
  await DB.prepare("INSERT INTO app_state(key,value,updated_at) VALUES('db',?,'2026-12-31 20:00:00')").bind(JSON.stringify(doc)).run();
  return DB;
}
const readDoc=async DB=>JSON.parse((await DB.prepare("SELECT value FROM app_state WHERE key='db'").first()).value);

for(const overdue of ['telegram','rss']){
  test('lean step == full-document run for the same source ('+overdue+'), nothing outside newsMonitor changes',async()=>{
    installFetch();
    const doc=baseDoc({overdue});
    const full=JSON.parse(JSON.stringify(doc));
    const a=await newsMonitor.run({scheduled:true,prepared:full,lean:true,maxSources:1,detailBudget:2});
    assert.equal(a.ok,true);
    const DB=await seed(doc);
    const b=await lean.leanScanStep({DB,newsMonitor});
    assert.equal(b.committed,true,JSON.stringify(b.reason||b.summary));
    const after=await readDoc(DB);
    // Everything except newsMonitor is byte-identical.
    for(const k of Object.keys(doc))if(k!=='newsMonitor')assert.deepEqual(after[k],doc[k],k);
    const A=full.newsMonitor,B=after.newsMonitor;
    assert.equal(B.queue.length,A.queue.length);
    assert.deepEqual(norm(B.queue),norm(A.queue));
    assert.deepEqual(B.seenUrls,A.seenUrls);
    assert.deepEqual(norm(B.sources),norm(A.sources));
    assert.deepEqual(norm(B.stats),norm(A.stats));
    assert.deepEqual(norm(B.logs),norm(A.logs));
    assert.equal(B.logs.length,100);
    assert.deepEqual(norm(B.lastRunResult),norm(A.lastRunResult));
    // Only the single most overdue source was scanned; the other one keeps its timestamp.
    assert.deepEqual(A.lastRunResult.activeSources,[overdue==='telegram'?'telegram-konarsandal':'isna-kerman']);
    const other=B.sources.find(s=>s.id===(overdue==='telegram'?'isna-kerman':'telegram-konarsandal'));
    assert.equal(other.lastCheckedAt,doc.newsMonitor.sources.find(s=>s.id===other.id).lastCheckedAt);
    // Unchanged untouched fields of other monitor keys.
    for(const k of Object.keys(doc.newsMonitor))if(!['queue','seenUrls','sources','stats','logs','lastRunResult','lastRunAt','lastSuccessAt'].includes(k))assert.deepEqual(B[k],doc.newsMonitor[k],k);
  });
}

test('rules hold on the lean path: expiry redaction, aphorism reject, 72h duplicate, stale skip, confidence gate',async()=>{
  installFetch();
  const DB=await seed(baseDoc({overdue:'telegram'}));
  const out=await lean.leanScanStep({DB,newsMonitor});
  assert.equal(out.committed,true);
  const m=(await readDoc(DB)).newsMonitor;
  const exp=m.queue.find(q=>q.id==='q-exp');
  assert.equal(exp.status,'rejected');assert.equal(exp.rejectionReason,'expired-or-unverified');
  assert.equal(exp.body,'');assert.equal(exp.imageUrl,'');assert.equal(exp.redacted,true);assert.equal(exp.articleId,null);
  assert.equal(m.queue.find(q=>q.id==='q-pend').status,'pending');
  const urls=m.queue.map(q=>q.url);
  assert.ok(!urls.includes('https://t.me/konarsandal/9002'),'aphorism must not enter the queue');
  const dup=m.queue.find(q=>q.url==='https://t.me/konarsandal/9003');
  assert.equal(dup&&dup.status,'duplicate');
  assert.ok(!urls.includes('https://t.me/konarsandal/9004'),'stale (>6h) item never queued');
  const fresh=m.queue.find(q=>q.url==='https://t.me/konarsandal/9001');
  assert.ok(fresh,'fresh local item queued');
  assert.ok(['auto','review'].includes(fresh.intakeDecision));
  assert.ok(Number.isFinite(fresh.confidence));
  if(fresh.intakeDecision==='auto')assert.ok(fresh.confidence>=70);else assert.ok(fresh.confidence>=35&&fresh.confidence<70&&fresh.manualReviewRequired===true);
  // Pending items first, then terminal ones (trimQueuePreservingPending order).
  const firstTerminal=m.queue.findIndex(q=>q.status!=='pending');
  assert.ok(m.queue.slice(firstTerminal).every(q=>q.status!=='pending'));
  assert.ok(m.logs.some(l=>l.type==='filtered'&&/رد شد|حذف شد/.test(l.message)));
});

test('a concurrent editor save wins: lost compare-and-swap writes nothing',async()=>{
  installFetch();
  const DB=await seed(baseDoc({overdue:'telegram'}));
  const real=DB.prepare.bind(DB);
  const wrapped={...DB,prepare:sql=>{
    if(/^UPDATE app_state SET updated_at=datetime\('now'\), value=json_set/.test(sql)){
      DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.settings.siteName','x'),updated_at='2026-12-31 20:00:01' WHERE key='db'").run();
    }
    return real(sql);
  }};
  const out=await lean.leanScanStep({DB:wrapped,newsMonitor});
  assert.equal(out.committed,false);
  const after=await readDoc(DB);
  assert.equal(after.settings.siteName,'x');
  assert.equal(after.newsMonitor.queue.length,3,'scan result discarded; the source stays due for the next tick');
});

test('nothing due -> no write at all',async()=>{
  installFetch();
  const doc=baseDoc();
  for(const s of doc.newsMonitor.sources)s.lastCheckedAt=new Date().toISOString();
  const DB=await seed(doc);
  const out=await lean.leanScanStep({DB,newsMonitor});
  assert.equal(out.reason,'not-due');
  assert.deepEqual(await readDoc(DB),doc);
});

test('a failing source is recorded with one early retry, like the original path',async()=>{
  globalThis.fetch=async()=>new Response('x',{status:403});
  const DB=await seed(baseDoc({overdue:'telegram'}));
  const out=await lean.leanScanStep({DB,newsMonitor});
  assert.equal(out.committed,true,JSON.stringify(out));
  const s=(await readDoc(DB)).newsMonitor.sources.find(x=>x.id==='telegram-konarsandal');
  assert.match(s.lastError,/HTTP 403/);assert.equal(s.retryPending,true);
});

test('auto-publish signal: capacity per hour and only fresh, approved, non-review candidates',async()=>{
  const doc=baseDoc();
  const m=doc.newsMonitor;
  m.settings.autoPublish=true;m.settings.maxPerHour=2;m.settings.maxAgeHours=6;
  m.queue=[
    {id:'1',status:'pending',intakeDecision:'auto',publishedAt:iso(30),createdAt:iso(5)},
    {id:'2',status:'pending',intakeDecision:'review',manualReviewRequired:true,publishedAt:iso(30)},
    {id:'3',status:'pending',intakeDecision:'auto',publishedAt:iso(60*8)},
  ];
  let DB=await seed(doc);
  let sig=await lean.leanAutoPublishSignal(DB,m.settings);
  assert.equal(sig.auto,1);assert.equal(sig.capacity,2);
  doc.articles.push({id:'i1',imported:true,status:'published',publishedAt:iso(10)},{id:'i2',imported:true,status:'published',publishedAt:iso(20)});
  DB=await seed(doc);
  assert.equal(await lean.leanAutoPublishSignal(DB,m.settings),null,'2 imported in the last hour -> no capacity');
  assert.equal(await lean.leanAutoPublishSignal(DB,{...m.settings,autoPublish:false}),null);
  // matches importedLastHour() in news-monitor (same 1-hour window, same fields)
  doc.articles.splice(-2,2,{id:'i3',imported:true,status:'published',publishedAt:iso(61)});
  DB=await seed(doc);
  assert.equal((await lean.leanAutoPublishSignal(DB,m.settings)).capacity,2);
});

test('publishDue honours disabled monitor, auto-publish off and hourly capacity without publishing',async()=>{
  const doc=baseDoc();
  doc.newsMonitor.settings.enabled=false;
  assert.equal((await newsMonitor.publishDue({input:JSON.parse(JSON.stringify(doc))})).reason,'disabled');
  doc.newsMonitor.settings.enabled=true;doc.newsMonitor.settings.autoPublish=false;
  assert.equal((await newsMonitor.publishDue({input:JSON.parse(JSON.stringify(doc))})).reason,'auto-publish-off');
  doc.newsMonitor.settings.autoPublish=true;
  doc.articles.push({id:'i1',imported:true,status:'published',publishedAt:iso(10)},{id:'i2',imported:true,status:'published',publishedAt:iso(20)});
  assert.equal((await newsMonitor.publishDue({input:JSON.parse(JSON.stringify(doc))})).reason,'capacity');
});

test('Worker wiring: queue/cron pass ctx, heavy route is token-guarded, legacy path kept behind a flag',()=>{
  assert.match(worker,/async queue\(batch, _bindings, ctx\)[\s\S]*?runBackgroundMaintenance\(ctx,body\)/);
  assert.match(worker,/async scheduled\(controller, _bindings, ctx\)/);
  assert.match(worker,/p === "\/__intake\/run" && request\.method === "POST"\) return handleIntakeRun\(request\)/);
  assert.match(worker,/async function handleIntakeRun[\s\S]*?constantTimeTextEqual\(supplied,token\)[\s\S]*?status:404/);
  assert.match(worker,/function leanEnabled\(\)\{return String\(env\.INTAKE_LEAN_DISABLED\|\|""\)!=="1";\}/);
  assert.match(worker,/if\(!leanEnabled\(\)\)return legacyBackgroundMaintenance\(\);/);
  assert.match(worker,/ctx\?\.exports\?\.default\|\|env\.SELF/);
  // Distribution still goes through publication_jobs claims (duplicate-send safeguard) via drainPublications.
  assert.match(worker,/async function runIntakeHeavy[\s\S]*?drainPublications\(\)/);
  // Backups still run (weekly site backup, daily Arvan backup) from the slot work.
  assert.match(worker,/slot==="weekly"\)await createWeeklySiteBackup\(\)/);
  assert.match(worker,/slot==="daily"\)await createDailyArvanBackup\(\)/);
});

test('precheck: scheduledDue counts only stories whose time has come (unparseable times count as due)',async()=>{
  // The counters now come from one cached json_each pass (src/read-budget.mjs docStats), keyed by the document stamp.
  const rb=await import('../src/read-budget.mjs');
  const doc=baseDoc();
  doc.articles.push({id:'s1',status:'scheduled',scheduledAt:iso(-60)},{id:'s2',status:'scheduled',scheduledAt:iso(5)},{id:'s3',status:'scheduled',scheduledAt:'garbage'});
  const DB=await seed(doc);
  const st=await rb.docStats(DB,'');
  assert.equal(st.scheduled,3);
  assert.equal(st.scheduledUndated,1);
  assert.equal(rb.scheduledDueFrom(st),true);
  // Only a story due in 60 minutes: not due now, due once its time has come.
  const doc2=baseDoc();
  doc2.articles.push({id:'s2',status:'scheduled',scheduledAt:iso(-60)});
  const st2=await rb.docStats(await seed(doc2),'');
  assert.equal(st2.scheduled,1);
  assert.equal(rb.scheduledDueFrom(st2,T0),false);
  assert.equal(rb.scheduledDueFrom(st2,T0+61*60000),true);
  // An unparseable time alone counts as due (former COALESCE(julianday(...)<=now,1)).
  const doc3=baseDoc();
  doc3.articles.push({id:'s3',status:'scheduled',scheduledAt:'garbage'});
  assert.equal(rb.scheduledDueFrom(await rb.docStats(await seed(doc3),'')),true);
});

test('public index stamp ignores newsroom-monitor writes but sees article changes',async()=>{
  const src=fs.readFileSync(path.join(__dirname,'../src/public-index.mjs'),'utf8');
  const sql=src.match(/DOC_PUBLIC_SQL = "(SELECT length\(json_remove[^"]+)"/)[1];
  const doc=baseDoc();
  const DB=await seed(doc);
  const s1=await DB.prepare(sql).first();
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.newsMonitor.lastRunAt','x','$.newsMonitor.seenUrls',json('[\"a\",\"b\"]')),updated_at='2026-12-31 21:00:00' WHERE key='db'").run();
  const s2=await DB.prepare(sql).first();
  assert.deepEqual(s2,s1);
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.articles[0].title','عنوان تازه') WHERE key='db'").run();
  const s3=await DB.prepare(sql).first();
  assert.notDeepEqual(s3,s1);
});

// ---------- two-tick split: fetch + stage, then judge + commit ----------
for(const overdue of ['telegram','rss']){
  test('split ('+overdue+'): fetch tick writes only intake:v1:fetch; judge tick == single-step lean result, with no network',async()=>{
    const calls=installFetch();
    const doc=baseDoc({overdue});
    const DBa=await seed(JSON.parse(JSON.stringify(doc)));
    const one=await lean.leanScanStep({DB:DBa,newsMonitor});
    assert.equal(one.committed,true);
    const single=(await readDoc(DBa)).newsMonitor;

    calls.length=0;
    const DB=await seed(JSON.parse(JSON.stringify(doc)));
    const t1=await lean.leanIntakeTick({DB,newsMonitor});
    assert.equal(t1.phase,'fetch');assert.equal(t1.staged,true);
    assert.deepEqual(await readDoc(DB),doc,'the editorial document is untouched by the fetch tick');
    const staged=await lean.readStagedFetch(DB);
    assert.equal(staged.sourceId,overdue==='telegram'?'telegram-konarsandal':'isna-kerman');
    assert.ok(calls.length>=1);
    if(overdue==='rss')assert.ok(Object.keys(staged.details).length>=1&&Object.keys(staged.details).length<=2);

    calls.length=0;
    const t2=await lean.leanIntakeTick({DB,newsMonitor});
    assert.equal(t2.phase,'judge');assert.equal(t2.committed,true,JSON.stringify(t2));
    assert.equal(calls.length,0,'judge tick makes no network request');
    assert.equal(await lean.readStagedFetch(DB),null,'record cleared after commit');
    const after=await readDoc(DB);
    for(const k of Object.keys(doc))if(k!=='newsMonitor')assert.deepEqual(after[k],doc[k],k);
    const B=after.newsMonitor;
    assert.deepEqual(norm(B.queue),norm(single.queue));
    assert.deepEqual(B.seenUrls,single.seenUrls);
    assert.deepEqual(norm(B.sources),norm(single.sources));
    assert.deepEqual(norm(B.stats),norm(single.stats));
    assert.deepEqual(norm(B.logs),norm(single.logs));
    assert.deepEqual(norm(B.lastRunResult),norm(single.lastRunResult));
  });
}

test('split: a source error is staged and judged like the original (lastError, one early retry)',async()=>{
  globalThis.fetch=async()=>new Response('x',{status:403});
  const DB=await seed(baseDoc({overdue:'telegram'}));
  const t1=await lean.leanIntakeTick({DB,newsMonitor});
  assert.equal(t1.phase,'fetch');assert.match(t1.summary.error,/HTTP 403/);
  globalThis.fetch=async()=>{throw new Error('no network in judge tick');};
  const t2=await lean.leanIntakeTick({DB,newsMonitor});
  assert.equal(t2.committed,true,JSON.stringify(t2));
  const s=(await readDoc(DB)).newsMonitor.sources.find(x=>x.id==='telegram-konarsandal');
  assert.match(s.lastError,/HTTP 403/);assert.equal(s.retryPending,true);
});

test('split: stale or over-attempted records are dropped and refetched; a lost compare-and-swap keeps the record',async()=>{
  installFetch();
  const DB=await seed(baseDoc({overdue:'rss'}));
  await lean.leanIntakeTick({DB,newsMonitor});
  // too old
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.fetchedAt',?) WHERE key='intake:v1:fetch'").run(new Date(Date.now()-11*60000).toISOString());
  const t=await lean.leanIntakeTick({DB,newsMonitor});
  assert.equal(t.phase,'fetch','stale record dropped, source fetched again');
  // too many attempts
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.attempts',3) WHERE key='intake:v1:fetch'").run();
  assert.equal((await lean.leanIntakeTick({DB,newsMonitor})).phase,'fetch');
  // idle monitor with a stale record: dropped, nothing fetched
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.attempts',3) WHERE key='intake:v1:fetch'").run();
  assert.equal((await lean.leanIntakeTick({DB,newsMonitor,monitorIdle:true})).reason,'stale-fetch');
  assert.equal(await lean.readStagedFetch(DB),null);
  // lost race
  await lean.leanIntakeTick({DB,newsMonitor});
  const real=DB.prepare.bind(DB);
  const wrapped={...DB,prepare:sql=>{
    if(/^UPDATE app_state SET updated_at=datetime\('now'\), value=json_set/.test(sql))DB.raw.prepare("UPDATE app_state SET updated_at='2026-12-31 20:00:09' WHERE key='db'").run();
    return real(sql);
  }};
  const lost=await lean.leanIntakeTick({DB:wrapped,newsMonitor});
  assert.equal(lost.phase,'judge');assert.equal(lost.committed,false);
  const kept=await lean.readStagedFetch(DB);
  assert.equal(kept.attempts,1);
  const retry=await lean.leanIntakeTick({DB,newsMonitor});
  assert.equal(retry.committed,true);
  assert.equal(await lean.readStagedFetch(DB),null);
});

test('split: judge tick skips a detail page missing from the record (left unseen), idle monitor never fetches',async()=>{
  installFetch();
  const DB=await seed(baseDoc({overdue:'rss'}));
  assert.equal((await lean.leanIntakeTick({DB,newsMonitor,monitorIdle:true})).reason,'not-due');
  assert.equal(await lean.readStagedFetch(DB),null);
  await lean.leanIntakeTick({DB,newsMonitor});
  DB.raw.prepare("UPDATE app_state SET value=json_set(value,'$.details',json('{}')) WHERE key='intake:v1:fetch'").run();
  const out=await lean.leanIntakeTick({DB,newsMonitor});
  assert.equal(out.committed,true);
  const m=(await readDoc(DB)).newsMonitor;
  assert.ok(!m.seenUrls.some(u=>/isna\.ir\/news\/140501001/.test(u)),'skipped page stays unseen');
});

test('Worker wiring: split tick behind INTAKE_SPLIT_DISABLED, runs even when the monitor looks idle (to finish a staged record)',()=>{
  assert.match(worker,/function splitEnabled\(\)\{return String\(env\.INTAKE_SPLIT_DISABLED\|\|""\)!=="1";\}/);
  assert.match(worker,/leanIntakeTick\(\{DB:D1\(\),newsMonitor,monitorIdle\}\)/);
  assert.match(worker,/scan=await leanIntakeScan\(pre\.monitorIdle\)/);
});
