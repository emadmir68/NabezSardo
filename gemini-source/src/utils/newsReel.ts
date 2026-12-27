import {fetchLiveArticles} from '../services/api';
import type {Article,Locale} from '../types/news';
import {storyArtwork,storyFonts} from './storyPoster';
import {dailyHeadlines} from './reelDays.mjs';
import {formatShortDate,getCategoryLabel,cleanEditorialDeck} from './formatters';

type Slide={a:Article;art:Awaited<ReturnType<typeof storyArtwork>>};
const formats=['video/mp4;codecs=avc1.42002a','video/mp4','video/webm;codecs=vp8','video/webm'];
export function supportedFormat(){
 return typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'
  ? formats.find(t=>MediaRecorder.isTypeSupported(t)):undefined;
}
const clean=(v:string)=>v.replace(/&(?:amp;)?(?:quot|#34);/gi,'"').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').trim();
function paint(c:CanvasRenderingContext2D,s:Slide,l:Locale,t:number,i:number,n:number,daily:boolean){
 const {a,art}=s,fa=l==='fa',hot=a.isBreaking&&!daily;
 const accent=hot?'#ff8b76':'#efc084',x=fa?660:60;
 const ease=1-Math.pow(1-Math.min(1,t*9),3);
 const label=(txt:string,size:number,y:number,color:string,weight=700,align:CanvasTextAlign=fa?'right':'left',left=x,max=600)=>{
   c.font=weight+' '+size+'px Vazirmatn, sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(txt,left,y,max);
 };
 const rows=(txt:string,size:number,weight:number)=>{
  c.font=weight+' '+size+'px Vazirmatn, sans-serif';
  const lines:string[]=[];
  for(const word of txt.split(/\s+/)){
   const last=lines.at(-1),next=last+' '+word;
   if(last&&c.measureText(next).width<598)lines[lines.length-1]=next;else lines.push(word);
  }
  return lines;
 };
 c.save();c.direction=fa?'rtl':'ltr';c.fillStyle='#0b1c25';c.fillRect(0,0,720,1280);
 if(art.image){
  const im=art.image,scale=Math.max(720/im.naturalWidth,840/im.naturalHeight)*(1.02+.055*t);
  const w=im.naturalWidth*scale,h=im.naturalHeight*scale;
  c.drawImage(im,(720-w)/2,(840-h)*.35,w,h);
 }
 const shade=c.createLinearGradient(0,0,0,850);
 shade.addColorStop(0,'#05131ef5');shade.addColorStop(.36,'#05131e22');shade.addColorStop(.64,'#0b1c2599');shade.addColorStop(.98,'#0b1c25');
 c.fillStyle=shade;c.fillRect(0,0,720,1280);
 if(hot){c.fillStyle='#b72931';c.fillRect(0,0,720,12+6*Math.sin(t*24))}
 c.strokeStyle=accent;c.lineWidth=1.65;c.lineCap='round';c.lineJoin='round';
 c.save();c.translate(fa?595:56,125);c.scale(1.9,1.9);
 c.stroke(new Path2D('M4 25L12 13L18.5 20.5L24.5 11L32 25 M3 19.5H10.5L13.5 13.5L17.5 24.5L21.5 11L25 21H33'));c.restore();
 label(fa?'نبض ساردو':'Nabz Sardo',37,172,'white',900,fa?'right':'left',fa?577:139,235);
 label(formatShortDate(a.publishedAt,l),23,168,'white',500,fa?'left':'right',fa?60:660,248);
 if(art.kind==='art'||art.kind==='ai'){
  label(art.kind==='ai'?(fa?'تصویر هوش مصنوعی':'AI illustration'):(fa?'تصویر موضوعی':'Illustration'),20,228,'white');
 }
 const title=clean(a.title[l]),deck=cleanEditorialDeck(title,clean(a.deck?.[l]||''),140);
 let size=49,lines=rows(title,size,900);
 while(size>26&&lines.length*size*1.52>364){size-=2;lines=rows(title,size,900)}
 const intro=daily?(fa?'مرور خبرها':'Headlines'):hot?(fa?'خبر فوری':'Breaking'):(fa?'گزارش خبری':'News');
 const badge=intro+'   /   '+getCategoryLabel(a.category,l);
 const top=780-lines.length*size*.76;
 c.translate(0,38*(1-ease));c.globalAlpha=.35+.65*ease;
 label(badge,26,top-38,accent);
 if(daily)label((i+1)+' / '+n,22,top-38,'white',500,fa?'left':'right',fa?60:660);
 lines.forEach((v,j)=>label(v,size,top+size*(1+j*1.52),'#fff',900));
 const bottom=top+lines.length*size*1.52;
 const desc=rows(deck,26,500),count=Math.max(0,Math.min(3,Math.floor((1054-bottom)/42)));
 c.globalAlpha=Math.max(0,Math.min(1,(t-.09)*8));
 desc.slice(0,count).forEach((v,j)=>label(v+(j===count-1&&desc.length>count?'…':''),26,bottom+47+j*42,'#d7e5ec',500));
 c.globalAlpha=1;c.fillStyle='#ffffff38';c.fillRect(60,1085,600,3);
 c.fillStyle=accent;const bar=600*(i+t)/n;c.fillRect(fa?660-bar:60,1085,bar,3);
 label('NABZESARDO.IR',24,1133,'#f3d9b3',700,'center',360);
 c.restore();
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
 const mimeType=supportedFormat();

 const feed=daily?await loadDigest(signal):null;
 const items:Article[]=daily?dailyHeadlines(feed?.articles||[],l):[a];
 if(!items.length)throw Error('empty');
 await storyFonts();
 const frames=await Promise.all(items.map(async item=>({a:item,art:await storyArtwork(item,signal)})));
 signal.throwIfAborted();
 const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
 const c=canvas.getContext('2d',{alpha:false})!;
 const duration=daily?6000:10000;
 const portable=await import('./portableVideo');
 try{
  const video=await portable.renderMp4(canvas,duration*frames.length/1000,time=>{
   const position=time*1000/duration,i=Math.floor(position);
   paint(c,frames[i],l,position-i,i,frames.length,daily);
   progress(Math.floor(position*100/frames.length));
  },signal);
  if(video)return video;
 }catch(error){if(!mimeType||signal.aborted)throw error}
 signal.throwIfAborted();
 if(!mimeType)throw Error('format');
 const stream=canvas.captureStream(24);
 try{
  const recorded=await new Promise<File>((resolve,reject)=>{
   const rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3500000});
   const chunks:Blob[]=[];let tick=0;
   const stop=()=>{clearInterval(tick);if(rec.state!=='inactive')rec.stop()};
   const cancel=()=>{stop();reject(Error('cancelled'))};
   const visible=()=>{if(document.hidden)cancel()};
   const release=()=>{clearInterval(tick);signal.removeEventListener('abort',cancel);document.removeEventListener('visibilitychange',visible)};
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   rec.onerror=()=>{release();reject(Error('encoder'))};
   rec.onstop=()=>{
    release();
    if(!chunks.length){reject(Error('empty'));return}
    const ext=mimeType.includes('mp4')?'mp4':'webm';
    resolve(new File(chunks,'NabzSardo-'+(daily?'digest':'reel')+'-'+Date.now()+'.'+ext,{type:'video/'+ext}));
   };
   const start=performance.now();
   const draw=()=>{
    const time=performance.now()-start;
    if(time>=duration*frames.length){stop();return}
    const i=Math.floor(time/duration);
    try{paint(c,frames[i],l,time%duration/duration,i,frames.length,daily);progress(Math.floor(time*100/(duration*frames.length)))}
    catch(e){release();stop();reject(e)}
   };
   rec.start();signal.addEventListener('abort',cancel,{once:true});document.addEventListener('visibilitychange',visible);
   tick=window.setInterval(draw,1000/24);draw();
  });
  return recorded.type==='video/mp4'?await portable.flattenMp4(recorded,signal):recorded;
 }finally{stream.getTracks().forEach(track=>track.stop())}
}

export async function makeReel(...args:Parameters<typeof encodeReel>){
 const blob=await encodeReel(...args);
 const signal=args[3];signal.throwIfAborted();
 const player=document.createElement('video'),url=URL.createObjectURL(blob);
 player.muted=true;player.playsInline=true;player.preload='auto';
 try{
  await new Promise<void>((resolve,reject)=>{
   const stop=()=>reject(Error('decode'));
   const timer=setTimeout(stop,12000);
   const clear=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop)};
   signal.addEventListener('abort',stop,{once:true});
   player.onerror=()=>{clear();stop()};
   player.onloadeddata=()=>{clear();if(player.videoWidth===720&&player.videoHeight===1280&&player.duration>0)resolve();else stop()};
   player.src=url;player.load();
  });
 }finally{
  player.onerror=null;player.onloadeddata=null;player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
 }
 const ext=blob.type.includes('mp4')?'mp4':'webm';
 return new File([blob],'NabzSardo-'+(args[2]?'digest':'reel')+'-'+Date.now()+'.'+ext,{type:blob.type});
}
