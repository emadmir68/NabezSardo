const test=require('node:test');
const assert=require('node:assert/strict');
const monitor=require('../lib/news-monitor')._test;
const store=require('../lib/store');
const social=require('../lib/social');

const cases=[
  ['obituary',{title:'همکار گرامی جناب آقای الف',lead:'درگذشت پدر بزرگوارتان موجب تأثر و تأسف فراوان گردید',bodyHtml:'<p>این مصیبت را به جنابعالی و خانواده محترم تسلیت عرض نموده و برای بازماندگان صبر و شکیبایی مسئلت داریم.</p>'}],
  ['obituary',{title:'اطلاعیه محلی',bodyHtml:'<p>🖤 آگهي ترحيم مرحوم الف</p>'}],
  ['obituary',{title:'همکار گرامی',body:'این ضایعه را تسليت عرض مي‌کنيم.'}],
  ['advertisement',{title:'📢 تبلیغاتی | ویژه امروز'}],
  ['advertisement',{title:'بازار جیرفت',lead:'📌 پيام تبليغاتي ویژه زمستان'}],
  ['advertisement',{title:'محصولات کرمان',body:'برای سفارش به دایرکت پیام دهید'}],
  ['non-news-message',{title:'💡 #دانستنی_های روز'}],
  ['non-news-message',{title:'جیرفت',bodyHtml:'<b>آیا می‌دانستید؟</b> مطلب امروز'}]
];
for(const [reason,fields] of cases)test('filter before listing and social delivery: '+fields.title,async()=>{
  const a={...fields,status:'published',imported:true,distribution:{telegram:{status:'sent',messageId:12}}};
  assert.equal(monitor.blockedMonitoredContentReason(a),reason);
  assert.equal(store.publiclyVisibleArticle(a),false);
  const out=await social.dispatch(a,async()=>assert.fail('provider checkpoint'));
  assert.equal(out.rubika.status,'blocked');
  assert.deepEqual(out.telegram,a.distribution.telegram);
});
for(const title of ['درگذشت دو نفر در حادثه رانندگی محور جیرفت به بافت','هشدار هواشناسی درباره سرمازدگی باغ‌های جنوب کرمان','جمع‌آوری تابلوهای تبلیغاتی غیرمجاز در جیرفت']){
  test('preserve reporting: '+title,()=>{
    const a={title,lead:'این خبر را مسئولان شهرستان جیرفت امروز اعلام کردند.',status:'published',imported:true};
    assert.equal(monitor.blockedMonitoredContentReason(a),'');
    assert.equal(store.publiclyVisibleArticle(a),true);
  });
}
