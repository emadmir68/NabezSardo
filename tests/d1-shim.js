'use strict';
// Minimal Cloudflare D1 binding over node:sqlite for tests (prepare/bind/first/all/run/batch).
const {DatabaseSync}=require('node:sqlite');
function d1(){
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
  db.exec("CREATE TABLE article_view_counts(article_id TEXT PRIMARY KEY,views INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)");
  db.exec("CREATE TABLE media_meta (name TEXT PRIMARY KEY, content_type TEXT NOT NULL, size INTEGER NOT NULL, chunk_count INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
  let queries=0;
  const stmt=(sql,args=[])=>({
    bind:(...a)=>stmt(sql,a),
    async first(){queries++;return db.prepare(sql).get(...args)??null;},
    async all(){queries++;return {results:db.prepare(sql).all(...args)};},
    async run(){queries++;const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}};},
    _exec(){return db.prepare(sql).run(...args);}
  });
  return {
    prepare:sql=>stmt(sql),
    async batch(list){queries++;db.exec('BEGIN');try{for(const s of list)s._exec();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return list.map(()=>({}));},
    raw:db,
    get queries(){return queries;}
  };
}
module.exports={d1};
