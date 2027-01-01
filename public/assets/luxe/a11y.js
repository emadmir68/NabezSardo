/* Nabz Sardo — accessibility panel for low-vision readers (Vision Glass). Client-side only: preferences are kept
   in localStorage ("nz-a11y") and applied as attributes on <html>; the inline script in <head> applies them before
   the first paint. Keyboard: the panel is a modal dialog — focus moves into it, Tab is trapped, Esc closes it and
   focus returns to the button that opened it. */
(() => {
  'use strict';
  const d = document, h = d.documentElement, KEY = 'nz-a11y';
  const panel = d.querySelector('[data-a11y-panel]');
  const openers = [...d.querySelectorAll('[data-a11y-open]')];
  if (!panel || !openers.length) return;
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const ATTR = { text: 'data-a11y-text', contrast: 'data-a11y-contrast', motion: 'data-a11y-motion', spacing: 'data-a11y-spacing', links: 'data-a11y-links' };
  const ON = { contrast: 'high', motion: 'off', spacing: 'on', links: 'on' };

  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  const write = p => { try { Object.keys(p).length ? localStorage.setItem(KEY, JSON.stringify(p)) : localStorage.removeItem(KEY); } catch {} };
  let prefs = read();

  function apply() {
    if (prefs.text === 'lg' || prefs.text === 'xl') h.setAttribute(ATTR.text, prefs.text); else h.removeAttribute(ATTR.text);
    for (const k of ['contrast', 'motion', 'spacing', 'links']) prefs[k] ? h.setAttribute(ATTR[k], ON[k]) : h.removeAttribute(ATTR[k]);
    // Stop the ticker and the living background through the same switches nabz.js already honours.
    const still = prefs.motion || reduceMq.matches;
    h.style.setProperty('--scene', still ? 'paused' : 'running');
    d.querySelectorAll('[data-ticker]').forEach(t => {
      t.style.setProperty('--state', still ? 'paused' : 'running');
      const b = t.querySelector('[data-ticker-toggle]');
      if (b && still) b.setAttribute('aria-pressed', 'true');
    });
    if (still) d.querySelectorAll('[data-tilt]').forEach(el => { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); });
    d.querySelectorAll('video[autoplay]').forEach(v => { if (still) { v.pause(); v.removeAttribute('autoplay'); } });
    sync();
  }
  function sync() {
    panel.querySelectorAll('[data-a11y-text]').forEach(r => { r.checked = (r.value || '') === (prefs.text || ''); });
    panel.querySelectorAll('[data-a11y-key]').forEach(c => {
      const k = c.getAttribute('data-a11y-key');
      c.checked = Boolean(prefs[k]) || (k === 'motion' && reduceMq.matches);
      c.disabled = k === 'motion' && reduceMq.matches;
    });
    const auto = panel.querySelector('[data-a11y-auto]');
    if (auto) auto.hidden = !reduceMq.matches;
  }

  panel.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-a11y-text]')) { if (t.value) prefs.text = t.value; else delete prefs.text; }
    else if (t.matches('[data-a11y-key]')) { const k = t.getAttribute('data-a11y-key'); if (t.checked) prefs[k] = 1; else delete prefs[k]; }
    else return;
    write(prefs); apply();
  });
  panel.querySelector('[data-a11y-reset]')?.addEventListener('click', () => {
    prefs = {}; write(prefs); apply();
    panel.querySelector('[data-a11y-text][value=""]')?.focus();
  });

  /* Dialog behaviour */
  let lastOpener = null;
  const focusables = () => [...panel.querySelectorAll('button,input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null || el === d.activeElement);
  function open(btn) {
    lastOpener = btn || openers[0];
    sync();
    panel.hidden = false;
    h.classList.add('nz-a11y-open');
    openers.forEach(b => b.setAttribute('aria-expanded', 'true'));
    requestAnimationFrame(() => { (panel.querySelector('[data-a11y-text]:checked') || panel.querySelector('.nz-a11y__card')).focus(); });
    d.addEventListener('keydown', onKey, true);
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    h.classList.remove('nz-a11y-open');
    openers.forEach(b => b.setAttribute('aria-expanded', 'false'));
    d.removeEventListener('keydown', onKey, true);
    if (lastOpener) lastOpener.focus();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if (!panel.contains(d.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  openers.forEach(b => b.addEventListener('click', () => (panel.hidden ? open(b) : close())));
  panel.querySelectorAll('[data-a11y-close]').forEach(b => b.addEventListener('click', close));
  reduceMq.addEventListener?.('change', apply);
  // Another tab changed the preferences.
  addEventListener('storage', e => { if (e.key === KEY) { prefs = read(); apply(); } });
  apply();
  // Deep link for testing and sharing a ready-made view: #a11y opens the panel.
  if (location.hash === '#a11y') open(openers[0]);
})();
