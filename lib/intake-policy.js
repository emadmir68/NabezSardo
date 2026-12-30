'use strict';
// Stricter editorial intake for the automatic news monitor (owner request, 2026-12-29).
//
// Three outcomes for every monitored candidate:
//   reject  — not news for Nabz Sardo (aphorism/poetry/story, greeting, personal opinion, insult,
//             ad/promo, channel debris, teaser headline, roundup of private messages, no region…)
//   review  — plausibly news but not certain enough to publish unattended; goes to the editor queue
//   auto    — high-confidence local news; may be auto-published (auto-publish stays ON)
//
// These rules apply to NEW intake and automatic publication only. They never unpublish, edit or
// delete existing articles; store.publiclyVisibleArticle keeps its own (unchanged) hard blocks.

const { normalizeIntakeHeadline } = require('./headline-normalize');

const POLICY_VERSION = 1;
const DEFAULT_THRESHOLDS = { auto: 70, review: 35 };

function norm(v = '') {
  return String(v || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&zwnj;|&#8204;/gi, ' ')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/ك/g, 'ک').replace(/[يى]/g, 'ی').replace(/\u0640/g, '')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/[\u200c\u200f\u200e\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
function wordHit(text, words) {
  const hay = ' ' + norm(text).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ') + ' ';
  return words.filter(w => hay.includes(' ' + norm(w) + ' ')).length;
}

// Core coverage area first: Sardouiyeh and the south-Kerman counties around Jiroft.
const CORE_AREAS = ['ساردوئیه', 'ساردویه', 'ساردو', 'دلفارد', 'بحرآسمان', 'جبالبارز', 'جبال بارز', 'اسفندقه', 'میجان', 'جیرفت', 'جیرفتی', 'عنبرآباد', 'عنبر آباد', 'کهنوج', 'رودبار جنوب', 'قلعه گنج', 'منوجان', 'فاریاب', 'جازموریان', 'هلیل', 'هلیلرود', 'هلیل رود', 'جنوب کرمان', 'جنوب استان کرمان', 'جنوب استان', 'کنارصندل', 'دهبکری', 'مسکون', 'ساغری', 'گنبکی', 'نازدشت', 'گارگارینه', 'جهادآباد', 'کهوروئیه', 'دوساری', 'محمدآباد مسکون', 'میانچیل', 'سبزواران', 'بلوک', 'رومرز', 'کهنوجی', 'عنبرآبادی', 'ساردوئیه ای', 'هنزا', 'سغدر', 'جبالبارزی'];
const PROVINCE = ['استان کرمان', 'کرمان', 'کرمانی'];
const OTHER_KERMAN = ['رفسنجان', 'سیرجان', 'بم', 'زرند', 'بافت', 'بردسیر', 'ریگان', 'فهرج', 'رابر', 'شهربابک', 'شهر بابک', 'کوهبنان', 'انار', 'نرماشیر', 'ارزوئیه', 'راور', 'ماهان', 'شهداد', 'گلباف', 'چترود', 'راین', 'بمی', 'رفسنجانی', 'سیرجانی', 'زرندی', 'بافتی'];

function regionSignal(c = {}) {
  const title = String(c.title || ''), lead = String(c.lead || '');
  const body = String(c.body || c.bodyHtml || '').slice(0, 4000);
  const at = text => ({ core: wordHit(text, CORE_AREAS), province: wordHit(text, PROVINCE), other: wordHit(text, OTHER_KERMAN) });
  return { title: at(title), lead: at(lead), body: at(body) };
}
function regionScore(r) {
  let s = 0;
  if (r.title.core) s += 22; else if (r.lead.core) s += 14; else if (r.body.core) s += 4;
  if (r.title.province || r.lead.province) s += 6;
  if (r.title.other || r.lead.other) s += 3;
  const headline = r.title.core + r.title.province + r.title.other + r.lead.core + r.lead.province + r.lead.other;
  if (!headline) s -= (r.body.core + r.body.province) ? 18 : 30;
  return s;
}
function hasRegionInHeadline(r) { return r.title.core + r.title.province + r.title.other + r.lead.core + r.lead.province + r.lead.other > 0; }
function hasRegionAnywhere(r) { return hasRegionInHeadline(r) || r.body.core + r.body.province + r.body.other > 0; }

const NEWS_VERB = /(?:اعلام\s*کرد|اعلام\s*شد|خبر\s*داد|گفت|افزود|تاکید\s*کرد|تأکید\s*کرد|گزارش\s*داد|برگزار\s*(?:شد|می\s*شود|خواهد)|افتتاح\s*(?:شد|می\s*شود)|بهره\s*برداری|آغاز\s*(?:شد|شده|می\s*شود)|راه\s*اندازی|دستگیر|بازداشت|توقیف|کشف|مصدوم|جان\s*باخت|کشته|فوت\s*(?:کرد|شدند)|نجات|مهار|تصادف|واژگونی|حادثه|آتش\s*سوزی|حریق|سیلاب|هشدار|پیش\s*بینی|بارش|بارندگی|انسداد|تعطیل|قطعی|اختلال|خسارت|تصویب|ابلاغ|اجرا\s*(?:شد|می\s*شود)|توزیع|پرداخت|ثبت\s*شد|رسید|کاهش|افزایش|پیگیری|بازدید|دیدار|جلسه|نشست|همایش|جشنواره|مسابقات|قهرمان|رتبه|مدال|کسب|برداشت|صادرات|اعزام|آزاد\s*شد|پلمب|محکوم|درخواست\s*کرد|انتقاد\s*کرد|خواستار|وعده|تحقق|در\s*انتظار|نیازمند|ممنوع|محدودیت|نرخ|قیمت|احتیاط|مه\s*شدید|در\s*حال\s*برگزاری|برگزاریست|معرفی\s*شد|منصوب|انهدام|توضیحات|اختصاص|واگذار|آماده\s*باش|امدادرسانی|مسدود|بازگشایی)/u;
const OFFICIAL_ACTOR = /(?:فرماندار|استاندار|شهردار|شهرداری|دادستان|دادگستری|پلیس|انتظامی|فرماندهی|هلال\s*احمر|اورژانس|آتش\s*نشانی|هواشناسی|مدیرکل|مدیر\s*کل|رئیس|رییس|معاون|امام\s*جمعه|نماینده|سخنگو|بخشدار|دهیار|شورای|اداره|سازمان|دانشگاه|آبفا|آب\s*و\s*فاضلاب|برق|راهداری|جهاد\s*کشاورزی|آموزش\s*و\s*پرورش|بهزیستی|کمیته\s*امداد|سپاه|بسیج|وزیر|وزارت|مجلس|ستاد|مرکز|بیمارستان|علوم\s*پزشکی|شرکت)/u;
const ATTRIBUTION = /(?:به\s*گزارش|به\s*نقل\s*از|اعلام\s*کرد|گفت|خبر\s*داد|اظهار\s*کرد|افزود|طبق\s*(?:اعلام|گزارش)|بر\s*اساس\s*(?:اعلام|گزارش)|منابع\s*(?:محلی|رسمی)|روابط\s*عمومی)/u;

// --- Non-news families -----------------------------------------------------------------------
const APHORISM_LEAD = /^(?:هر\s*که|هرکه|هر\s*کس|هرکس|کسانی\s*که|کسی\s*که|آن\s*که|آنکه|آنان\s*که|دشمنی\s*را|دوستی\s*را|دوست\s*واقعی|اگر\s*(?:می\s*خواهی|میخواهی|خواستی)|زندگی\s*(?:یعنی|مثل|کوتاه|همین)|خوشبختی\s|موفقیت\s*(?:یعنی|در)|عشق\s*(?:یعنی|یک|همان)|انسان\s*(?:های)?\s*(?:بزرگ|موفق|عاقل)|آدم\s*(?:های)?\s*(?:موفق|بزرگ)|بزرگی\s*گفت|حکیمی\s*گفت|گویند|گفته\s*اند)/u;
const STORY_MARKER = /(?:حکایت|درویشی|پادشاهی\s|روزی\s+(?:مردی|شخصی|درویشی|پادشاهی|حکیمی|عارفی)|سالی\s+(?:مسیر|از|در)|نقل\s*(?:شده|است|کرده\s*اند)|در\s*کتاب\s*(?:های)?\s*(?:تالیف|قدیم)|سخن\s*(?:بزرگان|حکیمانه|روز)|جمله\s*(?:انگیزشی|ناب|زیبا|روز)|ضرب\s*المثل|پند\s*(?:روز|آموز)|اندرز|دلنوشته|متن\s*(?:زیبا|ادبی|عاشقانه)|شعر\s*(?:روز|امشب|زیبا))/u;
const FOOTNOTE = /\((?:1|2|3|۱|۲|۳)\)/u;
const MORAL_WORD = /(?:باید|نباید|هرگز|همیشه|خواهد\s*کشت|محتاج|تحمل|جرات|جرأت|ندارند|نمی\s*توان|عطر|نصیحت|خردمند|نادان|دانا)/u;
const GREETING = /(?:(?:خوش|فرخنده|مبارک|گرامی|خجسته|پیروز)\s*باد|مبارکباد|تبریک\s*(?:می\s*گوییم|عرض|سال\s*نو|عید|میلاد)|را\s*تبریک|یلدا\s.*(?:مبارک|خوش|دور\s*هم)|عیدتان\s*مبارک|التماس\s*دعا|شب\s*(?:تون|تان)\s*بخیر)/u;
const PERSONAL_OPINION = /(?:به\s*نظر\s*(?:من|بنده|اینجانب)|به\s*عقیده\s*(?:من|بنده)|من\s*فکر\s*می\s*کنم|از\s*نگاه\s*من|دلم\s*(?:گرفته|تنگ|می\s*خواهد|میخواد)|ای\s*کاش|کاش\s+(?:می|ما|من|یک)|حرف\s*دل|درد\s*دل|نامه\s*سرگشاده|یادداشت\s*(?:شخصی|من)|روایت\s*من|خاطره\s*(?:من|ای\s*از))/u;
// Whole words only ("ابله" must not match "مقابله").
const INSULT_WORDS = ['احمق', 'احمقها', 'ابله', 'بی شعور', 'بیشعور', 'بی شرف', 'بیشرف', 'کثافت', 'حرامزاده', 'بی ناموس', 'بی غیرت', 'لاشخور', 'خفه شو', 'گمشو', 'نفهم', 'بی عرضه', 'پفیوز', 'عوضی', 'آشغال', 'سگ صفت', 'سگ پدر', 'پست فطرت', 'بی پدر', 'خر مغز'];
const STREET_DOG_INSULT = /سگ\s*های\s*(?:خیابانی|ولگرد)\s*(?:جرات|جرأت|تحمل)/u;
const MESSAGE_ROUNDUP = /^(?:پیام\s*های\s*(?:مردم|مخاطبان|شما|ارسالی|رسیده)|صدای\s*مردم\s*$|درد\s*دل\s*های)/u;
const OPEN_LETTER = /^(?:پیام\s*جمعی\s*از|نامه\s*(?:جمعی|سرگشاده))/u;
const TEASER_TITLE = /^(?:در\s*گفت\s*و\s*گو\s*با\s*\S+\s*(?:اعلام\s*شد|مطرح\s*شد)?$|به\s*گزارش\s|اطلاعیه\s*مهم$|خبر\s*فوری$|فوری$|مهم$|توجه$|ببینید$|حتما\s*ببینید|بخوانید$|ادامه\s*مطلب)/u;
const MEDIA_STUB = /^(?:کلیپ|ویدئو|ویدیو|فیلم|فایل\s*صوتی|صوت|گزارش\s*تصویری|عکس|تصاویر|نطق|موشن\s*گرافی|پادکست)(?:\s|:|\||$)/u;
const COMMEMORATION = /(?:^شهید\s+\S+(?:\s+\S+)?\s*[|｜:]|از\s*شهدای\s*(?:سرافراز|گرانقدر)|به\s*مناسبت\s*سالروز|سالروز\s*(?:شهادت|درگذشت|فاجعه)|یادش\s*گرامی|روحش\s*شاد|گرامیداشت\s*یاد)/u;
const CELEBRITY = /(?:دی\s*کاپریو|هالیوود|بازیگر\s*(?:مشهور|معروف|هالیوودی)|فیلم\s*["«].{1,40}["»]|سریال\s*(?:ترکی|کره\s*ای)|سلبریتی|اینفلوئنسر)/u;
const PHONE = /(?:^|\D)(?:0?9\d{9}|0\d{2,3}[-\s]?\d{6,8})(?:\D|$)/u;
const SALES = /(?:فروش|اجاره|رهن|سفارش|نوبت\s*دهی|رزرو|ثبت\s*نام|مشاوره|تخفیف|حراج|خرید|واگذاری|استخدام|دعوت\s*به\s*همکاری)/u;
const CHANNEL_DEBRIS = /(?:@[a-z0-9_]{3,}|(?:t|telegram)\.me\/|عضو\s*(?:شوید|بشید)|بپیوندید|لینک\s*(?:کانال|عضویت|در\s*بیو|بیو)|کانال\s*(?:ما|ما\s*را)|پیج\s*(?:ما|اینستاگرام)|(?:ایتا|روبیکا|بله|سروش|اینستاگرام)\s*[:：]|🆔|join\s*us)/iu;

/**
 * Returns a hard rejection code for content that is never news for Nabz Sardo, or ''.
 * Pure text rules; runs on the cleaned candidate.
 */
function intakeRejectReason(c = {}) {
  const title = norm(c.title), lead = norm(c.lead), body = norm([c.body, c.bodyHtml].filter(Boolean).join(' ')).slice(0, 6000);
  const headline = (title + ' ' + lead).trim();
  const all = (headline + ' ' + body).trim();
  const newsy = NEWS_VERB.test(headline);
  const r = regionSignal(c);
  if (wordHit(headline, INSULT_WORDS) || STREET_DOG_INSULT.test(all)) return 'insulting-language';
  if (MESSAGE_ROUNDUP.test(title)) return 'non-news-message';
  if (TEASER_TITLE.test(title)) return 'weak-title';
  if ((APHORISM_LEAD.test(title) || STORY_MARKER.test(title) || FOOTNOTE.test(title)) && !(newsy && hasRegionInHeadline(r))) return 'non-news-aphorism';
  if (STORY_MARKER.test(lead) && !newsy) return 'non-news-aphorism';
  // A moral sentence with a full stop, no place, no number and no news verb is a quote, not a headline.
  if (/[.!]$/.test(String(c.title || '').trim()) && !/^[^:：]{2,40}[:：]/.test(String(c.title || '')) && !newsy && !hasRegionInHeadline(r) && !/\d/.test(title) && MORAL_WORD.test(title)) return 'non-news-aphorism';
  if (GREETING.test(title) && !newsy) return 'occasion-greeting';
  if (PERSONAL_OPINION.test(headline)) return 'personal-opinion';
  if (CELEBRITY.test(headline) && !hasRegionAnywhere(r)) return 'out-of-region';
  if (PHONE.test(all) && SALES.test(all) && (!newsy || /(?:تماس\s*بگیرید|با\s*شماره|جهت\s*(?:اطلاع|هماهنگی|رزرو))/u.test(all))) return 'advertisement';
  if (CHANNEL_DEBRIS.test(all)) return 'channel-debris';
  const words = String(c.title || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 3) return 'weak-title';
  return '';
}

/**
 * Full intake assessment. Returns {decision:'reject'|'review'|'auto', reason, score, notes[], designedCover}.
 * `hard` is the result of the existing shared policy (obituary/ad/quality/foreign), computed by the caller.
 */
function assessCandidate(c = {}, source = {}, { hard = '', thresholds = {} } = {}) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const notes = [];
  const designedCover = !String(c.imageUrl || c.image || '').trim();
  // A very short item that clearly places and reports a local event is an editor's short-news
  // candidate, not junk: it goes to the queue instead of being thrown away.
  let shortItem = false;
  if (hard === 'weak-body' && hasRegionInHeadline(regionSignal(c)) && NEWS_VERB.test(norm(String(c.title || '') + ' ' + String(c.lead || ''))) && !intakeRejectReason(c)) { hard = ''; shortItem = true; }
  if (hard) return { decision: 'reject', reason: hard, score: 0, notes: [hard], designedCover };
  const reject = intakeRejectReason(c);
  if (reject) return { decision: 'reject', reason: reject, score: 0, notes: [reject], designedCover };

  const title = String(c.title || ''), lead = String(c.lead || '');
  const bodyText = String(c.body || String(c.bodyHtml || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const headline = norm(title + ' ' + lead);
  const r = regionSignal(c);
  const scope = source.scope || 'local';
  const telegram = source.type === 'telegram';
  let score = 50;
  const add = (n, why) => { score += n; notes.push((n >= 0 ? '+' : '') + n + ' ' + why); };

  // 1. Region: the title or lead must place the story; core south-Kerman areas weigh most.
  const national = scope === 'country' || scope === 'world';
  add(national && !hasRegionAnywhere(r) ? 0 : regionScore(r), r.title.core ? 'core-area-in-title' : r.lead.core ? 'core-area-in-lead' : hasRegionInHeadline(r) ? 'province-in-headline' : hasRegionAnywhere(r) ? 'region-only-in-body' : 'no-region');
  if (!hasRegionAnywhere(r) && (scope === 'jiroft' || scope === 'local' || scope === 'kerman' || scope === 'national')) {
    return { decision: 'reject', reason: 'out-of-region', score: 0, notes: [...notes, 'out-of-region'], designedCover };
  }

  // 2. Substance: body length.
  const len = bodyText.length;
  if (len >= 400) add(8, 'body>=400');
  else if (len >= 160) add(0, 'body>=160');
  else add(-25, 'body<160');

  // 3. A headline that reports something, attributed to a real actor or source.
  if (NEWS_VERB.test(headline)) add(10, 'news-verb'); else add(-12, 'no-news-verb');
  const attributed = ATTRIBUTION.test(norm(lead + ' ' + bodyText.slice(0, 1500))) || OFFICIAL_ACTOR.test(headline);
  if (attributed) add(8, 'attributed');
  else if (telegram) add(-12, 'unattributed-channel-post');
  else add(-4, 'unattributed');
  if (!telegram && /^https?:\/\//i.test(String(c.url || ''))) add(4, 'web-source-url');

  // 4. Presentation risks.
  if (MEDIA_STUB.test(norm(title))) add(-20, 'media-stub');
  if (COMMEMORATION.test(headline)) add(-25, 'commemoration');
  if (OPEN_LETTER.test(norm(title))) add(-25, 'open-letter');
  if (title.length > 110) add(-8, 'long-title');
  if (title.trim().split(/\s+/).length < 4) add(-10, 'very-short-title');
  let forceReview = '';
  if (title.length > 140) forceReview = 'overlong-title';
  if (/(?:…|\.\.\.)$/.test(title.trim())) add(-10, 'truncated-title');
  if ((bodyText.match(/#[\p{L}\p{N}_]+/gu) || []).length >= 3) add(-15, 'hashtag-cluster');
  if (designedCover) add(-4, 'no-real-image'); else add(4, 'real-image');

  // 5. National/world feeds and manual-review channels never publish themselves.
  if ((scope === 'country' || scope === 'world') && !hasRegionInHeadline(r)) forceReview = 'national-without-local-tie';
  if (shortItem) forceReview = 'short-item-needs-editor';
  if (!hasRegionInHeadline(r)) forceReview = forceReview || 'region-not-in-headline';
  if (c.manualReviewRequired || source.manualReviewRequired === true) forceReview = forceReview || 'source-requires-review';

  score = Math.max(0, Math.min(100, Math.round(score)));
  if (score < t.review) return { decision: 'reject', reason: 'low-confidence', score, notes, designedCover };
  if (forceReview || score < t.auto) return { decision: 'review', reason: forceReview || 'borderline-confidence', score, notes, designedCover };
  return { decision: 'auto', reason: '', score, notes, designedCover };
}

/** Same rule the monitor applies before storing a headline. */
function normalizeCandidateHeadline(title) { return normalizeIntakeHeadline(title); }

module.exports = { POLICY_VERSION, DEFAULT_THRESHOLDS, intakeRejectReason, assessCandidate, normalizeCandidateHeadline, regionSignal, hasRegionInHeadline, hasRegionAnywhere, _norm: norm };
