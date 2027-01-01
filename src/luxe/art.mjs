// Nabz Sardo "Vision Glass 2027" artwork: the glass pulse mark, the masthead heartbeat and the motifs of the designed glass covers.
// Motifs are abstract line drawings (Persian geometry, contour lines, rain, arches…) drawn in white
// over the desk's colour field. Emitted once per page as <symbol>s and referenced with <use>.

const S = 'fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"';

// An irregular "highland" outline, scaled into contour rings for the Sardouiyeh desk.
const BLOB = 'M0-100 C40-98 78-80 96-44 C112-10 104 30 82 58 C58 90 18 104-22 98 C-60 92-92 66-104 30 C-116-8-100-50-70-78 C-50-94-24-101 0-100Z';
const rings = (n, step, start) => Array.from({ length: n }, (_, i) => `<path d="${BLOB}" transform="scale(${(start + i * step).toFixed(2)})" opacity="${(0.62 - i * 0.045).toFixed(2)}"/>`).join('');
const circles = (n, step, start) => Array.from({ length: n }, (_, i) => `<circle r="${start + i * step}" opacity="${(0.6 - i * 0.05).toFixed(2)}"/>`).join('');
const fan = (n) => Array.from({ length: n }, (_, i) => { const t = (-82 + (i * 164) / (n - 1)) * Math.PI / 180; return `<path d="M0 0 Q${(Math.sin(t) * 210).toFixed(1)} ${(-Math.cos(t) * 150).toFixed(1)} ${(Math.sin(t) * 420).toFixed(1)} ${(-Math.cos(t) * 330 + 40).toFixed(1)}" opacity="${(0.25 + 0.3 * Math.cos(t)).toFixed(2)}"/>`; }).join('');
const arches = (n) => Array.from({ length: n }, (_, i) => { const w = 70 + i * 34, h = 120 + i * 40; return `<path d="M${-w} 0 V${-h * 0.45} Q${-w} ${-h * 0.85} 0 ${-h} Q${w} ${-h * 0.85} ${w} ${-h * 0.45} V0" opacity="${(0.6 - i * 0.07).toFixed(2)}"/>`; }).join('');
const isobars = () => Array.from({ length: 12 }, (_, i) => { const y = 40 + i * 30, a = 46 + i * 5; return `<path d="M-20 ${y} C120 ${y - a} 220 ${y + a} 330 ${y} S520 ${y - a * 0.8} 620 ${y + 10}" opacity="${(0.18 + 0.42 * Math.sin((i + 1) / 13 * Math.PI)).toFixed(2)}"/>`; }).join('');
const rosette = () => { let d = ''; for (let i = 0; i < 12; i++) { const a = (i * 30) * Math.PI / 180, b = ((i * 30) + 150) * Math.PI / 180; d += `M${(Math.cos(a) * 150).toFixed(1)} ${(Math.sin(a) * 150).toFixed(1)} L${(Math.cos(b) * 150).toFixed(1)} ${(Math.sin(b) * 150).toFixed(1)} `; } return d; };

export const MOTIF_SPRITE = `<svg class="nz-sprite" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute">
<defs>
<pattern id="nzp-girih" width="60" height="60" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff" stroke-width="1"><path d="M30 8 L36 24 L52 30 L36 36 L30 52 L24 36 L8 30 L24 24Z"/><path d="M14.5 14.5 L30 21 L45.5 14.5 L39 30 L45.5 45.5 L30 39 L14.5 45.5 L21 30Z" opacity=".7"/><path d="M0 30H8M52 30H60M30 0V8M30 52V60" opacity=".7"/></g></pattern>
<radialGradient id="nzg-fade" cx="78%" cy="30%" r="80%"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<mask id="nzm-fade" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#nzg-fade)"/></mask>
</defs>
<symbol id="nz-girih" viewBox="0 0 600 400"><rect width="600" height="400" fill="url(#nzp-girih)" mask="url(#nzm-fade)" opacity=".9"/></symbol>
<symbol id="nz-contour" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(470 120) rotate(-12)">${rings(11, 0.42, 0.35)}</g></symbol>
<symbol id="nz-ripple" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(470 110)">${circles(10, 38, 22)}</g></symbol>
<symbol id="nz-rain" viewBox="0 0 600 400"><g ${S} stroke-width="1.25">${isobars()}</g></symbol>
<symbol id="nz-arch" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(455 400)">${arches(7)}</g></symbol>
<symbol id="nz-star" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(470 130)"><path d="${rosette()}" opacity=".55"/><circle r="150" opacity=".35"/><circle r="205" opacity=".2"/><circle r="72" opacity=".3"/></g></symbol>
<symbol id="nz-track" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(440 210)">${Array.from({ length: 7 }, (_, i) => `<rect x="${-120 - i * 26}" y="${-60 - i * 22}" width="${240 + i * 52}" height="${120 + i * 44}" rx="${60 + i * 22}" opacity="${(0.6 - i * 0.07).toFixed(2)}"/>`).join('')}</g></symbol>
<symbol id="nz-palm" viewBox="0 0 600 400"><g ${S} stroke-width="1.25" transform="translate(500 400)">${fan(15)}</g></symbol>
<symbol id="nz-pulse" viewBox="0 0 600 400"><g ${S} stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M-10 230 H300 L322 230 L338 160 L362 300 L384 196 L398 250 L410 230 H610" opacity=".7"/><path d="M-10 280 H610" opacity=".18"/><path d="M-10 180 H610" opacity=".18"/><path d="M-10 130 H610" opacity=".1"/><path d="M-10 330 H610" opacity=".1"/></g></symbol>
<symbol id="nz-quote" viewBox="0 0 600 400"><g ${S} stroke-width="1.2"><path d="M520 70 c-40 6-62 34-62 74 v58 h62 v-62 h-34 c2-22 14-36 34-40z M424 70 c-40 6-62 34-62 74 v58 h62 v-62 h-34 c2-22 14-36 34-40z" opacity=".55"/></g></symbol>
</svg>`;

// Motifs a story's cover may use: the desk's own first, then the shared family (so a row of one desk never repeats).
export const MOTIFS = ['girih', 'contour', 'ripple', 'rain', 'arch', 'star', 'track', 'palm', 'pulse'];

// The pulse mark: a glass gem (ocean → violet → rose) with a specular top edge and one white heartbeat line.
export const LOGO_MARK = `<svg class="nz-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="nzm-g" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#22c6e0"/><stop offset=".5" stop-color="#3f5ee8"/><stop offset="1" stop-color="#c447a0"/></linearGradient><linearGradient id="nzm-s" x1="24" y1="2" x2="24" y2="26" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect x="2" y="2" width="44" height="44" rx="14" fill="url(#nzm-g)"/><path d="M4 18 C4 8 10 3 22 3 H26 C38 3 44 8 44 18 C34 13 14 13 4 18Z" fill="url(#nzm-s)"/><rect x="2.5" y="2.5" width="43" height="43" rx="13.5" fill="none" stroke="#fff" stroke-opacity=".45"/><path d="M9 25.5 H16.5 L19.4 17.5 L24.6 32 L27.8 21.5 L29.8 25.5 H39" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// The masthead heartbeat: a long luminous line that beats once under the wordmark (drawn in CSS).
export const PULSE_LINE = `<svg class="nz-beat" viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="nzb-g" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7ee7ff" stop-opacity="0"/><stop offset=".22" stop-color="#7ee7ff"/><stop offset=".5" stop-color="#ffffff"/><stop offset=".78" stop-color="#ff9fd0"/><stop offset="1" stop-color="#ff9fd0" stop-opacity="0"/></linearGradient></defs><path class="nz-beat__base" d="M0 46 H520 L548 46 L566 14 L590 72 L612 30 L628 52 L642 46 H1200"/><path class="nz-beat__glow" d="M0 46 H520 L548 46 L566 14 L590 72 L612 30 L628 52 L642 46 H1200"/><path class="nz-beat__line" d="M0 46 H520 L548 46 L566 14 L590 72 L612 30 L628 52 L642 46 H1200"/></svg>`;
