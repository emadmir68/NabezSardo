// Nabz Sardo artwork: the pulse seal and the masthead heartbeat rule.
// Both are flat, single-colour drawings (no gradients, gloss or glow) so the brand reads as a printed
// newspaper mark, not an app icon. Colours come from currentColor / CSS so the same SVG works on the
// lapis masthead, the paper nav bar and the footer.

// The pulse seal: a solid pomegranate disc with one white heartbeat line.
export const LOGO_MARK = `<svg class="nz-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="22" fill="#c8283f"/><path d="M8 25 H16 L19.2 16.5 L24.6 32.5 L28 21 L30.2 25 H40" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// The masthead heartbeat: one thin rule that beats once in the middle, drawn in currentColor.
export const PULSE_LINE = `<svg class="nz-beat" viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="nz-beat__line" d="M0 46 H520 L548 46 L566 14 L590 72 L612 30 L628 52 L642 46 H1200"/></svg>`;
