# Nabez Sardo approved baseline

This repository serves the news site https://nabzesardo.ir. The editorial rules and the operations below are approved. Implement a requested change narrowly; do not redesign, remove, disable or revert another approved feature as a side effect. Only a direct request from the site owner changes this baseline, and that change updates this file and the matching tests in the same commit. Earlier design baselines (navy/hero-photo header, "Digital Broadsheet" paper, Gemini glass cards) are superseded and survive only as rollback sources.

## Design

- The public visual design is being redone at the owner's request. The owner rejected the Luxe Glass, Luxe Noir and Pearl Glass reskins (2026-12-29); the from-scratch candidate is "Masterpiece 2027" on branch `redesign/masterpiece-2027` (preview Worker `nabzesardo-masterpiece-preview`). Its approved description is added here when the owner approves it; until then the design rules below are functional only.
- Masterpiece 2027 (candidate): white editorial page and ink typography, one brand red for the pulse mark, one deliberate colour per news desk (`CATEGORIES[].color` in `src/luxe/data.mjs`), Vazirmatn only (self-hosted; wordmark weight 900), 12-column grid with lead story, latest timeline, most-read, desk sections and the south-Kerman cities section. Assets: `public/assets/luxe/nabz.css` and `nabz.js`.
- Server-rendered public pages come from `src/luxe/render.mjs`; roll back instantly with `PUBLIC_PRESENTATION="gemini"` in `wrangler.jsonc`. Crawler HTML keeps its own handler.
- Real photos always win (cover, then gallery); otherwise a designed typographic cover in the desk colour (a story with no photo can lead with its headline set on that colour). Blank (solid-colour) or too-small uploads fall back to the designed cover in the browser. AI illustrations are never used as covers; they appear only inside the article, small and labelled «تصویرسازی». Never write fallback art into editorial data.
- Keep compact `/news/<code>` URLs, `data-article-root`, all sharing tools (Instagram post, full-text Story pages with ZIP, Story poster, vertical news reel), social previews, search, archive, short news, regional pages, labelled ad slots and the citizen-news/contact forms with every field, anti-spam control and endpoint.
- Times and ratios never show a space after the colon (`9:30`, not `9: 30`), in stored text and on screen.
- Studio/admin keep their paths and behavior. An expired session or a 403 shows a clear Persian message with a sign-in-again action, never a raw error.

## Editorial rules for automatic intake (stricter, owner request 2026-12-29)

The monitor (`lib/news-monitor.js`) applies `lib/content-policy.js` and then `lib/intake-policy.js` to every new candidate. Each candidate ends as **reject**, **review** (editor queue) or **auto** (may auto-publish).

- **Rejected outright:** obituaries, funeral and condolence notices; advertising, advertorials and classifieds (including any sales/rental/booking text with a phone number); channel promotion and debris (handles, links, "join" calls); aphorisms, proverbs, quotes, poetry, moral stories and motivational posts; occasion greetings; personal opinion, open-hearted notes and personal letters; insulting language; roundups of private messages; teaser or subject-less headlines (fewer than three words, "در گفت‌وگو با … اعلام شد"); foreign or national stories with no south-Kerman tie from local or provincial sources; bodies under 70 characters unless they clearly place and report a local event (those go to review).
- **Region:** the title or lead must name the place. Core areas (Sardouiyeh, Dalfard, Bahr-e Aseman, Jebal-Barez, Jiroft, Anbarabad, Kahnuj, Rudbar-e Jonub, Qaleh Ganj, Manujan, Faryab, Jazmourian, Halil, south Kerman) weigh most; the rest of Kerman province weighs less; a place named only in the body never auto-publishes.
- **Confidence gate:** scores combine region, body length (≥160 characters to auto-publish), a reporting verb, attribution to a real source or official actor, title quality and image. Only scores ≥ `autoPublishMinConfidence` (70) auto-publish; 35–69 go to the editor queue; below 35 are rejected. National/world feeds without a local tie and sources marked `manualReviewRequired` always go to review. An editor's approval in the queue publishes the item.
- **Headlines on intake** use the headline-cleanup typography (`lib/headline-normalize.js`): no tatweel, Persian ی/ک, ZWNJ for می/ها/تر, no repeated punctuation, no stray colons or spaces, no emoji, hashtags or channel handles, no closing full stop. Never reword.
- **Duplicates:** same URL, same fingerprint, or the same event within 72 hours (similar title and text, or a reworded title sharing two or more figures) is never queued, published or redistributed twice.
- **Images:** a cleaned real photo is used; otherwise the article is marked `designedCover` and shows the designed cover. Never publish a source watermark or logo.
- These rules govern new intake and automatic publication only. They never unpublish, edit or delete existing articles; `store.publiclyVisibleArticle` keeps its own hard blocks (obituary, advertisement, non-news message, poetry, foreign wire). `scripts/policy-audit.cjs` reports how existing articles would fare, read-only.
- Auto-publishing stays ON (at most two items per four-hour cycle, items no older than six hours with a verified publication time).

## Operations to preserve

- Cloudflare Worker and D1 remain primary (single JSON document in `app_state`, compare-and-swap writes); Arvan stores media. Keep the daily encrypted backup and the separate weekly in-site backup.
- Automatic distribution to Telegram and Rubika stays enabled in production. WhatsApp remains opt-in per article. Keep delivery checkpoints and duplicate-send safeguards; never replay older automatic jobs when changing distribution. Blocked content is never distributed.
- Do not switch off a production integration, auto publishing, backups or the live routes for a local experiment. Never run inference on reader requests; keep the daily illustration cap and deduplication.
- Preserve article saving without duplicate submissions or lost concurrent updates, the editor and administrator paths, compact article URLs, and social previews for Telegram, Rubika, WhatsApp and other crawlers.
- The isolated preview Workers (`nabzesardo-luxe-preview` via `.github/workflows/luxe-preview.yml`, `nabzesardo-masterpiece-preview` via `.github/workflows/masterpiece-preview.yml`) read only the public production API and are never bound to production routes, D1, cron, queues, AI or Arvan.

## Before deployment

Run `npm test`; its approved-behavior checks are the deployment gate. Inspect the diff for incidental changes to the areas above. Check desktop and mobile screenshots of the key public pages. After a production deployment, check the health and cutover endpoints and the GitHub Actions deployment result. Keep independent commits so any single change can be rolled back.
