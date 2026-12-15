import { useEffect, useRef, useState } from 'react';
import { Check, Download, Instagram, Link, X } from 'lucide-react';
import type { Article, Locale } from '../types/news';
import { exportPoster, layouts, paintStory, recommended, storyArtwork, storyFonts } from '../utils/storyPoster';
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
  useEffect(()=>{
    const node=dialog.current!;
    const previous=document.documentElement.style.overflow;
    document.documentElement.style.overflow='hidden';
    node.showModal();
    const abort=new AbortController();
    Promise.all([storyArtwork(a,abort.signal),storyFonts()]).then(([image])=>{
      if(!abort.signal.aborted)setArt(image);
    }).catch(()=>setError(true));
    return ()=>{abort.abort();node.close();document.documentElement.style.overflow=previous};
  },[a]);
  useEffect(()=>{
    if(!art)return;
    const tiles=dialog.current!.querySelectorAll<HTMLCanvasElement>('.story-option canvas');
    tiles.forEach((canvas,i)=>paintStory(canvas,a,l,art,i,1/6));
  },[art,a,l]);
  useEffect(()=>{
    if(!art)return;
    let active=true;
    const canvas=preview.current!;
    async function render(){
      paintStory(canvas,a,l,art!,choice);
      const output=await exportPoster(canvas,a.shortCode||a.id,choice);
      if(active)setFile(output);
    }
    render().catch(()=>{if(active)setError(true)});
    return ()=>{active=false};
  },[art,choice,a,l]);
  function download(){
    if(!file)return;
    const href=URL.createObjectURL(file);
    const anchor=document.createElement('a');
    anchor.download=file.name;anchor.href=href;
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(href),60000);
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
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}
    onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
    <div className="story-shell">
      <div className="story-bar">
        <h2 id="story-title"><Instagram size={23}/>{msg('استوری اینستاگرام','Instagram Story')}</h2>
        <button type="button" aria-label={msg('بستن','Close')} onClick={close}><X size={21}/></button>
      </div>
      <div className="story-display">
        <canvas ref={preview} width={1080} height={1920} role="img" aria-label={a.title[l]}/>
        {!art&&!error&&<span role="status">{msg('آماده‌سازی پوستر…','Preparing poster…')}</span>}
      </div>
      <div className="story-picks">
        <div><strong>{msg('انتخاب طرح','Design')}</strong><b dir="ltr">1080 × 1920</b></div>
        <div className="story-layouts">
          {layouts.map(([persian,english],i)=><button type="button" key={english} className="story-option"
            aria-pressed={i===choice} onClick={()=>{
              if(i!==choice){setFile(undefined);setError(false);setNote('');choose(i)}
            }}>
            <canvas width={180} height={320} aria-hidden="true"/>
            {choice===i&&<i><Check size={12}/></i>}
            <span>{msg(persian,english)}</span>
          </button>)}
        </div>
      </div>
      <div className="story-operations">
        <p role="status">{error?msg('ساخت فایل انجام نشد. دوباره امتحان کن.','Could not create poster. Try again.'):note||(native?msg('در منوی اشتراک، اینستاگرام و سپس استوری را انتخاب کن.','Choose Instagram, then Stories from the share menu.'):saveTip)}</p>
        <div className="story-tools">
          {native&&<button type="button" className="story-main" onClick={share} disabled={!file}><Instagram size={20}/>{msg('اشتراک در استوری','Share to Stories')}</button>}
          <button type="button" className={native?'':'story-main'} disabled={!file} onClick={download}><Download size={18}/>{msg('ذخیره پوستر','Save poster')}</button>
          <button type="button" onClick={copy}><Link size={16}/>{msg('کپی لینک خبر','Copy link')}</button>
        </div>
        {manualLink&&<input dir="ltr" readOnly aria-label={msg('لینک خبر','Article link')} onFocus={e=>e.target.select()} value={link}/>}
      </div>
    </div>
  </dialog>
}
