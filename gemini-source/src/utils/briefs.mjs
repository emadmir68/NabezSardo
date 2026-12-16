// The same category travels through the regular save, archive and share paths.
export function isOneLineBrief(article) {
  const title=article.title.fa.trim();
  return article.category==='short-news' && !!title &&
    (!article.deck.fa || article.deck.fa.trim()===title) &&
    article.body.fa.every(line=>line.trim()===title);
}

// Keep archived reports separate from current updates, even if only one is new.
export function selectBriefs(articles, allowArchive, now=Date.now()) {
  const latest=articles.filter(a=>a.status==='published' && a.category==='short-news' &&
    Date.parse(a.publishedAt)<=now
  ).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,4);
  const recent=latest.filter(a=>now-Date.parse(a.publishedAt)<=7*86400000);
  const fromArchive=allowArchive && recent.length===0 && latest.length>0;
  return {rows:fromArchive ? latest : recent, fromArchive};
}
