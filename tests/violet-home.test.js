const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = file => fs.readFileSync(path.join(__dirname, '../gemini-source/src', file), 'utf8');

test('Violet homepage reads published stories and only offers available video', () => {
  const hero = src('components/LiveHero.tsx');
  assert.match(src('App.tsx'), /articles=\{publishedArticles\}/);
  assert.match(hero, /articles\.filter\(item=>item\.videoUrl\)/);
  assert.match(hero, /videos\.length>0&&<section/);
  assert.match(hero, /articles\.slice\(0,6\)/);
  assert.match(src('components/StoryStrip.tsx'), /showModal\(/);
  assert.match(src('main.tsx'), /violet\.css/);
});
