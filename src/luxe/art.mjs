// Nabz Sardo 2027 artwork: the pulse mark and the motifs of the designed typographic covers.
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

// The pulse mark: a rounded tile in the brand red with one heartbeat line.
// Motifs a story's cover may use: the desk's own first, then the shared family (so a row of one desk never repeats).
export const MOTIFS = ['girih', 'contour', 'ripple', 'rain', 'arch', 'star', 'track', 'palm', 'pulse'];

export const LOGO_MARK = `<svg class="nz-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect width="40" height="40" rx="11" fill="var(--brand)"/><path d="M7 21.5 H14 L16.6 14.5 L21.2 27.5 L24 18 L25.8 21.5 H33" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
