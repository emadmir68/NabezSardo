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
