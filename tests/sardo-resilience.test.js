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
