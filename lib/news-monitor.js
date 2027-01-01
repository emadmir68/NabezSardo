const crypto=require('crypto');
const store=require('./store');
const articleTools=require('./article-tools');
const {sourceFreeImported,cleanImportedTypography}=require('./news-presentation');
const {blockedMonitoredContentReason:sharedBlockedReason,isForeignNonLocalStory}=require('./content-policy');
const intake=require('./intake-policy');
const {load,save,id,now,slug}=store;

// autoPublishMinConfidence/reviewMinConfidence: confidence gate of lib/intake-policy.js (owner request 2026-12-29).
const DEFAULT_SETTINGS={enabled:true,autoPublish:true,intervalMinutes:3,maxPerHour:2,maxQueue:160,maxAgeHours:6,socialDistribution:true,autoPublishMinConfidence:70,reviewMinConfidence:35,keywords:'استان کرمان,شهر کرمان,کرمان,جیرفت,ساردوئیه,جنوب کرمان,عنبرآباد,کهنوج,فاریاب,رودبار جنوب,منوجان,قلعه گنج,جازموریان,هلیل,بحرآسمان,رفسنجان,سیرجان,بم,زرند,بافت,بردسیر,ریگان,فهرج,رابر,شهربابک,شهر بابک,کوهبنان,انار,نرماشیر,ارزوئیه,راور,ماهان,شهداد,گلباف'};
const DEFAULT_SOURCES=[
{id:'mehr-kerman',name:'خبرگزاری مهر — کرمان',url:'https://www.mehrnews.com/tag/%DA%A9%D8%B1%D9%85%D8%A7%D9%86',type:'html',scope:'kerman',topic:'local',enabled:true},
{id:'yjc-kerman',name:'باشگاه خبرنگاران جوان — کرمان',url:'https://www.yjc.ir/fa/kerman',type:'html',scope:'kerman',topic:'local',enabled:true},
{id:'isna-kerman',name:'ایسنا — RSS سراسری با فیلتر استان کرمان',url:'https://www.isna.ir/rss',type:'rss',scope:'national',topic:'local',enabled:true},
{id:'mehr-politics',name:'خبرگزاری مهر — سیاست کشور',url:'https://www.mehrnews.com/service/Politic',type:'html',scope:'country',topic:'politics',enabled:false},
{id:'mehr-society',name:'خبرگزاری مهر — جامعه کشور',url:'https://www.mehrnews.com/service/Society',type:'html',scope:'country',topic:'social',enabled:true},
{id:'mehr-tech',name:'خبرگزاری مهر — فناوری',url:'https://www.mehrnews.com/service/HiTech',type:'html',scope:'country',topic:'technology',enabled:true},
{id:'mehr-world',name:'خبرگزاری مهر — بین‌الملل',url:'https://www.mehrnews.com/service/International',type:'html',scope:'world',topic:'world',enabled:false},
{id:'irna-kerman',name:'ایرنا — استان کرمان (موقتاً غیرفعال)',url:'https://www.irna.ir/service/province/kerman',type:'html',scope:'kerman',topic:'local',enabled:false},
{id:'tasnim-kerman',name:'تسنیم — استان کرمان (خطای دسترسی از Worker)',url:'https://www.tasnimnews.com/fa/service/67',type:'html',scope:'kerman',topic:'local',enabled:false},
{id:'jiroft-halil',name:'جیرفت هلیل (نیازمند adapter اختصاصی)',url:'https://jirofthalil.ir/',type:'html',scope:'jiroft',topic:'local',enabled:false},
{id:'konarsandal',name:'کنارصندل (خطای SSL از Worker)',url:'https://www.konarsandal.ir/',type:'html',scope:'jiroft',topic:'local',enabled:false},
{id:'telegram-konarsandal',name:'تلگرام — کانال خبری کنارصندل',url:'https://t.me/s/konarsandal',type:'telegram',scope:'jiroft',topic:'local',enabled:true},
{id:'telegram-jiroft-halil',name:'تلگرام — کانال خبری جیرفت هلیل',url:'https://t.me/s/Jirofthalill',type:'telegram',scope:'jiroft',topic:'local',enabled:true,manualReviewRequired:true},
{id:'irna-national',name:'ایرنا — سراسری',url:'https://www.irna.ir/',type:'html',scope:'country',topic:'general',enabled:false},
{id:'isna-national',name:'ایسنا — صفحه اصلی',url:'https://www.isna.ir/',type:'html',scope:'country',topic:'general',enabled:false}
];
let running=false;

const REJECTION_LABELS={'obituary':'اطلاعیه فوت/ترحیم','advertisement':'آگهی یا رپورتاژ تجاری','non-news-message':'پیام غیرخبری','non-news-poetry':'شعر یا دل‌نوشته','opinion-or-non-news':'محتوای غیرخبری','non-news-advice':'مطلب توصیه‌ای/غیرخبری','foreign-non-local':'خبر خارجی نامرتبط با جنوب کرمان','out-of-region':'خارج از محدوده جغرافیایی','weak-title':'تیتر ناکافی','overlong-title':'تیتر بیش‌ازحد طولانی','weak-body':'متن کوتاه و ناکافی','channel-promo-livestream':'تبلیغ کانال/پخش زنده','cta-or-promotional':'فراخوان تبلیغاتی','channel-debris':'شناسه یا لینک کانال','rejected-by-editor':'رد شده توسط سردبیر','non-news-aphorism':'جمله قصار، شعر، حکایت یا متن انگیزشی','occasion-greeting':'تبریک یا پیام مناسبتی','personal-opinion':'نظر یا دل‌نوشته شخصی','insulting-language':'زبان توهین‌آمیز','low-confidence':'اطمینان پایین؛ خبر قابل‌اتکا نیست','expired-or-unverified':'قدیمی یا بدون تاریخ معتبر'};
function redactForbiddenQueueItem(q,reason='rejected'){
  if(!q||typeof q!=='object')return q;
  const r=String(reason||q.rejectionReason||'rejected');
  q.status='rejected';
  q.rejectionReason=r;
  q.rejectionLabel=REJECTION_LABELS[r]||r;
  q.rejectedAt=q.rejectedAt||now();
  q.articleId=null;
  q.publishedByMonitorAt=null;
  q.redacted=true;
  if(['obituary','advertisement','non-news-message','non-news-poetry','opinion-or-non-news','non-news-advice','foreign-non-local','channel-promo-livestream','cta-or-promotional','non-news-aphorism','occasion-greeting','personal-opinion','insulting-language'].includes(r)){
    q.title='[محتوای مسدودشده: '+(REJECTION_LABELS[r]||r)+']';
  }
  q.lead='';
  q.body='';
  q.bodyHtml='';
  q.imageUrl='';
  q.videoUrl='';
  q.updatedAt=now();
  return q;
}
function clone(v){return JSON.parse(JSON.stringify(v));}
function trimQueuePreservingPending(m,max){
  const cap=boundedInt(max,30,300,120);
  const pending=(m.queue||[]).filter(x=>x&&x.status==='pending');
  const terminal=(m.queue||[]).filter(x=>!x||x.status!=='pending');
  const room=Math.max(0,cap-pending.length);
  m.queue=[...pending,...terminal.slice(0,room)];
}
function ensure(db){
  db.newsMonitor=db.newsMonitor||{};
  const m=db.newsMonitor;
  m.settings={...DEFAULT_SETTINGS,...(m.settings||{})};
  m.sources=Array.isArray(m.sources)&&m.sources.length?m.sources:clone(DEFAULT_SOURCES);
  m.queue=Array.isArray(m.queue)?m.queue:[];
  m.logs=Array.isArray(m.logs)?m.logs:[];
  m.seenUrls=Array.isArray(m.seenUrls)?m.seenUrls:[];
  if(Number(m.sourceConfigVersion||0)<6){
    for(const d of DEFAULT_SOURCES){
      const s=m.sources.find(x=>x&&x.id===d.id);
      if(s)Object.assign(s,{name:d.name,url:d.url,type:d.type,scope:d.scope,enabled:d.enabled,manualReviewRequired:d.manualReviewRequired===true});
      else m.sources.push(clone(d));
    }
    m.sourceConfigVersion=6;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.logicVersion||0)<4){
    m.seenUrls=[];
    m.lastRunAt=null;
    m.lastRunResult=null;
    for(const s of m.sources){
      s.initializedAt=null;
      s.lastError='';
      s.lastDiscovered=0;
      s.lastCheckedAt=null;
      s.lastSuccessAt=null;
    }
    m.logicVersion=4;
  }
  if(Number(m.logicVersion||0)<5){
    const invalidArticleIds=new Set();
    for(const a of db.articles||[]){
      if(!a||!a.imported||!a.sourceId)continue;
      const source=m.sources.find(s=>s.id===a.sourceId);
      if(source?.scope==='kerman'&&!relevant(m,source,{title:a.title||'',lead:a.lead||'',body:''})){
        invalidArticleIds.add(a.id);
      }
    }
    if(invalidArticleIds.size){
      db.articles=(db.articles||[]).filter(a=>!invalidArticleIds.has(a.id));
    }
    for(const q of m.queue){
      const source=m.sources.find(s=>s.id===q.sourceId);
      if(source?.scope==='kerman'&&!relevant(m,source,q)){
        q.status='rejected';
        q.rejectionReason='out-of-region';
        q.updatedAt=now();
        if(q.articleId&&invalidArticleIds.has(q.articleId))q.articleId=null;
      }
    }
    m.lastRunAt=null;
    m.lastRunResult=null;
    m.logicVersion=5;
  }
  if(Number(m.logicVersion||0)<6){
    const monitorSourceIds=new Set(m.sources.map(s=>s.id));
    const importedIds=new Set((db.articles||[])
      .filter(a=>a&&a.imported&&monitorSourceIds.has(a.sourceId))
      .map(a=>a.id));
    if(importedIds.size){
      db.articles=(db.articles||[]).filter(a=>!importedIds.has(a.id));
    }
    for(const q of m.queue){
      const source=m.sources.find(s=>s.id===q.sourceId);
      const outOfRegion=source?.scope==='kerman'&&!relevant(m,source,q);
      if(outOfRegion){
        q.status='rejected';
        q.rejectionReason='out-of-region';
        q.articleId=null;
        q.publishedByMonitorAt=null;
        q.updatedAt=now();
        continue;
      }
      if(q.articleId&&importedIds.has(q.articleId)){
        q.status='pending';
        q.articleId=null;
        q.publishedByMonitorAt=null;
        q.updatedAt=now();
      }
    }
    m.lastRunAt=null;
    m.lastRunResult=null;
    m.logicVersion=6;
  }
  if(Number(m.semanticDedupeVersion||0)<1){
    const imported=(db.articles||[]).filter(a=>a&&a.imported===true);
    const removeIds=new Set();
    for(let i=0;i<imported.length;i++){
      const a=imported[i];if(removeIds.has(a.id))continue;
      for(let j=i+1;j<imported.length;j++){
        const b=imported[j];if(removeIds.has(b.id)||!sameEventDuplicate(a,b))continue;
        const lenA=candidateText(a).length,lenB=candidateText(b).length;
        const drop=lenA>=lenB?b:a;
        const keep=drop===b?a:b;
        removeIds.add(drop.id);
        for(const q of m.queue||[]){
          if(q.articleId===drop.id){
            q.status='duplicate';
            q.duplicateReason='semantic-existing-duplicate';
            q.articleId=keep.id;
            q.updatedAt=now();
          }
        }
        if(drop===a)break;
      }
    }
    if(removeIds.size)db.articles=(db.articles||[]).filter(a=>!removeIds.has(a.id));
    m.semanticDedupeVersion=1;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.textCleanupVersion||0)<1){
    const monitorSourceIds=new Set((m.sources||[]).map(s=>s.id));
    for(const a of db.articles||[]){
      if(!a||a.imported!==true||!monitorSourceIds.has(a.sourceId))continue;
      const clean=sourceFreeImported(a);
      Object.assign(a,{
        title:clean.title,
        lead:clean.lead,
        body:clean.body,
        bodyHtml:clean.bodyHtml,
        author:clean.author,
        updatedAt:now()
      });
    }
    for(const q of m.queue||[]){
      if(!q||!monitorSourceIds.has(q.sourceId))continue;
      const clean=sourceFreeImported({...q,imported:true});
      Object.assign(q,{
        title:clean.title,
        lead:clean.lead,
        body:clean.body,
        bodyHtml:clean.bodyHtml,
        author:clean.author
      });
    }
    m.textCleanupVersion=1;
  }
  if(Number(m.textCleanupVersion||0)<2){
    const monitorSourceIds=new Set((m.sources||[]).map(s=>s.id));
    const removeIds=new Set();
    for(const a of db.articles||[]){
      if(!a||a.imported!==true||!monitorSourceIds.has(a.sourceId))continue;
      const clean=sourceFreeImported(a);
      const quality=candidateQualityReason(clean);
      const blocked=blockedMonitoredContentReason(clean)||(['cta-or-promotional','channel-debris'].includes(quality)?quality:'');
      if(blocked){
        removeIds.add(a.id);
        continue;
      }
      Object.assign(a,{
        title:clean.title,
        lead:clean.lead,
        body:clean.body,
        bodyHtml:clean.bodyHtml,
        author:clean.author,
        updatedAt:now()
      });
    }
    if(removeIds.size)db.articles=(db.articles||[]).filter(a=>!removeIds.has(a.id));
    for(const q of m.queue||[]){
      if(!q||!monitorSourceIds.has(q.sourceId))continue;
      const clean=sourceFreeImported({...q,imported:true});
      Object.assign(q,{title:clean.title,lead:clean.lead,body:clean.body,bodyHtml:clean.bodyHtml,author:clean.author});
      const blocked=blockedMonitoredContentReason(q)||candidateQualityReason(q);
      if(blocked&&q.status==='pending'){
        q.status='rejected';
        q.rejectionReason=blocked;
        q.updatedAt=now();
      }
    }
    m.textCleanupVersion=2;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.textCleanupVersion||0)<3){
    for(const a of db.articles||[]){
      if(!a)continue;
      const clean=sourceFreeImported(a);
      const cleanedBody=String(clean.body||'').trim();
      const cleanedLead=String(clean.lead||'').trim();
      const rawText=[a.title,a.lead,a.body].filter(Boolean).join(' ');
      const promoLive=/(?:از\s+قاب\s+دوربین|پخش\s+مستقیم.*(?:دوربین|کانال|لایو|اینستاگرام))/u.test(rawText);
      const handleStub=Boolean(clean!==a&&cleanedBody.length<15&&cleanedLead.length<15&&/@[A-Za-z0-9_]{3,}\b/.test(rawText));
      if(clean!==a){
        Object.assign(a,{
          title:clean.title,
          lead:clean.lead,
          leadEn:clean.leadEn,
          body:clean.body,
          bodyEn:clean.bodyEn,
          bodyHtml:clean.bodyHtml,
          author:clean.author,
          updatedAt:now()
        });
      }
      if(a.imported===true&&(promoLive||handleStub)){
        a.status='draft';
        a.moderationStatus='rejected';
        a.moderationReason=promoLive?'channel-promo-livestream':'channel-handle-stub';
      }
    }
    for(const q of m.queue||[]){
      if(!q)continue;
      const clean=sourceFreeImported({...q,imported:true});
      Object.assign(q,{title:clean.title,lead:clean.lead,body:clean.body,bodyHtml:clean.bodyHtml,author:clean.author});
      const blocked=blockedMonitoredContentReason(q)||candidateQualityReason(q);
      if(blocked&&q.status==='pending'){
        q.status='rejected';
        q.rejectionReason=blocked;
        q.updatedAt=now();
      }
    }
    m.textCleanupVersion=3;
  }
  if(Number(m.mixConfigVersion||0)<1){
    m.settings.maxPerHour=Math.max(4,boundedInt(m.settings.maxPerHour,1,30,4));
    m.settings.maxQueue=Math.max(160,boundedInt(m.settings.maxQueue,30,300,160));
    m.mixCursor=boundedInt(m.mixCursor,0,2,0);
    m.mixConfigVersion=1;
  }
  if(Number(m.fourHourCadenceVersion||0)<1){
    m.settings.intervalMinutes=3;
    m.settings.maxPerHour=2;
    m.lastRunAt=null;
    m.lastRunResult=null;
    m.fourHourCadenceVersion=1;
  }
  if(Number(m.subrequestConfigVersion||0)<1){
    m.sourceCycleCursor=boundedInt(m.sourceCycleCursor,0,20,0);
    for(const s of m.sources){
      if(s.scope==='country'||s.scope==='world')s.lastError='';
    }
    m.lastRunAt=null;
    m.subrequestConfigVersion=1;
  }
  if(Number(m.categoryClassifierVersion||0)<2){
    for(const a of db.articles||[]){
      if(!a?.imported||!a.sourceId)continue;
      const source=m.sources.find(s=>s.id===a.sourceId);
      if(!source||topicForSource(source)!=='local')continue;
      const next=guessCategory({title:a.title||'',lead:a.lead||'',body:a.body||stripTags(a.bodyHtml||'')});
      if(next&&next!==a.categoryId)a.categoryId=next;
    }
    for(const q of m.queue||[]){
      const source=m.sources.find(s=>s.id===q.sourceId);
      if(!source||topicForSource(source)!=='local')continue;
      const next=guessCategory(q);
      if(next)q.categoryId=next;
    }
    m.categoryClassifierVersion=2;
  }
  if(Number(m.categoryClassifierVersion||0)<3){
    // Reclassify only when the headline itself contains a high-confidence topic signal.
    for(const a of db.articles||[]){
      if(!a?.imported||!a.sourceId)continue;
      const source=m.sources.find(s=>s.id===a.sourceId);
      if(!source||topicForSource(source)!=='local')continue;
      const next=categoryFromText((a.title||'')+' '+(a.lead||''));
      if(next&&next!==a.categoryId){a.categoryId=next;a.updatedAt=now();}
    }
    for(const q of m.queue||[]){
      const source=m.sources.find(s=>s.id===q.sourceId);
      if(!source||topicForSource(source)!=='local')continue;
      const next=categoryFromText((q.title||'')+' '+(q.lead||''));
      if(next)q.categoryId=next;
    }
    m.categoryClassifierVersion=3;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.telegramAutoPublishVersion||0)<1){
    const telegramSourceIds=new Set((m.sources||[]).filter(s=>s&&s.type==='telegram').map(s=>s.id));
    for(const q of m.queue||[]){
      if(!q||q.status!=='pending'||!telegramSourceIds.has(q.sourceId))continue;
      q.manualReviewRequired=false;
      q.telegramAutoApproved=true;
      q.forceCleanAutoCover=true;
      q.updatedAt=now();
    }
    m.telegramAutoPublishVersion=1;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.telegramCurrentBatchReleaseVersion||0)<1){
    const batch=(m.queue||[]).filter(q=>q&&q.status==='pending'&&q.sourceId==='telegram-konarsandal'&&q.manualReviewRequired);
    if(batch.length){
      for(const q of batch){
        q.manualReviewRequired=false;
        q.telegramBatchApproved=true;
        q.forceCleanAutoCover=true;
        q.reviewApprovedAt=now();
        q.updatedAt=now();
      }
      m.telegramCurrentBatchReleaseVersion=1;
      m.lastRunAt=null;
      m.lastRunResult=null;
    }
  }
  if(Number(m.latestOnlyPolicyVersion||0)<1){
    m.settings.maxAgeHours=6;
    const baselineAt=m.lastRunAt||now();
    for(const s of m.sources||[]){
      s.latestSeenPublishedAt=s.lastCheckedAt||baselineAt;
    }
    for(const q of m.queue||[]){
      if(q.status!=='pending')continue;
      q.status='rejected';
      q.rejectionReason='pre-latest-only-backlog';
      q.updatedAt=now();
    }
    m.lastRunAt=null;
    m.lastRunResult=null;
    m.latestOnlyPolicyVersion=1;
  }
  if(Number(m.nonNewsPolicyVersion||0)<2){
    const badArticleIds=new Set((db.articles||[])
      .filter(a=>a&&a.imported===true&&blockedMonitoredContentReason(a))
      .map(a=>a.id));
    if(badArticleIds.size){
      db.articles=(db.articles||[]).filter(a=>!badArticleIds.has(a.id));
    }
    for(const q of m.queue||[]){
      if(!q)continue;
      const reason=blockedMonitoredContentReason(q);
      if(!reason)continue;
      q.status='rejected';
      q.rejectionReason=reason;
      q.articleId=null;
      q.publishedByMonitorAt=null;
      q.updatedAt=now();
    }
    m.nonNewsPolicyVersion=2;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.nonNewsPolicyVersion||0)<3){
    let quarantined=0;
    for(const article of db.articles||[]){
      if(!article||article.status!=='published')continue;
      const reason=blockedMonitoredContentReason(article);
      if(reason!=='obituary'&&reason!=='advertisement')continue;
      article.status='draft';
      article.moderationStatus='rejected';
      article.moderationReason=reason;
      article.moderationNote='از انتشار عمومی و توزیع خودکار به‌دلیل سیاست منع آگهی و اطلاعیه‌های ترحیم خارج شد.';
      article.moderatedAt=now();
      article.blockedByPolicyVersion=3;
      article.updatedAt=now();
      quarantined++;
    }
    for(const q of m.queue||[]){
      if(!q)continue;
      const reason=blockedMonitoredContentReason(q);
      if(reason!=='obituary'&&reason!=='advertisement')continue;
      q.status='rejected';
      q.rejectionReason=reason;
      q.articleId=null;
      q.publishedByMonitorAt=null;
      q.updatedAt=now();
    }
    m.nonNewsPolicyQuarantinedCount=quarantined;
    m.nonNewsPolicyCleanupAt=now();
    m.nonNewsPolicyVersion=3;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  // Re-check previously ingested records whenever the hard exclusion policy
  // changes. Quarantine rather than delete to preserve editorial audit trails.
  if(Number(m.nonNewsPolicyVersion||0)<4){
    let quarantined=0;
    const blocked=new Set(['obituary','advertisement','non-news-message']);
    for(const article of db.articles||[]){
      if(!article||article.status!=='published')continue;
      const reason=blockedMonitoredContentReason(article);
      if(!blocked.has(reason))continue;
      article.status='draft';
      article.moderationStatus='rejected';
      article.moderationReason=reason;
      article.moderationNote='از انتشار عمومی به دلیل سیاست منع محتوای غیرخبری و اطلاعیه‌های ترحیم خارج شد.';
      article.moderatedAt=now();
      article.blockedByPolicyVersion=4;
      article.updatedAt=now();
      quarantined++;
    }
    for(const candidate of m.queue||[]){
      if(!candidate)continue;
      const reason=blockedMonitoredContentReason(candidate);
      if(!blocked.has(reason))continue;
      redactForbiddenQueueItem(candidate,reason);
    }
    m.nonNewsPolicyQuarantinedCount=Number(m.nonNewsPolicyQuarantinedCount||0)+quarantined;
    m.nonNewsPolicyCleanupAt=now();
    m.nonNewsPolicyVersion=4;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.nonNewsPolicyVersion||0)<6){
    const targetVersion=Number(m.nonNewsPolicyVersion||0)<5?5:6;
    let quarantined=0;
    const blocked=new Set(['obituary','advertisement','non-news-message','non-news-poetry']);
    for(const article of db.articles||[]){
      if(!article||!['published','scheduled'].includes(article.status))continue;
      const reason=blockedMonitoredContentReason(article);
      if(!blocked.has(reason))continue;
      article.status='draft';
      article.moderationStatus='rejected';
      article.moderationReason=reason;
      article.moderationNote='از انتشار عمومی به دلیل سیاست منع تبلیغات، اطلاعیه‌های فوت و تشییع و محتوای غیرخبری خارج شد.';
      article.moderatedAt=now();
      article.blockedByPolicyVersion=targetVersion;
      article.updatedAt=now();
      quarantined++;
    }
    for(const candidate of m.queue||[]){
      if(!candidate)continue;
      const reason=blockedMonitoredContentReason(candidate);
      if(!blocked.has(reason))continue;
      redactForbiddenQueueItem(candidate,reason);
    }
    m.nonNewsPolicyQuarantinedCount=Number(m.nonNewsPolicyQuarantinedCount||0)+quarantined;
    m.nonNewsPolicyCleanupAt=now();
    m.nonNewsPolicyVersion=6;
    m.lastRunAt=null;
    m.lastRunResult=null;
  }
  if(Number(m.regionalFocusVersion||0)<6){
    for(const a of db.articles||[]){
      if(!a)continue;
      const clean=sourceFreeImported(a);
      if(clean&&clean!==a){
        Object.assign(a,{title:clean.title,lead:clean.lead,leadEn:clean.leadEn,body:clean.body,bodyEn:clean.bodyEn,bodyHtml:clean.bodyHtml,author:clean.author});
      }
      if(!['published','scheduled'].includes(a.status))continue;
      if(isForeignNonLocalStory(a)||blockedMonitoredContentReason(a)){
        a.status='draft';
        a.moderationStatus='rejected';
        a.moderationReason=isForeignNonLocalStory(a)?'foreign-non-local':(blockedMonitoredContentReason(a)||'policy-filter');
        a.updatedAt=now();
      }else if(a.categoryId!=='short-news'&&a.categoryId!=='opinion'&&a.categoryId!=='video'){
        const inferred=store.inferEditorialCategory?store.inferEditorialCategory(a):'';
        if(inferred&&inferred!==a.categoryId){a.categoryId=inferred;a.updatedAt=now();}
      }
    }
    for(const q of m.queue||[]){
      if(!q)continue;
      const blockReason=q.status==='rejected'?(q.rejectionReason||'rejected'):(isForeignNonLocalStory(q)?'foreign-non-local':blockedMonitoredContentReason(q));
      if(blockReason){redactForbiddenQueueItem(q,blockReason);}
    }
    for(const s of m.sources||[]){
      if(s&&(s.id==='mehr-world'||s.id==='mehr-politics'))s.enabled=false;
    }
    m.regionalFocusVersion=6;
  }
  // Reapply the expanded hard-news policy once to existing records, including
  // manually published legacy content. Keep rejected articles as non-public
  // audit records and redact the queue; do not delete legitimate news.
  if(Number(m.devotionalCleanupVersion||0)<1){
    const hard=new Set(['obituary','advertisement','non-news-message','non-news-poetry']);
    let quarantined=0;
    for(const a of db.articles||[]){
      if(!a||!['published','scheduled'].includes(a.status))continue;
      const reason=blockedMonitoredContentReason(a);
      const blocked=hard.has(reason)?reason:isForeignNonLocalStory(a)?'foreign-non-local':'';
      if(!blocked)continue;
      a.status='draft';a.moderationStatus='rejected';a.moderationReason=blocked;
      a.blockedByPolicyVersion=7;a.moderatedAt=now();a.updatedAt=now();
      quarantined++;
    }
    for(const q of m.queue||[]){
      if(!q||q.redacted)continue;
      const reason=blockedMonitoredContentReason(q);
      const blocked=hard.has(reason)?reason:isForeignNonLocalStory(q)?'foreign-non-local':'';
      if(blocked)redactForbiddenQueueItem(q,blocked);
    }
    m.nonNewsPolicyQuarantinedCount=Number(m.nonNewsPolicyQuarantinedCount||0)+quarantined;
    m.devotionalCleanupVersion=1;
  }
  if(!m.regionalCadenceVersion){
    m.settings.intervalMinutes=3;
    m.regionalCadenceVersion=1;
  }
  m.settings.maxPerHour=boundedInt(m.settings.maxPerHour,1,2,2);
  m.lastRunAt=m.lastRunAt||null;m.lastSuccessAt=m.lastSuccessAt||null;m.lastRunResult=m.lastRunResult||null;
  return m;
}
function log(m,type,message,meta={}){m.logs.unshift({id:id(),at:now(),type,message,...meta});m.logs=m.logs.slice(0,100);}
function boundedInt(v,min,max,fallback){const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;}
function freshness(publishedAt,maxAgeHours=6){
  if(!publishedAt)return null;
  const t=Date.parse(String(publishedAt));
  if(!Number.isFinite(t))return null;
  const age=Date.now()-t;
  if(age < -5*60*1000)return false;
  return age <= boundedInt(maxAgeHours,1,336,6)*60*60*1000;
}
function normalizeText(v=''){return String(v||'').replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/\u0640/g,'').replace(/[\u200c\u200f\u200e\ufeff]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();}
function hasKeyword(text,keyword){
  const hay=normalizeText(text),needle=normalizeText(keyword);
  if(!hay||!needle)return false;
  const isWordChar=ch=>Boolean(ch)&&/[\u0600-\u06ffa-z0-9]/i.test(ch);
  let index=hay.indexOf(needle);
  while(index>=0){
    const before=index>0?hay[index-1]:'';
    const after=hay[index+needle.length]||'';
    if(!isWordChar(before)&&!isWordChar(after))return true;
    index=hay.indexOf(needle,index+1);
  }
  return false;
}
function htmlDecode(v=''){
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return String(v||'').replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#([0-9]+);/g,(_,n)=>String.fromCodePoint(parseInt(n,10))).replace(/&([a-z]+);/gi,(m,n)=>Object.prototype.hasOwnProperty.call(named,n.toLowerCase())?named[n.toLowerCase()]:m);
}
function stripTags(v=''){return htmlDecode(String(v||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();}
function canonicalUrl(raw,base){
  try{
    const u=new URL(raw,base);if(!/^https?:$/.test(u.protocol))return '';
    u.hash='';['utm_source','utm_medium','utm_campaign','utm_term','utm_content','ref','source'].forEach(k=>u.searchParams.delete(k));
    [...u.searchParams.keys()].forEach(k=>{if(/^utm_/i.test(k))u.searchParams.delete(k);});
    u.pathname=u.pathname.replace(/\/{2,}/g,'/').replace(/\/$/,'')||'/';return u.toString();
  }catch{return '';}
}
function absUrl(raw,base){try{const u=new URL(htmlDecode(raw),base);return /^https?:$/.test(u.protocol)?u.toString():'';}catch{return '';}}
function meta(html,key){
  const escaped=String(key).replace(/[.*+?^$()|[\]\\{}]/g,'\\$&');
  const p1=new RegExp('<meta[^>]+(?:property|name)=["\\\']'+escaped+'["\\\'][^>]+content=["\\\']([^"\\\']+)["\\\'][^>]*>','i');
  const p2=new RegExp('<meta[^>]+content=["\\\']([^"\\\']+)["\\\'][^>]+(?:property|name)=["\\\']'+escaped+'["\\\'][^>]*>','i');
  const m=html.match(p1)||html.match(p2);return m?htmlDecode(m[1]):'';
}
function firstTag(html,tag){const m=String(html||'').match(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]*?)<\\/'+tag+'>','i'));return m?stripTags(m[1]):'';}
function xmlValue(block,tag){const m=String(block||'').match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i'));return m?htmlDecode(m[1].replace(/^<!\[CDATA\[|\]\]>$/g,'').trim()):'';}
function parseFeed(xml,base){
  const rows=[],blocks=String(xml||'').match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)||[];
  for(const block of blocks.slice(0,40)){
    const title=stripTags(xmlValue(block,'title'));let link=xmlValue(block,'link');
    if(!link){const lm=block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);if(lm)link=lm[1];}
    const url=canonicalUrl(link,base);if(!title||!url)continue;
    rows.push({title,url,description:stripTags(xmlValue(block,'description')||xmlValue(block,'summary')||xmlValue(block,'content')),publishedAt:xmlValue(block,'pubDate')||xmlValue(block,'published')||xmlValue(block,'updated')||''});
  }
  return rows;
}
function articleish(url){
  try{
    const p=new URL(url).pathname.toLowerCase();
    if(/\/(tag|tags|category|categories|service|archive|search|photo)\/?/.test(p))return false;
    return /\/news\//.test(p)||/\/fa\/news\//.test(p)||/\/(?:\d{5,})(?:\/|$)/.test(p)||p.split('/').filter(Boolean).length>=2;
  }catch{return false;}
}
function parseListHtml(html,base){
  const host=u=>{try{return new URL(u).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}};
  const baseHost=host(base),knownNewsHost=/^(?:mehrnews\.com|yjc\.ir|isna\.ir|irna\.ir|tasnimnews\.com)$/.test(baseHost);
  const out=[],seen=new Set(),re=/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;let m;
  while((m=re.exec(String(html||'')))&&out.length<80){
    const title=stripTags(m[2]);if(title.length<18||title.length>280)continue;
    if(/^(خانه|صفحه اصلی|بیشتر|ادامه|ورود|ثبت نام|آرشیو|جستجو|rss)$/i.test(title))continue;
    const url=canonicalUrl(htmlDecode(m[1]),base);if(!url||seen.has(url)||!articleish(url)||host(url)!==baseHost)continue;
    if(knownNewsHost&&!/\/news\/|\/(?:\d{5,})(?:\/|$)/i.test(new URL(url).pathname))continue;
    if(blockedMonitoredContentReason({title}))continue;
    seen.add(url);out.push({title,url,description:'',publishedAt:''});
  }
  return out;
}
function telegramPlainText(fragment=''){
  return htmlDecode(String(fragment||'')
    .replace(/<br\s*\/?\s*>/gi,'\n')
    .replace(/<[^>]+>/g,' '))
    .replace(/[ \t]+/g,' ')
    .replace(/\n\s+/g,'\n')
    .replace(/\s+\n/g,'\n')
    .trim();
}
function blockedMonitoredContentReason(c={}){
  // Content policy (obituary / advertorial / non-news filters) lives in
  // lib/content-policy.js so the monitor and admin previews share one source of truth.
  return sharedBlockedReason(c);
}
function candidateQualityReason(c={}){
  const cleaned=sourceFreeImported({...c,imported:true});
  const title=cleanImportedTypography(cleaned.title||c.title||'');
  const body=cleanImportedTypography([cleaned.lead,cleaned.body].filter(Boolean).join(' '));
  if(title.length<12)return 'weak-title';
  if(title.length>160)return 'overlong-title';
  if(body.length<70)return 'weak-body';
  if(/(?:از\s+قاب\s+دوربین|پخش\s+مستقیم.*(?:دوربین|کانال|لایو|اینستاگرام))/u.test(title+' '+body))return 'channel-promo-livestream';
  const cta=/(?:مشاهده|کلیک|عضویت|وارد\s+شوید|بزنید|بپیوندید|ثبت\s*نام|پخش\s+زنده|لینک\s+(?:زیر|بیو)|دایرکت|فرصت\s+طلایی)/u;
  const channel=/(?:👇|👉|عضویت\s+در\s+کانال|کانال\s+ما|پیج\s+ما|صفحه\s+ما|لینک\s+کانال)/u;
  if(cta.test(title+' '+body)&&channel.test(title+' '+body))return 'cta-or-promotional';
  if(/^[#@]/u.test(title)||/https?:\/\//i.test(title))return 'channel-debris';
  return '';
}
function telegramLooksLikeAd(text=''){
  const t=normalizeText(text);
  if(!t)return true;
  if(/#(?:اجاره|استخدام|تبلیغ|فروش)/.test(t))return true;
  const commercial=/فروشگاه|تخفیف|نمایندگی|استخدام|دعوت به همکاری|اجاره|کلینیک|درمانگاه|دکتر|پزشک|متخصص|مطب|کلوچه\s*سرای|شیرینی\s*سرا|قنادی|ثبت نام|افتتاحیه فروشگاه|رزرو نوبت|شماره تماس|تماس:|آدرس:|طعم اصیل|بهترین قیمت/.test(t);
  const phone=/(?:^|\D)(?:0?9\d{9}|0\d{9,10})(?:\D|$)/.test(t);
  return commercial&&phone;
}
function telegramTitle(text=''){
  const lines=String(text||'').split(/\n+/).map(x=>x.replace(/^[@#][^ ]+\s*/,'').trim()).filter(Boolean);
  let first=lines.find(x=>x.length>=18)||lines[0]||'';
  first=first.replace(/^[@\w.]+\s*$/,'').replace(/^[⭕️🔻🔺♦️▪️◾️🔹️]+\s*/u,'').trim();
  const sentence=first.split(/(?<=[؟.!])\s+/)[0]||first;
  return sentence.slice(0,220).trim();
}
function telegramChannelHandle(base=''){
  try{
    const parts=new URL(base).pathname.split('/').filter(Boolean);
    return (parts[0]==='s'?(parts[1]||''):(parts[0]||'')).replace(/[^a-z0-9_]/gi,'');
  }catch{return '';}
}
function parseTelegramPage(html,base){
  const out=[],seen=new Set(),src=String(html||''),handle=telegramChannelHandle(base);
  const handlePattern=handle?new RegExp('(^|\\s)@'+handle+'\\b','gi'):null;
  const re=/<div\b[^>]*class=["'][^"']*tgme_widget_message[^"']*["'][^>]*data-post=["']([^"']+)["'][^>]*>([\s\S]*?)(?=<div\b[^>]*class=["'][^"']*tgme_widget_message[^"']*["'][^>]*data-post=|$)/gi;
  let m;
  while((m=re.exec(src))&&out.length<40){
    const post=String(m[1]||'').trim(),block=m[2]||'';
    if(!post||seen.has(post))continue;
    const textMatch=block.match(/<div\b[^>]*class=["'][^"']*tgme_widget_message_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    let message=telegramPlainText(textMatch&&textMatch[1]||'');
    if(handlePattern)message=message.replace(handlePattern,' ');
    message=message
      .replace(/(^|\s)(?:🆔\s*)?@[A-Za-z0-9_]{3,}\b/g,'$1')
      .replace(/\b(?:https?:\/\/)?(?:t|telegram)\.me\/[^\s]+/gi,' ')
      .replace(/[🆔📌]+\s*/gu,' ');
    const body=message
      .replace(/[ \t]{2,}/g,' ')
      .replace(/\n[ \t]+/g,'\n')
      .replace(/[ \t]+\n/g,'\n')
      .replace(/\n{3,}/g,'\n\n')
      .trim();
    const title=telegramTitle(message);
    if(body.length<35||telegramLooksLikeAd(body)||blockedMonitoredContentReason({title,body}))continue;
    if(!title||title.length<12)continue;
    const tm=block.match(/<time\b[^>]*datetime=["']([^"']+)["']/i);
    const pm=block.match(/background-image\s*:\s*url\((?:&quot;|['"])?([^)'" ]+)(?:&quot;|['"])?\)/i);
    const vm=block.match(/<video\b[^>]*src=["']([^"']+)["']/i)||block.match(/<source\b[^>]*src=["']([^"']+)["'][^>]*type=["']video\//i);
    const link='https://t.me/'+post.replace(/^\/+|\/+$/g,'');
    const url=canonicalUrl(link,base)||link;
    seen.add(post);
    out.push({title,url,description:body,body,publishedAt:tm?htmlDecode(tm[1]):'',imageUrl:pm?htmlDecode(pm[1]):'',videoUrl:vm?htmlDecode(vm[1]):'',telegram:true});
  }
  return out;
}
function jsonLdArticle(html){
  const scripts=String(html||'').match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi)||[],stack=[];
  for(const s of scripts){
    const raw=s.replace(/^[\s\S]*?>/,'').replace(/<\/script>[\s\S]*$/i,'').trim();
    try{const parsed=JSON.parse(raw);stack.push(...(Array.isArray(parsed)?parsed:[parsed]));}catch{}
  }
  while(stack.length){
    const x=stack.shift();if(!x||typeof x!=='object')continue;if(Array.isArray(x['@graph']))stack.push(...x['@graph']);
    const type=Array.isArray(x['@type'])?x['@type'].join(' '):String(x['@type']||'');
    if(/NewsArticle|Article|ReportageNewsArticle/i.test(type))return x;
  }
  return {};
}
function paragraphsFromHtml(fragment){
  const paras=[],re=/<(?:p|li|blockquote)\b[^>]*>([\s\S]*?)<\/(?:p|li|blockquote)>/gi;let m;
  while((m=re.exec(String(fragment||'')))&&paras.length<120){const t=stripTags(m[1]);if(t.length>=20&&!/^(تبلیغات|انتهای پیام|لینک کوتاه)/.test(t))paras.push(t);}
  return [...new Set(paras)];
}
function escHtml(v=''){return String(v).replace(/[&<>"']/g,ch=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));}
function toBodyHtml(paras){return paras.filter(Boolean).map(p=>'<p>'+escHtml(p)+'</p>').join('');}
function imageFromLd(ld,base){const x=ld&&ld.image,raw=typeof x==='string'?x:Array.isArray(x)?(typeof x[0]==='string'?x[0]:x[0]&&x[0].url):x&&x.url;return absUrl(raw||'',base);}
function extractArticle(html,url,seed={}){
  const ld=jsonLdArticle(html);
  const cm=String(html).match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i);
  const canonical=canonicalUrl((cm&&cm[1])||url,url);
  const title=stripTags(ld.headline||meta(html,'og:title')||firstTag(html,'h1')||seed.title||'').slice(0,260);
  const lead=stripTags(ld.description||meta(html,'description')||meta(html,'og:description')||seed.description||'').slice(0,1600);
  let paras=[];
  if(ld.articleBody)paras=String(ld.articleBody).split(/\n{1,}|(?<=[.!؟])\s+(?=[\u0600-\u06FF])/).map(x=>String(x).trim()).filter(x=>x.length>=20);
  if(paras.join(' ').length<250){
    const am=String(html).match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    const bm=String(html).match(/<(?:div|section)\b[^>]*(?:class|id)=["'][^"']*(?:article-body|articleBody|news-body|story-body|content-body|item-text|news-text)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section)>/i);
    const p=paragraphsFromHtml((am&&am[1])||(bm&&bm[1])||html);if(p.join(' ').length>paras.join(' ').length)paras=p;
  }
  paras=[...new Set(paras.map(x=>String(x).replace(/\s+/g,' ').trim()).filter(Boolean))];
  if(paras.join(' ').length<100&&seed.description)paras=[seed.description];
  const vm=String(html).match(/<video\b[^>]*src=["']([^"']+)["']/i),sm=String(html).match(/<source\b[^>]*src=["']([^"']+)["'][^>]*type=["']video\//i);
  const image=absUrl(meta(html,'og:image')||meta(html,'twitter:image')||imageFromLd(ld,url),url);
  const video=absUrl(meta(html,'og:video:secure_url')||meta(html,'og:video')||meta(html,'twitter:player:stream')||(vm&&vm[1])||(sm&&sm[1])||'',url);
  // Prefer explicit article publication metadata, never dateModified or the crawl time.
  const publicationTag=String(html).match(/<(?:meta|time)\b[^>]*itemprop=["']datePublished["'][^>]*(?:content|datetime)=["']([^"']+)["']/i)||String(html).match(/<(?:meta|time)\b[^>]*(?:content|datetime)=["']([^"']+)["'][^>]*itemprop=["']datePublished["']/i);
  const publishedAt=ld.datePublished||meta(html,'article:published_time')||meta(html,'parsely-pub-date')||meta(html,'datePublished')||meta(html,'publishdate')||(publicationTag&&htmlDecode(publicationTag[1]))||seed.publishedAt||'';
  const author=typeof ld.author==='string'?ld.author:Array.isArray(ld.author)?(ld.author[0]&&ld.author[0].name||''):(ld.author&&ld.author.name)||'';
  return {title,lead,bodyHtml:toBodyHtml(paras),body:paras.join('\n\n'),imageUrl:image,videoUrl:video,publishedAt,author:stripTags(author),url:canonical};
}
function tokens(v=''){return new Set(normalizeText(v).replace(/[^\u0600-\u06ffa-z0-9 ]/g,' ').split(/\s+/).filter(x=>x.length>2));}
// Reuse headline tokens only during a scan. Never retain story bodies.
let scanTitles=null;
function headlineTokens(title){
  if(!scanTitles)return tokens(title);
  if(!scanTitles.has(title))scanTitles.set(title,tokens(title));
  return scanTitles.get(title);
}
function titleSimilarity(a,b){const A=headlineTokens(a),B=headlineTokens(b);if(!A.size||!B.size)return 0;let n=0;for(const x of A)if(B.has(x))n++;return n/(A.size+B.size-n);}
function comparisonText(v=''){
  return normalizeText(stripTags(String(v||'')))
    .replace(/[يى]/g,'ی')
    .replace(/ك/g,'ک')
    .replace(/[^\u0600-\u06ffa-z0-9 ]/g,' ')
    .replace(/\s+/g,' ')
    .trim();
}
function candidateText(c={}){
  const body=String(c.body||stripTags(c.bodyHtml||'')||'');
  return comparisonText((c.lead||'')+' '+body.slice(0,2200));
}
function textContainmentSimilarity(a,b){
  const A=candidateText(a),B=candidateText(b);
  if(!A||!B)return 0;
  const short=A.length<=B.length?A:B,long=A.length<=B.length?B:A;
  if(short.length>=100&&long.includes(short))return 1;
  const SA=tokens(A),SB=tokens(B);
  if(!SA.size||!SB.size)return 0;
  const small=SA.size<=SB.size?SA:SB,big=SA.size<=SB.size?SB:SA;
  let shared=0;for(const x of small)if(big.has(x))shared++;
  return shared/Math.max(1,small.size);
}
function closeInTime(a,b,maxHours=72){
  const ta=Date.parse(a.sourcePublishedAt||a.publishedAt||a.createdAt||'')||0;
  const tb=Date.parse(b.sourcePublishedAt||b.publishedAt||b.createdAt||'')||0;
  if(!ta||!tb)return true;
  return Math.abs(ta-tb)<=maxHours*60*60*1000;
}
function sameEventDuplicate(a,b){
  if(!a||!b)return false;
  if(titleSimilarity(a.title,b.title)>=0.9)return true;
  if(!closeInTime(a,b))return false;
  const locA=String(a.location||''),locB=String(b.location||'');
  if(locA&&locB&&locA!==locB)return false;
  const catA=String(a.categoryId||''),catB=String(b.categoryId||'');
  if(catA&&catB&&catA!==catB)return false;
  const containment=textContainmentSimilarity(a,b);
  if(containment>=0.94)return true;
  const ts=titleSimilarity(normalizeIntakeTitle(a.title),normalizeIntakeTitle(b.title));
  if(ts>=0.48&&containment>=0.78)return true;
  // Stricter same-event detection: a reworded headline about the same event within 72 hours.
  if(ts>=0.4&&containment>=0.6)return true;
  const shared=sharedNumbers(a,b);
  return shared>=2&&ts>=0.3;
}
function normalizeIntakeTitle(t=''){return intake.normalizeCandidateHeadline(String(t||''));}
function numbersOf(c={}){
  const t=String((c.title||'')+' '+(c.lead||'')).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return new Set((t.match(/\d+(?:[.\/]\d+)?/g)||[]));
}
function sharedNumbers(a,b){const A=numbersOf(a),B=numbersOf(b);let n=0;for(const x of A)if(B.has(x))n++;return n;}
function fingerprint(title,body){return crypto.createHash('sha256').update(normalizeText(title)+'|'+normalizeText(body).slice(0,7000)).digest('hex');}
function keywords(m){return String(m.settings.keywords||'').split(/[,،\n]+/).map(x=>normalizeText(x)).filter(Boolean);}
function relevant(m,source,c){
  if(isForeignNonLocalStory(c))return false;
  if(source.scope==='jiroft'||source.scope==='local'||source.scope==='country'||source.scope==='world')return true;
  // Stricter (2026-12-29): provincial and national feeds must name the region in the title or lead.
  const text=normalizeText((c.title||'')+' '+(c.lead||''));
  return keywords(m).some(k=>hasKeyword(text,k));
}
function tierForSource(source={}){
  if(source.scope==='world')return 'world';
  if(source.scope==='country')return 'country';
  return 'local';
}
function topicForSource(source={}){
  if(source.topic)return source.topic;
  if(source.scope==='world')return 'world';
  if(source.scope==='country')return 'general';
  return 'local';
}
function desiredMix(limit){
  const total=boundedInt(limit,1,30,4);
  if(total===1)return {local:1,country:0,world:0};
  if(total===2)return {local:2,country:0,world:0};
  if(total===3)return {local:2,country:1,world:0};
  return {local:Math.max(2,total-2),country:1,world:1};
}
function perSourceDetailBudget(sources,total=24){
  const networkSources=(sources||[]).filter(s=>s&&s.type!=='telegram').length;
  return Math.max(1,Math.floor(boundedInt(total,1,100,24)/Math.max(1,networkSources)));
}
function cadenceMinutes(source,settings){
  if(source.scope==='world')return 30;
  if(source.scope==='country')return 15;
  if(source.scope==='kerman'||source.scope==='national')return 5;
  return boundedInt(settings.intervalMinutes,3,1440,3);
}
function dueSources(m,time){
  const minute=Math.floor(time/60000);
  return m.sources.filter(s=>{
    if(!s?.enabled)return false;
    const last=Date.parse(s.lastCheckedAt||'');
    const minutes=s.retryPending?1:cadenceMinutes(s,m.settings);
    return !Number.isFinite(last)||minute-Math.floor(last/60000)>=minutes;
  }).sort((a,b)=>cadenceMinutes(a,m.settings)-cadenceMinutes(b,m.settings));
}
// Keep a single queue delivery bounded. Older deadlines win over retries.
function scheduledBatch(m,time){
  const deadline=s=>(Date.parse(s.lastCheckedAt||'')||0)+cadenceMinutes(s,m.settings)*60000;
  return dueSources(m,time).sort((a,b)=>deadline(a)-deadline(b)).slice(0,4);
}
async function scanPool(sources,scan){
  const pending=sources.values();
  await Promise.all(Array.from({length:Math.min(4,sources.length)},async()=>{
    for(const source of pending)await scan(source);
  }));
}
function urgentLocal(item){
  const title=String(item.title||'');
  return /فوری|هشدار قرمز|بحران|انسداد|زلزله|سیلاب/.test(title)&&
    /جنوب کرمان|جیرفت|ساردو|کهنوج|عنبرآباد|فاریاب|رودبار جنوب|منوجان|قلعه.گنج|جازموریان|دلفارد|جبالبارز/.test(title+' '+(item.lead||''));
}
function sourcesForRun(m){
  const enabled=(m.sources||[]).filter(x=>x&&x.enabled);
  const local=enabled.filter(x=>x.scope!=='country'&&x.scope!=='world');
  const countries=enabled.filter(x=>x.scope==='country').sort((a,b)=>{
    const order={politics:0,social:1,technology:2,general:3};
    return (order[a.topic]??9)-(order[b.topic]??9);
  });
  const worlds=enabled.filter(x=>x.scope==='world');
  const out=[...local];
  if(countries.length){
    const idx=boundedInt(m.sourceCycleCursor,0,100,0)%countries.length;
    out.push(countries[idx]);
    m.sourceCycleCursor=(idx+1)%countries.length;
  }
  if(worlds.length)out.push(worlds[0]);
  return out;
}
function publishedMixLastHour(db){
  const cutoff=Date.now()-60*60*1000,out={local:0,country:0,world:0,total:0};
  for(const a of db.articles||[]){
    if(!a?.imported)continue;
    if(new Date(a.publishedAt||a.createdAt||0).getTime()<cutoff)continue;
    const tier=['local','country','world'].includes(a.monitorTier)?a.monitorTier:'local';
    out[tier]++;out.total++;
  }
  return out;
}
function candidateTier(m,c){
  const source=sourceById(m,c.sourceId)||{};
  return c.monitorTier||tierForSource(source);
}
function candidateTopic(m,c){
  const source=sourceById(m,c.sourceId)||{};
  return c.monitorTopic||topicForSource(source);
}
function pickCountryBalanced(m,pending,used){
  const topics=['politics','social','technology'];
  for(let offset=0;offset<topics.length;offset++){
    const topic=topics[(boundedInt(m.mixCursor,0,2,0)+offset)%topics.length];
    const item=pending.find(x=>!used.has(x.id)&&candidateTier(m,x)==='country'&&candidateTopic(m,x)===topic);
    if(item){
      m.mixCursor=(topics.indexOf(topic)+1)%topics.length;
      return item;
    }
  }
  return pending.find(x=>!used.has(x.id)&&candidateTier(m,x)==='country')||null;
}
function manualReviewRequiredForSource(source={}){
  return source.type==='telegram'&&source.manualReviewRequired===true;
}
function isTelegramCandidate(m,c){
  const source=sourceById(m,c?.sourceId)||{};
  return source.type==='telegram';
}
function telegramPublishedRecently(db,m,minutes=15){
  const cutoff=Date.now()-Math.max(1,Number(minutes||15))*60*1000;
  const telegramIds=new Set((m.sources||[]).filter(s=>s&&s.type==='telegram').map(s=>s.id));
  return (db.articles||[]).some(a=>a&&a.imported&&telegramIds.has(a.sourceId)&&(Date.parse(a.publishedAt||a.createdAt||'')||0)>=cutoff);
}
function intakeThresholds(settings={}){
  return {auto:boundedInt(settings.autoPublishMinConfidence,50,100,intake.DEFAULT_THRESHOLDS.auto),review:boundedInt(settings.reviewMinConfidence,0,90,intake.DEFAULT_THRESHOLDS.review)};
}
// Confidence-gated intake decision for one candidate: 'reject' | 'review' | 'auto'.
function assessIntake(c,source={},settings={}){
  const quality=candidateQualityReason(c);
  const hard=blockedMonitoredContentReason(c)||quality||(isForeignNonLocalStory(c)?'foreign-non-local':'');
  return intake.assessCandidate(c,source||{},{hard,thresholds:intakeThresholds(settings)});
}
function autoPublishableCandidate(c,maxAgeHours=6,source={},settings={}){
  if(!c||c.status!=='pending'||c.manualReviewRequired)return false;
  // An unknown or expired publication timestamp cannot justify unattended publication.
  if(freshness(c.publishedAt,maxAgeHours)!==true)return false;
  if(blockedMonitoredContentReason(c)||candidateQualityReason(c)||isForeignNonLocalStory(c))return false;
  // Only high-confidence items publish unattended; borderline ones wait in the editor queue.
  return assessIntake(c,source,settings).decision==='auto';
}
function selectFreshPublishIds(db,m,limit){
  const safeQueue=(m.queue||[]).filter(c=>autoPublishableCandidate(c,m.settings?.maxAgeHours,sourceById(m,c.sourceId)||{},m.settings)&&!manualReviewRequiredForSource(sourceById(m,c.sourceId)||{})&&sourceById(m,c.sourceId)?.enabled!==false);
  return selectPublishIds(db,{...m,queue:safeQueue},limit);
}
function selectPublishIds(db,m,limit){
  const max=Math.min(2,boundedInt(limit,0,30,0));
  if(!max)return [];
  const pending=m.queue.filter(x=>x.status==='pending'&&!x.manualReviewRequired).slice().sort((a,b)=>{
    const ta=Date.parse(a.publishedAt||a.createdAt||0)||0,tb=Date.parse(b.publishedAt||b.createdAt||0)||0;
    return Number(urgentLocal(b))-Number(urgentLocal(a))||tb-ta;
  });
  const telegram=pending.find(x=>isTelegramCandidate(m,x));
  if(pending.length&&urgentLocal(pending[0])&&!isTelegramCandidate(m,pending[0]))return [pending[0].id];
  if(telegram&&!telegramPublishedRecently(db,m,15))return [telegram.id];
  const nonTelegram=pending.filter(x=>!isTelegramCandidate(m,x));
  const counts=publishedMixLastHour(db),target=desiredMix(boundedInt(m.settings.maxPerHour,1,30,4));
  const used=new Set(),picked=[];
  const take=item=>{if(item&&!used.has(item.id)&&picked.length<max){used.add(item.id);picked.push(item.id);return true;}return false;};
  const localNeed=Math.max(0,target.local-counts.local);
  const countryNeed=Math.max(0,target.country-counts.country);
  const worldNeed=Math.max(0,target.world-counts.world);
  for(let i=0;i<localNeed&&picked.length<max;i++)take(nonTelegram.find(x=>!used.has(x.id)&&candidateTier(m,x)==='local'));
  for(let i=0;i<countryNeed&&picked.length<max;i++)take(pickCountryBalanced(m,nonTelegram,used));
  for(let i=0;i<worldNeed&&picked.length<max;i++)take(nonTelegram.find(x=>!used.has(x.id)&&candidateTier(m,x)==='world'));
  while(picked.length<max){
    const item=nonTelegram.find(x=>!used.has(x.id)&&candidateTier(m,x)==='local')
      ||pickCountryBalanced(m,nonTelegram,used)
      ||nonTelegram.find(x=>!used.has(x.id)&&candidateTier(m,x)==='world');
    if(!take(item))break;
  }
  return picked;
}
function categoryFromText(text){
  const t=normalizeText(text).replace(/[يى]/g,'ی').replace(/ك/g,'ک');
  if(!t)return '';
  if(/تصادف|حادثه|واژگونی|سانحه|قتل|سرقت|سارق|آتش|حریق|پلیس راه|انتظامی|دادستان|بازداشت|دستگیری|کشف|انفجار|مصدوم|امداد و نجات|تخلفات حادثه ?ساز|در آستانه فاجعه|تخریب دیواره|وضعیت بسیار خطرناک|تهدید جدی برای جان/.test(t))return 'incidents';
  if(/هواشناسی|آب و هوا|بارندگی|رگبار|سیلاب|هشدار (?:سطح )?(?:زرد|نارنجی|قرمز|جوی)|کاهش دما|افزایش دما|دمای هوا|طوفان|توفان|ریزگرد|گرد و خاک|وزش باد|یخبندان|سرمازدگی|(?<![\u0600-\u06ff])(?:بارش|باران|برف|تگرگ|دما)(?![\u0600-\u06ff])/.test(t))return 'weather';
  if(/فوتبال|فوتسال|والیبال|کشتی|کاراته|کاتا|دوومیدانی|ورزش|تیم ملی|مسابق(?:ه|ات)|لیگ برتر|قهرمان|مدال|بازی ?های آسیایی/.test(t))return 'sports';
  if(/کشاورز|کشاورزی|محصولات کشاورزی|خرما|مرکبات|پیاز|گندم|گلخانه|باغداری|جهاد کشاورزی|آفت|دامداری|دامدار|آب کشاورزی|سردخانه|سورتینگ|برداشت محصول/.test(t))return 'agriculture';
  if(/فرهنگ|فرهنگی|هنر|تئاتر|سینما|نمایشگاه کتاب|موسیقی|ارشاد|جشنواره ملی|میراث فرهنگی|گردشگری|صداوسیما/.test(t))return 'culture';
  if(/مجلس شورای|انتخابات|دولت|وزیر|سیاسی|سیاست|وزارت خارجه|دیپلماسی|رئیس جمهور|رییس جمهور|سخنگوی|ارتش|موشک|حمله نظامی|جنگ|صنعا|ریاض|یمن|اسرائیل|آمریکا|روابط بین الملل|تحولات بین الملل|سازمان ملل/.test(t))return 'city-village';
  if(/راهداری|راه روستایی|راه های روستایی|نهضت آسفالت|بهسازی معابر|آسفالت|راهسازی|جاده|حمل و نقل|زیرساخت|قطعی و افت فشار آب|قطعی آب|آبفای|فرماندار|استاندار|بسیج|نماز جمعه|امام جمعه|حجت الاسلام|آیت الله|شورای اسلامی شهر|شهرداری|شورای شهر|خدمات شهری|بیمارستان|بورس نخبگان|کنکور/.test(t))return 'social';
  if(/ساردوئیه|بحرآسمان|دلفارد/.test(t))return 'sardouiyeh';
  return '';
}
function guessCategory(c){
  const headline=String(c?.title||'')+' '+String(c?.lead||'');
  const headlineCategory=categoryFromText(headline);
  if(headlineCategory)return headlineCategory;
  const body=stripTags(String(c?.body||c?.bodyHtml||'')).slice(0,1800);
  return categoryFromText(body)||'social';
}
function guessLocation(c){
  const t=normalizeText((c.title||'')+' '+(c.lead||'')+' '+String(c.body||'').slice(0,1000));
  const names=['ساردوئیه','جیرفت','عنبرآباد','کهنوج','فاریاب','رودبار جنوب','منوجان','قلعه گنج','جازموریان','رفسنجان','سیرجان','بم','زرند','بافت','بردسیر','ریگان','فهرج','رابر','شهربابک','شهر بابک','کوهبنان','انار','نرماشیر','ارزوئیه','راور','ماهان','شهداد','گلباف','کرمان'];
  return names.find(x=>hasKeyword(t,x))||'استان کرمان';
}
function isDuplicate(db,m,c){
  const u=canonicalUrl(c.url,c.url),fp=c.fingerprint||fingerprint(c.title,c.body);
  for(const a of db.articles||[]){
    if(u&&a.sourceUrl&&canonicalUrl(a.sourceUrl,a.sourceUrl)===u)return {yes:true,reason:'same-url',articleId:a.id};
    if(fp&&a.sourceFingerprint===fp)return {yes:true,reason:'same-fingerprint',articleId:a.id};
    if(sameEventDuplicate(a,c))return {yes:true,reason:'same-event',articleId:a.id};
  }
  for(const q of m.queue||[]){
    if(q.id===c.id)continue;
    if(u&&canonicalUrl(q.url||'',q.url||'')===u)return {yes:true,reason:'queue-url',queueId:q.id};
    if(fp&&q.fingerprint===fp)return {yes:true,reason:'queue-fingerprint',queueId:q.id};
    if(['pending','published'].includes(q.status)&&sameEventDuplicate(q,c))return {yes:true,reason:'queue-event',queueId:q.id};
  }
  return {yes:false};
}
async function fetchBuffer(url,limit,typePrefix){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),16000);
  try{
    const res=await fetch(url,{redirect:'follow',headers:{...BROWSER_HEADERS,'accept':'*/*'},signal:controller.signal});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const type=String(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),len=Number(res.headers.get('content-length')||0);
    if(typePrefix&&!type.startsWith(typePrefix))throw new Error('unexpected-content-type');if(len&&len>limit)throw new Error('media-too-large');
    const buf=Buffer.from(await res.arrayBuffer());if(buf.length>limit)throw new Error('media-too-large');return {data:buf,type};
  }finally{clearTimeout(timer);}
}
const BROWSER_HEADERS={
  'user-agent':'Mozilla/5.0 (Linux; Android 16; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  'accept-language':'fa-IR,fa;q=0.9,en-US;q=0.6,en;q=0.4',
  'cache-control':'no-cache',
  'pragma':'no-cache'
};
async function fetchText(url,limit=3*1024*1024){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
  try{
    const res=await fetch(url,{redirect:'follow',headers:{...BROWSER_HEADERS,'accept':'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,text/xml;q=0.9,*/*;q=0.5'},signal:controller.signal});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const len=Number(res.headers.get('content-length')||0);if(len&&len>limit)throw new Error('document-too-large');
    const buf=Buffer.from(await res.arrayBuffer());if(buf.length>limit)throw new Error('document-too-large');
    return buf.toString('utf8');
  }finally{clearTimeout(timer);}
}
async function discoverVia(source,collect,replay){
  if(replay){
    if(replay.error)throw new Error(replay.error);
    return JSON.parse(JSON.stringify(Array.isArray(replay.seeds)?replay.seeds:[]));
  }
  try{
    const rows=await discover(source);
    if(collect){collect.sourceId=source.id;collect.seeds=JSON.parse(JSON.stringify(rows));}
    return rows;
  }catch(err){
    if(collect){collect.sourceId=source.id;collect.error=String(err.message||err).slice(0,240);}
    throw err;
  }
}
async function discover(source){
  const text=await fetchText(source.url);
  let rows=[];
  if(source.type==='telegram'){
    rows=parseTelegramPage(text,source.url);
  }else if(source.type==='rss'||/^\s*<\?xml|<rss\b|<feed\b/i.test(text)){
    rows=parseFeed(text,source.url);
    if(!rows.length)rows=parseListHtml(text,source.url);
  }else{
    rows=parseListHtml(text,source.url);
  }
  rows=rows.slice(0,40);
  if(!rows.length)throw new Error('no-article-links');
  return rows;
}
async function mediaMeta(c,source={}){
  let imageMeta={image:'',imageWidth:null,imageHeight:null,imageRatio:null,imageOrientation:'landscape',imageAuto:false,autoCoverTheme:null},video={videoUrl:'',videoType:''};
  if(c.imageUrl){
    try{
      const f=await fetchBuffer(c.imageUrl,10*1024*1024,'image/');
      const clean=typeof articleTools.cleanMonitoredImage==='function'
        ? await articleTools.cleanMonitoredImage({file:{data:f.data,type:f.type},sourceUrl:c.imageUrl,sourceId:source.id||c.sourceId})
        : {action:'fallback',method:'smart-cover',reason:'media-cleaner-unavailable',logoDetected:null};
      c.mediaLogoDetected=clean.logoDetected===true?true:clean.logoDetected===false?false:null;
      c.mediaCleanMethod=clean.method||'smart-cover';
      c.mediaCleanVerified=clean.verified===true;
      c.mediaCleanReason=clean.reason||'';
      if(clean.action==='use'&&clean.file?.data?.length){
        imageMeta={...(await articleTools.saveFeaturedImage(clean.file)),imageAuto:false,autoCoverTheme:null};
      }
    }catch(err){
      c.mediaImageError=String(err.message||err);
      c.mediaCleanMethod='smart-cover';
      c.mediaCleanReason='image-clean-failed';
    }
  }
  if(c.videoUrl){
    try{
      const f=await fetchBuffer(c.videoUrl,50*1024*1024,'video/');
      const clean=typeof articleTools.cleanMonitoredVideo==='function'
        ? await articleTools.cleanMonitoredVideo({file:{data:f.data,type:f.type},sourceUrl:c.videoUrl,sourceId:source.id||c.sourceId})
        : {action:'fallback',method:'smart-cover',reason:'video-cleaner-unavailable',logoDetected:null};
      c.videoCleanMethod=clean.method||'smart-cover';
      c.videoCleanReason=clean.reason||'';
      if(clean.action==='use'&&clean.file?.data?.length){
        const saved=articleTools.saveVideo(clean.file);
        video={videoUrl:saved.url,videoType:saved.type};
      }
    }catch(err){
      c.mediaVideoError=String(err.message||err);
      c.videoCleanMethod='smart-cover';
      c.videoCleanReason='video-clean-failed';
    }
  }
  return {...imageMeta,...video};
}
function uniqueSlug(db,raw,currentId){let s=slug(raw),i=2;while((db.articles||[]).some(a=>a.slug===s&&a.id!==currentId))s=slug(raw)+'-'+i++;return s;}
function sourceById(m,sourceId){return m.sources.find(x=>x.id===sourceId);}
function pendingCount(m){return m.queue.filter(x=>x.status==='pending').length;}
function importedLastHour(db){const cutoff=Date.now()-60*60*1000;return (db.articles||[]).filter(a=>a.imported&&new Date(a.publishedAt||a.createdAt||0).getTime()>=cutoff).length;}
async function publishCandidate(candidateId){
  const db=load(),m=ensure(db),c=m.queue.find(x=>x.id===candidateId);
  if(!c||c.status!=='pending')return {ok:false,reason:'not-pending'};
  const blocked=blockedMonitoredContentReason(c)||candidateQualityReason(c)||(isForeignNonLocalStory(c)?'foreign-non-local':'');
  if(blocked){
    redactForbiddenQueueItem(c,blocked);
    log(m,'filtered','محتوای غیرخبری پیش از انتشار مسدود و از صف پاک شد',{candidateId:c.id,sourceId:c.sourceId,url:c.url,blockedReason:blocked});
    save(db);
    return {ok:false,reason:'blocked-'+blocked};
  }
  const dup=isDuplicate(db,m,{...c,id:c.id});
  if(dup.yes&&(!dup.queueId||(m.queue||[]).some(q=>q.id===dup.queueId&&q.status==='published'))){c.status='duplicate';c.duplicateReason=dup.reason;c.updatedAt=now();save(db);return {ok:false,reason:'duplicate'};}
  const source=sourceById(m,c.sourceId)||{};
  const current=await mediaMeta(c,source);
  const publicCandidate=sourceFreeImported({...c,imported:true});
  publicCandidate.title=intake.normalizeCandidateHeadline(publicCandidate.title)||publicCandidate.title;
  const payload=await articleTools.articlePayload(db,{title:publicCandidate.title,slug:publicCandidate.title,categoryId:publicCandidate.categoryId,lead:publicCandidate.lead,bodyHtml:publicCandidate.bodyHtml,author:'تحریریه نبض ساردو',location:publicCandidate.location,status:'published',featured:'0',autoCover:'1',socialTelegram:m.settings.socialDistribution?'1':'0',socialRubika:m.settings.socialDistribution?'1':'0',socialWhatsApp:'0'}, {}, current, uniqueSlug);
  const article={id:id(),createdAt:now(),...payload,publishedAt:now(),imported:true,sourceId:c.sourceId,sourceName:c.sourceName,sourceUrl:c.url,sourceFingerprint:c.fingerprint,sourcePublishedAt:c.publishedAt||null,ingestedAt:now(),monitorTier:c.monitorTier||tierForSource(source),monitorTopic:c.monitorTopic||topicForSource(source),mediaLogoDetected:c.mediaLogoDetected??null,mediaCleanMethod:c.mediaCleanMethod||'',mediaCleanVerified:c.mediaCleanVerified===true,mediaCleanReason:c.mediaCleanReason||'',videoCleanMethod:c.videoCleanMethod||'',videoCleanReason:c.videoCleanReason||'',intakeConfidence:Number.isFinite(c.confidence)?c.confidence:null,designedCover:!current.image};
  db.articles.unshift(article);c.status='published';c.articleId=article.id;c.publishedByMonitorAt=now();c.updatedAt=now();
  m.stats=m.stats||{totalDiscovered:0,totalAccepted:0,totalRejected:0,totalPublished:0};
  m.stats.totalPublished=Number(m.stats.totalPublished||0)+1;
  log(m,'published','خبر رصدشده منتشر شد',{candidateId:c.id,articleId:article.id,sourceId:c.sourceId});save(db);
  if(m.settings.socialDistribution){try{await articleTools.dispatchAndPersist(article.id);}catch(err){console.error('monitor social distribution',err);}}
  return {ok:true,articleId:article.id};
}
// lean: scan only (no auto-publish, no load()/save()); the caller persists what changed in `prepared`, which may be
// a lightweight copy (small source/queue/article summaries) built by the free-plan intake step in the Worker.
// maxSources/detailBudget bound one scheduled delivery; every editorial rule below is unchanged.
// Two-tick split (free plan): `collect` records what the network returned for one source (parsed listing rows and
// extracted article pages, or the error) without the caller keeping any state change; `replay` (with onlySourceId)
// then runs the same rules on those recorded results with no network request, so parsing and judging never share
// one CPU budget. A detail page missing from the replay is skipped and stays unseen for the next scan.
async function run({scheduled=false,prepared,checkpoint,saveScan,lean=false,maxSources=4,detailBudget:detailBudgetOverride,onlySourceId='',collect=null,replay=null}={}){
  if(running)return {ok:false,reason:'already-running'};running=true;scanTitles=new Map();const started=Date.now();
  try{
    const db=prepared||load(),m=prepared?db.newsMonitor:ensure(db);if(!m.settings.enabled)return {ok:false,reason:'disabled'};
    let discovered=0,queued=0,duplicates=0,errors=0,filtered=0,stale=0,baseline=0,budgetSkipped=0,detailFetches=0,successfulSources=0,sourceErrors=0;
    // Free expired pending slots without touching rejected/published history or seen URLs.
    for(const q of m.queue||[]){if(q.status==='pending'&&freshness(q.publishedAt,m.settings.maxAgeHours)===false)redactForbiddenQueueItem(q,'expired-or-unverified');}
    const detailBudget=Number.isFinite(detailBudgetOverride)?Math.max(1,detailBudgetOverride):scheduled?4:24;
    const runSources=onlySourceId?m.sources.filter(s=>s&&s.enabled&&s.id===onlySourceId).slice(0,1):scheduled?scheduledBatch(m,started).slice(0,Math.max(1,boundedInt(maxSources,1,4,4))):m.sources.filter(s=>s.enabled);
    if(!runSources.length)return {ok:false,reason:'not-due'};
    const checkedAt=new Date(started).toISOString();
    const seen=new Set(m.seenUrls);
    function remember(url){
      if(!seen.has(url)){seen.add(url);m.seenUrls.unshift(url);}
      if(m.seenUrls.length>600)m.seenUrls.length=600;
    }
    const totals={queued,duplicates,filtered,stale,budgetSkipped};
    const fairDetailBudget=perSourceDetailBudget(runSources,detailBudget);
    await scanPool(runSources,async source=>{
      const sourceStarted=Date.now();
      let queued=0,duplicates=0,filtered=0,stale=0,budgetSkipped=0;
      let sourceDetailFetches=0,telegramItems=0;
      const firstScan=!source.initializedAt;
      // lastCheckedAt is not a publication timestamp and must never be used to discard news.
      const sourceWatermarkMs=Date.parse(source.latestSeenPublishedAt||'')||0;
      let newestSeenPublishedMs=sourceWatermarkMs;
      source.lastCheckedAt=checkedAt;source.lastError='';source.lastDiscovered=0;
      try{
        const seeds=(await discoverVia(source,collect,replay)).sort((a,b)=>{
          const time=(Date.parse(b.publishedAt||'')||0)-(Date.parse(a.publishedAt||'')||0);if(time)return time;
          if(source.scope==='kerman'||source.scope==='national')return Number(relevant(m,source,{title:b.title||'',lead:b.description||''}))-Number(relevant(m,source,{title:a.title||'',lead:a.description||''}));
          return 0;
        });
        discovered+=seeds.length;
        source.lastDiscovered=seeds.length;
        // Examine more links without extra network requests; most may already be seen.
        const scanLimit=source.scope==='national'?40:30;
        for(const seed of seeds.slice(0,scanLimit)){
          const url=canonicalUrl(seed.url,source.url);if(!url||seen.has(url))continue;
          // Reject already stale RSS/Telegram items BEFORE spending a detail subrequest.
          if(freshness(seed.publishedAt,m.settings.maxAgeHours)===false){remember(url);stale++;continue;}
          // Skip clear non-news in RSS previews before fetching article pages.
          // Leave incomplete previews unseen so a corrected feed can qualify later.
          if(source.type!=='telegram'&&blockedMonitoredContentReason({title:seed.title,lead:seed.description,body:seed.body})){
            filtered++;continue;
          }
          if(source.scope==='national'&&!relevant(m,source,{title:seed.title||'',lead:seed.description||'',body:''})){
            // RSS summaries are incomplete; leave unseen so later metadata can qualify.
            filtered++;continue;
          }
          if(source.type!=='telegram'&&detailFetches>=detailBudget){budgetSkipped++;break;}
          if(source.type!=='telegram'&&sourceDetailFetches>=fairDetailBudget){budgetSkipped++;break;}
          try{
            const isTelegram=source.type==='telegram';
            let detail;
            if(isTelegram){
              if(scheduled&&telegramItems++>=3){budgetSkipped++;break;}
              detail={url,title:seed.title||'',lead:seed.description||'',bodyHtml:toBodyHtml([seed.body||seed.description||'']),body:seed.body||seed.description||'',imageUrl:seed.imageUrl||'',videoUrl:seed.videoUrl||'',publishedAt:seed.publishedAt||'',author:''};
            }else{
              detailFetches++;
              sourceDetailFetches++;
              if(replay){
                const rec=replay.details&&Object.prototype.hasOwnProperty.call(replay.details,url)?replay.details[url]:null;
                if(!rec){budgetSkipped++;break;}
                if(rec.error)throw new Error(rec.error);
                if(seen.has(url))continue;
                detail=JSON.parse(JSON.stringify(rec.detail||{}));
              }else{
                try{
                  const html=await fetchText(url);
                  // Another source may have accepted the same URL during the fetch.
                  if(seen.has(url))continue;
                  detail=extractArticle(html,url,seed);
                  if(collect)collect.details[url]={detail:JSON.parse(JSON.stringify(detail))};
                }catch(err){
                  if(collect)collect.details[url]={error:String(err.message||err).slice(0,240)};
                  throw err;
                }
              }
            }
            const tier=tierForSource(source),topic=topicForSource(source);
            const c={id:id(),createdAt:now(),updatedAt:now(),status:'pending',sourceId:source.id,sourceName:source.name,url:detail.url||url,title:detail.title||seed.title,lead:detail.lead||seed.description||'',bodyHtml:detail.bodyHtml,body:detail.body||seed.description||'',imageUrl:detail.imageUrl||'',videoUrl:detail.videoUrl||'',publishedAt:detail.publishedAt||seed.publishedAt||'',author:detail.author||'',categoryId:'social',location:tier==='world'?'بین‌الملل':tier==='country'?'ایران':'استان کرمان',monitorTier:tier,monitorTopic:topic,manualReviewRequired:manualReviewRequiredForSource(source),telegramAutoApproved:isTelegram&&!manualReviewRequiredForSource(source),forceCleanAutoCover:isTelegram};
            if(!c.title||c.body.length<20){remember(url);filtered++;continue;}
            // Short items are judged by the intake assessment below (editor queue or reject).
            const quality=candidateQualityReason(c);
            const blocked=blockedMonitoredContentReason(c)||(quality==='weak-body'?'':quality);
            if(blocked){
              remember(url);filtered++;
              log(m,'filtered','محتوای غیرخبری از رصد حذف شد',{sourceId:source.id,url,blockedReason:blocked});
              continue;
            }
            if(!relevant(m,source,c)){remember(url);filtered++;continue;}
            const publishedMs=Date.parse(String(c.publishedAt||''))||0;
            if(publishedMs>newestSeenPublishedMs)newestSeenPublishedMs=publishedMs;
            const fresh=freshness(c.publishedAt,m.settings.maxAgeHours);
            if(fresh===false){remember(url);stale++;continue;}
            if(fresh===null){baseline++;continue;}
            c.categoryId=source.topic==='politics'?'city-village':source.topic==='social'?'social':source.topic==='technology'&&((db.categories||[]).some(x=>x.id==='technology'))?'technology':guessCategory(c);
            if(!(db.categories||[]).some(x=>x.id===c.categoryId))c.categoryId='social';
            if(c.monitorTier==='local')c.location=guessLocation(c);
            const cleanedCandidate=sourceFreeImported({...c,imported:true});
            c.title=cleanedCandidate.title;
            c.lead=cleanedCandidate.lead;
            c.body=cleanedCandidate.body;
            c.bodyHtml=cleanedCandidate.bodyHtml;
            c.author=cleanedCandidate.author;
            // Same typography as the headline cleanup: no tatweel, Persian ی/ک, ZWNJ, no emoji/hashtags/handles.
            c.title=intake.normalizeCandidateHeadline(c.title)||c.title;
            const assessment=assessIntake(c,source,m.settings);
            c.intakePolicyVersion=intake.POLICY_VERSION;
            c.confidence=assessment.score;
            c.confidenceNotes=assessment.notes.slice(0,12);
            c.designedCover=assessment.designedCover;
            if(assessment.decision==='reject'){
              remember(url);filtered++;
              log(m,'filtered','خبر پیش از ورود به صف رد شد: '+(REJECTION_LABELS[assessment.reason]||assessment.reason),{sourceId:source.id,url,blockedReason:assessment.reason,confidence:assessment.score});
              continue;
            }
            c.intakeDecision=assessment.decision;
            if(assessment.decision==='review'){
              c.manualReviewRequired=true;
              c.telegramAutoApproved=false;
              c.reviewReason=assessment.reason;
            }
            c.fingerprint=fingerprint(c.title,c.body);
            const dup=isDuplicate(db,m,c);
            if(dup.yes){
              c.status='duplicate';c.duplicateReason=dup.reason;duplicates++;
            }else{
              const maxQueue=boundedInt(m.settings.maxQueue,30,300,120);
              if(pendingCount(m)>=maxQueue){
                budgetSkipped++;
                log(m,'queue-full','صف بررسی پر است؛ خبر جدید بدون حذف آیتم‌های در انتظار وارد صف نشد',{sourceId:source.id,url,maxQueue});
                continue;
              }
              queued++;
            }
            m.queue.unshift(c);
            trimQueuePreservingPending(m,m.settings.maxQueue);
            remember(url);
          }catch(err){
            errors++;
            source.lastError=String(err.message||err).slice(0,240);
            log(m,'error','خطا در دریافت جزئیات خبر',{sourceId:source.id,url,error:source.lastError});
            if(scheduled&&/^HTTP (403|429)$/.test(source.lastError))break;
          }
        }
        if(newestSeenPublishedMs>sourceWatermarkMs)source.latestSeenPublishedAt=new Date(newestSeenPublishedMs).toISOString();
        source.initializedAt=source.initializedAt||now();
        source.lastSuccessAt=now();successfulSources++;
      }catch(err){errors++;sourceErrors++;source.lastError=String(err.message||err).slice(0,240);log(m,'error','خطا در رصد منبع',{sourceId:source.id,error:source.lastError});}
      source.lastQueued=queued;
      source.lastFiltered=filtered;
      source.lastDuplicates=duplicates;
      source.lastStale=stale;
      source.lastDetailFetches=sourceDetailFetches;
      source.lastBudgetSkipped=budgetSkipped;
      source.lastRunDurationMs=Date.now()-sourceStarted;
      // One early retry per failed cycle. Failed URLs remain eligible.
      source.retryPending=Boolean(source.lastError&&!source.retryPending);
      totals.queued+=queued;totals.duplicates+=duplicates;totals.filtered+=filtered;
      totals.stale+=stale;totals.budgetSkipped+=budgetSkipped;
    });
    ({queued,duplicates,filtered,stale,budgetSkipped}=totals);
    const runOk=successfulSources>0;
    const runAt=now();
    m.lastRunAt=runAt;
    if(runOk)m.lastSuccessAt=runAt;
    m.stats=m.stats||{totalDiscovered:0,totalAccepted:0,totalRejected:0,totalPublished:0};
    m.stats.totalDiscovered=Number(m.stats.totalDiscovered||0)+discovered;
    m.stats.totalAccepted=Number(m.stats.totalAccepted||0)+queued;
    m.stats.totalRejected=Number(m.stats.totalRejected||0)+filtered;
    m.lastRunResult={ok:runOk,discovered,queued,duplicates,filtered,stale,baseline,errors,budgetSkipped,detailFetches,activeSources:runSources.map(s=>s.id),successfulSources,sourceErrors,durationMs:Date.now()-started};
    let publishedNow=0,attempted=false,scanCommitted=false;
    if(m.settings.autoPublish&&!lean){
      let capacity=Math.max(0,boundedInt(m.settings.maxPerHour,1,2,2)-importedLastHour(db));
      const ids=capacity>0?selectFreshPublishIds(db,m,capacity):[];
      if(ids.length){
        attempted=true;
        save(db);
        // Persist the scan before optional image processing and publishing.
        if(checkpoint)await checkpoint();
        if(scheduled)ids.splice(1);
      }
      for(const qid of ids){if(capacity<=0)break;try{const result=await publishCandidate(qid);if(result.ok){capacity--;publishedNow++;}}catch(err){const latest=load(),state=ensure(latest);log(state,'publish-error','خطا در انتشار خبر تایید شده؛ چرخه بعدی دوباره بررسی می‌شود',{candidateId:qid,error:String(err.message||err).slice(0,240)});save(latest);}}
    }
    {
      const latest=attempted?load():db,state=attempted?ensure(latest):m;
      state.lastRunResult={...state.lastRunResult,published:publishedNow};
      const summary=`دریافت ${discovered}، رد ${filtered}، تکراری ${duplicates}، انتشار ${publishedNow}، خطا ${errors}`;
      log(state,errors?'run-partial':'run',summary,state.lastRunResult);
      if(scheduled&&!attempted&&saveScan)scanCommitted=await saveScan(latest);
      if(!scanCommitted&&!lean)save(latest);
    }
    return {ok:true,runOk,scanCommitted,...m.lastRunResult,published:publishedNow,pending:pendingCount(m)};
  }finally{running=false;scanTitles=null;}
}
// The auto-publish half of a scheduled run (same capacity, selection and one-per-delivery rule as run()),
// without scanning. The free-plan Worker scans in small steps and calls this only when the queue holds a
// high-confidence candidate and the hourly capacity allows it.
async function publishDue({input}={}){
  const eligible=input?.newsMonitor?.monitorRecoveryVersion&&Array.isArray(input.categories);
  const db=eligible?input:load();
  const m=ensure(db);
  if(!m.settings.enabled)return {ok:false,reason:'disabled'};
  if(!m.settings.autoPublish)return {ok:false,reason:'auto-publish-off'};
  let capacity=Math.max(0,boundedInt(m.settings.maxPerHour,1,2,2)-importedLastHour(db));
  if(capacity<=0)return {ok:true,published:0,reason:'capacity'};
  for(const q of m.queue||[]){if(q.status==='pending'&&freshness(q.publishedAt,m.settings.maxAgeHours)===false)redactForbiddenQueueItem(q,'expired-or-unverified');}
  const ids=selectFreshPublishIds(db,m,capacity).slice(0,1);
  save(db);
  let published=0;
  for(const qid of ids){try{const result=await publishCandidate(qid);if(result.ok){capacity--;published++;}}catch(err){const latest=load(),state=ensure(latest);log(state,'publish-error','خطا در انتشار خبر تایید شده؛ چرخه بعدی دوباره بررسی می‌شود',{candidateId:qid,error:String(err.message||err).slice(0,240)});save(latest);}}
  return {ok:true,published,selected:ids.length};
}
// The early answer tick() gives before it touches the archive ('disabled' / 'not-due'), computed from the
// monitor's small state alone (the scheduled worker reads it with json_extract, without parsing the document).
// Must mirror the first lines of tick(). Returns '' when tick() would do real work.
function idleReason({newsMonitor:nm,categoriesIsArray}={},time=Date.now()){
  if(!(nm?.monitorRecoveryVersion&&categoriesIsArray))return '';
  if(nm.regionalCadenceVersion&&Array.isArray(nm.sources)&&nm.sources.length&&nm.settings){
    if(!nm.settings.enabled)return 'disabled';
    if(!dueSources(nm,time).length)return 'not-due';
  }
  return '';
}
async function tick({recover=false,checkpoint,input,saveScan}={}){
  // The queue already holds the persisted snapshot. Only the normal save path
  // needs to reclassify the full archive, not every idle one-minute tick.
  const eligible=input?.newsMonitor?.monitorRecoveryVersion&&Array.isArray(input.categories);
  const db=eligible?input:load();
  if(eligible&&db.newsMonitor.regionalCadenceVersion&&Array.isArray(db.newsMonitor.sources)&&db.newsMonitor.sources.length&&db.newsMonitor.settings){
    if(!db.newsMonitor.settings.enabled)return {ok:false,reason:'disabled'};
    if(!dueSources(db.newsMonitor,Date.now()).length)return {ok:false,reason:'not-due'};
  }
  const original=eligible&&saveScan?JSON.stringify(db.articles):null;
  const m=ensure(db);
  if(original===null||original!==JSON.stringify(db.articles))saveScan=undefined;
  if(recover&&Number(m.monitorRecoveryVersion||0)<1){
  // One-time owner-authorized recovery; retain seen URLs and all delivery checkpoints.
  if(Number(m.monitorRecoveryVersion||0)<1){
    Object.assign(m.settings,{enabled:true,autoPublish:true,intervalMinutes:3,maxPerHour:2,maxAgeHours:6,socialDistribution:true});
    for(const d of DEFAULT_SOURCES.filter(s=>s.enabled&&s.scope!=='country'&&s.scope!=='world')){
      const existing=m.sources.find(s=>s.id===d.id);if(existing){existing.enabled=true;existing.manualReviewRequired=d.manualReviewRequired===true;}else m.sources.push(clone(d));
    }
    for(const q of m.queue||[]){if(!q||q.status!=='pending')continue;const source=sourceById(m,q.sourceId)||{};const reason=blockedMonitoredContentReason(q)||candidateQualityReason(q)||(isForeignNonLocalStory(q)?'foreign-non-local':'');if(reason)redactForbiddenQueueItem(q,reason);else if(freshness(q.publishedAt,6)!==true)redactForbiddenQueueItem(q,'expired-or-unverified');else if(manualReviewRequiredForSource(source))q.manualReviewRequired=true;}
    m.lastRunAt=null;m.lastRunResult=null;m.monitorRecoveryVersion=1;
  }
    save(db);
  }
  if(!m.settings.enabled)return {ok:false,reason:'disabled'};
  if(!dueSources(m,Date.now()).length)return {ok:false,reason:'not-due'};
  return run({scheduled:true,prepared:db,checkpoint,saveScan});
}
function saveSettings(f){const db=load(),m=ensure(db);m.settings.enabled=f.enabled==='1';m.settings.autoPublish=f.autoPublish==='1';m.settings.socialDistribution=f.socialDistribution==='1';m.settings.intervalMinutes=boundedInt(f.intervalMinutes,3,1440,3);m.settings.maxPerHour=boundedInt(f.maxPerHour,1,2,2);m.settings.maxQueue=boundedInt(f.maxQueue,30,300,120);m.settings.maxAgeHours=boundedInt(f.maxAgeHours,1,336,6);m.settings.keywords=String(f.keywords||DEFAULT_SETTINGS.keywords).trim().slice(0,1500);if(f.autoPublishMinConfidence!==undefined)m.settings.autoPublishMinConfidence=boundedInt(f.autoPublishMinConfidence,50,100,70);if(f.reviewMinConfidence!==undefined)m.settings.reviewMinConfidence=boundedInt(f.reviewMinConfidence,0,90,35);save(db);return clone(m.settings);}
function addSource(f){
  const db=load(),m=ensure(db),url=canonicalUrl(String(f.url||''),String(f.url||''));if(!url)throw new Error('invalid-source-url');
  const name=String(f.name||'منبع جدید').trim().slice(0,120)||'منبع جدید',sid='src-'+crypto.createHash('sha1').update(url).digest('hex').slice(0,10),existing=m.sources.find(x=>x.id===sid||canonicalUrl(x.url,x.url)===url);
  if(existing){existing.name=name;existing.enabled=true;existing.url=url;save(db);return existing;}
  const scope=['national','kerman','jiroft','local','country','world'].includes(f.scope)?f.scope:'local';
  const topic=['local','politics','social','technology','world','general'].includes(f.topic)?f.topic:(scope==='world'?'world':scope==='country'?'general':'local');
  const sourceType=['rss','telegram'].includes(f.type)?f.type:'html';
  const source={id:sid,name,url,type:sourceType,scope,topic,enabled:true,lastCheckedAt:null,lastSuccessAt:null,lastError:''};m.sources.push(source);save(db);return source;
}
function toggleMonitorEnabled(nextState){const db=load(),m=ensure(db);m.settings.enabled=typeof nextState==='boolean'?nextState:!m.settings.enabled;log(m,'settings',m.settings.enabled?'رصد هوشمند از سر گرفته شد':'رصد هوشمند توسط مدیر متوقف شد',{enabled:m.settings.enabled});save(db);return m.settings.enabled;}
function toggleSource(sourceId){const db=load(),m=ensure(db),s=sourceById(m,sourceId);if(!s)return false;s.enabled=!s.enabled;save(db);return s.enabled;}
function deleteSource(sourceId){const db=load(),m=ensure(db);m.sources=m.sources.filter(x=>x.id!==sourceId);save(db);return true;}
function rejectCandidate(candidateId,reason='rejected-by-editor'){const db=load(),m=ensure(db),c=m.queue.find(x=>x.id===candidateId);if(!c)return false;redactForbiddenQueueItem(c,reason);log(m,'rejected','مورد رصدشده توسط سردبیر رد و پاکسازی شد',{candidateId:c.id,sourceId:c.sourceId,url:c.url,blockedReason:reason});save(db);return true;}
function snapshot(db){
  const m=ensure(db);
  const sourcesOn=m.sources.filter(x=>x&&x.enabled!==false).length;
  const sourcesOff=m.sources.filter(x=>x&&x.enabled===false).length;
  const sourcesError=m.sources.filter(x=>x&&x.enabled!==false&&Boolean(x.lastError)).length;
  return {
    settings:clone(m.settings),
    sources:m.sources.map(s=>({...clone(s),intervalMinutes:cadenceMinutes(s,m.settings)})),
    queue:clone(m.queue.slice(0,40)),
    logs:clone(m.logs.slice(0,30)),
    lastRunAt:m.lastRunAt,
    lastSuccessAt:m.lastSuccessAt||null,
    lastRunResult:clone(m.lastRunResult),
    stats:clone(m.stats||{totalDiscovered:0,totalAccepted:0,totalRejected:0,totalPublished:0}),
    counts:{
      pending:m.queue.filter(x=>x.status==='pending').length,
      accepted:m.queue.filter(x=>x.status==='pending'||x.status==='published').length,
      published:m.queue.filter(x=>x.status==='published').length,
      duplicate:m.queue.filter(x=>x.status==='duplicate').length,
      rejected:m.queue.filter(x=>x.status==='rejected').length,
      discoveredLastRun:Number(m.lastRunResult?.discovered||0),
      acceptedLastRun:Number(m.lastRunResult?.queued||0),
      rejectedLastRun:Number(m.lastRunResult?.filtered||0),
      sourcesOn,
      sourcesOff,
      sourcesError,
      sources:m.sources.length
    }
  };
}
module.exports={ensure,snapshot,run,tick,publishDue,idleReason,saveSettings,toggleMonitorEnabled,addSource,toggleSource,deleteSource,rejectCandidate,publishCandidate,_test:{dueSources,scanPool,urgentLocal,canonicalUrl,parseFeed,parseListHtml,parseTelegramPage,telegramLooksLikeAd,blockedMonitoredContentReason,candidateQualityReason,extractArticle,titleSimilarity,textContainmentSimilarity,sameEventDuplicate,isTelegramCandidate,manualReviewRequiredForSource,telegramChannelHandle,telegramPublishedRecently,fingerprint,categoryFromText,guessCategory,guessLocation,freshness,hasKeyword,relevant,tierForSource,topicForSource,desiredMix,sourcesForRun,perSourceDetailBudget,autoPublishableCandidate,selectFreshPublishIds,selectPublishIds,assessIntake,intakeThresholds,sharedNumbers,REJECTION_LABELS}};
