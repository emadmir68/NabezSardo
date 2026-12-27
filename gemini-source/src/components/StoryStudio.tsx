import { ReelTools } from './ReelTools';
import { fetchLiveArticleByKey } from '../services/api';
import { storyZip } from '../utils/storyPages.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, Instagram, Link, ZoomIn, ZoomOut, X } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import { exportPoster, layouts, paintStory, planStory, recommended, storyArtwork, storyFonts } from '../utils/storyPoster';
import './studio.css';

export default function StoryStudio({article:a,locale:l,close}:{article:Article;locale:Locale;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const preview=useRef<HTMLCanvasElement>(null);
  const [art,setArt]=useState<Awaited<ReturnType<typeof storyArtwork>>>();
  const [choice,choose]=useState(()=>recommended(a));
  const [file,setFile]=useState<File>();
  const [note,setNote]=useState('');
  const [error,setError]=useState(false);
  const [manualLink,setManualLink]=useState(false);
  const fa=l==='fa';
  const msg=(f:string,e:string)=>fa?f:e;
  const link=location.origin+'/news/'+encodeURIComponent(a.shortCode||a.slug);
  const saveTip=msg('پوستر را ذخیره کن و از گالری در استوری اینستاگرام انتخاب کن.','Save the poster, then choose it from your gallery in Instagram Stories.');
  const [story,setStory]=useState<Article>();
  const [page,setPage]=useState(0);
  const [zoom,setZoom]=useState(false);
  const [packing,setPacking]=useState(false);
  const [reload,retry]=useState(0);
  const plan=useMemo(()=>story?planStory(story,l):null,[story,l]);
  const total=plan?.pages.length||1;
  const multi=total>1;
  const number=new Intl.NumberFormat(fa?'fa-IR':'en-US');
  useEffect(()=>{
    const node=dialog.current!;
    const previous=document.documentElement.style.overflow;
    document.documentElement.style.overflow='hidden';
    node.showModal();
    return ()=>{node.close();document.documentElement.style.overflow=previous};
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    async function prepare(){
      const full=a._summaryOnly?await fetchLiveArticleByKey(a.slug||a.id):a;
      if(abort.signal.aborted)return;
      const item=full?.id===a.id ? {...full,coverTile:a.coverTile} : a;
      const [image]=await Promise.all([storyArtwork(item,abort.signal),storyFonts()]);
      if(!abort.signal.aborted){setArt(image);setStory(item)}
    }
    prepare().catch(()=>{if(!abort.signal.aborted)setError(true)});
    return ()=>abort.abort();
  },[a,reload]);
  useEffect(()=>{
    if(!art||!story||!plan)return;
    const tiles=dialog.current!.querySelectorAll<HTMLCanvasElement>('.story-option canvas');
    tiles.forEach((canvas,i)=>paintStory(canvas,story,l,art,i,plan,0,1/6));
  },[art,story,l,plan]);
  useEffect(()=>{
    if(!art||!story||!plan)return;
    let active=true;
    const canvas=preview.current!;
    async function render(){
      paintStory(canvas,story!,l,art!,choice,plan!,page);
      const output=await exportPoster(canvas,a.shortCode||a.id,choice,page);
      if(active)setFile(output);
    }
    render().catch(()=>{if(active)setError(true)});
    return ()=>{active=false};
  },[art,story,choice,page,l,plan,a]);
  function go(n:number){
    if(n===page||n<0||n>=total||packing)return;
    setFile(undefined);setError(false);setNote('');setPage(n);
  }
  async function saveAll(){
    if(!art||!story||!plan||packing)return;
    const canvas=document.createElement('canvas');
    const files:File[]=[];
    setPacking(true);
    try{
      for(let i=0;i<total;i++){
        if(!dialog.current?.open)return;
        setNote(msg('آماده‌سازی اسلاید '+number.format(i+1)+' از '+number.format(total),'Preparing slide '+(i+1)+' of '+total));
        paintStory(canvas,story,l,art,choice,plan,i);
        files.push(await exportPoster(canvas,a.shortCode||a.id,choice,i));
      }
      const zip=await storyZip(files);
      if(!dialog.current?.open)return;
      saveFile(zip);
      setNote(msg('فایل ZIP را باز کن و عکس‌ها را به ترتیب شماره انتخاب کن.','Unzip the file and select the photos in order.'));
    }catch{setNote(msg('ذخیرهٔ گروهی انجام نشد. هر اسلاید را جدا ذخیره کن.','Could not save ZIP. Save individual slides instead.'))}
    finally{canvas.width=canvas.height=0;setPacking(false)}
  }
  function saveFile(file:File){
    const href=URL.createObjectURL(file);
    const anchor=document.createElement('a');
    anchor.download=file.name;anchor.href=href;
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(href),60000);
  }
  function download(){
    if(!file)return;
    saveFile(file);
    setNote(msg('فایل را از دانلودها یا گالری در استوری انتخاب کن.','Select the file from Downloads or Photos in Instagram.'));
  }
  async function share(){
    if(!file)return;
    const data={files:[file]};
    try{
      if(!navigator.share||!navigator.canShare?.(data)){setNote(saveTip);return}
      // File is already encoded so this call retains the original user gesture.
      await navigator.share(data);
    }catch(e){if((e as Error).name!=='AbortError')setNote(saveTip)}
  }
  async function copy(){
    try{
      await navigator.clipboard.writeText(link);
      setNote(msg('لینک خبر کپی شد. در استوری از استیکر لینک استفاده کن.','Link copied. Add it using the Instagram Link sticker.'));
    }catch{setManualLink(true)}
  }
  const native=typeof navigator.share==='function'&&typeof navigator.canShare==='function';
  return <dialog className="story-studio" ref={dialog} dir={fa?'rtl':'ltr'} aria-labelledby="story-title"
    onCancel={e=>{e.preventDefault();if(zoom)setZoom(false);else close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}
    onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
    <div className={"story-shell"+(multi?" story-sequence":"")+(zoom?" story-zoom":"")}>
      <div className="story-bar">
        <h2 id="story-title"><Instagram size={23}/>{msg('استوری اینستاگرام','Instagram Story')}</h2>
        <button type="button" aria-label={msg('بستن','Close')} onClick={close}><X size={21}/></button>
      </div>
      <div className="story-display">
        <canvas ref={preview} width={1080} height={1920} role="img" aria-label={story&&plan?[story.title[l],...plan.pages[page]].join(" "):a.title[l]}/>
        {art&&<button type="button" className="story-enlarge" onClick={()=>setZoom(!zoom)}
          aria-label={zoom?msg('کوچک کردن پیش‌نمایش','Shrink preview'):msg('بزرگ کردن پیش‌نمایش','Enlarge preview')}>
          {zoom?<ZoomOut size={18}/>:<ZoomIn size={18}/>}
        </button>}
        {!art&&!error&&<span role="status">{msg('آماده‌سازی پوستر…','Preparing poster…')}</span>}
      </div>
      <div className="story-picks">
        {multi&&<div className="story-pager">
          <button type="button" disabled={page===0||packing} onClick={()=>go(page-1)}>{fa?<ChevronRight size={17}/>:<ChevronLeft size={17}/>}{msg('قبلی','Previous')}</button>
          <strong aria-live="polite">{msg('اسلاید '+number.format(page+1)+' از '+number.format(total),'Slide '+(page+1)+' of '+total)}</strong>
          <button type="button" disabled={page+1===total||packing} onClick={()=>go(page+1)}>{msg('بعدی','Next')}{fa?<ChevronLeft size={17}/>:<ChevronRight size={17}/>}</button>
        </div>}

        <div className="story-design-heading"><strong>{msg('انتخاب طرح','Design')}</strong><b dir="ltr">1080 × 1920</b></div>
        <div className="story-layouts">
          {layouts.map(([persian,english],i)=><button type="button" key={english} className="story-option"
            disabled={packing} aria-pressed={i===choice} onClick={()=>{
              if(i!==choice){setFile(undefined);setError(false);setNote('');choose(i)}
            }}>
            <canvas width={180} height={320} aria-hidden="true"/>
            {choice===i&&<i><Check size={12}/></i>}
            <span>{msg(persian,english)}</span>
          </button>)}
        </div>
      </div>
      <div className="story-operations">
        {story?._summaryOnly&&<div className="story-partial">{msg('فقط خلاصه دریافت شد.','Only the summary loaded.')} <button type="button" onClick={()=>{setFile(undefined);setStory(undefined);setArt(undefined);setPage(0);setNote('');retry(n=>n+1)}}>{msg('تلاش دوباره','Retry')}</button></div>}
        <p role="status">{error?msg('ساخت فایل انجام نشد. دوباره امتحان کن.','Could not create poster. Try again.'):note||(native?msg('در منوی اشتراک، اینستاگرام و سپس استوری را انتخاب کن.','Choose Instagram, then Stories from the share menu.'):saveTip)}</p>
        <div className="story-tools">
          {native&&<button type="button" className="story-main" onClick={share} disabled={!file||packing}><Instagram size={20}/>{multi?msg('اشتراک این اسلاید','Share this slide'):msg('اشتراک در استوری','Share to Stories')}</button>}
          <button type="button" className={native?'':'story-main'} disabled={!file||packing} onClick={download}><Download size={18}/>{multi?msg('ذخیره این اسلاید','Save slide'):msg('ذخیره پوستر','Save poster')}</button>
          <button type="button" onClick={copy}><Link size={16}/>{msg('کپی لینک خبر','Copy link')}</button>
          {multi&&<button type="button" className="story-zip" onClick={saveAll} disabled={!file||packing}><Download size={17}/>{msg('ذخیره همهٔ اسلایدها (ZIP)','Save all slides (ZIP)')}</button>}
        </div>
        {story&&<ReelTools article={story} locale={l}/>}
        {manualLink&&<input dir="ltr" readOnly aria-label={msg('لینک خبر','Article link')} onFocus={e=>e.target.select()} value={link}/>}
      </div>
    </div>
  </dialog>
}
