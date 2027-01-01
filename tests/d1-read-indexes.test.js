'use strict';
// Free-plan D1 reads: cloudflare/read-indexes.sql (idempotent) and the deploy step that applies it.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const worker=read('src/worker.js');

test('read-indexes migration: idempotent, IF NOT EXISTS only, no index on the per-view table, applied by the deploy safely',()=>{
  const sql=read('cloudflare/read-indexes.sql');
  const stmts=sql.split('\n').filter(l=>!l.trim().startsWith('--')).join(' ').split(';').map(x=>x.trim()).filter(Boolean);
  for(const s of stmts)assert.match(s,/^CREATE (TABLE|INDEX) IF NOT EXISTS /);
  assert.doesNotMatch(sql,/ON article_view_counts|ON traffic_/);
  const db=new DatabaseSync(':memory:');
  for(let i=0;i<2;i++)for(const s of stmts)db.exec(s);
  const idx=db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%' ORDER BY name").all().map(r=>r.name);
  assert.deepEqual(idx,['idx_media_meta_pending','idx_publication_jobs_status','idx_request_rate_limits_expires']);
  // The planner uses them for the hot counts.
  const plan=q=>db.prepare('EXPLAIN QUERY PLAN '+q).all().map(r=>r.detail).join(' | ');
  assert.match(plan("SELECT COUNT(*) FROM publication_jobs WHERE status='pending' OR (status='running' AND updated_at<1)"),/idx_publication_jobs_status/);
  assert.match(plan("SELECT COUNT(*) FROM media_meta WHERE chunk_count > 0"),/idx_media_meta_pending/);
  // Same table schemas as the Worker's lazy CREATE TABLE statements.
  assert.ok(worker.includes("CREATE TABLE IF NOT EXISTS publication_jobs(article_id TEXT PRIMARY KEY,request TEXT NOT NULL,status TEXT NOT NULL,distribution TEXT NOT NULL,updated_at INTEGER NOT NULL)"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS publication_jobs(article_id TEXT PRIMARY KEY,request TEXT NOT NULL,status TEXT NOT NULL,distribution TEXT NOT NULL,updated_at INTEGER NOT NULL)"));
  // Deploy: before `wrangler deploy`, via --command (no import pause), never failing the deploy.
  const wf=read('.github/workflows/cloudflare-deploy.yml');
  const step=wf.slice(wf.indexOf('- name: Apply D1 read indexes'),wf.indexOf('- name: Deploy Worker'));
  assert.ok(step.length>0&&wf.indexOf('- name: Apply D1 read indexes')<wf.indexOf('- name: Deploy Worker'));
  assert.match(step,/continue-on-error: true/);
  assert.match(step,/d1 execute nabzesardo-cloudflare-db --remote --yes --command/);
  assert.doesNotMatch(step,/d1 execute[^\n]*--file/);
});
