const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=name=>read('gemini-source/src/'+name);

test('Story entry points preserve article sharing, bookmarking and independent card links',()=>{
  for(const name of ['ArticleReader','MagazineCards','LiveHero']){
    const s=src('components/'+name+'.tsx');
    assert.match(s,/<StoryButton article=/);
    assert.match(s,/onToggleBookmark/);
  }
  assert.match(src('components/ArticleReader.tsx'),/onClick=\{handleShare\}/);
  assert.match(src('components/MagazineCards.tsx'),/<\/a>[\s\S]*<StoryButton/);
});

test('the editors\' React studio opens the shared Vision Glass media studio, with the full article text',()=>{
  const s=src('components/StoryButton.tsx');
  assert.match(s,/\/assets\/media\/nabz-media-studio\.js/);
  assert.match(s,/_summaryOnly\?await fetchLiveArticleByKey/);
  assert.match(s,/fromApiArticle/);
  assert.match(s,/tab:'reel'/);
  // The old dark/gold poster and reel code (and its video library) are gone.
  for(const f of ['components/StoryStudio.tsx','components/ReelTools.tsx','utils/newsReel.ts','utils/portableVideo.ts','utils/storyPoster.ts','utils/storyPages.mjs','utils/reelDays.mjs'])
    assert.equal(fs.existsSync(path.join(__dirname,'../gemini-source/src',f)),false,f);
  assert.doesNotMatch(read('gemini-source/package.json'),/mediabunny/);
});

test('every share entry point reaches the studio: article buttons, older script names and the admin share kit',()=>{
  const studio=read('public/assets/media/nabz-media-studio.js');
  for(const sel of ['data-article-media-studio','data-article-instagram-post','data-article-text-story','data-share-kit-story'])assert.match(studio,new RegExp(sel));
  assert.match(studio,/'fulltext'/);assert.match(studio,/'post'/);assert.match(studio,/'reel'/);
  const kit=read('lib/view-admin.js');
  assert.match(kit,/data-share-kit-story\b/);
  assert.match(kit,/<script src="\/assets\/media\/nabz-media-studio\.js" defer><\/script>/);
  assert.match(kit,/data-story-date=/);
  // The share kit's redistribution form and duplicate-send wording are untouched.
  assert.match(kit,/action="\/admin\/articles\/\$\{e\(a\.id\)\}\/redistribute"/);
  assert.match(kit,/شبکه‌های ارسال‌شده یا با نتیجه نامشخص دوباره ارسال نمی‌شوند/);
});

test('sharing needs an explicit tap on a prepared file, with a download fallback and the caption copied',()=>{
  const s=read('public/assets/media/nabz-media-studio.js');
  assert.match(s,/navigator\.canShare\(payload\)[\s\S]*navigator\.share\(payload\)/);
  assert.match(s,/a = h\('a', \{ href: u, download: file\.name \}\)/);
  assert.match(s,/copyText\(capText\)/);
  assert.match(s,/disabled: true/); // buttons wait for the rendered file
});

test('the media studio sends nothing anywhere: no POST, no distribution endpoints',()=>{
  for(const f of ['public/assets/media/nabz-media-studio.js','public/assets/media/nabz-media.js']){
    const s=read(f);
    assert.doesNotMatch(s,/method:\s*['"]POST/i);
    assert.doesNotMatch(s,/telegram|rubika|whatsapp|redistribute|\/admin\//i);
  }
});

test('blob previews are allowed by the content security policy',()=>{
  assert.match(read('src/worker.js'),/img-src 'self' data: blob: https:/);
  assert.match(read('app.js'),/img-src 'self' data: blob: https:/);
});
