const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../gemini-source/src',name),'utf8');

test('Story entry points preserve article sharing, bookmarking and independent card links',()=>{
  for(const name of ['ArticleReader','MagazineCards','LiveHero']){
    const s=src('components/'+name+'.tsx');
    assert.match(s,/<StoryButton article=/);
    assert.match(s,/onToggleBookmark/);
  }
  assert.match(src('components/ArticleReader.tsx'),/onClick=\{handleShare\}/);
  assert.match(src('components/MagazineCards.tsx'),/<\/a>[\s\S]*<StoryButton/);
});

test('Poster canvas exports a Story JPEG with editorial attribution and illustration credits',()=>{
  const s=src('utils/storyPoster.ts');
  assert.match(s,/canvas.width=1080\*scale/);
  assert.match(s,/canvas.height=1920\*scale/);
  assert.match(s,/image\/jpeg/);
  assert.match(s,/a.coverImage[\s\S]*a.gallery[\s\S]*a.illustrationUrl[\s\S]*editorial-v1/);
  assert.match(s,/تصویرسازی با هوش مصنوعی/);
  assert.match(s,/cleanEditorialDeck\(title/);
  assert.match(s,/nabzesardo.ir/);
});

test('Poster sharing requires explicit action, pre-encoded file and download fallback',()=>{
  const s=src('components/StoryStudio.tsx');
  assert.match(s,/files:\[file\]/);
  assert.match(s,/navigator.canShare[\s\S]*navigator.share\(data\)/);
  assert.match(s,/anchor.download=file.name/);
  assert.match(s,/navigator.clipboard.writeText\(link\)/);
  assert.match(s,/onClick=\{share\}/);
  assert.match(s,/onClick=\{download\}/);
  assert.doesNotMatch(s,/fetch\(/);
});

test('Full article replaces a repeated teaser, retaining text and paragraph order',async()=>{
  const {paragraphsForStory}=await import('../gemini-source/src/utils/storyPages.mjs');
  const title='خبر امروز',body=['متن کامل و جزئیات خبر','دومین بند خبر'];
  assert.deepEqual(paragraphsForStory(title,'متن کامل…',[title,...body]),body);
  assert.deepEqual(paragraphsForStory(title,'خلاصه‌ای جداگانه',body),['خلاصه‌ای جداگانه',...body]);
  assert.deepEqual(paragraphsForStory(title,'',[]),[]);
  assert.deepEqual(paragraphsForStory(title,'',[title+' متن کامل و جزئیات خبر',body[1]]),body);
});

test('Slides preserve all lines exactly, without overflow or an orphan final line',async()=>{
  const {splitSlides}=await import('../gemini-source/src/utils/storyPages.mjs');
  for(let n=0;n<240;n++){
    const rows=Array.from({length:n},(_,i)=>'متن '+i+(i%7===5?'؟':''));
    const pages=splitSlides(rows,8,13);
    assert.deepEqual(pages.flat(),rows);
    assert.ok(pages[0].length<=8);
    assert.ok(pages.slice(1).every(p=>p.length>0&&p.length<=13));
    if(n>8)assert.ok(pages.at(-1).length>=4);
    else assert.equal(pages.length,1);
  }
  assert.equal(splitSlides(['a','b','c','d','e','f.','g','h','i','j'],8,13)[0].length,6);
});

test('Studio fetches missing article text, numbers slides and supports saving the whole set',()=>{
  const s=src('components/StoryStudio.tsx');
  assert.match(s,/_summaryOnly\?await fetchLiveArticleByKey/);
  assert.match(s,/full\?\.id===a.id/);
  assert.match(s,/storyZip\(files\)/);
  assert.match(s,/go\(page\+1\)/);
  assert.match(s,/go\(page-1\)/);
  assert.match(src('utils/storyPoster.ts'),/String\(page\+1\).padStart/);
});

test('A source desk name before the lead does not cause a duplicate summary',async()=>{
  const {paragraphsForStory}=await import('../gemini-source/src/utils/storyPages.mjs');
  const lead='نگرانی‌ها درباره هوش مصنوعی به سراسر جهان نفوذ کرده است.';
  const source=['فناوری اطلاعات و ارتباطات نگرانی ها درباره هوش مصنوعی به سراسر جهان نفوذ کرده است. گزارش کامل'];
  assert.deepEqual(paragraphsForStory('تیتر خبر',lead,source),source);
});

test('Persian justification distributes a small gap and leaves sparse lines alone',async()=>{
  const {storySpacing}=await import('../gemini-source/src/utils/storyPages.mjs');
  assert.equal(storySpacing(838,878,8,46),5);
  assert.equal(storySpacing(400,878,6,46),0);
  assert.equal(storySpacing(890,878,4,46),0);
  assert.equal(storySpacing(830,878,1,46),0);
  assert.equal(storySpacing(700,878,4,46),46*.36);
});

test('Posters preserve paragraph endings, avoid duplicated glass art and offer preview zoom',()=>{
  const poster=src('utils/storyPoster.ts');
  assert.match(poster,/fa&&!plan\.endLines/);
  assert.doesNotMatch(poster,/picture\(0,0,1080,1920\)/);
  assert.match(src('components/StoryStudio.tsx'),/setZoom\(!zoom\)/);
  assert.match(src('components/studio.css'),/\.story-zoom/);
});
