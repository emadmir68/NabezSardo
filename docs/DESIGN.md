---
version: 1
name: Nabz Sardo — Vision Glass · Kerman Light
description: Persian (RTL) local newsroom for Sardouiyeh, Jiroft and south Kerman. Spatial glass chrome floating on a living colour field whose colours come from the region itself — Kerman lapis and turquoise tilework, Jiroft saffron dusk and pomegranate. Colourful, premium and alive; never dark, never monochrome, never childish.
colors:
  lapis: "#1d3f8f"          # page base, deep brand blue (لاجورد)
  lapis-hi: "#2b55d9"       # links, current nav item, numerals
  lapis-ink: "#1a3384"      # hover ink on pearl surfaces
  firuzeh: "#0f9a9a"        # Kerman turquoise tile (فیروزه)
  firuzeh-hi: "#2cc7bd"
  saffron: "#f2a541"        # dusk light, separators, highlights — never behind white text (زعفرانی)
  anar: "#c8283f"           # pomegranate: «تازه‌ها», «ارسال خبر», breaking flags (انار)
  anar-deep: "#9c1533"
  ink: "#0c1733"            # headlines on pearl
  ink-2: "#273352"          # body on pearl
  ink-3: "#48536e"          # meta on pearl (≥4.5:1 on pearl)
  pearl: "rgba(255,255,255,.86)"  # reading surfaces
  selection: "#ffd98a"
typography:
  family: Vazirmatn (self-hosted variable 100–900, OFL), one family only
  wordmark: { size: "clamp(46px,6vw,88px)", weight: 900 }
  article-title: { size: "clamp(28px,3.2vw,44px)", weight: 800, lineHeight: 1.6 }
  lead-title: { size: "clamp(24px,2.5vw,36px)", weight: 800, lineHeight: 1.55 }
  section-title: { size: "clamp(24px,2.2vw,30px)", weight: 800 }
  card-title: { size: 17.5px, weight: 750, lineHeight: 1.75 }
  body-article: { size: "clamp(17px,1.35vw,19px)", weight: 400, lineHeight: 2.15, measure: 66ch }
  ui: { size: 15px, weight: 600 }
  meta: { size: 12.5–13.5px, weight: 500 }
  numerals: { ranked: "58px weight 250, tabular" }
spacing: [4, 8, 12, 16, 22, 28, 40, 56, 72]
radius: { xl: 32px, lg: 26px, md: 20px, sm: 14px, pill: 999px }
motion:
  ease: "cubic-bezier(.16,1,.3,1)  (ease-out-expo; no bounce)"
  quick: 0.22s
  base: 0.45s
---

# Nabz Sardo design system

Where it lives: `public/assets/luxe/nabz.css` (the Vision Glass base, live since PR #95) and
`public/assets/luxe/taste.css` (this refinement layer, loaded right after it). Both are static files served by the
assets binding, so the design costs the Worker no CPU. Desk and city palettes live in `src/luxe/data.mjs`.

## 1. Overview

The page is a **living colour field** (slow-drifting light in lapis, turquoise, saffron and a little pomegranate)
with **glass only where glass does a job**: the masthead controls, ticker, sticky navigation and the caption panel over
the lead photo all sit over moving colour, so frosted glass keeps them readable while letting the field show through.
Reading surfaces (cards, desk panels, the article body, the footer) are **pearl porcelain**: at least 86% white, with a
whisper of their desk's colour, so text always meets WCAG AA.

Colour is taken from the region's own material and light, not from a preset: Kerman's turquoise and lapis tilework,
the saffron dusk over the Halil river plain, and pomegranate. This replaced the violet/magenta "AI palette" of the
first Vision Glass pass.

There is **one authored motion moment**: the heartbeat line under the wordmark. Everything else is quiet —
cards lift a few pixels and decelerate; nothing bounces, sweeps or glows.

## 2. Colours

| Role | Token | Use |
|---|---|---|
| Page base | `lapis` #1d3f8f | body background under the colour field |
| Action, links | `lapis-hi` #2b55d9 | links, nav current item (gradient to `lapis`), numerals |
| Hover ink | `lapis-ink` #1a3384 | headline hover on pearl |
| Accent light | `saffron` #f2a541 | ticker separators, colour-field light, cover highlights. Never behind white text |
| Turquoise | `firuzeh` #0f9a9a / `firuzeh-hi` #2cc7bd | colour field, Sardouiyeh desk, facts tint |
| Urgency | `anar` #c8283f → `anar-deep` #9c1533 | «تازه‌ها» tab, «ارسال خبر», breaking flag |
| Text | `ink` / `ink-2` / `ink-3` | headline / body / meta on pearl |

Desk palettes (`src/luxe/data.mjs`, three stops `g1 g2 g3` plus an AA text colour `color`):
Sardouiyeh turquoise; incidents pomegranate→copper; weather sky→lapis; social lapis with saffron light;
politics lapis with copper light; culture saffron→pomegranate; sports green→turquoise; agriculture palm green→date
gold; short news lapis→turquoise; opinion copper→saffron. `g1` and `g3` stay deep enough for white cover words;
`g2` is the bright spot light.

Rules:
- White text only on `lapis`, `anar`, deep desk stops, or photos under a scrim. Measured: studio button
  (#b5500c→#9c1533) ≥4.5:1; call-to-action text sits on lapis, the turquoise/saffron light is on the far side.
- No gradient text anywhere. The wordmark is solid white with two offset shadows.
- No zero-offset coloured glow. Shadows are offset, soft and neutral (`rgba(6,12,32,…)`).

## 3. Typography

One family, **Vazirmatn** variable, self-hosted. Persian is **never letter-spaced** (tracking breaks the cursive joins);
every `letter-spacing` is 0. Hierarchy is made with size and weight steps: wordmark 900, titles 800, card titles 750,
UI 600, body 400, ranked numerals a light 250 for contrast against bold headlines. Headlines use `text-wrap: balance`.
Article body: 66ch measure, start-aligned (justified Persian opens rivers without kashida), line height 2.15.
Numbers in times, clocks and pagination are tabular.

Every font size is written `calc(Npx * var(--fs,1))` so the low-vision text-size setting (PR #99) scales text
without touching the grid.

## 4. Layout and spacing

12-column grid in a 1320px wrap (`min(1320px, 100% - 48px)`), 22px gutter. Section rhythm 56px; more space above a
heading than below it. Home: lead story (8 cols) + latest timeline (4), desk chips, bento of cards, most-read,
desk panels (2 columns), cities, briefs, call to action, footer. Phones collapse to one column at ≤760px; no
horizontal scrolling except the intentional nav/chip/ticker tracks.

## 5. Elevation and depth

| Level | Use | Shadow |
|---|---|---|
| 1 | chips, pagination | `0 1px 2px / 0 6px 14px -8px` |
| card | cards at rest | `0 1px 2px / 0 14px 26px -16px`; hover `0 20px 34px -18px` |
| 2 | glass chrome | `sh-2` three-layer soft |
| 3 | lead, hero, call to action | `sh-3` |

One elevation per element. A story inside a desk panel is content of that panel, not a second card (no nested cards).

## 6. Components

- **Masthead**: date and Tehran clock (glass pills) · wordmark + heartbeat line + motto · search field (focus never
  resizes it) and «ارسال خبر» (pomegranate). Accessibility button from PR #99 sits with the tools.
- **Ticker**: pearl rail, pomegranate «تازه‌ها» tab, saffron dot separators, pause button; paused on hover/focus.
- **Navigation**: sticky pearl glass bar; current item lapis gradient with white text.
- **Cards**: pearl porcelain tinted 5% by desk colour; 10px inner padding around the figure; title 750; meta row with
  desk dot (solid, no halo). Hover: lift 4px, image scale 1.03, soft spotlight; no diagonal sweep.
- **Designed covers** (stories without a usable photo): desk gradient, girih/star pattern, two glass lenses (border
  highlight only), the place name as a large solid white word. Never cartoon art as a cover.
- **Most read**: light lapis Persian numerals beside bold headlines.
- **Article**: pearl head panel (crumbs, desk, place, title, byline/date/read time) · hero photo or designed cover ·
  share bar with the media studio button (copper→pomegranate) · 66ch body · sticky rail (most read, latest).
- **Buttons**: pill, 44px min height; primary pomegranate, secondary lapis, ghost pearl. Hover lifts 1px; disabled
  55% opacity.
- **Browser surfaces**: saffron-tinted selection, lapis caret and accent colour, quiet blue scrollbar, yellow focus
  ring on colour and lapis ring on glass.

## 7. Do and don't

Do: take colour from the region; keep text on pearl; keep one authored motion; balance headlines; test at 390px and
1440px in Chrome, Safari (WebKit) and Firefox.

Don't: gradient text, coloured halos, violet/neon presets, tracked Persian, bounce easing, nested cards, one-sided
stripes on rounded boxes, cartoon covers, dark or monochrome themes.

## 8. Responsive and preferences

Breakpoints 1180 / 980 / 760 / 480 / 360px. `prefers-reduced-motion` stops the colour field, heartbeat, ticker and
hover transitions; `prefers-reduced-transparency` swaps glass for solid pearl; the PR #99 panel adds text size, high
contrast, stop motion, readable spacing and underlined links.

## 9. How this was made

Guided by the Taste Skill (Leonxlnx/taste-skill, MIT) anti-generic rules, Impeccable (pbakaus/impeccable,
Apache-2.0) craft floor and its `detect` scanner, and the DESIGN.md format from VoltAgent/awesome-design-md (Apple's
restraint and Notion's tinted cards were the references borrowed from). Checked with Playwright in Chromium, WebKit
and Firefox.

## 10. Known gaps

- The ticker (marquee) and the live dot still loop; both are functional and stop with reduced motion / the pause
  button.
- The `/all-news` page-head art keeps its old three stops in `render.mjs` to avoid a merge conflict with PR #101;
  recolour it after #101 lands.

## 11. Pass 2 — "Kerman Press" (public/assets/luxe/press.css)

The owner found pass 1 still read as AI-made. Pass 2 keeps the colour and the regional palette and removes the
glass. Audited with Impeccable `detect` (7 findings → 1, the owner's headline ticker), Hallmark `sloplint`
render checks (21 empty gradient "pictures" and 10 over-gradient contrast drops → 0) and the unslop signs list.

- **Ground.** Glaze white `#eef2f7`, the white of Kerman tilework cooled toward lapis (not the reflex cream).
  Cards `#fbfcfe` with a 1px hairline. No mesh, no blobs, no blurred photo washes, no backdrop blur.
- **Masthead.** A solid lapis band, white Vazirmatn 800 wordmark (never letter-spaced), one thin saffron heartbeat
  rule, and a three-colour tile stripe (turquoise · saffron · pomegranate) under the band and above the footer.
- **Mark.** A flat pomegranate disc with a white pulse line. No gradient, gloss or app-icon tile.
- **Navigation.** A paper bar between rules; the current desk is underlined in pomegranate, not a pill.
- **Section heads.** A 2px ink rule with a 72px bar in the desk's colour, an 800-weight title and a plain text link.
- **Radii by size.** 4 (thumbnails, tags) · 6 (photos, controls inside bars) · 8 (buttons) · 10–12 (cards, panels).
- **Covers without a photo.** An editorial typographic card: the desk's deep ink (AA with white) or glazed paper
  with the desk's ink, the desk name, a short saffron rule and the place set large. No lenses, motifs or AI art.
  The lead and article use a wide 21:8 band so an empty cover never fills the first screen.
- **Accent.** Pomegranate for action (send news, studio, current nav, flags); lapis for links and pagination.
- **Motion.** No pulsing dots, tilt, sweep or hover lift. The ticker keeps its pause button and stops under
  reduced motion.
- **Accessibility.** Font sizes are `calc(Npx*var(--fs,1))` so the text-size setting (PR #99) still scales;
  focus is a 3px outline; no `!important` except to hide retired decoration.
