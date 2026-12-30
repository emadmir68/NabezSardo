const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'regional-monitor-'));
process.env.DATA_DIR=dir;
process.env.UPLOAD_DIR=path.join(dir,'uploads');
const monitor=require('../lib/news-monitor');
const store=require('../lib/store');
const {dueSources,urgentLocal}=monitor._test;
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));

test('regional schedule, disabled feeds, retry and hourly ceiling',()=>{
  const db={articles:[]},m=monitor.ensure(db);
  m.settings.maxPerHour=30;
  m.settings.intervalMinutes=240;
  delete m.regionalCadenceVersion;
  monitor.ensure(db);
  assert.equal(m.settings.intervalMinutes,3);
  assert.equal(m.settings.maxPerHour,2);
  const t=Date.parse('2026-12-30T00:00:00Z');
  m.sources=['jiroft','local','kerman','national','country','world','disabled'].map(scope=>({
    scope,enabled:scope!=='disabled',lastCheckedAt:new Date(t).toISOString()
  }));
  const ids=n=>dueSources(m,t+n*60000).map(s=>s.scope);
  assert.deepEqual(ids(2),[]);
  assert.deepEqual(ids(3),['jiroft','local']);
  assert.deepEqual(ids(5),['jiroft','local','kerman','national']);
  assert.equal(ids(15).length,5);
  assert.equal(ids(30).length,6);
  m.sources[4].retryPending=true;
  assert.deepEqual(ids(1),['country']);
  assert.ok(urgentLocal({title:'هشدار قرمز سیلاب در جنوب کرمان'}));
  assert.ok(!urgentLocal({title:'سیلاب در شمال کشور'}));
});

test('actual scheduled scans respect concurrency, retry once and preserve paused state',async t=>{
  const db=store.load(),m=monitor.ensure(db);
  m.monitorRecoveryVersion=1;
  m.settings.autoPublish=false;
  m.settings.enabled=true;
  m.sources=Array.from({length:7},(_,i)=>({id:'s'+i,scope:'local',enabled:true,type:'rss',url:'https://example.org/'+i}));
  store.save(db,false);
  let live=0,peak=0,calls=0;
  t.mock.method(global,'fetch',async url=>{
    calls++;peak=Math.max(peak,++live);
    await new Promise(resolve=>setTimeout(resolve,5));
    live--;
    if(url.endsWith('/0'))throw Error('offline');
    return new Response('<rss><channel><item><title>خبر آزمایشی از جنوب استان کرمان و جیرفت</title><link>https://example.org/article/123</link><pubDate>Sat, 01 Jan 2000 00:00:00 GMT</pubDate></item></channel></rss>');
  });
  const result=await monitor.tick();
  assert.equal(peak,4);
  assert.equal(calls,4);
  assert.equal(result.sourceErrors,1);
  assert.equal(result.successfulSources,3);
  const current=store.load();
  assert.equal(current.newsMonitor.sources[0].retryPending,true);
  current.newsMonitor.sources[0].lastCheckedAt=new Date(Date.now()-60000).toISOString();
  store.save(current,false);
  await monitor.tick();
  assert.equal(calls,8);
  const after=store.load();
  assert.equal(after.newsMonitor.sources[0].retryPending,false);
  after.newsMonitor.settings.enabled=false;
  store.save(after,false);
  assert.equal((await monitor.tick({recover:true})).reason,'disabled');
  assert.equal(calls,8);
});

test('monitor-only checkpoint skips full saves and falls back on a concurrent write',async t=>{
  const db=store.load(),m=monitor.ensure(db);
  m.settings.enabled=true;
  m.settings.autoPublish=false;
  m.monitorRecoveryVersion=1;
  m.sources=[{id:'one',enabled:true,scope:'local',type:'rss',url:'https://example.org/feed'}];
  const articles=JSON.stringify(db.articles);
  t.mock.method(global,'fetch',async()=>new Response('offline',{status:503}));
  let calls=0;
  const saveScan=async state=>{
    assert.equal(JSON.stringify(state.articles),articles);
    calls++;
    return calls===1;
  };
  assert.equal((await monitor.tick({input:db,saveScan})).scanCommitted,true);
  m.sources[0].lastCheckedAt=new Date().toISOString();
  m.sources[0].retryPending=false;
  assert.equal((await monitor.tick({input:db,saveScan})).reason,'not-due');
  m.sources[0].lastCheckedAt=null;
  assert.equal((await monitor.tick({input:db,saveScan})).scanCommitted,false);
  assert.equal(calls,2);
  assert.equal(store.load().newsMonitor.lastRunResult.sourceErrors,1);
});
