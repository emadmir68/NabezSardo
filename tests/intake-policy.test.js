'use strict';
// Stricter editorial intake (owner request 2026-12-29). Real headlines from the live archive are
// used as fixtures so the rules stay sensible: junk is rejected, borderline goes to the editor,
// clear local news still auto-publishes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const intake = require('../lib/intake-policy');
const monitor = require('../lib/news-monitor');
const mon = monitor._test;
const { normalizeIntakeHeadline, cleanHeadline } = require('../lib/headline-normalize');
const { cleanImportedTypography } = require('../lib/news-presentation');

const web = { scope: 'kerman', type: 'html' };
const channel = { scope: 'jiroft', type: 'telegram' };
const longBody = 'به گزارش روابط عمومی فرمانداری، این طرح با اعتبار تازه استانی در روستاهای بخش مرکزی اجرا می‌شود و تا پایان سال جاری بیش از دو هزار خانوار از آب آشامیدنی سالم بهره‌مند خواهند شد. مسئولان اعلام کردند عملیات اجرایی از هفته آینده آغاز می‌شود و پیمانکار موظف است مرحله نخست را ظرف سه ماه تحویل دهد. ' .repeat(1);
const assess = (c, source = web) => mon.assessIntake({ status: 'pending', ...c }, source, {});

test('aphorisms, proverbs, moral stories and poetry are rejected', () => {
  for (const title of [
    'هر که نصیحتِ خودرای می‌کند او خود به نصیحت‌گری محتاج است.',
    'مُشک (۱) باید خود دارای عطر و بو باشد نه آن که عطر فروش از آن تعریف کند.',
    'دشمنی را که گرفتی، اگر نکشی روزی او تو را خواهد کشت.',
    'درویشی، سال‌ها فرزندی نداشت.',
    'در کتابهای تالیف حکیمان نقل شده: زاییدن عقرب با سایر جانواران فرق دارد.',
    'سالی مسیر سفرم از راه بلخ بامیان بود.(۱) راه سفر امن نبود'
  ]) {
    const r = assess({ title, lead: '', body: longBody });
    assert.equal(r.decision, 'reject', title);
    assert.equal(r.reason, 'non-news-aphorism', title);
  }
});

test('greetings, personal opinion, insults and private-message roundups are rejected', () => {
  assert.equal(assess({ title: 'شب یلدا بر همه‌ی ایرانیان خوش و فرخنده باد', body: longBody }).reason, 'occasion-greeting');
  assert.equal(assess({ title: 'به نظر من مدیریت آب جیرفت شکست خورده است', body: longBody }).reason, 'personal-opinion');
  assert.equal(assess({ title: 'کسانی که هنری از خود ندارند تحمل دیدن هنرمندان را ندارند، همان گونه که سگ‌های خیابانی جرات مبارزه کردن ندارند', body: longBody }).decision, 'reject');
  assert.equal(assess({ title: 'این مسئول بی‌شعور جیرفت باید برکنار شود', body: longBody }).reason, 'insulting-language');
  assert.equal(assess({ title: 'پیام‌های مردم و مخاطبان', body: longBody }).reason, 'non-news-message');
  // Whole words only: «مقابله» contains «ابله» but is not an insult.
  assert.notEqual(assess({ title: 'برنامه مقابله با پشه آئدس در جیرفت اجرا شد', body: longBody }).reason, 'insulting-language');
});

test('ads with phone numbers, channel debris and teaser headlines are rejected', () => {
  assert.equal(assess({ title: 'واگذاری یک باب مغازه در بلوار اصلی جیرفت', body: 'برای اجاره و مشاوره با شماره 09131234567 تماس بگیرید. ' + longBody.slice(0, 80) }).reason, 'advertisement');
  assert.equal(assess({ title: 'بارش باران در جیرفت آغاز شد', body: longBody + ' عضو شوید @jiroftnews' }).reason, 'channel-debris');
  assert.equal(assess({ title: 'در گفت و گو با ایسنا اعلام شد', body: longBody }).reason, 'weak-title');
  assert.equal(assess({ title: 'فوری جیرفت', body: longBody }).reason, 'weak-title');
});

test('region must be named in the title or lead; core south-Kerman areas weigh most', () => {
  assert.equal(assess({ title: 'تفاوت آنفلوآنزای A و B؛ درمان خانگی آنفلوآنزا چیست؟', body: longBody }, channel).reason, 'out-of-region');
  assert.equal(assess({ title: 'لئوناردو دی کاپریو در فیلم «گرگ وال استریت»', body: longBody }, channel).reason, 'out-of-region');
  const bodyOnly = assess({ title: 'توقیف اتوبوس حاوی چندین باک اضافه و جاساز غیرمجاز', body: 'پلیس راه جیرفت اعلام کرد ' + longBody });
  assert.notEqual(bodyOnly.decision, 'auto');
  const core = intake.regionSignal({ title: 'مهار حریق منزل مسکونی در جیرفت', lead: '', body: '' });
  assert.equal(core.title.core, 1);
  assert.equal(intake.regionSignal({ title: 'کرمانشاه میزبان مسابقات شد' }).title.province, 0);
});

test('confidence gate: clear local news auto-publishes, borderline goes to the editor queue', () => {
  const strong = assess({ title: 'دادستان جیرفت ساماندهی مجموعه بهشت زهرا را پیگیری کرد', lead: 'دادستان جیرفت در بازدید از این مجموعه خواستار رفع مشکلات شد.', body: longBody + longBody, imageUrl: 'https://x.ir/a.jpg', url: 'https://x.ir/n/1' });
  assert.equal(strong.decision, 'auto');
  assert.ok(strong.score >= 70);
  const shortItem = assess({ title: 'هم اکنون مه شدید در محور جیرفت جبالبارز؛ رانندگان احتیاط کنند', body: 'مه شدید در محور جیرفت جبالبارز گزارش شده است.' }, channel);
  assert.equal(shortItem.decision, 'review');
  assert.equal(shortItem.reason, 'short-item-needs-editor');
  const national = assess({ title: 'ورود نخستین محموله متروباس‌های ۲۶ متری به کشور اعلام شد', body: longBody }, { scope: 'country', type: 'html' });
  assert.equal(national.decision, 'review');
  assert.equal(national.reason, 'national-without-local-tie');
  const manual = assess({ title: 'دادستان جیرفت ساماندهی مجموعه بهشت زهرا را پیگیری کرد', body: longBody + longBody }, { scope: 'jiroft', type: 'telegram', manualReviewRequired: true });
  assert.equal(manual.decision, 'review');
  const coverless = assess({ title: 'مهار حریق منزل مسکونی در جیرفت', body: 'آتش‌نشانی جیرفت اعلام کرد ' + longBody });
  assert.equal(coverless.designedCover, true);
});

test('auto-publish stays ON and only high-confidence items are selected', () => {
  const db = {};
  const m = monitor.ensure(db);
  assert.equal(m.settings.autoPublish, true);
  assert.equal(m.settings.maxPerHour, 2);
  assert.equal(m.settings.maxAgeHours, 6);
  assert.equal(m.settings.autoPublishMinConfidence, 70);
  assert.equal(m.settings.reviewMinConfidence, 35);
  const fresh = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const good = { id: 'good', status: 'pending', sourceId: 'k1', publishedAt: fresh, title: 'دادستان جیرفت ساماندهی مجموعه بهشت زهرا را پیگیری کرد', lead: 'دادستان جیرفت خواستار رفع مشکلات شد.', body: longBody + longBody, url: 'https://x.ir/1' };
  const borderline = { id: 'border', status: 'pending', sourceId: 'k1', publishedAt: fresh, title: 'وزیر علوم وارد کرمان شد', lead: '', body: longBody.slice(0, 180), url: 'https://x.ir/2' };
  const sel = mon.selectFreshPublishIds({ articles: [] }, { settings: { maxPerHour: 2, maxAgeHours: 6 }, mixCursor: 0, sources: [{ id: 'k1', type: 'html', scope: 'kerman', topic: 'local', enabled: true }], queue: [good, borderline] }, 2);
  assert.deepEqual(sel, ['good']);
});

test('intake headlines follow the headline-cleanup typography', () => {
  assert.equal(normalizeIntakeHeadline('🔴فوری: تصادف مرگبار در محور جيرفت - كهنوج!!! #جیرفت @konarsandal'), 'تصادف مرگبار در محور جیرفت - کهنوج!');
  assert.equal(normalizeIntakeHeadline('بارش برف در محور دلفارد_ ساردوئیه آغاز شده است.'), 'بارش برف در محور دلفارد-ساردوئیه آغاز شده است');
  assert.equal(normalizeIntakeHeadline('افزايش قيمت ميوه ها در بازار جيرفت'), 'افزایش قیمت میوه‌ها در بازار جیرفت');
  assert.equal(normalizeIntakeHeadline('نمی توان ـــ گفت'), 'نمی‌توان گفت');
  assert.equal(cleanHeadline('تا ساعت 9: 30 امروز'), 'تا ساعت 9:30 امروز');
  assert.match(fs.readFileSync('lib/news-monitor.js', 'utf8'), /c\.title=intake\.normalizeCandidateHeadline\(c\.title\)/);
});

test('times keep their colon tight in stored and displayed text ("9: 30" bug)', () => {
  assert.equal(cleanImportedTypography('تا ساعت 9: 30 تاریخ 28 آذر'), 'تا ساعت 9:30 تاریخ 28 آذر');
  assert.equal(cleanImportedTypography('ساعت ۱۴:۰۵ و فرماندار:گفت'), 'ساعت ۱۴:۰۵ و فرماندار: گفت');
  // Read-time presentation of imported articles goes through the same cleanup.
  const { presentArticle } = require('../lib/news-presentation');
  assert.equal(presentArticle({ imported: true, title: 'بارندگی جیرفت تا ساعت 9: 30', lead: '', body: 'تا ساعت ۹: ۳۰ امروز' }).title, 'بارندگی جیرفت تا ساعت 9:30');
});

test('same event reworded within 72 hours is a duplicate; distinct events are not', () => {
  const t = new Date().toISOString();
  const a = { title: 'تصادف مرگبار در محور چترود کرمان؛ ۷ نفر جان باختند', lead: 'برخورد دو خودرو در محور چترود ۷ کشته و ۳ مصدوم داشت.', body: 'برخورد دو خودروی سواری در محور چترود کرمان ۷ کشته و ۳ مصدوم بر جای گذاشت.', publishedAt: t };
  const b = { title: 'هفت کشته در تصادف محور چترود؛ ۷ نفر جان باختند و ۳ نفر مصدوم شدند', lead: 'در حادثه محور چترود ۷ نفر کشته و ۳ نفر مصدوم شدند.', body: 'پلیس راه اعلام کرد در این حادثه ۷ نفر جان باختند و ۳ نفر مصدوم شدند.', publishedAt: t };
  const c = { title: 'افتتاح مدرسه ۱۲ کلاسه در عنبرآباد', lead: 'مدرسه جدید با حضور فرماندار افتتاح شد.', body: 'مدرسه ۱۲ کلاسه روستای جهادآباد عنبرآباد امروز افتتاح شد.', publishedAt: t };
  assert.equal(mon.sameEventDuplicate(a, b), true);
  assert.equal(mon.sameEventDuplicate(a, c), false);
});

test('new rules apply to intake only and never unpublish existing articles', () => {
  const store = require('../lib/store');
  // An aphorism already published by an editor stays visible; the stricter intake never re-runs on it.
  assert.equal(store.publiclyVisibleArticle({ status: 'published', title: 'هر که نصیحتِ خودرای می‌کند او خود به نصیحت‌گری محتاج است.', body: 'متن' }), true);
  const src = fs.readFileSync('lib/news-monitor.js', 'utf8');
  assert.equal(/intakePolicyVersion\|\|0\)<|intake.*db\.articles=.*filter/.test(src), false);
});
