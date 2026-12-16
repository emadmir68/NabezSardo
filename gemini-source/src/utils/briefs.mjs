// The same category travels through the regular save, archive and share paths.
export function isOneLineBrief(article) {
  const title=article.title.fa.trim();
  return article.category==='short-news' && !!title &&
    (!article.deck.fa || article.deck.fa.trim()===title) &&
    article.body.fa.every(line=>line.trim()===title);
}

export function recentBriefs(articles, now=Date.now()) {
  return articles.filter(a=>{
    const time=Date.parse(a.publishedAt);
    return a.status==='published' && a.category==='short-news' &&
      time<=now && now-time<=7*86400000;
  }).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,4);
}
