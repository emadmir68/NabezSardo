// One-off D1 headline cleanup. Reads article titles exported from D1, writes a before/after CSV,
// and (apply mode) a single compare-and-swap UPDATE per batch that only touches `title` fields.
// Usage: node scripts/headline-cleanup-d1.mjs <export.json> <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { cleanHeadline } = require('./headline-clean.cjs');

const [, , exportFile, outDir = 'headline-cleanup-out'] = process.argv;
const text = fs.readFileSync(exportFile, 'utf8');
// Wrangler may print progress lines before the JSON payload.
const start = text.search(/^\s*[\[{]/m);
const raw = JSON.parse(start >= 0 ? text.slice(start) : text);
const rows = (Array.isArray(raw) ? raw[0]?.results : raw.results) || [];
if (!rows.length) throw new Error('No article rows in export');
fs.mkdirSync(outDir, { recursive: true });

const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const csvCell = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
const existing = new Set(rows.map(r => String(r.title || '')));
const changes = [];
const csv = ['index,id,status,changed,skipped_reason,before,after'];
for (const r of rows) {
  const before = String(r.title ?? '');
  if (!before || typeof r.title !== 'string') continue;
  const after = cleanHeadline(before);
  let skip = '';
  if (after !== before && existing.has(after)) skip = 'would-duplicate-existing-title';
  const changed = after !== before && !skip;
  csv.push([r.idx, r.id, r.status, changed ? 'yes' : 'no', skip, before, after].map(csvCell).join(','));
  if (changed) changes.push({ idx: Number(r.idx), id: String(r.id), before, after });
}
fs.writeFileSync(path.join(outDir, 'headline-cleanup.csv'), '\ufeff' + csv.join('\n') + '\n');

// Batches keep every statement well below D1's 100 KB statement limit.
const statements = [];
let batch = [];
const flush = () => {
  if (!batch.length) return;
  const sets = batch.map(c => `'$.articles[${c.idx}].title', ${q(c.after)}`).join(',\n  ');
  const guards = batch.map(c => `json_extract(value,'$.articles[${c.idx}].id')=${q(c.id)} AND json_extract(value,'$.articles[${c.idx}].title')=${q(c.before)}`).join('\n  AND ');
  statements.push(`UPDATE app_state SET value=json_set(value,\n  ${sets}), updated_at=datetime('now')\nWHERE key='db'\n  AND ${guards};`);
  batch = [];
};
for (const c of changes) {
  batch.push(c);
  if (batch.length >= 40) flush();
}
flush();
fs.writeFileSync(path.join(outDir, 'apply.sql'), statements.join('\n\n') + '\n');
statements.forEach((st, i) => fs.writeFileSync(path.join(outDir, `apply-${String(i + 1).padStart(2, '0')}.sql`), st + '\n'));
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ articles: rows.length, changed: changes.length, statements: statements.length, maxStatementBytes: Math.max(0, ...statements.map(s => Buffer.byteLength(s))) }, null, 2));
console.log(`articles=${rows.length} changed=${changes.length} statements=${statements.length}`);
