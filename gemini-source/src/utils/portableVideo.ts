// Mobile-friendly MP4 encoding profile; always release the canvas encoder on failure.
import {BufferTarget, CanvasSource, canEncodeVideo, Output, Mp4OutputFormat, Input, MP4, BlobSource, Conversion} from 'mediabunny';

const target=()=>new Output({target:new BufferTarget(),format:new Mp4OutputFormat({fastStart:'in-memory'})});
export async function renderMp4(canvas:HTMLCanvasElement,seconds:number,draw:(time:number)=>void,signal:AbortSignal){
 const rate=24,bitrate=canvas.width>=1080?5500000:2600000;
 if(typeof VideoEncoder==='undefined')return null;
 let supported=false;
 try{supported=await canEncodeVideo('avc',{width:canvas.width,height:canvas.height,bitrate})}catch{return null}
 if(!supported)return null;
 const out=target();
 const source=new CanvasSource(canvas,{codec:'avc',bitrate,keyFrameInterval:2});
 let sourceClosed=false;
 try{
  out.addVideoTrack(source,{frameRate:rate});
  await out.start();
  for(let i=0;i<seconds*rate;i++){
   signal.throwIfAborted();
   draw(i/rate);
   await source.add(i/rate,1/rate);
   if(i%24===23)await new Promise(resolve=>setTimeout(resolve,0));
  }
  source.close();sourceClosed=true;
  signal.throwIfAborted();
  await out.finalize();
  const buffer=out.target.buffer;
  if(!buffer||buffer.byteLength<2048)throw Error('empty-mp4');
  return new Blob([buffer],{type:'video/mp4'});
 }catch(error){
  if(!sourceClosed){try{source.close()}catch{}}
  await out.cancel().catch(()=>{});
  throw error;
 }
}

// Some Android galleries cannot seek fragmented MP4 from MediaRecorder.
export async function flattenMp4(blob:Blob,signal:AbortSignal){
 const input=new Input({source:new BlobSource(blob),formats:[MP4]});
 const output=target();
 try{
  const job=await Conversion.init({input,output});
  if(!job.isValid)throw Error('invalid MP4');
  const stop=()=>{void job.cancel()};
  signal.throwIfAborted();
  signal.addEventListener('abort',stop,{once:true});
  try{await job.execute()}finally{signal.removeEventListener('abort',stop)}
  const buffer=output.target.buffer;
  if(!buffer||buffer.byteLength<2048)throw Error('empty-flattened-mp4');
  return new Blob([buffer],{type:'video/mp4'});
 }finally{input.dispose()}
}
