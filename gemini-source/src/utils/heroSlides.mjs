// Feed is already in publication order. Keep the editor's lead, then fill
// the rotation even when only one story has a photo or a featured flag.
export function selectHeroSlides(published, hasPhoto, now = Date.now()) {
  const available = published.filter(a => Date.parse(a.publishedAt) <= now + 300000 &&
    (a.category !== 'short-news' || a.featuredInHero));
  const recent = available.filter(a => now - Date.parse(a.publishedAt) <= 7 * 86400000);
  const pool = recent.length ? recent : available;
  const featured = pool.filter(a => a.featuredInHero);
  const local = a => ['sarduiyeh','jiroft','anbarabad','kahnuj'].includes(a.region);
  const lead = featured.find(hasPhoto) || featured[0] ||
    pool.find(a => local(a) && hasPhoto(a)) || pool.find(hasPhoto) || pool[0];
  if (!lead) return [];
  const slides = new Map([[lead.id, lead]]);
  // Prefer photography after explicit editorial picks. Fill every remaining slot.
  for (const article of [...featured, ...pool.filter(hasPhoto), ...pool]) {
    if (!slides.has(article.id)) slides.set(article.id, article);
    if (slides.size === 4) break;
  }
  return [...slides.values()];
}

export function isPlaceholderCoverUrl(url) {
  const raw = String(url ?? '').trim().toLowerCase();
  if (!raw) return true;
  if (raw.startsWith('data:image/svg')) return true;
  if (/\/assets\/gemini-design\/|\/src\/assets\/images\/|hero_sarduiyeh_highlands_|hero_jiroft_agriculture_|hero_kerman_heritage_|desk_mountain_weather_|desk_community_culture_/i.test(raw)) return true;
  if (raw.includes('auto-cover-') || raw.includes('news-cover-')) return true;
  const cleanPath = raw.split('?')[0].split('#')[0];
  return cleanPath.endsWith('.svg');
}
