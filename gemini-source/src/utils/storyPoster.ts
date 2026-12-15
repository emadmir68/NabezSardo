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

// Draw the final and the small choice thumbnails in the same design coordinates.
export function paintStory(canvas:HTMLCanvasElement,a:Article,l:Locale,art:Artwork,style:number,scale=1){
  canvas.width=1080*scale;
  canvas.height=1920*scale;
  const c=canvas.getContext('2d',{alpha:false})!;
  c.scale(scale,scale);
  c.imageSmoothingQuality='high';
  const fa=l==='fa',paper=style===1,arch=style===2,pulse=style===3,glass=style===4;
  const accent=['#ffcf83','#a24023','#f0c888','#ff644d','#96f4d0'][style];
  const ink=paper?'#18262b':'#fffdf7',secondary=paper?'#455054':'#e0e6ea';
  const align=arch?'center':fa?'right':'left';
  const title=a.title[l].trim();
  const deck=[a.deck[l],...(a.body?.[l]||[]).slice(0,2)].map(s=>cleanEditorialDeck(title,s,170)).find(Boolean)||'';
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
    c.font=weight+' '+size+'px '+(weight===900?'"Estedad Variable", ':'')+'Vazirmatn, Arial, sans-serif';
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
  if(!art.image){
    const graphic=paper?'#75332355':accent+'66';
    for(let i=0;i<14;i++){
      c.save();c.translate(0,470+i*23);
      path('M0 178H306L379 98L471 300L596 30L700 178H1080',graphic,4);
      c.restore();
    }
  }
  if(paper){
    path('M76 332H1004 M76 344H1004','#1f3238',3);
    picture(76,385,928,568);
    rect(76,975,100,10,0,accent);
    path('M195 980H1004','#18262b55');
  }else if(arch){
    for(let i=0;i<20;i++){
      const d=i*18;
      path('M'+(-80+d)+' 944 V748 a'+(620-d)+' '+(620-d)+' 0 0 1 '+(1240-2*d)+' 0 V944',accent+'28');
    }
    c.beginPath();c.roundRect(124,371,832,607,[416,416,10,10]);c.strokeStyle=accent;c.lineWidth=3;c.stroke();
    picture(140,387,800,575,[400,400,4,4]);
  }else if(pulse){
    picture(0,0,1080,1030);
    rect(0,0,1080,480,0,wash(0,480,['#08080ef5','#08080eaa','#08080e00']));
    const slash=new Path2D('M0 984L1080 838V1920H0Z');
    c.fillStyle='#141419';c.fill(slash);
    path('M-8 973L1090 825',accent,16);
    for(let n=0;n<12;n++)path('M'+(44+n*23)+' 994l-22 60',accent,7);
    path('M0 1790H300L357 1735L420 1850L520 1697L600 1790H1080',accent+'55',3);
  }else if(glass){
    picture(0,0,1080,1920);
    rect(0,0,1080,1920,0,wash(0,1920,['#042320ed','#052e3460','#051a24f5']));
    rect(50,356,980,1180,64,wash(356,1536,['#edfefa50','#0b302ef5','#09262bf7']),'#efffffc0');
    picture(73,379,934,522,43);
  }else{
    picture(0,0,1080,1330);
    rect(0,0,1080,1330,0,wash(0,1330,['#08111fe0','#09142772','#09142704','#09142712','#0a1422e8','#0a1422']));
    for(let n=0;n<10;n++)path('M0 '+(1750+n*12)+' Q480 '+(1690+n*16)+' 1080 '+(1860+n*9),accent+'27',2);
  }

  // Brand, date, and footer stay clear of Instagram's top and bottom controls.
  const brand=fa?'نبض ساردو':'Nabz Sardo';
  c.save();c.translate(910,211);c.scale(2.6,2.6);c.lineJoin='round';c.lineCap='round';
  path('M4 25L12 13L18.5 20.5L24.5 11L32 25',accent+'70',1.4);
  path('M3 19.5H10.5L13.5 13.5L17.5 24.5L21.5 11L25 21H33',accent,2.2);c.restore();
  label(brand,889,278,56,ink,'right',900);
  label(date,80,271,34,ink,'left');
  const top=paper?1066:arch?1060:glass?986:pulse?1015:960;
  const bottom=glass?1480:1508;
  const pad=glass?108:82;
  const x=arch?540:fa?1080-pad:pad;
  const width=1080-pad*2;
  const meta=category+'   /   '+place;
  if(!style){
    font(34);
    const w=c.measureText(meta).width+66;
    rect(fa?1080-pad-w:pad,top-59,w,86,43,'#0c1722e6',accent+'99');
    label(meta,fa?x-33:x+33,top,34,accent,align);
  }else label(meta,x,top,34,accent,align);
  let size=arch?78:glass?76:86, lines:string[]=[];
  const maxTitle=bottom-top-(deck?163:40);
  while(true){
    font(size,900);
    lines=wrap(c,title,width);
    if(lines.length*size*1.48<=maxTitle||size<=46)break;
    size-=2;
  }
  // Balance headlines without changing the number of lines or reducing type size.
  if(lines.length>1 && lines.length<=6){
    let low=width*.54, high=width;
    for(let i=0;i<6;i++){
      const target=(low+high)/2;
      if(wrap(c,title,target).length===lines.length)high=target;
      else low=target;
    }
    const balanced=wrap(c,title,high);
    if(balanced.join(' ')===lines.join(' '))lines=balanced;
  }
  const drawLines=(rows:string[],start:number,step:number,count:number,weight:number,sz:number,color:string)=>{
    font(sz,weight);
    rows.slice(0,count).forEach((row,i)=>{
      if(i===count-1&&rows.length>count){
        while(row&&c.measureText(row+'…').width>width)row=row.slice(0,-1);
        row=row.trimEnd()+'…';
      }
      label(row,x,start+i*step,sz,color,align,weight);
    });
    return start+(Math.min(count,rows.length)-1)*step;
  };
  const step=Math.round(size*1.48);
  const last=drawLines(lines,top+size+41,step,Math.max(1,Math.floor(maxTitle/step)),900,size,ink);
  const leadSize=glass?37:40;
  font(leadSize,500);
  const leadCount=Math.min(3,Math.max(1,Math.floor((bottom-last-16)/65)));
  if(deck)drawLines(wrap(c,deck,width),last+82,65,leadCount,500,leadSize,secondary);
  path('M82 1570H998',paper?'#15282e60':'#ffffff50');
  c.direction='ltr';
  label('nabzesardo.ir',82,1644,40,ink,'left');
  c.direction=fa?'rtl':'ltr';
  const credit=art.kind==='ai'?(fa?'تصویرسازی با هوش مصنوعی':'AI illustration'):art.kind==='art'?(fa?'تصویرسازی':'Illustration'):'';
  label(credit||(fa?'ساردوئیه  ·  جنوب کرمان':'South Kerman'),998,1643,31,paper?ink:secondary,'right',500);
}

export async function exportPoster(canvas:HTMLCanvasElement,id:string,style:number){
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('empty-poster')),'image/jpeg',0.95));
  return new File([blob],'nabzesardo-'+id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,45)+'-'+(style+1)+'.jpg',{type:'image/jpeg'});
}
