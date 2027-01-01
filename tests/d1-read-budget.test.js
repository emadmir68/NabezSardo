'use strict';
// Free-plan D1 reads (owner-approved 2027-01-01): D1 bills every row a statement scans, including every element a
// json_each() walks. These checks pin the read-reduction rules: cheap stamps before json_each passes, key ranges
// instead of LIKE scans, a 5-minute cron with slot rotation, no queue retry storm, stale copies instead of 503s
// when the daily limit is spent, and the per-invocation "d1-budget" counter.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {d1}=require('./d1-shim.js');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const worker=read('src/worker.js');
let rb,PI,lean;
test.before(async()=>{
  rb=await import('../src/read-budget.mjs');
  PI=await import('../src/public-index.mjs');
  lean=await import('../src/intake-lean.mjs');
});

// A D1 stand-in that reports meta.rows_read like D1 does and records every statement.
function metered({strictFirst=false}={}){
  const D=d1();const log=[];
  const stmt=(sql,args=[])=>({
    bind:(...a)=>stmt(sql,a),
    async all(){log.push(sql);return {results:D.raw.prepare(sql).all(...args),meta:{rows_read:7,rows_written:0}};},
    async run(){log.push(sql);const r=D.raw.prepare(sql).run(...args);return {meta:{changes:Number(r.changes),rows_read:1,rows_written:Number(r.changes)}};},
    async first(){if(strictFirst)throw new Error('the counting wrapper must use all() to see meta');log.push(sql);return D.raw.prepare(sql).get(...args)??null;},
    _exec(){return D.raw.prepare(sql).run(...args);}
  });
  return {raw:D.raw,log,prepare:sql=>stmt(sql),async batch(list){log.push('batch');for(const s of list)s._exec();return list.map(()=>({meta:{rows_read:2,rows_written:1}}));}};
}

test('counting wrapper: adds meta.rows_read/rows_written, keeps first()/all()/run()/batch() results',async()=>{
  rb.resetReadBudget();
  const M=metered({strictFirst:true});
  M.raw.prepare("INSERT INTO app_state(key,value) VALUES('a','1')").run();
  const DB=rb.countingD1(M);
  assert.equal(rb.countingD1(DB),DB,'wrapping twice is a no-op');
  const mark=rb.budgetMark();
  assert.deepEqual({...await DB.prepare('SELECT value FROM app_state WHERE key=?').bind('a').first()},{value:'1'});
  assert.equal(await DB.prepare('SELECT value FROM app_state WHERE key=?').bind('a').first('value'),'1');
  assert.equal(await DB.prepare('SELECT value FROM app_state WHERE key=?').bind('zz').first(),null);
  assert.equal((await DB.prepare('SELECT key FROM app_state').all()).results.length,1);
  assert.equal((await DB.prepare("UPDATE app_state SET value='2' WHERE key='a'").run()).meta.changes,1);
  await DB.batch([DB.prepare("INSERT INTO app_state(key,value) VALUES('b','x')"),DB.prepare("INSERT INTO app_state(key,value) VALUES('c','y')")]);
  const d=rb.budgetSince(mark);
  assert.equal(d.queries,7);
  assert.equal(d.rowsRead,7*4+1+2*2);
  assert.equal(d.rowsWritten,1+2);
});

test('daily-limit error: recognised, marks D1 as limited, re-probed after 5 minutes and never past midnight UTC',async()=>{
  rb.resetReadBudget();
  const msg="D1_ERROR: Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
  assert.equal(rb.isD1LimitError(new Error(msg)),true);
  assert.equal(rb.isD1LimitError(new Error("D1_ERROR: Your account has exceeded D1's free tier daily row write limit.")),true);
  assert.equal(rb.isD1LimitError(new Error('D1_ERROR: no such table: x')),false);
  const DB=rb.countingD1({prepare:()=>({bind(){return this;},async all(){throw new Error(msg);},async run(){throw new Error(msg);}}),async batch(){throw new Error(msg);}});
  await assert.rejects(DB.prepare('SELECT 1').first(),/daily row read limit/);
  assert.equal(rb.d1Limited(),true);
  assert.equal(rb.d1Limited(Date.now()+rb.LIMIT_REPROBE_MS+1000),false);
  rb.resetReadBudget();
  const lateUtc=Date.UTC(2027,0,1,23,58);
  rb.noteD1Error(new Error(msg),lateUtc);
  assert.equal(rb.d1Limited(Date.UTC(2027,0,2,0,0,1)),false,'the limit resets at 00:00 UTC');
  rb.resetReadBudget();
});

test('5-minute cron: slot work rotates per tick so every slot (backups, media, art, opinion) still comes round',()=>{
  const t0=Date.UTC(2027,0,1,0,0);
  const slots=[0,1,2,3,4,5,6,7,8,9].map(i=>rb.slotIndex(t0+i*5*60000+7000));
  assert.deepEqual([...new Set(slots.slice(0,5))].sort(),[0,1,2,3,4],'five consecutive ticks visit every slot');
  for(let i=1;i<slots.length;i++)assert.equal(slots[i],(slots[i-1]+1)%5);
  assert.equal(rb.slotIndex(t0+7000),rb.slotIndex(t0+4*60000),'one slot per 5-minute tick');
  // Worker uses it in both the lean slot work and the legacy path (never the per-minute formula).
  assert.doesNotMatch(worker,/Math\.floor\(Date\.now\(\)\/60000\)%5/);
  assert.equal((worker.match(/const slot=slotIndex\(\)/g)||[]).length,2);
  const cfg=JSON.parse(read('wrangler.jsonc'));
  assert.deepEqual(cfg.triggers.crons,['*/5 * * * *']);
  assert.equal(cfg.queues.consumers[0].max_retries,1);
  assert.match(read('AGENTS.md'),/every 5 minutes/);
});

test('public index refresh: a newsroom-only write costs one small write, then the json_each stamp is skipped',async()=>{
  const M=metered();
  const doc={settings:{},categories:[{id:'local',name:{fa:'محلی'}}],articles:[],newsMonitor:{logs:[]}};
  M.raw.prepare("INSERT INTO app_state(key,value,updated_at) VALUES('db',?,'2027-01-01 10:00:00')").run(JSON.stringify(doc));
  const now=Date.now();
  for(let i=0;i<5;i++){const o=await PI.refreshPublicIndex({DB:M,artNames:()=>new Set(),now});if(o.meta?.complete)break;}
  const json_eachRuns=()=>M.log.filter(s=>/json_each\(app_state\.value,'\$\.articles'\)/.test(s)).length;
  const artReads=()=>M.log.filter(s=>/article_view_counts/.test(s)).length;
  const e0=json_eachRuns(),v0=artReads();
  // Unchanged document: skipped, no json_each, no view-count read.
  assert.equal((await PI.refreshPublicIndex({DB:M,artNames:()=>{throw new Error('art names must not be read on the skip path');},now:now+60000})).skipped,true);
  assert.equal(json_eachRuns(),e0);assert.equal(artReads(),v0);
  // Newsroom-only write (monitor logs): one json_each to classify it, then the new cheap stamp is remembered.
  M.raw.prepare("UPDATE app_state SET value=json_set(value,'$.newsMonitor.logs',json('[1,2]')),updated_at='2027-01-01 10:05:00' WHERE key='db'").run();
  assert.equal((await PI.refreshPublicIndex({DB:M,artNames:()=>new Set(),now:now+120000})).skipped,true);
  assert.equal(json_eachRuns(),e0+1);
  assert.equal((await PI.refreshPublicIndex({DB:M,artNames:()=>new Set(),now:now+180000})).skipped,true);
  assert.equal(json_eachRuns(),e0+1,'same cheap stamp: no json_each');
  // The full pass still runs at least every 10 minutes (views, time-dependent config).
  const full=await PI.refreshPublicIndex({DB:M,artNames:()=>new Set(),now:now+PI.FULL_PASS_MS+1000});
  assert.notEqual(full.skipped,true);
});

test('story and backup rows are read by key range, never by a LIKE scan over app_state',async()=>{
  const src=read('src/public-index.mjs');
  assert.doesNotMatch(src,/prepare\([^)]*LIKE 'pub:v1:a:%'/);
  assert.match(src,/STORY_RANGE = "key >= 'pub:v1:a:' AND key < 'pub:v1:a;'"/);
  assert.doesNotMatch(worker,/LIKE 'backup:/);
  // The ranges select exactly the rows the LIKE patterns did.
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for(const k of ['pub:v1:a:1','pub:v1:a:zz','pub:v1:a;','pub:v1:meta','pub:v1:list','backup:daily-1','backup:weekly-2027-W01','backup;x','backupz','db','intake:v1:fetch'])db.prepare('INSERT INTO app_state(key,value) VALUES(?,?)').run(k,'1');
  const keys=w=>db.prepare('SELECT key FROM app_state WHERE '+w+' ORDER BY key').all().map(r=>r.key);
  assert.deepEqual(keys(PI.STORY_RANGE),keys("key LIKE 'pub:v1:a:%'"));
  assert.deepEqual(keys("key >= 'backup:' AND key < 'backup;'"),keys("key LIKE 'backup:%'"));
  assert.deepEqual(keys("key >= 'backup:weekly-' AND key < 'backup:weekly.'"),keys("key LIKE 'backup:weekly-%'"));
});

test('auto-publish probe: "no candidate" is cacheable, "hourly cap reached" is not',async()=>{
  const D=d1();
  const at=new Date().toISOString();
  const doc=(queue,articles=[])=>JSON.stringify({articles,newsMonitor:{queue}});
  D.raw.prepare("INSERT INTO app_state(key,value) VALUES('db',?)").run(doc([]));
  const settings={enabled:true,autoPublish:true,maxAgeHours:6,maxPerHour:2};
  let p=await lean.leanAutoPublishProbe(D,settings);
  assert.equal(p.auto,0);assert.equal(p.signal,null);
  const imported=[{id:'x',imported:true,publishedAt:at},{id:'y',imported:true,publishedAt:at}];
  D.raw.prepare("UPDATE app_state SET value=? WHERE key='db'").run(doc([{status:'pending',intakeDecision:'auto',publishedAt:at,createdAt:at}],imported));
  p=await lean.leanAutoPublishProbe(D,settings);
  assert.equal(p.auto,1);assert.equal(p.signal,null,'capacity 0: no signal, but a candidate exists');
  assert.match(worker,/if\(stats&&!probe\.missing&&probe\.auto===0\)await rememberSignal\(D1\(\),stats,0\);/);
  assert.match(worker,/if\(signalKnownEmpty\(stats\)\)return null;/);
});

test('queue: always acknowledged, redeliveries and superseded cron messages dropped, index refresh and intake follow-ups handled',()=>{
  const q=worker.slice(worker.indexOf('  async queue(batch, _bindings, ctx) {'));
  assert.match(q,/if\(type==="index-refresh"\)\{\s*note=\(await runPublicIndexRefresh\(\)\)/);
  assert.match(q,/else if\(Number\(message\.attempts\|\|1\)>1\)\{\s*note="redelivery-dropped";/);
  assert.match(q,/else if\(type==="intake-followup"\)/);
  assert.match(q,/else if\(staleMaintenance\(body\)\)\{\s*note="stale-dropped";/);
  assert.match(q,/runBackgroundMaintenance\(ctx,body\)/);
  assert.match(q,/message\.ack\(\);\s*logBudget\("queue:"\+type,mark/);
  assert.doesNotMatch(q,/message\.retry\(/);
  // Follow-ups: bounded chain, only after a staged fetch or a committed judge, only the lean tick, stop after 4 min.
  assert.match(worker,/function intakeChainMax\(\)\{const n=Number\(env\.INTAKE_CHAIN_MAX\?\?3\)/);
  assert.match(worker,/const next=\(scan\.phase==="fetch"&&scan\.ok&&scan\.staged\)\|\|\(scan\.phase==="judge"&&scan\.committed\);/);
  assert.match(worker,/if\(step>=intakeChainMax\(\)\|\|Date\.now\(\)-origin>INTAKE_CHAIN_STALE_MS\)return false;/);
  const f=worker.slice(worker.indexOf('async function runIntakeFollowup('),worker.indexOf('// A cron message that waited'));
  assert.doesNotMatch(f,/callIntakeHeavy|runIntakeHeavy|drainPublications|slotWork/);
  // Cron and queue invocations log their D1 usage.
  assert.match(worker,/\}finally\{logBudget\("cron",mark\);\}/);
});

test('an editorial save asks for an early index refresh (deduplicated), so new stories do not wait for the 5-minute cron',()=>{
  const fl=worker.slice(worker.indexOf('async function flushState('),worker.indexOf('function isAuthorizedMigration('));
  assert.match(fl,/committedDb=await publishing\.commitChanges\([\s\S]*?await requestIndexRefresh\(\)/);
  assert.match(worker,/if\(Date\.now\(\)-lastIndexRefreshRequest<30000\)return null;/);
  assert.match(worker,/BACKGROUND_QUEUE\.send\(\{type:"index-refresh"/);
});

test('D1 daily limit: cached pages and API bodies are served stale instead of a 503',()=>{
  const s=worker.slice(worker.indexOf('async function serveLuxeCached('),worker.indexOf('function luxeStaleResponse('));
  assert.match(s,/const limited=d1Limited\(\);\s*const index=limited\?null:await publicIndexOrNull\(\);/);
  assert.match(s,/else if\(limited\|\|d1Limited\(\)\)\{[\s\S]*?if\(!staleStoryAllowed\(p\)\)return null;\s*return luxeStaleResponse\(request,hit,"d1-limit"\);/);
  // A story the last loaded index no longer lists is never served stale.
  assert.match(worker,/function staleStoryAllowed\(p\)\{[\s\S]*?return !last\|\|last\.byKey\.has\(m\[1\]\);/);
  assert.match(worker,/async function staleCopyFor\(request,url,p\)\{\s*if\(request\.method!=="GET"&&request\.method!=="HEAD"\)return null;\s*if\(!staleStoryAllowed\(p\)\)return null;/);
  const c=worker.slice(worker.indexOf('    } catch (err) {\n      console.error("worker-fetch-error"'));
  assert.match(c,/if\(isD1LimitError\(err\)\|\|d1Limited\(\)\)\{[\s\S]*?const stale=await staleCopyFor\(request,url,p\);\s*if\(stale\)return stale;/);
  // The API cache entry outlives its 2-minute freshness so a stale copy exists.
  assert.match(worker,/const FAST_GEMINI_API_TTL_MS=120000;/);
  const put=worker.slice(worker.indexOf('async function fastGeminiApiPut('),worker.indexOf('async function invalidateFastArticleCache('));
  assert.match(put,/"cache-control":"public, max-age=86400"/);
  // Vision Glass copies whose public list is unchanged stay fresh 30 minutes; a new list makes them stale at once.
  assert.match(worker,/const LUXE_HTML_SAME_LIST_TTL_MS=1800000;/);
  assert.match(s,/if\(found\.listHash&&found\.listHash!==index\.meta\.listHash\)fresh=false;\s*else if\(!fresh&&found\.listHash&&found\.sameBuild&&found\.age<LUXE_HTML_SAME_LIST_TTL_MS\)fresh=true;/);
});

test('/api/live-stats returns the same three numbers from traffic_daily only, edge-cached for 60 s',async()=>{
  const route=worker.slice(worker.indexOf('if (p === "/api/live-stats"'),worker.indexOf('if (p === "/__cutover/status"'));
  assert.doesNotMatch(route,/trafficSnapshotFast/);
  assert.match(route,/await liveStatsFast\(\)/);
  assert.match(worker,/const LIVE_STATS_TTL_MS=60000;/);
  const fn=worker.slice(worker.indexOf('async function liveStatsFast('),worker.indexOf('const PUBLIC_DB_CACHE_TTL_MS'));
  assert.doesNotMatch(fn,/traffic_visitors|traffic_paths/);
  const sql=fn.match(/prepare\("([^"]+)"\)/)[1];
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE traffic_daily(day TEXT PRIMARY KEY,page_views INTEGER NOT NULL DEFAULT 0,google_entrances INTEGER NOT NULL DEFAULT 0,external_entrances INTEGER NOT NULL DEFAULT 0,direct_entrances INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)");
  db.prepare("INSERT INTO traffic_daily(day,page_views,updated_at) VALUES('2027-01-01',5,'a'),('2027-01-02',7,'b')").run();
  assert.deepEqual({...db.prepare(sql).get('2027-01-02')},{total:12,updated:'b',today:7});
  // The admin dashboard's week of visitor rows is read at most once per 2 minutes per isolate.
  assert.match(worker,/const TRAFFIC_SNAPSHOT_TTL_MS=120000;/);
  assert.match(worker,/if\(trafficSnapshotMemo\.value&&now-trafficSnapshotMemo\.at<TRAFFIC_SNAPSHOT_TTL_MS\)return trafficSnapshotMemo\.value;/);
});
