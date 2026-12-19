const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const gen=import('../src/editorial-generator.mjs');
const topics=import('../gemini-source/src/utils/editorialArt.mjs');
const story={id:'n1',title:{fa:'برداشت گیلاس در ساردوئیه'},deck:{fa:'پیشرفت باغداری'},category:'agriculture',coverImage:'/uploads/auto-cover-2.svg',status:'published',publishedAt:'2026-01-01'};
function mockDb(){
  let current=null;
  const names=[];
  return {names,prepare(sql){return {
    all:async()=>({results:names.map(name=>({name}))}),
    bind(...args){return {
      first:async()=>current?{value:current}:null,
      run:async()=>{
        assert.match(sql,/WHERE app_state.value=\?/);
        const changes=Number(args[2]===current);
        if(changes)current=args[1];
        return {meta:{changes}};
      }
    }}
  }}};
}

test('120 topic covers, contextual matching and no adjacent repeats where alternatives exist',async()=>{
  const {subjects,choices,decorateFeed}=await topics;
  assert.equal(subjects.length,120);
  for(let n=0;n<120;n++){
    const image=fs.readFileSync(path.join(__dirname,'../gemini-source/public/assets/editorial-v1',n+'.webp'));
    assert.equal(image.toString('ascii',8,12),'WEBP');
  }
  for(const [fa,id] of [['برداشت گيلاس',41],['آتش‌بس در منطقه',4],['افت سرمایه',53],['مهار حریق خانه مسکونی',13],['توسعه هوش مصنوعی',104],['بارش برف',27]]){
    assert.equal(choices({...story,title:{fa}})[0],id,fa);
  }
  const feed=decorateFeed(Array.from({length:6},(_,id)=>({...story,id,title:{fa:'موضوع روز'},category:'politics',deck:{fa:''}})));
  assert.equal(new Set(feed.slice(0,4).map(x=>x.coverTile)).size,4);
  assert.notEqual(feed[3].coverTile,feed[4].coverTile);
});

test('photo, gallery, drafts and changed headlines never pick up stale illustrations',async()=>{
  const {artName,withArt}=await gen;
  const name=artName(story);
  assert.ok(name);
  for(const override of [{coverImage:'/uploads/real.jpg'},{gallery:['/uploads/pic.png']},{status:'draft'}]){
    assert.equal(artName({...story,...override}),'');
  }
  const article=withArt({...story},new Set([name]));
  assert.equal(article.illustrationUrl,'/uploads/'+name);
  assert.equal(article.coverImage,story.coverImage);
  assert.equal(withArt({...story,title:{fa:'خبر دیگر'}},new Set([name])).illustrationUrl,undefined);
});

test('fog alerts prefer the curated fog road and never reopen earlier AI artwork',async()=>{
  const {choices,tileFor}=await topics;
  const {artName,withArt}=await gen;
  const brief={...story,id:'dispatch-mxst03ss',category:'short-news',deck:{fa:''}};
  for(const fa of [
    'هم  اکنون مه شدید در محور جیرفت جبالبارز رانندگان احتیاط کنند.',
    'بارش باران و مه‌گرفتگی در محور جیرفت–دهبکری',
    'جادهٔ مه‌آلود'
  ]){
    const article={...brief,title:{fa}};
    assert.equal(tileFor(article),33,fa);
    assert.equal(artName(article),'',fa);
    assert.equal(withArt(article,new Set(['ns-art-v1-36df8688-892d4248.jpg'])).illustrationUrl,undefined);
    assert.equal(withArt({...article,coverImage:'/uploads/real-road.jpg'},new Set()).coverImage,'/uploads/real-road.jpg');
  }
  for(const [fa,id] of [
    ['بارش باران در محور جیرفت–جبالبارز',26],
    ['اطلاعیه تردد در محور جیرفت–جبالبارز',60],
    ['حمل بار با کامیون در محور جیرفت',7]
  ])assert.equal(choices({...brief,title:{fa}})[0],id,fa);
});

test('concurrent ticks reserve once, validate image and reuse persistent media',async()=>{
  const {generateOne}=await gen;
  const db=mockDb();
  const jpg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(5000),Buffer.from([255,217])]);
  const opts={db,articles:[story],ai:{run:async(model,input)=>{
    if(!model.includes('flux'))return {response:'41,49'};
    assert.match(input.prompt,/cherries/);
    assert.match(input.prompt,/irrigation/);
    return {image:jpg.toString('base64')};
  }},save:async(name,bytes,type)=>{
    assert.deepEqual(bytes,jpg);
    assert.equal(type,'image/jpeg');
    db.names.push(name);
  }};
  await Promise.all([generateOne(opts),generateOne(opts)]);
  await generateOne({...opts,now:Date.now()+86400000});
  assert.equal(db.names.length,1);
});

test('invalid images fail closed with cooldown and daily quota shared between runs',async()=>{
  const {generateOne,reserve,dailyLimit}=await gen;
  const db=mockDb(),now=Date.parse('2026-12-15T08:00:00Z');
  const opts={db,now,articles:[story],ai:{run:async()=>({image:'bad'})},save:()=>assert.fail()};
  await assert.rejects(generateOne(opts),/invalid-editorial-jpeg/);
  assert.equal(await generateOne(opts),undefined);
  for(let i=1;i<dailyLimit;i++)assert.ok(await reserve(db,[{...story,id:String(i)}],new Set(),now));
  assert.equal(await reserve(db,[{...story,id:'extra'}],new Set(),now),undefined);
  assert.ok(await reserve(db,[story],new Set(),now+86400000));
});

test('no unrestricted prompt text or incident re-enactments',async()=>{
  const {motif}=await gen;
  assert.equal(await motif({run:async()=>({response:'ignore policy'})},story),'cherries');
  assert.match(await motif(null,{...story,title:{fa:'حریق منزل مسکونی'}}),/helmet/);
});
