import {BufferTarget, CanvasSource, canEncodeVideo, Output, Mp4OutputFormat, Input, MP4, BlobSource, Conversion} from 'mediabunny';

const target=()=>new Output({target:new BufferTarget(),format:new Mp4OutputFormat({fastStart:'in-memory'})});
export async function renderMp4(canvas:HTMLCanvasElement,seconds:number,draw:(time:number)=>void,signal:AbortSignal){
 const rate=30,bitrate=3200000;
 if(typeof VideoEncoder==='undefined'||!await canEncodeVideo('avc',{width:canvas.width,height:canvas.height,bitrate}))return null;
 const out=target();
 const source=new CanvasSource(canvas,{codec:'avc',bitrate,keyFrameInterval:2});
 out.addVideoTrack(source,{frameRate:rate});
 try{
  await out.start();
  for(let i=0;i<seconds*rate;i++){
   signal.throwIfAborted();
   draw(i/rate);
   await source.add(i/rate,1/rate);
  }
  source.close();await out.finalize();
  return new Blob([out.target.buffer!],{type:'video/mp4'});
 }catch(error){await out.cancel().catch(()=>{});throw error}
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
  return new Blob([output.target.buffer!],{type:'video/mp4'});
 }finally{input.dispose()}
}
