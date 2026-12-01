'use strict';
(function(){
  const $=(selector,root=document)=>root.querySelector(selector);
  const $$=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
  const reducedMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Theme: paper editorial by default; dark mode remains optional. */
  const themeKey='nabez-theme';
  function setTheme(theme){
    const value=theme==='dark'?'dark':'light';
    document.documentElement.dataset.theme=value;
    if(document.body)document.body.dataset.theme=value;
    try{localStorage.setItem(themeKey,value);}catch{}
    const meta=$('meta[name="theme-color"]');
    if(meta)meta.content=value==='dark'?'#121a22':'#f5f1e8';
    $$('[data-theme-toggle]').forEach(button=>{
      button.setAttribute('aria-label',value==='dark'?'فعال‌کردن پوسته روشن':'فعال‌کردن پوسته تیره');
      button.title=value==='dark'?'پوسته روشن':'پوسته تیره';
      button.setAttribute('aria-pressed',String(value==='dark'));
    });
  }
  let initialTheme='light';
  try{const saved=localStorage.getItem(themeKey);if(saved==='light'||saved==='dark')initialTheme=saved;}catch{}
  setTheme(initialTheme);
  $$('[data-theme-toggle]').forEach(button=>button.addEventListener('click',()=>{
    setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
  }));

  /* Tehran clock and live newsroom counter. */
  function updateClock(){
    const now=new Date();
    $$('[data-jalali-date]').forEach(el=>{
      try{el.textContent=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'long',day:'numeric',timeZone:'Asia/Tehran'}).format(now);}catch{}
    });
    $$('[data-live-clock]').forEach(el=>{
      try{el.textContent=new Intl.DateTimeFormat('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Tehran'}).format(now);}catch{}
    });
  }
  updateClock();
  window.setInterval(updateClock,60000);
  const liveCounter=$('[data-live-views]');
  async function refreshLiveViews(){
    if(!liveCounter||document.visibilityState==='hidden')return;
    try{
      const response=await fetch('/api/live-stats',{cache:'no-store',credentials:'same-origin'});
      if(!response.ok)return;
      const data=await response.json();
      if(Number.isFinite(Number(data.totalPageViews)))liveCounter.textContent=Number(data.totalPageViews).toLocaleString('fa-IR');
    }catch{}
  }
  if(liveCounter){refreshLiveViews();window.setInterval(refreshLiveViews,30000);}

  /* Accessible mobile navigation. */
  $$('[data-menu-toggle]').forEach(button=>{
    button.addEventListener('click',()=>{
      const nav=$('[data-main-nav]');
      if(!nav)return;
      const open=nav.classList.toggle('is-open');
      button.setAttribute('aria-expanded',String(open));
      if(open){const first=$('a',nav);if(first&&window.matchMedia('(max-width:760px)').matches)first.focus();}
    });
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      const nav=$('[data-main-nav].is-open');
      if(nav){nav.classList.remove('is-open');const toggle=$('[data-menu-toggle]');if(toggle){toggle.setAttribute('aria-expanded','false');toggle.focus();}}
      const search=$('.rb-search.is-open');
      if(search){search.classList.remove('is-open');const toggle=$('[data-search-toggle]',search);if(toggle)toggle.focus();}
    }
  });

  /* Search disclosure. */
  $$('[data-search-toggle]').forEach(button=>{
    button.addEventListener('click',()=>{
      const wrap=button.closest('.rb-search');
      const input=wrap&&$('input[name="q"]',wrap);
      if(!wrap||!input)return;
      const open=wrap.classList.toggle('is-open');
      if(open){input.focus();return;}
      if(input.value.trim()){const form=wrap.querySelector('form');if(form&&form.requestSubmit)form.requestSubmit();}
      else button.focus();
    });
  });

  /* Pausable editorial lead carousel. No high-frequency React-style timer. */
  const carousel=$('[data-hero-carousel]');
  if(carousel){
    const slides=$$('[data-hero-slide]',carousel);
    const dots=$$('[data-hero-go]',carousel);
    const next=$('[data-hero-next]',carousel);
    const prev=$('[data-hero-prev]',carousel);
    const pause=$('[data-hero-pause]',carousel);
    const counter=$('[data-hero-counter]',carousel);
    const delay=Math.max(3500,Math.min(12000,Number(carousel.dataset.interval)||6000));
    let active=Math.max(0,slides.findIndex(slide=>slide.classList.contains('is-active')));
    let paused=false,timer=null;
    const number=value=>Number(value).toLocaleString('fa-IR');
    function show(index){
      if(!slides.length)return;
      active=(index+slides.length)%slides.length;
      slides.forEach((slide,i)=>{
        const selected=i===active;
        slide.hidden=!selected;
        slide.classList.toggle('is-active',selected);
        slide.setAttribute('aria-hidden',String(!selected));
      });
      dots.forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===active)));
      if(counter)counter.textContent=number(active+1)+' / '+number(slides.length);
    }
    function stop(){if(timer!==null){window.clearInterval(timer);timer=null;}}
    function start(){
      stop();
      if(paused||reducedMotion||document.visibilityState==='hidden'||slides.length<2)return;
      timer=window.setInterval(()=>show(active+1),delay);
    }
    if(slides.length>1){
      show(active);
      if(next)next.addEventListener('click',()=>{show(active+1);start();});
      if(prev)prev.addEventListener('click',()=>{show(active-1);start();});
      dots.forEach((dot,i)=>dot.addEventListener('click',()=>{show(i);start();}));
      if(pause){
        pause.addEventListener('click',()=>{
          paused=!paused;
          pause.setAttribute('aria-pressed',String(paused));
          pause.textContent=paused?'ادامه پخش':'توقف پخش';
          if(paused)stop();else start();
        });
      }
      carousel.addEventListener('mouseenter',stop);
      carousel.addEventListener('mouseleave',start);
      carousel.addEventListener('focusin',stop);
      carousel.addEventListener('focusout',event=>{if(!carousel.contains(event.relatedTarget))start();});
      document.addEventListener('visibilitychange',start);
      start();
    }
  }

  /* Saved stories, shared between pages in this browser. */
  const bookmarkKey='nabz-saved-articles-v1';
  function readBookmarks(){try{const data=JSON.parse(localStorage.getItem(bookmarkKey)||'{}');return data&&typeof data==='object'?data:{};}catch{return {};}}
  function writeBookmarks(data){try{localStorage.setItem(bookmarkKey,JSON.stringify(data));}catch{}}
  function syncBookmarks(){
    const data=readBookmarks(),ids=new Set(Object.keys(data));
    $$('[data-bookmark-toggle]').forEach(button=>{
      const id=button.dataset.bookmarkId||'';
      const saved=!!id&&ids.has(id);
      button.setAttribute('aria-pressed',String(saved));
      button.classList.toggle('is-saved',saved);
      button.textContent=saved?'★ ذخیره شد':'☆ ذخیره خبر';
    });
    $$('[data-bookmark-count]').forEach(el=>el.textContent=numberFa(ids.size));
    const page=$('[data-saved-page]');
    if(page){
      let visible=0;
      $$('[data-story-card]',page).forEach(card=>{
        const keep=ids.has(card.dataset.storyId||'');
        card.hidden=!keep;
        if(keep)visible++;
      });
      const empty=$('[data-saved-empty]',page);
      if(empty)empty.hidden=visible>0;
    }
  }
  function numberFa(value){return Number(value).toLocaleString('fa-IR');}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-bookmark-toggle]');
    if(!button)return;
    const id=button.dataset.bookmarkId||'';
    if(!id)return;
    const data=readBookmarks();
    if(data[id])delete data[id];
    else data[id]={title:button.dataset.bookmarkTitle||'',url:button.dataset.bookmarkUrl||location.pathname,savedAt:Date.now()};
    writeBookmarks(data);syncBookmarks();
  });
  syncBookmarks();

  /* Article sharing and reading tools. */
  async function copyText(value){
    try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);return true;}}catch{}
    try{
      const area=document.createElement('textarea');area.value=value;area.setAttribute('readonly','');
      area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();
      const ok=document.execCommand('copy');area.remove();return ok;
    }catch{return false;}
  }
  /* Server-backed media library: uploads are indexed in D1 and stored in Arvan S3 when configured. */
  const mediaRoot=$('[data-media-library]');
  if(mediaRoot){
    const status=$('[data-media-status]',mediaRoot),storage=$('[data-media-storage]'),grid=$('[data-media-grid]',mediaRoot);
    const formatBytes=value=>{
      const size=Math.max(0,Number(value)||0);
      if(size<1024)return numberFa(size)+' بایت';
      if(size<1024*1024)return (size/1024).toFixed(1)+' کیلوبایت';
      return (size/1024/1024).toFixed(1)+' مگابایت';
    };
    const formatDate=value=>{
      if(!value)return '';
      const numeric=Number(value);
      const date=new Date(Number.isFinite(numeric)&&numeric>1000000000?numeric:value);
      if(Number.isNaN(date.getTime()))return String(value);
      try{return new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeZone:'Asia/Tehran'}).format(date);}catch{return String(value);}
    };
    fetch('/api/admin/media',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>({response,data:await response.json().catch(()=>({}))}))
      .then(({response,data})=>{
        if(!response.ok){
          if(storage)storage.textContent=response.status===403?'در پیش‌نمایش غیرفعال است':'نیازمند ورود مدیر';
          if(status)status.textContent=response.status===403?'کتابخانه رسانه در نسخه پیش‌نمایش فعال نیست.':response.status===401?'برای مشاهده کتابخانه رسانه وارد پنل شوید.':'دریافت فهرست رسانه‌ها ناموفق بود.';
          return;
        }
        if(storage)storage.textContent='فضای ذخیره‌سازی اصلی: '+(data.storage||'نامشخص');
        if(status)status.textContent=numberFa(data.count||0)+' فایل · حجم کل '+formatBytes(data.totalBytes||0)+' · آخرین ۳۰۰ فایل آپلودشده';
        if(!grid)return;
        grid.replaceChildren();
        (Array.isArray(data.items)?data.items:[]).forEach(item=>{
          const card=document.createElement('article');card.className='rb-media-card';
          const thumb=document.createElement('div');thumb.className='rb-media-thumb';
          if(String(item.contentType||'').startsWith('image/')){
            const img=document.createElement('img');img.src=item.url;img.alt=item.name||'تصویر آپلودشده';img.loading='lazy';img.decoding='async';thumb.appendChild(img);
          }else{
            const kind=document.createElement('span');kind.className='rb-media-file-kind';kind.textContent=String(item.contentType||'').startsWith('video/')?'VIDEO':'FILE';thumb.appendChild(kind);
          }
          const info=document.createElement('div');info.className='rb-media-info';
          const name=document.createElement('b');name.textContent=item.name||'بدون نام';
          const meta=document.createElement('small');meta.textContent=[item.contentType||'فایل',formatBytes(item.size),formatDate(item.updatedAt),item.storage||''].filter(Boolean).join(' · ');
          info.append(name,meta);
          const actions=document.createElement('div');actions.className='rb-media-actions';
          const open=document.createElement('a');open.href=item.url;open.target='_blank';open.rel='noopener noreferrer';open.textContent='مشاهده';
          const copy=document.createElement('button');copy.type='button';copy.dataset.mediaCopy=item.url;copy.textContent='کپی نشانی';
          actions.append(open,copy);card.append(thumb,info,actions);grid.appendChild(card);
        });
        if(!data.items||!data.items.length){const empty=document.createElement('p');empty.className='rb-empty';empty.textContent='هنوز فایلی از طریق پنل بارگذاری نشده است.';grid.appendChild(empty);}
      })
      .catch(()=>{if(status)status.textContent='ارتباط با کتابخانه رسانه برقرار نشد.';});
    if(grid)grid.addEventListener('click',async event=>{
      const button=event.target.closest('[data-media-copy]');if(!button)return;
      const ok=await copyText(new URL(button.dataset.mediaCopy,location.origin).href);
      button.textContent=ok?'نشانی کپی شد ✓':'کپی نشانی ناموفق بود';
    });
  }

  $$('[data-copy-link]').forEach(button=>button.addEventListener('click',async()=>{
    const ok=await copyText(location.href);button.textContent=ok?'پیوند کپی شد ✓':'کپی پیوند در دسترس نیست';
  }));
  $$('[data-share]').forEach(button=>button.addEventListener('click',async()=>{
    const data={title:document.title,url:location.href};
    if(navigator.share){try{await navigator.share(data);return;}catch{}}
    const ok=await copyText(location.href);button.textContent=ok?'پیوند کپی شد ✓':'اشتراک‌گذاری در دسترس نیست';
  }));
  const articleRoot=$('[data-article-root]');
  if(articleRoot){
    const title=articleRoot.dataset.articleTitle||document.title;
    const lead=String(articleRoot.dataset.articleLead||'').replace(/\s+/g,' ').trim();
    const articleUrl=new URL(articleRoot.dataset.articleUrl||location.href,location.origin).href;
    const image=articleRoot.dataset.articleImage?new URL(articleRoot.dataset.articleImage,location.origin).href:'';
    const video=articleRoot.dataset.articleVideo?new URL(articleRoot.dataset.articleVideo,location.origin).href:'';
    const shareText=[title,lead,articleUrl].filter(Boolean).join('\n\n');
    if(location.pathname.startsWith('/news/')&&history.replaceState){
      try{const shortUrl=new URL(articleUrl,location.origin);history.replaceState(history.state,'',shortUrl.pathname+shortUrl.search+location.hash);}catch{}
    }
    $$('[data-article-copy-message]',articleRoot).forEach(button=>button.addEventListener('click',async()=>{
      const ok=await copyText(shareText);button.textContent=ok?'متن آماده کپی شد ✓':'کپی متن در دسترس نیست';
    }));
    $$('[data-article-share-image]',articleRoot).forEach(button=>button.addEventListener('click',async()=>{
      let shared=false;
      if(image&&navigator.share&&navigator.canShare){
        try{
          const response=await fetch(image,{credentials:'same-origin'});if(!response.ok)throw new Error('image unavailable');
          const blob=await response.blob();const ext=/png/i.test(blob.type)?'png':/webp/i.test(blob.type)?'webp':'jpg';
          const file=new File([blob],'nabz-sardo-story.'+ext,{type:blob.type||'image/jpeg'});
          if(navigator.canShare({files:[file]})){await navigator.share({title,text:shareText,url:articleUrl,files:[file]});shared=true;}
        }catch{}
      }
      if(!shared){const ok=await copyText(shareText);button.textContent=ok?'پیوند و متن کپی شد ✓':'اشتراک تصویر در دسترس نیست';}
    }));
    $$('[data-article-share-video]',articleRoot).forEach(button=>button.addEventListener('click',async()=>{
      if(navigator.share){try{await navigator.share({title,text:shareText,url:video||articleUrl});return;}catch{}}
      const ok=await copyText(video||shareText);button.textContent=ok?'پیوند ویدئو کپی شد ✓':'اشتراک ویدئو در دسترس نیست';
    }));
    const progress=$('[data-article-progress] i',articleRoot);
    if(progress){
      const update=()=>{
        const rect=articleRoot.getBoundingClientRect();
        const total=Math.max(1,rect.height-window.innerHeight*.72);
        const done=Math.max(0,Math.min(1,(window.innerHeight*.18-rect.top)/total));
        progress.style.width=(done*100).toFixed(2)+'%';
      };
      update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update,{passive:true});
    }
    let fontScale=1;
    try{fontScale=Math.max(.9,Math.min(1.3,Number(localStorage.getItem('nabz-article-font-scale')||1)));}catch{}
    const prose=$('.rb-article-prose',articleRoot);
    function applyFontScale(){if(prose)prose.style.fontSize=(17*fontScale)+'px';}
    applyFontScale();
    $$('[data-font-size]',articleRoot).forEach(button=>button.addEventListener('click',()=>{
      fontScale=Math.max(.9,Math.min(1.3,fontScale+(button.dataset.fontSize==='up'?.05:-.05)));
      try{localStorage.setItem('nabz-article-font-scale',String(fontScale));}catch{}
      applyFontScale();
    }));
    $$('[data-print]',articleRoot).forEach(button=>button.addEventListener('click',()=>window.print()));
  }

  /* Admin: filters, confirmation, uploads and rich-text composer. */
  $$('[data-admin-filter]').forEach(input=>input.addEventListener('input',()=>{
    const query=input.value.trim().toLocaleLowerCase();
    $$('[data-admin-list] .rb-admin-list-row').forEach(row=>row.hidden=!row.textContent.toLocaleLowerCase().includes(query));
  }));
  $$('form[data-confirm]').forEach(form=>form.addEventListener('submit',event=>{
    if(!window.confirm(form.getAttribute('data-confirm')||'ادامه می‌دهید؟'))event.preventDefault();
  }));
  async function uploadImage(file){
    const formData=new FormData();formData.append('image',file,file.name||'upload.jpg');
    const response=await fetch('/admin/upload/image',{method:'POST',body:formData,credentials:'same-origin'});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok||!payload.url)throw new Error(payload.error||'آپلود تصویر انجام نشد.');
    return payload.url;
  }
  function previewImage(input){
    const file=input.files&&input.files[0],frame=$('[data-image-preview-frame]');
    if(!file||!frame)return;
    const img=$('[data-image-preview]',frame),empty=$('[data-preview-empty]',frame);
    if(img){if(img.dataset.objectUrl)URL.revokeObjectURL(img.dataset.objectUrl);const url=URL.createObjectURL(file);img.src=url;img.dataset.objectUrl=url;img.hidden=false;}
    if(empty)empty.hidden=true;
  }
  $$('[data-image-input]').forEach(input=>input.addEventListener('change',()=>previewImage(input)));
  $$('[data-video-input]').forEach(input=>input.addEventListener('change',()=>{
    const file=input.files&&input.files[0],frame=$('[data-video-preview-frame]');
    if(!file||!frame)return;
    const video=$('[data-video-preview]',frame),empty=$('[data-video-empty]',frame);
    if(video){if(video.dataset.objectUrl)URL.revokeObjectURL(video.dataset.objectUrl);const url=URL.createObjectURL(file);video.src=url;video.dataset.objectUrl=url;video.hidden=false;}
    if(empty)empty.hidden=true;
  }));
  $$('[data-status-select]').forEach(select=>{
    const form=select.closest('form'),wrap=form&&$('[data-schedule-wrap]',form);
    const update=()=>{if(wrap)wrap.hidden=select.value!=='scheduled';};
    select.addEventListener('change',update);update();
  });
  $$('[data-rebirth-editor]').forEach(form=>{
    const area=$('[data-rich-area]',form),hidden=$('[data-rich-input]',form);
    const galleryInput=$('[data-gallery-json]',form),galleryList=$('[data-gallery-list]',form),galleryStatus=$('[data-gallery-status]',form),saveStatus=$('[data-save-status]',form);
    const sync=()=>{if(area&&hidden)hidden.value=area.innerHTML;if(galleryInput&&galleryList)galleryInput.value=JSON.stringify($$('.rb-gallery-item',galleryList).map(item=>item.dataset.url).filter(Boolean));};
    $$('[data-cmd]',form).forEach(button=>button.addEventListener('click',()=>{
      if(!area)return;area.focus();
      const command=button.dataset.cmd;
      if(command==='formatBlock')document.execCommand(command,false,button.dataset.value||'h2');
      else document.execCommand(command,false,null);
      sync();
    }));
    $$('[data-dir]',form).forEach(button=>button.addEventListener('click',()=>{
      if(!area)return;area.focus();area.dir=button.dataset.dir==='ltr'?'ltr':'rtl';area.style.textAlign=area.dir==='ltr'?'left':'right';
    }));
    const inlineButton=$('[data-inline-image]',form),inlineInput=$('[data-inline-file]',form);
    if(inlineButton&&inlineInput){
      inlineButton.addEventListener('click',()=>inlineInput.click());
      inlineInput.addEventListener('change',async()=>{
        const file=inlineInput.files&&inlineInput.files[0];if(!file||!area)return;
        if(galleryStatus)galleryStatus.textContent='در حال بارگذاری تصویر...';
        try{
          const url=await uploadImage(file);area.focus();
          document.execCommand('insertHTML',false,'<figure><img src="'+url.replace(/"/g,'%22')+'" alt=""><figcaption>شرح تصویر را اینجا وارد کنید.</figcaption></figure><p><br></p>');
          sync();if(galleryStatus)galleryStatus.textContent='تصویر به متن خبر افزوده شد.';
        }catch(error){if(galleryStatus)galleryStatus.textContent=error.message;}
        inlineInput.value='';
      });
    }
    const galleryFile=$('[data-gallery-input]',form);
    if(galleryFile){
      galleryFile.addEventListener('change',async()=>{
        const files=Array.from(galleryFile.files||[]);if(!files.length||!galleryList)return;
        if(galleryStatus)galleryStatus.textContent='در حال بارگذاری '+numberFa(files.length)+' تصویر...';
        for(const file of files){
          try{
            const url=await uploadImage(file),figure=document.createElement('figure');
            figure.className='rb-gallery-item';figure.dataset.url=url;
            const img=document.createElement('img');img.src=url;img.alt='';
            const remove=document.createElement('button');remove.type='button';remove.dataset.galleryRemove='';remove.setAttribute('aria-label','حذف تصویر');remove.textContent='×';
            figure.append(img,remove);galleryList.appendChild(figure);
          }catch(error){if(galleryStatus)galleryStatus.textContent=error.message;}
        }
        sync();galleryFile.value='';if(galleryStatus)galleryStatus.textContent='گالری به‌روزرسانی شد.';
      });
    }
    if(galleryList)galleryList.addEventListener('click',event=>{
      const button=event.target.closest('[data-gallery-remove]');if(!button)return;
      const item=button.closest('.rb-gallery-item');if(item)item.remove();sync();
    });
    form.addEventListener('submit',()=>{sync();if(saveStatus)saveStatus.textContent='در حال ذخیره خبر...';});
    sync();
  });
})();
