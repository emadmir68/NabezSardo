import { paragraphsForStory, splitSlides, storySpacing } from './storyPages.mjs';
import type { Article, Locale } from '../types/news';
import { cleanEditorialDeck, formatShortDate, getCategoryLabel, getRegionLabel, isPlaceholderCoverUrl } from './formatters';
import { tileFor } from './editorialArt.mjs';

export const layouts = [
  ['سینمایی','Cinema'], ['کاغذی','Print'], ['طاق','Arch'], ['ضربان','Pulse'], ['شیشه‌ای','Glass']
];
export function recommended(a: Article) {
  if (a.isBreaking || ['sports','incidents'].includes(a.category)) return 3;
  if (['politics','opinion'].includes(a.category) || a.title.fa.length>85) return 1;
  if (a.category==='culture') return 2;
  if (['agriculture','social','short-news'].includes(a.category)) return 4;
  return 0;
}

type Artwork = { image?:HTMLImageElement; kind:'photo'|'ai'|'art'|'none' };
export async function storyArtwork(a:Article,signal:AbortSignal):Promise<Artwork> {
  const options = [...new Set([a.coverImage,...(a.gallery||[])].filter(x=>!isPlaceholderCoverUrl(x)))];
  if(a.illustrationUrl) options.push(a.illustrationUrl);
  const fallback='/assets/editorial-v1/'+(a.coverTile??tileFor(a))+'.webp';
  options.push(fallback);
  const deadline=Date.now()+7000;
  for (const url of options) {
    if(signal.aborted)break;
    if(Date.now()>deadline && url!==fallback)continue;
    const image=new Image();
    image.crossOrigin='anonymous';
    image.referrerPolicy='no-referrer';
    const ok=await new Promise<boolean>(resolve=>{
      const finish=(success:boolean)=>{
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        image.onload=image.onerror=null;
        if(!success) image.removeAttribute('src');
        resolve(success);
      };
      const cancel=()=>finish(false);
      const timer=setTimeout(cancel,4000);
      signal.addEventListener('abort',cancel);
      image.onload=()=>finish(image.naturalWidth>0);
      image.onerror=cancel;
      image.src=url;
    });
    if(ok)return {image,kind:url===fallback?'art':url===a.illustrationUrl?'ai':'photo'};
  }
  return {kind:'none'};
}

export async function storyFonts(){
  await Promise.allSettled([document.fonts.load('900 80px "Estedad Variable"','نبض ساردو'),
    document.fonts.load('700 36px Vazirmatn','خبر'),document.fonts.load('500 42px Vazirmatn','خبر')]);
}

function wrap(c:CanvasRenderingContext2D,value:string,width:number){
  const rows:string[]=[];
  let line='';
  for(const word of value.trim().split(/\s+/)){
    const joined=line?line+' '+word:word;
    if(c.measureText(joined).width<=width){line=joined;continue}
    if(line)rows.push(line);
    line='';
    for(const ch of word){
      if(c.measureText(line+ch).width>width){rows.push(line);line=''}
      line+=ch;
    }
  }
  if(line)rows.push(line);
  return rows;
}

const family=(size:number,weight=700)=>weight+' '+size+'px '+(weight===900?'"Estedad Variable", ':'')+'Vazirmatn, Arial, sans-serif';
export function planStory(a:Article,l:Locale){
  const c=document.createElement('canvas').getContext('2d')!;
  c.direction=l==='fa'?'rtl':'ltr';
  const title=a.title[l].trim();
  const deck=cleanEditorialDeck(title,a.deck[l],Number.MAX_SAFE_INTEGER);
  const paragraphs:string[]=paragraphsForStory(title,deck,a.body[l]);
  const width=878;
  let size=72,lines:string[]=[];
  while(true){
    c.font=family(size,900);
    lines=wrap(c,title,width);
    if(lines.length*size*1.42<=263||size<=46)break;
    size-=2;
  }
  if(lines.length>1&&lines.length<=6){
    let low=width*.54,high=width;
    for(let i=0;i<6;i++){
      const target=(low+high)/2;
      if(wrap(c,title,target).length===lines.length)high=target;
      else low=target;
    }
    const balanced=wrap(c,title,high);
    if(balanced.join(' ')===lines.join(' '))lines=balanced;
  }
  // An unusually long headline can itself take several slides.
  const overflow=lines.splice(5);
  const titleStep=Math.round(size*1.42);
  const titleHeight=titleStep*lines.length;
  let bodySize=46,bodyStep=72,rows:string[]=[],capacity=0;
  const paragraphEnds=new Set<number>();
  for(const candidate of [46,44,42,40]){
    bodySize=candidate;
    bodyStep=Math.round(candidate*1.55);
    c.font=family(candidate,500);
    rows=[...overflow];
    paragraphEnds.clear();
    for(const paragraph of paragraphs){
      rows.push(...wrap(c,paragraph,width));
      paragraphEnds.add(rows.length-1);
    }
    capacity=Math.min(10,Math.floor((1505-682-titleHeight-24)/bodyStep));
    if(rows.length<=capacity||rows.length>12)break;
  }
  const continuedTop=565;
  const continuedCapacity=Math.floor((1505-continuedTop)/bodyStep);
  const pages:string[][]=splitSlides(rows,Math.max(1,capacity),continuedCapacity);
  const firstHeight=titleHeight+24+pages[0].length*bodyStep;
  const top=Math.max(682,Math.min(990,1505-firstHeight));
  // On square illustrations the wide banner used to cut off most of the art.
  // Reserve a square beside the headline when both fit above the text.
  const glass=pages.map(rows=>{
    const box=Math.min(444,1550-392-rows.length*bodyStep);
    const headWidth=878-box-40;
    let headSize=62,headStep=0,head:string[]=[];
    while(headSize>=44){
      c.font=family(headSize,900);
      head=wrap(c,title,headWidth);
      headStep=Math.round(headSize*1.46);
      if(head.length*headStep+66<=box)break;
      headSize-=2;
    }
    return {box,headSize,headStep,head,enabled:rows.length>=6&&box>=220&&headSize>=44};
  });
  let offset=0;
  const endLines=pages.map(page=>page.map(()=>paragraphEnds.has(offset++)));
  return {pages,top,continuedTop,size,lines,titleStep,bodySize,bodyStep,endLines,glass};

}

// Shape the whole line at once. Splitting Persian into separately painted words
// changes the order of numbers, punctuation and embedded Latin text.
function paintBodyLine(c:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,size:number,justify:boolean){
  value=value.replace(/([۰-۹٠-٩0-9]): +(?=[۰-۹٠-٩0-9]{2}(?:\s|$))/gu,'$1:');
  const natural=c.measureText(value).width;
  const gaps=value.split(' ').length-1;
  const extra=justify?storySpacing(natural,width,gaps,size):0;
  if(!extra){
    c.fillText(value,x,y,width);
    return;
  }
  c.save();
  let text=value;
  // Canvas wordSpacing can be missing or ignored by older embedded browsers.
  if('wordSpacing' in c)c.wordSpacing=extra+'px';
  let measured=c.measureText(text).width;
  if(measured<=natural+.1){
    const thin=c.measureText('\u200a').width;
    if(thin>0){
      const step=extra/thin;
      let i=0;
      text=value.replace(/ /g,()=>{
        const before=Math.round(i*step);
        return ' '+'\u200a'.repeat(Math.max(0,Math.round(++i*step)-before));
      });
      measured=c.measureText(text).width;
    }
  }
  c.translate(x,y);
  c.scale(Math.min(1.055,width/measured),1);
  c.fillText(text,0,0);
  c.restore();
}

// Draw the final and the small choice thumbnails in the same design coordinates.
export function paintStory(canvas:HTMLCanvasElement,a:Article,l:Locale,art:Artwork,style:number,plan:ReturnType<typeof planStory>,page=0,scale=1){
  canvas.width=1080*scale;
  canvas.height=1920*scale;
  const c=canvas.getContext('2d',{alpha:false})!;
  c.scale(scale,scale);
  c.imageSmoothingQuality='high';
  const fa=l==='fa',paper=style===1,arch=style===2,pulse=style===3,glass=style===4;
  const accent=['#ffcf83','#a24023','#f0c888','#ff644d','#96f4d0'][style];
  const ink=paper?'#18262b':'#fffdf7',secondary=paper?'#455054':'#e0e6ea';
  const date=formatShortDate(a.publishedAt,l);
  const category=getCategoryLabel(a.category,l);
  const place=getRegionLabel(a.region,l);
  const rect=(x:number,y:number,w:number,h:number,r:number,fill:string|CanvasGradient,stroke?:string)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
    if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke()}
  };
  const path=(d:string,color:string,size=2)=>{
    c.strokeStyle=color;c.lineWidth=size;c.stroke(new Path2D(d));
  };
  const wash=(start:number,end:number,colors:string[])=>{
    const g=c.createLinearGradient(0,start,0,end);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
    return g;
  };
  const font=(size:number,weight=700)=>{
    c.font=family(size,weight);
  };
  const label=(s:string,x:number,y:number,size:number,color:string,anchor:CanvasTextAlign='center',weight=700)=>{
    font(size,weight);c.fillStyle=color;c.textAlign=anchor;c.fillText(s,x,y);
  };
  function picture(x:number,y:number,w:number,h:number,r:number|number[]=0){
    const im=art.image;
    if(!im)return;
    const fit=Math.max(w/im.naturalWidth,h/im.naturalHeight);
    const sw=w/fit,sh=h/fit;
    c.save();c.beginPath();c.roundRect(x,y,w,h,r);c.clip();
    c.drawImage(im,(im.naturalWidth-sw)/2,(im.naturalHeight-sh)/2,sw,sh,x,y,w,h);c.restore();
  }
  c.direction=fa?'rtl':'ltr';
  rect(0,0,1080,1920,0,paper?'#f8f2e6':arch?'#112838':pulse?'#151419':'#0a1422');
  if(!art.image && !page && !glass){
    const graphic=paper?'#75332355':accent+'66';
    for(let i=0;i<14;i++){
      c.save();c.translate(0,300+i*7);
      path('M0 178H306L379 98L471 300L596 30L700 178H1080',graphic,4);
      c.restore();
    }
  }
  const top=page?Math.max(plan.continuedTop,Math.min(990,1505-plan.bodyStep*plan.pages[page].length)):plan.top;
  const edge=top-89;
  const x=fa?979:101;
  const align=fa?'right':'left';
  const meta=category+'   /   '+place;
  const header=plan.glass[page];
  const sideHeader=glass&&header.enabled&&!!art.image;
  if(paper){
    path('M76 313H1004 M76 323H1004','#1f3238',3);
    picture(76,346,928,edge-346);
    rect(76,edge+14,100,9,0,accent);
    path('M195 '+(edge+18)+'H1004','#18262b55');
  }else if(arch){
    const radius=Math.min(400,edge-350);
    for(let i=0;i<19;i++){
      const d=i*16;
      c.beginPath();c.roundRect(110-d,338-d,860+2*d,edge-338+d,[radius+d,radius+d,4,4]);
      c.strokeStyle=i===0?accent:accent+'21';c.lineWidth=2;c.stroke();
    }
    picture(123,351,834,edge-364,[radius-13,radius-13,4,4]);
  }else if(pulse){
    picture(0,0,1080,edge+44);
    rect(0,0,1080,edge+44,0,wash(0,edge+44,['#08080ef5','#08080e88','#08080e11']));
    const slash=new Path2D('M0 '+(edge+44)+'L1080 '+(edge-46)+'V1920H0Z');
    c.fillStyle='#141419';c.fill(slash);
    path('M-8 '+(edge+40)+'L1090 '+(edge-50),accent,14);
    for(let n=0;n<10;n++)path('M'+(44+n*23)+' '+(edge+55)+'l-22 52',accent,7);
    path('M0 1790H300L357 1735L420 1850L520 1697L600 1790H1080',accent+'55',3);
  }else if(glass){
    // Keep the artwork in one frame. A quiet surface separates the copy
    // from the picture and keeps contrast constant across light/dark sources.
    rect(0,0,1080,1920,0,wash(0,1920,['#073336','#09262e','#071922']));
    const glow=c.createRadialGradient(120,285,0,120,285,970);
    glow.addColorStop(0,'#52d6b740');glow.addColorStop(1,'#52d6b700');
    rect(0,0,1080,1920,0,glow);
    rect(50,300,980,1314,56,wash(300,1614,['#245453','#103738','#0d2b30']),'#beffeb72');
    if(sideHeader){
      const box=header.box;
      const left=fa?96:984-box;
      const titleX=fa?979:101;
      const {head,headSize,headStep}=header;
      const mid=338+box/2;
      const blockHeight=headStep*head.length+54;
      const base=mid-blockHeight/2+27;
      rect(left-3,335,box+6,box+6,34,'#c7ffeb55');
      picture(left,338,box,box,31);
      label(meta,titleX,base,30,accent,align);
      head.forEach((s,i)=>label(s,titleX,base+24+(i+1)*headStep,headSize,ink,align,900));
      path('M101 '+(370+box)+'H979','#bfffee54');
    }else{
      if(art.image)picture(84,334,912,edge-334,32);
      else path('M135 465H334L406 386L478 526L568 362L648 465H945',accent+'88',6);
    }
  }else{
    picture(0,0,1080,top+90);
    rect(0,0,1080,top+90,0,wash(0,top+90,['#08111fe0','#0914278a','#09142747','#09142729','#0a1422f2','#0a1422']));
    for(let n=0;n<10;n++)path('M0 '+(1750+n*12)+' Q480 '+(1690+n*16)+' 1080 '+(1860+n*9),accent+'27',2);
  }

  // Brand, date, and footer stay clear of Instagram's top and bottom controls.
  const brand=fa?'نبض ساردو':'Nabz Sardo';
  c.save();c.translate(0,glass?-31:0);
  c.save();c.translate(910,211);c.scale(2.6,2.6);c.lineJoin='round';c.lineCap='round';
  path('M4 25L12 13L18.5 20.5L24.5 11L32 25',accent+'70',1.4);
  path('M3 19.5H10.5L13.5 13.5L17.5 24.5L21.5 11L25 21H33',accent,2.2);c.restore();
  label(brand,889,278,56,ink,'right',900);
  label(date,80,271,34,ink,'left');
  c.restore();
  if(!style){
    font(34);
    const w=c.measureText(meta).width+66;
    rect(fa?x-w:x,top-59,w,86,43,'#0c1722e6',accent+'99');
    label(meta,fa?x-33:x+33,top,34,accent,align);
  }else if(!sideHeader)label(meta,arch?540:x,top,34,accent,arch?'center':align);
  const {pages,lines,size,titleStep,bodySize,bodyStep}=plan;
  if(!page&&!sideHeader)lines.forEach((s,i)=>label(s,arch?540:x,top+titleStep*(i+1),size,ink,arch?'center':align,900));
  const bodyY=sideHeader?390+header.box:page?top:top+titleStep*lines.length+24;
  const leading=sideHeader?Math.min(bodyStep+7,(1550-bodyY)/Math.max(1,pages[page].length)):bodyStep;
  c.textAlign=align;
  c.fillStyle=glass?'#f1f8f6':secondary;
  font(bodySize,500);
  pages[page].forEach((s,i)=>paintBodyLine(c,s,x,bodyY+leading*(i+1),878,bodySize,fa&&!plan.endLines[page][i]));
  const footer=glass?1708:1644;
  const rule=footer-77;
  if(pages.length>1){
    const count=new Intl.NumberFormat(fa?'fa-IR':'en-US');
    const pageLabel=fa?count.format(page+1)+' از '+count.format(pages.length):String(page+1)+' of '+pages.length;
    label(pageLabel,540,footer,33,accent);
    const left=fa?998-916*(page+1)/pages.length:82;
    rect(82,rule,916,5,2,paper?'#15282e60':'#ffffff50');
    rect(left,rule,916*(page+1)/pages.length,5,2,accent);
  }else path('M82 '+rule+'H998',paper?'#15282e60':'#ffffff50');
  c.direction='ltr';
  label('nabzesardo.ir',82,footer,40,ink,'left');
  c.direction=fa?'rtl':'ltr';
  const credit=art.kind==='ai'?(fa?'تصویرسازی با هوش مصنوعی':'AI illustration'):art.kind==='art'?(fa?'تصویرسازی':'Illustration'):'';
  label(credit||(fa?'ساردوئیه  ·  جنوب کرمان':'South Kerman'),998,footer,31,paper?ink:secondary,'right',500);
}

export async function exportPoster(canvas:HTMLCanvasElement,id:string,style:number,page=0){
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('empty-poster')),'image/jpeg',0.95));
  return new File([blob],'nabzesardo-'+id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,45)+'-'+(style+1)+'-'+String(page+1).padStart(3,'0')+'.jpg',{type:'image/jpeg'});
}
