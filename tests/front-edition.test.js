const test = require('node:test');
const assert = require('node:assert/strict');
const edition = import('../src/front-edition.mjs');
const now = Date.parse('2026-12-18T07:00:00Z');
const rows = Array.from({length:215}, (_,i) => Object.freeze({
  id:String(i), slug:'report-'+i, status:'published',
  title:{fa:'گزارش شماره '+i}, deck:{fa:'خبر واقعی'}, category:'social',
  publishedAt:new Date(now-i*60000).toISOString(), views:i,
  featuredInHero:i===80, gallery:i===50?['/uploads/photo.jpg']:[],
  body:{fa:['FULL_TEXT']}, privateNote:'NEVER_EXPOSE'
}));

test('opening headlines preserve publication order, the selected lead, photos and top stories',async()=>{
  const {makeEdition}=await edition;
  const {articles}=makeEdition(rows,now);
  assert.deepEqual(articles.slice(0,13).map(a=>a.id),rows.slice(0,13).map(a=>a.id));
  for (const id of ['50','80','214']) assert.ok(articles.some(a=>a.id===id));
  assert.ok(articles.length<=24);
  assert.equal(new Set(articles.map(a=>a.id)).size,articles.length);
  assert.ok(articles.every((a,i)=>!i||a.publishedAt<=articles[i-1].publishedAt));
  assert.doesNotMatch(JSON.stringify(articles),/FULL_TEXT|NEVER_EXPOSE/);
});

test('first response has working links, inert JSON, and no drafts or scheduled stories',async()=>{
  const {makeEdition,editionMarkup}=await edition;
  const headline='</script><img src=x onerror=alert(1)> & "متن"';
  const page=makeEdition([
    {...rows[1],status:'draft',title:{fa:'DRAFT'}},
    {...rows[2],title:{fa:'FUTURE'},publishedAt:new Date(now+86400000).toISOString()},
    {...rows[0],title:{fa:headline},slug:'a"/onmouseover="b'},
    ...rows.slice(3)
  ],now);
  const html=editionMarkup(page);
  assert.doesNotMatch(html,/<img|DRAFT|FUTURE|href="[^"]*"\/onmouseover/);
  assert.equal(html.match(/<a href="\/news\//g).length,4);
  const script=html.match(/<script id="front-edition" type="application\/json">(.*?)<\/script>/s);
  assert.equal(JSON.parse(script[1]).articles[0].title.fa,headline);
  assert.equal(editionMarkup(makeEdition([])),'');
});

test('a late or failed database cannot prevent normal client-side loading',async()=>{
  const {boundedEdition}=await edition;
  assert.equal(await boundedEdition(Promise.resolve('ready')),'ready');
  assert.equal(await boundedEdition(Promise.reject(new Error('unavailable'))),'');
  assert.equal(await boundedEdition(new Promise(()=>{}),10),'');
});
