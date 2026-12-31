// CPU microbenchmark of the public read path on a real-size editorial document (prints timings only).
// Usage: DB=/path/db.json node scripts/perf/bench.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const store = require('../../lib/store.js');
const gb = require('../../lib/gemini-bridge.js');
const { renderLuxe } = await import('../../src/luxe/render.mjs');
const PI = await import('../../src/public-index.mjs');
const text = fs.readFileSync(process.env.DB, 'utf8');
const out = {};
const T = (name, fn, k = 5) => { const all = []; let r; for (let i = 0; i < k; i++) { const a = performance.now(); r = fn(); all.push(performance.now() - a); } out[name] = { first: +all[0].toFixed(1), best: +Math.min(...all).toFixed(1) }; return r; };
const raw = JSON.parse(text);
out.documentBytes = Buffer.byteLength(text);
out.stories = raw.articles?.length || 0;
out.published = (raw.articles || []).filter(a => a.status === 'published').length;
// Legacy: what getPublicSnapshot + luxeArticles do on a cold isolate (or every 60 s).
T('legacy.JSON.parse', () => JSON.parse(text));
const db = T('legacy.parse+normalizeEditorialDb', () => store.normalizeEditorialDb(JSON.parse(text)), 3);
const pl = T('legacy.store.published', () => store.published(db), 3);
out.public = pl.length;
const mapped = T('legacy.mapArticle(all public)', () => pl.map(a => gb.mapArticle(a, { summary: false })), 3);
T('legacy.snapshot total (parse+normalize+published+map)', () => { const d = store.normalizeEditorialDb(JSON.parse(text)); return store.published(d).map(a => gb.mapArticle(a, { summary: false })); }, 3);
T('legacy.render home', () => renderLuxe('/', new URLSearchParams(), { articles: mapped, cacheList: true }));
// Index: scheduled refresh and the hot path.
let state = null, list = null, o;
for (let i = 0; i < 100; i++) { o = PI.buildUpdate({ dbText: text, prevState: state, prevList: list, chunk: 10000 }); state = o.state; const w = o.writes.find(x => x.key === PI.KEYS.list); if (w) list = JSON.parse(w.value); if (o.meta.complete) break; }
const listText = JSON.stringify(list);
out.listRowKB = +(Buffer.byteLength(listText) / 1024).toFixed(0);
out.stateRowKB = +(Buffer.byteLength(JSON.stringify(state)) / 1024).toFixed(0);
T('index.refresh full build (one pass, all stories)', () => PI.buildUpdate({ dbText: text, chunk: 10000 }), 3);
T('index.refresh first chunk of 24', () => PI.buildUpdate({ dbText: text, chunk: 24 }), 3);
T('index.refresh incremental, nothing changed', () => PI.buildUpdate({ dbText: text, prevState: state, prevList: list }));
const edited = JSON.parse(text); const pub = edited.articles.find(a => a.status === 'published'); if (pub) pub.title += ' ·'; const editedText = JSON.stringify(edited);
T('index.refresh incremental, one story edited', () => PI.buildUpdate({ dbText: editedText, prevState: state, prevList: list }));
T('hot.parse list row', () => JSON.parse(listText));
const L = JSON.parse(listText).articles;
T('hot.render home (list memoised)', () => renderLuxe('/', new URLSearchParams(), { articles: L, cacheList: true }));
T('hot.render home (first use of a new list)', () => renderLuxe('/', new URLSearchParams(), { articles: JSON.parse(listText).articles, cacheList: true }), 3);
T('hot.render /all-news', () => renderLuxe('/all-news', new URLSearchParams(), { articles: L, cacheList: true }));
T('hot.render /category/incidents', () => renderLuxe('/category/incidents', new URLSearchParams(), { articles: L, cacheList: true }));
console.log(JSON.stringify(out, null, 1));
