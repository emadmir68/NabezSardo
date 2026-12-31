// Free-plan intake step (Workers Free stops a queue delivery at ~50 ms CPU; the editorial document is ~1.6 MB).
//
// One call scans ONE due news source with the unchanged rules of lib/news-monitor.js (run() in lean mode) on a
// compact copy of the monitor state that D1 assembles with json_extract/json_each on its own side, then writes
// the result back with a single compare-and-swap UPDATE built from json_set. The Worker never parses or
// stringifies the whole document here.
//
// Rules preserved because they run inside newsMonitor.run(): no news-type filters, confidence gate (>=70 auto,
// 35-69 editor queue, <35 reject), 6-hour freshness, 160+ chars to auto-publish, headline normalization,
// 72-hour same-event duplicate detection (against every article and queue item), designed-cover flag, region
// rule, seen-URL memory (600), queue cap with pending items preserved, the 100-entry log.

// Queue summaries: pending/published items keep their text (same-event detection compares title, lead and the
// first 2,200 characters of the body); terminal items only need identity fields (URL, fingerprint, title).
export const LEAN_QUEUE_SQL =
  "SELECT json_group_array(json(CASE WHEN json_extract(q.value,'$.status') IN ('pending','published') THEN " +
  "json_set(json_remove(q.value,'$.bodyHtml','$.confidenceNotes','$.imageUrl','$.videoUrl'),'$.body',substr(COALESCE(json_extract(q.value,'$.body'),''),1,2400),'$.bodyHtml',CASE WHEN COALESCE(json_extract(q.value,'$.body'),'')='' THEN substr(COALESCE(json_extract(q.value,'$.bodyHtml'),''),1,6000) ELSE '' END,'$.__i',q.key) " +
  "ELSE json_object('__i',q.key,'id',json_extract(q.value,'$.id'),'status',json_extract(q.value,'$.status'),'url',json_extract(q.value,'$.url'),'fingerprint',json_extract(q.value,'$.fingerprint'),'title',json_extract(q.value,'$.title'),'sourceId',json_extract(q.value,'$.sourceId'),'rejectedAt',json_extract(q.value,'$.rejectedAt')) END)) " +
  "FROM json_each(app_state.value,'$.newsMonitor.queue') q";

// Every article's identity (URL, fingerprint, title, dates) for duplicate detection; lead/body only for stories
// that can still fall inside the 72-hour same-event window of a fresh (<6 h) candidate, or carry no usable date.
const ARTICLE_TIME = "julianday(COALESCE(json_extract(a.value,'$.sourcePublishedAt'),json_extract(a.value,'$.publishedAt'),json_extract(a.value,'$.createdAt')))";
const ARTICLE_RECENT = "(COALESCE(" + ARTICLE_TIME + ",0)=0 OR " + ARTICLE_TIME + ">=julianday('now','-84 hours'))";
export const LEAN_ARTICLES_SQL =
  "SELECT json_group_array(json_object('id',json_extract(a.value,'$.id'),'status',json_extract(a.value,'$.status'),'title',json_extract(a.value,'$.title')," +
  "'sourceUrl',json_extract(a.value,'$.sourceUrl'),'sourceFingerprint',json_extract(a.value,'$.sourceFingerprint'),'sourceId',json_extract(a.value,'$.sourceId')," +
  "'imported',json_extract(a.value,'$.imported'),'monitorTier',json_extract(a.value,'$.monitorTier'),'location',json_extract(a.value,'$.location'),'categoryId',json_extract(a.value,'$.categoryId')," +
  "'publishedAt',json_extract(a.value,'$.publishedAt'),'sourcePublishedAt',json_extract(a.value,'$.sourcePublishedAt'),'createdAt',json_extract(a.value,'$.createdAt')," +
  "'lead',CASE WHEN " + ARTICLE_RECENT + " THEN json_extract(a.value,'$.lead') ELSE '' END," +
  "'body',CASE WHEN " + ARTICLE_RECENT + " THEN substr(COALESCE(json_extract(a.value,'$.body'),''),1,2400) ELSE '' END," +
  "'bodyHtml',CASE WHEN " + ARTICLE_RECENT + " AND COALESCE(json_extract(a.value,'$.body'),'')='' THEN substr(COALESCE(json_extract(a.value,'$.bodyHtml'),''),1,6000) ELSE '' END)) " +
  "FROM json_each(app_state.value,'$.articles') a";

export const LEAN_LOAD_SQL =
  "SELECT updated_at AS at, length(value) AS len," +
  " json_extract(value,'$.newsMonitor.settings') AS settings, json_extract(value,'$.newsMonitor.sources') AS sources," +
  " json_extract(value,'$.newsMonitor.stats') AS stats, json_extract(value,'$.newsMonitor.seenUrls') AS seen," +
  " json_extract(value,'$.newsMonitor.mixCursor') AS mixCursor, json_extract(value,'$.newsMonitor.sourceCycleCursor') AS sourceCycleCursor," +
  " json_extract(value,'$.newsMonitor.monitorRecoveryVersion') AS mrv, json_extract(value,'$.newsMonitor.regionalCadenceVersion') AS rcv," +
  " (SELECT json_group_array(json_extract(c.value,'$.id')) FROM json_each(app_state.value,'$.categories') c) AS categories," +
  " (" + LEAN_QUEUE_SQL + ") AS queue, (" + LEAN_ARTICLES_SQL + ") AS articles" +
  " FROM app_state WHERE key='db'";

const parse = (v, f) => { if (v === null || v === undefined) return f; try { return JSON.parse(v); } catch { return f; } };

export async function loadLeanIntake(DB) {
  const row = await DB.prepare(LEAN_LOAD_SQL).first();
  if (!row) return null;
  return {
    at: row.at, len: row.len,
    db: {
      categories: parse(row.categories, []).filter(Boolean).map(id => ({ id })),
      articles: parse(row.articles, []),
      newsMonitor: {
        monitorRecoveryVersion: row.mrv, regionalCadenceVersion: row.rcv,
        settings: parse(row.settings, null), sources: parse(row.sources, []),
        stats: parse(row.stats, null) || { totalDiscovered: 0, totalAccepted: 0, totalRejected: 0, totalPublished: 0 },
        seenUrls: parse(row.seen, []), queue: parse(row.queue, []), logs: [],
        mixCursor: row.mixCursor, sourceCycleCursor: row.sourceCycleCursor
      }
    }
  };
}

// Pure: what changed in the lean copy after newsMonitor.run(..., lean) -> the values one UPDATE writes.
// Existing queue items are referenced by their array index (__i) and re-read from the live row inside the
// UPDATE, so their full text is never shipped through the Worker; new candidates are written whole.
export function leanIntakeWrites(lite, beforeStatus) {
  const m = lite.db.newsMonitor;
  const order = [], fresh = {}, patches = {};
  let k = 0, queueChanged = false;
  for (const item of m.queue) {
    if (item && Number.isInteger(item.__i)) {
      order.push(item.__i);
      const was = beforeStatus.get(item.__i);
      // The only change a scan makes to an existing item: an expired pending candidate is redacted.
      if (was === 'pending' && item.status === 'rejected') {
        patches[String(item.__i)] = { rejectionReason: item.rejectionReason, rejectionLabel: item.rejectionLabel, rejectedAt: item.rejectedAt, updatedAt: item.updatedAt, title: item.title };
        queueChanged = true;
      }
    } else {
      const key = 'n' + (k++); order.push(key); fresh[key] = item; queueChanged = true;
    }
  }
  if (!queueChanged && order.length !== beforeStatus.size) queueChanged = true;
  return {
    queueChanged, order, fresh, patches,
    sources: m.sources, seenUrls: m.seenUrls, stats: m.stats, logs: m.logs,
    lastRunAt: m.lastRunAt || null, lastSuccessAt: m.lastSuccessAt || null, lastRunResult: m.lastRunResult || null
  };
}

export const LEAN_QUEUE_WRITE =
  "json((SELECT json_group_array(json(v)) FROM (SELECT o.key AS k, CASE" +
  " WHEN n.value IS NOT NULL THEN n.value" +
  " WHEN p.value IS NOT NULL THEN json_set(q.value,'$.status','rejected','$.rejectionReason',json_extract(p.value,'$.rejectionReason'),'$.rejectionLabel',json_extract(p.value,'$.rejectionLabel')," +
  "'$.rejectedAt',COALESCE(json_extract(q.value,'$.rejectedAt'),json_extract(p.value,'$.rejectedAt')),'$.articleId',json('null'),'$.publishedByMonitorAt',json('null'),'$.redacted',json('true')," +
  "'$.title',COALESCE(json_extract(p.value,'$.title'),json_extract(q.value,'$.title')),'$.lead','','$.body','','$.bodyHtml','','$.imageUrl','','$.videoUrl','','$.updatedAt',json_extract(p.value,'$.updatedAt'))" +
  " ELSE q.value END AS v" +
  " FROM json_each(?8) o LEFT JOIN json_each(?9) n ON o.type='text' AND n.key=o.value" +
  " LEFT JOIN json_each(?10) p ON o.type='integer' AND p.key=CAST(o.value AS TEXT)" +
  " LEFT JOIN json_each(app_state.value,'$.newsMonitor.queue') q ON o.type='integer' AND q.key=o.value ORDER BY o.key)))";

export function leanUpdateSql(queueChanged) {
  const sets = [
    "'$.newsMonitor.sources',json(?1)", "'$.newsMonitor.seenUrls',json(?2)", "'$.newsMonitor.stats',json(?3)",
    "'$.newsMonitor.lastRunAt',?4", "'$.newsMonitor.lastSuccessAt',COALESCE(?5,json_extract(value,'$.newsMonitor.lastSuccessAt'))",
    "'$.newsMonitor.lastRunResult',json(?6)",
    "'$.newsMonitor.logs',json((SELECT json_group_array(json(v)) FROM (SELECT v FROM (SELECT 0 AS g, key AS k, value AS v FROM json_each(?7) UNION ALL SELECT 1, key, value FROM json_each(app_state.value,'$.newsMonitor.logs')) ORDER BY g,k LIMIT 100)))"
  ];
  if (queueChanged) sets.push("'$.newsMonitor.queue'," + LEAN_QUEUE_WRITE);
  // ?8-?10 are referenced only by the queue expression; keep them bound either way.
  const guard = queueChanged ? '' : " AND ?8 IS NOT NULL AND ?9 IS NOT NULL AND ?10 IS NOT NULL";
  return "UPDATE app_state SET updated_at=datetime('now'), value=json_set(value," + sets.join(',') + ") WHERE key='db' AND updated_at=?11 AND length(value)=?12" + guard;
}

/**
 * One free-plan intake step: scan the single most overdue source and persist the outcome.
 * Returns {ok, committed, reason?, result, summary, queuedAuto}. A lost compare-and-swap (an editor saved at the
 * same moment) writes nothing; the source simply stays due for the next tick.
 */
export async function leanScanStep({ DB, newsMonitor, maxSources = 1, detailBudget = 2 }) {
  const lite = await loadLeanIntake(DB);
  if (!lite || !lite.db.newsMonitor.settings || !Array.isArray(lite.db.newsMonitor.sources)) return { ok: false, reason: 'missing-newsroom-state' };
  const beforeStatus = new Map(lite.db.newsMonitor.queue.filter(x => x && Number.isInteger(x.__i)).map(x => [x.__i, x.status]));
  const result = await newsMonitor.run({ scheduled: true, prepared: lite.db, lean: true, maxSources, detailBudget });
  // Early answers ('disabled', 'not-due', 'already-running') carry a reason and change nothing. A finished scan
  // returns ok:false too when every source failed (ok mirrors lastRunResult.ok); that outcome is persisted.
  if (!result || (result.ok === false && result.reason)) return { ok: false, reason: result?.reason || 'scan-failed', result };
  const w = leanIntakeWrites(lite, beforeStatus);
  const res = await DB.prepare(leanUpdateSql(w.queueChanged)).bind(
    JSON.stringify(w.sources), JSON.stringify(w.seenUrls), JSON.stringify(w.stats), w.lastRunAt,
    result.runOk ? w.lastSuccessAt : null, JSON.stringify(w.lastRunResult), JSON.stringify(w.logs),
    JSON.stringify(w.order), JSON.stringify(w.fresh), JSON.stringify(w.patches), lite.at, lite.len
  ).run();
  const committed = res?.meta?.changes === 1;
  const fresh = Object.values(w.fresh);
  const queuedAuto = fresh.filter(c => c && c.status === 'pending' && c.intakeDecision === 'auto' && !c.manualReviewRequired).length;
  const summary = {
    committed, source: (w.lastRunResult?.activeSources || []).join(','), queued: result.queued || 0, queuedAuto,
    review: fresh.filter(c => c && c.status === 'pending' && c.intakeDecision === 'review').length,
    duplicates: result.duplicates || 0, filtered: result.filtered || 0, stale: result.stale || 0, errors: result.errors || 0,
    expired: Object.keys(w.patches).length
  };
  return { ok: committed, committed, queuedAuto, result, summary };
}

// Is there an approved candidate (decision 'auto', not held for review, still fresh) and hourly capacity left?
// Same inputs as run()'s auto-publish block; the exact selection (mix, Telegram spacing, urgency, final checks)
// stays in newsMonitor.publishDue().
export const LEAN_SIGNAL_SQL =
  "SELECT (SELECT COUNT(*) FROM json_each(app_state.value,'$.articles') a WHERE json_extract(a.value,'$.imported') AND julianday(COALESCE(json_extract(a.value,'$.publishedAt'),json_extract(a.value,'$.createdAt')))>=julianday('now','-1 hours')) AS imported," +
  " (SELECT COUNT(*) FROM json_each(app_state.value,'$.newsMonitor.queue') q WHERE json_extract(q.value,'$.status')='pending' AND json_extract(q.value,'$.intakeDecision')='auto' AND NOT COALESCE(json_extract(q.value,'$.manualReviewRequired'),0) AND julianday(json_extract(q.value,'$.publishedAt'))>=julianday('now',?)) AS auto," +
  " (SELECT MAX(json_extract(q.value,'$.createdAt')) FROM json_each(app_state.value,'$.newsMonitor.queue') q WHERE json_extract(q.value,'$.status')='pending' AND json_extract(q.value,'$.intakeDecision')='auto') AS newest" +
  " FROM app_state WHERE key='db'";
export async function leanAutoPublishSignal(DB, settings) {
  if (!settings || settings.enabled === false || !settings.autoPublish) return null;
  const maxAge = Math.max(1, Math.min(336, Math.round(Number(settings.maxAgeHours) || 6)));
  const row = await DB.prepare(LEAN_SIGNAL_SQL).bind('-' + maxAge + ' hours').first();
  if (!row) return null;
  const cap = Math.max(1, Math.min(2, Math.round(Number(settings.maxPerHour) || 2)));
  const capacity = Math.max(0, cap - Number(row.imported || 0));
  if (!capacity || !Number(row.auto || 0)) return null;
  return { capacity, auto: Number(row.auto), sig: String(row.auto) + '|' + String(row.newest || '') + '|' + String(row.imported || 0) };
}
