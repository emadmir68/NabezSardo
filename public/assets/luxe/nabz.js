/* Nabz Sardo 2027 — interactions. Progressive enhancement only: every page works without this file. */
(() => {
  'use strict';
  const d = document;
  d.documentElement.classList.add('nz-js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  /* Sticky navigation: show the compact wordmark once the masthead has scrolled away. */
  const nav = d.querySelector('[data-nav]');
  const mast = d.querySelector('[data-header]');
  if (nav && mast && 'IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => nav.classList.toggle('is-stuck', !en.isIntersecting), { threshold: 0 }).observe(mast);
  }

  /* Reading progress on articles */
  const progress = d.querySelector('[data-progress]');
  const body = d.querySelector('.nz-art__body');
  if (progress && body) {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        const r = body.getBoundingClientRect();
        const total = r.height - innerHeight * 0.5;
        const p = Math.min(1, Math.max(0, (-r.top + innerHeight * 0.3) / (total || 1)));
        progress.style.setProperty('--p', p.toFixed(3));
        ticking = false;
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* Photo guard: a photo that is blank (solid colour) or too small for its slot gives way to the
     designed cover underneath; good photos fade in once decoded. No layout shift: the box is fixed. */
  const probe = d.createElement('canvas'); probe.width = probe.height = 8;
  const pctx = probe.getContext && probe.getContext('2d', { willReadFrequently: true });
  const fallback = img => { const f = img.parentNode; if (f) f.classList.add('nz-fig--designed'); img.remove(); };
  const judge = img => {
    if (!img.naturalWidth) return fallback(img);
    const min = Number(img.dataset.min || 0);
    // Upscaling a small upload more than ~1.6x in its slot looks soft; the designed cover is better.
    const slot = img.parentNode ? img.parentNode.clientWidth : 0;
    if ((min && img.naturalWidth < min * 0.6) || (slot && img.naturalWidth * 1.6 < slot)) return fallback(img);
    if (pctx) {
      try {
        pctx.clearRect(0, 0, 8, 8); pctx.drawImage(img, 0, 0, 8, 8);
        const px = pctx.getImageData(0, 0, 8, 8).data; let sum = 0, sq = 0, n = 0, alpha = 0;
        for (let i = 0; i < px.length; i += 4) { const l = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += l; sq += l * l; alpha += px[i + 3]; n++; }
        if (alpha / n >= 250) {
          const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
          if (sd < 4) return fallback(img); // a flat, single-colour frame is not a photograph
        }
      } catch {}
    }
    img.classList.add('is-in');
  };
  const check = img => (img.decode ? img.decode().then(() => judge(img), () => fallback(img)) : judge(img));
  d.querySelectorAll('img[data-guard]').forEach(img => {
    if (img.complete && img.naturalWidth) check(img);
    else { img.addEventListener('load', () => check(img), { once: true }); }
  });
  // Never leave a photo invisible if something above failed.
  setTimeout(() => d.querySelectorAll('img[data-guard]:not(.is-in)').forEach(img => { if (img.complete && img.naturalWidth) img.classList.add('is-in'); }), 4000);

  /* Tehran clock */
  const clock = d.querySelector('[data-clock]');
  if (clock) {
    const fmt = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false });
    const tick = () => { clock.textContent = fmt.format(new Date()); };
    tick(); setInterval(tick, 20000);
  }

  /* Ticker: pause control, and pause while off-screen */
  const ticker = d.querySelector('[data-ticker]');
  const toggle = d.querySelector('[data-ticker-toggle]');
  if (ticker) {
    if (toggle) toggle.addEventListener('click', () => {
      const paused = ticker.classList.toggle('is-paused');
      toggle.setAttribute('aria-pressed', String(paused));
      toggle.setAttribute('aria-label', paused ? 'ادامه حرکت تیترها' : 'توقف حرکت تیترها');
    });
    if ('IntersectionObserver' in window && !reduce.matches) {
      new IntersectionObserver(([en]) => ticker.style.setProperty('--state', en.isIntersecting ? 'running' : 'paused')).observe(ticker);
    }
  }

  /* Sharing */
  const root = d.querySelector('[data-article-root]');
  const shareUrl = root ? new URL(root.dataset.articleUrl || location.pathname, location.origin).href : location.href;
  const shareTitle = root ? root.dataset.articleTitle : d.title;
  const copy = async () => {
    const label = d.querySelector('[data-copy-label]');
    try { await navigator.clipboard.writeText(shareUrl); }
    catch { const t = d.createElement('textarea'); t.value = shareUrl; d.body.append(t); t.select(); d.execCommand('copy'); t.remove(); }
    if (label) { const old = label.textContent; label.textContent = 'پیوند کپی شد ✓'; setTimeout(() => { label.textContent = old; }, 2200); }
  };
  d.querySelectorAll('[data-share-native]').forEach(btn => btn.addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: shareTitle, url: shareUrl }); } catch {} return; }
    copy();
  }));
  d.querySelectorAll('[data-copy-link]').forEach(btn => btn.addEventListener('click', copy));
})();
