export function dailyHeadlines(articles,locale,now=Date.now()){
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'});
 const seen=new Set();
 const ready=articles.filter(a=>a.status==='published'&&Date.parse(a.publishedAt)<=now&&a.title?.[locale]?.trim())
   .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 if(!ready.length)return [];
 const date=day.format(new Date(ready[0].publishedAt));
 return ready.filter(a=>{
  const title=a.title[locale].replace(/[\s\u200c]+/g,'');
  if(seen.has(title)||day.format(new Date(a.publishedAt))!==date)return false;
  seen.add(title);return true;
 }).slice(0,4);
}
