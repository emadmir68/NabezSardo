'use strict';
// Free-plan CPU: the one-minute maintenance skips the heavy path only when tick() would return early, nothing is
// scheduled and nothing is waiting for distribution. These checks pin that decision to the original logic.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const newsMonitor=require('../lib/news-monitor.js');
const {d1}=require('./d1-shim.js');
const worker=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');

const now=Date.parse('2026-12-31T12:00:00Z');
const source=(id,lastMinAgo,extra={})=>({id,name:id,url:'https://example.org/'+id,type:'rss',scope:'local',topic:'local',enabled:true,lastCheckedAt:new Date(now-lastMinAgo*60000).toISOString(),...extra});
const base=sources=>({newsMonitor:{monitorRecoveryVersion:1,regionalCadenceVersion:1,settings:{enabled:true,intervalMinutes:3},sources},categoriesIsArray:true});

test('idleReason mirrors the early returns of tick(): disabled, not-due, or real work',()=>{
  assert.equal(newsMonitor.idleReason(base([source('a',0),source('b',0)]),now),'not-due');
  assert.equal(newsMonitor.idleReason(base([source('a',600)]),now),'');
  assert.equal(newsMonitor.idleReason(base([source('a',0,{retryPending:true}),source('b',0)]),now+61000),'');
  const off=base([source('a',600)]);off.newsMonitor.settings.enabled=false;
  assert.equal(newsMonitor.idleReason(off,now),'disabled');
  // Anything tick() would not short-circuit is real work.
  assert.equal(newsMonitor.idleReason({...base([source('a',0)]),categoriesIsArray:false},now),'');
  assert.equal(newsMonitor.idleReason(base([]),now),'');
  const noCadence=base([source('a',0)]);delete noCadence.newsMonitor.regionalCadenceVersion;
  assert.equal(newsMonitor.idleReason(noCadence,now),'');
  const noRecovery=base([source('a',0)]);delete noRecovery.newsMonitor.monitorRecoveryVersion;
  assert.equal(newsMonitor.idleReason(noRecovery,now),'');
});

test('tick() itself returns the same early answer for the same state',async()=>{
  // Sources checked just now (real clock), so tick() takes its early "not-due" return and touches nothing.
  const fresh=id=>({...source(id,0),lastCheckedAt:new Date().toISOString()});
  const input={categories:[],articles:[],newsMonitor:{...base([fresh('a'),fresh('b')]).newsMonitor}};
  const r=await newsMonitor.tick({input});
  assert.equal(r.reason,newsMonitor.idleReason({newsMonitor:input.newsMonitor,categoriesIsArray:true},Date.now())||r.reason);
  assert.equal(r.reason,'not-due');
});

test('the D1 precheck counts scheduled stories and pending distribution exactly like the JS paths',async()=>{
  const sql=worker.match(/"SELECT json_extract\(value,'\$\.newsMonitor\.monitorRecoveryVersion'\)[\s\S]*?" FROM app_state WHERE key='db'"/)[0]
    .split(/"\s*\+\s*"/).join('').replace(/^"|"$/g,'');
  const articles=[
    {id:'1',status:'published',distributionRequest:'r1',distributionCompletedRequest:'r1'},
    {id:'2',status:'published',distributionRequest:'',distributionCompletedRequest:null},
    {id:'3',status:'published'},
    {id:'4',status:'draft',scheduledAt:''},
  ];
  const run=async list=>{
    const D=d1();
    D.raw.prepare("INSERT INTO app_state(key,value) VALUES('db',?)").run(JSON.stringify({categories:[],articles:list,newsMonitor:base([source('a',0)]).newsMonitor}));
    return D.prepare(sql).first();
  };
  const jsDistribution=list=>list.filter(a=>a.distributionRequest&&a.distributionCompletedRequest!==a.distributionRequest).length;
  const jsScheduled=list=>list.filter(a=>a.status==='scheduled'&&a.scheduledAt).length;
  let row=await run(articles);
  assert.equal(row.distribution,0);assert.equal(row.scheduled,0);assert.equal(row.ct,'array');
  assert.equal(JSON.parse(row.settings).enabled,true);
  const more=[...articles,{id:'5',status:'published',distributionRequest:'r2',distributionCompletedRequest:'r1'},{id:'6',status:'published',distributionRequest:7},{id:'7',status:'scheduled',scheduledAt:'2026-12-31T10:00:00Z'}];
  row=await run(more);
  assert.equal(row.distribution,jsDistribution(more));
  assert.equal(row.scheduled,jsScheduled(more));
});

test('worker: maintenance runs the unchanged full path unless the precheck proves the tick idle',()=>{
  // Legacy path (INTAKE_LEAN_DISABLED="1" or an unmigrated document); the lean intake passes its precheck in.
  assert.match(worker,/const pre=preIn\|\|\(String\(env\.MAINTENANCE_PRECHECK_DISABLED\|\|""\)==="1"\?\{monitorIdle:false,scheduled:true,distributionIdle:false\}:await maintenancePrecheck\(\)\);/);
  assert.match(worker,/if\(!pre\.monitorIdle\|\|pre\.scheduled\)await withLocalState\(async\(\)=>\{/);
  assert.match(worker,/await suppressPendingAutomaticPublications\(\);if\(!pre\.distributionIdle\)await drainPublications\(\);/);
  // Errors fall back to the full path.
  assert.match(worker,/console\.error\("maintenance-precheck"[\s\S]{0,80}return \{monitorIdle:false,scheduled:true,scheduledDue:true,distributionIdle:false,leanReady:false\};/);
});
