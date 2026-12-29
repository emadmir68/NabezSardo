// Nabz Sardo "Luxe" artwork — restrained, abstract and monochrome.
// Fallback covers reference one hairline motif per category (<symbol>s emitted once per page);
// the masthead is built around a real photograph with a single champagne pulse hairline.

const S = 'fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"';

export const MOTIF_SPRITE = `<svg class="lx-sprite" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute">
<symbol id="m-mountain" viewBox="0 0 400 225"><g ${S} stroke-width="1"><path d="M-10 170 C60 150 90 120 150 128 S250 96 300 104 410 80 410 80" opacity=".55"/><path d="M-10 186 C60 166 100 140 160 146 S260 118 310 124 410 104 410 104" opacity=".42"/><path d="M-10 202 C70 184 110 160 170 164 S270 140 320 144 410 128 410 128" opacity=".32"/><path d="M-10 218 C80 202 120 182 180 184 S280 162 330 166 410 152 410 152" opacity=".22"/><path d="M-10 154 C50 134 80 100 140 110 S240 74 290 84 410 56 410 56" opacity=".3"/></g></symbol>
<symbol id="m-alert" viewBox="0 0 400 225"><g ${S} stroke-width="1"><circle cx="320" cy="60" r="28" opacity=".6"/><circle cx="320" cy="60" r="62" opacity=".42"/><circle cx="320" cy="60" r="100" opacity=".28"/><circle cx="320" cy="60" r="142" opacity=".18"/><circle cx="320" cy="60" r="188" opacity=".1"/></g></symbol>
<symbol id="m-weather" viewBox="0 0 400 225"><g ${S} stroke-width="1"><path d="M-10 60 Q200 20 410 70" opacity=".22"/><path d="M-10 90 Q200 48 410 100" opacity=".32"/><path d="M-10 120 Q200 78 410 130" opacity=".46"/><path d="M-10 150 Q200 110 410 160" opacity=".34"/><path d="M-10 180 Q200 142 410 190" opacity=".22"/></g></symbol>
<symbol id="m-people" viewBox="0 0 400 225"><defs><pattern id="lxp-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r=".9" fill="currentColor"/></pattern></defs><rect x="170" y="0" width="240" height="225" fill="url(#lxp-dots)" opacity=".35"/><path d="M170 0V225" ${S} opacity=".35"/></symbol>
<symbol id="m-dome" viewBox="0 0 400 225"><g ${S} stroke-width="1"><path d="M210 225 V120 A70 70 0 0 1 350 120 V225" opacity=".5"/><path d="M226 225 V124 A54 54 0 0 1 334 124 V225" opacity=".3"/><path d="M150 225 H410" opacity=".25"/></g></symbol>
<symbol id="m-girih" viewBox="0 0 400 225"><g ${S} stroke-width="1" transform="translate(300 112)"><path d="M0-96 L28-28 L96 0 L28 28 L0 96 L-28 28 L-96 0 L-28-28Z" opacity=".45"/><path d="M-68-68 L0-40 L68-68 L40 0 L68 68 L0 40 L-68 68 L-40 0Z" opacity=".3"/><circle r="120" opacity=".14"/></g></symbol>
<symbol id="m-sport" viewBox="0 0 400 225"><g ${S} stroke-width="1"><ellipse cx="300" cy="150" rx="200" ry="70" opacity=".2"/><ellipse cx="300" cy="150" rx="160" ry="52" opacity=".3"/><ellipse cx="300" cy="150" rx="120" ry="36" opacity=".42"/></g></symbol>
<symbol id="m-palm" viewBox="0 0 400 225"><g ${S} stroke-width="1"><path d="M160 225 L260 0" opacity=".18"/><path d="M200 225 L300 0" opacity=".28"/><path d="M240 225 L340 0" opacity=".4"/><path d="M280 225 L380 0" opacity=".28"/><path d="M320 225 L420 0" opacity=".18"/></g></symbol>
<symbol id="m-pulse" viewBox="0 0 400 225"><path d="M-10 140 H230 L246 140 L258 96 L274 172 L288 118 L298 150 L306 140 H410" ${S} stroke-width="1.2" opacity=".6"/></symbol>
<symbol id="m-quote" viewBox="0 0 400 225"><g ${S} stroke-width="1"><path d="M300 30 V195" opacity=".4"/><path d="M316 54 V171" opacity=".22"/></g></symbol>
</svg>`;

// Cinematic masthead: the photograph (Ken Burns), deep vignette, a fine light sweep, grain and one pulse hairline.
export function mastheadArt(src) {
  const photo = src ? `<div class="lx-sky__photo"><img src="${src}" alt="" fetchpriority="high" decoding="async" data-guard onerror="this.remove()"></div>` : '';
  return `<div class="lx-sky" aria-hidden="true">
${photo}
<div class="lx-sky__shade"></div>
<div class="lx-sky__sweep"></div>
<svg class="lx-pulse-line" viewBox="0 0 1600 120" preserveAspectRatio="none"><path d="M0 70 H980 L1012 70 L1030 28 L1054 108 L1072 50 L1086 82 L1100 70 H1600"/></svg>
<div class="lx-grain"></div>
</div>`;
}
export const MASTHEAD_ART = mastheadArt('');

export const LOGO_MARK = `<svg class="lx-logo-mark" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22.5" fill="none" stroke="currentColor" stroke-width="1" opacity=".55"/><path d="M9 25 H18 L21 17 L26 32 L29 21 L31 25 H39" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
