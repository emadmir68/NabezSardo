import {selectHeroSlides, isPlaceholderCoverUrl} from '../gemini-source/src/utils/heroSlides.mjs';

// Input is the same public, policy-checked summary feed used by the SPA.
// Preserve editorial picks and the most-read list even on busy news days.
export function makeEdition(articles, now = Date.now()) {
  const published = articles.filter(a => a.status === 'published' && a.id && a.title?.fa &&
    Date.parse(a.publishedAt) <= now + 300000);
  const slides = selectHeroSlides(published,
    a => [a.coverImage, ...(a.gallery || [])].some(url => !isPlaceholderCoverUrl(url)), now);
  const popular = published.filter(a => now - Date.parse(a.publishedAt) <= 30 * 86400000)
    .sort((a,b) => b.views - a.views).slice(0,6);
  const breaking = published.find(a => a.isBreaking && now - Date.parse(a.publishedAt) <= 72 * 3600000);
  // Never send the database record or full article bodies in the HTML.
  const selected = new Set([...published.slice(0, 13), ...slides, ...popular, breaking]);
  const rows = published.filter(a => selected.has(a)).map(a => ({
    id:a.id, slug:a.slug, shortCode:a.shortCode, title:a.title, kicker:a.kicker,
    deck:a.deck, category:a.category, region:a.region, locationLabel:a.locationLabel,
    author:a.author, authorRole:a.authorRole, coverImage:a.coverImage, gallery:a.gallery,
    videoUrl:a.videoUrl, videoType:a.videoType, illustrationUrl:a.illustrationUrl,
    imageCaption:a.imageCaption, publishedAt:a.publishedAt, updatedAt:a.updatedAt,
    readTimeMin:a.readTimeMin, views:a.views, status:a.status,
    featuredInHero:a.featuredInHero, isBreaking:a.isBreaking
  }));
  return {source:'cloudflare-d1', articles:rows};
}

const escape = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

// Keep links readable even on a connection that cannot finish downloading JS.
// The normal application takes over as soon as the root is populated.
export function editionMarkup(edition) {
  if (!edition?.articles.length) return '';
  const safe = JSON.stringify(edition).replace(/</g,'\\u003c');
  const links = edition.articles.slice(0,4).map(a =>
    '<a href="/news/'+encodeURIComponent(a.slug || a.id)+'">'+escape(a.title.fa)+'</a>').join('');
  return '<script id="front-edition" type="application/json">'+safe+'</script>'+
    '<nav class="edition-static" aria-label="تازه‌ترین خبرها"><strong>نبض ساردو</strong>'+links+'</nav>';
}

// Let the browser receive the head and download the hashed assets in parallel.
// A cold or unavailable database must not hold the document open indefinitely.
export async function boundedEdition(promise, deadline = 1800) {
  let timer;
  try {
    return await Promise.race([promise, new Promise(resolve => {
      timer = setTimeout(() => resolve(''), deadline);
    })]);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}
