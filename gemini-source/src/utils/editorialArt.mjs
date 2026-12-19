// The same topic IDs drive the instant covers and the Worker’s visual briefs.
export const subjects = [
  'email envelope among circuits','wet mountain road','fire engine beacon','festival lanterns on turquoise tiles','broadcast microphone','open notebook','onion harvest basket','freight truck','civic columns','mountain village','football in net','fountain pen',
  'fire truck','fire helmet and house silhouette','emergency beacon','ambulance','fire helmet and factory silhouette','forest fire lookout','cracked earth and seismogram','mountain searchlight','road safety triangle','traffic cones','fallen rocks','high water beside a village',
  'river bridge and rising water','patrol car roof lights','rain clouds','snowy pines','thermometer in sunlight','desert dust haze','windswept trees','lightning','frost crystals on branches','fog over a road','dry soil','spring blossoms',
  'reservoir dam','golden wheat','pistachio clusters','date palms','apple orchard','cherries','grape vines','greenhouse','ripe tomatoes','tractor in a field','sheep pasture','dairy farm',
  'honeycomb and bees','drip irrigation','citrus orchard','covered market','gold coins','coins and financial curves','exchange counter','fuel pump','electricity pylons','mineral quarry','factory skyline','residential buildings',
  'palm lined boulevard','city bus','road roller','bridge construction','water tap','water pipes','recycling bins','public square','parcel for charity','family home','accessible ramp','conference table',
  'empty podium','ballot box','official stamp','two matching document folders','justice scales','parliament building','empty council chamber','illuminated manuscript','mosque dome','woven Persian carpet','theater curtain','film projector',
  'Persian string instrument','Nowruz table','memorial candle','press camera','poetry books','wind towers','school courtyard','school backpack','chalkboard','university graduation cap','exam pencil','school bus',
  'school bell','soccer stadium','championship cup','volleyball','wrestling mat','running track','bicycle','mountaineering boots','neural processor','smartphone','radio tower','connected laptop',
  'digital padlock','hospital building','stethoscope','medical scrubs','microscope','medicine capsules','heart and fresh fruit','misty hillside village','mud brick citadel','ancient carved pottery','mountain waterfall','nomad tents'
];
export function hash(text, seed=2166136261) {
  let n=seed;
  for(const ch of text)n=Math.imul(n^ch.codePointAt(0),16777619);
  return n>>>0;
}
const normalize = s => String(s||'').replace(/ي|ى/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065fـ]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const banks={
  sarduiyeh:[9,115,35,60],agriculture:[45,49,43,9],social:[67,60,69,9],
  incidents:[14,19,4],weather:[26,30,1,33],culture:[81,88,84,89],
  sports:[98,101,97],politics:[8,72,71,78],opinion:[11,5,4,87],
  'short-news':[4,87,11,60,67,9]
};
const topics=[
  [/تکذیب|شایعه|آتش بس|پیشگیری از حریق|مانور/,4,87,11],
  [/ایمیل|پست الکترونیک/,0,107],[/هوش مصنوعی|جمینای|پردازنده/,104,107,0],
  [/هکر|فیشینگ|سایبری|رمز عبور/,108,107],[/موبایل|تلفن همراه|گوشی/,105,106],
  [/مخابرات|آنتن|دکل/,106,105],[/اینترنت|دیجیتال|فناوری|رایانه|آنلاین|فضای مجازی/,107,105,104],
  [/آتش نشان/,12,14],[/زلزله|زمین لرزه/,18,14],[/ریزش کوه|ریزش سنگ/,22,21],
  [/تصادف|واژگون|برخورد خودرو|سانحه رانندگی/,20,14,21],[/آمبولانس|اورژانس/,15,14],
  [/نجات|هلال احمر|امداد/,19,14],[/پلیس|انتظامی/,25,14],[/مسدود|انسداد/,21,7],
  [/سیلاب|(?:^| )سیل(?: |$)|آبگرفتگی/,24,23],[/گرد و خاک|ریزگرد|گرد و غبار|توفان شن/,29,30],
  [/یخبندان|سرمازدگی|سرمای شدید/,32,27],[/برف|کولاک/,27,1],
  [/(?:^| )مه ?(?:آلود(?:گی)?|گرفتگی|شدید|غلیظ)(?: |$)/,33,115],[/باران|بارش|رگبار/,26,1],
  [/رعد|صاعقه/,31,26],[/گرما|افزایش دما/,28,30],
  [/طوفان|تندباد|وزش باد/,30,26],[/خشکسالی|کم آبی/,34,64],[/هواشناسی|آب و هوا/,26,30,1],
  [/شکوفه|بهار/,35,9],[/سد |مخزن سد/,36],[/گندم|غلات/,37,45],[/پسته/,38],[/خرما|نخلستان/,39],
  [/سیب زمینی/,45,51],[/(?:^| )سیب(?: |$)/,40],[/گیلاس|آلبالو/,41],[/انگور/,42],
  [/گوجه/,44,43],[/گلخانه/,43,49],[/پیاز/,6,51],[/تراکتور|برداشت محصول/,45,49],
  [/گوسفند|دام سبک/,46],[/گاوداری|دامداری|دامپرور|لبنیات/,47,46],[/زنبور|عسل/,48],
  [/آبیاری|آب کشاورزی/,49,64],[/لیمو|مرکبات|پرتقال/,50],[/کشاورز|مزرعه|باغدار/,45,49,43],
  [/بازار|اصناف|قیمت کالا/,51,53],[/(?:^| )طلای?(?: |$)|سکه/,52,53],[/دلار|نرخ ارز|صرافی/,54,53],
  [/تورم|بانک|اقتصاد|سرمایه|بودجه|یارانه|وام |بورس/,53,51],[/بنزین|گازوئیل|سوخت/,55,7],
  [/برق|خاموشی/,56],[/معدن|معادن/,57],[/کارخانه|صنعتی|صنایع/,58],[/مسکن|اجاره/,59,60],
  [/سرویس مدارس/,95,90],[/اتوبوس/,61,60],[/آسفالت|روسازی/,62,7],[/(?:^| )پل(?: |$)/,63,7],
  [/لوله|فاضلاب/,65,64],[/آب شرب|آبرسانی|قطعی آب/,64,65],[/پسماند|زباله|بازیافت/,66],
  [/معلول|توان یاب/,70],[/خیریه|نیکوکار|کمیته امداد/,68,67],[/خانواده|والدین/,69,67],
  [/کامیون|باربری|حمل بار/,7,60],[/جاده|تردد|حمل و نقل|محور |راهداری/,60,9],[/شهردار|خیابان|بلوار/,60,67],
  [/انتخابات|صندوق رای|رأی گیری/,73,8],[/دادگستری|قضایی|دادگاه/,76,8],[/مجلس|پارلمان/,77,8],
  [/شورای شهر|شورای روستا/,78,71],[/مصوبه|ابلاغ|حکم انتصاب/,74,11],[/توافق|تفاهم/,75,71],
  [/گفت و گو|گفتگو|مصاحبه|نشست خبری/,4,87],[/نشست|جلسه|شورای/,71,78],[/سخنرانی|سخنگو/,72,4],
  [/وزارت|دولت|فرماندار|استاندار/,8,72,71],[/قرآن|قران/,79,80],[/میلاد|جشن مذهبی/,3,80],
  [/مسجد|مذهبی|نماز|محرم/,80,79],[/فرش|قالی/,81],[/تئاتر|نمایش صحنه/,82],[/فیلم|سینما/,83],
  [/موسیقی|کنسرت/,84],[/نوروز|هفت سین/,85],[/تسلیت|درگذشت|سوگواری/,86],[/خبرنگار|رسانه|عکاسی/,87,4],
  [/شعر|ادبی|کتاب/,88,5],[/بادگیر|بافت تاریخی/,89,117],[/کنکور|امتحان|آزمون/,94,5],
  [/دانشگاه|دانشجو/,93,5],[/معلم|فرهنگیان/,92,5,90],[/دانش آموز/,91,90,5],[/زنگ مدرسه|بازگشایی مدارس/,96,90],
  [/مدرسه|مدارس|آموزش/,90,92,5],[/والیبال/,99,98],[/کشتی گیر|مسابقات کشتی/,100,98],
  [/دوچرخه/,102],[/دو و میدانی|دونده/,101],[/کوهنورد|کوه نورد/,103],[/فوتبال|فوتسال|لیگ برتر/,10,97],
  [/قهرمان|ورزش|مسابقات/,98,101],[/بیمارستان|درمانگاه/,109,110],[/پرستار/,111,110],[/آزمایشگاه/,112],
  [/دارو|واکسن/,113,110],[/تغذیه|سلامت/,114,110],[/پزشک|درمان|بهداشت|بیماری/,110,109],
  [/ارگ بم/,116],[/باستان|تمدن جیرفت|سفال/,117],[/آبشار/,118],[/عشایر|کوچ نشین/,119],
  [/روستا|گردشگر|طبیعت/,9,115,35],[/یادداشت|سرمقاله|بیانیه/,11,5]
];
function match(text){
  if(/حریق|آتش ?سوزی|طعمه آتش|شعله ور/.test(text)&&!topics[0][0].test(text)){
    if(/خودرو|سواری|وانت/.test(text))return [2,12,14];
    if(/منزل|مسکونی|خانه مسکونی/.test(text))return [13,12,14];
    if(/کارخانه|صنعتی/.test(text))return [16,12,14];
    if(/باغ|جنگل|مرتع/.test(text))return [17,12,14];
    return [12,14];
  }
  return topics.find(([re])=>re.test(text))?.slice(1);
}
export function choices(a){
  const title=match(normalize(a.title.fa));
  const lead=match(normalize(a.deck?.fa).slice(0,320));
  return title||lead||banks[a.category]||banks['short-news'];
}
export function tileFor(a,recent=[]){
  const options=choices(a);
  const index=hash(String(a.id))%options.length;
  const ordered=options===banks[a.category]?[...options.slice(index),...options.slice(0,index)]:options;
  return ordered.find(n=>!recent.includes(n))??ordered.reduce((best,n)=>recent.lastIndexOf(n)<recent.lastIndexOf(best)?n:best);
}
export function decorateFeed(articles){
  const recent=[];
  return articles.map(a=>{
    const coverTile=tileFor(a,recent);
    recent.push(coverTile);
    if(recent.length>4)recent.shift();
    return {...a,coverTile};
  });
}
