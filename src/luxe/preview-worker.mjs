// Isolated, read-only design preview of the Luxe Glass 2026 public site.
// It reads only the public, already-vetted production news API and serves the new templates.
// No D1, queues, cron, AI, Arvan or admin access is bound to this Worker.
import { renderLuxe, notFoundLuxe } from './render.mjs';
import { visualOf, sortByDate } from './data.mjs';

const ORIGIN = 'https://nabzesardo.ir';
const NOINDEX = { 'x-robots-tag': 'noindex, nofollow, noarchive' };
let cache = { at: 0, articles: null, config: null };

async function loadData() {
  if (cache.articles && Date.now() - cache.at < 60000) return cache;
  const [a, c] = await Promise.all([
    fetch(ORIGIN + '/api/gemini/articles', { headers: { accept: 'application/json' } }).then(r => (r.ok ? r.json() : { articles: [] })),
    fetch(ORIGIN + '/api/gemini/config', { headers: { accept: 'application/json' } }).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
  ]);
  cache = { at: Date.now(), articles: Array.isArray(a.articles) ? a.articles : [], config: c || {} };
  return cache;
}

// Some uploaded covers are ~1 KB solid-black files. Check the newest candidates once (1-byte range, cached)
// so the cinematic masthead never opens on an empty frame. Read-only; nothing is written anywhere.
const sizeCache = new Map();
async function blankUploads(articles) {
  const urls = sortByDate(articles).slice(0, 40).map(a => visualOf(a)).filter(v => v.kind !== 'designed' && v.src.startsWith('/uploads/')).map(v => v.src).slice(0, 14);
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
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Read-only design preview', { status: 405, headers: NOINDEX });
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', ...NOINDEX } });
    if (p === '/health') return Response.json({ ok: true, name: 'nabzesardo-luxe-preview', readOnly: true, source: ORIGIN }, { headers: NOINDEX });
    if (p.startsWith('/assets/') || p === '/favicon.ico' || p === '/instagram-post.js' || p === '/text-story.js') return asset(request, env, p);
    if (p.startsWith('/uploads/')) {
      const up = await fetch(ORIGIN + url.pathname, { headers: { accept: request.headers.get('accept') || '*/*' } });
      const h = new Headers(up.headers); h.delete('set-cookie'); for (const [k, v] of Object.entries(NOINDEX)) h.set(k, v);
      return new Response(up.body, { status: up.status, headers: h });
    }
    if (p.startsWith('/admin') || p === '/studio' || p.startsWith('/api/') || p === '/send-news' || p === '/contact' || p === '/feed.xml' || p === '/follow-up') {
      return Response.redirect(ORIGIN + url.pathname + url.search, 302);
    }
    const data = await loadData();
    const blank = await blankUploads(data.articles).catch(() => new Set());
    const out = renderLuxe(p, url.searchParams, { articles: data.articles, config: data.config, preview: true, blank, version: env.LUXE_ASSET_VERSION || undefined });
    if (out) return html(out.html, out.status);
    const nf = notFoundLuxe({ articles: data.articles, params: Object.fromEntries(url.searchParams), preview: true, version: env.LUXE_ASSET_VERSION || undefined });
    return html(nf.html, 404);
  }
};
