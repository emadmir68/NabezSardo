const test=require('node:test');
const assert=require('node:assert/strict');
const {mapArticle}=require('../lib/gemini-bridge');
const article={id:'a',title:'اخبار محلی',body:'بارندگی در روستاهای جنوب کرمان ادامه دارد.',status:'published'};
test('reuse the Persian text only when no translation exists',()=>{
 const fallback=mapArticle(article);
 assert.deepEqual(fallback.body.en,fallback.body.fa);
 assert.notEqual(fallback.body.fa.length,0);
 const translated=mapArticle({...article,bodyEn:'Rain continues in southern villages.'});
 assert.deepEqual(translated.body.en,['Rain continues in southern villages.']);
 assert.deepEqual(mapArticle(article,{summary:true}).body,{fa:[],en:[]});
});
test('the public login page keeps its error, noindex and POST form',()=>{
 const views=require('../lib/views-v2');
 const html=views.login(true);
 assert.match(html,/class="rb-error"/);
 assert.match(html,/method="post" action="\/admin\/login"/);
 assert.match(html,/noindex,nofollow/);
 assert.doesNotMatch(views.login(false),/class="rb-error"/);
});
test('the archive uses the same published snapshot and excludes drafts',()=>{
 const views=require('../lib/views-v2'),store=require('../lib/store');
 const db={settings:{},categories:[],articles:[{...article,status:'published',slug:'local',publishedAt:'2026-12-25T00:00:00Z'},{...article,id:'b',status:'draft',title:'privateDraft'}]};
 const ready=store.published(db);
 const html=views.archive(db,{},ready);
 assert.equal(html,views.archive(db));
 assert.doesNotMatch(html,/privateDraft/);
});
