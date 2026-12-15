'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const mon=require('../lib/news-monitor')._test;

const fresh=new Date(Date.now()-15*60*1000).toISOString();
const stale=new Date(Date.now()-30*60*60*1000).toISOString();
const valid={
  id:'new-local',status:'pending',sourceId:'k1',
  title:'فرماندار جیرفت از آغاز طرح جدید تامین آب روستاهای منطقه خبر داد',
  lead:'این طرح برای روستاهای جنوب استان کرمان اجرا خواهد شد.',
  body:'در گزارش تازه مسئولان اعلام کردند که عملیات اجرای شبکه تامین آب روستایی با تامین اعتبار جدید در جنوب استان کرمان آغاز شده است و اجرای طرح در مراحل بعدی ادامه می‌یابد.',
  publishedAt:fresh,
};

test('discovery budget cannot be monopolized by first local news sources',()=>{
  assert.equal(mon.perSourceDetailBudget([{type:'html'},{type:'rss'},{type:'telegram'}],24),12);
  assert.equal(mon.perSourceDetailBudget([{type:'html'},{type:'html'},{type:'rss'},{type:'html'},{type:'rss'},{type:'telegram'}],24),4);
  assert.equal(mon.perSourceDetailBudget([{type:'telegram'}],24),24);
});

test('only date-verified, fresh, vetted candidates are eligible for automatic publication',()=>{
  assert.equal(mon.autoPublishableCandidate({...valid},6),true);
  assert.equal(mon.autoPublishableCandidate({...valid,publishedAt:stale},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,publishedAt:''},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,publishedAt:'not-a-date'},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,status:'rejected'},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,manualReviewRequired:true},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,title:'آگهی ترحیم مرحوم رضایی',body:'مراسم خاکسپاری فردا برگزار می‌شود و خانواده داغدار از مردم دعوت کردند.'},6),false);
  assert.equal(mon.autoPublishableCandidate({...valid,title:'فروش ویژه محصولات با قیمت استثنایی',lead:'برای خرید و سفارش با شماره تماس بگیرید.',body:'تخفیف ویژه و ارسال رایگان برای خریداران به همراه شماره تماس برای ثبت سفارش.'},6),false);
});

test('actual automatic publishing selection excludes stale backlog and undated items',()=>{
  const m={
    settings:{maxPerHour:2,maxAgeHours:6},
    mixCursor:0,
    sources:[{id:'k1',type:'html',scope:'kerman',topic:'local'}],
    queue:[
      {...valid,id:'older',publishedAt:stale},
      {...valid,id:'undated',publishedAt:''},
      {...valid,id:'new-local',publishedAt:fresh},
    ],
  };
  assert.deepEqual(mon.selectFreshPublishIds({articles:[]},m,2),['new-local']);
});

test('collector no longer compares publication date to previous scan timestamp',()=>{
  const source=fs.readFileSync('lib/news-monitor.js','utf8');
  assert.equal(source.includes('publishedMs<=sourceWatermarkMs'),false);
  assert.equal(source.includes('source.latestSeenPublishedAt=source.lastCheckedAt'),false);
  assert.ok(source.includes('sourceDetailFetches>=fairDetailBudget'));
});

 test('future dates, foreign wire and blocked manual-review source cannot auto-publish',()=>{
 assert.equal(mon.autoPublishableCandidate({...valid,publishedAt:new Date(Date.now()+3600000).toISOString()},6),false);
 assert.equal(mon.autoPublishableCandidate({...valid,title:'کاخ سفید درباره سیاست خارجی آمریکا اعلام کرد',lead:'مقام آمریکایی درباره سیاست خارجی توضیح داد',body:'سخنگوی کاخ سفید اعلام کرد که سیاست خارجی آمریکا بر اساس تحولات جدید منطقه تغییر خواهد کرد و در آینده جزئیات بیشتری اعلام می‌شود.'},6),false);
 assert.deepEqual(mon.selectFreshPublishIds({articles:[]},{settings:{maxPerHour:2,maxAgeHours:6},sources:[{id:'k1',type:'telegram',manualReviewRequired:true,enabled:true}],queue:[valid]},2),[]);
 });
 test('private notices are rejected but public weather notices remain eligible',()=>{
 assert.equal(mon.blockedMonitoredContentReason({title:'اطلاعیه فروش ویژه خودرو'}),'advertisement');
 assert.equal(mon.blockedMonitoredContentReason({title:'اطلاعیه فوت مرحوم رضایی'}),'obituary');
 assert.equal(mon.blockedMonitoredContentReason({title:'دعوت نامه جشن خصوصی خانواده'}),'non-news-message');
 assert.equal(mon.blockedMonitoredContentReason({title:'اطلاعیه هواشناسی درباره بارش برف در جنوب کرمان'}),'');
 });

test('monitor prioritizes trusted article links, excludes external/promotional links and reads explicit publication metadata',()=>{
 const rows=mon.parseListHtml('<a href="https://other.example/news/123456">فرماندار جیرفت درباره طرح جدید خبر داد</a><a href="/fa/about/contact">تماس با دفتر مرکزی خبرگزاری مهر</a><a href="/news/123456/خبر">فرماندار جیرفت از افتتاح طرح جدید خبر داد</a><a href="/news/123457/آگهی">اطلاعیه فروش ویژه خودرو در کرمان</a>','https://www.mehrnews.com/tag/کرمان');
 assert.equal(rows.length,1);
 assert.ok(rows[0].url.includes('/news/123456/'));
 const html='<html><head><meta itemprop="datePublished" content="2026-12-15T08:00:00+03:30"></head><article><h1>خبر تازه در جیرفت</h1><p>خبر جدید درباره اجرای طرح توسعه خدمات عمومی در جنوب کرمان اعلام شد.</p></article></html>';
 assert.equal(mon.extractArticle(html,'https://www.mehrnews.com/news/123456',{}).publishedAt,'2026-12-15T08:00:00+03:30');
 assert.equal(mon.hasKeyword('كرمان','کرمان'),true);
});
