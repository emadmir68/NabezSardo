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

const dispatch=(fa,deck='')=>({...story,title:{fa},deck:{fa:deck},category:'short-news'});
const fogAlert=dispatch('⭕️هم  اکنون مه شدید در محور جیرفت جبالبارز رانندگان احتیاط کنند.');

test('Road fog stays on the foggy road for summaries, Stories and repeated briefs',async()=>{
  const {choices,decorateFeed,tileFor}=await topics;
  const variants=[fogAlert,dispatch('پلیس راه از مه‌گرفتگی در گردنه خبر داد'),
    dispatch('مِه غلیظ در جاده‌ جیرفت'),dispatch('محور جبالبارز مه‌آلود است'),
    dispatch('هشدار به رانندگان در محور جیرفت','کاهش شدید دید افقی در گردنه به علت مه سنگین'),
    dispatch('مهگرفتگی شدید در محور جیرفت'),dispatch('کاهش دید افقی در گردنه به دلیل مِه')];
  for(const a of variants){
    assert.deepEqual(choices(a),[33],a.title.fa);
    assert.equal(tileFor(a,[33]),33);
  }
  assert.ok(decorateFeed(variants).every(a=>a.coverTile===33));
});

test('Weather words, events and specific objects outrank incidental institutions and places',async()=>{
  const {choices}=await topics;
  for(const [text,expected] of [
    ['هشدار پلیس در محور جیرفت به علت گرد و غبار و کاهش دید',29],
    ['کاهش دید در محور بر اثر بارش برف',27],
    ['گزارش فرماندار از قطعی برق در روستا',56],
    ['جلسه شورای شهر درباره افتتاح بیمارستان',109],
    ['اطلاعیه مهم پلیس راه',25],
    ['برقراری تردد در محور جیرفت',7],
    ['افزایش قیمت طلای خام',52],
    ['سقوط سنگ در محور جیرفت',22],
    ['کاهش دید افقی در گردنه',20],
    ['افزایش قیمت گیلاس در بازار جیرفت',41],
    ['مهار حریق منزل مسکونی',13],['مانور امداد در جاده مه‌آلود',4],
    ['تصادف در جاده مه‌آلود',20],['مهلت ثبت نام آزمون مدارس',94]
  ])assert.equal(choices(dispatch(text))[0],expected,text);
  for(const text of ['همه رانندگان','ادامه تردد در محور','هشتم ماه مه در جاده','برنامه مدرسه','مهارت رانندگی']){
    assert.ok(!choices(dispatch(text)).includes(33),text);
  }
});

test('Stale fog art is skipped without retiring unrelated media or real photos',async()=>{
  const {motif,artName,withArt}=await gen;
  const {hash}=await topics;
  function oldKey(a){
    const key=JSON.stringify([a.id,a.title.fa,a.deck.fa,a.category,a.region]);
    return 'ns-art-v1-'+hash(key).toString(16)+'-'+hash(key,5381).toString(16)+'.jpg';
  }
  assert.equal(artName(story),oldKey(story));
  assert.notEqual(artName(fogAlert),oldKey(fogAlert));
  assert.equal(withArt({...fogAlert},new Set([oldKey(fogAlert)])).illustrationUrl,undefined);
  assert.equal(artName({...fogAlert,gallery:['/uploads/real.jpg']}),'');
  assert.equal(artName({...fogAlert,coverImage:'/uploads/real.jpg'}),'');
  for(const category of ['incidents','short-news','weather']){
    const prompt=await motif({run:async()=>({response:'7,60'})},{...fogAlert,category});
    assert.match(prompt,/fog.*road/);
    assert.doesNotMatch(prompt,/truck|boulevard/);
  }
});

test('A specific subject survives an unrelated machine suggestion and a general headline can use its deck',async()=>{
  const {motif}=await gen;
  const {choices}=await topics;
  const model={run:async()=>({response:'7,60'})};
  assert.equal(await motif(model,story),'cherries');
  assert.equal(choices(dispatch('اطلاعیه پلیس راه','رانندگان در گردنه با مه غلیظ مواجه هستند'))[0],33);
  assert.equal(choices(dispatch('هشدار پلیس در محور جیرفت','سقوط سنگ در گردنه'))[0],22);
  assert.equal(choices(dispatch('افتتاح بیمارستان جیرفت','همزمان در گردنه مه غلیظ گزارش شد'))[0],109);
});
