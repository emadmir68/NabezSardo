import {useEffect,useRef,useState} from 'react';
import {makeReel,supportedFormat} from '../utils/newsReel';
import type {Article,Locale} from '../types/news';

export function ReelTools({article,locale}:Readonly<{article:Article;locale:Locale}>){
 const fa=locale==='fa',fmt=supportedFormat();
 const [progress,setProgress]=useState<number|null>(null);
 const [video,setVideo]=useState<{url:string;name:string}>();
 const [error,setError]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>{active.current?.abort()},[]);
 useEffect(()=>()=>{if(video)URL.revokeObjectURL(video.url)},[video]);
 async function create(daily:boolean){
  if(active.current)return;
  const control=new AbortController();active.current=control;
  setVideo(undefined);setError(false);setProgress(0);
  try{
   const file=await makeReel(article,locale,daily,control.signal,setProgress);
   if(!control.signal.aborted)setVideo({url:URL.createObjectURL(file),name:file.name});
  }catch(error){if(!control.signal.aborted){console.warn('news reel creation failed',error);setError(true)}}
  finally{active.current=null;setProgress(null)}
 }
 return <details className="ns-reels">
   <summary>{fa?'ساخت ریلز و مرور اخبار':'News reels and digest'}</summary>
   {!fmt&&typeof VideoEncoder==='undefined'?<p>{fa?'مرورگر از ضبط ویدئو پشتیبانی نمی‌کند.':'Recording unavailable in this browser.'}</p>:<>
   <p>{fa?'بدون صدا · مرور حداکثر چهار تیتر از آخرین روز انتشار. تا پایان ضبط صفحه را باز نگه دارید.':'Silent · Up to four headlines from the latest publication day. Keep this tab visible.'}</p>
   <div className="story-tools">
    {progress===null?<>
     <button type="button" onClick={()=>create(false)}>{fa?'ریلز همین خبر':'This story'}</button>
     <button type="button" onClick={()=>create(true)}>{fa?'مرور خبرها':'Daily digest'}</button>
    </>:<><progress max="100" value={progress} aria-label={fa?'پیشرفت ساخت':'Rendering'}/><button type="button" onClick={()=>active.current?.abort()}>{fa?'لغو':'Cancel'} {progress}%</button></>}
   </div>
   {error&&<p role="alert">{fa?'ساخت ریلز کامل نشد. صفحه را باز نگه دارید و دوباره تلاش کنید؛ در صورت تکرار، مرورگر را به‌روز کنید.':'Reel creation failed. Keep this tab visible and retry; update the browser if it happens again.'}</p>}
   {video&&<div className="ns-movie"><video controls muted playsInline preload="auto" src={video.url}/><a href={video.url} download={video.name}>{fa?'ذخیره ویدئو':'Download video'} · {video.name.split('.').pop()?.toUpperCase()}</a></div>}
   </>}
 </details>
}
