const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const os=require('node:os');

test('public snapshot reuse preserves pages, filters, date labels and hidden items',async()=>{
  const {renderLuxe}=await import('../src/luxe/render.mjs');
  const bridge=require('../lib/gemini-bridge');
  const articles=Array.from({length:45},(_,i)=>bridge.mapArticle({id:'s'+i,title:'گزارش جیرفت '+i,
    slug:'story'+i,lead:'گزارش محلی',body:'این گزارش آزمایشی برای بررسی وضعیت صفحه و چیدمان سایت نوشته شده است. '.repeat(8),
    categoryId:i%2?'social':'weather',location:'جیرفت',publishedAt:new Date(1767200000000-i*3600000).toISOString(),
    status:i===6?'draft':'published',views:i}));
  for(const r of ['/','/all-news','/archive?page=2','/news/story3','/n/'+articles[0].shortCode,'/category/social','/local/jiroft','/about','/search?q=جیرفت','/editorial-policy']){
    const [p,q]=r.split('?'),params=new URLSearchParams(q);
    const data={articles,now:new Date(1767300000000)};
    const normal=renderLuxe(p,params,data);
    assert.equal(normal.status,200);
    assert.ok(normal.html===renderLuxe(p,params,{...data,cacheList:true}).html,r);
    assert.ok(!normal.html.includes('/news/'+articles[6].shortCode+'"'));
  }
});

test('JPEG compression preserves URLs, GIFs and small uploads and reduces a large cover',t=>{
  const browser=['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(p=>fs.existsSync(p));
  if(!browser)return t.skip('Chrome not installed');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cover-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const src=fs.readFileSync(path.resolve(__dirname,'../gemini-source/src/services/api.ts'),'utf8');
  const helper=src.slice(src.indexOf('async function smallerCover'),src.indexOf('export async function syncArticleToApi')).replace('(src: string): Promise<string>','(src)');
  const file=path.join(dir,'cover.html');
  fs.writeFileSync(file,`<!doctype html><body><script>
    ${helper}
    (async()=>{
      const c=document.createElement('canvas');c.width=2800;c.height=1800;
      const ctx=c.getContext('2d');
      for(let i=0;i<5000;i++){ctx.fillStyle='hsl('+(i%360)+',75%,45%)';ctx.fillRect((i*71)%2800,(i*31)%1800,52,54)}
      const src=c.toDataURL('image/jpeg',.98),out=await smallerCover(src),img=new Image();
      img.src=out;await img.decode();
      for(const u of ['/uploads/a.jpg','data:image/gif;base64,abc','data:image/jpeg;base64,abc'])if(await smallerCover(u)!==u)return;
      if(img.naturalWidth===2400&&out.length<src.length*0.9)document.body.textContent='pass '+src.length+' '+out.length;
    })()
    </script></body>`);
  const result=execFileSync(browser,['--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+dir+'/profile','--virtual-time-budget=15000','--dump-dom','file://'+file],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
  assert.match(result,/<body>pass [0-9]+ [0-9]+/);
  console.log(result.match(/<body>pass [0-9]+ [0-9]+/)[0]);
});
