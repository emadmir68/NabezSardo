import { useState } from 'react';
import { Mountain } from 'lucide-react';
interface EditorialImageProps {src:string;alt:string;className?:string;fallbackLabel?:string;priority?:boolean;}
export function EditorialImage({src,alt,className='w-full h-full object-cover',fallbackLabel,priority=false}:EditorialImageProps) {
  const [failedSrc,setFailedSrc]=useState('');
  if(!src||failedSrc===src)return <div className={'pg-image-fallback '+className} role={alt?'img':undefined} aria-label={alt||undefined} aria-hidden={!alt}><Mountain size={32}/><span>{fallbackLabel||alt||'نبض ساردو'}</span></div>;
  return <img src={src} alt={alt} referrerPolicy="no-referrer" loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async" onError={()=>setFailedSrc(src)} className={className}/>;
}
