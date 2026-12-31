// Keep the article intact, including paragraph breaks. Avoid repeating a teaser
// extracted from the first paragraph, even if the CMS added an ellipsis.
const normalized = s => s.replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c\u200f\u200e]+/g,' ').trim();
export function paragraphsForStory(title,lead,body) {
  const clean=s=>s.replace(/\s+/gu,' ').trim();
  const head=clean(title);
  const paragraphs=body.flatMap(s=>s.split(/\n+/)).map(clean).filter(Boolean);
  if(head && paragraphs[0]===head)paragraphs.shift();
  else if(head && paragraphs[0]?.startsWith(head+' ')){
    paragraphs[0]=paragraphs[0].slice(head.length).trim();
  }
  const deck=clean(lead);
  const teaser=normalized(deck).replace(/(…|\.{3})$/u,'').trim();
  const start=normalized(paragraphs.slice(0,4).join(' '));
  // Some wire sources prepend a desk name or byline before the actual lead.
  const comparable=s=>s.replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const intro=comparable(start), excerpt=comparable(teaser);
  const position=intro.indexOf(excerpt);
  const inIntro=excerpt.length>=24 && position>=0 && position<=180;
  if(teaser && teaser!==normalized(head) && !inIntro && !start.startsWith(teaser) &&
      !(start && teaser.startsWith(start) && deck.endsWith('…')))paragraphs.unshift(deck);
  return paragraphs;
}

// Pack in reading order. Prefer ending a slide on a complete thought and
// avoid leaving one or two isolated lines for the final slide.
export function splitSlides(rows,first,continuation){
  const pages=[];
  let offset=0;
  do{
    const limit=pages.length?continuation:first;
    const remaining=rows.length-offset;
    let count=Math.min(limit,remaining);
    if(remaining>limit){
      const tail=remaining-limit;
      if(tail<4)count=Math.max(1,remaining-4);
      const min=Math.max(Math.max(4,Math.ceil(count*.68)),remaining<=limit+continuation?remaining-continuation:1);
      for(let n=count;n>=min;n--){
        if(/[.!?؟؛…»]$/.test(rows[offset+n-1])){count=n;break}
      }
    }
    pages.push(rows.slice(offset,offset+count));
    offset+=count;
  }while(offset<rows.length);
  return pages;
}

// JPEG files are already compressed. Use plain ZIP entries to avoid extra
// compression, third-party uploads and repeated download prompts on phones.
const table=Uint32Array.from({length:256},(_,i)=>{
  let v=i;
  for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);
  return v;
});
export async function storyZip(files){
  const parts=[],directory=[];
  let offset=0,centralSize=0;
  for(const file of files){
    const name=new TextEncoder().encode(file.name);
    const bytes=new Uint8Array(await file.arrayBuffer());
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^table[(crc^byte)&255];
    const fields=new DataView(new ArrayBuffer(26));
    fields.setUint16(0,20,true);
    fields.setUint16(8,33,true); // 1980-01-01, minimum DOS date
    fields.setUint32(10,~crc,true);
    fields.setUint32(14,bytes.length,true);
    fields.setUint32(18,bytes.length,true);
    fields.setUint16(22,name.length,true);
    const header=new Uint8Array(30);
    header.set([80,75,3,4]);header.set(new Uint8Array(fields.buffer),4);
    const entry=new Uint8Array(46);
    entry.set([80,75,1,2,20,0]);entry.set(new Uint8Array(fields.buffer),6);
    new DataView(entry.buffer).setUint32(42,offset,true);
    parts.push(header,name,file);
    directory.push(entry,name);
    offset+=header.length+name.length+file.size;
    centralSize+=entry.length+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,centralSize,true);end.setUint32(16,offset,true);
  return new File([...parts,...directory,end.buffer],'nabzesardo-stories.zip',{type:'application/zip'});
}

// Allow small spacing changes between words only. Avoid stretching sparse
// lines such as dates and short captions into large, distracting gaps.
export function storySpacing(natural,width,gaps,size){
  if(gaps<2||natural<width*.79||natural>=width)return 0;
  return Math.min((width-natural)/gaps,size*.36);
}
