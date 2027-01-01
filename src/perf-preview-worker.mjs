// Isolated performance preview (workers.dev only). Wraps the real production Worker module so the measured
// code path is the production one, but bound to a separate preview D1 copy, with no routes, queues, AI, Arvan or
// secrets. Adds noindex, blocks admin and writes, and allows only the authorised public-index refresh POST.
import worker from './worker.js';

const NOINDEX = 'noindex, nofollow, noarchive';
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', 'x-robots-tag': NOINDEX } });
    if (url.pathname.startsWith('/admin') || url.pathname === '/studio' || url.searchParams.has('studio') || url.pathname.startsWith('/__migration') || url.pathname.startsWith('/__sync') || url.pathname.startsWith('/api/gemini/admin')) {
      return new Response('Performance preview: admin is disabled.', { status: 403, headers: { 'x-robots-tag': NOINDEX } });
    }
    // /__intake/run is the token-guarded loopback the intake step calls (intake preview only).
    if (request.method !== 'GET' && request.method !== 'HEAD' && url.pathname !== '/__index/refresh' && !(url.pathname === '/__intake/run' && String(env.INTAKE_PREVIEW || '') === '1')) {
      return new Response('Performance preview is read-only.', { status: 405, headers: { 'x-robots-tag': NOINDEX } });
    }
    // The production Worker redirects workers.dev hosts only for www; keep the request as is.
    const res = await worker.fetch(request, env, ctx);
    const h = new Headers(res.headers);
    h.set('x-robots-tag', NOINDEX);
    h.delete('set-cookie');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  },
  async scheduled(controller, env, ctx) {
    // Newsroom maintenance runs only on the isolated intake preview (own D1 copy, no secrets, no distribution).
    if (String(env.PUBLIC_INDEX_ONLY_CRON || '') !== '1' && String(env.INTAKE_PREVIEW || '') !== '1') return;
    return worker.scheduled(controller, env, ctx);
  },
  async queue(batch, env, ctx) {
    if (String(env.INTAKE_PREVIEW || '') !== '1') { for (const m of batch.messages) m.ack(); return; }
    return worker.queue(batch, env, ctx);
  }
};
