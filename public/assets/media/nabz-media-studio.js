/* Nabz Sardo media studio — the one place readers and editors make a Reel, a Story poster, an Instagram post
 * or full-text Story pages from a story. Vision Glass UI; all rendering happens in this browser (nabz-media.js).
 * Entry points it serves (unchanged markup): [data-article-media-studio], [data-article-instagram-post],
 * [data-article-text-story] on article pages, [data-share-kit-story] on the admin share-kit page, and
 * window.NabzMediaStudio.open(input, {tab}) for the editors' React studio.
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
  function articleFromApi(a) {
    const t = v => (v && typeof v === 'object' ? String(v.fa || '') : String(v || ''));
    const body = Array.isArray(a.body && a.body.fa) ? a.body.fa : Array.isArray(a.body) ? a.body : String(t(a.body) || '').split(/\n+/);
    const img = String(a.coverImage || a.image || '');
    return {
      title: t(a.title), lead: t(a.deck || a.lead), paragraphs: body.map(String).filter(Boolean), body: body.join('\n\n'),
      category: a.category || a.categoryId || '', place: t(a.locationLabel) || REGIONS[a.region] || '', date: a.publishedAt || '',
      image: /\.svg(?:[?#]|$)/i.test(img) || /auto-cover-|placeholder|news-cover|editorial-v1/.test(img) ? '' : img,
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
        h('p', { class: 'nzm__help' }, 'متن‌ها خارج از محدوده دکمه‌ها و کپشن اینستاگرام می‌مانند. تا پایان ساخت، این صفحه را باز نگه دار.'));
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
  }
  function bind() {
    document.addEventListener('click', e => {
      const t = e.target && e.target.closest && e.target.closest('[data-article-media-studio],[data-article-instagram-post],[data-article-text-story]');
      if (!t) return;
      e.preventDefault();
      const tab = t.hasAttribute('data-article-text-story') ? 'fulltext' : t.hasAttribute('data-article-instagram-post') ? 'post' : (t.getAttribute('data-article-media-studio') || 'reel');
      openFromPage(tab, t);
    });
    document.querySelectorAll('[data-share-kit-story]').forEach(mountShareKit);
    document.querySelectorAll('[data-article-media-studio],[data-article-instagram-post],[data-article-text-story]').forEach(b => { b.disabled = false; b.removeAttribute('aria-disabled'); });
  }
  global.NabzMediaStudio = { open: (input, opts) => loadEngine().then(() => open(input, opts)), fromApiArticle: articleFromApi };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true }); else bind();
})(typeof globalThis !== 'undefined' ? globalThis : this);
