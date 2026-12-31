(()=>{
const $=s=>document.querySelector(s),root=$('[data-article-root]'),btn=$('[data-article-instagram-post]');
if(!root||!btn)return;

const clean=t=>String(t||'').replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
const lab=btn.querySelector('[data-instagram-post-label]');
const title=clean(root.dataset.articleTitle||document.title);
const lead=clean(root.dataset.articleLead||'');
const bodyEl=$('.article-body .lang-fa');
const fullBody=clean(bodyEl?(bodyEl.innerText||bodyEl.textContent||''):'')||lead;
const imgUrl=root.dataset.articleImage?new URL(root.dataset.articleImage,location.origin).href:'';
const videoUrl=root.dataset.articleVideo?new URL(root.dataset.articleVideo,location.origin).href:'';
const videoType=root.dataset.articleVideoType||'video/mp4';
const kind=root.dataset.articleImageKind||'none';
const catId=root.dataset.articleCategoryId||'';
const url=new URL(root.dataset.articleUrl||location.pathname,location.origin).href;
const isDemand=catId==='opinion';
const cats={
  'sardouiyeh':'ساردوئیه',
  'incidents':'حوادث',
  'weather':'آب‌وهوا',
  'politics':'سیاسی',
  'city-village':'سیاسی',
  'social':'اجتماعی',
  'culture':'فرهنگی',
  'sports':'ورزش',
  'agriculture':'کشاورزی',
  'tourism':'گردشگری',
  'kerman':'استان کرمان',
  'video':'ویدئو',
  'short-news':'خبر کوتاه',
  'opinion':'یادداشت و مطالبه'
};
/* Vision Glass desk palettes: deep ink colour for text plus a three-colour light field (src/luxe/data.mjs). */
const PAL={
  'sardouiyeh':['#0b6e6e','#0e9f9a','#38d6c4','#2a5fe0'],
  'incidents':['#b3261e','#d6363a','#ff9353','#7d1f63'],
  'weather':['#0b5ea8','#1f6fe0','#2fc6e0','#6a4ff0'],
  'social':['#3446a8','#3d5ce0','#9a63f2','#22b4d0'],
  'politics':['#6b2fa8','#6d3ae6','#d0458a','#2f2c8f'],
  'culture':['#a14a0d','#ee8a2a','#e65a82','#8a3fd6'],
  'sports':['#14733f','#14a868','#2cd3b0','#1f6fe0'],
  'agriculture':['#4d6b0a','#6fb51c','#f0b52e','#178a5a'],
  'short-news':['#3a35b8','#4f46e5','#14b8d6','#a855f7'],
  'opinion':['#a8401c','#ea6a1c','#f0457a','#7a2c8f']
};
const ALIAS={'city-village':'politics','kerman':'social','tourism':'culture','video':'culture'};
const pal=PAL[catId]||PAL[ALIAS[catId]]||PAL.social;
const place=(root.dataset.articlePlace||'').trim();
const caption=title+'\n\n'+(fullBody||lead)+(fullBody||lead?'\n\n':'')+'🔗 متن خبر در نبض ساردو:\n'+url+'\n\n#نبض_ساردو';
const set=t=>{if(lab)lab.textContent=t};
const reset=()=>setTimeout(()=>set('پست اینستاگرام'),1800);
const rr=(c,x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r);};
const copyText=async text=>{
  try{
    if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true;}
  }catch{}
  try{
    const ta=document.createElement('textarea');
    ta.value=text;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';ta.style.pointerEvents='none';
    document.body.appendChild(ta);ta.select();ta.setSelectionRange(0,ta.value.length);
    const ok=document.execCommand('copy');ta.remove();return ok;
  }catch{return false;}
};
const download=file=>{
  const u=URL.createObjectURL(file),a=document.createElement('a');
  a.href=u;a.download=file.name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),1800);
};
const videoExt=type=>/webm/i.test(type)?'webm':/quicktime|mov/i.test(type)?'mov':'mp4';
const loadVideoFile=async()=>{
  if(!videoUrl)return null;
  const r=await fetch(videoUrl,{credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw new Error('video-fetch-'+r.status);
  const b=await r.blob();
  const type=b.type&&/^video\//i.test(b.type)?b.type:(videoType||'video/mp4');
  if(!/^video\//i.test(type))throw new Error('invalid-video-type');
  return new File([b],'nabez-sardo-video.'+videoExt(type),{type});
};
const cover=(c,bm,x,y,w,h)=>{
  const s=Math.max(w/bm.width,h/bm.height),sw=w/s,sh=h/s;
  c.drawImage(bm,(bm.width-sw)/2,(bm.height-sh)/2,sw,sh,x,y,w,h);
};
const wrap=(c,t,w,max)=>{
  const words=clean(t).split(/\s+/).filter(Boolean),out=[];let line='';
  for(const word of words){
    const next=line?line+' '+word:word;
    if(c.measureText(next).width<=w)line=next;
    else{
      if(line)out.push(line);
      line=word;
      if(out.length>=max-1)break;
    }
  }
  if(line&&out.length<max)out.push(line);
  return out.slice(0,max);
};

async function make(){
  if(document.fonts?.ready)await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,800))]);
  let bm=null;
  // Real photos only: an AI illustration is never used as the post cover (designed glass cover instead).
  if(imgUrl&&(kind==='real'||kind==='photo')){
    try{
      const r=await fetch(imgUrl,{credentials:'same-origin',cache:'force-cache'}),b=await r.blob();
      if(r.ok&&/^image\//i.test(b.type)&&typeof createImageBitmap==='function')bm=await createImageBitmap(b);
    }catch{}
  }

  const W=1080,H=1350,PHOTO_H=800,cv=document.createElement('canvas');
  cv.width=W;cv.height=H;
  const c=cv.getContext('2d');
  if(!c)return null;
  const [ink,g1,g2,g3]=pal;
  const blob=(x,y,r,col,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col+a);g.addColorStop(1,col+'00');c.fillStyle=g;c.fillRect(0,0,W,H);};

  // 1. Living colour field (ocean blue, teal, violet, rose, amber).
  c.fillStyle='#1e3f8e';c.fillRect(0,0,W,H);
  blob(960,260,620,'#14a8c4','cc');blob(80,700,640,'#7c4ef0','cc');blob(820,1240,600,'#e45096','99');blob(160,1320,520,'#f69852','99');

  // 2. Cover: the real photo, or a designed glass cover in the desk's colours.
  c.save();rr(c,36,36,W-72,PHOTO_H,44);c.clip();
  if(bm){cover(c,bm,36,36,W-72,PHOTO_H);}
  else{
    const f=c.createLinearGradient(36,36,W-36,PHOTO_H);f.addColorStop(0,g1);f.addColorStop(1,g3);c.fillStyle=f;c.fillRect(36,36,W-72,PHOTO_H);
    const r1=c.createRadialGradient(260,180,0,260,180,560);r1.addColorStop(0,g2+'ee');r1.addColorStop(1,g2+'00');c.fillStyle=r1;c.fillRect(36,36,W-72,PHOTO_H);
    const r2=c.createRadialGradient(900,700,0,900,700,520);r2.addColorStop(0,g3+'cc');r2.addColorStop(1,g3+'00');c.fillStyle=r2;c.fillRect(36,36,W-72,PHOTO_H);
    // floating glass panes
    const pane=(x,y,w,h,rot,a)=>{c.save();c.translate(x,y);c.rotate(rot);const pg=c.createLinearGradient(-w/2,-h/2,w/2,h/2);pg.addColorStop(0,'rgba(255,255,255,'+(a+.18)+')');pg.addColorStop(1,'rgba(255,255,255,'+a*.4+')');c.fillStyle=pg;rr(c,-w/2,-h/2,w,h,46);c.fill();c.strokeStyle='rgba(255,255,255,.7)';c.lineWidth=2;c.stroke();c.restore();};
    pane(250,250,330,400,-.28,.2);pane(420,470,210,240,.22,.16);
    // fine abstract line motif
    c.strokeStyle='rgba(255,255,255,.22)';c.lineWidth=2;
    for(let i=0;i<7;i++){c.beginPath();c.moveTo(36,560+i*26);c.bezierCurveTo(360,470+i*30,700,650+i*22,W-36,540+i*28);c.stroke();}
    c.direction='rtl';c.textAlign='right';c.textBaseline='alphabetic';c.fillStyle='rgba(255,255,255,.94)';
    c.font='900 120px Vazirmatn,Arial';c.shadowColor='rgba(10,10,60,.25)';c.shadowBlur=30;
    c.fillText(place||cats[catId]||'نبض ساردو',W-90,690);c.shadowBlur=0;
  }
  const sheen=c.createLinearGradient(0,36,0,PHOTO_H+36);
  sheen.addColorStop(0,'rgba(8,14,40,.38)');sheen.addColorStop(.28,'rgba(8,14,40,0)');sheen.addColorStop(1,'rgba(8,14,40,.18)');
  c.fillStyle=sheen;c.fillRect(36,36,W-72,PHOTO_H);
  c.restore();
  c.strokeStyle='rgba(255,255,255,.55)';c.lineWidth=2;rr(c,36,36,W-72,PHOTO_H,44);c.stroke();

  // 3. Desk chip and brand pill (glass).
  const cat=cats[catId]||'خبر';
  c.direction='rtl';c.textBaseline='middle';
  c.font='800 26px Vazirmatn,Arial';
  const cw=Math.max(170,Math.min(330,c.measureText(cat).width+76));
  const cg=c.createLinearGradient(70,0,70+cw,0);cg.addColorStop(0,g1);cg.addColorStop(1,g3);
  c.shadowColor='rgba(10,20,60,.35)';c.shadowBlur=24;c.shadowOffsetY=8;
  c.fillStyle=cg;rr(c,70,74,cw,62,31);c.fill();
  c.shadowBlur=0;c.shadowOffsetY=0;c.strokeStyle='rgba(255,255,255,.6)';c.lineWidth=1.5;rr(c,70,74,cw,62,31);c.stroke();
  c.textAlign='center';c.fillStyle='#fff';c.fillText(cat,70+cw/2,106);

  c.shadowColor='rgba(10,20,60,.3)';c.shadowBlur=26;c.shadowOffsetY=8;
  c.fillStyle='rgba(255,255,255,.86)';rr(c,664,66,346,80,40);c.fill();
  c.shadowBlur=0;c.shadowOffsetY=0;c.strokeStyle='rgba(255,255,255,.95)';c.lineWidth=1.5;rr(c,664,66,346,80,40);c.stroke();
  const lg=c.createLinearGradient(926,78,982,134);lg.addColorStop(0,'#22c6e0');lg.addColorStop(.5,'#3f5ee8');lg.addColorStop(1,'#c447a0');
  c.fillStyle=lg;rr(c,928,80,52,52,16);c.fill();
  c.strokeStyle='#fff';c.lineWidth=3.4;c.lineCap='round';c.lineJoin='round';
  c.beginPath();c.moveTo(936,108);c.lineTo(945,108);c.lineTo(949,97);c.lineTo(955,119);c.lineTo(960,102);c.lineTo(963,108);c.lineTo(973,108);c.stroke();
  c.textAlign='right';c.fillStyle='#0b1630';c.font='900 34px Vazirmatn,Arial';c.fillText('نبض ساردو',912,107);

  // 4. Frosted glass reading panel: ink headline, desk-coloured accent line, lead.
  const PY=700,PH=H-PY-36;
  c.shadowColor='rgba(10,20,60,.45)';c.shadowBlur=60;c.shadowOffsetY=24;
  const pgrad=c.createLinearGradient(0,PY,0,H);pgrad.addColorStop(0,'rgba(255,255,255,.93)');pgrad.addColorStop(1,'rgba(246,248,255,.96)');
  c.fillStyle=pgrad;rr(c,36,PY,W-72,PH,44);c.fill();
  c.shadowBlur=0;c.shadowOffsetY=0;
  const edge=c.createLinearGradient(36,PY,W-36,H);edge.addColorStop(0,'rgba(255,255,255,1)');edge.addColorStop(.5,'rgba(255,255,255,.35)');edge.addColorStop(1,'rgba(255,255,255,.8)');
  c.strokeStyle=edge;c.lineWidth=2;rr(c,36,PY,W-72,PH,44);c.stroke();
  const tint=c.createRadialGradient(900,PY+40,0,900,PY+40,520);tint.addColorStop(0,g2+'26');tint.addColorStop(1,g2+'00');
  c.save();rr(c,36,PY,W-72,PH,44);c.clip();c.fillStyle=tint;c.fillRect(36,PY,W-72,PH);c.restore();

  c.textBaseline='top';c.textAlign='right';c.direction='rtl';
  c.fillStyle=ink;c.font='800 23px Vazirmatn,Arial';
  c.fillText((place?place+'  •  ':'')+'نبض ساردو',W-96,PY+40);

  let titleSize=title.length>120?46:title.length>86?52:58;
  c.font='900 '+titleSize+'px Vazirmatn,Arial';
  let titleLines=wrap(c,title,880,3);
  while(titleSize>44&&titleLines.length===3&&c.measureText(titleLines[2]).width>860){
    titleSize-=2;c.font='900 '+titleSize+'px Vazirmatn,Arial';titleLines=wrap(c,title,880,3);
  }
  let y=PY+88;
  titleLines.forEach(line=>{c.fillStyle='#0b1630';c.fillText(line,W-96,y);y+=titleSize*1.36;});

  if(lead){
    let leadSize=29;
    c.font='500 '+leadSize+'px Vazirmatn,Arial';
    let leadLines=wrap(c,lead,880,3);
    const footerTop=H-150;
    let need=y+16+leadLines.length*leadSize*1.5;
    while(leadSize>23&&need>footerTop){
      leadSize-=2;c.font='500 '+leadSize+'px Vazirmatn,Arial';leadLines=wrap(c,lead,880,2);
      need=y+16+leadLines.length*leadSize*1.5;
    }
    let ly=y+16;
    c.fillStyle='#26324f';
    for(const line of leadLines){if(ly+leadSize*1.5>footerTop)break;c.fillText(line,W-96,ly);ly+=leadSize*1.5;}
  }

  const rule=c.createLinearGradient(96,0,W-96,0);rule.addColorStop(0,'rgba(126,231,255,0)');rule.addColorStop(.25,'#7ee7ff');rule.addColorStop(.5,'#3f5ee8');rule.addColorStop(.75,'#ff9fd0');rule.addColorStop(1,'rgba(255,159,208,0)');
  c.fillStyle=rule;c.fillRect(96,H-132,W-192,3);
  c.textBaseline='middle';
  c.font='800 25px Vazirmatn,Arial';
  c.direction='ltr';c.textAlign='left';c.fillStyle='#3446a8';c.fillText('nabzesardo.ir',98,H-88);
  c.direction='rtl';c.textAlign='right';c.fillStyle='#0b1630';
  c.fillText(isDemand?'متن کامل مطالبه در کپشن':'متن کامل خبر در کپشن',W-96,H-88);
  c.font='600 18px Vazirmatn,Arial';c.fillStyle='#46526e';
  c.fillText('روایت زنده ساردوئیه، جیرفت و جنوب کرمان',W-96,H-56);

  const out=await new Promise(r=>cv.toBlob(r,'image/jpeg',.93));
  bm?.close?.();
  return out?new File([out],'nabez-sardo-instagram-post.jpg',{type:'image/jpeg'}):null;
}

let file=null;
btn.disabled=true;set('در حال آماده‌سازی پست…');
make().then(f=>{file=f;btn.disabled=!f;set('پست اینستاگرام')}).catch(()=>{btn.disabled=false;set('پست اینستاگرام')});

btn.addEventListener('click',async()=>{
  const copied=await copyText(caption);

  if(videoUrl){
    try{
      set(copied?'متن خبر کپی شد • آماده‌سازی ویدئو…':'در حال آماده‌سازی ویدئو…');
      const videoFile=await loadVideoFile();
      if(videoFile&&navigator.share&&(!navigator.canShare||navigator.canShare({files:[videoFile]}))){
        set(copied?'ویدئو آماده شد • متن خبر کپی شد':'ویدئو آماده شد');
        await navigator.share({files:[videoFile],title});
        reset();
        return;
      }
      if(videoFile&&!navigator.share){
        download(videoFile);
        set(copied?'ویدئو ذخیره شد • متن خبر کپی شد':'ویدئو ذخیره شد');
        reset();
        return;
      }
    }catch(err){
      if(err?.name==='AbortError'){
        if(copied)set('متن خبر کپی شد');
        reset();
        return;
      }
      set('ارسال ویدئو مستقیم نشد • ساخت کارت…');
    }
  }

  if(!file)file=await make();
  if(!file){set('خطا در ساخت پست');reset();return;}

  set(copied?'متن خبر کپی شد • انتخاب اینستاگرام':'پست آماده است');
  const share={files:[file],text:caption,title};
  try{
    if(navigator.share&&(!navigator.canShare||navigator.canShare(share))){
      await navigator.share(share);
    }else if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
      await navigator.share({files:[file],title});
    }else{
      download(file);
      set(copied?'عکس ذخیره شد • متن خبر کپی شد':'عکس پست ذخیره شد');
    }
  }catch(err){
    if(err?.name!=='AbortError'){
      download(file);
      set(copied?'عکس ذخیره شد • متن خبر کپی شد':'عکس پست ذخیره شد');
    }else if(copied){
      set('متن خبر کپی شد');
    }
  }
  reset();
});
})();