'use strict';
// Vision Glass on every public page (owner request 2026-12-30): reader forms, follow-ups, hubs, error pages,
// share templates and social covers. Form contracts stay exactly as the earlier reader app had them.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const sample=[
  {id:'a1',shortCode:'abc123',title:{fa:'بارش برف در محور ساردوئیه'},deck:{fa:''},body:{fa:['هواشناسی از بارش برف خبر داد.']},category:'weather',region:'sarduiyeh',coverImage:'',gallery:[],publishedAt:'2026-12-28T10:00:00Z',status:'published'},
  {id:'a2',shortCode:'def456',title:{fa:'مهار حریق در جیرفت'},deck:{fa:''},body:{fa:['آتش‌نشانان حریق را مهار کردند.']},category:'incidents',region:'jiroft',coverImage:'',gallery:[],publishedAt:'2026-12-28T12:00:00Z',status:'published'}
];
let R;
test.before(async()=>{R=await import('../src/luxe/render.mjs');});
const render=(p,q='',extra={})=>R.renderLuxe(p,new URLSearchParams(q),{articles:sample,now:new Date('2026-12-28T16:00:00Z'),...extra});
const visionShell=html=>{assert.match(html,/\/assets\/luxe\/press\.css/);assert.doesNotMatch(html,/class="nz-scene"/);assert.match(html,/class="nz-masthead/);assert.match(html,/\/assets\/luxe\/nabz\.css/);assert.match(html,/class="nz-footer"/);assert.match(html,/<html lang="fa" dir="rtl">/);};

test('contact page is Vision Glass and keeps the contact form contract',()=>{
  const {html,status}=render('/contact','',{articles:[]});
  assert.equal(status,200);visionShell(html);
  assert.match(html,/<form class="nz-form" method="post" action="\/contact" data-nz-form="contact"/);
  for(const f of ['name="name"','name="contact"','name="subject"','name="message"','name="website"'])assert.ok(html.includes(f),f);
  assert.match(html,/name="name"[^>]*maxlength="120"[^>]*required/);
  assert.match(html,/name="message"[^>]*maxlength="5000" required/);
  assert.match(html,/\/assets\/luxe\/forms\.js/);
  assert.match(html,/info@nabzesardo\.ir/);
  assert.doesNotMatch(html,/index-[A-Za-z0-9_-]+\.css|site\.css|glass-sitewide/);
  const pre=render('/contact','subject=%D8%A7%D8%B5%D9%84%D8%A7%D8%AD&article=%2Fnews%2Fabc123',{articles:[]}).html;
  assert.match(pre,/name="subject"[^>]*value="اصلاح"/);
  assert.match(pre,/لینک خبر: https:\/\/nabzesardo\.ir\/news\/abc123/);
  assert.match(render('/contact','ok=1',{articles:[]}).html,/<div class="nz-done" data-form-done role="status"/);
});
test('citizen news page is Vision Glass, noindex, and keeps every field, upload and endpoint',()=>{
  const {html}=render('/send-news','',{articles:[]});
  visionShell(html);
  assert.match(html,/name="robots" content="noindex,follow"/);
  assert.match(html,/method="post" action="\/send-news" enctype="multipart\/form-data" data-nz-form="citizen"/);
  for(const f of ['name="headline"','name="location"','name="category"','name="details"','name="name"','name="phone"','name="mediaFile"','name="website"'])assert.ok(html.includes(f),f);
  assert.match(html,/accept="image\/jpeg,image\/png,image\/webp,image\/gif"/);
  for(const id of ['sarduiyeh','jiroft','anbarabad','kahnuj','south-kerman'])assert.ok(html.includes('data-id="'+id+'"'),id);
  for(const id of ['sarduiyeh','agriculture','social','politics','culture','weather','incidents','sports','opinion','short-news'])assert.ok(html.includes('<option value="'+id+'"'),id);
  assert.match(render('/send-news','uploadError=large',{articles:[]}).html,/حجم فایل ارسالی بیش از حد مجاز است/);
  assert.match(render('/send-news','uploadError=type',{articles:[]}).html,/فرمت فایل پشتیبانی نمی‌شود/);
  assert.match(render('/submit','',{articles:[]}).html,/rel="canonical" href="https:\/\/nabzesardo\.ir\/send-news"/);
});
test('forms script keeps the JSON endpoints, client checks, policy filter and Turnstile flow',()=>{
  const js=read('public/assets/luxe/forms.js');
  assert.match(js,/'\/api\/gemini\/contact'/);
  assert.match(js,/'\/api\/gemini\/citizen'/);
  assert.match(js,/\/api\/gemini\/config/);
  assert.match(js,/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit/);
  assert.match(js,/title\.length < 8/);
  assert.match(js,/description\.length < 24/);
  assert.match(js,/4 \* 1024 \* 1024/);
  assert.match(js,/شهروند خبرنگار ناشناس/);
  assert.match(js,/پیام به تحریریه/);
  assert.match(js,/مراسم ترحیم/);
});
test('follow-ups, regions and desks hubs render in Vision Glass',()=>{
  const f=render('/follow-up','',{followups:[{title:'آسفالت محور دلفارد',status:'progress',promise:'تا پایان سال',updatedAt:'2026-12-01T00:00:00Z'}]}).html;
  visionShell(f);assert.match(f,/آسفالت محور دلفارد/);assert.match(f,/در حال اجرا/);
  assert.match(render('/follow-up').html,/هنوز پرونده عمومی برای پیگیری ثبت نشده است/);
  const r=render('/regions').html;visionShell(r);assert.match(r,/href="\/local\/jiroft"/);
  for(const p of ['/categories','/desks']){const d=render(p).html;visionShell(d);assert.match(d,/href="\/category\/incidents"/);}
  assert.equal(render('/local/nowhere'),null);
});
test('404, 410 and 503 pages render in Vision Glass without the article list',()=>{
  for(const [s,t] of [[404,'این صفحه پیدا نشد'],[410,'این خبر دیگر در دسترس نیست'],[503,'اختلال موقت در پردازش درخواست']]){
    const out=R.errorLuxe(s,{});
    assert.equal(out.status,s);visionShell(out.html);assert.ok(out.html.includes(t));
    assert.match(out.html,/name="robots" content="noindex,follow"/);
  }
  assert.match(R.errorLuxe(404,{}).html,/href="\/category\/weather"/);
});
test('worker: static reader pages skip the database snapshot; browser 404/410 use Vision Glass; crawlers keep their HTML',()=>{
  const w=read('src/worker.js');
  assert.match(w,/LUXE_STATIC_PAGES=new Set\(\["\/about","\/editorial-policy","\/contact","\/send-news","\/submit"\]\)/);
  assert.match(w,/if\(LUXE_STATIC_PAGES\.has\(route\)\)\{\s*config=await luxeStaticConfig\(\);\s*\}else\{\s*const snap=await getPublicSnapshot\(\);/);
  assert.match(w,/function luxeizeError\(request,p,res\)/);
  // Reader detection (text/html, or a real browser user agent sending */*) is in wantsReaderHtml; crawlers keep their HTML.
  assert.match(w,/function wantsLuxeHtml\(request,p\)\{[\s\S]*?return wantsReaderHtml\(request\);/);
  assert.match(w,/if\(requiresSeoHtml\(ua\)\)return false;\s*if\(accept\.includes\("text\/html"\)\)return true;/);
  assert.match(w,/if\(resolved\)return luxeizeError\(request,p,resolved\);/);
  assert.match(w,/errorLuxe\(503,/);
  // The production form handlers are untouched.
  assert.match(w,/\["\/admin\/login","\/contact","\/send-news","\/api\/gemini\/citizen"\]\.includes\(p\)/);
});
test('share templates and automatic social covers use the Vision Glass palette, never navy-gold, and never an illustration as cover',()=>{
  const media=read('public/assets/media/nabz-media.js'),studio=read('public/assets/media/nabz-media-studio.js'),css=read('public/assets/media/nabz-media-studio.css'),cover=read('src/smart-cover.js');
  // Only a real photo can be a cover; blank or tiny uploads and SVG fallbacks get the designed glass cover.
  assert.match(studio,/\/assets\/media\/|BASE \+ 'nabz-media\.js'/);
  assert.match(media,/image: \(kind === 'photo' \|\| kind === 'real'\)/);
  assert.match(media,/reason: 'blank'/);assert.match(media,/reason: 'too-small'/);
  for(const s of [media,css])assert.doesNotMatch(s,/#d7b36a|#dfc58f|#cdb784|#0b0f14|#f1d295|#e2b96b|#18212e|#d1ab64|#10151e|#7d633d/);
  assert.match(media,/#1e3f8e/);
  // Older pages that still load the previous script names get the same studio.
  for(const f of ['public/instagram-post.js','public/text-story.js'])assert.match(read(f),/\/assets\/media\/nabz-media-studio\.js/);
  assert.doesNotMatch(cover,/id="gold"|#f7dda4|#e9c985|#090d14/);
  assert.match(cover,/template-v2/); // existing covers keep their names: no backfill or data rewrite
});
