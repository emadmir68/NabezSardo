(()=>{
 const $=s=>document.querySelector(s);
 const filter=$('[data-desk-filter]');
 if(filter){
  const normalize=s=>s.replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c]/g,'').toLowerCase();
  const search=()=>{
   let n=0;
   for(const row of document.querySelectorAll('[data-desk-rows] article')){
    row.hidden=!normalize(row.textContent).includes(normalize(filter.value));
    if(!row.hidden)n++;
   }
   $('[data-desk-count]').textContent=n.toLocaleString('fa-IR')+' مورد';
  };
  filter.addEventListener('input',search);search();
 }
 const btn=$('[data-proof]');
 if(!btn)return;
 const dialog=document.createElement('dialog');
 dialog.className='ns-proof';
 dialog.setAttribute('aria-label','پیش‌نمایش تحریریه');
 dialog.innerHTML='<header><button type="button" data-mobile>موبایل</button><button type="button" data-wide>دسکتاپ</button><button type="button" data-close>بستن ×</button></header><article><small>نبض ساردو · پیش‌نمایش متن و عکس</small><h1></h1><b></b><img alt="تصویر خبر"><p></p><footer></footer></article>';
 document.body.append(dialog);
 const part=s=>dialog.querySelector(s);
 function mode(mobile){
   dialog.dataset.mobile=String(mobile);
   part('[data-mobile]').setAttribute('aria-pressed',String(mobile));
   part('[data-wide]').setAttribute('aria-pressed',String(!mobile));
 }
 part('[data-mobile]').onclick=()=>mode(true);
 part('[data-wide]').onclick=()=>mode(false);
 part('[data-close]').onclick=()=>dialog.close();
 btn.onclick=()=>{
  const value=name=>btn.form.elements.namedItem(name)?.value||'';
  part('h1').textContent=value('title')||'بدون عنوان';
  part('b').textContent=value('lead');
  part('p').textContent=$('[data-rich-area]')?.innerText||'';
  const src=$('[data-image-preview-frame] img')?.src;
  const hasImage=!!src&&!btn.form.elements.namedItem('removeImage')?.checked;
  part('img').hidden=!hasImage;
  if(hasImage)part('img').src=src;
  part('footer').textContent=[value('author'),value('location'),value('imageCaption')].filter(Boolean).join(' · ');
  mode(true);dialog.showModal();dialog.scrollTop=0;
 };
})();
