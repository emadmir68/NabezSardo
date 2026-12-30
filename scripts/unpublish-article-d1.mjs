// One-off, owner-approved unpublish of a single article in production D1.
// Same effect as the admin editor saving the article with status "draft" (no distribution
// is triggered by published -> draft). Writes are a single guarded json_set UPDATE on one
// article's `status` and `updatedAt`, so concurrent compare-and-swap writers in the Worker
// (which compare the whole stored value) detect the change and merge instead of losing it.
// Usage:
//   node scripts/unpublish-article-d1.mjs locate <wrangler-json> <articleId> <expectedTitlePrefix>
//   node scripts/unpublish-article-d1.mjs sql <idx> <articleId> <isoNow>
import fs from 'node:fs';

const [, , cmd, ...args] = process.argv;
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const rowsOf = file => {
  const text = fs.readFileSync(file, 'utf8');
  const start = text.search(/^\s*[\[{]/m);
  const raw = JSON.parse(start >= 0 ? text.slice(start) : text);
  return (Array.isArray(raw) ? raw[0]?.results : raw.results) || [];
};

if (cmd === 'locate') {
  const [file, id, prefix] = args;
  const rows = rowsOf(file).filter(r => String(r.id) === id);
  if (rows.length !== 1) throw new Error(`expected exactly one article with id ${id}, found ${rows.length}`);
  const r = rows[0];
  if (!String(r.title || '').startsWith(prefix)) throw new Error('title does not match the approved article');
  console.log(JSON.stringify({ idx: Number(r.idx), id: r.id, status: r.status, title: r.title }));
} else if (cmd === 'sql') {
  const [idx, id, isoNow] = args;
  const i = Number(idx);
  if (!Number.isInteger(i) || i < 0) throw new Error('bad index');
  process.stdout.write(
    `UPDATE app_state SET value=json_set(value,'$.articles[${i}].status','draft','$.articles[${i}].updatedAt',${q(isoNow)}), updated_at=datetime('now') ` +
    `WHERE key='db' AND json_extract(value,'$.articles[${i}].id')=${q(id)} AND json_extract(value,'$.articles[${i}].status')='published';`
  );
} else {
  throw new Error('unknown command');
}
