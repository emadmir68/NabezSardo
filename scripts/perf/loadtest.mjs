// Light load test for a preview Worker: N requests across public pages, browser and crawler user agents.
// Usage: node scripts/perf/loadtest.mjs <baseUrl> <label> [rounds=1] [concurrency=4]
// Prints one JSON summary line (status counts, 1102/503 count, latency percentiles) and per-path failures.
const [base, label = 'run', roundsArg = '1', concArg = '4'] = process.argv.slice(2);
const rounds = Number(roundsArg), conc = Number(concArg);
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const GBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
async function get(path, ua = CHROME, accept = HTML) {
  const t = Date.now();
  try {
    const r = await fetch(base + path, { headers: { 'user-agent': ua, accept }, redirect: 'manual' });
    const body = await r.text();
    const cpuLimit = /1102|Worker exceeded resource limits|exceeded.*(?:CPU|resource)/i.test(body.slice(0, 4000)) && r.status >= 500;
    return { path, ua: ua === GBOT ? 'bot' : ua === IPHONE ? 'iphone' : 'chrome', status: r.status, ms: Date.now() - t, cpuLimit, bytes: body.length, glass: body.includes('nz-masthead'), index: r.headers.get('x-nabzesardo-public-index') === '1', cache: r.headers.get('x-nabzesardo-luxe-cache') || r.headers.get('x-nabzesardo-edge-swr') || '', body };
  } catch (e) { return { path, status: 0, ms: Date.now() - t, err: String(e) }; }
}
const home = await get('/');
const arts = [...new Set([...home.body.matchAll(/href="(\/news\/[A-Za-z0-9_-]+)"/g)].map(m => m[1]))].slice(0, 8);
const fa = s => encodeURIComponent(s);
const pages = [
  ['/', CHROME], ['/', IPHONE], ['/', IPHONE, '*/*'], ['/all-news', CHROME], ['/all-news?page=2', CHROME], ['/category/incidents', CHROME], ['/category/weather', IPHONE],
  ['/category/social', CHROME], ['/local/jiroft', CHROME], ['/local/sardouiyeh', IPHONE], ['/regions', CHROME], ['/categories', CHROME],
  ['/search?q=' + fa('جیرفت'), CHROME], ['/about', CHROME], ['/contact', IPHONE], ['/follow-up', CHROME], ['/news/zzzzzz-missing', CHROME],
  ...arts.map((a, i) => [a, i % 2 ? IPHONE : CHROME]), ...arts.slice(0, 3).map(a => [a, IPHONE, '*/*']),
  ['/', GBOT, '*/*'], ['/all-news', GBOT, '*/*'], [arts[0] || '/', GBOT, '*/*'], ['/regions', GBOT, '*/*'],
  ['/api/gemini/articles?summary=1', CHROME, 'application/json'], ['/api/gemini/config', CHROME, 'application/json']
];
const results = [];
for (let r = 0; r < rounds; r++) {
  const queue = pages.slice();
  await Promise.all(Array.from({ length: conc }, async () => { while (queue.length) { const [p, ua, acc] = queue.shift(); results.push(await get(p, ua, acc)); } }));
}
const by = {};
for (const x of results) by[x.status] = (by[x.status] || 0) + 1;
const ms = results.map(x => x.ms).sort((a, b) => a - b);
const pct = q => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))];
const fails = results.filter(x => x.cpuLimit || x.status >= 500 || x.status === 0);
const browserGlass = results.filter(x => x.ua !== 'bot' && !x.path.startsWith('/api') && x.status === 200 && !x.path.endsWith('.xml'));
console.log(JSON.stringify({ label, requests: results.length, status: by, cpuLimit1102: results.filter(x => x.cpuLimit).length, errors5xx: fails.length,
  p50ms: pct(0.5), p90ms: pct(0.9), maxms: ms[ms.length - 1], browserPagesGlass: browserGlass.filter(x => x.glass).length + '/' + browserGlass.length,
  servedFromIndex: results.filter(x => x.index).length, edgeCacheHits: results.filter(x => x.cache === 'hit').length, staleServed: results.filter(x => x.cache === 'stale').length }));
for (const f of fails.slice(0, 12)) console.log('  FAIL', f.status, f.path, f.ua, f.cpuLimit ? '1102' : '', (f.err || '').slice(0, 80));
