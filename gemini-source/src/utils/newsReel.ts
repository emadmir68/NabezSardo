// Mobile compatibility: retry supported recorder formats and keep encoded downloads if local preview decoding is unavailable.
import {fetchLiveArticles} from '../services/api';
import type {Article,Locale} from '../types/news';
import {storyArtwork,storyFonts} from './storyPoster';
import {dailyHeadlines} from './reelDays.mjs';
import {formatShortDate,getCategoryLabel,cleanEditorialDeck} from './formatters';

type Slide={a:Article;art:Awaited<ReturnType<typeof storyArtwork>>};
const formats=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8','video/webm'];
function recorderFormats():string[]{
 if(typeof MediaRecorder==='undefined'||typeof HTMLCanvasElement==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function')return [];
 return formats.filter(type=>{try{return typeof MediaRecorder.isTypeSupported!=='function'||MediaRecorder.isTypeSupported(type)}catch{return false}});
}
export function supportedFormat(){
 const found=recorderFormats();
 if(found.length)return found[0];
 return typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'?'default':undefined;
}
const clean=(v:string)=>v.replace(/&(?:amp;)?(?:quot|#34);/gi,'"').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').trim();
const gold='#efd09a',ink='#05171e';
const crest=new Path2D('M4 25L12 13L18.5 20.5L24.5 11L32 25 M3 19.5H10.5L13.5 13.5L17.5 24.5L21.5 11L25 21H33');
function ease(v:number){
 const x=Math.min(1,Math.max(0,v));
 return x*x*(3-2*x);
}

// Measure once per story. Keep Persian words intact and balance short final lines.
function compose(c:CanvasRenderingContext2D,s:Slide,l:Locale,i:number,n:number,daily:boolean){
 const {a,art}=s,fa=l==='fa',edge=fa?608:62;
 const align=fa?'right':'left';
 const font=(size:number,w:number)=>w+' '+size+'px '+(w===900?'"Estedad Variable", ':'')+'Vazirmatn, sans-serif';
 function wrap(txt:string,width:number){
  const lines:string[]=[];
  for(const word of txt.split(/\s+/)){
   const last=lines.at(-1),next=last+' '+word;
   if(last&&c.measureText(next).width<=width)lines[lines.length-1]=next;
   else lines.push(word);
  }
  return lines;
 }
 const title=clean(a.title[l]);
 let size=58,lines:string[]=[];
 for(;size>=28;size-=2){
  c.font=font(size,900);
  lines=wrap(title,546);
  if(lines.length*size*1.52<=350||size===28)break;
 }
 for(let width=526;width>=390;width-=20){
  const trial=wrap(title,width);
  if(trial.length!==lines.length)break;
  lines=trial;
 }
 const step=size*1.52;
 const deck=daily?'':cleanEditorialDeck(title,clean(a.deck?.[l]||''),140);
 c.font=font(28,500);
 const body=deck?wrap(deck,540):[];
 const count=Math.max(0,Math.min(body.length,3,Math.floor((426-lines.length*step)/44)));
 const top=806-(Math.min(350,lines.length*step)+count*44)/2;
 const date=formatShortDate(a.publishedAt,l);
 const intro=daily?(fa?'مرور خبرها':'Headlines'):a.isBreaking?(fa?'خبر فوری':'Breaking'):(fa?'گزارش خبری':'News');
 const badge=intro+'   /   '+getCategoryLabel(a.category,l);
 const label=(txt:string,sz:number,y:number,color:string,w=700,at:CanvasTextAlign=align,x=edge,max=546)=>{
  c.font=font(sz,w);c.fillStyle=color;c.textAlign=at;c.fillText(txt,x,y,max);
 };
 function mark(x:number,y:number,k:number){
  c.save();c.translate(x,y);c.scale(k,k);c.translate(-18,-18);
  c.strokeStyle=gold;c.lineWidth=1.5;c.lineCap='round';c.lineJoin='round';c.stroke(crest);c.restore();
 }
 return (t:number)=>{
  const sec=t*(daily?6:10),end=i===n-1;
  c.save();c.scale(c.canvas.width/720,c.canvas.height/1280);
  c.direction=fa?'rtl':'ltr';c.fillStyle=ink;c.fillRect(0,0,720,1280);
  if(art.image){
   const im=art.image,zoom=i%2?1-t:t;
   const scale=Math.max(720/im.naturalWidth,620/im.naturalHeight)*(1.02+.09*zoom);
   const w=im.naturalWidth*scale,h=im.naturalHeight*scale;
   c.drawImage(im,(720-w)*(.46+.08*zoom),66+(620-h)*.35,w,h);
  }
  const shade=c.createLinearGradient(0,60,0,686);
  shade.addColorStop(0,ink);shade.addColorStop(.14,'#06171edb');
  shade.addColorStop(.39,'#06171e09');shade.addColorStop(.56,'#06171e14');
  shade.addColorStop(.79,'#05171eca');shade.addColorStop(1,ink);
  c.fillStyle=shade;c.fillRect(0,0,720,1280);
  const glow=c.createRadialGradient(700-240*t,930,0,700-240*t,930,520);
  glow.addColorStop(0,'#12625666');glow.addColorStop(1,'#12625600');
  c.fillStyle=glow;c.fillRect(0,0,720,1280);
  mark(fa?625:93,148,1.9);
  label(fa?'نبض ساردو':'Nabz Sardo',34,160,'white',900,align,fa?581:138,224);
  label(date,23,158,'#f3eee6',500,fa?'left':'right',fa?62:658,240);
  if(art.kind==='art'||art.kind==='ai'){
   const note=art.kind==='ai'?(fa?'تصویر هوش مصنوعی':'AI illustration'):(fa?'تصویر موضوعی':'Illustration');
   c.fillStyle='#06171ebb';c.fillRect(58,190,192,42);
   label(note,19,218,'white',500,'center',154,178);
  }
  const reveal=ease(sec/.68);
  c.fillStyle=gold;c.fillRect(fa?edge-94*reveal:edge,top-66,94*reveal,3);
  label(badge,24,top-21,a.isBreaking&&!daily?'#ffab93':gold,700,align,edge,420);
  if(daily){
   c.save();c.direction='ltr';
   const number=new Intl.NumberFormat(l);
   label(number.format(i+1)+' / '+number.format(n),22,top-21,'white',500,fa?'left':'right',fa?62:608);
   c.restore();
  }
  c.save();c.translate(0,top);c.scale(1,Math.min(1,350/(lines.length*step)));
  lines.forEach((v,j)=>{
   const p=ease((sec-.11*Math.min(j,5))/.46);
   c.globalAlpha=.18+.82*p;
   label(v,size,size+j*step+22*(1-p),j===lines.length-1?gold:'#fffdfa',900);
  });
  c.restore();
  const p=ease((sec-1.35)/.7);
  c.globalAlpha=p;
  body.slice(0,count).forEach((v,j)=>label(v+(j===count-1&&body.length>count?'…':''),28,
   top+lines.length*step+39+j*44+18*(1-p),'#e1eeec',500));
  c.globalAlpha=1;
  const length=546/n;
  for(let k=0;k<n;k++){
   const x=62+(fa?n-k-1:k)*length;
   c.fillStyle='#ffffff38';c.fillRect(x,1055,length-5,2);
   const bar=(length-5)*(k<i?1:k===i?t:0);
   c.fillStyle=gold;c.fillRect(fa?x+length-5-bar:x,1055,bar,2);
  }
  const fade=end?ease((sec-(daily?4.7:8.25))/.55):ease((sec-5.67)/.33);
  c.globalAlpha=Math.max(fade,i?1-ease(sec/.32):0);
  c.fillStyle=ink;c.fillRect(0,0,720,1280);
  if(end&&fade){
   c.globalAlpha=fade;mark(360,505,4+fade);
   label(fa?'نبض ساردو':'Nabz Sardo',60,650,'white',900,'center',360);
   c.fillStyle=gold;c.fillRect(360-95*fade,693,190*fade,2);
   label('nabzesardo.ir',33,760,gold,500,'center',360);
  }
  c.restore();
 };
}
async function loadDigest(signal:AbortSignal){
 const request=new AbortController();
 const cancel=()=>request.abort();
 signal.throwIfAborted();
 signal.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,12000);
 try{return await fetchLiveArticles({summary:true,signal:request.signal})}
 finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
}

async function encodeReel(a:Article,l:Locale,daily:boolean,signal:AbortSignal,progress:(v:number)=>void){
 const canRecord=typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function';
 const recorderTypes=canRecord?recorderFormats():[];
 const feed=daily?await loadDigest(signal):null;
 const items:Article[]=daily?dailyHeadlines(feed?.articles||[],l):[a];
 if(!items.length)throw Error('empty');
 await storyFonts();
 const frames=await Promise.all(items.map(async item=>({a:item,art:await storyArtwork(item,signal)})));
 signal.throwIfAborted();
 const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
 const c=canvas.getContext('2d',{alpha:false});
 if(!c)throw Error('canvas-context');
 const duration=daily?6000:10000;
 const totalSeconds=duration*frames.length/1000;
 const scenes=frames.map((s,i)=>compose(c,s,l,i,frames.length,daily));
 const draw=(time:number)=>{
  const raw=Math.max(0,Math.min(frames.length-0.000001,time*1000/duration));
  const index=Math.min(frames.length-1,Math.floor(raw));
  scenes[index](raw-index);
  progress(Math.max(0,Math.min(99,Math.floor(Math.min(frames.length,time*1000/duration)*100/frames.length))));
 };
 const portable=await import('./portableVideo');
 for(const width of [1080,720])try{
  signal.throwIfAborted();
  canvas.width=width;canvas.height=width*16/9;
  const video=await portable.renderMp4(canvas,totalSeconds,draw,signal);
  if(video&&video.size>0){progress(100);return video;}
 }catch(error){
  if(signal.aborted)throw error;
  console.warn('WebCodecs MP4 render failed; trying fallback',error);
 }
 signal.throwIfAborted();
 if(!canRecord)throw Error('format');
 const candidates:(string|undefined)[]=[...recorderTypes,undefined];
 let lastError:unknown=null;
 const fps=20,bitRate=2200000;
 for(const type of candidates){
  signal.throwIfAborted();
  const stream=canvas.captureStream(fps);
  try{
   const recorded=await new Promise<File>((resolve,reject)=>{
    let rec:MediaRecorder;
    try{
     const options:MediaRecorderOptions={videoBitsPerSecond:bitRate};
     if(type)options.mimeType=type;
     rec=new MediaRecorder(stream,options);
    }catch(error){reject(error);return}
    const chunks:Blob[]=[];
    let tick=0,watchdog=0,settled=false;
    const cleanup=()=>{
     clearInterval(tick);clearTimeout(watchdog);
     signal.removeEventListener('abort',cancel);
     document.removeEventListener('visibilitychange',visible);
    };
    const stop=()=>{try{if(rec.state!=='inactive')rec.stop()}catch{}};
    const fail=(error:unknown)=>{
     if(settled)return;
     settled=true;cleanup();stop();
     reject(error instanceof Error?error:new Error(String(error)));
    };
    const cancel=()=>fail(new Error('cancelled'));
    const visible=()=>{if(document.hidden)fail(new Error('page-hidden'))};
    const started=performance.now();
    const drawFrame=()=>{
     if(settled)return;
     if(signal.aborted){fail(new Error('cancelled'));return}
     if(document.hidden){fail(new Error('page-hidden'));return}
     const elapsed=performance.now()-started;
     try{draw(Math.min(totalSeconds,elapsed/1000))}catch(error){fail(error);return}
     if(elapsed>=totalSeconds*1000)stop();
    };
    rec.ondataavailable=event=>{if(event.data&&event.data.size)chunks.push(event.data)};
    rec.onerror=()=>fail(new Error('encoder'));
    rec.onstop=()=>{
     if(settled)return;
     settled=true;cleanup();
     const finalType=rec.mimeType||type||'video/webm';
     const blob=new Blob(chunks,{type:finalType});
     if(!blob.size){reject(new Error('empty'));return}
     const ext=/mp4/i.test(finalType)?'mp4':'webm';
     resolve(new File([blob],'NabzSardo-'+(daily?'digest':'reel')+'-'+Date.now()+'.'+ext,{type:finalType}));
    };
    signal.addEventListener('abort',cancel,{once:true});
    document.addEventListener('visibilitychange',visible);
    try{rec.start(1000)}catch(error){fail(error);return}
    tick=window.setInterval(drawFrame,1000/fps);
    watchdog=window.setTimeout(()=>fail(new Error('record-timeout')),totalSeconds*1000+20000);
    drawFrame();
   });
   if(/video\/mp4/i.test(recorded.type)){
    try{
     const flattened=await portable.flattenMp4(recorded,signal);
     if(flattened.size){progress(100);return flattened;}
    }catch(error){
     if(signal.aborted)throw error;
     console.warn('MP4 flatten failed; retaining original recording',error);
    }
   }
   progress(100);
   return recorded;
  }catch(error){
   lastError=error;
   if(signal.aborted)throw error;
   console.warn('MediaRecorder attempt failed',type||'default',error);
  }finally{
   stream.getTracks().forEach(track=>track.stop());
  }
 }
 throw lastError||new Error('recording-failed');
}

export async function makeReel(...args:Parameters<typeof encodeReel>){
 const blob=await encodeReel(...args);
 const signal=args[3];signal.throwIfAborted();
 if(!blob||blob.size<2048)throw Error('empty-video');
 const player=document.createElement('video'),url=URL.createObjectURL(blob);
 try{
  await new Promise<void>((resolve,reject)=>{
   const stop=()=>reject(Error('decode-timeout'));
   const timer=setTimeout(stop,20000);
   const clear=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop)};
   signal.addEventListener('abort',stop,{once:true});
   player.onerror=()=>{clear();reject(Error('decode'))};
   player.onloadeddata=()=>{
    clear();
    if(player.videoWidth>0&&player.videoHeight>0&&player.duration>0)resolve();
    else reject(Error('decode-metadata'));
   };
   player.src=url;player.load();
  });
 }catch(error){
  if(signal.aborted)throw error;
  // A browser may encode a valid file but be unable to preview its codec.
  // Keep the downloadable video instead of discarding it on local preview failure.
  console.warn('Reel preview unavailable; preserving generated file',error);
 }finally{
  player.onerror=null;player.onloadeddata=null;player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
 }
 const ext=blob.type.includes('mp4')?'mp4':'webm';
 return new File([blob],'NabzSardo-'+(args[2]?'digest':'reel')+'-'+Date.now()+'.'+ext,{type:blob.type||'video/'+ext});
}
