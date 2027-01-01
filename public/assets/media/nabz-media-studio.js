/* Nabz Sardo media studio — the one place readers and editors make a Reel, a Story poster, an Instagram post
 * or full-text Story pages from a story. Vision Glass UI; all rendering happens in this browser (nabz-media.js).
 * Entry points it serves (unchanged markup): [data-article-media-studio], [data-article-instagram-post],
 * [data-article-text-story] on article pages, [data-share-kit-story] on the admin share-kit page, and
 * window.NabzMediaStudio.open(input, {tab}) for the editors' React studio, and the daily news Reel builder
 * («ریلز خبرهای روز»): [data-daily-reel] buttons and window.NabzMediaStudio.openDaily({now}).
 */
(function (global) {
  'use strict';
  if (global.NabzMediaStudio) return;
  const BASE = '/assets/media/';
  const VERSION = (document.currentScript && (document.currentScript.src.split('?')[1] || '')) || '';
  const REGIONS = { sarduiyeh: 'ساردوئیه', sardouiyeh: 'ساردوئیه', jiroft: 'جیرفت', anbarabad: 'عنبرآباد', kahnuj: 'کهنوج', 'south-kerman': 'جنوب کرمان' };

  function loadEngine() {
    if (global.NabzMedia && global.NabzMedia.makeReel) return Promise.resolve(global.NabzMedia);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = BASE + 'nabz-media.js' + (VERSION ? '?' + VERSION : ''); s.async = true;
      s.onload = () => global.NabzMedia ? resolve(global.NabzMedia) : reject(new Error('engine-missing'));
      s.onerror = () => reject(new Error('engine-load'));
      document.head.appendChild(s);
    });
  }
  function ensureCss() {
    if (document.querySelector('link[data-nzm-css]')) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + 'nabz-media-studio.css' + (VERSION ? '?' + VERSION : ''); l.setAttribute('data-nzm-css', '');
    document.head.appendChild(l);
  }
  const fa = n => Number(n).toLocaleString('fa-IR');
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { }
    try {
      const ta = h('textarea', { readonly: true, style: 'position:fixed;opacity:0;pointer-events:none' }); ta.value = text; document.body.append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
  function download(file) {
    const u = URL.createObjectURL(file), a = h('a', { href: u, download: file.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  // Native share must start inside the tap: the file is always prepared before the button is enabled.
  function share(files, extra, onFallback) {
    const payload = Object.assign({ files }, extra || {});
    try {
      if (navigator.share && navigator.canShare && navigator.canShare(payload)) { navigator.share(payload).catch(e => { if (e && e.name !== 'AbortError') onFallback(); }); return true; }
      if (extra && navigator.share && navigator.canShare && navigator.canShare({ files })) { navigator.share({ files }).catch(e => { if (e && e.name !== 'AbortError') onFallback(); }); return true; }
    } catch { }
    onFallback(); return false;
  }
  /* A cover is a real photograph or nothing: never an AI illustration (ns-art-*, the story's illustrationUrl),
     an automatic/designed cover, an SVG, a data: URL or a stock hero. Same rule as photoOf() in src/luxe/data.mjs,
     then the first real gallery photo. Stories without one get the engine's designed cover. */
  const NOT_PHOTO = /(?:auto-cover-|news-cover|placeholder|editorial-v1|ns-art-|\/illustrations?\/|\/assets\/gemini-design\/|\/src\/assets\/images\/|hero_[a-z_]+_\d+|hero-mosque|header-mosque)/i;
  function isPhoto(url, a) {
    const u = String(url || '').trim();
    if (!u || /^data:/i.test(u) || /\.svg(?:[?#]|$)/i.test(u) || NOT_PHOTO.test(u)) return false;
    const il = a && String(a.illustrationUrl || '').trim();
    return !(il && (u === il || u.split('?')[0] === il.split('?')[0]));
  }
  function coverPhoto(a) {
    const src = a || {};
    for (const u of [src.coverImage, src.image]) if (isPhoto(u, src)) return String(u).trim();
    const g = (Array.isArray(src.gallery) ? src.gallery : []).map(x => (typeof x === 'string' ? x : (x && (x.url || x.src)) || '')).find(u => isPhoto(u, src));
    return g ? String(g).trim() : '';
  }
  function articleFromApi(a) {
    const t = v => (v && typeof v === 'object' ? String(v.fa || '') : String(v || ''));
    const body = Array.isArray(a.body && a.body.fa) ? a.body.fa : Array.isArray(a.body) ? a.body : String(t(a.body) || '').split(/\n+/);
    return {
      title: t(a.title), lead: t(a.deck || a.lead), paragraphs: body.map(String).filter(Boolean), body: body.join('\n\n'),
      category: a.category || a.categoryId || '', place: t(a.locationLabel) || REGIONS[a.region] || '', date: a.publishedAt || '',
      image: coverPhoto(a), id: String(a.id || a.shortCode || a.slug || ''), categoryName: t(a.categoryName) || '',
      url: location.origin + '/news/' + encodeURIComponent(a.shortCode || a.slug || a.id || ''), code: a.shortCode || '', breaking: !!a.isBreaking,
      video: a.videoUrl || '', videoType: a.videoType || 'video/mp4'
    };
  }

  /* ------------------------------------------------------------------ the dialog */
  const TABS = [['reel', 'ریلز (ویدئو)'], ['story', 'استوری'], ['post', 'پست اینستاگرام'], ['fulltext', 'استوری متن کامل']];
  let current = null;

  async function open(rawInput, opts) {
    ensureCss();
    const o = opts || {};
    if (current) current.close();
    const dialog = h('dialog', { class: 'nzm', 'aria-labelledby': 'nzm-title', dir: 'rtl', lang: 'fa' });
    const status = h('p', { class: 'nzm__status', role: 'status', 'aria-live': 'polite' }, 'در حال آماده‌سازی…');
    const stage = h('div', { class: 'nzm__stage' }, h('div', { class: 'nzm__spinner', 'aria-hidden': 'true' }));
    const side = h('div', { class: 'nzm__side' });
    const tabs = h('div', { class: 'nzm__tabs', role: 'tablist', 'aria-label': 'نوع خروجی' });
    const head = h('header', { class: 'nzm__head' },
      h('span', { class: 'nzm__tile', 'aria-hidden': 'true' }, h('i')),
      h('div', { class: 'nzm__titles' }, h('h2', { id: 'nzm-title' }, 'استودیو رسانه نبض ساردو'), h('p', { class: 'nzm__story' }, String(rawInput && rawInput.title || ''))),
      h('button', { type: 'button', class: 'nzm__close', 'aria-label': 'بستن', onclick: () => dialog.close() }, '×'));
    dialog.append(h('div', { class: 'nzm__panel' }, head, tabs, h('div', { class: 'nzm__body' }, stage, h('div', { class: 'nzm__col' }, side, status))));
    document.body.append(dialog);
    const state = { tab: o.tab || 'reel', token: 0, urls: [], anim: 0, abort: null, files: {}, art: null, M: null, input: null };
    const revoke = () => { state.urls.forEach(u => URL.revokeObjectURL(u)); state.urls = []; };
    const stop = () => { cancelAnimationFrame(state.anim); state.anim = 0; if (state.abort) { state.abort.abort(); state.abort = null; } };
    const api = { close: () => dialog.open && dialog.close() };
    current = api;
    dialog.addEventListener('close', () => { stop(); revoke(); state.token++; dialog.remove(); if (current === api) current = null; if (o.returnFocus) try { o.returnFocus.focus(); } catch { } });
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    const prevOverflow = document.documentElement.style.overflow;
    dialog.addEventListener('close', () => { document.documentElement.style.overflow = prevOverflow; });
    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();

    let M;
    try { M = state.M = await loadEngine(); } catch { status.textContent = 'بارگذاری ابزار ساخت انجام نشد. اتصال را بررسی کن و دوباره باز کن.'; return api; }
    const input = state.input = Object.assign({}, rawInput);
    input.paragraphs = input.paragraphs || String(input.body || '').split(/\n+/).map(M.clean).filter(Boolean);
    input.body = input.body || input.paragraphs.join('\n\n');
    const [, art] = await Promise.all([M.loadFonts(), M.loadArt(input.image).catch(() => ({ kind: 'none' }))]);
    state.art = art;
    const capText = M.caption(input);

    TABS.forEach(([id, label]) => tabs.append(h('button', { type: 'button', role: 'tab', class: 'nzm__tab', 'data-tab': id, 'aria-selected': String(id === state.tab), onclick: () => select(id) }, label)));
    function select(id) {
      state.tab = id; state.token++; stop(); revoke();
      tabs.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
      side.replaceChildren(); stage.replaceChildren(); stage.dataset.kind = id; status.textContent = '';
      ({ reel: reelTab, story: storyTab, post: postTab, fulltext: fullTab })[id]();
    }
    const photoNote = () => art.kind === 'photo' ? 'عکس واقعی خبر' : art.reason === 'blank' ? 'عکس خبر خالی یا تیره بود؛ جلد طراحی‌شده' : art.reason === 'too-small' ? 'عکس خبر کیفیت کافی نداشت؛ جلد طراحی‌شده' : 'جلد طراحی‌شده (بدون عکس واقعی)';
    const chips = (name, items, value, onPick) => h('div', { class: 'nzm__chips', role: 'radiogroup', 'aria-label': name }, items.map(([id, label]) => h('button', { type: 'button', role: 'radio', class: 'nzm__chip', 'aria-checked': String(id === value), onclick: e => { e.currentTarget.parentNode.querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', 'false')); e.currentTarget.setAttribute('aria-checked', 'true'); onPick(id); } }, label)));
    const btn = (label, cls, onclick, attrs) => h('button', Object.assign({ type: 'button', class: 'nzm__btn' + (cls ? ' ' + cls : ''), onclick }, attrs || {}), label);
    const captionBtn = () => btn('کپی کپشن و پیوند', '', async e => { const ok = await copyText(capText); status.textContent = ok ? 'کپشن با پیوند خبر کپی شد.' : 'کپی انجام نشد.'; e.currentTarget.blur(); });

    // ----- still images (Story poster and Instagram post)
    async function showStill(format, variant, token) {
      stage.classList.add('is-busy');
      const key = format + ':' + variant;
      try {
        const file = state.files[key] || (state.files[key] = await M.stillFile(input, art, { format, variant }));
        if (token !== state.token) return null;
        revoke();
        const u = URL.createObjectURL(file); state.urls.push(u);
        stage.replaceChildren(h('img', { src: u, alt: 'پیش‌نمایش ' + (format === 'story' ? 'استوری' : 'پست'), class: 'nzm__img nzm__img--' + format }));
        return file;
      } finally { if (token === state.token) stage.classList.remove('is-busy'); }
    }
    function stillTab(kind) {
      let format = kind === 'story' ? 'story' : 'post45', variant = 'glass', file = null;
      const shareB = btn(kind === 'story' ? 'اشتراک استوری' : 'اشتراک در اینستاگرام', 'nzm__btn--main', async () => {
        if (!file) return;
        let copied = false;
        if (kind === 'post') copied = await copyText(capText).catch(() => false);
        share([file], kind === 'post' ? { text: capText, title: input.title } : null, () => { download(file); status.textContent = (copied ? 'کپشن کپی شد • ' : '') + 'تصویر ذخیره شد؛ از گالری در اینستاگرام انتخابش کن.'; });
        if (copied) status.textContent = 'کپشن کپی شد؛ در اینستاگرام آن را جای‌گذاری کن.';
      }, { disabled: true });
      const saveB = btn(kind === 'story' ? 'ذخیره PNG' : 'ذخیره JPG', '', () => { if (file) { download(file); status.textContent = 'ذخیره شد.'; } }, { disabled: true });
      const refresh = async () => {
        const token = ++state.token; shareB.disabled = saveB.disabled = true; status.textContent = 'در حال ساخت…';
        try { file = await showStill(format, variant, token); if (file && token === state.token) { shareB.disabled = saveB.disabled = false; status.textContent = photoNote() + ' • ' + (format === 'story' ? '۱۰۸۰×۱۹۲۰' : format === 'post11' ? '۱۰۸۰×۱۰۸۰' : '۱۰۸۰×۱۳۵۰'); } }
        catch (e) { console.warn('media still failed', e); if (token === state.token) status.textContent = 'ساخت تصویر انجام نشد. دوباره امتحان کن.'; }
      };
      side.append(h('h3', {}, kind === 'story' ? 'پوستر استوری ۹:۱۶' : 'پست اینستاگرام'));
      if (kind === 'post') side.append(h('p', { class: 'nzm__label' }, 'اندازه'), chips('اندازه', [['post45', 'عمودی ۴:۵'], ['post11', 'مربع ۱:۱']], format, id => { format = id; refresh(); }));
      side.append(h('p', { class: 'nzm__label' }, 'قالب'), chips('قالب', M.VARIANTS.map(v => [v.id, v.name]), variant, id => { variant = id; refresh(); }));
      side.append(h('div', { class: 'nzm__actions' }, shareB, saveB, captionBtn()));
      if (kind === 'post' && input.video) {
        side.append(btn('ارسال ویدئوی خود خبر', '', async () => {
          status.textContent = 'در حال دریافت ویدئو…';
          try {
            const r = await fetch(new URL(input.video, location.href).href, { credentials: 'same-origin' }); if (!r.ok) throw new Error('video ' + r.status);
            const b = await r.blob(), type = /^video\//.test(b.type) ? b.type : input.videoType;
            const f = new File([b], 'nabz-sardo-video.' + (/webm/.test(type) ? 'webm' : 'mp4'), { type });
            await copyText(capText);
            share([f], null, () => download(f)); status.textContent = 'کپشن کپی شد؛ ویدئو آماده ارسال است.';
          } catch { status.textContent = 'دریافت ویدئوی خبر انجام نشد.'; }
        }));
      }
      side.append(h('p', { class: 'nzm__help' }, kind === 'story' ? 'پایین تصویر برای استیکر پیوند خالی مانده است. پس از انتخاب در استوری، استیکر «پیوند» را با نشانی خبر اضافه کن.' : 'کپشن (تیتر، خلاصه و پیوند) هنگام اشتراک کپی می‌شود؛ در اینستاگرام جای‌گذاری کن.'));
      refresh();
    }
    const storyTab = () => stillTab('story');
    const postTab = () => stillTab('post');

    // ----- Reel
    function reelTab() {
      let mode = 'story', audio = true, support = null, made = null, items = null;
      const cv = h('canvas', { width: 540, height: 960, class: 'nzm__canvas', 'aria-label': 'پیش‌نمایش زنده ریلز' });
      const ctx = cv.getContext('2d', { alpha: false });
      stage.replaceChildren(cv);
      const info = h('p', { class: 'nzm__label' });
      const make = btn('ساخت ویدئوی ریلز', 'nzm__btn--main', () => build());
      const bar = h('progress', { max: 100, value: 0, class: 'nzm__progress', hidden: true, 'aria-label': 'پیشرفت ساخت ویدئو' });
      const cancel = btn('لغو', '', () => { if (state.abort) state.abort.abort(); }, { hidden: true });
      const result = h('div', { class: 'nzm__actions', hidden: true });
      const audioBox = h('label', { class: 'nzm__check' }, h('input', { type: 'checkbox', checked: true, onchange: e => { audio = e.currentTarget.checked; } }), 'موسیقی ملایم (ساخته‌شده روی همین دستگاه، بدون حق نشر)');
      side.append(h('h3', {}, 'ریلز عمودی ۱۰۸۰×۱۹۲۰'),
        chips('محتوا', [['story', 'همین خبر'], ['digest', 'مرور خبرهای امروز']], mode, async id => { mode = id; await preparePlan(); }),
        audioBox, info, h('div', { class: 'nzm__actions' }, make, cancel), bar, result,
        h('p', { class: 'nzm__help' }, 'متن‌ها خارج از محدوده دکمه‌ها و کپشن اینستاگرام می‌مانند. تا پایان ساخت، این صفحه را باز نگه دار.'),
        h('div', { class: 'nzm__daily-entry' }, h('p', {}, 'چند خبر یک روز را با انتخاب و ترتیب خودت در یک ریلز می‌خواهی؟'),
          btn('ریلز خبرهای روز', 'nzm__btn--daily', () => { const rf = o.returnFocus; o.returnFocus = null; dialog.addEventListener('close', () => openDaily({ returnFocus: rf }), { once: true }); dialog.close(); }, { 'data-daily-entry': '' })));
      let plan = null, subject = input;
      async function preparePlan() {
        const token = ++state.token; cancelAnimationFrame(state.anim); result.hidden = true; made = null;
        if (mode === 'digest') {
          status.textContent = 'در حال دریافت خبرهای امروز…';
          try {
            if (!items) {
              const r = await fetch('/api/gemini/articles?summary=1', { headers: { accept: 'application/json' } });
              const data = await r.json();
              const list = M.dailyHeadlines(data.articles || [], 'fa').map(articleFromApi);
              items = await Promise.all(list.map(async it => Object.assign(it, { art: await M.loadArt(it.image).catch(() => ({ kind: 'none' })) })));
            }
            if (token !== state.token) return;
            if (!items.length) { status.textContent = 'خبر تازه‌ای برای مرور پیدا نشد.'; mode = 'story'; }
          } catch { if (token === state.token) status.textContent = 'خبرهای امروز دریافت نشد؛ ریلز همین خبر آماده است.'; mode = 'story'; }
        }
        subject = mode === 'digest' && items && items.length ? Object.assign({}, input, { items }) : input;
        plan = M.planReel(subject, M.measurer(ctx));
        info.textContent = 'مدت: ' + fa(Math.round(plan.duration)) + ' ثانیه • ' + (mode === 'digest' ? fa(subject.items.length) + ' تیتر' : photoNote());
        if (token === state.token) { status.textContent = support ? '' : status.textContent; loop(token); }
      }
      function loop(token) {
        const t0 = performance.now();
        const frame = now => {
          if (token !== state.token || !dialog.open) return;
          const t = ((now - t0) / 1000) % plan.duration;
          M.renderReelFrame(ctx, subject, art, plan, t);
          state.anim = requestAnimationFrame(frame);
        };
        state.anim = requestAnimationFrame(frame);
      }
      async function build() {
        if (!support) { status.textContent = 'این مرورگر ساخت ویدئو را پشتیبانی نمی‌کند؛ Chrome یا Safari تازه را امتحان کن.'; return; }
        const token = state.token; cancelAnimationFrame(state.anim);
        const ac = state.abort = new AbortController();
        make.disabled = true; cancel.hidden = false; bar.hidden = false; bar.value = 0; result.hidden = true;
        status.textContent = support.mode === 'mp4' ? 'در حال ساخت ویدئو…' : 'در حال ضبط ویدئو (هم‌زمان با پخش)…';
        try {
          made = await M.makeReel(subject, art, { audio, signal: ac.signal, onProgress: p => { bar.value = p; status.textContent = 'ساخت ویدئو: ' + fa(p) + '٪'; } });
          if (token !== state.token) return;
          const u = URL.createObjectURL(made.file); state.urls.push(u);
          stage.replaceChildren(h('video', { src: u, controls: true, playsinline: true, loop: true, class: 'nzm__video', 'aria-label': 'ویدئوی ساخته‌شده' }));
          result.replaceChildren(
            btn('اشتراک ویدئو', 'nzm__btn--main', async () => { const copied = await copyText(capText).catch(() => false); share([made.file], { title: input.title }, () => { download(made.file); status.textContent = 'ویدئو ذخیره شد' + (copied ? ' • کپشن کپی شد' : ''); }); }),
            btn('ذخیره ' + (made.file.type.includes('mp4') ? 'MP4' : 'WebM'), '', () => download(made.file)), captionBtn(),
            btn('پیش‌نمایش زنده', '', () => { stage.replaceChildren(cv); loop(state.token); }));
          result.hidden = false;
          status.textContent = 'ویدئو آماده است • ' + fa(Math.round(made.plan.duration)) + ' ثانیه • ' + (made.file.type.includes('mp4') ? 'MP4 (H.264)' : 'WebM') + (made.audio ? ' • با صدا' : audio ? ' • بی‌صدا (این مرورگر صدای AAC نمی‌سازد)' : ' • بی‌صدا') + ' • ' + fa((made.file.size / 1048576).toFixed(1)) + ' مگابایت';
        } catch (e) {
          if (token !== state.token) return;
          status.textContent = e && e.name === 'AbortError' ? 'ساخت لغو شد.' : e && e.message === 'page-hidden' ? 'صفحه پنهان شد و ضبط متوقف شد؛ دوباره بساز و صفحه را باز نگه دار.' : 'ساخت ویدئو انجام نشد؛ دوباره امتحان کن.';
          if (!(e && e.name === 'AbortError')) console.warn('reel failed', e);
          loop(state.token);
        } finally { make.disabled = false; cancel.hidden = true; bar.hidden = true; state.abort = null; }
      }
      (async () => {
        support = await M.videoSupport().catch(() => null);
        if (!support) { make.disabled = true; audioBox.hidden = true; }
        else if (support.mode === 'mp4' && !support.audio) audioBox.querySelector('input').disabled = true, audioBox.lastChild.textContent = 'این مرورگر صدای AAC نمی‌سازد؛ ویدئو بی‌صدا ساخته می‌شود.', audio = false;
        await preparePlan();
        if (!support) status.textContent = 'این مرورگر ساخت ویدئو را پشتیبانی نمی‌کند؛ پیش‌نمایش زنده را ببین یا از استوری و پست استفاده کن.';
      })();
    }

    // ----- full-text Story pages
    function fullTab() {
      let files = [], index = 0, zip = null;
      const token = ++state.token;
      const counter = h('span', { class: 'nzm__count' });
      const prev = btn('قبلی', '', () => { if (index > 0) { index--; paint(); } }, { disabled: true });
      const next = btn('بعدی', '', () => { if (index < files.length - 1) { index++; paint(); } }, { disabled: true });
      const shareAll = btn('اشتراک همه استوری‌ها', 'nzm__btn--main', () => share(files, null, () => { status.textContent = 'مرورگر ارسال چند تصویر را پشتیبانی نمی‌کند؛ همه را ذخیره کن یا صفحه‌ها را جدا بفرست.'; }), { disabled: true });
      const shareOne = btn('اشتراک این صفحه', '', () => share([files[index]], null, () => { download(files[index]); status.textContent = 'تصویر ذخیره شد.'; }), { disabled: true });
      const saveOne = btn('ذخیره این صفحه', '', () => download(files[index]), { disabled: true });
      const saveAll = btn('ذخیره همه (ZIP)', '', async () => { status.textContent = 'در حال آماده‌سازی ZIP…'; try { zip = zip || await M.zipFiles(files); download(new File([zip], 'nabze-sardo-text-stories.zip', { type: 'application/zip' })); status.textContent = 'همه صفحات در یک فایل ZIP ذخیره شد.'; } catch { status.textContent = 'ذخیره گروهی انجام نشد؛ هر صفحه را جدا ذخیره کن.'; } }, { disabled: true });
      side.append(h('h3', {}, 'متن کامل خبر در چند استوری'), h('div', { class: 'nzm__nav' }, prev, counter, next), h('div', { class: 'nzm__actions' }, shareAll, shareOne, saveOne, saveAll),
        h('p', { class: 'nzm__help' }, 'خبر بلند در چند استوری شماره‌دار آماده می‌شود. برای برنامه‌هایی که فقط یک تصویر می‌پذیرند، صفحه‌ها را به‌ترتیب بفرست.'));
      function paint() {
        revoke(); const u = URL.createObjectURL(files[index]); state.urls.push(u);
        stage.replaceChildren(h('img', { src: u, class: 'nzm__img nzm__img--story', alt: 'استوری متن کامل، صفحه ' + fa(index + 1) + ' از ' + fa(files.length) }));
        counter.textContent = fa(index + 1) + ' از ' + fa(files.length);
        prev.disabled = index === 0; next.disabled = index === files.length - 1; shareOne.disabled = saveOne.disabled = false;
        shareAll.hidden = saveAll.hidden = files.length === 1; shareAll.disabled = saveAll.disabled = false;
      }
      status.textContent = 'در حال آماده‌سازی متن کامل خبر…';
      M.renderStoryPages({ title: input.title, lead: input.lead, body: input.body, category: input.category, categoryName: input.categoryName, url: input.url },
        (d, t) => { if (token === state.token) status.textContent = 'آماده‌سازی صفحه ' + fa(d) + ' از ' + fa(t); }, () => token !== state.token)
        .then(r => { if (!r || token !== state.token) return; files = r; paint(); status.textContent = 'متن کامل در ' + fa(files.length) + ' استوری آماده است.'; })
        .catch(e => { if (token === state.token) { status.textContent = 'ساخت استوری انجام نشد. دوباره امتحان کن.'; console.warn('text story failed', e); } });
    }

    select(state.tab);
    return api;
  }

  /* ------------------------------------------------------------------ the daily news Reel builder
     Pick a Tehran day, tick and order its published stories, then make one Reel (and a matching cover/Story)
     in this browser. Reads the public, edge-cached story list (/api/gemini/articles?summary=1); writes nothing,
     sends nothing. `opts.now` (ms) pins "today" for reviews and tests. */
  let dailyList = null;
  function fetchDailyList() {
    if (!dailyList) dailyList = fetch('/api/gemini/articles?summary=1', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
      .then(r => { if (!r.ok) throw new Error('list ' + r.status); return r.json(); })
      .then(d => Array.isArray(d.articles) ? d.articles : [])
      .catch(e => { dailyList = null; throw e; });
    return dailyList;
  }
  async function openDaily(opts) {
    ensureCss();
    const o = opts || {};
    if (current) current.close();
    const now = Number.isFinite(o.now) ? o.now : null;
    const dialog = h('dialog', { class: 'nzm nzm--daily', 'aria-labelledby': 'nzm-daily-title', dir: 'rtl', lang: 'fa' });
    const status = h('p', { class: 'nzm__status', role: 'status', 'aria-live': 'polite' }, 'در حال دریافت خبرها…');
    const stage = h('div', { class: 'nzm__stage', 'data-kind': 'reel' }, h('div', { class: 'nzm__spinner', 'aria-hidden': 'true' }));
    const side = h('div', { class: 'nzm__side' });
    const sub = h('p', { class: 'nzm__story' }, 'خبرهای یک روز، در یک ریلز');
    const head = h('header', { class: 'nzm__head' },
      h('span', { class: 'nzm__tile', 'aria-hidden': 'true' }, h('i')),
      h('div', { class: 'nzm__titles' }, h('h2', { id: 'nzm-daily-title' }, 'ریلز خبرهای روز'), sub),
      h('button', { type: 'button', class: 'nzm__close', 'aria-label': 'بستن', onclick: () => dialog.close() }, '×'));
    dialog.append(h('div', { class: 'nzm__panel' }, head, h('div', { class: 'nzm__body' }, stage, h('div', { class: 'nzm__col' }, side, status))));
    document.body.append(dialog);
    const st = { token: 0, anim: 0, abort: null, urls: [], made: null, still: null };
    const stopAnim = () => { cancelAnimationFrame(st.anim); st.anim = 0; };
    const revoke = () => { st.urls.forEach(u => URL.revokeObjectURL(u)); st.urls = []; };
    const api = { close: () => dialog.open && dialog.close() };
    current = api;
    const prevOverflow = document.documentElement.style.overflow;
    dialog.addEventListener('close', () => { stopAnim(); if (st.abort) st.abort.abort(); revoke(); st.token++; dialog.remove(); document.documentElement.style.overflow = prevOverflow; if (current === api) current = null; if (o.returnFocus) try { o.returnFocus.focus(); } catch { } });
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();

    let M, raw;
    try { [M, raw] = await Promise.all([loadEngine(), fetchDailyList()]); await M.loadFonts(); }
    catch { status.textContent = 'فهرست خبرها دریافت نشد. اتصال را بررسی کن و دوباره باز کن.'; stage.replaceChildren(); return api; }
    const at = now == null ? Date.now() : now;
    const days = M.recentDays(raw, { now: at, limit: 14 });
    const btn = (label, cls, onclick, attrs) => h('button', Object.assign({ type: 'button', class: 'nzm__btn' + (cls ? ' ' + cls : ''), onclick }, attrs || {}), label);
    const artCache = new Map();
    const artOf = it => { if (!it.image) return Promise.resolve({ kind: 'none', reason: 'no-photo' }); if (!artCache.has(it.image)) artCache.set(it.image, M.loadArt(it.image).catch(() => ({ kind: 'none' }))); return artCache.get(it.image); };
    let day = '', stories = [], byId = new Map(), sel = M.selInit([]), per = M.ROUNDUP.per, summary = true, audio = true, support = null;

    // ----- controls
    const dayChips = h('div', { class: 'nzm__chips', role: 'radiogroup', 'aria-label': 'روز' });
    const older = days.filter(d => d.rel === '');
    const daySelect = h('select', { class: 'nzm__select', 'aria-label': 'روزهای اخیر', onchange: e => { if (e.currentTarget.value) pickDay(e.currentTarget.value); } },
      h('option', { value: '' }, 'روزهای اخیر…'), older.map(d => h('option', { value: d.key }, d.date + '، ' + fa(d.count) + ' خبر')));
    days.filter(d => d.rel).forEach(d => dayChips.append(h('button', { type: 'button', role: 'radio', class: 'nzm__chip', 'data-day': d.key, 'aria-checked': 'false', onclick: () => pickDay(d.key) }, d.chip + ' (' + fa(d.count) + ')')));
    if (older.length) dayChips.append(daySelect);
    const countLine = h('p', { class: 'nzm__label nzm-day__count' });
    const allB = btn('انتخاب همه', 'nzm__btn--sm', () => { sel = M.selAll(sel); paintList(); changed(); });
    const noneB = btn('برداشتن همه', 'nzm__btn--sm', () => { sel = M.selNone(sel); paintList(); changed(); });
    const list = h('ol', { class: 'nzm-day__list', 'aria-label': 'خبرهای این روز؛ ترتیب فهرست، ترتیب ریلز است' });
    const perChips = h('div', { class: 'nzm__chips', role: 'radiogroup', 'aria-label': 'ثانیه برای هر خبر' }, M.ROUNDUP.perChoices.map(v => h('button', { type: 'button', role: 'radio', class: 'nzm__chip', 'aria-checked': String(v === per), onclick: e => { per = v; e.currentTarget.parentNode.querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget))); changed(); } }, fa(v) + ' ثانیه')));
    const sumBox = h('label', { class: 'nzm__check' }, h('input', { type: 'checkbox', checked: true, onchange: e => { summary = e.currentTarget.checked; changed(); } }), 'خلاصه کوتاه زیر هر تیتر');
    const audioBox = h('label', { class: 'nzm__check' }, h('input', { type: 'checkbox', checked: true, onchange: e => { audio = e.currentTarget.checked; } }), 'موسیقی ملایم (ساخته‌شده روی همین دستگاه، بدون حق نشر)');
    const info = h('p', { class: 'nzm__label nzm-day__info' });
    const warn = h('p', { class: 'nzm-day__warn', role: 'note', hidden: true });
    const make = btn('ساخت ریلز خبرهای روز', 'nzm__btn--main', () => build(), { disabled: true });
    const coverB = btn('کاور و استوری مرور', 'nzm__btn--wide', () => makeStill(), { disabled: true });
    const cancel = btn('لغو', '', () => { if (st.abort) st.abort.abort(); }, { hidden: true });
    const bar = h('progress', { max: 100, value: 0, class: 'nzm__progress', hidden: true, 'aria-label': 'پیشرفت ساخت ویدئو' });
    const result = h('div', { class: 'nzm__actions', hidden: true });
    side.append(
      h('h3', {}, 'روز'), dayChips, h('p', { class: 'nzm-day__note', hidden: true }),
      h('div', { class: 'nzm-day__bar' }, countLine, h('div', { class: 'nzm-day__bulk' }, allB, noneB)), list,
      h('p', { class: 'nzm__label' }, 'ثانیه برای هر خبر'), perChips, sumBox, audioBox, info, warn,
      h('div', { class: 'nzm__actions' }, make, coverB, cancel), bar, result,
      h('p', { class: 'nzm__help' }, 'ترتیب فهرست همان ترتیب ریلز است (با دکمه‌های بالا/پایین یا کشیدن دستگیره). عکس واقعی هر خبر با حرکت آرام نمایش داده می‌شود و خبرهای بی‌عکس جلد طراحی‌شده می‌گیرند. متن‌ها بیرون از محدوده دکمه‌ها و کپشن اینستاگرام می‌مانند. تا پایان ساخت، این صفحه را باز نگه دار.'));
    const note = side.querySelector('.nzm-day__note');

    function pickDay(key) {
      day = key;
      const d = days.find(x => x.key === key) || M.dayInfo(key, at);
      dayChips.querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.day === key)));
      daySelect.value = older.some(x => x.key === key) ? key : '';
      sub.textContent = d.label + (d.date ? '، ' + d.date : '');
      stories = M.dayStories(raw, key, { now: at }).map(articleFromApi);
      byId = new Map(stories.map(s => [s.id, s]));
      sel = M.selInit(stories.map(s => s.id));
      paintList(); changed();
    }
    function thumb(it) {
      const desk = M.deskOf(it.category);
      if (it.image) return h('span', { class: 'nzm-day__thumb' }, h('img', { src: it.image, alt: '', loading: 'lazy', decoding: 'async', onerror: e => { e.currentTarget.replaceWith(h('i', { class: 'nzm-day__cover', style: 'background:linear-gradient(135deg,' + desk.g[0] + ',' + desk.g[1] + ' 55%,' + desk.g[2] + ')' }, h('b', {}, it.place || desk.name))); } }));
      return h('span', { class: 'nzm-day__thumb' }, h('i', { class: 'nzm-day__cover', style: 'background:linear-gradient(135deg,' + desk.g[0] + ',' + desk.g[1] + ' 55%,' + desk.g[2] + ')' }, h('b', {}, it.place || desk.name)));
    }
    function paintList() {
      const chosen = M.selChosen(sel);
      countLine.textContent = fa(stories.length) + ' خبر، ' + fa(chosen.length) + ' انتخاب‌شده';
      allB.disabled = chosen.length === stories.length; noneB.disabled = chosen.length === 0;
      if (!stories.length) {
        const d = days.find(x => x.key === day);
        list.replaceChildren(h('li', { class: 'nzm-day__empty' }, d && d.rel === 'today' ? 'امروز (به وقت تهران) هنوز خبری منتشر نشده است. «دیروز» یا یکی از روزهای اخیر را انتخاب کن.' : 'در این روز خبری منتشر نشده است.'));
        return;
      }
      list.replaceChildren(...sel.order.map((id, i) => {
        const it = byId.get(id), desk = M.deskOf(it.category), on = sel.picked.has(id), pos = chosen.indexOf(id);
        const meta = [it.categoryName || desk.name, it.place, M.tehranTime(it.date) ? 'ساعت ' + M.tehranTime(it.date) : ''].filter(Boolean).join(' • ');
        const cb = h('input', { type: 'checkbox', checked: on, 'aria-label': 'گنجاندن در ریلز: ' + it.title, onchange: e => { sel = M.selToggle(sel, id, e.currentTarget.checked); paintList(); changed(); } });
        const up = btn('▲', 'nzm-day__mv', () => { sel = M.selMove(sel, id, -1); paintList(); focusRow(id, 'up'); changed(); }, { 'aria-label': 'بالاتر: ' + it.title, disabled: i === 0, 'data-mv': 'up' });
        const down = btn('▼', 'nzm-day__mv', () => { sel = M.selMove(sel, id, 1); paintList(); focusRow(id, 'down'); changed(); }, { 'aria-label': 'پایین‌تر: ' + it.title, disabled: i === sel.order.length - 1, 'data-mv': 'down' });
        const grip = h('span', { class: 'nzm-day__grip', 'aria-hidden': 'true', title: 'برای جابه‌جایی بکش' });
        const row = h('li', { class: 'nzm-day__row' + (on ? ' is-on' : ''), 'data-id': id, style: '--dc:' + desk.ink },
          grip,
          h('label', { class: 'nzm-day__pick' }, cb, thumb(it), h('span', { class: 'nzm-day__text' }, h('b', {}, it.title), h('small', {}, meta))),
          h('span', { class: 'nzm-day__pos', 'aria-hidden': 'true' }, on ? fa(pos + 1) : ''),
          h('span', { class: 'nzm-day__moves' }, up, down));
        dragify(row, grip);
        return row;
      }));
    }
    function focusRow(id, which) { const b = list.querySelector('[data-id="' + CSS.escape(id) + '"] [data-mv="' + which + '"]'); if (b && !b.disabled) b.focus(); else { const r = list.querySelector('[data-id="' + CSS.escape(id) + '"] input'); if (r) r.focus(); } }
    // Pointer drag on the grip (mouse and touch); the DOM row moves live and the order is read back on release.
    function dragify(row, grip) {
      grip.addEventListener('pointerdown', e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); row.classList.add('is-drag');
        const move = ev => {
          const rows = [...list.children].filter(r => r !== row);
          const next = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
          if (next) { if (row.nextSibling !== next) list.insertBefore(row, next); } else if (list.lastChild !== row) list.append(row);
          const box = list.getBoundingClientRect();
          if (ev.clientY > box.bottom - 30) list.scrollTop += 12; else if (ev.clientY < box.top + 30) list.scrollTop -= 12;
        };
        const end = () => {
          grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
          row.classList.remove('is-drag');
          const order = [...list.children].map(r => r.dataset.id);
          sel = { order, picked: new Set(sel.picked) };
          paintList(); changed();
        };
        grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
      });
    }
    let changeTimer = 0;
    function changed() { clearTimeout(changeTimer); changeTimer = setTimeout(prepare, 160); }
    let plan = null, subject = null;
    async function prepare() {
      const token = ++st.token; stopAnim(); result.hidden = true; st.made = null;
      const chosen = M.selChosen(sel).map(id => byId.get(id));
      const total = M.roundupDuration(chosen.length, per), limit = M.roundupLimit(per);
      info.textContent = chosen.length ? 'مدت ریلز: ' + fa(Math.round(total)) + ' ثانیه (' + fa(chosen.length) + ' خبر، هر کدام ' + fa(per) + ' ثانیه)' : 'دست‌کم یک خبر را انتخاب کن.';
      warn.hidden = true;
      if (chosen.length > limit) { warn.hidden = false; warn.className = 'nzm-day__warn is-block'; warn.textContent = 'اینستاگرام ریلز بلندتر از ۹۰ ثانیه را نمی‌پذیرد: با ' + fa(per) + ' ثانیه برای هر خبر حداکثر ' + fa(limit) + ' خبر جا می‌شود. چند خبر را بردار یا ثانیه کمتری انتخاب کن.'; }
      else if (total > M.ROUNDUP.warn) { warn.hidden = false; warn.className = 'nzm-day__warn'; warn.textContent = 'ریلز بیش از ۶۰ ثانیه است؛ ریلزهای کوتاه‌تر معمولاً بیشتر دیده می‌شوند. (حداکثر اینستاگرام ۹۰ ثانیه)'; }
      const ok = chosen.length > 0 && chosen.length <= limit;
      make.disabled = !ok || !support; coverB.disabled = !chosen.length;
      if (!chosen.length) { stage.replaceChildren(h('p', { class: 'nzm-day__stage-note' }, stories.length ? 'خبری انتخاب نشده است.' : 'خبری برای این روز نیست.')); plan = null; return; }
      status.textContent = 'در حال آماده‌سازی تصاویر…';
      const items = await Promise.all(chosen.slice(0, limit).map(async it => Object.assign({}, it, { art: await artOf(it) })));
      if (token !== st.token) return;
      subject = { day, now: at, items, per, summary };
      const cv = stage.querySelector('canvas.nzm__canvas') || h('canvas', { width: 540, height: 960, class: 'nzm__canvas', 'aria-label': 'پیش‌نمایش زنده ریلز خبرهای روز' });
      if (!cv.isConnected) stage.replaceChildren(cv);
      const ctx = cv.getContext('2d', { alpha: false });
      plan = M.planRoundup(subject, M.measurer(ctx), { per, summary });
      const photos = items.filter(x => x.art && x.art.kind === 'photo').length;
      status.textContent = support ? 'پیش‌نمایش زنده؛ ' + (photos ? fa(photos) + ' عکس واقعی' : 'بدون عکس واقعی') + (items.length - photos ? '، ' + fa(items.length - photos) + ' جلد طراحی‌شده' : '') : 'این مرورگر ساخت ویدئو را پشتیبانی نمی‌کند؛ پیش‌نمایش و کاور در دسترس است. Chrome یا Safari تازه را امتحان کن.';
      const t0 = performance.now();
      const frame = nowT => {
        if (token !== st.token || !dialog.open) return;
        M.renderRoundupFrame(ctx, subject, plan, ((nowT - t0) / 1000) % plan.duration);
        st.anim = requestAnimationFrame(frame);
      };
      st.anim = requestAnimationFrame(frame);
    }
    const capText = () => M.roundupCaption(subject || { day, now: at, items: [] });
    async function build() {
      if (!support || !subject || !plan) return;
      const token = st.token; stopAnim();
      const ac = st.abort = new AbortController();
      make.disabled = coverB.disabled = true; cancel.hidden = false; bar.hidden = false; bar.value = 0; result.hidden = true;
      list.inert = true;
      status.textContent = support.mode === 'mp4' ? 'در حال ساخت ویدئو…' : 'در حال ضبط ویدئو (هم‌زمان با پخش)…';
      try {
        const made = st.made = await M.makeRoundupReel(subject, { audio, per, summary, signal: ac.signal, onProgress: p => { bar.value = p; status.textContent = 'ساخت ویدئو: ' + fa(p) + '٪'; } });
        if (token !== st.token) return;
        const u = URL.createObjectURL(made.file); st.urls.push(u);
        stage.replaceChildren(h('video', { src: u, controls: true, playsinline: true, loop: true, class: 'nzm__video', 'aria-label': 'ریلز ساخته‌شده خبرهای روز' }));
        result.replaceChildren(
          btn('اشتراک ویدئو', 'nzm__btn--main', async () => { const copied = await copyText(capText()).catch(() => false); share([made.file], { title: 'نبض ساردو' }, () => { download(made.file); status.textContent = 'ویدئو ذخیره شد' + (copied ? ' • کپشن کپی شد' : ''); }); }),
          btn('ذخیره ' + (made.file.type.includes('mp4') ? 'MP4' : 'WebM'), '', () => download(made.file)),
          btn('کپی کپشن', '', async () => { status.textContent = (await copyText(capText())) ? 'کپشن (فهرست تیترها و نشانی سایت) کپی شد.' : 'کپی انجام نشد.'; }),
          btn('پیش‌نمایش زنده', '', () => prepare()));
        result.hidden = false;
        status.textContent = 'ریلز آماده است: ' + fa(Math.round(made.plan.duration)) + ' ثانیه، ' + fa(made.plan.scenes.length) + ' خبر، ' + (made.file.type.includes('mp4') ? 'MP4 (H.264)' : 'WebM') + (made.audio ? '، با صدا' : audio ? '، بی‌صدا (این مرورگر صدای AAC نمی‌سازد)' : '، بی‌صدا') + '، ' + fa((made.file.size / 1048576).toFixed(1)) + ' مگابایت';
      } catch (e) {
        if (token !== st.token) return;
        status.textContent = e && e.name === 'AbortError' ? 'ساخت لغو شد.' : e && e.message === 'page-hidden' ? 'صفحه پنهان شد و ضبط متوقف شد؛ دوباره بساز و صفحه را باز نگه دار.' : 'ساخت ویدئو انجام نشد؛ دوباره امتحان کن.';
        if (!(e && e.name === 'AbortError')) console.warn('roundup reel failed', e);
        prepare();
      } finally { list.inert = false; cancel.hidden = true; bar.hidden = true; st.abort = null; make.disabled = !(plan && support); coverB.disabled = !subject; }
    }
    async function makeStill() {
      if (!subject) return;
      const token = ++st.token; stopAnim(); coverB.disabled = true; status.textContent = 'در حال ساخت کاور…';
      try {
        const file = await M.roundupStillFile(subject);
        if (token !== st.token) return;
        const u = URL.createObjectURL(file); st.urls.push(u);
        stage.replaceChildren(h('img', { src: u, class: 'nzm__img nzm__img--story', alt: 'کاور و استوری مرور خبرهای روز' }));
        result.replaceChildren(
          btn('اشتراک استوری', 'nzm__btn--main', () => share([file], null, () => { download(file); status.textContent = 'تصویر ذخیره شد.'; })),
          btn('ذخیره PNG', '', () => download(file)),
          btn('کپی کپشن', '', async () => { status.textContent = (await copyText(capText())) ? 'کپشن کپی شد.' : 'کپی انجام نشد.'; }),
          btn('پیش‌نمایش ریلز', '', () => prepare()));
        result.hidden = false;
        status.textContent = 'کاور ۱۰۸۰×۱۹۲۰ آماده است؛ هم استوری است و هم کاور ریلز (بخش میانی ۳:۴ برای شبکه پروفایل).';
      } catch (e) { if (token === st.token) status.textContent = 'ساخت کاور انجام نشد.'; console.warn('roundup still failed', e); }
      finally { coverB.disabled = !subject; }
    }

    support = await M.videoSupport().catch(() => null);
    if (support && support.mode === 'mp4' && !support.audio) { audio = false; const i = audioBox.querySelector('input'); i.checked = false; i.disabled = true; audioBox.lastChild.textContent = 'این مرورگر صدای AAC نمی‌سازد؛ ویدئو بی‌صدا ساخته می‌شود.'; }
    if (!support) audioBox.hidden = true;
    // Default day: today when it has stories, otherwise the newest day that does (with a note).
    const today = days.find(d => d.rel === 'today'), first = days.find(d => d.count > 0);
    if (today && today.count) pickDay(today.key);
    else if (first) { pickDay(first.key); note.hidden = false; note.textContent = 'امروز (به وقت تهران) هنوز خبری منتشر نشده؛ ' + (first.rel === 'yesterday' ? 'خبرهای دیروز' : 'آخرین روز دارای خبر') + ' انتخاب شد.'; }
    else pickDay(today ? today.key : M.tehranDay(at));
    return api;
  }

  /* ------------------------------------------------------------------ bindings */
  function articleInput() {
    const root = document.querySelector('[data-article-root]');
    if (!root) return null;
    const M = global.NabzMedia;
    if (M && M.fromArticleRoot) return M.fromArticleRoot(root);
    return null;
  }
  async function openFromPage(tab, trigger) {
    try {
      await loadEngine();
      const input = articleInput();
      if (input) await open(input, { tab, returnFocus: trigger });
    } catch (e) { console.warn('media studio unavailable', e); }
  }
  // The admin share-kit page: render its Story poster inline (it used to wait forever) and open the full studio.
  async function mountShareKit(box) {
    if (box.dataset.nzmMounted) return; box.dataset.nzmMounted = '1';
    ensureCss();
    const preview = box.querySelector('[data-share-kit-story-preview]'), shareB = box.querySelector('[data-share-kit-story-share]'), saveB = box.querySelector('[data-share-kit-story-download]');
    const ds = box.dataset;
    const url = ds.storyUrl ? new URL(ds.storyUrl, location.origin).href : location.origin;
    const input = { title: ds.storyTitle || '', lead: ds.storyLead || '', categoryName: ds.storyCategory || '', category: ds.storyCategoryId || '', place: ds.storyLocation || '', image: ds.storyImage || '', date: ds.storyDate || '', url, code: url.split('/').pop(), paragraphs: [] };
    try {
      const M = await loadEngine();
      const art = await M.loadArt(input.image).catch(() => ({ kind: 'none' }));
      const file = await M.stillFile(input, art, { format: 'story', variant: 'glass' });
      const u = URL.createObjectURL(file);
      if (preview) preview.replaceChildren(h('img', { src: u, alt: 'پیش‌نمایش استوری', class: 'nzm__kit-img' }));
      if (shareB) { shareB.disabled = false; shareB.addEventListener('click', () => share([file], null, () => download(file))); }
      if (saveB) { saveB.disabled = false; saveB.addEventListener('click', () => download(file)); }
    } catch (e) { if (preview) preview.textContent = 'ساخت استوری در این مرورگر انجام نشد.'; console.warn('share-kit story failed', e); }
    const actions = box.querySelector('.share-kit-story-actions') || box;
    actions.append(h('button', { type: 'button', class: 'btn ghost', onclick: e => open(input, { tab: 'reel', returnFocus: e.currentTarget }) }, 'ریلز، پست و استوری‌های دیگر'));
    actions.append(h('button', { type: 'button', class: 'btn ghost', 'data-daily-reel': '', onclick: e => { e.stopPropagation(); openDaily({ returnFocus: e.currentTarget }); } }, 'ریلز خبرهای روز'));
  }
  function bind() {
    document.addEventListener('click', e => {
      const d = e.target && e.target.closest && e.target.closest('[data-daily-reel]');
      if (d) { e.preventDefault(); openDaily({ returnFocus: d }).catch(err => console.warn('daily reel unavailable', err)); return; }
      const t = e.target && e.target.closest && e.target.closest('[data-article-media-studio],[data-article-instagram-post],[data-article-text-story]');
      if (!t) return;
      e.preventDefault();
      const tab = t.hasAttribute('data-article-text-story') ? 'fulltext' : t.hasAttribute('data-article-instagram-post') ? 'post' : (t.getAttribute('data-article-media-studio') || 'reel');
      openFromPage(tab, t);
    });
    document.querySelectorAll('[data-share-kit-story]').forEach(mountShareKit);
    document.querySelectorAll('[data-article-media-studio],[data-article-instagram-post],[data-article-text-story]').forEach(b => { b.disabled = false; b.removeAttribute('aria-disabled'); });
    document.querySelectorAll('[data-daily-reel]').forEach(b => { b.hidden = false; b.disabled = false; b.removeAttribute('aria-disabled'); });
  }
  global.NabzMediaStudio = { open: (input, opts) => loadEngine().then(() => open(input, opts)), openDaily: opts => loadEngine().then(() => openDaily(opts)), fromApiArticle: articleFromApi, coverPhoto };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true }); else bind();
})(typeof globalThis !== 'undefined' ? globalThis : this);
