export function relevant(items,active,locale){
 const words=a=>new Set((a.title[locale]||a.title.fa||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]);
 const focus=words(active);
 const seen=new Set([active.id,active.slug,active.title.fa]);
 const candidates=[];
 for(const a of items){
   const keys=[a.id,a.slug,a.title.fa].filter(Boolean);
   if(keys.some(k=>seen.has(k)))continue;
   keys.forEach(k=>seen.add(k));
   const shared=[...words(a)].filter(w=>focus.has(w)&&!['برای','کرمان','جنوب','های','این','شده','است','and','the'].includes(w)).length;
   const score=shared*3+(a.category===active.category?3:0)+(a.region&&a.region===active.region?2:0);
   candidates.push({a,score});
 }
 return candidates.sort((x,y)=>y.score-x.score).slice(0,4).map(x=>x.a);
}
