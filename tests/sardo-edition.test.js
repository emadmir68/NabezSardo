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
