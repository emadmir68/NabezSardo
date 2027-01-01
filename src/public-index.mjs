// Derived public index (free-plan CPU budget).
//
// The editorial source of truth stays the single JSON document in app_state key 'db'. Building the public
// article list from it (parse, dedupe, category inference, publication policy, presentation mapping) costs
// 100-200 ms of CPU, ten to twenty times the Workers Free per-request limit. This module keeps small,
// rebuildable rows next to it, written only by the scheduled refresh, so a reader request reads one small row
// instead of the 1.5 MB document:
//
//   pub:v1:meta        {format, ready, complete, listHash, builtAt, count}
//   pub:v1:list        every public story as a card summary (+ a 240-character body clip), newest first,
//                      plus the key -> id map for compact/legacy story URLs
//   pub:v1:summary     the exact /api/gemini/articles?summary=1 body
//   pub:v1:a:<id>      one public story, the exact mapped article (with "_s", its normalised search text)
//   pub:v1:gone        ids and slugs of stories that exist but are not public (410 instead of 404)
//   pub:v1:followups   the exact /api/gemini/followups body
//   pub:v1:config      the exact /api/gemini/config body
//   pub:v1:state       refresh bookkeeping (per-story signatures)
//
// Every row is derived. Deleting all pub:v1:* rows is safe: the next refresh rebuilds them, and until a build
// is ready the Worker uses the original full-document path. Nothing here ever writes the 'db' row.
import store from '../lib/store.js';
import geminiBridge from '../lib/gemini-bridge.js';
import { withArt, artName } from './editorial-generator.mjs';
import { searchTextOf } from './luxe/render.mjs';

export const INDEX_FORMAT = 'pub1';
export const KEYS = {
  meta: 'pub:v1:meta',
  state: 'pub:v1:state',
  list: 'pub:v1:list',
  summary: 'pub:v1:summary',
  gone: 'pub:v1:gone',
  followups: 'pub:v1:followups',
  config: 'pub:v1:config',
  attempt: 'pub:v1:attempt',
  articlePrefix: 'pub:v1:a:',
  article: id => 'pub:v1:a:' + id
};
export const DEFAULT_CHUNK = 24;
const MIN_CHUNK = 4, MAX_CHUNK = 48;
const BODY_CLIP = 240; // enough for the home page "substantial story" test (deck + body >= 220 characters)
const SKIP_INFER = new Set(['short-news', 'opinion', 'video']);

/* ---------- small pure helpers ---------- */
export function fnv(str) {
  const s = String(str || '');
  let a = 0x811c9dc5 >>> 0, b = 0x9e3779b9 >>> 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}
function legacyCode(value = '') {
  const input = String(value || '').trim();
  let a = 0x811c9dc5 >>> 0, b = 0x9e3779b9 >>> 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    a = Math.imul((a ^ c) >>> 0, 0x01000193) >>> 0;
    b = Math.imul((b ^ (c + ((i + 1) * 131))) >>> 0, 0x85ebca6b) >>> 0;
  }
  return (a.toString(36).padStart(7, '0') + b.toString(36).padStart(7, '0')).slice(0, 12);
}
// Same three story codes the Worker accepts in /news/<code> (current, previous base64url, legacy hash).
export function shortCode(value = '') {
  const hex = String(value || '').trim().replace(/-/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(hex)) return BigInt('0x' + hex).toString(36).padStart(25, '0');
  return legacyCode(value);
}
function previousCode(value = '') {
  const hex = String(value || '').trim().replace(/-/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(hex)) {
    let bin = '';
    for (let i = 0; i < 32; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return legacyCode(value);
}
export function storyKeys(id, slug) {
  const out = new Set();
  const sid = String(id || '');
  if (sid) {
    out.add(sid);
    out.add(shortCode(sid));
    out.add(previousCode(sid));
    out.add(legacyCode(sid));
    const compact = geminiBridge.compactStoryCode(sid);
    if (compact) out.add(String(compact));
  }
  if (slug) out.add(String(slug));
  out.delete('');
  return [...out];
}
function publishedTime(a) { return new Date(a.publishedAt || a.createdAt); }
function bodyClip(full) {
  const joined = Array.isArray(full.body?.fa) ? full.body.fa.join(' ') : '';
  return joined.length > BODY_CLIP ? joined.slice(0, BODY_CLIP) : joined;
}
// A card for list pages: the full story minus its body (a short clip keeps the home page's
// "substantial story" test identical).
function listCard(full) { return { ...full, body: { fa: [bodyClip(full)], en: [] } }; }
function stripPrivate(item) {
  const out = {};
  for (const k of Object.keys(item)) if (k[0] !== '_') out[k] = item[k];
  return out;
}

/* ---------- the refresh (scheduled; pure, no I/O) ---------- */
/**
 * Computes the next derived rows from the editorial document.
 * Only stories whose source JSON changed since the last refresh are processed (at most `chunk` per call);
 * the rest reuse the previous summary. Returns the rows to write and the keys to delete.
 */
export function buildUpdate({ dbText, prevState = null, prevList = null, artNames = new Set(), viewCounts = new Map(), turnstileKey = '', chunk = DEFAULT_CHUNK, now = Date.now() }) {
  let db;
  try { db = JSON.parse(dbText || 'null'); } catch { db = null; }
  if (!db || !Array.isArray(db.articles)) return { ok: false, reason: 'missing-newsroom-state' };
  const sameFormat = prevState && prevState.format === INDEX_FORMAT;
  const prevItems = sameFormat && prevState.items ? prevState.items : {};
  const prevHashes = sameFormat && prevState.hashes ? prevState.hashes : {};
  const prevSummaries = new Map((prevList && prevList.format === INDEX_FORMAT && Array.isArray(prevList.articles) ? prevList.articles : []).map(a => [String(a.id), a]));
  // Same order and duplicate rule as store.dedupePublishedArticles (first wins); a story's identity keys are
  // reused from the last run while its source JSON is unchanged.
  const articles = [];
  const sigs = new Map();
  {
    const seenIds = new Set(), seenSlugs = new Set(), seenFp = new Set(), seenStory = new Set();
    for (const a of db.articles) {
      if (!a || typeof a !== 'object') { articles.push(a); continue; }
      const articleId = String(a.id || '').trim();
      const published = a.status === 'published';
      let slug = '', fp = '', storyKey = '';
      if (published) {
        const sig = fnv(JSON.stringify(a));
        sigs.set(a, sig);
        const prev = prevItems[String(a.id || '')];
        if (prev && prev.s === sig && Array.isArray(prev.d)) [slug, fp, storyKey] = prev.d;
        else { [slug, fp, storyKey] = store.dedupeIdentity(a); if (storyKey) storyKey = 'h' + fnv(storyKey) + storyKey.length; }
      }
      if ((articleId && seenIds.has(articleId)) || (slug && seenSlugs.has(slug)) || (fp && seenFp.has(fp)) || (storyKey && seenStory.has(storyKey))) continue;
      articles.push(a);
      if (articleId) seenIds.add(articleId);
      if (slug) seenSlugs.add(slug);
      if (fp) seenFp.add(fp);
      if (storyKey) seenStory.add(storyKey);
      if (published) a.__d = [slug, fp, storyKey];
    }
  }
  const items = {}, writes = [], deletes = [], visible = [], gone = { ids: [], slugs: [] };
  let processed = 0, pending = 0, reused = 0;
  for (const a of articles) {
    if (!a || typeof a !== 'object') continue;
    const id = String(a.id || '');
    if (!id) continue;
    if (a.status !== 'published') { gone.ids.push(id); if (a.slug) gone.slugs.push(String(a.slug)); continue; }
    const sig = sigs.get(a);
    const ident = a.__d;
    delete a.__d;
    const prev = prevItems[id];
    const prevSummary = prevSummaries.get(id);
    const artOk = !prev || !prev.art || artNames.has(prev.art) === !!prev.ha;
    if (prev && prev.s === sig && artOk && (!prev.v || prevSummary)) {
      items[id] = prev.d ? prev : { ...prev, d: ident };
      reused++;
      if (prev.v) visible.push({ t: publishedTime(a), summary: prevSummary, keys: prev.k });
      else { gone.ids.push(id); if (a.slug) gone.slugs.push(String(a.slug)); }
      continue;
    }
    if (processed >= chunk) {
      // Over this run's budget: keep the previous version (if any) and finish on the next run.
      pending++;
      if (prev) {
        items[id] = { ...prev, s: '', d: undefined };
        if (prev.v && prevSummary) visible.push({ t: publishedTime(a), summary: prevSummary, keys: prev.k });
        else { gone.ids.push(id); if (a.slug) gone.slugs.push(String(a.slug)); }
      }
      continue;
    }
    processed++;
    if (!SKIP_INFER.has(String(a.categoryId || ''))) {
      const inferred = store.inferEditorialCategory(a);
      if (inferred) a.categoryId = inferred;
    }
    if (!store.publiclyVisibleArticle(a)) {
      items[id] = { s: sig, v: 0, d: ident };
      if (prev && prev.v) deletes.push(KEYS.article(id));
      gone.ids.push(id); if (a.slug) gone.slugs.push(String(a.slug));
      continue;
    }
    const rawViews = Number(a.views || 0);
    const full = geminiBridge.mapArticle(a, { summary: false });
    const art = artName(full) || '';
    withArt(full, artNames);
    const rowValue = JSON.stringify({ ...full, _s: searchTextOf(full) });
    const h = fnv(rowValue);
    if (!prev || prev.h !== h) writes.push({ key: KEYS.article(id), value: rowValue });
    const keys = storyKeys(id, full.slug);
    const summary = { ...listCard(full), _v0: rawViews };
    items[id] = { s: sig, v: 1, h, art, ha: art ? artNames.has(art) : false, k: keys, d: ident };
    visible.push({ t: publishedTime(a), summary, keys });
  }
  // Stories that were public and are now gone from the document entirely.
  for (const [id, prev] of Object.entries(prevItems)) if (prev && prev.v && !items[id]) deletes.push(KEYS.article(id));

  // Same ordering as store.published().
  visible.sort((x, y) => y.t - x.t);
  const keyMap = {};
  const list = [];
  for (const { summary, keys } of visible) {
    const id = String(summary.id);
    const views = Math.max(0, Number(summary._v0 || 0) + Number(viewCounts.get(id) || 0)) || 0;
    list.push({ ...summary, views });
    for (const k of keys || []) if (!(k in keyMap)) keyMap[k] = id;
  }
  // The list and API rows change only when a story, the order or a view count changes: compare a short
  // signature instead of re-serialising ~1 MB of JSON on every run.
  const listSig = fnv(list.map(a => items[String(a.id)].s + ':' + a.views).join(','));
  const listUnchanged = processed === 0 && deletes.length === 0 && sameFormat && prevState.listSig === listSig && prevHashes[KEYS.list] && prevHashes[KEYS.summary];
  const followups = [...(Array.isArray(db.followups) ? db.followups : [])].sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  const rows = {
    [KEYS.gone]: JSON.stringify(gone),
    [KEYS.followups]: JSON.stringify({ ok: true, followups }),
    [KEYS.config]: JSON.stringify(geminiBridge.siteConfig(db, turnstileKey))
  };
  const hashes = {};
  let listHash = prevState?.listHash || '';
  if (listUnchanged) {
    hashes[KEYS.list] = prevHashes[KEYS.list];
    hashes[KEYS.summary] = prevHashes[KEYS.summary];
  } else {
    const listCore = JSON.stringify({ format: INDEX_FORMAT, articles: list, keys: keyMap });
    listHash = listSig + fnv(Object.keys(keyMap).join(','));
    rows[KEYS.list] = listCore;
    rows[KEYS.summary] = JSON.stringify({ ok: true, articles: list.map(a => ({ ...stripPrivate(a), body: { fa: [], en: [] } })), source: 'cloudflare-d1' });
  }
  for (const [key, value] of Object.entries(rows)) {
    const h = key === KEYS.list ? listHash : key === KEYS.summary ? 's' + listHash : fnv(value);
    hashes[key] = h;
    if (prevHashes[key] !== h) writes.push({ key, value });
  }
  const complete = pending === 0;
  const ready = complete || !!(sameFormat && prevState.ready);
  const meta = { format: INDEX_FORMAT, ready, complete, listHash, builtAt: new Date(now).toISOString(), count: list.length };
  const state = { format: INDEX_FORMAT, ready, items, hashes, listSig, listHash, builtAt: meta.builtAt };
  return { ok: true, writes, deletes, meta, state, stats: { stories: articles.length, public: list.length, processed, reused, pending, writes: writes.length, deletes: deletes.length } };
}

/* ---------- D1 glue (Worker side) ---------- */
async function readRows(DB, keys) {
  const marks = keys.map(() => '?').join(',');
  const { results } = await DB.prepare('SELECT key,value FROM app_state WHERE key IN (' + marks + ')').bind(...keys).all();
  const out = {};
  for (const r of results || []) out[r.key] = r.value;
  return out;
}
function parse(text, fallback = null) { try { return JSON.parse(text); } catch { return fallback; } }
function upserts(DB, rows) {
  // One statement per 40 rows (D1 allows 100 bound parameters per statement).
  const out = [];
  for (let i = 0; i < rows.length; i += 40) {
    const part = rows.slice(i, i + 40);
    out.push(DB.prepare('INSERT INTO app_state(key,value,updated_at) VALUES ' + part.map(() => "(?,?,datetime('now'))").join(',') +
      ' ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').bind(...part.flatMap(r => [r.key, r.value])));
  }
  return out;
}

/**
 * Scheduled refresh. Cheap when nothing changed: the meta/attempt rows plus ONE row for the document's stamp
 * (updated_at + length). Only when that stamp moved does it compute the public stamp (a json_each over the
 * articles, which D1 bills per element) to tell a newsroom-only write from a public change. When the public
 * document changed it processes only changed stories, at most `chunk` per run, and writes everything in one
 * atomic D1 batch. A run that dies before its batch (CPU limit) leaves an attempt marker; the next run halves
 * its chunk. View counts and the time-dependent config are refreshed by the full pass at least every 10 minutes.
 */
export const FULL_PASS_MS = 600000;
const DOC_CHEAP_SQL = "SELECT updated_at AS at, length(value) AS len FROM app_state WHERE key='db'";
const DOC_PUBLIC_SQL = "SELECT length(json_remove(value,'$.newsMonitor')) AS len, (SELECT COUNT(*) || ':' || COALESCE(MAX(json_extract(j.value,'$.updatedAt')),'') || ':' || COALESCE(MAX(json_extract(j.value,'$.publishedAt')),'') FROM json_each(app_state.value,'$.articles') j) AS at FROM app_state WHERE key='db'";
export async function refreshPublicIndex({ DB, artNames, turnstileKey = '', force = false, now = Date.now() }) {
  const pre = await readRows(DB, [KEYS.meta, KEYS.attempt]);
  const meta = parse(pre[KEYS.meta], null);
  const attempt = parse(pre[KEYS.attempt], null);
  // The newsroom monitor writes its own state (sources, queue, logs) into the same document; that never changes
  // public output, so the public stamp covers everything except newsMonitor, plus the newest article edit time.
  const cheap = await DB.prepare(DOC_CHEAP_SQL).first();
  if (!cheap) return { ok: false, reason: 'missing-newsroom-state' };
  const cheapStamp = String(cheap.at) + '|' + String(cheap.len);
  let dbStamp;
  if (meta && meta.cheapStamp === cheapStamp && meta.dbStamp) dbStamp = meta.dbStamp;
  else {
    const stamp = await DB.prepare(DOC_PUBLIC_SQL).first();
    if (!stamp) return { ok: false, reason: 'missing-newsroom-state' };
    dbStamp = String(stamp.len) + '|' + String(stamp.at);
  }
  const age = meta ? now - Date.parse(meta.builtAt || 0) : Infinity;
  const unchanged = meta && meta.format === INDEX_FORMAT && meta.complete && meta.dbStamp === dbStamp && age < FULL_PASS_MS;
  if (unchanged && !force && !attempt) {
    // A newsroom-only write: remember its cheap stamp so the next tick skips the json_each (one small write).
    if (meta.cheapStamp !== cheapStamp) {
      const nextMeta = { ...meta, cheapStamp };
      await DB.prepare("INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
        .bind(KEYS.meta, JSON.stringify(nextMeta)).run();
      return { ok: true, skipped: true, meta: nextMeta };
    }
    return { ok: true, skipped: true, meta };
  }
  let chunk = DEFAULT_CHUNK;
  if (attempt && Number(attempt.chunk)) chunk = Math.max(MIN_CHUNK, Math.floor(Number(attempt.chunk) / 2));
  else if (meta && Number(meta.chunk)) chunk = Math.min(MAX_CHUNK, Math.max(MIN_CHUNK, Number(meta.chunk)));
  const [rows, dbRow, viewRows, names] = await Promise.all([
    readRows(DB, [KEYS.state, KEYS.list]),
    DB.prepare("SELECT value FROM app_state WHERE key='db'").first(),
    DB.prepare('SELECT article_id,views FROM article_view_counts').all().catch(() => ({ results: [] })),
    typeof artNames === 'function' ? Promise.resolve(artNames()) : Promise.resolve(artNames || new Set())
  ]);
  const prevState = parse(rows[KEYS.state], null);
  // Mark the attempt before the CPU-heavy part when this is a (re)build, so a run killed mid-way shrinks the next one.
  const rebuilding = !prevState || prevState.format !== INDEX_FORMAT || !meta || !meta.complete;
  if (rebuilding) await DB.prepare("INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
    .bind(KEYS.attempt, JSON.stringify({ chunk, at: new Date(now).toISOString() })).run();
  const counts = new Map((viewRows.results || []).map(r => [String(r.article_id), Number(r.views || 0)]));
  const out = buildUpdate({ dbText: dbRow?.value, prevState, prevList: parse(rows[KEYS.list], null), artNames: names, viewCounts: counts, turnstileKey, chunk, now });
  if (!out.ok) return out;
  const nextMeta = { ...out.meta, dbStamp: out.meta.complete ? dbStamp : '', cheapStamp: out.meta.complete ? cheapStamp : '', chunk: out.stats.pending ? chunk : Math.min(MAX_CHUNK, chunk + 8) };
  const statements = upserts(DB, [...out.writes, { key: KEYS.state, value: JSON.stringify(out.state) }, { key: KEYS.meta, value: JSON.stringify(nextMeta) }]);
  if (out.deletes.length) statements.push(DB.prepare('DELETE FROM app_state WHERE key IN (' + out.deletes.map(() => '?').join(',') + ')').bind(...out.deletes));
  statements.push(DB.prepare('DELETE FROM app_state WHERE key=?').bind(KEYS.attempt));
  await DB.batch(statements);
  return { ok: true, meta: nextMeta, stats: out.stats };
}

/* ---------- reader side (hot path) ---------- */
const MEMO_TTL_MS = 20000;
let memo = { at: 0, index: null, promise: null };
export function resetPublicIndexMemo() { memo = { at: 0, index: null, promise: null }; }
/** The last index this isolate loaded, however old (used only to vet stale copies while D1 refuses queries). */
export function lastPublicIndex() { return memo.index; }

// A healthy refresh rewrites the meta row at least every 10 minutes. An index older than this is treated as
// missing (readers fall back to the full-document path) so a refresh that keeps failing can never freeze the
// public site on old news.
export const MAX_INDEX_AGE_MS = 30 * 60 * 1000;
/** Returns {meta, articles, byKey} when a ready index exists, else null (callers use the full-document path). */
export async function loadPublicIndex(DB, { now = Date.now(), maxAgeMs = MAX_INDEX_AGE_MS } = {}) {
  if (memo.index && now - memo.at < MEMO_TTL_MS) return memo.index;
  if (memo.promise) return memo.promise;
  memo.promise = (async () => {
    try {
      const metaRow = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(KEYS.meta).first();
      const meta = parse(metaRow?.value, null);
      const stale = !(now - Date.parse(meta?.builtAt || 0) < maxAgeMs);
      if (!meta || meta.format !== INDEX_FORMAT || !meta.ready || stale) {
        if (meta && stale) console.error('public-index-stale', meta.builtAt);
        memo = { at: now, index: null, promise: null }; return null;
      }
      if (memo.index && memo.index.meta.listHash === meta.listHash) { memo = { at: now, index: { ...memo.index, meta }, promise: null }; return memo.index; }
      const listRow = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(KEYS.list).first();
      const list = parse(listRow?.value, null);
      if (!list || list.format !== INDEX_FORMAT || !Array.isArray(list.articles)) { memo = { at: now, index: null, promise: null }; return null; }
      const byKey = new Map(Object.entries(list.keys || {}));
      const byId = new Map(list.articles.map(a => [String(a.id), a]));
      const index = { meta, articles: list.articles, byKey, byId };
      memo = { at: now, index, promise: null };
      return index;
    } catch (err) {
      memo = { at: 0, index: memo.index, promise: null };
      throw err;
    }
  })();
  return memo.promise;
}

/** One public story as mapped for the site and API (views from the current list). */
export async function loadPublicArticle(DB, index, key) {
  const id = index.byKey.get(String(key));
  if (!id) return null;
  const row = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(KEYS.article(id)).first();
  const a = parse(row?.value, null);
  if (!a) return null;
  delete a._s;
  const card = index.byId.get(id);
  if (card) a.views = card.views;
  return a;
}

/** 410 (exists, not public) or 404 for a story key that is not in the public index. */
export async function storyGoneStatus(DB, key) {
  const row = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(KEYS.gone).first();
  const gone = parse(row?.value, null);
  if (!gone) return 404;
  const k = String(key || '');
  if (gone.slugs.includes(k) || gone.ids.includes(k)) return 410;
  for (const id of gone.ids) if (shortCode(id) === k) return 410;
  return 404;
}

// Story rows by primary-key range. SQLite's LIKE is case-insensitive, so `key LIKE 'pub:v1:a:%'` cannot use the
// key index and D1 bills a scan of every app_state row; this range reads only the story rows.
export const STORY_RANGE = "key >= 'pub:v1:a:' AND key < 'pub:v1:a;'";
/** Ids of public stories whose search text contains the normalised query (the match runs inside D1). */
export async function searchPublicIds(DB, normalizedQuery) {
  const q = String(normalizedQuery || '');
  if (!q) return new Set();
  const { results } = await DB.prepare("SELECT substr(key, ?) AS id FROM app_state WHERE " + STORY_RANGE + " AND instr(json_extract(value,'$._s'), ?) > 0")
    .bind(KEYS.articlePrefix.length + 1, q).all();
  return new Set((results || []).map(r => String(r.id)));
}

/** The exact /api/gemini/articles body (full stories), assembled inside D1 without parsing the stories here. */
export async function fullArticlesJson(DB, index) {
  // Views come from the current list (stories rows keep their build-time count); D1 patches them in.
  const views = {};
  for (const a of index.articles) views[String(a.id)] = Number(a.views || 0);
  const { results } = await DB.prepare("SELECT substr(key, ?1) AS id, json_set(json_remove(value,'$._s'),'$.views',COALESCE(json_extract(?2,'$.\"'||substr(key, ?1)||'\"'),json_extract(value,'$.views'))) AS v FROM app_state WHERE " + STORY_RANGE)
    .bind(KEYS.articlePrefix.length + 1, JSON.stringify(views)).all();
  const byId = new Map((results || []).map(r => [String(r.id), r.v]));
  const parts = [];
  for (const a of index.articles) { const v = byId.get(String(a.id)); if (v) parts.push(v); }
  return '{"ok":true,"articles":[' + parts.join(',') + '],"source":"cloudflare-d1"}';
}

export async function readDerivedRow(DB, key) {
  const row = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(key).first();
  return typeof row?.value === 'string' ? row.value : null;
}
