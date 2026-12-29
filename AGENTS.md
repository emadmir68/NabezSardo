# Nabez Sardo approved baseline

This repository serves the live news site at https://nabzesardo.ir. Treat the current production design and the editorial workflow as approved. Implement a requested change narrowly. Do not redesign, remove, disable, or revert another approved feature as a side effect. A direct request from the site owner can change this baseline; update the relevant checks and this file with that change.

## Design and editorial behavior to preserve

- Keep the existing header and hero photograph, dimensions, wording, and spacing. Keep the article page order and `public/article-lock.css`.
- Preserve the compact homepage groups, short-news rows, the citizen-news callout, the archive, the category navigation, and configured advertising behavior.
- For stories without a real photo, use the premium branded fallback covers. The fallback palette varies by category and by story, including repeated political and short-news stories. A real uploaded image takes precedence.
- Preserve article saving without duplicate submissions or lost concurrent updates; preserve the editor and administrator paths.
- Keep compact article URLs and social previews working for Telegram, Rubika, WhatsApp, and other crawlers.

## Operations to preserve

- Cloudflare Worker and D1 remain primary; Arvan stores media. Keep the daily encrypted backup and the separate weekly in-site backup.
- Automatic distribution to Telegram and Rubika stays enabled in production. WhatsApp remains opt-in per article. Keep delivery checkpoints and duplicate-send safeguards; do not replay older automatic jobs when changing distribution.
- Do not switch off a production integration, auto publishing, backups, or the live routes for a local experiment.

## Before deployment

Run `npm test`; its approved-behavior checks are a deployment gate. Inspect the diff for incidental changes to the areas above. After deployment, check the production health and cutover endpoints and the GitHub Actions deployment result. Any intentional change to this baseline needs an explicit owner request and a matching test update.


## Owner-requested refinements approved 2026-09-30

- Keep six latest stories in publication order, including featured and short news. Place that section after top stories and before short news and promotional sections.
- Use larger, brighter listing headings and dates while retaining compact rows. Archive pages show 12 stories with combined search/category/Tehran-date filters.
- Focus cards link to real categories or search and show a current story when available.
- Category fallback covers retain their varied premium palettes and now use subject artwork. Preserve the original assets as rollback sources.
- The two known designation-only headlines may present the news lead as the title and the designation as a kicker. Keep stored editorial data untouched.
- Congratulatory/condolence messages use the announcement label instead of a breaking-news label.
- Article sharing includes a separate full-text, no-photo Story option. Read the complete article text, paginate at readable size, preserve all paragraphs, and offer numbered PNGs, native file sharing, and an all-pages ZIP. Existing photo/video/story sharing remains available.
- Following the owner's feedback that the text Story looked too simple, use a layered navy/gold frame, pulse branding, category strip, stronger title treatment, and explicit continuation/end markers. Preserve complete text and readable pagination.
- Text Story body rows are justified for tidy edges. Keep paragraph endings and headlines naturally aligned; balance word gaps without stretching letters, breaking Persian shaping or reordering numbers.
- The owner requests feature-by-feature rollback for any change they dislike. Keep independent commits; see DESIGN_CHANGELOG_2026-09-30.md. The header/hero and locked article reading layout still apply.


## Owner-requested high-priority design fixes approved 2026-10-21

- The owner approved the live design audit's urgent and high-priority fixes: contain long carousel headlines, shorten listing excerpts, unify the public shell, compact homepage spacing, and prioritize real story imagery.
- The homepage now uses the same header, footer and existing regional background photograph as the inner pages. Its introductory wording and three-dimensional, six-second pausable carousel remain; its typography and spacing may be reduced for faster news access.
- Carousel cards reserve separate image and text areas. Headlines show up to three lines, excerpts up to two, and the read link stays inside the card. Full titles and article contents remain available on the article page.
- Listings use bounded excerpts without changing stored leads, bodies or sharing metadata. Real primary photography, then an image already attached in the gallery/body, precedes the branded category fallback. Branded fallbacks use smaller listing frames.
- Preserve the locked article reading order, editor behavior, social sharing, publishing, backups, infrastructure and distribution. Shared shell palette refinements do not authorize changing article actions or publication metadata placement.


## Owner-requested urgent design fixes approved 2026-11-10

- The owner approved the live audit's urgent/high-priority corrections: restore readable text and controls on the existing navy canvas, prevent header overflow, use one public header/footer, and compact the homepage introduction.
- All public pages use the shared navigation with a keyboard-accessible More disclosure. Keep search and every category reachable, including on mobile. Homepage accent controls remain available beside the introduction.
- The homepage introduction may use smaller type and spacing; keep its wording, real lead photo and editorial selection. Preserve article order, article actions, publishing, admin, storage and integrations.
- Validate computed contrast, desktop/mobile geometry and shared navigation with the visual regression workflow before deployment.

## Owner-requested full public-page audit approved 2026-11-11

- The owner requested design corrections across the homepage and all public page types. Compact inner-page headings and remove redundant surrounding panels; retain the existing navy identity, content and editorial selection.
- Restore small corner Story badges, readable listing metadata and controls, warm-paper article prose, and legible article metadata. Preserve the locked article reading order, all sharing actions and metadata placement.
- Public contact/submission forms may use aligned fields, larger input text and a centered layout. Keep all field requirements, anti-spam controls and server behavior unchanged.
- Local-news pages may link between the existing regional archives. Highlight the current navigation section and label the search field accessibly.
- Check actual text contrast, badge bounds, article reading surfaces, mobile form geometry and representative public templates before deploying. Admin/editor, integrations, publishing and storage remain unchanged.

## Owner-requested full redesign approved 2026-11-13

- The public site now uses the "Digital Broadsheet 1405" paper design: warm paper canvas, ink text, single newspaper-red accent, Naskh headlines, hairline rules, square corners. premium.css (homepage), cloud-dancer-article-reading.css + the paper layer in nabez-luxe.css (article/inner pages/footer) own the look.
- Legacy dark/glass re-skins (atelier, mosa, glass-v4, luxe chrome, public-design-fixes dark blocks) are scoped to `body.public-shell.paper-era-never` so they no longer paint public pages; keep the files as rollback sources.
- article-lock.css keeps its reading contract but the body color is now warm ink (#2b241b). All markup hooks, SEO routes, sharing flows and cover behavior are unchanged; npm test (107) is the gate.
- The homepage masthead shows the Tehran date line; the header stays a single <=90px row at every width.

## Owner-requested premium glass redesign — 2026-12-15
- Replace active Gemini news cards with one glass card system, including compact row and feature layouts. Replace the header and hero; remove duplicate legacy showcase sections from the active homepage. Keep Persian typography readable and article prose justified at comfortable widths; narrow phones use natural right alignment to avoid large gaps.
- Preserve publishing, storage, backup, administration and sharing integrations. SEO and infrastructure work are separate. Do not deploy before visual and build checks.

## Premium homepage refinement — 2026-12-15
The homepage uses immersive photography, labelled archive imagery, glass story selectors, and a live Tehran masthead. Retain the reader, archive, studio, and production services. Check narrow screens, motion preferences, feed refresh and keyboard controls before release.

## Editorial cards and compact hero
Use the shared linked article card and separate bookmark control. Retain the photo when available, label all illustrative fallback tiles and reserve a compact reading area for long headlines. Keep category and region controls accessible from the home filter disclosure.

For all public story cards, including the lead and related/search thumbnails, try the story's own cover and gallery before using labelled topic illustrations. Never write fallback artwork into editorial data or replace a genuine working photo.

## Automatic news illustrations
The primary maintenance job generates a labelled symbolic illustration from a published headline and deck when no genuine cover or gallery exists. Keep generated art separate from editorial fields and social distribution. Retain the daily inference cap, deduplication and immediate topic art during generation or outages. Never run inference on reader requests.

## Instagram Story posters
Keep the story creator on the live lead, cards and article reader alongside existing sharing controls. Preserve five 1080 × 1920 layouts, labelled illustrative sources, local file export, explicit user-initiated file sharing and link copy. Check long Persian headlines, mobile layout and fallback download before release.

Story posters load the full article on demand. Retain the full body across numbered slides, show a retry option when only the summary is available, and keep both single-image export and an ordered ZIP of all slides.

Use measured word spacing for full Persian story lines and keep paragraph endings right-aligned. Keep artwork in one frame in the glass template and allow tap-to-enlarge mobile previews without changing the saved JPEG.

## Live homepage hero
Keep the editor's lead first, then fill up to four positions with distinct published stories even if only one has a photograph. Keep secondary stories in the news list, respect reduced motion, and pause rotation while offscreen or while a story dialog is open.

## Regional briefs
Use the existing short-news category and publishing pipeline for one-sentence updates. Keep the optional full editor, draft status and editorial checks. Never add filler copy or repeat a one-line headline in the reader or prepared social summary. Show the latest four published headlines across all categories, including the lead and independent briefs, with time, location and archive access. Preserve the original category, full cards, URLs and sharing actions. Never save or redistribute duplicates. The briefs page includes all headlines with an option to see only independent briefs. When nothing was published in seven days, label the latest four as archived and retain their original dates. Only explicitly featured standalone briefs join the hero.

## Owner-requested editorial redesign — 2026-12-16
The public edition uses the site's mountain panorama for its masthead, a single live lead with readable contrast and a separate regional headlines column (below the lead on phones). Keep both themes, the date and Tehran clock, ticker, filters, keyboard navigation, bookmark and Story actions. After explicit editorial selections, prefer real photographs including gallery images, then fill remaining slides from other news. Keep the full feed in publication order. Use compact, labelled illustrations in their original colors when a photograph is unavailable. Only the mountain background pans and zooms gently behind the fixed masthead text. Honor reduced motion and the ticker pause control. Leave the source images, generation workflow, Story exports and article text intact.

## Homepage on slow connections — 2026-12-18
Keep the public opening edition and plain links in the browser homepage response. Use only approved public summaries, retain the shared cache invalidation, and refresh the full list in the background. A stalled request must expire without clearing usable headlines. Keep other routes, crawler HTML, and authenticated newsroom state separate. Verify a blocked feed, delayed scripts and retry before release.

## Homepage cards and image loading — 2026-12-18
Keep the latest four stories in stable columns based on the available width, with compact rows on phones. A late photo or an illustration must not rearrange neighboring stories. Prefer the actual cover and gallery. Use small labelled topic illustrations when no photo is available on the homepage. Preserve full artwork for the reader and Story. Defer offscreen media and inactive lead images. Check long Persian headlines, ranked popular stories and actions at phone, tablet and desktop widths in both themes.

## Monitoring and distribution — 2026-12-26
Check headline, lead and body together for personal condolences, funeral notices, advertising and trivia. Apply the same exclusions to queued deliveries. Keep ordinary reports of accidents and public warnings eligible. Preserve completed sends and archive records.

## Mountain edition refinements
Keep the public glass surfaces scoped to the lead, headlines and article cards. Preserve photo framing, motion preferences, mobile navigation, fallback and publishing behavior.

## Reader refinements
Keep the stored font-size preference, accessible gallery and topic-ranked related articles. In crawler HTML separate latest headlines from sidebar links and identify the lead by location or category.

## Newsroom desk
Keep private metrics and draft preview in the administration shell. Queue search is local and never changes a delivery state.

## Vertical news video
Keep browser-local silent video exports separate from poster downloads. The bulletin uses only published headlines from the most recent Tehran publication day. Never auto-send exports.

## Reading on unstable connections
Keep direct article loading independent of the archive. Keep a retry action on temporary article failure, handle 404 separately and cancel pending requests on navigation. A selected desk or region should not filter the home page after returning home.

## News reel export
- Preserve the silent portrait photo sequence, staged RTL headlines and pulse sign-off for singles and daily digests. Prefer 1080p AVC MP4 with a 720p retry and recorder fallback. Allow local blob video playback.

## Owner-requested Luxe Glass 2026 redesign — 2026-12-29
- The owner asked for a full premium rebuild: dark luxury palette with a gold accent, 3D glass news cards, a living animated masthead (aurora, parallax mountain ranges, Sardouiyeh dome, pulse line), self-hosted Vazirmatn (body) and Estedad (display) fonts, and removal of dead files.
- Browsers receive server-rendered Luxe pages from `src/luxe/render.mjs` (home, archive, category, local, search, article, about, editorial policy). No empty loading states. The `?studio=1` dashboard, `/studio`, citizen/contact forms and crawler HTML keep their existing handlers. Roll back instantly with `PUBLIC_PRESENTATION="gemini"` in `wrangler.jsonc`.
- The breaking ticker is in normal document flow under the sticky header and never overlaps content. Navigation marks the active section. Cards are single real links to compact `/news/<code>` URLs. Articles keep `data-article-root`, Instagram post and full-text Story tools in one share bar.
- Coverless stories use designed per-category vector covers; AI illustrations stay labelled «تصویرسازی». Real photos always win. Respect reduced motion and reduced transparency.
- The isolated preview Worker (`nabzesardo-luxe-preview`, `.github/workflows/luxe-preview.yml`) reads only the public production API and is never bound to production routes, D1, cron, queues, AI or Arvan.
- Old branches were archived as `archive/*` tags and `backup/pre-luxe-2026-12-29-*` tags before deletion.
