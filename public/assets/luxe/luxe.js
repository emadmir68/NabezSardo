/* Nabz Sardo — Luxe Glass 2026 interactions. Progressive enhancement only: every page works without it. */
(() => {
  'use strict';
  const d = document, root = d.documentElement;
  root.classList.add('lx-js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');

  /* Header elevation */
  const header = d.querySelector('[data-header]');
  const progress = d.querySelector('[data-progress]');
  const article = d.querySelector('.lx-article__body');
  const hero = d.querySelector('[data-hero]');
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      header && header.classList.toggle('is-scrolled', y > 8);
      if (progress && article) {
        const r = article.getBoundingClientRect();
        const total = r.height - innerHeight * 0.6;
        const p = Math.min(1, Math.max(0, (-r.top + innerHeight * 0.25) / (total || 1)));
        progress.style.setProperty('--p', p.toFixed(3));
      }
      if (hero && !reduce.matches) {
        const h = hero.offsetHeight || 1;
        hero.style.setProperty('--sy', Math.min(1, y / h).toFixed(3));
      }
      ticking = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Living masthead: pointer parallax on mountain layers */
  if (hero && fine.matches && !reduce.matches) {
    hero.addEventListener('pointermove', e => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty('--px', (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
    }, { passive: true });
  }

  /* 3D glass tilt + specular sheen */
  if (fine.matches && !reduce.matches) {
    d.querySelectorAll('[data-tilt]').forEach(el => {
      const max = el.hasAttribute('data-tilt-soft') ? 3.5 : 7;
      let raf = 0;
      el.addEventListener('pointerenter', () => el.classList.add('is-tilting'));
      el.addEventListener('pointermove', e => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = el.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
          el.style.setProperty('--ry', ((x - 0.5) * max * 2).toFixed(2) + 'deg');
          el.style.setProperty('--rx', ((0.5 - y) * max * 2).toFixed(2) + 'deg');
          el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
          el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        });
      });
      el.addEventListener('pointerleave', () => {
        cancelAnimationFrame(raf);
        el.classList.remove('is-tilting');
        el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg');
      });
    });
  }

  /* Blank-upload guard: some uploaded covers are solid black; show the designed cover instead. */
  const probe = d.createElement('canvas'); probe.width = probe.height = 8;
  const pctx = probe.getContext && probe.getContext('2d', { willReadFrequently: true });
  const inspect = img => {
    if (!pctx || !img.naturalWidth) return;
    try {
      pctx.clearRect(0, 0, 8, 8); pctx.drawImage(img, 0, 0, 8, 8);
      const px = pctx.getImageData(0, 0, 8, 8).data; let sum = 0, sq = 0, n = 0, alpha = 0;
      for (let i = 0; i < px.length; i += 4) { const l = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += l; sq += l * l; alpha += px[i + 3]; n++; }
      if (alpha / n < 250) return; // not decoded yet or transparent artwork: never judge it
      const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
      if (mean < 8 && sd < 3) { img.parentNode.classList.add('lx-media--designed'); img.remove(); }
    } catch {}
  };
  const check = img => (img.decode ? img.decode().then(() => inspect(img), () => {}) : inspect(img));
  d.querySelectorAll('img[data-guard]').forEach(img => { if (img.complete && img.naturalWidth) check(img); else img.addEventListener('load', () => check(img), { once: true }); });

  /* Tehran clock */
  const clock = d.querySelector('[data-clock]');
  if (clock) {
    const fmt = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false });
    const tick = () => { clock.textContent = fmt.format(new Date()); };
    tick(); setInterval(tick, 20000);
  }

  /* Ticker pause control */
  const ticker = d.querySelector('[data-ticker]');
  const toggle = d.querySelector('[data-ticker-toggle]');
  if (ticker && toggle) {
    toggle.addEventListener('click', () => {
      const paused = ticker.classList.toggle('is-paused');
      toggle.setAttribute('aria-pressed', String(paused));
      toggle.setAttribute('aria-label', paused ? 'ادامه حرکت تیترها' : 'توقف حرکت تیترها');
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => ticker.style.setProperty('--state', en.isIntersecting ? 'running' : 'paused')).observe(ticker);
    }
  }

  /* Sharing */
  const root2 = d.querySelector('[data-article-root]');
  const shareUrl = root2 ? new URL(root2.dataset.articleUrl || location.pathname, location.origin).href : location.href;
  const shareTitle = root2 ? root2.dataset.articleTitle : d.title;
  d.querySelectorAll('[data-share-native]').forEach(btn => btn.addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: shareTitle, url: shareUrl }); } catch {} return; }
    copy(btn);
  }));
  const copy = async btn => {
    const label = d.querySelector('[data-copy-label]');
    try { await navigator.clipboard.writeText(shareUrl); }
    catch { const t = d.createElement('textarea'); t.value = shareUrl; d.body.append(t); t.select(); d.execCommand('copy'); t.remove(); }
    if (label) { const old = label.textContent; label.textContent = 'پیوند کپی شد ✓'; setTimeout(() => { label.textContent = old; }, 2200); }
  };
  d.querySelectorAll('[data-copy-link]').forEach(btn => btn.addEventListener('click', () => copy(btn)));
})();
