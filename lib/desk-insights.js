'use strict';
const {e}=require('./rebirth-shared');
function insights(articles){
 const published=articles.filter(x=>x.status==='published');
 const views=x=>Math.max(0,Number(x.views)||0);
 const top=published.slice().sort((a,b)=>views(b)-views(a)).slice(0,5);
 const peak=top.length?Math.max(1,views(top[0])):1;
 const states={sent:'ارسال شد',failed:'خطا',sending:'در حال ارسال',partial:'ناقص',disabled:'غیرفعال',skipped:'ارسال نشده',pending:'در انتظار',queued:'در صف'};
 const rows=published.slice(0,8).map(x=>'<tr><th scope="row">'+e(x.title)+'</th>'+['telegram','rubika','whatsapp'].map(k=>{
  const status=x.distribution?.[k]?.status;
  return '<td data-result="'+e(status||'')+'">'+e(Object.hasOwn(states,status)?states[status]:'ثبت نشده')+'</td>';
 }).join('')+'</tr>').join('');
 return '<section class="ns-insights"><h3>پربازدیدترین خبرها</h3><small>بازدید تجمعی خبرهای منتشرشده در این فهرست</small>'+
 top.map(x=>'<div class="ns-bar"><span>'+e(x.title)+'</span><b>'+views(x).toLocaleString('fa-IR')+'</b><progress aria-label="بازدید نسبت به خبر اول" max="'+peak+'" value="'+views(x)+'"></progress></div>').join('')+
 (rows?'<details><summary>وضعیت ارسال '+Math.min(8,published.length).toLocaleString('fa-IR')+' خبر اخیر</summary><div class="ns-scroll"><table><thead><tr><th>تیتر</th><th>تلگرام</th><th>روبیکا</th><th>واتساپ</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>':'<p>خبری برای مقایسه منتشر نشده است.</p>')+'</section>';
}
module.exports={insights};
