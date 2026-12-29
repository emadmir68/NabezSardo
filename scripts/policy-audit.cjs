'use strict';
// Read-only audit: runs the stricter intake policy over a list of articles and reports how many
// would auto-publish, go to the editor queue, or be rejected. Never writes to any database.
// Usage: node scripts/policy-audit.cjs <articles.json> [--profile=web|channel] [--list]
// Accepts the public /api/gemini/articles payload ({articles:[...]}) or raw editorial articles.
const fs = require('node:fs');
const { assessCandidate } = require('../lib/intake-policy');
const { blockedMonitoredContentReason, isForeignNonLocalStory } = require('../lib/content-policy');
const monitor = require('../lib/news-monitor')._test;

const fa = v => (v && typeof v === 'object' && !Array.isArray(v) ? String(v.fa || '') : Array.isArray(v) ? v.join('\n\n') : String(v || ''));
const real = u => Boolean(u) && !/(?:auto-cover-|news-cover|placeholder|\.svg(?:\?|$)|^data:)/i.test(String(u));

function toCandidate(a) {
  const body = Array.isArray(a.body?.fa) ? a.body.fa.join('\n\n') : fa(a.body) || String(a.bodyHtml || '').replace(/<[^>]+>/g, ' ');
  const lead = fa(a.deck) || fa(a.lead);
  return { id: a.id, title: fa(a.title), lead: lead === body ? '' : lead, body, imageUrl: real(a.coverImage || a.image) ? (a.coverImage || a.image) : '', url: 'https://nabzesardo.ir/news/' + (a.shortCode || a.id) };
}

function audit(list, profile = 'web') {
  const source = profile === 'channel' ? { scope: 'jiroft', type: 'telegram' } : { scope: 'kerman', type: 'html' };
  const out = { total: 0, auto: 0, review: 0, reject: 0, reasons: {}, rows: [] };
  for (const a of list) {
    const c = toCandidate(a);
    const hard = blockedMonitoredContentReason(c) || monitor.candidateQualityReason(c) || (isForeignNonLocalStory(c) ? 'foreign-non-local' : '');
    const r = assessCandidate(c, source, { hard });
    out.total++; out[r.decision]++;
    if (r.decision !== 'auto') { const k = r.decision + ':' + r.reason; out.reasons[k] = (out.reasons[k] || 0) + 1; }
    out.rows.push({ decision: r.decision, reason: r.reason, score: r.score, title: c.title.slice(0, 110) });
  }
  return out;
}

if (require.main === module) {
  const file = process.argv[2];
  const profile = (process.argv.find(x => x.startsWith('--profile=')) || '--profile=web').split('=')[1];
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.articles || [];
  const res = audit(list, profile);
  console.log(JSON.stringify({ profile, total: res.total, auto: res.auto, review: res.review, reject: res.reject, reasons: res.reasons }, null, 2));
  if (process.argv.includes('--list')) for (const r of res.rows) console.log([r.decision.padEnd(6), String(r.score).padStart(3), r.reason.padEnd(28), r.title].join(' | '));
}
module.exports = { audit, toCandidate };
