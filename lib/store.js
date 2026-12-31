const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const {blockedMonitoredContentReason,isForeignNonLocalStory}=require('./content-policy');

const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'..','data');
const UPLOAD_DIR=process.env.UPLOAD_DIR||path.join(DATA_DIR,'uploads');
const BACKUP_DIR=path.join(DATA_DIR,'backups');
const BACKUP_MANIFEST_FILE=path.join(DATA_DIR,'backups-manifest.json');
fs.mkdirSync(DATA_DIR,{recursive:true});
fs.mkdirSync(UPLOAD_DIR,{recursive:true});
fs.mkdirSync(BACKUP_DIR,{recursive:true});
const DB_FILE=path.join(DATA_DIR,'db.json');
const CLOUDFLARE_SYNC_URL=String(process.env.CLOUDFLARE_SYNC_URL||'').trim();
const CLOUDFLARE_SYNC_TOKEN=String(process.env.CLOUDFLARE_SYNC_TOKEN||'').trim();
let syncTimer=null;
let syncInFlight=false;
let syncPending=false;

const initial={
  settings:{siteName:'نبض ساردو',tagline:'صدای ساردوئیه، روایت مردم',breakingText:'مهم‌ترین رویدادهای ساردوئیه و جنوب کرمان؛ سریع، دقیق و محلی.',breakingTextEn:'Top local developments from Sardouiyeh and South Kerman — fast, accurate and local.',liveDeskEnabled:true,breakingUpdatedAt:null,adEnabled:true,adTitle:'جای تبلیغات شما اینجاست',adTitleEn:'Your ad could be here',adText:'برای رزرو این جایگاه با نبض ساردو در ارتباط باشید',adTextEn:'Contact Nabez Sardo to reserve this placement',adLink:'/contact',adImage:''},
  categories:[
    ['sardouiyeh','ساردوئیه'],['city-village','شهر و روستا'],['incidents','حوادث'],['weather','آب‌وهوا'],['social','اجتماعی'],
    ['culture','فرهنگی'],['sports','ورزش'],['agriculture','کشاورزی'],
    ['tourism','گردشگری'],['kerman','استان کرمان'],['video','ویدئو'],['short-news','خبر کوتاه'],['opinion','یادداشت و مطالبه']
  ].map(([id,name])=>({id,name})),
  articles:[],
  contacts:[],
  citizens:[],
  followups:[]
};

function clone(x){return JSON.parse(JSON.stringify(x));}
const REQUIRED_EDITORIAL_CATEGORIES=[
  {id:'incidents',name:'حوادث'},
  {id:'weather',name:'آب‌وهوا'}
];
function ensureEditorialCategories(db){
  db.categories=Array.isArray(db.categories)?db.categories:[];
  for(const required of REQUIRED_EDITORIAL_CATEGORIES){
    if(db.categories.some(x=>x&&x.id===required.id))continue;
    const politicalIndex=db.categories.findIndex(x=>x&&x.id==='city-village');
    const insertAt=politicalIndex>=0?politicalIndex+1:db.categories.length;
    db.categories.splice(insertAt,0,{...required});
  }
  const politicalCategory=db.categories.find(x=>x&&x.id==='city-village');
  if(politicalCategory)politicalCategory.name='سیاسی';
  if(!db.categories.some(x=>x&&x.id==='short-news'))db.categories.push({id:'short-news',name:'خبر کوتاه'});
  if(!db.categories.some(x=>x&&x.id==='opinion'))db.categories.push({id:'opinion',name:'یادداشت و مطالبه'});
  return db;
}
function inferEditorialCategory(article={}){
  const titleOnly=String(article.title||'')
    .replace(/[يى]/g,'ی').replace(/ك/g,'ک')
    .replace(/\u200c/g,' ')
    .replace(/\s+/g,' ')
    .trim();
  const headline=[article.title,article.lead]
    .filter(Boolean).join(' ')
    .replace(/[يى]/g,'ی').replace(/ك/g,'ک')
    .replace(/\u200c/g,' ')
    .replace(/\s+/g,' ')
    .trim();
  const bodySnippet=String(article.body||article.bodyHtml||'')
    .replace(/<[^>]+>/g,' ')
    .replace(/[يى]/g,'ی').replace(/ك/g,'ک')
    .replace(/\u200c/g,' ')
    .replace(/\s+/g,' ')
    .slice(0,1200)
    .trim();
  const hay=(headline+' '+bodySnippet).trim();
  if(!hay)return '';
  const weather=/(?:هواشناسی|آب و هوا|بارندگی|رگبار|سیلاب|رعد ?و ?برق|صاعقه|طوفان|توفان|گرد ?و ?خاک|ریزگرد|باد شدید|یخبندان|سرمازدگی|موج گرما|گرمای شدید|کاهش دما|افزایش دما|دمای هوا|هشدار (?:سطح )?(?:زرد|نارنجی|قرمز|جوی)|شرایط جوی|پیش ?بینی هوا|(?<![\u0600-\u06ff])(?:بارش|باران|برف|تگرگ|دما)(?![\u0600-\u06ff]))/u;
  const incidents=/(تصادف|واژگونی|سانحه|حادثه رانندگی|برخورد خودرو|برخورد دو خودرو|آتش ?سوزی|حریق|انفجار|غرق شد|غرق شدن|ریزش ساختمان|سقوط خودرو|سقوط از ارتفاع|مصدوم|کشته شد|جان باخت|فوتی|امداد و نجات|هلال احمر|تخلفات حادثه ?ساز|پلیس راه|تصادفات|دستگیری سارق|قتل|کشف مواد مخدر|زلزله|سیلاب|اصابت به یک کشتی|در آستانه فاجعه|تخریب دیواره|وضعیت بسیار خطرناک|تهدید جدی برای جان|بمباران|ترور)/u;
  const sports=/(فوتبال|فوتسال|والیبال|بسکتبال|کشتی|کاراته|کاتا|دوومیدانی|ورزش|ورزشکار|تیم ملی|مسابق(?:ه|ات)|لیگ برتر|قهرمان|مدال|بازی ?های آسیایی|المپیاد ورزشی|جام جهانی)/u;
  const agriculture=/(کشاورزی|کشاورز|محصولات کشاورزی|خرما|مرکبات|پیاز|گندم|گلخانه|باغدار|باغداران|جهاد کشاورزی|آفت خرما|مبارزه با آفت|زراعت|زراعی|دامداری|دامدار|سردخانه کشاورزی|برداشت محصول)/u;
  const culture=/(فرهنگ|فرهنگی|هنر|تئاتر|سینما|موسیقی|میراث فرهنگی|گردشگری|نمایشگاه کتاب|کتابخانه|صداوسیما|جشنواره ملی|آیین فرهنگی)/u;
  const politics=/(مجلس شورای|نماینده مجلس|کمیسیون اقتصادی مجلس|انتخابات|هیئت دولت|سیاسی|وزارت خارجه|دیپلماسی|رئیس جمهور|رییس جمهور|سخنگوی دولت|ارتش|موشک|حمله نظامی|صنعا|ریاض|یمن|اسرائیل|آمریکا|روابط بین الملل|تحولات بین الملل|سازمان ملل|وزیر کشور)/u;
  const civic=/(راهپیمایی|یوم الله|قطعی و افت فشار آب|قطعی آب|آبفای|راهداری|راه روستایی|نهضت آسفالت|بهسازی معابر|آسفالت|راهسازی|جاده|حمل و نقل|زیرساخت|فرماندار|استاندار|بسیج|نماز جمعه|امام جمعه|حجت الاسلام|آیت الله|شورای اسلامی شهر|شهرداری|شورای شهر|خدمات شهری|بیمارستان|آنفلوانزا|آنفلوآنزا|تعطیلی مدارس|آموزش حضوری|بیماری تنفسی|بورس نخبگان|دانشگاه تهران|کنکور|آیین تکریم|دادگستری|تجمع شب)/u;
  if(titleOnly){
    if(incidents.test(titleOnly))return 'incidents';
    if(weather.test(titleOnly))return 'weather';
    if(sports.test(titleOnly))return 'sports';
    if(politics.test(titleOnly))return 'city-village';
    if(civic.test(titleOnly))return 'social';
    if(agriculture.test(titleOnly))return 'agriculture';
    if(culture.test(titleOnly))return 'culture';
  }
  const checkText=headline||hay;
  if(incidents.test(checkText))return 'incidents';
  if(weather.test(checkText))return 'weather';
  if(sports.test(checkText))return 'sports';
  if(politics.test(checkText))return 'city-village';
  if(civic.test(checkText))return 'social';
  if(agriculture.test(checkText))return 'agriculture';
  if(culture.test(checkText))return 'culture';
  const cur=String(article.categoryId||'');
  if(cur==='weather'&&!weather.test(hay))return 'social';
  if(cur==='sports'&&!sports.test(hay))return 'social';
  if(cur==='incidents'&&!incidents.test(hay))return 'social';
  if(cur==='city-village'&&!politics.test(headline))return 'social';
  return '';
}
function normalizedIdentityText(value=''){
  return String(value||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200f\u200e\ufeff]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
}
// [slug, sourceFingerprint, storyKey] a published article is deduplicated by (all empty for other statuses).
function dedupeIdentity(article={}){
  if(!article||article.status!=='published')return ['','',''];
  const articleSlug=String(article.slug||'').trim().toLowerCase();
  const sourceFingerprint=article.imported?String(article.sourceFingerprint||'').trim():'';
  const normalizedTitle=normalizedIdentityText(article.title);
  const normalizedLead=normalizedIdentityText(article.lead);
  const storyKey=normalizedTitle&&normalizedLead?normalizedTitle+'|'+normalizedLead:'';
  return [articleSlug,sourceFingerprint,storyKey];
}
function dedupePublishedArticles(articles=[]){
  const seenIds=new Set(),seenSlugs=new Set(),seenFingerprints=new Set(),seenImportedStories=new Set(),out=[];
  for(const article of Array.isArray(articles)?articles:[]){
    if(!article||typeof article!=='object'){out.push(article);continue;}
    const articleId=String(article.id||'').trim();
    const [articleSlug,sourceFingerprint,storyKey]=dedupeIdentity(article);
    if((articleId&&seenIds.has(articleId))||(articleSlug&&seenSlugs.has(articleSlug))||(sourceFingerprint&&seenFingerprints.has(sourceFingerprint))||(storyKey&&seenImportedStories.has(storyKey)))continue;
    out.push(article);
    if(articleId)seenIds.add(articleId);
    if(articleSlug)seenSlugs.add(articleSlug);
    if(sourceFingerprint)seenFingerprints.add(sourceFingerprint);
    if(storyKey)seenImportedStories.add(storyKey);
  }
  return out;
}
function normalizeEditorialDb(db){
  db=db&&typeof db==='object'?db:{};
  ensureEditorialCategories(db);
  db.articles=dedupePublishedArticles(Array.isArray(db.articles)?db.articles:[]);
  for(const article of db.articles){
    if(!article||article.categoryId==='short-news'||article.categoryId==='opinion'||article.categoryId==='video')continue;
    const inferred=inferEditorialCategory(article);
    if(inferred)article.categoryId=inferred;
  }
  return db;
}
function load(){
  if(!fs.existsSync(DB_FILE)) save(clone(initial),false);
  try{
    const db=JSON.parse(fs.readFileSync(DB_FILE,'utf8'));
    db.settings=db.settings||clone(initial.settings);
    if(!db.settings.breakingText)db.settings.breakingText=initial.settings.breakingText;
    if(!db.settings.breakingTextEn)db.settings.breakingTextEn=initial.settings.breakingTextEn;
    if(db.settings.liveDeskEnabled===undefined)db.settings.liveDeskEnabled=true;
    if(db.settings.breakingUpdatedAt===undefined)db.settings.breakingUpdatedAt=null;
    if(db.settings.adEnabled===undefined)db.settings.adEnabled=initial.settings.adEnabled;
    if(!db.settings.adTitle)db.settings.adTitle=initial.settings.adTitle;
    if(!db.settings.adTitleEn)db.settings.adTitleEn=initial.settings.adTitleEn;
    if(!db.settings.adText)db.settings.adText=initial.settings.adText;
    if(!db.settings.adTextEn)db.settings.adTextEn=initial.settings.adTextEn;
    if(!db.settings.adLink)db.settings.adLink=initial.settings.adLink;
    if(db.settings.adImage===undefined)db.settings.adImage=initial.settings.adImage;
    db.categories=db.categories||clone(initial.categories);
    db.articles=db.articles||[];
    normalizeEditorialDb(db);
    db.contacts=db.contacts||[];
    db.citizens=db.citizens||[];
    db.followups=db.followups||[];
    return db;
  }catch{return clone(initial);}
}
function pruneBackups(limit=30){
  const files=fs.readdirSync(BACKUP_DIR).filter(x=>x.endsWith('.json')).map(name=>({name,time:fs.statSync(path.join(BACKUP_DIR,name)).mtimeMs})).sort((a,b)=>b.time-a.time);
  files.slice(limit).forEach(x=>{try{fs.unlinkSync(path.join(BACKUP_DIR,x.name));}catch{}});
}
function autoBackup(){
  if(!fs.existsSync(DB_FILE))return null;
  const now=new Date();
  const first=new Date(Date.UTC(now.getUTCFullYear(),0,1));
  const week=Math.ceil((((Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())-first.getTime())/86400000)+first.getUTCDay()+1)/7);
  const key=String(now.getUTCFullYear())+'-W'+String(week).padStart(2,'0');
  const target=path.join(BACKUP_DIR,'auto-weekly-'+key+'.json');
  if(!fs.existsSync(target))fs.copyFileSync(DB_FILE,target);
  pruneBackups();
  return target;
}
function save(db,backup=true){
  normalizeEditorialDb(db);
  if(backup)autoBackup();
  const tmp=DB_FILE+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(db,null,2),'utf8');
  fs.renameSync(tmp,DB_FILE);
  queueCloudflareSync();
}
function createBackup(label='manual'){
  if(!fs.existsSync(DB_FILE))save(clone(initial),false);
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const safe=String(label).replace(/[^a-z0-9_-]/gi,'').slice(0,24)||'manual';
  const target=path.join(BACKUP_DIR,safe+'-'+stamp+'.json');
  fs.copyFileSync(DB_FILE,target);
  pruneBackups();
  return target;
}
function listBackups(limit=12){
  try{
    if(fs.existsSync(BACKUP_MANIFEST_FILE)){
      const rows=JSON.parse(fs.readFileSync(BACKUP_MANIFEST_FILE,'utf8'));
      if(Array.isArray(rows))return rows
        .filter(x=>x&&x.name)
        .sort((a,b)=>new Date(b.updatedAt||0)-new Date(a.updatedAt||0))
        .slice(0,limit);
    }
  }catch{}
  return fs.readdirSync(BACKUP_DIR).filter(x=>x.endsWith('.json')).map(name=>{
    const st=fs.statSync(path.join(BACKUP_DIR,name));
    return {name,size:st.size,updatedAt:st.mtime.toISOString()};
  }).sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt)).slice(0,limit);
}
function fullBackup(){
  const db=load();
  const uploads=[];
  for(const name of fs.readdirSync(UPLOAD_DIR)){
    const p=path.join(UPLOAD_DIR,name);
    if(!fs.statSync(p).isFile())continue;
    const size=fs.statSync(p).size;
    if(size>12*1024*1024)continue;
    uploads.push({name,data:fs.readFileSync(p).toString('base64')});
  }
  return {format:'nabezsardo-full-backup',version:1,createdAt:new Date().toISOString(),db,uploads};
}
function syncEnabled(){
  return Boolean(CLOUDFLARE_SYNC_URL&&CLOUDFLARE_SYNC_TOKEN&&/^https:\/\//i.test(CLOUDFLARE_SYNC_URL));
}
function runtimeAuthEnvelope(){
  const user=String(process.env.ADMIN_USER||'editor');
  const pass=String(process.env.ADMIN_PASS||'');
  if(!pass||pass==='change-this')return null;
  const iterations=210000;
  const salt=crypto.createHash('sha256').update('nabzesardo-cloudflare-admin-v1|'+user).digest('hex').slice(0,32);
  const verifier=crypto.pbkdf2Sync(pass,salt,iterations,32,'sha256').toString('hex');
  return {version:1,user,salt,iterations,verifier};
}
async function pushCloudflareSync(){
  if(!syncEnabled())return {ok:false,skipped:true};
  if(syncInFlight){syncPending=true;return {ok:false,pending:true};}
  syncInFlight=true;
  try{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    let res;
    try{
      res=await fetch(CLOUDFLARE_SYNC_URL,{
        method:'POST',
        headers:{
          'content-type':'application/json',
          'x-nabzesardo-sync':CLOUDFLARE_SYNC_TOKEN
        },
        body:JSON.stringify({...fullBackup(),runtimeAuth:runtimeAuthEnvelope()}),
        signal:controller.signal
      });
    }finally{
      clearTimeout(timeout);
    }
    const text=await res.text();
    if(!res.ok)throw new Error('HTTP '+res.status+' '+text.slice(0,180));
    let data={};try{data=JSON.parse(text)}catch{}
    console.log('cloudflare-sync-ok',data.syncedAt||new Date().toISOString(),'articles='+String(data.articles??'?'),'uploads='+String(data.uploads??'?'));
    return {ok:true,data};
  }catch(err){
    console.error('cloudflare-sync-failed',String(err&&err.message||err));
    return {ok:false,error:String(err&&err.message||err)};
  }finally{
    syncInFlight=false;
    if(syncPending){
      syncPending=false;
      queueCloudflareSync(1200);
    }
  }
}
function queueCloudflareSync(delay=2500){
  if(!syncEnabled())return;
  if(syncTimer)clearTimeout(syncTimer);
  syncTimer=setTimeout(()=>{
    syncTimer=null;
    pushCloudflareSync().catch(err=>console.error('cloudflare-sync-unhandled',String(err&&err.message||err)));
  },delay);
  if(syncTimer&&typeof syncTimer.unref==='function')syncTimer.unref();
}
function restoreFullBackup(payload){
  if(!payload||payload.format!=='nabezsardo-full-backup'||payload.version!==1||!payload.db)throw new Error('invalid-backup');
  createBackup('before-restore');
  for(const name of fs.readdirSync(UPLOAD_DIR)){
    try{fs.unlinkSync(path.join(UPLOAD_DIR,name));}catch{}
  }
  for(const item of Array.isArray(payload.uploads)?payload.uploads:[]){
    const safe=path.basename(String(item.name||''));
    if(!safe||safe!==item.name||!item.data)continue;
    fs.writeFileSync(path.join(UPLOAD_DIR,safe),Buffer.from(item.data,'base64'));
  }
  save(payload.db,false);
}
function id(){return crypto.randomUUID();}
function now(){return new Date().toISOString();}
function slug(v=''){
  return String(v).trim().toLowerCase().replace(/\s+/g,'-')
    .replace(/[^\u0600-\u06FFa-z0-9-]/g,'').replace(/-+/g,'-')
    .replace(/^-|-$/g,'')||Date.now().toString(36);
}
function publiclyVisibleArticle(a={}){
  if(!a||a.status!=='published')return false;
  // Advertisements and funeral/death notices are never public, regardless of whether
  // the item came from monitoring or was manually entered in the newsroom.
  const hardBlock=blockedMonitoredContentReason(a);
  if(hardBlock==='obituary'||hardBlock==='advertisement'||hardBlock==='non-news-message'||hardBlock==='non-news-poetry')return false;
  if(isForeignNonLocalStory(a))return false;
  // Other non-news-message checks remain scoped to auto-imported monitor content.
  if(a.imported!==true)return true;
  const norm=v=>String(v||'').replace(/[\u200c\u200f\u200e\ufeff]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
  const title=norm(a.title||'');
  const body=norm([a.lead,a.body,a.bodyHtml].filter(Boolean).join(' ')).slice(0,5000);
  const text=(title+' '+body).trim();

  const devotionalLead=/^(?:بسم\s*الله(?:\s+الرحمن\s+الرحیم)?|اللهم\s+عجل\s+لولیک\s+الفرج|یا\s+(?:الله|حسین|علی|زهرا))(?:$|[\s،,:؛.!؟])/u;
  const greetingLead=/^(?:وقت\s+بخیر|صبح\s+بخیر|ظهر\s+بخیر|عصر\s+بخیر|شب\s+بخیر|درود(?:\s+بر\s+شما)?)(?:$|[\s،,:؛.!؟])|^سلام(?:$|[،,:؛.!؟]|\s+(?:علیکم|وقت|صبح|ظهر|عصر|شب|عرض|خسته|دوستان|لطفا|لطفاً|این|من|ما|آقا|خانم)(?:$|[\s،,:؛.!؟]))/u;
  const directRequest=/(?:لطفا|لطفاً|خواهشا|خواهشاً|خواهشمندم|زحمت\s+بکشید|ممنون\s+میشم|ممنون\s+می\s*شم).{0,80}(?:بررسی|پیگیری|رسیدگی|منتشر|اطلاع\s*رسانی|اعلام|خبر|اقدام)/u;
  const firstPersonChat=/^(?:من|ما)\s+(?:می\s*خواستم|می\s*خوام|می\s*خواهم|گفتم|می\s*گم|فرستادم|خواستم|هستم|بودم)(?:$|\s)/u;
  const messageLabel=/^(?:پیام\s+(?:مردمی|شهروندی|شهروند|کاربر)|پیام\s+ارسالی|دلنوشته|متن\s+ارسالی)(?:$|[\s:：،-])/u;
  if(devotionalLead.test(title)||greetingLead.test(title)||directRequest.test(title)||firstPersonChat.test(title)||messageLabel.test(title))return false;

  const editorialLead=/^(?:یادداشت|واکاوی|تحلیل|دیدگاه|سرمقاله|دلنوشته|به\s+قلم|روایت\s+شخصی)(?:$|[\s:：،\/-])/u;
  const ceremonialLead=/^به\s+نام(?:$|\s)/u;
  const promotionalLead=/^(?:🎯\s*)?(?:یه|یک)\s+فرصت(?:ِ|\s)*طلایی/u;
  const questionFeature=/(?:ویزیت|سلامت|پزشک|بیمار|تغذیه|سبک\s+زندگی)/u.test(title)&&/[؟?]$/u.test(title);
  if(editorialLead.test(title)||ceremonialLead.test(title)||promotionalLead.test(title)||questionFeature)return false;

  const genericAdvice=/^(?:چگونه|چطور|راهکار(?:های)?|نکات?|توصیه(?:‌?های)?|فواید|خواص|آیا\s+می\s*دانید|دانستنی)/u;
  const eventSignal=/(?:اعلام\s+کرد|گفت|خبر\s+داد|برگزار\s+شد|آغاز\s+شد|افتتاح\s+شد|تصویب\s+شد|رخ\s+داد|وقوع|کشف|بازداشت|هشدار|گزارش\s+داد|به\s+تصویب\s+رسید|منتشر\s+شد)/u;
  if(genericAdvice.test(title)&&!eventSignal.test(text))return false;

  const obituaryTitle=/(?:آگهی|اطلاعیه)\s*(?:ترحیم|فوت)|(?:مجلس|مراسم)\s*(?:ترحیم|ختم)|پیام\s+تسلیت|تسلیت\s+(?:به|در\s+پی)|یادبود\s+(?:مرحوم|مرحومه|شادروان)/u;
  const obituaryContext=/(?:مرحوم|مرحومه|مغفور|مغفوره|شادروان|خانواده\s+داغدار|بازماندگان|روحش\s+شاد)/u;
  if(obituaryTitle.test(title)||((/(?:ترحیم|ختم|تسلیت|سالگرد|چهلم|هفتم)/u.test(title))&&obituaryContext.test(text)))return false;

  const explicitAd=/(?:رپورتاژ(?:\s+آگهی)?|آگهی\s*(?:تبلیغاتی|فروش|استخدام|مناقصه|مزایده)|تبلیغات(?!ی(?:\s|$))|فروش\s+ویژه|تخفیف\s+ویژه|ثبت\s+سفارش|دعوت\s+به\s+همکاری|مناقصه\s+عمومی|مزایده\s+عمومی)/u;
  const callToAction=/(?:برای\s+(?:خرید|سفارش|رزرو)|خرید\s+کنید|سفارش\s+دهید|تماس\s+بگیرید|شماره\s+تماس|واتساپ|دایرکت|ارسال\s+رایگان|پرداخت\s+اقساطی)/u;
  const offer=/(?:تخفیف|فروش\s+ویژه|قیمت\s+ویژه|محصول|خدمات|پکیج|رزرو|ثبت\s+نام)/u;
  if(explicitAd.test(title)||(callToAction.test(text)&&offer.test(text)))return false;
  return true;
}
function published(db){
  return [...db.articles].filter(publiclyVisibleArticle)
    .sort((a,b)=>new Date(b.publishedAt||b.createdAt)-new Date(a.publishedAt||a.createdAt));
}
if(syncEnabled())queueCloudflareSync(10000);
module.exports={load,save,id,now,slug,published,publiclyVisibleArticle,DATA_DIR,UPLOAD_DIR,BACKUP_DIR,DB_FILE,createBackup,listBackups,fullBackup,restoreFullBackup,queueCloudflareSync,pushCloudflareSync,ensureEditorialCategories,inferEditorialCategory,dedupePublishedArticles,dedupeIdentity,normalizeEditorialDb};