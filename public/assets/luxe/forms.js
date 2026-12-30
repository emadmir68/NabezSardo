/* Nabz Sardo "Vision Glass 2027" — reader forms (contact, citizen news).
   Progressive enhancement: without this file the forms post natively to /contact and /send-news.
   With it they keep the live JSON contract of the earlier reader app: POST /api/gemini/contact and
   /api/gemini/citizen, the same fields, client checks, Persian messages and the Turnstile check when
   the site has a key (read from /api/gemini/config at submit time). */
(() => {
  'use strict';
  const d = document;
  const FAILURE = 'ارتباط با سامانه اصلی برقرار نشد؛ هیچ تغییری ذخیره نشده است.';
  const ERRORS = {
    'auth-required': 'نشست منقضی شده است. صفحه را تازه کنید و دوباره ارسال کنید.',
    'origin-required': 'درخواست از سوی این مرورگر تأیید نشد. صفحه را یک‌بار تازه کنید و دوباره تلاش کنید؛ هیچ تغییری ذخیره نشده است.',
    'cross-site-request': 'درخواست از نشانی دیگری ارسال شده و پذیرفته نشد. از خود سایت nabzesardo.ir دوباره تلاش کنید؛ هیچ تغییری ذخیره نشده است.',
    'turnstile-required': 'تأیید امنیتی کامل نشد. صفحه را تازه کنید و دوباره ارسال کنید.',
    'service-temporarily-unavailable': 'سامانه موقتاً در دسترس نیست. چند ثانیه دیگر دوباره تلاش کنید؛ هیچ تغییری ذخیره نشده است.',
    'message-too-short': 'نام، راه ارتباطی، موضوع و متن پیام را کامل بنویسید (متن پیام دست‌کم ۱۰ نویسه).',
    'report-too-short': 'تیتر دست‌کم ۸ و شرح گزارش دست‌کم ۲۴ نویسه باشد.',
    'image-too-large': 'حجم تصویر باید کمتر از ۴ مگابایت باشد.',
    'invalid-submission': 'ارسال پذیرفته نشد. صفحه را تازه کنید و دوباره تلاش کنید.',
    'invalid-payload': 'اطلاعات فرم کامل دریافت نشد. صفحه را تازه کنید و دوباره تلاش کنید.'
  };
  const failure = (status, code) => {
    const raw = String(code || '').trim();
    if (ERRORS[raw]) return ERRORS[raw];
    if (/[\u0600-\u06FF]/.test(raw)) return raw;
    if (status === 403) return 'دسترسی به این عملیات تأیید نشد. صفحه را تازه کنید؛ اگر تکرار شد، دوباره تلاش کنید. هیچ تغییری ذخیره نشده است.';
    if (status === 429) return 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.';
    if (status === 413) return 'حجم درخواست بیش از حد مجاز است.';
    if (status >= 500) return 'خطای موقت سامانه؛ چند ثانیه دیگر دوباره تلاش کنید. هیچ تغییری ذخیره نشده است.';
    return '';
  };

  async function readJson(res) {
    const text = await res.text().catch(() => '');
    try { return JSON.parse(text); } catch { return { error: /[\u0600-\u06FF]/.test(text) ? text.trim().slice(0, 300) : '' }; }
  }

  /* Turnstile: same flow as before (site key from the public config; nothing to do when it is empty). */
  async function turnstileToken() {
    const config = await fetch('/api/gemini/config', { cache: 'no-store', credentials: 'same-origin' });
    if (!config.ok) throw new Error('تنظیمات امنیتی سایت قابل دریافت نیست.');
    const { turnstileSiteKey } = await config.json().catch(() => ({}));
    if (!turnstileSiteKey) return '';
    if (!window.turnstile) {
      await new Promise((resolve, reject) => {
        const s = d.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error('بارگذاری تأیید امنیتی انجام نشد.'));
        d.head.appendChild(s);
      });
    }
    return new Promise((resolve, reject) => {
      const overlay = d.createElement('div');
      overlay.className = 'nz-verify';
      overlay.innerHTML = '<div class="nz-verify__panel nz-glass" role="dialog" aria-modal="true" aria-label="تأیید امنیتی"><p>لطفاً تأیید امنیتی ارسال را تکمیل کنید.</p><div data-mount></div><button type="button" class="nz-btn nz-btn--ghost">انصراف</button></div>';
      d.body.appendChild(overlay);
      let settled = false;
      const finish = (value, error) => {
        if (settled) return; settled = true; overlay.remove();
        value ? resolve(value) : reject(error || new Error('تأیید امنیتی لغو شد.'));
      };
      overlay.querySelector('button').addEventListener('click', () => finish(undefined, new Error('ارسال لغو شد.')));
      try {
        window.turnstile.render(overlay.querySelector('[data-mount]'), {
          sitekey: turnstileSiteKey, theme: 'light',
          callback: t => finish(t),
          'error-callback': () => finish(undefined, new Error('تأیید امنیتی موفق نبود.')),
          'expired-callback': () => finish(undefined, new Error('تأیید امنیتی منقضی شد.'))
        });
      } catch { finish(undefined, new Error('تأیید امنیتی در دسترس نیست.')); }
    });
  }

  async function post(url, payload) {
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await readJson(res);
    return { res, data };
  }

  /* Editorial policy check for citizen reports (advertising, advertorials, obituaries), as before. */
  const POLICY = [
    [['مراسم ترحیم', 'اطلاعیه ترحیم', 'مجلس ترحیم', 'مراسم ختم', 'مجلس ختم', 'مراسم تشییع', 'مراسم تدفین', 'مراسم چهلم', 'مراسم هفتم', 'مراسم سوم', 'سالگرد درگذشت', 'اطلاعیه فوت', 'اعلامیه فوت', 'آگهی ترحیم', 'پیام تسلیت درگذشت', 'انالله و انا الیه راجعون', 'انا لله و انا الیه راجعون', 'obituary', 'funeral notice'],
      'بر اساس منشور تحریریه نبض ساردو، انتشار اطلاعیه‌های ترحیم، آگهی فوت و مراسم ختم در سایت و صف پایش مجاز نیست.'],
    [['رپورتاژ', 'رپرتاژ', 'رپورتاژ آگهی', 'محتوای تبلیغاتی', 'advertorial', 'paid partnership', 'sponsored post'],
      'انتشار رپورتاژ و محتوای سفارشی تبلیغاتی در نبض ساردو ممنوع است.'],
    [['آگهی تبلیغاتی', 'آگهی فروش', 'تبلیغاتی', 'فروش ویژه', 'تخفیف استثنایی', 'تور ارزان', 'ثبت آگهی', 'شماره تماس جهت سفارش', 'sponsored ad', 'promotional offer'],
      'انتشار آگهی تبلیغاتی و محتوای تجاری در جریان خبری و صف پایش نبض ساردو مجاز نیست.']
  ];
  const norm = s => String(s || '').toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim();
  function policyMessage(parts) {
    const text = norm(parts.filter(Boolean).join(' '));
    if (!text) return '';
    for (const [words, message] of POLICY) if (words.some(w => text.includes(norm(w)))) return message;
    return '';
  }

  function setup(form) {
    const kind = form.dataset.nzForm;
    const card = form.closest('.nz-formcard');
    const done = card && card.querySelector('[data-form-done]');
    const errorBox = form.querySelector('[data-form-error]');
    const submit = form.querySelector('[type="submit"]');
    const label = submit && submit.querySelector('span');
    const idle = label ? label.textContent : '';
    const showError = msg => {
      if (!errorBox) return;
      errorBox.textContent = msg || '';
      errorBox.hidden = !msg;
      if (msg) errorBox.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    const busy = on => {
      if (!submit) return;
      submit.disabled = on;
      if (label) label.textContent = on ? (submit.dataset.busy || idle) : idle;
    };
    const success = () => {
      form.reset();
      clearImage();
      showError('');
      form.hidden = true;
      if (done) { done.hidden = false; done.focus({ preventScroll: true }); done.scrollIntoView({ block: 'center' }); }
    };
    const again = done && done.querySelector('[data-form-again]');
    if (again) again.addEventListener('click', e => {
      e.preventDefault();
      done.hidden = true; form.hidden = false;
      if (location.search) history.replaceState(null, '', location.pathname);
      const first = form.querySelector('input:not([name="website"]),textarea');
      if (first) first.focus();
    });

    /* Image attachment (citizen form): images only, at most 4 MB, sent as a data URL like before. */
    let imageDataUrl;
    const file = form.querySelector('input[type="file"]');
    const drop = form.querySelector('[data-drop]');
    const preview = form.querySelector('[data-drop-preview]');
    function clearImage() {
      imageDataUrl = undefined;
      if (file) file.value = '';
      if (preview) { preview.hidden = true; const img = preview.querySelector('img'); if (img) img.removeAttribute('src'); }
      if (drop) drop.hidden = false;
    }
    if (file && kind === 'citizen') {
      file.addEventListener('change', () => {
        const f = file.files && file.files[0];
        if (!f) return;
        if (!/^image\/(jpeg|png|webp|gif)$/i.test(f.type)) { clearImage(); showError('فقط فرمت‌های استاندارد تصویر (JPG، PNG یا WebP) مجاز است.'); return; }
        if (f.size > 4 * 1024 * 1024) { clearImage(); showError('حجم تصویر باید کمتر از ۴ مگابایت باشد.'); return; }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result !== 'string') return;
          imageDataUrl = reader.result;
          showError('');
          if (preview) { preview.querySelector('img').src = imageDataUrl; preview.hidden = false; }
          if (drop) drop.hidden = true;
        };
        reader.readAsDataURL(f);
      });
      if (drop) {
        ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, () => drop.classList.add('is-over')));
        ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('is-over')));
      }
      const remove = form.querySelector('[data-drop-remove]');
      if (remove) remove.addEventListener('click', () => { clearImage(); if (file) file.focus(); });
    }

    const val = name => { const el = form.elements[name]; return el ? String(el.value || '') : ''; };

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (submit && submit.disabled) return;
      showError('');
      if (kind === 'contact') {
        const name = val('name').trim(), message = val('message').trim();
        if (!name || !message) return;
        busy(true);
        try {
          const turnstile = await turnstileToken();
          const { res, data } = await post('/api/gemini/contact', {
            name, contact: val('contact').trim(), subject: val('subject').trim() || 'پیام به تحریریه', message,
            turnstileToken: turnstile, website: val('website')
          });
          if (res.ok && data.ok === true) success();
          else showError(failure(res.status, data.error) || 'ارسال پیام تأیید نشد؛ دوباره تلاش کنید.');
        } catch (err) { showError(err instanceof Error && err.message ? err.message : FAILURE); }
        finally { busy(false); }
        return;
      }
      // citizen report
      const title = val('headline').trim(), description = val('details').trim();
      if (title.length < 8) { showError('لطفاً تیتر یا موضوع خبر را حداقل در ۸ کاراکتر بنویسید.'); return; }
      if (description.length < 24) { showError('شرح گزارش کوتاه است؛ لطفاً جزئیات مکان و زمان رویداد را کامل‌تر وارد کنید.'); return; }
      const blocked = policyMessage([title, description]);
      if (blocked) { showError(blocked); return; }
      const region = form.elements.location && form.elements.location.selectedOptions[0];
      const contact = val('phone').trim();
      const payload = {
        title, description,
        region: (region && region.dataset.id) || 'sarduiyeh',
        category: val('category') || 'sarduiyeh',
        reporterName: val('name').trim() || 'شهروند خبرنگار ناشناس',
        contact: contact || undefined,
        imageDataUrl,
        id: 'cit-' + Date.now(), submittedAt: new Date().toISOString(), status: 'pending'
      };
      busy(true);
      try {
        const turnstile = await turnstileToken();
        const { res, data } = await post('/api/gemini/citizen', { ...payload, turnstileToken: turnstile, website: val('website') });
        if (res.ok && data.ok === true) success();
        else showError(failure(res.status, data.error) || 'خبر مردمی ذخیره نشد. لطفاً دوباره تلاش کنید.');
      } catch (err) { showError(err instanceof Error && err.message ? err.message : FAILURE); }
      finally { busy(false); }
    });
  }

  d.querySelectorAll('form[data-nz-form]').forEach(setup);
})();
