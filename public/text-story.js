/* Complete text-only stories. Layout helpers are shared with Node regression tests. */
(function(global){
  'use strict';
  const WIDTH=1080,HEIGHT=1920,CONTENT_TOP=346,CONTENT_BOTTOM=1650,CONTENT_WIDTH=820;
  function clean(value){return String(value||'').replace(/[ \t\r]+/g,' ').trim();}
  function storyParagraphs(input){
    const body=String(input.body||'').split(/\n+/).map(clean).filter(Boolean);
    const lead=clean(input.lead);
    const first=body.join(' ').replace(/\s+/g,' ').trim();
    if(lead&&!(first===lead||first.startsWith(lead+' ')))body.unshift(lead);
    return body;
  }
  function graphemes(value){
    if(typeof Intl.Segmenter==='function')return Array.from(new Intl.Segmenter('fa',{granularity:'grapheme'}).segment(value),x=>x.segment);
    return Array.from(value);
  }
  function wrapText(value,maxWidth,measure){
    const result=[];let line='';
    function flush(){if(line){result.push(line);line='';}}
    for(const paragraph of String(value||'').split(/\n+/)){
      for(const word of paragraph.trim().split(/\s+/).filter(Boolean)){
        const next=line?line+' '+word:word;
        if(measure(next)<=maxWidth){line=next;continue;}
        flush();
        if(measure(word)<=maxWidth){line=word;continue;}
        for(const part of graphemes(word)){
          if(line&&measure(line+part)>maxWidth)flush();
          line+=part;
        }
      }
      flush();
    }
    return result;
  }
  function paginateStory(input,measure){
    const blocks=[];
    if(clean(input.title))blocks.push({text:input.title,kind:'title',font:76,height:110,weight:800});
    storyParagraphs(input).forEach(text=>blocks.push({text,kind:'body',font:52,height:78,weight:500}));
    const pages=[];let page={items:[]},y=CONTENT_TOP;
    function nextPage(){if(page.items.length)pages.push(page);page={items:[]};y=CONTENT_TOP;}
    blocks.forEach((block,index)=>{
      if(index&&page.items.length)y+=22;
      const lines=wrapText(block.text,CONTENT_WIDTH,text=>measure(text,block.font,block.weight));
      for(const [lineIndex,text] of lines.entries()){
        if(y+block.height>CONTENT_BOTTOM)nextPage();
        page.items.push({...block,text,y,justify:block.kind==='body'&&lineIndex<lines.length-1});y+=block.height;
      }
    });
    nextPage();
    return pages.length?pages:[{items:[]}];
  }
  function justifyText(text,maxWidth,measure){
    const gaps=(text.match(/ /g)||[]).length,extra=maxWidth-measure(text);
    // Keep the whole shaped line together: Persian joins, bidi and numbers
    // retain their logical order. Hair spaces add evenly balanced word gaps.
    if(!gaps||extra<=0||extra/gaps>52)return text;
    const step=measure(' \u200a')-measure(' ');
    if(!(step>0))return text;
    for(let count=Math.floor(extra/step);count>0;count--){
      let gap=0;
      const padded=text.replace(/ /g,()=>{
        const before=Math.floor(gap*count/gaps);gap++;
        return ' '+'\u200a'.repeat(Math.floor(gap*count/gaps)-before);
      });
      if(measure(padded)<=maxWidth)return padded;
    }
    return text;
  }
  function extractText(node){
    if(!node)return '';
    const blockTags=new Set(['P','DIV','SECTION','ARTICLE','H1','H2','H3','H4','H5','H6','LI','UL','OL','BLOCKQUOTE','TR','TABLE','PRE','FIGCAPTION','TD','TH']);
    function visit(n){
      if(n.nodeType===3)return n.nodeValue||'';
      if(n.nodeType!==1)return '';
      if(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE'].includes(n.tagName)||n.hidden||n.getAttribute?.('aria-hidden')==='true')return '';
      if(n.tagName==='BR')return '\n';
      const text=Array.from(n.childNodes||[]).map(visit).join('');
      return blockTags.has(n.tagName)?'\n'+text+'\n':text;
    }
    return visit(node).replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  const CRC_TABLE=Array.from({length:256},(_,n)=>{
    let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;
  });
  function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  async function zipFiles(files){
    const chunks=[],directory=[];let offset=0;
    for(const file of files){
      const name=new TextEncoder().encode(file.name),data=new Uint8Array(await file.arrayBuffer()),crc=crc32(data);
      const local=new Uint8Array(30+name.length),lv=new DataView(local.buffer);
      lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);
      lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);
      lv.setUint16(26,name.length,true);local.set(name,30);
      const entry=new Uint8Array(46+name.length),ev=new DataView(entry.buffer);
      ev.setUint32(0,0x02014b50,true);ev.setUint16(4,20,true);ev.setUint16(6,20,true);ev.setUint16(8,0x800,true);
      ev.setUint16(14,33,true);ev.setUint32(16,crc,true);ev.setUint32(20,data.length,true);ev.setUint32(24,data.length,true);
      ev.setUint16(28,name.length,true);ev.setUint32(42,offset,true);entry.set(name,46);
      chunks.push(local,data);directory.push(entry);offset+=local.length+data.length;
    }
    if(files.length>65535||offset>0xffffffff)throw new Error('story-archive-too-large');
    const size=directory.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),view=new DataView(end.buffer);
    view.setUint32(0,0x06054b50,true);view.setUint16(8,files.length,true);view.setUint16(10,files.length,true);
    view.setUint32(12,size,true);view.setUint32(16,offset,true);
    return new Blob([...chunks,...directory,end],{type:'application/zip'});
  }
  function drawPage(ctx,page,index,total,input){
    const en=input.lang==='en',edge=en?130:950;
    const round=(x,y,w,h,r)=>{
      ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
      ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
    };
    const pulse=(x,y,scale,color,width)=>{
      ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();
      [[0,38],[38,38],[49,23],[64,57],[82,6],[99,49],[114,31],[129,38],[163,38]].forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py));
      ctx.stroke();ctx.restore();
    };
    // Vision Glass: a living colour field (ocean blue, teal, violet, rose, amber) behind a frosted reading pane.
    ctx.fillStyle='#1e3f8e';ctx.fillRect(0,0,WIDTH,HEIGHT);
    const blob=(x,y,r,color)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,WIDTH,HEIGHT);};
    blob(980,200,760,'rgba(20,168,196,.82)');blob(60,980,820,'rgba(124,78,240,.78)');blob(900,1720,760,'rgba(228,80,150,.6)');blob(120,1900,640,'rgba(246,152,82,.55)');
    ctx.strokeStyle='rgba(255,255,255,.06)';ctx.lineWidth=2;
    for(let i=0;i<9;i++){ctx.beginPath();ctx.moveTo(0,1380+i*34);ctx.bezierCurveTo(360,1260+i*40,720,1520+i*30,WIDTH,1340+i*36);ctx.stroke();}
    pulse(-130,1410,7,'rgba(255,255,255,.05)',.7);
    ctx.strokeStyle='rgba(255,255,255,.42)';ctx.lineWidth=2;round(58,116,964,1700,40);ctx.stroke();
    ctx.direction=en?'ltr':'rtl';ctx.textAlign=en?'left':'right';ctx.textBaseline='top';
    const brandX=en?248:828;
    // brand mark: gradient glass tile with the heartbeat line
    const mx=en?100:868,my=150;
    const mark=ctx.createLinearGradient(mx,my,mx+92,my+92);mark.addColorStop(0,'#22c6e0');mark.addColorStop(.5,'#3f5ee8');mark.addColorStop(1,'#c447a0');
    ctx.fillStyle=mark;round(mx,my,92,92,28);ctx.fill();ctx.strokeStyle='rgba(255,255,255,.6)';ctx.lineWidth=2;ctx.stroke();
    pulse(mx+10,my+28,.44,'#ffffff',8);
    ctx.fillStyle='#ffffff';ctx.font='900 58px Vazirmatn, Tahoma, sans-serif';
    ctx.shadowColor='rgba(10,20,80,.35)';ctx.shadowBlur=24;
    ctx.fillText(en?'NABEZ SARDO':'نبض ساردو',brandX,144);ctx.shadowBlur=0;
    ctx.fillStyle='rgba(235,242,255,.9)';ctx.font='600 25px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(en?'LOCAL NEWSROOM / SOUTH KERMAN':'روایت زنده ساردوئیه، جیرفت و جنوب کرمان',brandX,214);
    ctx.fillStyle='rgba(255,255,255,.2)';round(110,258,860,52,26);ctx.fill();ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=1.5;ctx.stroke();
    ctx.fillStyle='#ffffff';ctx.font='800 27px Vazirmatn, Tahoma, sans-serif';
    const category=String(input.category|| (en?'LOCAL REPORT':'گزارش محلی'));
    ctx.fillText(category,edge,266);
    ctx.save();ctx.direction='ltr';ctx.textAlign=en?'right':'left';ctx.font='700 24px Arial, sans-serif';ctx.fillStyle='rgba(255,255,255,.85)';
    ctx.fillText(index===0?'NEWS / FULL STORY':'NEWS / CONTINUED',en?950:130,271);ctx.restore();
    ctx.save();ctx.shadowColor='rgba(10,20,60,.45)';ctx.shadowBlur=60;ctx.shadowOffsetY=22;
    const panel=ctx.createLinearGradient(90,322,990,1648);
    panel.addColorStop(0,'rgba(255,255,255,.95)');panel.addColorStop(1,'rgba(244,247,255,.94)');
    ctx.fillStyle=panel;round(90,322,900,1346,36);ctx.fill();ctx.restore();
    const rim=ctx.createLinearGradient(90,322,990,1668);rim.addColorStop(0,'rgba(255,255,255,1)');rim.addColorStop(.5,'rgba(255,255,255,.4)');rim.addColorStop(1,'rgba(255,255,255,.85)');
    ctx.strokeStyle=rim;ctx.lineWidth=2;round(90,322,900,1346,36);ctx.stroke();
    const titleItems=page.items.filter(item=>item.kind==='title');
    if(titleItems.length){
      const last=titleItems[titleItems.length-1];
      ctx.fillStyle='rgba(61,92,224,.07)';round(106,330,868,Math.min(last.y+last.height+8,1660)-330,26);ctx.fill();
      const bar=ctx.createLinearGradient(0,350,0,460);bar.addColorStop(0,'#22c6e0');bar.addColorStop(.5,'#3f5ee8');bar.addColorStop(1,'#c447a0');
      ctx.fillStyle=bar;ctx.fillRect(en?108:965,350,5,Math.min(110,last.y+last.height-350));
    }
    const number=n=>Number(n).toLocaleString(en?'en-US':'fa-IR');
    for(const item of page.items){
      ctx.font=item.weight+' '+item.font+'px Vazirmatn, Tahoma, sans-serif';
      const text=item.justify?justifyText(item.text,CONTENT_WIDTH,value=>ctx.measureText(value).width):item.text;
      ctx.fillStyle=item.kind==='title'?'#0b1630':'#17213b';ctx.fillText(text,edge,item.y);
    }
    ctx.fillStyle='#ffffff';ctx.font='800 28px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(index===total-1?(en?'END OF STORY':'پایان خبر'):(en?'CONTINUED ON NEXT STORY':'ادامه در استوری بعدی ←'),edge,1701);
    ctx.save();ctx.direction='ltr';ctx.textAlign=en?'right':'left';ctx.fillStyle='rgba(255,255,255,.9)';ctx.font='700 29px Vazirmatn, Tahoma, sans-serif';
    ctx.fillText(number(index+1)+' / '+number(total),en?950:130,1701);ctx.restore();
    const rule=ctx.createLinearGradient(130,0,950,0);rule.addColorStop(0,'rgba(126,231,255,0)');rule.addColorStop(.3,'rgba(126,231,255,.9)');rule.addColorStop(.7,'rgba(255,159,208,.9)');rule.addColorStop(1,'rgba(255,159,208,0)');
    ctx.fillStyle=rule;ctx.fillRect(130,1750,820,2);
    ctx.direction='ltr';ctx.textAlign='center';ctx.fillStyle='rgba(255,255,255,.88)';ctx.font='600 24px Arial, sans-serif';
    ctx.fillText(input.url.replace(/^https?:\/\//,''),540,1770);
    ctx.fillStyle='rgba(255,255,255,.3)';round(320,1844,440,6,3);ctx.fill();
    const prog=ctx.createLinearGradient(320,0,760,0);prog.addColorStop(0,'#7ee7ff');prog.addColorStop(1,'#ff9fd0');
    ctx.fillStyle=prog;round(320,1844,Math.max(6,440*((index+1)/total)),6,3);ctx.fill();
  }
  async function renderStories(input,onProgress=()=>{},isCancelled=()=>false){
    try{if(document.fonts)await Promise.race([Promise.all([document.fonts.load('500 52px Vazirmatn'),document.fonts.load('800 76px Vazirmatn')]),new Promise(resolve=>setTimeout(resolve,4000))]);}catch{}
    const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=HEIGHT;
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('story-canvas-unavailable');
    try{
      const pages=paginateStory(input,(text,font,weight)=>{
        ctx.font=weight+' '+font+'px Vazirmatn, Tahoma, sans-serif';return ctx.measureText(text).width;
      });
      const files=[];
      for(let i=0;i<pages.length;i++){
        if(isCancelled())return null;
        drawPage(ctx,pages[i],i,pages.length,input);
        const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('story-png-failed')),'image/png'));
        files.push(new File([blob],'nabze-sardo-text-story-'+String(i+1).padStart(3,'0')+'-of-'+String(pages.length).padStart(3,'0')+'.png',{type:'image/png'}));
        onProgress(i+1,pages.length);
      }
      return files;
    }finally{canvas.width=0;canvas.height=0;}
  }
  function mount(){
    const article=document.querySelector('[data-article-root]'),openButton=document.querySelector('[data-article-text-story]');
    if(!article||!openButton)return;
    const dialog=document.createElement('dialog');
    dialog.className='text-story-dialog';dialog.setAttribute('aria-labelledby','text-story-heading');
    dialog.innerHTML='<div class="text-story-panel"><button type="button" class="text-story-close" aria-label="بستن">×</button><h2 id="text-story-heading">استوری متن کامل خبر</h2><p class="text-story-status" role="status" aria-live="polite"></p><div class="text-story-preview"></div><div class="text-story-navigation"><button type="button" data-text-prev>قبلی</button><span data-text-page></span><button type="button" data-text-next>بعدی</button></div><div class="text-story-buttons"><button type="button" data-text-share-all>اشتراک همه استوری‌ها</button><button type="button" data-text-share-one>اشتراک این صفحه</button><button type="button" data-text-download-one>ذخیره این صفحه</button><button type="button" data-text-download-all>ذخیره همه (ZIP)</button></div><p class="text-story-help">خبر بلند در چند استوری شماره‌دار آماده می‌شود. برای برنامه‌هایی که فقط یک تصویر می‌پذیرند، هر صفحه را به‌ترتیب ارسال کن.</p></div>';
    document.body.appendChild(dialog);
    const status=dialog.querySelector('.text-story-status'),preview=dialog.querySelector('.text-story-preview');
    const prev=dialog.querySelector('[data-text-prev]'),next=dialog.querySelector('[data-text-next]'),counter=dialog.querySelector('[data-text-page]');
    const shareAll=dialog.querySelector('[data-text-share-all]'),shareOne=dialog.querySelector('[data-text-share-one]');
    const downloadOne=dialog.querySelector('[data-text-download-one]'),downloadAll=dialog.querySelector('[data-text-download-all]');
    const actions=[prev,next,shareAll,shareOne,downloadOne,downloadAll];
    let files=[],index=0,previewUrl='',token=0,zipPromise=null;
    function releasePreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}}
    function paint(){
      releasePreview();
      previewUrl=URL.createObjectURL(files[index]);
      const img=document.createElement('img');img.src=previewUrl;img.alt='استوری متن کامل، صفحه '+(index+1)+' از '+files.length;
      preview.replaceChildren(img);counter.textContent=(index+1).toLocaleString('fa-IR')+' از '+files.length.toLocaleString('fa-IR');
      actions.forEach(b=>b.disabled=false);prev.disabled=index===0;next.disabled=index===files.length-1;
      shareAll.hidden=files.length===1;downloadAll.hidden=files.length===1;
    }
    function cleanup(){token++;releasePreview();files=[];zipPromise=null;preview.replaceChildren();openButton.focus();}
    dialog.addEventListener('close',cleanup);
    dialog.querySelector('.text-story-close').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    openButton.addEventListener('click',async()=>{
      const current=++token;files=[];index=0;zipPromise=null;releasePreview();preview.replaceChildren();
      actions.forEach(b=>b.disabled=true);counter.textContent='';status.textContent='در حال آماده‌سازی متن کامل خبر…';
      if(!dialog.open)dialog.showModal();
      const lang=document.documentElement.dataset.lang==='en'?'en':'fa';
      const body=article.querySelector('.article-body .lang-'+lang)||article.querySelector('.article-body .lang-fa');
      const deck=article.querySelector('.article-deck .lang-'+lang)||article.querySelector('.article-deck .lang-fa');
      const heading=article.querySelector('h1 .lang-'+lang)||article.querySelector('h1 .lang-fa');
      const category=article.querySelector('.article-category-pill .lang-'+lang)||article.querySelector('.article-category-pill .lang-fa');
      const input={title:heading?.textContent||article.dataset.articleTitle||'',lead:extractText(deck),body:extractText(body),category:category?.textContent||'',lang,url:new URL(article.dataset.articleUrl||location.pathname,location.origin).href};
      try{
        const result=await renderStories(input,(done,total)=>{if(current===token)status.textContent='آماده‌سازی صفحه '+done.toLocaleString('fa-IR')+' از '+total.toLocaleString('fa-IR');},()=>current!==token);
        if(current!==token||!result)return;
        files=result;paint();status.textContent='متن کامل در '+files.length.toLocaleString('fa-IR')+' استوری آماده است.';
      }catch(error){
        if(current!==token)return;
        status.textContent='ساخت استوری انجام نشد. دوباره امتحان کن.';console.warn('text story preparation failed',error);
      }
    });
    prev.addEventListener('click',()=>{if(index>0){index--;paint();}});
    next.addEventListener('click',()=>{if(index<files.length-1){index++;paint();}});
    function download(blob,name){
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    async function saveAll(){
      if(!files.length)return;
      const current=token;downloadAll.disabled=true;status.textContent='در حال آماده‌سازی همه استوری‌ها برای ذخیره…';
      try{
        if(!zipPromise)zipPromise=zipFiles(files);
        const zip=await zipPromise;
        if(current!==token)return;
        download(zip,'nabze-sardo-text-stories.zip');status.textContent='همه صفحات در یک فایل ZIP ذخیره شد.';
      }catch(error){if(current===token)status.textContent='ذخیره مجموعه انجام نشد؛ می‌توانی هر صفحه را جدا ذخیره کنی.';}
      finally{if(current===token)downloadAll.disabled=false;}
    }
    function share(selected){
      if(!selected.length)return;
      const current=token;
      try{
        const payload={files:selected};
        if(typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare(payload)){
          // Native share stays inside this user tap; no rendering or network awaits.
          navigator.share(payload).catch(error=>{
            if(current!==token||error?.name==='AbortError')return;
            status.textContent='ارسال انجام نشد؛ دوباره امتحان کن یا تصویر استوری را ذخیره کن.';
          });return;
        }
      }catch(error){console.warn('text story share capability failed',error);}
      if(selected.length===1){
        download(selected[0],selected[0].name);status.textContent='تصویر استوری ذخیره شد؛ آن را از گالری در برنامهٔ دلخواه ارسال کن.';
      }else{
        status.textContent='مرورگر ارسال چند تصویر را پشتیبانی نمی‌کند؛ همه را ذخیره کن یا صفحه‌ها را جدا ارسال کن.';
      }
    }
    shareAll.addEventListener('click',()=>share(files));
    shareOne.addEventListener('click',()=>share(files[index]?[files[index]]:[]));
    downloadOne.addEventListener('click',()=>{if(files[index])download(files[index],files[index].name);});
    downloadAll.addEventListener('click',saveAll);
  }
  const api={wrapText,paginateStory,justifyText,storyParagraphs,extractText,zipFiles,crc32};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document!=='undefined'){
    global.NabezTextStory=api;
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
  }
})(typeof globalThis!=='undefined'?globalThis:this);
