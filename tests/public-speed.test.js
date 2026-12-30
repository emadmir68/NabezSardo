const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const http=require('node:http');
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

test('JPEG compression preserves URLs, GIFs and small uploads and reduces a large cover',async t=>{
  const browser=['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(p=>fs.existsSync(p));
  if(!browser)return t.skip('Chrome not installed');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cover-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const src=fs.readFileSync(path.resolve(__dirname,'../gemini-source/src/services/api.ts'),'utf8');
  const helper=src.slice(src.indexOf('async function smallerCover'),src.indexOf('export async function syncArticleToApi')).replace('(src: string): Promise<string>','(src)');
  const html=`<!doctype html><body><script>
    ${helper}
    (async()=>{
      const c=document.createElement('canvas');c.width=2800;c.height=1800;
      const ctx=c.getContext('2d');
      for(let i=0;i<5000;i++){ctx.fillStyle='hsl('+(i%360)+',75%,45%)';ctx.fillRect((i*71)%2800,(i*31)%1800,52,54)}
      const pixels=ctx.getImageData(0,0,c.width,c.height);
      let seed=127;
      for(let i=0;i<pixels.data.length;i+=4){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        pixels.data[i]+=((seed>>>28)-8);
      }
      ctx.putImageData(pixels,0,0);
      const src=c.toDataURL('image/jpeg',1),out=await smallerCover(src),img=new Image();
      img.src=out;await img.decode();
      for(const u of ['/uploads/a.jpg','data:image/gif;base64,abc','data:image/jpeg;base64,abc'])if(await smallerCover(u)!==u)throw Error('unexpected conversion');
      return [img.naturalWidth,src.length,out.length,out.startsWith('data:image/webp;base64,')];
    })().catch(()=>['error']).then(r=>fetch('/result',{method:'POST',body:JSON.stringify(r)}));
    </script></body>`;
  const metrics=await new Promise((resolve,reject)=>{
    const srv=http.createServer((req,res)=>{
      if(req.method==='POST'&&req.url==='/result'){
        let result='';
        req.on('data',x=>{result+=x;});
        req.on('end',()=>{res.end('ok');resolve(result);});
      }else if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html);}
      else{res.writeHead(404).end();}
    });
    const timer=setTimeout(()=>reject(Error('cover processing timed out')),35000);
    t.after(()=>{clearTimeout(timer);srv.close();srv.closeAllConnections();});
    srv.on('error',reject);
    srv.listen(0,'127.0.0.1',()=>{
      const child=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+dir+'/profile','http://127.0.0.1:'+srv.address().port+'/'],{stdio:'ignore'});
      child.on('error',reject);
      child.on('exit',code=>reject(Error('browser closed '+code)));
      t.after(()=>child.kill());
    });
  });
  const [width,original,optimized,webp]=JSON.parse(metrics);
  console.log('cover test',width,original,optimized,webp);
  assert.equal(width,2400);
  assert.equal(webp,true);
  assert.ok(optimized<original*0.9);
});
