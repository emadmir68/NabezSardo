// Summarises `wrangler tail --format json` output: outcome counts and CPU time per event type / path group.
// Usage: node scripts/perf/tail-summary.mjs <tail.jsonl> <label>
import fs from 'node:fs';
const [file, label = 'tail'] = process.argv.slice(2);
const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
const events = [];
let depth = 0, start = -1, inStr = false, esc = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
  if (c === '"') { inStr = true; continue; }
  if (c === '{') { if (depth === 0) start = i; depth++; }
  else if (c === '}') { depth--; if (depth === 0 && start >= 0) { try { events.push(JSON.parse(text.slice(start, i + 1))); } catch {} start = -1; } }
}
const group = e => {
  if (e.event?.cron !== undefined || e.event?.scheduledTime) return 'cron';
  if (e.event?.queue || e.event?.batchSize !== undefined) return 'queue';
  const u = e.event?.request?.url || '';
  let p = '';
  try { p = new URL(u).pathname; } catch { return 'other'; }
  if (p.startsWith('/news/')) return 'article';
  if (p.startsWith('/api/')) return 'api';
  if (p.startsWith('/__index')) return 'index-refresh';
  if (p.startsWith('/assets/') || p.startsWith('/uploads/')) return 'static';
  if (/\.xml$/.test(p)) return 'feeds';
  return 'page';
};
const stats = {};
const heavy = [];
let outcomes = {};
for (const e of events) {
  const g = group(e);
  const s = stats[g] ||= { n: 0, cpu: [], wall: [], exceededCpu: 0, other: 0 };
  s.n++;
  outcomes[e.outcome] = (outcomes[e.outcome] || 0) + 1;
  if (e.outcome === 'exceededCpu' || e.outcome === 'exceededResources') s.exceededCpu++;
  else if (e.outcome && e.outcome !== 'ok') s.other++;
  if (typeof e.cpuTime === 'number') {
    s.cpu.push(e.cpuTime);
    let p = g; try { const u = new URL(e.event?.request?.url || ''); p = u.pathname + (u.search ? '?…' : ''); } catch {}
    const ua = String(e.event?.request?.headers?.['user-agent'] || '');
    heavy.push({ cpu: e.cpuTime, what: g + ' ' + p + (/bot/i.test(ua) ? ' [bot]' : ''), outcome: e.outcome });
  }
  if (typeof e.wallTime === 'number') s.wall.push(e.wallTime);
}
const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const out = { label, events: events.length, outcomes, groups: {} };
for (const [g, s] of Object.entries(stats)) out.groups[g] = { n: s.n, exceededCpu: s.exceededCpu, otherErrors: s.other, cpuP50: q(s.cpu, 0.5), cpuP90: q(s.cpu, 0.9), cpuMax: q(s.cpu, 1), over10ms: s.cpu.filter(x => x > 10).length };
out.heaviest = heavy.sort((a, b) => b.cpu - a.cpu).slice(0, 10).map(h => h.cpu + 'ms ' + h.what + (h.outcome !== 'ok' ? ' (' + h.outcome + ')' : ''));
console.log(JSON.stringify(out));
