const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('mountain edition keeps its mobile and reduced-motion styles on the public page',()=>{
 const css=fs.readFileSync('gemini-source/src/sardo.css','utf8');
 assert.match(fs.readFileSync('gemini-source/src/main.tsx','utf8'),/import '.\/sardo.css'/);
 for(const key of ['prefers-reduced-motion:no-preference','max-width:700px','.edition-opening','.dark .pg-site','.folio-link:focus-visible'])assert.ok(css.includes(key),key);
});
test('related suggestions favor matching topics and exclude duplicate titles',async()=>{
 const {relevant}=await import('../gemini-source/src/utils/relevant.mjs');
 const make=(id,fa,region)=>({id,title:{fa},region,category:'local'});
 const lead=make(1,'سیلاب جیرفت','جیرفت');
 assert.deepEqual(relevant([lead,make(2,'سیلاب جیرفت'),make(3,'ورزش'),make(4,'هشدار سیلاب','جیرفت')],lead,'fa').map(x=>x.id),[4,3]);
});
test('desk chart excludes drafts, escapes titles and preserves missing statuses',()=>{
 const {insights}=require('../lib/desk-insights');
 const html=insights([{title:'<test>',status:'published',views:30,distribution:{telegram:{status:'sent'}}},{title:'draftItem',status:'draft',views:900}]);
 assert.match(html,/&lt;test&gt;/);assert.match(html,/ارسال شد/);assert.match(html,/ثبت نشده/);
 assert.doesNotMatch(html,/draftItem/);
});
test('digest uses the latest Tehran publication date, excluding drafts, duplicates and future items',async()=>{
 const {dailyHeadlines}=await import('../gemini-source/src/utils/reelDays.mjs');
 const make=(fa,date,status='published')=>({title:{fa},publishedAt:'2026-12-'+date+':00Z',status});
 const list=[make('قدیمی','26T20:29'),make('اول','26T20:30'),make('دوم','27T03:30'),make('دوم','27T03:31'),make('بعد','28T10:00'),make('پیش‌نویس','27T09:00','draft')];
 assert.deepEqual(dailyHeadlines(list,'fa',Date.parse('2026-12-27T10:00Z')).map(a=>a.title.fa),['دوم','اول']);
});
test('portrait reels register their video track before encoding and allow local previews',()=>{
 const encoder=fs.readFileSync('gemini-source/src/utils/portableVideo.ts','utf8');
 assert.match(encoder,/out\.addVideoTrack\(source,[^;]+;\s*await out\.start\(\)/);
 assert.match(fs.readFileSync('gemini-source/src/utils/newsReel.ts','utf8'),/\[1080,720\]/);
 assert.match(fs.readFileSync('src/worker.js','utf8'),/media-src 'self' blob: https:/);
});
