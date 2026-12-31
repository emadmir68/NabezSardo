// Isolated, read-only design preview of the public site (Vision Glass 2027 on its branch).
// It reads only the public, already-vetted production news API and serves the new templates.
// No D1, queues, cron, AI, Arvan or admin access is bound to this Worker.
import { renderLuxe, errorLuxe } from './render.mjs';
import { photoOf, sortByDate } from './data.mjs';

const ORIGIN = 'https://nabzesardo.ir';
const NOINDEX = { 'x-robots-tag': 'noindex, nofollow, noarchive' };
let cache = { at: 0, articles: null, config: null, followups: null };

async function loadData() {
  if (cache.articles && Date.now() - cache.at < 60000) return cache;
  const get = path => fetch(ORIGIN + path, { headers: { accept: 'application/json' } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [a, c, f] = await Promise.all([get('/api/gemini/articles'), get('/api/gemini/config'), get('/api/gemini/followups')]);
  cache = { at: Date.now(), articles: Array.isArray(a?.articles) ? a.articles : [], config: c || {}, followups: Array.isArray(f?.followups) ? f.followups : [] };
  return cache;
}

/* Dry-run form endpoints. The preview never forwards a submission anywhere: it applies the same checks as
   the production handlers (app.js) and answers as they would, so the forms can be tested end to end. */
const DRY = { 'x-nabzesardo-preview-dry-run': '1', ...NOINDEX };
const jsonOut = (status, data) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...DRY } });
function sameOrigin(request) {
  const site = String(request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (site && !['same-origin', 'same-site', 'none'].includes(site)) return 'cross-site-request';
  try { if (new URL(request.headers.get('origin') || '').host !== new URL(request.url).host) return 'origin-required'; } catch { return 'origin-required'; }
  return '';
}
async function dryRunJson(request, kind) {
  const bad = sameOrigin(request);
  if (bad) return jsonOut(403, { ok: false, error: bad });
  let input;
  try { input = await request.json(); } catch { return jsonOut(400, { ok: false, error: 'invalid-payload' }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return jsonOut(400, { ok: false, error: 'invalid-payload' });
  if (kind === 'contact') {
    if (String(input.website || '').trim()) return jsonOut(200, { ok: true, dryRun: true });
    const t = (v, n) => String(v || '').trim().slice(0, n);
    if (t(input.name, 120).length < 2 || t(input.contact, 160).length < 3 || t(input.subject, 180).length < 3 || t(input.message, 5000).length < 10) return jsonOut(422, { ok: false, error: 'message-too-short' });
    return jsonOut(200, { ok: true, dryRun: true });
  }
  const title = String(input.title || '').trim().slice(0, 160), description = String(input.description || '').trim().slice(0, 8000);
  if (title.length < 8 || description.length < 24) return jsonOut(422, { ok: false, error: 'report-too-short' });
  if (String(input.website || '').trim()) return jsonOut(422, { ok: false, error: 'invalid-submission' });
  const img = String(input.imageDataUrl || '');
  if (img) {
    const m = img.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (m && Math.floor(m[2].length * 3 / 4) > 4 * 1024 * 1024) return jsonOut(413, { ok: false, error: 'image-too-large' });
  }
  return jsonOut(200, { ok: true, dryRun: true, received: { title, region: String(input.region || ''), category: String(input.category || ''), image: Boolean(img) } });
}

// Some uploaded covers are ~1 KB solid-black files. Check the newest candidates once (1-byte range, cached)
// so the cinematic masthead never opens on an empty frame. Read-only; nothing is written anywhere.
const sizeCache = new Map();
async function blankUploads(articles) {
  const urls = sortByDate(articles).slice(0, 60).map(a => photoOf(a)).filter(u => u && u.startsWith('/uploads/')).slice(0, 20);
  await Promise.all(urls.filter(u => !sizeCache.has(u)).map(async u => {
    try {
      // The origin does not answer HEAD for uploads; a one-byte range request reports the full size.
      const r = await fetch(ORIGIN + u, { headers: { range: 'bytes=0-0' } });
      const total = Number(String(r.headers.get('content-range') || '').split('/')[1] || (r.status === 200 ? r.headers.get('content-length') : 0) || 0);
      try { await r.body?.cancel(); } catch {}
      sizeCache.set(u, r.ok ? total : 0);
    } catch { /* unknown: leave unjudged */ }
  }));
  return new Set(urls.filter(u => sizeCache.has(u) && sizeCache.get(u) > 0 && sizeCache.get(u) < 4000));
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...NOINDEX } });
}

async function asset(request, env, pathname) {
  const u = new URL(request.url);
  let res = await env.ASSETS.fetch(new Request(u, { method: 'GET' }));
  if (!res.ok && pathname.startsWith('/assets/')) {
    u.pathname = pathname.slice('/assets'.length);
    res = await env.ASSETS.fetch(new Request(u, { method: 'GET' }));
  }
  const h = new Headers(res.headers);
  h.set('cache-control', u.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
  for (const [k, v] of Object.entries(NOINDEX)) h.set(k, v);
  return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let p = url.pathname;
    try { p = decodeURIComponent(p); } catch {}
    if (request.method === 'POST' && p === '/api/gemini/contact') return dryRunJson(request, 'contact');
    if (request.method === 'POST' && p === '/api/gemini/citizen') return dryRunJson(request, 'citizen');
    // Native (no-JavaScript) form posts: answered like production (redirect to ?ok=1), nothing is sent anywhere.
    if (request.method === 'POST' && (p === '/contact' || p === '/send-news')) {
      try { await request.arrayBuffer(); } catch {}
      return new Response(null, { status: 303, headers: { location: p + '?ok=1', ...DRY } });
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Read-only design preview', { status: 405, headers: NOINDEX });
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', ...NOINDEX } });
    if (p === '/health') return Response.json({ ok: true, name: env.PREVIEW_NAME || 'nabzesardo-luxe-preview', readOnly: true, source: ORIGIN }, { headers: NOINDEX });
    if (p === '/__preview/error-503') return html(errorLuxe(503, { preview: true, version: env.LUXE_ASSET_VERSION || undefined }).html, 503);
    if (p.startsWith('/assets/') || p === '/favicon.ico' || p === '/instagram-post.js' || p === '/text-story.js') return asset(request, env, p);
    if (p.startsWith('/uploads/')) {
      const up = await fetch(ORIGIN + url.pathname, { headers: { accept: request.headers.get('accept') || '*/*' } });
      const h = new Headers(up.headers); h.delete('set-cookie'); for (const [k, v] of Object.entries(NOINDEX)) h.set(k, v);
      return new Response(up.body, { status: up.status, headers: h });
    }
    // Read-only public JSON the forms need (site config for the Turnstile key).
    if (p === '/api/gemini/config') {
      const data = await loadData();
      return Response.json(data.config || {}, { headers: { 'cache-control': 'no-store', ...NOINDEX } });
    }
    // Read-only public article list (the media studio's "today's headlines" Reel reads it same-origin).
    if (p === '/api/gemini/articles') {
      const up = await fetch(ORIGIN + '/api/gemini/articles' + (url.searchParams.get('summary') === '1' ? '?summary=1' : ''), { headers: { accept: 'application/json' } });
      return new Response(up.body, { status: up.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...NOINDEX } });
    }
    if (p.startsWith('/admin') || p === '/studio' || p.startsWith('/api/') || p === '/feed.xml') {
      return Response.redirect(ORIGIN + url.pathname + url.search, 302);
    }
    const data = await loadData();
    const blank = await blankUploads(data.articles).catch(() => new Set());
    const out = renderLuxe(p, url.searchParams, { articles: data.articles, config: data.config, followups: data.followups, preview: true, blank, version: env.LUXE_ASSET_VERSION || undefined });
    if (out) return html(out.html, out.status);
    // Removed articles answer 410 in production; the preview mirrors that with ?gone=1 for review.
    const status = url.searchParams.get('gone') === '1' ? 410 : 404;
    const nf = errorLuxe(status, { preview: true, version: env.LUXE_ASSET_VERSION || undefined });
    return html(nf.html, status);
  }
};
