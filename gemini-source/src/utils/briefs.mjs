// The same category travels through the regular save, archive and share paths.
export function isOneLineBrief(article) {
  const title=article.title.fa.trim();
  return article.category==='short-news' && !!title &&
    (!article.deck.fa || article.deck.fa.trim()===title) &&
    article.body.fa.every(line=>line.trim()===title);
}

// This is a view of original articles. The same ID keeps links, bookmarks
// and story exports attached to the original, including for manual briefs.
export function selectBriefs(articles, allowArchive, now=Date.now()) {
  const seen=new Set();
  const headlines=articles
    .filter(a=>a.status==='published' && Date.parse(a.publishedAt)<=now)
    .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))
    .filter(article=>{
      if(seen.has(article.id))return false;
      seen.add(article.id);
      return true;
    });
  const latest=headlines.slice(0,4);
  const recent=latest.filter(a=>now-Date.parse(a.publishedAt)<=7*86400000);
  const fromArchive=allowArchive && recent.length===0 && latest.length>0;
  return {headlines,rows:fromArchive ? latest : recent,fromArchive};
}
