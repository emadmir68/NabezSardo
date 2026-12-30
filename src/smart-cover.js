import path from "node:path";
import { Buffer } from "node:buffer";

/*
 * Automatic covers for stories without a real image.
 * This module intentionally uses deterministic editorial templates only.
 * No generative AI call is made here.
 */
// Vision Glass 2027 palettes: a three-colour light field (g1,g2,g3) and a deep ink for the headline pane.
// Accent/accent2 keep the icon colours on the field (white-led, never navy-gold).
const THEMES={
 education:{label:"EDUCATION",g:["#1f6fe0","#2fc6e0","#6a4ff0"],ink:"#0b5ea8"},
 economy:{label:"ECONOMY",g:["#ee8a2a","#f0b52e","#d0458a"],ink:"#a14a0d"},
 agriculture:{label:"AGRICULTURE",g:["#6fb51c","#f0b52e","#178a5a"],ink:"#4d6b0a"},
 sports:{label:"SPORTS",g:["#14a868","#2cd3b0","#1f6fe0"],ink:"#14733f"},
 tourism:{label:"TOURISM",g:["#0e9f9a","#38d6c4","#2a5fe0"],ink:"#0b6e6e"},
 incidents:{label:"BREAKING",g:["#d6363a","#ff9353","#7d1f63"],ink:"#b3261e"},
 politics:{label:"PUBLIC AFFAIRS",g:["#6d3ae6","#d0458a","#2f2c8f"],ink:"#6b2fa8"},
 culture:{label:"CULTURE",g:["#ee8a2a","#e65a82","#8a3fd6"],ink:"#a14a0d"},
 roads:{label:"ROADS",g:["#ea6a1c","#f0457a","#7a2c8f"],ink:"#a8401c"},
 weather:{label:"WEATHER",g:["#1f6fe0","#2fc6e0","#6a4ff0"],ink:"#0b5ea8"},
 energy:{label:"ENERGY",g:["#f0b52e","#ee8a2a","#6d3ae6"],ink:"#a14a0d"},
 health:{label:"HEALTH",g:["#14a868","#22b4d0","#3f5ee8"],ink:"#14733f"},
 local:{label:"LOCAL NEWS",g:["#3d5ce0","#22b4d0","#9a63f2"],ink:"#3446a8"},
 social:{label:"SOCIETY",g:["#3d5ce0","#9a63f2","#22b4d0"],ink:"#3446a8"}
};
for(const t of Object.values(THEMES)){t.accent="#ffffff";t.accent2="#ffffff";}

function text(v="",n=700){return String(v||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,n)}
function xml(v){return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}
function headlineLines(value){
 const words=String(value||"").replace(/\s+/g," ").trim().split(" ");
 const lines=[""];
 for(const word of words){
  const i=lines.length-1,next=lines[i]?lines[i]+" "+word:word;
  if(next.length>24&&lines[i]&&lines.length<2)lines.push(word);
  else lines[i]=next;
 }
 return lines.map(line=>xml(line.length>27?line.slice(0,26).trimEnd()+"…":line));
}

function theme(a={},c={}){
 const id=String(c?.id||a.categoryId||"").toLowerCase();
 if(id==="incidents")return"incidents";
 if(id==="weather")return"weather";
 const q=(text(a.title)+" "+text(a.lead)+" "+text(c.name)).toLowerCase();
 if(/مدرس|دانش.?آموز|آموزش|دانشگاه|معلم|کلاس/.test(q))return"education";
 if(/بنزین|بانک|کالابرگ|اقتصاد|قیمت|ارز|بازار|سهمیه/.test(q))return"economy";
 if(/کشاورز|کشاورزی|محصول|باغ|مزرعه|سیب|گندم|خرما/.test(q))return"agriculture";
 if(/ورزش|تکواندو|فوتبال|مسابق|قهرمان|مدال/.test(q))return"sports";
 if(/گردشگر|گردشگری|طبیعت|جاذبه|آبشار|کوه/.test(q))return"tourism";
 if(/حادثه|تصادف|آتش|قتل|هشدار|بحران|امداد|اورژانس/.test(q))return"incidents";
 if(/راه|جاده|راهداری|پل|آسفالت|ترافیک/.test(q))return"roads";
 if(/هوا|باران|برف|هواشناسی|دما|طوفان/.test(q))return"weather";
 if(/برق|انرژی|خورشیدی|گاز|نفت|پتروشیمی/.test(q))return"energy";
 if(/سلامت|بهداشت|پزشک|بیمار|درمان|بیمارستان/.test(q))return"health";
 if(/وزیر|دولت|مجلس|استاندار|فرماندار|شورا|سیاسی/.test(q))return"politics";
 if(/فرهنگ|هنر|کتاب|جشنواره|رسانه|شعر/.test(q))return"culture";
 if(id==="agriculture")return"agriculture";
 if(id==="sports")return"sports";
 if(id==="tourism")return"tourism";
 if(id==="culture")return"culture";
 if(id==="social")return"social";
 if(id==="city-village")return"politics";
 return"local";
}

export function isFallbackSourceImage(raw=""){
 if(!raw)return true;
 try{
  const u=new URL(String(raw),"https://nabzesardo.ir");
  const b=path.basename(decodeURIComponent(u.pathname));
  return !b||b==="placeholder.svg"||b.startsWith("auto-cover-");
 }catch{
  const b=path.basename(String(raw));
  return !b||b==="placeholder.svg"||b.startsWith("auto-cover-");
 }
}

function icon(t){
 const x=THEMES[t]||THEMES.local,accent=x.accent,accent2=x.accent2;
 const common='fill="none" stroke="'+accent+'" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"';
 if(t==="education")return '<path '+common+' d="M125 255V142l98-57 98 57v113M158 255v-62h43v62m47 0v-62h43v62M223 85V54m0 0 60 17-60 17"/><path d="M108 274h230" stroke="'+accent2+'" stroke-width="8" stroke-linecap="round" opacity=".45"/>';
 if(t==="economy")return '<rect x="112" y="100" width="235" height="150" rx="22" '+common+'/><path '+common+' d="M112 145h235M145 207h80m35 0h48"/><circle cx="315" cy="115" r="31" fill="'+accent+'" opacity=".18"/>';
 if(t==="agriculture")return '<path '+common+' d="M226 280c0-83 8-144 8-196M230 174c-45-5-78-30-92-68 52-5 86 13 96 54M236 137c43-4 76-27 92-64-49-7-83 9-94 48"/><path d="M110 279c48-25 91-31 124-30 42 0 83 9 121 31" stroke="'+accent2+'" stroke-width="8" opacity=".42" fill="none"/>';
 if(t==="sports")return '<circle cx="230" cy="174" r="91" '+common+'/><path '+common+' d="m230 113 42 31-16 49h-52l-16-49 42-31M188 144l-48-5m116 54 28 39m-80-39-28 39m96-88 46-5"/>';
 if(t==="tourism")return '<circle cx="305" cy="93" r="35" fill="'+accent+'" opacity=".32"/><path '+common+' d="m91 268 91-119 57 67 50-72 88 124"/><path d="M88 268h292" stroke="'+accent2+'" stroke-width="8" stroke-linecap="round" opacity=".4"/>';
 if(t==="incidents")return '<path '+common+' d="M229 72 355 283H103L229 72Z"/><path d="M229 141v70m0 32v2" stroke="'+accent2+'" stroke-width="13" stroke-linecap="round"/>';
 if(t==="roads")return '<path '+common+' d="M148 286c32-62 53-127 81-204 29 77 50 142 83 204"/><path d="M230 91v35m0 30v40m0 31v45" stroke="'+accent2+'" stroke-width="8" stroke-linecap="round" opacity=".7"/>';
 if(t==="weather")return '<circle cx="286" cy="105" r="49" fill="'+accent+'" opacity=".24"/><path '+common+' d="M132 211c0-37 29-67 66-67 25 0 47 13 59 33 9-6 20-9 31-9 31 0 56 25 56 56H132c-19 0-35-15-35-34s16-34 35-34"/><path d="m165 252-16 31m72-31-16 31m72-31-16 31" stroke="'+accent2+'" stroke-width="8" stroke-linecap="round" opacity=".65"/>';
 if(t==="energy")return '<path '+common+' d="m248 64-88 127h68l-25 105 101-145h-70l14-87Z"/><circle cx="230" cy="180" r="128" stroke="'+accent2+'" stroke-width="4" opacity=".14" fill="none"/>';
 if(t==="health")return '<path '+common+' d="M229 282s-105-61-105-133c0-39 27-69 63-69 20 0 35 9 42 25 8-16 24-25 43-25 37 0 64 30 64 69 0 72-107 133-107 133Z"/><path d="M154 181h45l14-30 24 61 19-42 11 11h42" stroke="'+accent2+'" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
 if(t==="politics")return '<path '+common+' d="M112 147h235M135 147v108m55-108v108m78-108v108m55-108v108M103 268h252M117 126l113-55 112 55H117Z"/>';
 if(t==="culture")return '<path '+common+' d="M118 103h89c24 0 40 12 40 38v132c-9-17-24-25-46-25h-83V103Zm224 0h-89c-24 0-40 12-40 38v132c9-17 24-25 46-25h83V103Z"/>';
 return '<path '+common+' d="M104 265h252M133 251V154l97-61 97 61v97M177 251v-69h106v69"/><path d="M118 111c35-27 73-40 112-40 44 0 83 13 116 41" stroke="'+accent2+'" stroke-width="6" opacity=".38" fill="none"/>';
}

function svg(t,title=""){
 const x=THEMES[t]||THEMES.local;
 const [g1,g2,g3]=x.g;
 const lines=headlineLines(title);
 // Spatial glass cover: living colour field, two floating glass panes with the topic icon, and a frosted
 // reading pane with the headline in deep ink. Gradients only (no filters) so rasterising stays cheap.
 return `<svg width="1200" height="675" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="675" gradientUnits="userSpaceOnUse"><stop stop-color="${g1}"/><stop offset="1" stop-color="${g3}"/></linearGradient>
    <radialGradient id="l1" cx="200" cy="140" r="520" gradientUnits="userSpaceOnUse"><stop stop-color="${g2}" stop-opacity=".95"/><stop offset="1" stop-color="${g2}" stop-opacity="0"/></radialGradient>
    <radialGradient id="l2" cx="1080" cy="640" r="560" gradientUnits="userSpaceOnUse"><stop stop-color="#e45096" stop-opacity=".45"/><stop offset="1" stop-color="#e45096" stop-opacity="0"/></radialGradient>
    <radialGradient id="l3" cx="60" cy="660" r="420" gradientUnits="userSpaceOnUse"><stop stop-color="#f69852" stop-opacity=".4"/><stop offset="1" stop-color="#f69852" stop-opacity="0"/></radialGradient>
    <linearGradient id="pane" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity=".42"/><stop offset="1" stop-color="#ffffff" stop-opacity=".08"/></linearGradient>
    <linearGradient id="read" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff" stop-opacity=".94"/><stop offset="1" stop-color="#f3f6ff" stop-opacity=".92"/></linearGradient>
    <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#22c6e0"/><stop offset=".5" stop-color="#3f5ee8"/><stop offset="1" stop-color="#c447a0"/></linearGradient>
    <linearGradient id="rule" x1="0" x2="1"><stop stop-color="#7ee7ff" stop-opacity="0"/><stop offset=".3" stop-color="#7ee7ff"/><stop offset=".7" stop-color="#ff9fd0"/><stop offset="1" stop-color="#ff9fd0" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect width="1200" height="675" fill="url(#l1)"/>
  <rect width="1200" height="675" fill="url(#l2)"/>
  <rect width="1200" height="675" fill="url(#l3)"/>
  <g fill="none" stroke="#ffffff" stroke-opacity=".16" stroke-width="2"><path d="M0 520C240 450 380 560 620 500S960 430 1200 490"/><path d="M0 548C250 476 390 590 630 528S970 458 1200 518"/><path d="M0 576C260 502 400 618 640 556S980 486 1200 546"/></g>
  <g transform="rotate(-14 230 250)"><rect x="90" y="90" width="300" height="330" rx="48" fill="url(#pane)" stroke="#ffffff" stroke-opacity=".65" stroke-width="2"/></g>
  <g transform="rotate(12 360 430)"><rect x="285" y="345" width="170" height="180" rx="36" fill="url(#pane)" stroke="#ffffff" stroke-opacity=".55" stroke-width="2"/></g>
  <g transform="translate(78 120) scale(.78)" opacity=".95">${icon(t)}</g>
  <rect x="560" y="60" width="580" height="555" rx="40" fill="url(#read)" stroke="#ffffff" stroke-width="2"/>
  <rect x="600" y="96" width="230" height="56" rx="28" fill="${x.ink}" fill-opacity=".09"/>
  <rect x="1048" y="96" width="56" height="56" rx="17" fill="url(#mark)"/>
  <path d="M1056 125h9l4-11 6 22 5-17 3 6h11" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="1034" y="134" text-anchor="end" direction="rtl" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="700" fill="#0b1630">نبض ساردو</text>
  <text x="715" y="131" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="3" fill="${x.ink}">${x.label}</text>
  ${lines.map((line,i)=>`<text x="1100" y="${276+i*70}" text-anchor="end" direction="rtl" font-family="DejaVu Sans, sans-serif" font-size="34" font-weight="700" fill="#0b1630">${line}</text>`).join("")}
  <rect x="600" y="500" width="500" height="3" fill="url(#rule)"/>
  <text x="1100" y="548" text-anchor="end" direction="rtl" font-family="DejaVu Sans, sans-serif" font-size="19" fill="#26324f">روایت زنده ساردوئیه، جیرفت و جنوب کرمان</text>
  <text x="1100" y="586" text-anchor="end" font-family="Arial, sans-serif" font-size="17" font-weight="700" letter-spacing="2" fill="${x.ink}">nabzesardo.ir</text>
 </svg>`;
}

export async function ensureSmartCover({article,category,sourceImage,getMedia,putMedia,sha256Hex}){
 const src=String(sourceImage||"");
 if(!isFallbackSourceImage(src))return{image:src,imageAuto:false,autoCoverSource:"original",imageWidth:article.imageWidth||null,imageHeight:article.imageHeight||null,imageRatio:article.imageRatio||null,imageOrientation:"landscape"};
 const t=theme(article,category);
 const fp=await sha256Hex(new TextEncoder().encode([text(article.title,260),text(article.lead,500),category?.id||article.categoryId||"",t,"template-v2"].join("|")));
 if(article.imageAuto===true&&article.autoCoverSource==="template"&&article.autoCoverFingerprint===fp&&article.image&&await getMedia(path.basename(String(article.image)))){
  return{image:article.image,imageAuto:true,autoCoverSource:"template",autoCoverTheme:t,autoCoverFingerprint:fp,imageWidth:1200,imageHeight:675,imageRatio:16/9,imageOrientation:"landscape"};
 }
 const name="auto-cover-"+fp.slice(0,18)+".svg";
 if(!(await getMedia(name)))await putMedia(name,Buffer.from(svg(t,article.title),"utf8"),"image/svg+xml");
 return{image:"/uploads/"+name,imageAuto:true,autoCoverSource:"template",autoCoverTheme:t,autoCoverFingerprint:fp,imageWidth:1200,imageHeight:675,imageRatio:16/9,imageOrientation:"landscape"};
}
