// D1 read budget (Workers Free: 5,000,000 rows read and 100,000 rows written per day, reset at 00:00 UTC).
//
// D1 counts every row a statement SCANS, not the rows it returns, and that includes the elements a json_each()
// walks (measured with workerd: one json_each over 1,500 articles = 1,501 rows read). This module
//   1. wraps the D1 binding so every statement's meta.rows_read / rows_written is added to an isolate counter,
//      which the Worker logs per cron / queue invocation ("d1-budget" lines) for the daily estimate;
//   2. recognises the daily-limit error so readers get the last cached copy instead of a 503;
//   3. keeps small derived counters keyed by the editorial document's cheap stamp (updated_at + length, one row
//      read), so the json_each passes over every article run only when the document actually changed.

export const D1_LIMIT_RE = /exceeded D1's free tier daily row (?:read|write) limit/i;
export function isD1LimitError(err) {
  return D1_LIMIT_RE.test(String(err?.message || err || '')) || D1_LIMIT_RE.test(String(err?.cause?.message || ''));
}

export const LIMIT_REPROBE_MS = 5 * 60 * 1000;
export const readBudget = { queries: 0, rowsRead: 0, rowsWritten: 0, errors: 0, limitErrors: 0, limitedUntil: 0 };
export function resetReadBudget() {
  Object.assign(readBudget, { queries: 0, rowsRead: 0, rowsWritten: 0, errors: 0, limitErrors: 0, limitedUntil: 0 });
}
function nextUtcMidnight(now = Date.now()) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
/** True while a daily-limit error was seen and the UTC day has not rolled over. */
export function d1Limited(now = Date.now()) {
  return readBudget.limitedUntil > now;
}
export function noteD1Error(err, now = Date.now()) {
  readBudget.errors++;
  if (isD1LimitError(err)) {
    readBudget.limitErrors++;
    // Re-probe D1 every 5 minutes (an upgrade to Workers Paid lifts the limit within minutes), never past the reset.
    readBudget.limitedUntil = Math.min(nextUtcMidnight(now), now + LIMIT_REPROBE_MS);
  }
}
function add(meta) {
  readBudget.queries++;
  if (!meta) return;
  readBudget.rowsRead += Number(meta.rows_read || 0);
  readBudget.rowsWritten += Number(meta.rows_written || 0);
}
export function budgetMark() {
  return { at: Date.now(), queries: readBudget.queries, rowsRead: readBudget.rowsRead, rowsWritten: readBudget.rowsWritten };
}
/** Usage since a mark. Isolates can run invocations side by side, so a delta is an estimate, not an invoice. */
export function budgetSince(mark) {
  return {
    queries: readBudget.queries - mark.queries,
    rowsRead: readBudget.rowsRead - mark.rowsRead,
    rowsWritten: readBudget.rowsWritten - mark.rowsWritten,
    ms: Date.now() - mark.at
  };
}

/**
 * A D1-compatible object that forwards to `DB` and counts usage. first() runs all() underneath so the statement's
 * meta (rows_read) is visible; D1's own first() runs the same statement and drops the other rows, so the rows read
 * are identical. Errors are recorded (daily-limit detection) and rethrown unchanged.
 */
export function countingD1(DB) {
  if (!DB || DB.__counting) return DB;
  const wrap = (stmt) => ({
    __raw: stmt,
    bind: (...args) => wrap(stmt.bind(...args)),
    async first(column) {
      let out;
      try { out = await stmt.all(); } catch (err) { noteD1Error(err); throw err; }
      add(out?.meta);
      const row = (out?.results || [])[0];
      if (row === undefined) return null;
      return column === undefined ? row : (row[column] ?? null);
    },
    async all() {
      let out;
      try { out = await stmt.all(); } catch (err) { noteD1Error(err); throw err; }
      add(out?.meta);
      return out;
    },
    async run() {
      let out;
      try { out = await stmt.run(); } catch (err) { noteD1Error(err); throw err; }
      add(out?.meta);
      return out;
    },
    async raw(opts) {
      try { const r = await stmt.raw(opts); readBudget.queries++; return r; } catch (err) { noteD1Error(err); throw err; }
    }
  });
  return {
    __counting: true,
    prepare: (sql) => wrap(DB.prepare(sql)),
    async batch(list) {
      let out;
      try { out = await DB.batch(list.map(s => (s && s.__raw) || s)); } catch (err) { noteD1Error(err); throw err; }
      for (const r of out || []) add(r?.meta);
      return out;
    },
    async exec(sql) {
      try { const r = await DB.exec(sql); readBudget.queries++; return r; } catch (err) { noteD1Error(err); throw err; }
    },
    withSession: DB.withSession ? (...a) => DB.withSession(...a) : undefined,
    dump: DB.dump ? (...a) => DB.dump(...a) : undefined
  };
}

/* ---------- cheap document stamp + derived counters ---------- */
// One row read: every writer of the 'db' row sets updated_at=datetime('now') (publishing commits, the lean intake
// compare-and-swap, the legacy scan save, putState), and almost every change also changes its length.
export const DOC_STAMP_SQL = "SELECT updated_at AS at, length(value) AS len FROM app_state WHERE key='db'";
export function stampOf(row) {
  return row ? String(row.at || '') + '|' + String(row.len || 0) : '';
}

// One json_each pass over the articles (instead of one per question). Scheduled stories with an unparsable date
// count as due, exactly like the former COALESCE(julianday(...)<=julianday('now'),1).
export const DOC_STATS_SQL =
  "SELECT updated_at AS at, length(value) AS len, (SELECT json_object(" +
  "'scheduled',COALESCE(SUM(sched),0),'scheduledUndated',COALESCE(SUM(CASE WHEN sched=1 AND jd IS NULL THEN 1 ELSE 0 END),0)," +
  "'scheduledMinJd',MIN(CASE WHEN sched=1 THEN jd END),'distribution',COALESCE(SUM(dist),0),'opinion',COALESCE(SUM(opinion),0)) FROM (SELECT" +
  " CASE WHEN json_extract(j.value,'$.status')='scheduled' AND COALESCE(json_extract(j.value,'$.scheduledAt'),'')<>'' THEN 1 ELSE 0 END AS sched," +
  " julianday(json_extract(j.value,'$.scheduledAt')) AS jd," +
  " CASE WHEN COALESCE(json_extract(j.value,'$.distributionRequest'),'') NOT IN ('',0) AND json_extract(j.value,'$.distributionCompletedRequest') IS NOT json_extract(j.value,'$.distributionRequest') THEN 1 ELSE 0 END AS dist," +
  " CASE WHEN json_extract(j.value,'$.status')='published' AND json_extract(j.value,'$.categoryId')='opinion' AND COALESCE(json_extract(j.value,'$.socialWordingVersion'),0)<2 THEN 1 ELSE 0 END AS opinion" +
  " FROM json_each(app_state.value,'$.articles') j)) AS agg FROM app_state WHERE key='db'";

export const DOC_STATS_KEY = 'ops:v1:docstats';
export const DOC_STATS_MAX_AGE_MS = 30 * 60 * 1000;
const jdToMs = jd => (jd === null || jd === undefined || !Number.isFinite(Number(jd))) ? null : Math.round((Number(jd) - 2440587.5) * 86400000);

/** Pure: is a scheduled story due now, from cached stats. */
export function scheduledDueFrom(stats, now = Date.now()) {
  if (!stats || !Number(stats.scheduled)) return false;
  if (Number(stats.scheduledUndated) > 0) return true;
  return stats.scheduledMinMs !== null && stats.scheduledMinMs !== undefined && Number(stats.scheduledMinMs) <= now;
}

/**
 * Article counters for the maintenance precheck and slot work, recomputed (one json_each pass) only when the
 * document stamp changed or the cached copy is older than 30 minutes. `stamp` is the caller's fresh cheap stamp.
 * Returns {scheduled, scheduledUndated, scheduledMinMs, distribution, opinion, stamp, at, cached}.
 */
export async function docStats(DB, stamp, { now = Date.now(), maxAgeMs = DOC_STATS_MAX_AGE_MS } = {}) {
  let prev = null;
  try {
    const row = await DB.prepare('SELECT value FROM app_state WHERE key=?').bind(DOC_STATS_KEY).first();
    prev = row ? JSON.parse(row.value) : null;
  } catch { prev = null; }
  if (prev && stamp && prev.stamp === stamp && now - Number(prev.at || 0) < maxAgeMs) return { ...prev, cached: true };
  const row = await DB.prepare(DOC_STATS_SQL).first();
  if (!row) return null;
  let r = {};
  try { r = JSON.parse(row.agg || '{}') || {}; } catch { r = {}; }
  const stats = {
    stamp: stampOf(row), at: now,
    scheduled: Number(r.scheduled || 0), scheduledUndated: Number(r.scheduledUndated || 0), scheduledMinMs: jdToMs(r.scheduledMinJd),
    distribution: Number(r.distribution || 0), opinion: Number(r.opinion || 0),
    signal: prev && prev.stamp === stampOf(row) ? prev.signal : undefined
  };
  await DB.prepare("INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
    .bind(DOC_STATS_KEY, JSON.stringify(stats)).run().catch(() => {});
  return { ...stats, cached: false };
}

/** Remember the auto-publish signal's candidate count for this stamp (0 lets later ticks skip its json_each). */
export async function rememberSignal(DB, stats, auto) {
  if (!stats || !stats.stamp) return;
  const next = { ...stats, signal: { stamp: stats.stamp, auto: Number(auto || 0) } };
  delete next.cached;
  await DB.prepare("INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
    .bind(DOC_STATS_KEY, JSON.stringify(next)).run().catch(() => {});
}
/** True when the cached signal proves there is no approved candidate for this unchanged document. */
export function signalKnownEmpty(stats) {
  return !!(stats && stats.signal && stats.signal.stamp === stats.stamp && Number(stats.signal.auto) === 0);
}

/* ---------- cron cadence ---------- */
// Cron runs every 5 minutes (wrangler.jsonc). Slot work rotates per cron tick, so each slot still comes round
// (every 25 minutes) instead of the same slot firing on every tick.
export const CRON_CADENCE_MINUTES = 5;
export function slotIndex(now = Date.now(), cadenceMinutes = CRON_CADENCE_MINUTES) {
  const step = Math.max(1, Number(cadenceMinutes) || CRON_CADENCE_MINUTES) * 60000;
  return Math.floor(now / step) % 5;
}
