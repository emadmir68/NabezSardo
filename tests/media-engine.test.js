const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/assets/media/nabz-media.js');
// Rough metric: Persian glyphs ≈ 0.5em, weight adds a little.
const measure=(s,size,weight=500)=>Array.from(String(s)).length*size*(weight>=800?.52:.48);
const title='پنج‌شنبه‌بازار سبزی دشتکوچ در سومین هفته در میان استقبال چشمگیر مردم برگزار شد';
const lead='به گزارش میراث هلیل، پنج‌شنبه‌بازار سبزی روستای دشتکوچ در سومین هفته فعالیت خود نیز با استقبال گرم و چشمگیر مردم همراه شد. این بازار هفتگی با همت اهالی روستا راه‌اندازی شده است. روستای دشتکوچ قطب تولید سبزی شهرستان جیرفت است.';

test('fitText never returns a line wider than the measure or more lines than allowed, and marks a cut with an ellipsis',()=>{
  for(const maxLines of [1,2,3,4])for(const maxWidth of [300,500,820]){
    const r=M.fitText(title+' '+lead,{maxWidth,maxLines,sizes:[72,60,48],measure:(s,z)=>measure(s,z,900)});
    assert.ok(r.lines.length<=maxLines);
    assert.ok(r.lines.every(l=>measure(l,r.size,900)<=maxWidth),JSON.stringify(r));
    if(r.clipped)assert.match(r.lines.at(-1),/…$/);
  }
  const short=M.fitText('دستگیری ۳ عامل تیراندازی در عنبرآباد',{maxWidth:820,maxLines:4,sizes:[72,60],measure});
  assert.equal(short.clipped,false);assert.equal(short.size,72);
  assert.equal(short.lines.join(' '),'دستگیری ۳ عامل تیراندازی در عنبرآباد');
});

test('fitText respects a height budget and keeps Persian words whole',()=>{
  const r=M.fitText(title,{maxWidth:600,maxLines:5,maxHeight:250,lineHeight:1.4,sizes:[80,70,60,50],measure:(s,z)=>measure(s,z,900)});
  assert.ok(r.lines.length*r.size*1.4<=250+r.size*.4);
  const words=new Set(title.split(' '));
  for(const l of r.lines)for(const w of l.replace(/…$/,'').split(' '))if(w)assert.ok(words.has(w)||title.includes(w),w);
});

test('times keep no space after the colon',()=>{
  assert.equal(M.fixColon('ساعت ۹: ۳۰ و 10 : 45'),'ساعت ۹:۳۰ و 10:45');
});

test('the lead never repeats the headline and the summary keeps whole sentences within its budget',()=>{
  assert.equal(M.leadOf({title,lead:title,paragraphs:[lead]}),lead);
  const s=M.summaryOf({title,lead,paragraphs:[]},150);
  assert.ok(s.length<=150+M.sentences(lead)[0].length);
  assert.ok(M.sentences(lead).some(x=>s.startsWith(x)));
});

test('a Reel lasts 15–30 seconds, shows intro, headline, summary and outro in order, and its text stays in the safe zone',()=>{
  const cases=[{title:'خبر کوتاه',lead:''},{title,lead,paragraphs:[lead+' '+lead+' '+lead]},{title:title+' '+title,lead:lead.repeat(6)}];
  for(const input of cases){
    const p=M.planReel(input,measure);
    assert.ok(p.duration>=15&&p.duration<=30,p.duration);
    assert.equal(p.frames,Math.round(p.duration*30));
    assert.equal(p.intro[0],0);assert.equal(p.outro[1],p.duration);
    let t=p.intro[1];
    for(const s of p.scenes){assert.ok(s.start>=t-1e-6&&s.end>s.start&&s.end<=p.outro[0]+1e-6);t=s.end;}
    assert.equal(p.scenes[0].kind,'headline');
    const head=p.scenes[0].head;
    assert.ok(head.lines.every(l=>measure(l,head.size,900)<=820));
    assert.ok(head.lines.length*head.size*1.42<=320+head.size*.42);
    for(const s of p.scenes.filter(x=>x.kind==='summary')){assert.ok(s.rows.length<=5);assert.ok(s.rows.every(r=>measure(r,42)<=820));}
  }
  // Safe zones leave Instagram's top bar and caption/actions area free.
  const r=M.FORMATS.reel.safe;assert.ok(r.top>=220&&r.bottom<=1480&&r.right<=960);
  const st=M.FORMATS.story.safe;assert.ok(st.top>=200&&st.bottom<=1680);
});

test('a digest Reel shows at most four headlines',()=>{
  const items=Array.from({length:6},(_,i)=>({title:'تیتر شماره '+i+' از خبرهای امروز جیرفت'}));
  const p=M.planReel({title:'',items},measure);
  assert.equal(p.digest,true);assert.equal(p.scenes.length,4);
  assert.ok(p.duration>=15&&p.duration<=30);
});

test('formats match Instagram sizes and every template variant belongs to one family',()=>{
  assert.deepEqual([M.FORMATS.reel.w,M.FORMATS.reel.h],[1080,1920]);
  assert.deepEqual([M.FORMATS.story.w,M.FORMATS.story.h],[1080,1920]);
  assert.deepEqual([M.FORMATS.post45.w,M.FORMATS.post45.h],[1080,1350]);
  assert.deepEqual([M.FORMATS.post11.w,M.FORMATS.post11.h],[1080,1080]);
  assert.deepEqual(M.VARIANTS.map(v=>v.id),['glass','immersive','headline']);
});

test('desks resolve old ids, dates read the stored format, and the caption carries title, link and tags',()=>{
  assert.equal(M.deskOf('sarduiyeh').id,'sardouiyeh');assert.equal(M.deskOf('city-village').id,'social');assert.equal(M.deskOf('nope').id,'social');
  const d=M.parseDate('Thu 2026-12-31 2:46 AM PST (UTC-08:00)');
  assert.equal(d.toISOString(),'2026-12-31T10:46:00.000Z');
  assert.match(M.persianDate(d),/۱۴۰۵/);
  const c=M.caption({title,lead,place:'جیرفت',url:'https://nabzesardo.ir/news/abc'});
  assert.ok(c.startsWith(title));assert.match(c,/https:\/\/nabzesardo\.ir\/news\/abc/);assert.match(c,/#نبض_ساردو/);assert.match(c,/#جیرفت/);
  assert.equal(M.fileBase({code:'abc/../x'}),'nabz-sardo-abc..x'.replace('..',''));
});

test('Reel summary pages never end on a single orphan line and skip teaser fragments cut with an ellipsis',()=>{
  const long='این بازار هفتگی که با همت و تلاش اهالی روستا، دهیار و شوراها و با حمایت فرماندار جیرفت راه‌اندازی شده، علاوه بر عرضه انواع سبزی تازه، زمینه رونق مشاغل خانگی و حمایت از کسب‌وکارهای محلی، به‌ویژه برای زنان روستا را فراهم کرده است.';
  const p=M.planReel({title,lead:'خلاصه کوتاه شده…',paragraphs:['جمله اول خبر است.',long]},measure);
  const pages=p.scenes.filter(s=>s.kind==='summary');
  assert.ok(pages.length>=1);
  for(const s of pages.slice(1))assert.ok(s.rows.length>=2,JSON.stringify(s.rows));
  assert.ok(pages.every(s=>s.rows.every(r=>!r.includes('خلاصه کوتاه'))));
});
