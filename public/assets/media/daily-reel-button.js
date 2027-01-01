/* Nabz Sardo — «ریلز خبرهای روز» button on listing pages. ~1 KB: the media studio and its engine load only when the
   button is pressed, so the archive and the home page stay as light as before. The button is server-rendered
   hidden and only shown where this browser can draw the Reel (canvas + dialog). */
(function () {
  'use strict';
  var d = document, SRC = '/assets/media/nabz-media-studio.js', V = (d.currentScript && d.currentScript.src.split('?')[1]) || '';
  function can() { try { return !!(window.HTMLDialogElement && d.createElement('canvas').getContext('2d') && window.fetch && window.Promise); } catch (e) { return false; } }
  var loading = null;
  function studio() {
    if (window.NabzMediaStudio && window.NabzMediaStudio.openDaily) return Promise.resolve(window.NabzMediaStudio);
    if (!loading) loading = new Promise(function (ok, no) {
      var s = d.createElement('script'); s.src = SRC + (V ? '?' + V : ''); s.async = true;
      s.onload = function () { window.NabzMediaStudio ? ok(window.NabzMediaStudio) : no(new Error('studio-missing')); };
      s.onerror = function () { loading = null; no(new Error('studio-load')); };
      d.head.appendChild(s);
    });
    return loading;
  }
  function init() {
    if (!can()) return;
    d.querySelectorAll('[data-daily-reel-lazy]').forEach(function (b) {
      b.hidden = false;
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        b.setAttribute('aria-busy', 'true');
        studio().then(function (S) { return S.openDaily({ returnFocus: b }); })
          .catch(function (err) { console.warn('daily reel unavailable', err); })
          .then(function () { b.removeAttribute('aria-busy'); });
      });
      // Warm the studio when the reader shows intent (hover/focus/touch), never on page load.
      ['pointerenter', 'focus', 'touchstart'].forEach(function (t) { b.addEventListener(t, function () { studio().catch(function () {}); }, { once: true, passive: true }); });
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
