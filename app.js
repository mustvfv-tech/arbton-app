(function () {
'use strict';
var tg = window.Telegram && window.Telegram.WebApp;
var U = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
var $ = function (s) { return document.querySelector(s); };
var esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
var store = {
  get: function (k, d) { try { var v = localStorage.getItem('arbton_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem('arbton_' + k, JSON.stringify(v)); } catch (e) {} }
};

/* v170: HUSH مقفولة لكل المستخدمين من الواجهة. التبويب والتنقّل
   زي ما هم وبيفتحوا شاشة «قريبًا» فورًا، وطول ما العلم ده true
   مفيش أي نداء /api/hush (status/history/ask/clear/confirm/
   cancel/memory_clear) بيطلع من الصفحة ولا من أكشن قديم متبقّي
   في الـDOM — الحارس المركزي في apiPost بيقفل المسار كله،
   وvHush/hushAsk وأكشنات HUSH بيقفوا بدري قبل أي شغل.
   فتحها تاني = قلب العلم ده false (بوابة السيرفر لسه هي الحكم
   الأخير وقتها). */
var HUSH_CLOSED = true;

/* v166: سطور الحداثة/اللقطة القديمة/التغطية (وقت الحي، «لقطة
   قديمة»، جزئي، آخر بول، وقت الحجم/الهيرو/السبلاي، نوتات الشارت
   والمبيعات) اتشالت من واجهة المستخدم العادي في كل الأسطح.
   الأرقام نفسها ما اتغيّرتش ولا اتسمّت «حية» وهي لقطة: الوسم
   كله بيختفي، ومفيش ادعاء حي جديد بيظهر مكانه. السطور دي لسه
   موجودة كتشخيص بس لما diagOn() تبقى صح:
   علم أدمن من الباك إند بس: أي رد apiPost (initData متوقّع
   ومتحقق منه على السيرفر) شايل admin === true بيفتح التشخيص
   في الذاكرة بس، وأول مرة بيعيد الرسم مرة واحدة. مفيش
   باراميتر رابط ولا startapp بيفتحه، ومفيش uid مكتوب في
   الكود (initDataUnsafe مش موثّق، فمش بيتحسب إثبات هوية
   أبدًا). الحالة في الذاكرة بس: مفيش localStorage، ففتح
   عادي بعدها بيرجع لواجهة المستخدم النضيفة. */
var DIAG = { on: false, admin: false, param: false };
function diagOn() { return !!DIAG.on; }
function diagAdminFlag(r) {
  if (!r || typeof r !== 'object' || DIAG.admin) return;
  if (r.admin !== true) return;
  DIAG.admin = true;
  if (!DIAG.on) {
    DIAG.on = true;
    try { render(); } catch (e) {}
  }
}

/* تحميل مكتبة الشارت عند الحاجة بس (مش في إقلاع التطبيق).
   v154: مصدرين CDN بالترتيب، ولو الاتنين وقعوا الشارت بيترسم SVG
   محلي (svgChartHtml) بدل شاشة فاضية، والمحاولة بتتصفّر عشان
   الفتحة الجاية تعيد المحاولة من الأول. */
var __lwcP = null;
var LWC_URLS = [
  'https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js',
  'https://cdn.jsdelivr.net/npm/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js'
];
function loadLWC() {
  if (window.LightweightCharts) return Promise.resolve(true);
  if (__lwcP) return __lwcP;
  __lwcP = new Promise(function (res) {
    var i = 0;
    var attempt = function () {
      if (window.LightweightCharts) return res(true);
      if (i >= LWC_URLS.length) { __lwcP = null; return res(false); }
      var s = document.createElement('script');
      s.src = LWC_URLS[i++];
      s.onload = function () { if (window.LightweightCharts) res(true); else attempt(); };
      s.onerror = function () { attempt(); };
      document.head.appendChild(s);
    };
    attempt();
  });
  return __lwcP;
}

var GTFS = ['1d', '1w', '1M']; // الوضع التجريبي فقط
// v155: شريط مدى شارت الهدية/الموديل زي المرجع بالظبط وبالترتيب:
// 6M 3M 1M 7D 3D 24H (الافتراضي 24H). 1Y/All مش في الشريط ده.
// الأسماء الداخلية 1D/1W بتتسمى 24H/7D في الشريط، و3D مدى أصلي
// في data.js (CHART_RANGES) بيطلب زي ما هو من Gifts.series —
// مفيش قصّ 1W في الواجهة، فالخطوة التكيفية والـmeta بتوع 3 أيام
// فعلًا مش بتوع أسبوع متقصّ.
var GTFS2 = ['6M', '3M', '1M', '1W', '3D', '1D'];
var TF_LABEL = { '1D': '24H', '24H': '24H', '3D': '3D', '1W': '7D', '7D': '7D', '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1Y', 'All': 'All' };
var TF_SEC = { '1D': 86400, '24H': 86400, '3D': 259200, '1W': 604800, '7D': 604800, '1M': 2592000, '3M': 7776000, '6M': 15552000, '1Y': 31536000, 'All': 0 };
// أسواق شارت الهدايا اللي ليها تاريخ فعلي (GetGems تاريخه ميت، برّه المنتقي)
var MKT = ['all', 'portals', 'mrkt', 'tg'];
var MKT_LABEL = { portals: 'Portals', mrkt: 'MRKT', getgems: 'GetGems', onchain: 'GetGems', tg: 'Telegram' };
function mktName(k) { return k === 'all' ? t('all_markets') : (MKT_LABEL[k] || k); }
// v159: كل أوقات الشارت والمبيعات بتوقيت القاهرة صراحة، مش توقيت جهاز المستخدم
function fmtDate(ts) {
  var d = new Date(ts * 1000);
  var y = d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric' });
  var cy = new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric' });
  var o = { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  if (y !== cy) o.year = 'numeric';
  return d.toLocaleString('en-GB', o);
}
function cairoAxisTxt(ts, spanSec) {
  var d = new Date(ts * 1000);
  if (spanSec > 3 * 86400) return d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short' });
  return d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
var CTFS = ['5m', '15m', '1h', '4h', '1d', '1w', '1M', '1Y'];
var langGuess = ['ar', 'ru'].indexOf(U.language_code) >= 0 ? U.language_code : 'en';

var S = {
  tab: 'crypto', view: null, hist: [], tok: 0, ctok: 0, chart: null, ro: null,
  // لغة محفوظة صالحة بس؛ أي قيمة غريبة/تالفة ترجع لتخمين تيليجرام
  // ومنتقي أول مرة (langPick تحت) هو اللي بيطلب الاختيار الصريح
  lang: (function () { var v = store.get('lang', null); return ['ar', 'en', 'ru'].indexOf(v) >= 0 ? v : langGuess; })(),
  theme: store.get('theme', (tg && tg.colorScheme) || 'dark'),
  cur: store.get('cur', 'gem'),
  gs: store.get('gs', { sort: 'floor_d', min: '', max: '' }), // فرز/فلترة الهدايا
  df: 'all', // فلتر صفحة الفرص
  mcur: store.get('mcur', ''), // عملة عرض الخريطة (TON/$)، فاضي = زي إعدادات العملة
  cs: store.get('cs', 'candles'),
  alerts: store.get('alerts', { portfolio: false, pumps: false }),
  favC: store.get('favC', []), favG: store.get('favG', []), favS: store.get('favS', []),
  st: { tab: 'all', q: '', map: false, metric: 'cap', top: 50 },
  prof: store.get('prof', { items: [], cols: [] }),
  c: { kind: 'coin', tab: 'all', q: '', key: 'cap', asc: false, grid: false, map: false, metric: 'cap', top: 50 },
  g: { tab: 'all', q: '', map: false, metric: 'cap', top: 50 },
  p: { tab: 'assets', edit: false },
  csOpen: false, cp: null, cpState: null,
  cache: { coins: null, ct: 0, glob: null, gifts: null }
};

var t = function (k) { return (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k; };

/* ---------- icons ---------- */
var I = function (p) { return '<svg viewBox="0 0 24 24">' + p + '</svg>'; };
var ICON = {
  sticker: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9l-6 6H6a2 2 0 0 1-2-2z"/><path d="M14 20v-4a2 2 0 0 1 2-2h4"/><circle cx="9" cy="9" r="1"/><circle cx="14" cy="9" r="1"/><path d="M8.5 13c1 1 3 1 4 0"/></svg>',
  btc: I('<circle cx="12" cy="12" r="9"/><path d="M10 7.5h3.2a2 2 0 0 1 0 4H10m0 0h3.6a2 2 0 0 1 0 4H10M10 7.5v8M11.6 6v1.5M13.6 6v1.5M11.6 15.5V17M13.6 15.5V17"/>'),
  dia: I('<path d="M6.5 3h11L22 9l-10 12L2 9z"/><path d="M2 9h20M9.5 3L8 9l4 12M14.5 3L16 9l-4 12"/>'),
  bell: '<svg viewBox="0 0 24 24"><path d="M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5L6 17zM10 20h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gifts: I('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8C10 3.5 6 4.5 7 7.5 7.5 9 10 8 12 8zm0 0c2-4.5 6-3.5 5-.5-.5 1.5-3 .5-5 .5z"/>'),
  profile: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  settings: I('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
  back: I('<path d="M15 5l-7 7 7 7"/>'),
  share: I('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>'),
  dl: I('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
  heart: I('<path d="M12 20s-7-4.6-9-9.2C1.6 7.4 4 4.5 7 4.5c2 0 3.6 1 5 3 1.4-2 3-3 5-3 3 0 5.4 2.9 4 6.3-2 4.600-9 9.200-9 9.200z"/>'),
  heartF: '<svg viewBox="0 0 24 24" style="fill:currentColor"><path d="M12 20s-7-4.6-9-9.2C1.6 7.4 4 4.5 7 4.5c2 0 3.6 1 5 3 1.4-2 3-3 5-3 3 0 5.4 2.9 4 6.3-2 4.6-9 9.2-9 9.2z"/></svg>',
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>'),
  eye: I('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  sort: I('<path d="M4 6h10M4 12h7M4 18h4M17 5v14M14 16l3 3 3-3"/>'),
  list: I('<path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/>'),
  tmap: I('<rect x="3" y="3" width="10" height="18" rx="1.500"/><rect x="15" y="3" width="6" height="8" rx="1.500"/><rect x="15" y="13" width="6" height="8" rx="1.500"/>'),
  send: I('<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>'),
  trash: I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  hush: I('<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.700L5.500 9.500l4.700-1.800z"/><path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
  news: I('<path d="M4 5h12v14H6a2 2 0 0 1-2-2z"/><path d="M16 9h4v8a2 2 0 0 1-2 2h-2"/><path d="M7 9h6M7 12.500h6M7 16h4"/>'),
  grid: I('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  edit: I('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
  more: I('<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>'),
  pulse: I('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
  moon: I('<path d="M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  dollar: I('<circle cx="12" cy="12" r="9"/><path d="M14.500 9c-.5-1-1.500-1.500-2.500-1.500-1.500 0-2.500.8-2.500 2s1 1.700 2.500 2 2.500.8 2.500 2-1 2-2.500 2c-1 0-2-.5-2.500-1.500M12 6v1.500M12 16.500V18"/>'),
  chartI: I('<path d="M3 17l6-6 4 4 8-9"/>'),
  brief: I('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2"/>'),
  bolt: I('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'),
  calc: I('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2M16 16h0"/>'),
  tagI: I('<path d="M3 12V4h8l9 9-8 8-9-9z"/><circle cx="7.5" cy="8.5" r="1"/>'),
  imgI: I('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>'),
  bellI: I('<path d="M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5L6 17zM10 20h4"/>'),
  users: I('<circle cx="9" cy="8" r="3.500"/><path d="M2 20c.5-3.500 3-5.500 7-5.500s6.500 2 7 5.500M16 5a3 3 0 010 6M18 14.500c2 .5 3.500 2.500 4 5.500"/>'),
  mega: I('<path d="M3 11v3l12 5V6L3 11zM15 9c2.500 1 2.500 6 0 7"/>'),
  fire: I('<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>'),
  up: I('<path d="M12 20V5M6 11l6-6 6 6"/>'),
  down: I('<path d="M12 4v15M6 13l6 6 6-6"/>'),
  heartS: I('<path d="M12 20s-7-4.600-9-9.200C1.600 7.400 4 4.500 7 4.500c2 0 3.600 1 5 3 1.400-2 3-3 5-3 3 0 5.400 2.900 4 6.300-2 4.600-9 9.200-9 9.200z"/>')
};

/* ---------- أيقونات احترافية جديدة (ألوان ثابتة، مش بتتأثر بلون النص) ---------- */
var CI = function (p) { return '<svg class="ci" viewBox="0 0 24 24">' + p + '</svg>'; };
var IGOLD = '<defs><linearGradient id="igG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd35a"/><stop offset="1" stop-color="#f08a00"/></linearGradient></defs>';
var ST_G = ' fill="none" stroke="url(#igG)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
ICON.fireX = CI('<defs><linearGradient id="igF" x1="0.5" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="#ffb02e"/><stop offset="1" stop-color="#ff3b30"/></linearGradient></defs><path d="M12.6 2.2c.5 3.2 3.2 4.7 4.6 7.3 1.2 2.2 1.1 5-.3 7.2A6.2 6.2 0 0 1 12 20.8a6.2 6.2 0 0 1-5.2-3.1c-1.2-2-1-4.4.3-6.3.3 1.3 1 2.1 1.9 2.4-.3-3.7.6-7.3 3.6-11.6z" fill="url(#igF)" stroke="none"/><path d="M12 20.8c-2 0-3.5-1.4-3.5-3.2 0-1.9 1.5-2.9 2.3-4.6.9 1 3.7 2.2 3.7 4.8 0 1.7-1.2 3-2.5 3z" fill="#ffe27a" stroke="none"/>');
ICON.upX = CI('<path d="M12 20V5.5" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/><path d="M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');
ICON.downX = CI('<path d="M12 4v14.5" fill="none" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/><path d="M5.5 12.5L12 19l6.5-6.5" fill="none" stroke="#ef4444" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');
ICON.dealsX = CI(IGOLD + '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"' + ST_G + '/><path d="m15 9-6 6"' + ST_G + '/><path d="M9 9h.01M15 15h.01"' + ST_G.replace('1.9', '2.6') + '/>');
ICON.topX = CI(IGOLD + '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"' + ST_G + '/>');
ICON.rankX = CI(IGOLD + '<path d="M11.56 3.27a.5.5 0 0 1 .88 0l2.95 5.6a1 1 0 0 0 1.52.3l4.28-3.67a.5.5 0 0 1 .8.52l-2.84 10.25a1 1 0 0 1-.95.73H5.81a1 1 0 0 1-.96-.73L2.02 6.02a.5.5 0 0 1 .8-.52l4.27 3.66a1 1 0 0 0 1.52-.3z"' + ST_G + '/><path d="M5.5 21h13"' + ST_G + '/>');
var TIC_ALL = '<img class="tic" src="bg/ic_allgifts.png" alt="">', TIC_OPP = '<img class="tic" src="bg/ic_opps.png" alt="">';
var SI = function (p) { return '<svg class="si" viewBox="0 0 24 24">' + p + '</svg>'; };
var SIC = { next: SI('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>'), layers: SI('<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83zM22 17.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>'), chart: SI('<path d="M5 21v-6M12 21V3M19 21V9"/>'), stop: SI('<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>') };
var MKI = {"portals": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAK/UlEQVR42tVaS4wlV3n+vv+cqntvT890D91jZNyAH2ODn7GwjYlBiZTEiRELUJQFKwtYIOUhgbyLs8kC2LAIiSCRkHiIDQs2kA0CNghIhB074DFByCYBbI9txo95eLpv37p1zpfFqapbdV/dtzUgzVVNq+bUefznnP///idv/JxwNf8MV/nP82rfgLvqb+AqvwJvBAgIAtp7EVDtbVbICQBS84rOm7qTNJ9mlgCP1L81RICHAQIM0zeheszsFSXSbV7/Li6w/WnREqv2bw1hxULzuGgZa3FBoxZ8JWYOc+lsi/rPa18FhdJW46E31u7PK9F/pl2VDBzyp6VTLxqyUv+4Wn8tQiFpHgtx4TRaznLz+oPz5ls8idSS72kUmmVjTsMPWwc63c5qw5qBljbT1i1K/8gOmCwFvGmq2JWByVrNpF0AJQBSACCS9QFWk6rbn3XPep7mMpWWSLelKVhsz9DFkmq2Ceh1uaNhIc2Cz9SnLrkiKWkGuCoSnLH5LwCJcUZzzCJee0jiMi2kqmEhO7oqJqdOC0ZIGEcMg8ooiIJIeKLn6R0MiIJ0eOQ7gDyPK2RKOCIAl0YAx9eshbdtxJ3j2ByQ0Pkhz16Kz13iub08yq/34AwhXilTYrLZtk5nR6irr7VMarq/Iy8X8Lb/5zeEB2/EfTv+1CAnaysFkvDqXvnY2dH3/m/0w+fdfsyO5y4oGSRt/lCFCU0jJ8I/DeSJk//wy3GJXpqxU8TORhOi2KVhed9b9v/6Xrvvul5S9FEMmgw1g6vGhSfPjv/1ifLHL/c3exkUNWOCzaoQLVT04nu+Um3AWqAmggAFtY47GU1qrkfJJOHlcvyxu4q/uS/zlpexfa2q9aqldeuvMWj8+ceLrzzVW89ymaIqgU1PtIpi1lIfWS1trf2Ykiauhdjqo4iACEkgrd6Ai4AgIlJJdh1AYLcYP3L/6OG71iQrQswdgfLXF+KTL+nXl/TqHilsHcP1J8I917rrNz3gRgG5633ifneyv/vPj3Otl9EAVQTJYM0G0iECiQxJBBMGJ2o7mrg+7EpLNghTAbSrNtDAghkuDMPH7x49fFd/HGFA7vDzc8Ov/gyPn+WFfSea0QmIkCls9sp3X1d85E7cdqofooLs4T84drkYfvEMN/o+RMgm67HFCxNDqUVStGrDfO/XdDTMuVzE+6/d/Ze/6AEZSM/wjZ/vf+6/bLfsH8vpW5edjqqM2C207oaffHf4q9sGZfQAhOIT3ykee3Gw3ndHwyXvidjlrUMadWvZ+O/u9d7yMshb/PrT+5/9cbY+yLcyhThB+kpxAxmxPeAorH36P4oy7n/4jsE4MHP5395bPv3tEtG5eZgfBQBTuioRnP4aa25mLWsHPjm1W+hP31bediorI7zDT14efuFJbgyynIiRaSqrJ2xeQkRuODnIv/CE/8lvR5ljGXD7qfxP3l7uFcg5Zy1HuJl21/prJFZ9Apm74qHTBByIcQhfO4MxBt4xYNLNWk/TKMAZCvS/ekbjEEAA9tBpZn6s1SkhZzYwtd7s4wzjoLdvxnduZ1H0xC/Plz99xa3nlOBSHyIzgIhCBEBkNpkWwPEcT5/Lnj0/9oYo3rrtr98oR0HOVt+AzTsqW/qEyHec1GbPogDEM+c0LHxWr50ZCuFiEaliLds/5vah8cUilrHaBghv2CvdmXMCFCI3e/6WLQTJHbT07LNyWMUMIraOuVq9h99cdOY8DYgJnfTW4/sfujneeY0fZEbEvTI8dW7878/w+Td6x3MrBRoIPnfRNcbxNWuWAgWMVy4uNNfJqBipMqkBWBlDavSG3bHuf8vw7x+w7UEP8A1u3bYdHrxh/Jn/HD7x0mAtNyPMWMSJ+U9WuufAA53yqGz5BSUQ6LTUerGJDwXIDI4oonbWh48+wO1Bbxx9y5rgOPrtweDRB9x1x0dllDOY0eIkvJR8usOwkLMuC025lLPGk82wkGP3DCAHeENRxoduwtagN47ITC++MTrzSulod5xy167nRcT2oPf+m/a+9FP5nFabX5WfSPj6yLTIpazfraUx5rMQl3jYBBvl1DFK0c9065YJ5ond8fgff1T+7LWeAbduFf/0Z1zzuYB3vskyrzgdMqOQTDnOdWG42O/3R3PFOoq5DqE5sp8OhDi/h5d381NrGYSXd/n6sFw/AQC5t2RlWHLvJxbnET0rv6pHaYSZ0hUk/k363Fi5iw0TZlQhAMhMNReI0KR/y7OQlGYQf8fR6frmY4epbKJoa3NFkZNQQ5R1XGk2h64mVlTppt91eD3BnTphaTIFCzixBqNAsvaBLNTGXQRJJTRL3FaFukkar8AGFkXN1ASXOBP8oOobmMRZ1AoqcDI8UUqyifOojrvF5lgOvwtBntQ88dQCsRWZlHEdCANJGpX4ItYsHCNJOgqkJo4JIwQqXVc7/kfRSDMozo3QLeTnlVNMLrlzHRGAq43b2FrbIUquOt76ApIR7ybwx8rBFk1wOgIKrQhDxnYopmIqM5rBkYyxkYFS6PfIiGHJUu0gBpxVcj+JQVDmYEbp9yHEKT/DKjIDJkE2h2gVV2yt6U398Yt7DtR1a8WbBy5FfAg4g9hoUzXurjHS3MrG3CIqG5ifIzqs9EDtgwqAM5RiWj9KWwP/Dw/E/3mtkOzObdtay4KSqaMY4dg4iqzVACchswUkzaVnqTW6IPVk7KgbI3KHi4V21ovTm06AkQJv2OjfsDHBhKR6b960nfXR2d2B92jjhxIaLAWgGv3YZel5jt9BT2drZYyXivLmE8NH7rGNXq4Uu9UM4AkSTvTyT97DGzeGb+yHEDtRcVIr+Ya1Dc/D5Ee6pkTHnOYHbrJ3XVO+dycbeFeqyrpJ8dVh2C9lYO651afRAJbS6ZO9T70v/OiF8c46W7kFulYcbTFJnGUhzUmnLN0AK80USQPs9q3e7VsQECTPcKkIP3g+PHkOL+1xXDoSuYU3r8d7TumP3upO5HmQDbw9eL3vmhMyytgyUXSo1JN3bcXHQ1WHOKJUJFyY5GLgGInw/efG3/yle+Fyzzt6o1ES90u8/hqefiV89zfFX948/OOdHHBBFfVR8IwhRiMNdNPpdC3XzSvDqIC+x7MX7Jnz5S0nkxJTlH7x+uhb/8v/Ppfn5jf7VTC8sg0cegThXh8N/u3M+LGXxh88Xd5yMrPk1TA+c2H07AXXz+YkC3kQffzod7R6YgZFwDE/uvtU2Mi5V+KFXfzqgh9Fv5aRQND89L4jQOwW6LnyxuPjneNY87ww1lOv2OWylxu0uibmx753lNioEUEalpBEysz6RkdEHWDHEDAiCvtBIcbkgw08nU18id9HtYoAR57o1XkSTWJYPEQyG8RaRtYMH+OKmeYrVfAU42oQPJW4bjMMj54js6u7Zs57EQcEMrAgi76gfzWfVk6iHjyKM1VD8rJFFS+HLmOY/Xq0IMOqowiAXjxMPHHxHXCe1pytqVgSHOTSYonlZyV4P1OBE4ik5UOtemNd8jAX3SOr/EWsrc4m1WtzTPGqpCZ9CqzeY2PSzV0i2WBCAMQqoZrWnY4LJQqsu1VrZb7nGhfJCLN2kQrrgfP6k90QIJfFAtWkjlgdk3Eyj58ut2gVjVDdrPhMgVATPK3KbTRJZrXNK9WVK+1ga1WSVJeecHEBEhvYJaDKGWravZsLozxs3RfbJTKH7798yJJGLqiV0FIxWy6HPEhup+SThxB1Hpok34kNYAXVyFXubMkSXLH/PIfmKi89vrprj/8fYfGiLJQ59pUAAAAASUVORK5CYII=", "mrkt": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAA8mlDQ1BJQ0MgUHJvZmlsZQAAeJyVkK1uAlEQRs8tINrQIEoa5AokBFvJj8CQNmwQLBVkd/kxBTZ3b0JfgKBrapuqvkHrsRiSTap4CAINurmL2BXQhiMmJ9+MmBkQS4CLMozGSpr1qtG2OgYxbNf3OI2A/beuEBSbKpX5Y/YYl7JtdYANkB2GLpLanYPntE+Vp0AUtLue1F4G0rJl1kA0AGMYcyfmvb7vgngCutFtkze4+4HES5Q5r/A1h9w6yvLvkJnBZxBlu4fwXnG7UP1npZP7UgXPlnbYTuiHDgaw/YBrC25WcPV42CMk5Zv16pl/+o9fctg2hHqb6+cAAAmhSURBVHja7ZlpkBXVGYbf75zuvt19ZxhkUxSCSEAUA0Yc4wCKogFFjKiYiKUsFpYRCQpoDBpEMWoiasmiKAICMRkjMiUoUjhigoILymI5DItgkE1gnAHmzl26+5zz5ceMRBOcDTRauedX/7jV9zznfMv7vU1mU3P8kJfAD3xlAbIAWYAsQBYgC5AFyAJkAX7Ay/pu/sYYsAEDAANEBCFA9P0GYAPNAMOSLH2CQxAEYjCgGWnoAEyQ4nsGwAyjwcS2A+ESbNJJsWUr1pSaHbsRBJTXRHc6WeafQcefxFBGJVha9D8GYIYxYIYULFwIT4BFWRmVfMj/eFe98Y5eVxqmUwY1IQQpRYtmcmBfZ+QNTteuxhwyYKJGXQUdzUh5+LAtC+QRHHAgd+/C39foN9/Sqz8KN23TxhgQYi4xcxgCBq5jZZSxpFERH5dn33Wrf9evhUlpMDUiKxoMwFxz3oJYOgSfICh5iDZs5pWrdfEqtfojVXFAAwYEzycpUFUFMDfNE6e0sXrmO4MG2kuWqUdmVPm5CEOjArrlhpxpf3A4HZEhIb61EGKG1hAWS49kDNCyYp9YuVItf0u9+6Eu+SRKZzQAO4Z4LgkhwoDTSQB0QUHs1I6yspJmT4l5XohAnZtv7dkff76oyvOFJTHjz1WOjD/xoKMrNXPDqlN9AbSGtNluKnRKfrwNqz8wy98NV7wffb5PMTNAXhxenMKQowBRwICJ+/bUx3NWrYzanCgenOZcPzCY+mxw8zA7Fukdn5uSjZGUpDXA8OI0ZW7SjonJEy11UAk0IJbqBWA0rBxUJqxZT+lFy1IlW3TFQQ0YaZHrEzOFIaeTbMdE86ay4MxYt9Ot/eVm4atBVULPe865dnC09R09Yax1/pXJF4uCM7taM57wfnKqXF8KJwaloDVcjx59JuHFcieNt1SFEqK+DFZ9di9zacNGMWRcem1JABjLJs8nhshkOJ1i3xcd2tindbRXfhAWzWjSs7dBxqCF9dtSa8A1mZYt8ORke/EiDB+JXw5wps9Pri2NOp1C8+f6e8u4eGXai5OKYAQ8nx6YmojFmtwzTqhyU0+GOpLYGAiPP91tXXxt1fZdkZ8jjGHDYAMYOvXHdqLK5MVl8YvxVm3MxPuj5aui1ws9EZmiZXT2udSyGXpcmpkzxe3SQbqstpeLgl9UJdKRicTCmbkXXiR+1ie5aXsY84TWLAkghGl6dEJ87EgZVWhL0jHQQmTJux8Otu8K/RwRRWwMwGAjpt+ft36pv6Io12guWhIg0vffYTdvKofeFrrtrDffU117Jcv20eyp7k1jgkygpWM6tTf33uZFgWBhbhyX3LGdX5qf08S3tTZSwjCY4Xg87oHk8y+SfZzU6ujEnDGQPn9cQi+/EdquiCKurkVEUMq8tDSdSnG71tHC2d6zhbx+PUGoF56OlWzWD94XzHou1rePvbRY9eiHAX3lNTcH5FuHynjUMOvlWTlNXKviUDRoePqk1jT/SU8FwmgQ1bzcsnncpKpPt5GIw5ijAGADuOLttToM9FcVizFwPRS/nRk1IVJKdmqvZ0625vyVKw4SIrwyPz5tdrSoUC9eELvlWsIX+vZh9vvrwtHjw7w21pxC0/2n4u3Xczu3dzdvz1x9Q/KKq+xnHsmFJlBNubMd7C8Pp82JhCvYcO0AcuIo/5tvgKVPS4ppxXuBbeNrr2I4Lq35KMzxnJ4FlCNkqxb2nn04eEA2zTMX9baG/ibd/zy7dVtevpw6dKSfnx+77Z50y+No0GB5061h59Np0kSvbKcoWpb5bCsUi9XrIm24OmuZwcDOzzH88lg8btjUls215wABYHOE3zCgNRwPd/+paskysnK44oBp34ZO66aeX8Bndxd3jXYuH5KugrVtNy4fEnbvKYoXxe+dHJSu0/NmuGPGhTOfDlu2lDGX5i5I/XFqZWTM4V0yQ1q0Z59as1nDJTaNL6NczfCVh681ZkFEkoePSa58Ld7tTP3cX+jOsXxZP9w+Xs2a43yw1lx5daZ4hbdth7qkf+r1xf7c6fHhozOX9TfJSN85KVPdtl2fqiPna4EhKDJm206+2CLDLL6licwYWDbKDqjrRgQtW4te55sRI1Xns0TbNhgzOij8m6eFGT8muOf3OQeS6NYj8cDjmc/2BlNnJnbujfw4uT4BpPV/7v6waE2ljraR0X89HEFieHGxZkNm+C2icEFs0xZz1TWZornxAYNT8+eoEdd7w0YlFi8L95Spg5UGn0WOS15MaI1I1aOAW1RNclQh5LqKqDaFpRT7cXrhldTpd4sJj8U2lgZXDE02ayGHjkr4HrGlS7dBWoi5VH1pStVHOBKAticAhqhWhtoAiAiau3QSzFR7PVYatkMPzUht3ILN28O1JSFAjotQsxAUc2sUeH0lPkEp06q5XdCVkNZCUCMBhAAn+YJ82aGd889dge18IwYzIKAMF76aBNj1CQxtanoTc8NSy7YRZnDjr9zjf8SqAlI2tpERQYfUpIWZMMo1murwERiC4MUR80hraNOYqiAkHAfJBJ/Tzf3dSEtX1T2kiTrfqA7y0ME0YrCfTrIl65h4lGpAqBw+JilhSTAjSHEywRf38hbO8vJ8jYjrHNDqHimZwYIzZPUbnFm1Ju36dKSq1/BZttoaAqKIVcQA+Z7M72pfN9AZMki6Uqk01R48DZiJjYaM45OdsvfVVfsPRLbdeAYhIAgMRCFrBUA0a0rduzh9+9j9e1mdO7LwDB9iNiBZZwltyFCvItjN8VqxvOLGQ8KukaUNPW8AQcisAFBennVevj3gAqdnAZ3RgRFjBMakoTVJ2YCxuAGuhIrYbiUfm2LueCgR8wEmU5dUFAJCwBhEERvFgGh7gszvZve9yL6kQLZrx7AZAes0Gw0hGmxJNMyVkBZF5XrsSFlemfvw9IS0TcwhpY9wFTVxwsgEDAOAWreyL+zhXNbbOvccOuVHgMVIaZNgzdXFjazGOmwN84Wqha5sIp6eZ+57PL3vi5Assm0SVH3pxMzG1BhYgOh4siw42760j9UnX7ZqDQiDtFEBwUAI0LGwxhtnbLHME5s/EU/NC19aGu7dr82/aydJSe3aWv162f16W/lniRNbM8BIGR2QAcSXyXCsViOtRaXYjgMx+cUevP8xb9jK5eWaQMefILt1ovwuyG0JsEGaVQAwCXlszPRj6Y1Wu7mWw/AIlvhKM2OkWYdk6Nif97F0p6t3ZhSZQ2A2Xxbt6o8XJKzv6OOPdfQN9ct+SUD2G1kWIAuQBcgCZAGyAFmALEAW4P8K4F/3YtA7aLh60gAAAABJRU5ErkJggg==", "tonnel": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAANwklEQVR42u1aeZRU1Zn/ffe+pV5VV1ev0A2KQQXBBURtwA1cACVBOxLFGSGJzLhkhjGaMcc1UcxhcHRcmBE9JhplIuMS4xYdiCioOBgVVAyCoGxRlt67qrq2t33f/FHdLS54utsGkxnfqfPOrTqv7vt+99t+33cvVX5rBP6aL4W/8usbAN8A+P8OwNhH8xJ9chf55P6XDkApaAURBCxhSMIEgiLRGoYGEUIG818eACJoDWZkc5TLEYBohEtKxLIYgOuqTBb5vCJCNCqxqBSR9ItO+gGAYcAP0N5K2pAjR/qTJhQmjCvUDg4cB5bFIuL5Ri4nuz/WL7/uLF/pbNhkiKAsIVojDL/y2n3FTKwUUimybT63vnDp7PQRw8PtO40PN6nV79pbt1qpDoGgrAzDDvbrRhUOPowPGhS+s868d1HJ089FglCVl0kYfiVVfCUASiGdkTNP8effkDxgEC96NPKbh2NvrbFRIMSlZkBQWgqAUmlpbNTIKERl7Fh39szMrBnu5q107U2J51c4FRWiFEIG7WcAWqOtja6ak7vxZ233L4rfMD/e+pEx/Gj/3HMyU04pHDWCI07ohwLAUpTL63ff18tWRB5/umTrOrPmEH/ez1Ozzs/c92Dp1TeVGiY5tvhhXzD0BQARlAKATJZOOcHzPLz4nHP0Se7865Pjx7ltrfTcMmfN2/bGD81kShFQVsYjhvljjy1Mm+KWJnjV65Frf5FY/6Y1aVph0S9bt21V515YncuT4/TFJXoNgAjMSKWpJCZRB02tKvTl9nnpH1/a8dKr1s0LSl96wYGH8gODQ4aGVVUeBM3N1pZtRnKnhs2Tz3Cv/UnqpPHBHXeXXPOzxMAa/sMzjYrCyfWDXJ9sW3qLoXcAiBAEZFl8xy/S9yyKvrHGGjSQH3mg5ZCDg3/6SfkTj0RLanjORblzz87U1noVCYSeApSygrYUdu60H3ky9qsHo/lmff73s3fdlly/0fjeBVV5Dyv/0ODm9ZnfG2A7QtQ7n+4dAK3R0kr3LWifcpp78qTqrI9XnmvM++o706sbPjauvDJz3ZXp1iQ9/4L9+6XR9zaZ7e0KQGV5eNRIv35aYfLphXgU8/4tftf9JUNqwmd/2yjAxKk1JZasXtXw5LOxy64uG1DNQbBvABgG2trprCmF3y5qmXDmwDfesFetaIAhE8+ojtnqvxa1nDTenXtz6YJ742G7GjzCHzvGG3JAKEx/3qHffMfc/YFhV/B1P03Xf8e/4O/Lt2zX8bgse7Kho8OYOGXAaafnX3iqedr51ctfjZQnOAip/wEQ4Hry1oqmpSvsy/+x6t/vaZtRn607qbbDlZeWNFkG6s+v3rLenHZe7qrL0nXH+LuaVCYLCOJxqR0QvvZm5JY7S5c9GykbHJoWiFRTC4bU8ppXGh9YHLvmyrJf3t9y4rhg3OTqiANIf7NRw5C2pPqb6fnKymDeLWXHTsxfdlH6kivKd+xQTzzUppSccMbAxha1+NGWpxY3b95mTqofcORxtaPrakfX1R5ZN2jydwfu3KWXPtHy60XtLMrzyNDh5InBR7vVP/xz4qdzkqPGuzfeXD6oNphRn29PkmH0qwkRgQjJlFr5XMO69fYlF1W++GJjwcO0bw+45ob0NZenxp1es2WbXvpE62HDvBnfr3p9pX14nXfed3OHHeqyyKbN9hPPxDastk48xXvsoeb3N1nnzCyvrJDXlrXefGds4R3x5Suaczk+a9rA+x9oPXyEN/GsmrIEi/TIm3sEQGtksjRymLf8mYbTzq7J5NTalY2n11dv32KuX7P75/+SuHthSbRCzjrTffNtvW2zufDO5IUzOz7crNeusxXJmFHu0KHy7NLoxXPKonG8/UrjipX2D2dVzp3fftGs3FFja8ccV3j24baR4wZUVvFLTzdMnl6zfpNVEutRSFU9jJ65PE08ye1I2W+vjlw8M/PBZvrjysjsv+tIpeiBRbFTp3hTJ3uP/c5ubNTPPN56ztkdM35Qdfyk2tk/qvrhj6rHT649e0b1mKO8VSsaclmZPqty5nnZadPzt95WalvytxdkVix3djfh8kuy77wZSSbt0052czki6j8fEBESqRtTePl1Az5OnVB4eWUMLLOm5xc/Hs2n6LZ57dO/nUOWbpmbHndMYeLU2iXPO1YEIw/3hg/3QXj5NfuEKQMMLb9emFy9MvLYk7Hrrkzl2vRTS+z6qXn4uOvexMe7DfLx8h/NY8cUFCA9Swc9AsBCdgSjRnjrNhjRSq6sDpe/atUcHAwdEix5wRlxtD/sIPfWhbFho/2Lf5C99IqKzZvMujpv0b3Nq5bs+J+lO+++vf2wQ4P2FF1xdWX91MKwowsL74sePrIweLj/+urIkcPCstrwV7+J/eejMcTl/U3GEYf5tgMR6h8AROAA8RKuqcT2bebAGi5LyOYt5shDg5Z0uHGTcfxYzy+Yf1przb4gt36jWrIscuDQ4L7/aD1nWkt5vFBdlr1wZtM9t7dXVMjqteaH2+nUk701ay0VmnXH+Os2mKWJoLoytEx4vgiwa5euSlBJjIMAPbGiHmkgYCqJimFzY4suT4QRhWSaqqs5k9XptD7wAO+jRkgOow/Pb/+z9pN6+tT86FEpL03CwgG8tJx6SvvkiflUk3YLGDrE95O6qV2+NSTYuUPlPa6qYij58cWFijJpaSPTChw75P7SAABhmCYrgusqrQmQIOSIKUoxi2gNLwCILBP5vCLgoKGeCGuSIm9VRCLB8KEePOXmdGVCwCh4YtlhKmVkc1SR4LK4zJ/bdsAgr+BqrUCqp7msp4lMIHs0FkgR5QoqlbLARCQEAZFpKd8jAYhCoj0FECLYUQJQyIsTDUFwbLIsZPPKdVFVzmGAjiSYpRdJuPc1cadOgwClpbxilf3B1koBAcVGgxgGe4Gxx4OfXipNAHwW0wCAte9Fd+2ywOwFUhpnDmFoUUSyf4p6pVBwpaFRYY83KiIWASBCzOCuDkpxICwAWBRBEJfZcxIgOHF4ruk4Ekpx7WV/dOa0lnQHTRwfPrAwBZbOBhYVRRcAWolSsGwoG8qGZUEpCBdBsgDwafSRXFsTeh4BhmmG0jnJfmmrEFHgUe0Af/SotDIqOgN2Z9AgkLQnjY93RDyXtBYAQUgRC80tCorBFIYKedy3oHnx72LzbrS1FoBIqMv0ZJ8DEIE2pbFZb3g/JntEa2YSIUT5wYdLFz8aD5k6V1SgFQq+ICp2hO08A5LJatcjkICK7F8IBKL9ASAMkSiV5a9ar75RIRpEAgEgzDAUoFQ+J+2u6i4OiwPbFm1g4+ZoMqXMUqmfWel65FQJc+j7CgTpiwX10YTguRgymMcd5z70cFSEiACmIBTDCCCiNGxbPq+3RJlcP79UEewSmXCit2278da7pHXgun0IP1/NiTM5Gn+sO/e6NqVEREAAIQxFG52ydkeh7k8xzBgGtCGuRzdd2zbptKyfJ9Mg3wOhx/StbwCom5cyiTJFKAxRcEX24CvCUKT2ZgeGgWSK5l+XvGpOxk+S60oQAAqklM/SVTXRvgIgADOcCD7Yps6bXZFMGaYlnyZbIiL0pfNxiIMPKhx0gIeAtIKizthVzIP7vDstAsNAJkv/vcwkfJoqEiAkIvhyDkNwC1Tw9oiXCorAXNwOkT54sepV9vVcGljNN1+fjdgiTJ9TUnE66n5eFcmc+tQkij5rmGAFQEB96FOrXgUf18OQwXzNVcnSeBgEn6n6iKVI4QQQRZLLIZ9HLke5HCn1RR4qDBKQsHSG/33oA92PMyPbLl8oTveKakXZnDpmVPDUw01PLm4cdYSfzZHWe9tJAwuIiLqz+b7OA1oXWYt8vvIkEhCFLLaFhbe2jBqdBFAel0nTa4pk7jMUXREpkAhAkCJn//o2+UgE3VZlGnCckD1AkRNlU4H3FpxJhKWvQah/94kFAEPE1GhP060LKpRpsOh/vbOiIwdDy+fEL+JV3BXH9hOd/hL5qSs+CiSTVUUpW9sU1F7WmATU9+XvNwCfiN35hTik444rhBJCh2NGuYFPn+1UEQSihAjEUqSiX/dGtwDFTMyMqCMTjs9rRYCqO9Y3NH3WR6UbuhSpNNAXQmf0m/GDiIt1CTFL1KEF91SUxBKkqKlZx2LC/Gm63GX01MniRIRFes2p+1UD3a8nCkM8/nubGQKYBkpKvpBqdtLY7qMVX7cJEUhxdyQpL5Puwx576zMXM7cUs7Ds4zwQcmd7qNhrKJL+PQYSMoRVV46jLxSauZO6cddZCeZiJkYoxAIRhLwPAChCSZSVEmGKxhgkhkbEYQCmKY4jAEUsEeEva44IOQ47eYEg6rBhCkEcR7QSRRSNQiloLSUxJupXAEqh4Kp33ovncooFb/8pFoSqNak3bIiBeOcue+NGBUO2bI8AUJr3Zs1KywdbnXRaw+T3NkR3N1hMWL8+mkxpN5C33nXyBZ3Jyrvr4r5HpPp1k08EhkYQCgiGpmLr2NDwfDE0KRI3IEMTIQxZ7a2zKQKtAIgfkm1IyBQybJN9VsIwdedpA0PDD3u6wWH0mEuLH5IiAuAHnZze86E1hYxQlKGFWQCl9s7qFRXtmwwNPyAQlIbrK6VAJF5AxcrBD9HPJlSEUDyKBeCTgYZIsV6RrsGX1SSCT55RuksnuvgX6hpAqV4UNr0rKb9w8Pnf+zBJb+f55tjlNwC+AfB/BcD/AuGvD+3lB7i4AAAAAElFTkSuQmCC", "tg": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAABCGlDQ1BJQ0MgUHJvZmlsZQAAeJx9kK1Ow1AYhp8DS/gJBMEEAnHExAxkIAhiaogGRwok61DtWVeztc1pCTcADoHFkRnuYLsF3EhIECguYSEBTU4bcmbKq568ecT7fSBeAGotGMW5dp2O7Ho9ufKJQFDEV1lKdQT8vJfu294/XlXW+mGmgDnQ0F2vB6IO1KOSm4aDktuGb/I0B3FmWF+4JyD6QDNa4GCBVaqNfw+0R8NrZXezEcaX58AqsEuGi0PH3F8qyRiOv2H5wXbBI0zvYOfDdo0n2LqFycx29iepr/2iqgFLgwF8PcOmB9uvsH7194iKbbLY5pCQEDEkRHJKjGIfySEtDjj6BabWPz+CHaivAAAGhElEQVR42u2a7YtcVx3Hv79zzr135u7O7uxmd7upzWaz2ZjSClYlVFLWVldbJW0o9a2Ipf+CiCC+EKHagC8qEeIDgoj1CYr4opUiCDWCSZvaGJI2tEkT22yyO8nuzszO0733/L6+mGyy2bQl2exDAnNeDcPhzvmc3/f3eEce+O0U7uRlcIevDkAHoAPQAegAdAA6AB2ADkAHoAOw4uU29ucFMAYCIel55wCIwACEJJ7NlF41sBIHBuTtDmAEIpJ6VDI16u/uxqcGZLw3ODmXHjzvA2t5kwxu/aQiJEwjYyvL+iNObHGTI/HElvxAPgIApN98uXT4gnaForydAERgRRLFQosi6Xgv94zmJkfzO/tjwAIgkHoNbbC1Jzw4lXbLzQnJreWVAyKNTOuZ3xT4iRG3Z6zrkZGuvAsBUZKgERHAiQF8OfFGZON9oB1YPFFNQGajPfrYqNuzrXjvphxgAOPZxpMlVqJXf7HunTEb5gPSji0iTZVG0+eM332XPL49/6WtXX25CBASSorAyvUyk4VMLzbUGQdsBIAVEFLPNM38QE6f3B7s/WTxs8N5Kw5ApjQCQo0xAhAUXIUgIYJLdV9uwhko11FC7XCukEpCZWtnEXtGu/aMR1t7YsAS8KQRsSIKWpFa0jg937pvsGDFXgUABDhX9bVMwuCmM4FbcTg3Ii2PhYSxSx8aNk+NxxNbCsVcDoCntvdYESUNaEXfmK5979VqMWy9sLew9FHtA39QyVpeciH8mgJcji2Qhmcz9cP57Ikd0d4dPbuGYyMWgCcMYMUAUNCTTkyllfzy2NyB/yaDEZ6fHAZsWzZL1/8WEl3TWkgAa8QT1ZTUbKxXn9gWfW2sb6wYAo68opbL+5WEwIn+64Py8/+p/nPK3VfELx4tbu/rUrZv4eqTAb5fVWMEXBsAI/Aq5SYj4z8/iCfH818ZLXRHIQCvFKERsYt+SUBJK6wkyYE3Z//wti8l4ac3Jfu/2Le9r+BJu+TyCRjBQpqdW1BnDLEGtZAIaim7XfLUWPD1HT27NkfWhIC0w7k115yGSmPECg5NzT93uHxiLiLCB/pbP53s29Zb8HrN/ishaLaelWp0xmDVAUTQ9PrgEL6zq+/+wW7ALMaW5eGcQKYaGC6kyc/fnP/N8QwmT+G9xcbPJofuKcSeXHb6RQ/252tJOWHghKtbjQpASh767BeKn+guNDO1hk5gr0v47eAdGHn9fGXfa5UjM9If5yrN7DMDrf1fHhqI42XKWWaCM1Xf8C4MVXVVOzICArbU/upo9Wx5IeckMCIiSnhCCSU82TZIM6vvPzLzzCuVo7PBUHc020h2D/sDjw4PxLEn7EcWOQLgvXK2LLutmoQIBM787qT/+/uXJjZXJkbi3XdHvVHQrmqu7Do6Xd13uPzvGSlEUdHqTC19bIvue+Su7jD0+iHKWVoFAXp2PjNmJd3MDUYhFiIzl0Z/POVfPFW9p7e6azB8cLPb2Rd1hbbUSF46XfvLu2k1C/tzAHixro+P4scPD+ZdoMDHnB6AEWlkenZBQ2O5dnlAicgwlzOkvVDDn+b9n99Je6Na7KTalKqXQhgVIiql1sq+OqLPPTwUuZySH3t4tBPC1EJ6qe4D43TNLLDopgTAyCJvhXApdT4xzqEvhCpBND1Ge/iDhwZzLlLyBov798ppJZU4vOkyboVjFSUywpMWEloK6BevLvMcjs1AHHq9IYfkZYAs0RV0Mrc8FyKgSzIniTiQIzP+9ydK1qjwRlpbAjhT9pedeWMHWwQEal34w8PpTw5Npz41gvSjIQiIoOXT0/PqnCi48ZM5QowwCtz+Y/r036bfnZsPDJX4cO8kDKRUT8/VfbhiAa36aJEEiE2xe71kv/FS+cV3Zo2ogNdbov3FdD2bayIwQt5Os1Gv2hOh4XPffbX+/YPTlVZiBNm1hmh/PjXrGxlXVEev8XA3UzirhVz0wkl+6+XSkQvzzojyarZttwEn51sUuQUFreV0Wgml9sfyVtk980r118dKAi+imWpbUVR/vOQDY7liAa3DeD3zKASADZ89lHz7H9Olet0ZYwRG8Np07cQsYmf8LQCsx2w0Iwy0GLu/nvHHL80+fX/jc8P5Spr86FA1kzAQkivXkKznH56ckVqGNE37I7aUCcO8W2EFsTHj9UyZt4hd0FQYg7zwFk+/Ae8HlABpl/Rxd+QrJqLzkq8D0AHoAHQAOgAdgA7A7bD+D3EoSr7lLugOAAAAAElFTkSuQmCC", "getgems": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAKP0lEQVR42u1aaYxeVRl+3vecu33bTKcdaKHbUJa22C2BAgkgUgOKhBgE8QemGP6ghoi4gPwxuCEGJEpADZCAoEkpISaIWiNlM5FN21JaqLa0HQtdme1b7nbOef3xDcwwnRm+KTMYkjk/783JfZ/zbs9z3kuHBgQf58X4mK9pANMApgFMA5gGMA1gipYIZOq7vJ50o50DCAQwgwD5WAAQgRMQ4PsIPSiS3EpmYG2rThaBABAIwASijxCAddCMciQW7q1DZnu37Piv7DuCw33see5HXwnKEVs7pk3WAQKl4GtoBUVIMuS2VQwfCoBzEEilSEliN/wz3/CybN6lequecaQUjKU5MxLVDCIa3XQilCNoJbXEHeyxRwbQV5NT5/LMNs+YljDoD3PwvkYYyMZNyUMb6NXdGqLDEKUCiMBAPcPxHVwIybmR9jdDrhLBitu8K3/mVbd5J95+RzUS1Vuz91zvLuxEfw41dQCMRbkgPQPmh7/LnnwxUKTLBRDBWTg3WN4yI8e3u8CnegKm9yH3FMqhe3F79vDf8NIbOs59X5OvQYz2ItpL1lrQ1OWAsdJelG3d2S0PuF37o44SD4by8EVwVk6dC0+RyGAIEWCsRCGlaf7j35vH/66t80ohwhAiICAzKEV2VpszFpiiHDAW7UW88u/s27+hahzNqlBu5OivOYfAl+UnkbFDD3OLUkT7e9Kb7rdbdoYdFSaCtc1iBWZkBifMdJ0VLzcgSCsgeKJxXy5gW3f6rV+jkQaliDIzSoYyI82w4DizZD4n2WD8WIdiiLePpF//hdu2J+psZ3GDpg/6jJDnsnKRFCM2DtRaGZoAACcIPfQM5Lc8INUkiAKYMSKVCEkuF66SjrLODYjgBL5CLcm/e5/bezicUaLcjOxxziEK3AUryFgingIqIQLfd3c9bna9HVQK74uNEdZnBjPbss+dxY2UBtNXEIXurvXmtT3BjDLlZuQupVCL5czTsuUn+bWkpfozMQDWoa0oT21K/vSi31Hmoy0Ybkq1Ya84z500x0tyMMM4VArYuCl94gXdUeHMjH46Wtm1n2ZmlolQqFb7vFKIU/vQX5hJjcNvFKPawJL56dVrdK1BTHACzYgz+9BfidiDgI7a7mn0DrjLz83PWupVG1BMkwzACUqBPL/VbN3jlSK4MQAwwToold18FVcKXm7BBBEUQ3nh9Xzrbq8Qvtslhi1fo7cmy09Orv+8aiQ8EeNbBkCAE/fnV0REjUUwiSBAf8Pc9EW7+jR/oA7FQ6+e3iTGMr9/rwC+Rk9VFnTGt1+rQt/P7ARoXKsAROB72Hck37JTRyHsUeYLoBVE0F8z37kyu/KTYV+N9bsNRmv0VN2W3RT6NDy2FUMxDvW7xfPie65XJ8wM6ukQ5smk084h9LF9D3qqqlwYGQNE0ArVBjSn3/+yu/KCqK9GrN63d9c+c7BXewpOwARmOEEthhNz+bnpjV/wS6FXjaHV1OiBJkHfsU/sME5GABGYkRr01uySednNV9HqJUFvjZo6Zphz5O0+Z6wXRDAWqUGSilZuWVe29iL51MpCnFGcwVPHKH0+GAAzjHP7DpNiYgIpALAWcY40k5lt2dVr7NVrvErB66mOPEURMONQL97pF8BpZWd32JVd7sJVdNZSL/L0QAMgMI/MDcgk6QERMCHP0VNlAdVTxBmsdVEgC2fna1bh0rNV12y/1qBRY4AZSUYrutQPrsmOn0FzZvCJx+mOshJBPaH+fDDom+y66VhmKAYdzQ6P2QNEMBZpLm1RsmCOLDweS+bhEwt54RxdjlSaUW8VTKPnHxPSDIsX+KtOgXUwFplBf33wlVZwblBXFANoltwhTaWRiBMqBDx5bJTec+0wdSXDn42HP8nQSEAEAoiHTj03CH20hdI7YLa86bbscv95iw720aEe6ZqNn3/VB9h9UCzpVsqopxB66EvCuBubd+Ix5yK/GUL5pWfrrtlerYHcjlkEmcBqJDHxFNqKsvtg/sd/2I1beO8BnebExIGHRiYnzsq0Qm4/tAeaRNLTmFEWhhQDKgQA2Fp0H1S/fsKtfy6/4rzG1Wt0pegP1FsqhcaiUkS1nv3yD+ax59WR/iD0OfRQDAdTLrPobHeeh9TgAxtzCx5w0IpO7BTn4GQwtwiIAhRDTtLgV0/Ypzen3/uSW7046KsR8XgyxDp0lOXlN9Lb1rnXu4NyQc0swzmIYJDeKlgrJ8yCZnJupOuOmQvR4rnEPNRJBXAOxkIrdLap3QcKX7ub1j2TtJXEuTETw1q0l+TRZ5Pr7qbdBwqdbUozjIWToS0iUIzFc8lJS4WUW+kDaYalC2lm2eRHXXU0c7EcQavg1ke8BzfE7SVxdvSzby/LgxuSW3/r+SooBsjNyLtHIuQWHWW7dCGlGZgnAwAR0hzzZukVi2ycyqiZaiyY0F7Ud6z31z+bzijLCLljLGYUZf0zyR2Peu0l3eSto7LxOMGKk828WTrNW+plrekBgJgvPpOIXPP6YNRiBaBS0D9bxy+9kVYKQyZai0oRL+3Ibl+nKkXd5Oej1moRENnPnkHESiaRTjOhltD5y7xlXVktGbMyNMPXOP+2da7ayJvsrVnEBurZT9dZK77m8eRELcGyrvy8ZXqcrxyTHiBYiyhQ11wM58a7c2peW+zoDh5+Ki8VxAlEUIrkkafs691BpQDjxmuXztm1F7soULZlYdAqAVeM/rpcuDK4ZHXaU3Pe2OXXWpQK6rHnefcBE2j4Ht48YB57jssFZcZuTJ5GT81dsjpbszLsr09AGExAQRBRlvM3r/AWzUmrDRmrZ4nA13inP3jiBRv6Enry5IvmnQHf12POO7RCtSGL5qQ3XKGznIloSiY0TEhydJS8n1yLUpTGKcbBEHq08V9UjU0ttk9t4sCjUa1vqrlGilKU3nYtZpa9JMeEZPHENJxiVGOcPj+88zpEflqNxdOjMDrnEPjYc0Dv2e9277d7DujAH0XOA+Jr1GIpBOmd12Hp/LBan7CqnLAI1Qp9dZxxin/vDTK/Mz4y4BTT0V9lRpzTtr3utb0uzkjzKGehmI4MuLmd8b3fkDNO8fvrovVHMuTTivrqvHheeN+N3mXnJAMNU4vBDKWG1SeBJt6+F9u7oWmIhBCgFZhRi9HfMJedk9x/o7d4XtBXZ6WOxRg65v+FrIPvIfTdxk3pgxto67sDDk+BCExopDhtbgzCju6oEKJZUnOLOAGRWd5l1l4ka1YFcc5ZDnWs41L6MD88OYGItBUozsxzW827IyZtHBSzE7QVYgADjYhIrINi6SibFYvsZ1bT+ad7UagG6gKiiV5mTRqA9wq/ViiG4uDeOpxv24Md+7DvsPTUOM0FoECjo2zndtJp82jpAjqxUyviekzGHfvBTyaA4WPWwEfgQRFy63Iz2Hc1w9PwFFmhJEeWTXiWOuUARhl005CJTXgigIB5cuyeqkk9EZQa5VcDplZnXv9nACPAYPpvlWkA0wCmAUwDmAYwDWDc9T8Y3xxtDaIIWwAAAABJRU5ErkJggg==", "gram": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAA8mlDQ1BJQ0MgUHJvZmlsZQAAeJyVkK1uAlEQRs8tINrQIEoa5AokBFvJj8CQNmwQLBVkd/kxBTZ3b0JfgKBrapuqvkHrsRiSTap4CAINurmL2BXQhiMmJ9+MmBkQS4CLMozGSpr1qtG2OgYxbNf3OI2A/beuEBSbKpX5Y/YYl7JtdYANkB2GLpLanYPntE+Vp0AUtLue1F4G0rJl1kA0AGMYcyfmvb7vgngCutFtkze4+4HES5Q5r/A1h9w6yvLvkJnBZxBlu4fwXnG7UP1npZP7UgXPlnbYTuiHDgaw/YBrC25WcPV42CMk5Zv16pl/+o9fctg2hHqb6+cAAAWKSURBVHja7VnNb1RVFP+de9/HdKaU0mkKRWiBQExJMMFYkBg/klI1kCisNHGhOxdIiZZEE+J/4IoNLtUYF7oxRKPITDUxLtSEhQYUsQIdxK9aW5l23se997h4bW2nwLw3H1WSdzObuXn33fO773d+59xzaPebs7iTh8AdPlIAKYAUQAogBZACSAGkAFIAd/CwGllMgCAYgBkAeGGSa61igAAiCMBwjedbBUAQAkNzgXEFuxJEAEAMEOjWq+ZNB5jhKfiGsjY5AoZXF4AgzIboadPP75J7NspOVwhKZoIxNB3wV9fD9y6a3yoiZ9eJgeq4kUlCOeR7e/DaI25vu8TtTrzm4F/K6vhnwbnfqd2G5tY7MRF8jd4cnxxye9stZcgwYv70ihll0NtunxzK9GaNp0nQKgAAfGVO7LPzbZYysAQExfoRQa6YtAQpg3ybPLHPCpRuuYxaAjM+H9ouhvoczbBEIuQ8VVGB1lUqZQloxlC/e2i7mPaTvTMZACJ4GhtyPDro8LzqxKM5AMDX5unTlbfPBwBVcZ0ABo3ucXqz2tdELQIgiCohH7/P6slZhhGfr5G8fHldX/hLfHLFaOaqtYJgGD1Za3TQngtNIk8Q8ZVnxufhPnpyh2sYMpm3McAfjKucTd9N4ds/QnC1aEqCYRza4Q7300yQ4P0ipuOGhtY65uW9NicRTcMIDUuiaU9/8TPnHMwqfPyTIpoXpRWySa/sdTodExpqJgAhcCMwR3eL/rVxycMMBgTBFgiNfutCOOnBImQtOnOFf5gKLMGSQPj3UwiCZvR1yBd2ixuBkaJJgUwQygEG15s3DmQpGrFpc3FKn7kcFq+a8RlyZZRnQDEcYfZsoAPbrAc3WR2uWMw/OELO/NxHc1//Su1O7fBcA0CUeBk27xx0d3bbcY4/eub7qfDVz4PxGcyGcCQ5cj7hW3znnAKB17k4vINGBzO0EMSi5Rcmg2c+DKJJboRCglAOMdwvdnbLRMrDzKFhvcTomx6NZlamekfNvLPbHt4iykHtHWsnc9pgfZYAMswiBn2iLQfyzvuH7fOT6syVcOyqufw3ZaRgcEQhi/ihTTiwVT682e7MiJX+A8L6LGk2NROtWhQi+Bp9a/jdJ9x2O4H885KD97U+dc5//Rte45Kv0OXyqUftgbwVff+qd0Z/y6F+6nRl4oZwRGMUYkZGYnyaXir6vtKCOGbSGyX9UbrmSvnsLqcrA8OoKH5sKw3kHWWEXlCq5dazp/SLY96P08KVte86Io6WdzgYu4aRoucpE0XN+NcGS0Azr8vIB+5COUCbhce3WoZZEOTyq0806StzrFj5tEQdbqyNYomtZnRlqDBBx4qerzRR0ssHAXRwmzUb8kAX3dNjE1VnzoZBBF/pkaJXmBBdGWjT1FRCGeTbUCzRSNELknBp0a3v32jd3Wn2byFJVLU2Yk6gzEjRK5Qo3wZlWnMjswT+9LB/M58cyrhWMmEFMDkXtrsiI+XKuDF/9iXKZxJYn/g+oAzyGRQm6GjB9xJ+BwDdWftm1rNXr/X13MgWuIRjRc9XnMineXn2tsRrvcIE6rC+zsJWhKFQopFCxVc6PgZaIjuGIYgWvJbybVSH9fVX5iIuFa/R0aLnJ+dSxJzI+uJEMq9tWmlRGXRl5nUpUXxYZE509l0NWN9obXTRp+PHh+V639DZN6e4myg+NKL3LaxOR1wqlGik6Pm35tKC3pu6FbOF5fWa8aFxvW95f+A28aEper8aDY6V8UEzdJP0fpU6NEvjg6e0JEiCp1Tjer96LabIp8dKdOSsd2kqvDQVHjnrF0uN6n0z+wOxewjIWgagOVVn7f+/bPJpRs4GQxhQrmXWt7ZLGanQ0tpb2mZNAaQAUgApgBRACiAF8D8b/wCvX2pIGOeDPAAAAABJRU5ErkJggg=="};
var GEM = '<img class="gem" src="' + MKI.gram + '" alt="" onerror="this.outerHTML=\'💎\'">', GEMIMG = new Image(); GEMIMG.src = MKI.gram;
/* v163: لوجو ARBTON (شعار A الشفاف، logo.webp) جنب اسم ARBTON في
   علامة كل الشارتات بدل جوهرة GRAM الزرقا — الجوهرة لسه رمز
   السعر/العملة زي ما هي في كل الأسعار. لو اللوجو ما وصلش بيختفي
   والاسم يفضل لوحده (مفيش أيقونة مكسورة). */
var LOGO = '<img class="brandlogo" src="logo.webp?v=173" alt="" onerror="this.remove()">', LOGOIMG = new Image(); LOGOIMG.src = 'logo.webp?v=173';

/* ---------- gift images (CDN of changes.tg مع رجوع للمربع الملوّن) ---------- */
function gImg(g, model, cls) {
  var ph = Gifts.img(g.name + (model || ''));
  var urls = Gifts.mode === 'live' ? Gifts.imgs(g, model) : [];
  return '<img class="' + cls + '" src="' + esc(urls.length ? urls[0] : ph) + '" data-alts="' + esc(urls.slice(1).join('|')) +
    '" data-fb="' + esc(ph) + '"' + (Gifts.mode === 'live' && !model && g.id ? ' data-gid="' + esc(g.id) + '"' : '') +
    ' loading="lazy" decoding="async" alt="">';
}
document.addEventListener('error', function (e) {
  var im = e.target;
  if (!im || im.tagName !== 'IMG' || !im.dataset) return;
  var alts = (im.dataset.alts || '').split('|').filter(Boolean);
  if (alts.length) { im.dataset.alts = alts.slice(1).join('|'); im.src = alts[0]; return; }
  // مفيش Original.png للهدايا القديمة: نجيب أسماء النماذج ونستخدم صورة أول نموذج
  if (im.dataset.gid && !im.dataset.tried) {
    im.dataset.tried = '1';
    Gifts.firstModelImg(im.dataset.gid).then(function (u) { im.src = u || im.dataset.fb; }).catch(function () { im.src = im.dataset.fb; });
    return;
  }
  if (im.dataset.fb && im.src !== im.dataset.fb) { im.src = im.dataset.fb; }
}, true);

/* ---------- formatting ---------- */
function nf(n, d) { d = d == null ? 2 : d; return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function fmtPrice(n) {
  if (n == null) return '—'; n = +n;
  if (n >= 1) return nf(n, 2);
  if (n >= 0.01) return nf(n, 4);
  return n.toFixed(8).replace(/0+$/, '');
}
function fmtBig(n) {
  var a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(2);
}
function pill(n) {
  n = Math.round((+n || 0) * 100) / 100;
  return '<span class="pill ' + (n > 0 ? 'up' : n < 0 ? 'down' : 'flat') + '">' + (n > 0 ? '+' : '') + n.toFixed(2) + '%</span>';
}
function pillN(n) { return n == null ? '' : pill(n); }
function gv(n) { return n == null ? t('no_listings_yet') : S.cur === 'gem' ? GEM + nf(n, 2) : '$' + nf(n * Gifts.tonUsd, 2); }
function gvBig(n) { return n == null ? t('no_listings_yet') : S.cur === 'gem' ? GEM + fmtBig(n) : '$' + fmtBig(n * Gifts.tonUsd); }
var loadingBox = function () { return '<div class="loading">' + t('loading') + '</div>'; };
var errBox = function (act) { return '<div class="empty"><p>' + t('error') + '</p><button class="btn" data-act="' + (act || 'retry') + '">' + t('retry') + '</button></div>'; };
function toggle(arr, id, key) {
  var i = arr.indexOf(id);
  if (i >= 0) arr.splice(i, 1); else arr.push(id);
  store.set(key, arr);
}

/* ---------- theme / telegram ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  if (S.theme === 'gold') document.documentElement.dataset.base = 'dark'; else delete document.documentElement.dataset.base;
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  try {
    var col = S.theme === 'gold' ? '#0d0a04' : S.theme === 'dark' ? '#000000' : '#f2f2f7';
    if (tg) { tg.setHeaderColor(col); tg.setBackgroundColor(col); }
  } catch (e) {}
}

/* ---------- navigation ---------- */
function go(v) { S.hist.push(S.view); S.view = v; render(); }
function back() { S.view = S.hist.length ? S.hist.pop() : null; render(); }
function setTab(v) { S.hist = []; S.view = null; S.tab = v; render(); }

function renderNav() {
  var initial = (U.first_name || 'U').charAt(0).toUpperCase();
  var av = U.photo_url ? '<img class="navav" src="' + esc(U.photo_url) + '">' : '<span class="navav">' + esc(initial) + '</span>';
  var items = [['crypto', ICON.btc, t('crypto')], ['gifts', ICON.gifts, t('gifts')], ['hush', ICON.hush, 'HUSH AI'], ['portfolio', ICON.brief, t('pf_tab')], ['stickers', ICON.sticker, t('stickers')], ['settings', ICON.settings, t('settings')]];
  $('#nav').innerHTML = '<div class="npill">' + items.map(function (x) {
    return '<button class="' + (S.tab === x[0] ? 'on' : '') + '" data-act="tab" data-v="' + x[0] + '">' + x[1] + '<span>' + x[2] + '</span></button>';
  }).join('') + '</div>' + (ptShow() && S.tab !== 'tour' ? '<button class="ndia" data-act="tab" data-v="tour" aria-label="' + esc(t('tour_title')) + '">' + ICON.dia + '</button>' : '') + '<button class="npro ' + (S.tab === 'profile' ? 'on' : '') + '" data-act="tab" data-v="profile" aria-label="' + esc(t('profile')) + '">' + av + '</button>';
}


/* ---------- Tournament / Paper trading: واجهة فوق API السيرفر. كل الأرقام المالية من السيرفر؛ الواجهة تعرض بس ---------- */
var PT = { cfg: null, cfgAt: 0, me: null, lb: null, tab: 'assets', skew: 0, tick: 0, sig: '', j: { terms: false, age: false, mode: 'player', consent: false, err: '', busy: false } };
var PT_DEV = '';
try { store.set('tourapi', ''); store.set('touruser', ''); } catch (e) {}
function ptReq(method, path, body) {
  var base = PT_DEV || (apiOn() ? CONFIG.API_URL.replace(/\/$/, '') : '');
  if (!base) return Promise.resolve({ ok: false, error: 'no_api', st: 0 });
  var h = {}, o = { method: method, headers: h };
  if (PT_DEV) h['x-mock-user'] = store.get('touruser', 'me') || 'me'; else h['x-telegram-init-data'] = Telegram.WebApp.initData;
  if (body) { h['content-type'] = 'application/json'; if (!PT_DEV) body.initData = Telegram.WebApp.initData; o.body = JSON.stringify(body); }
  return fetch(base + '/api/paper' + path, o).then(function (r) {
    return r.json().then(function (j) { j.st = r.status; return j; }, function () { return { ok: false, error: 'unavailable', st: r.status }; });
  }).catch(function () { return { ok: false, error: 'unavailable', st: 0 }; });
}
function ptErr(j) { var k = 'tour_e_' + ((j && j.error) || 'unavailable'); return (I18N.en[k] ? t(k) : t('tour_e_generic')); }
function ptConfig(cb, force) {
  if (!force && PT.cfg && Date.now() - PT.cfgAt < 60000) return cb && cb();
  ptReq('GET', '/config').then(function (j) {
    if (j && j.ok) {
      var was = ptShow(); PT.cfg = j; PT.cfgAt = Date.now(); PT.skew = (j.server_time || 0) * 1000 - Date.now();
      if (was !== ptShow()) { try { renderNav(); } catch (e) {} }
      if (ptCanBuy() && !PT.assets) ptLoadAssets();
    } else if (!PT.cfg) PT.cfgErr = true;
    cb && cb();
  });
}
function ptShow() { var c = PT.cfg; return !!(c && c.ui_visible !== false && c.button_visible !== false); }
function ptNow() { return Date.now() + PT.skew; }
function ptCd(ts) {
  var ms = Math.max(0, ts * 1000 - ptNow()), d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
  return '<div class="tr-cd">' + [[d, 'tour_d'], [h, 'tour_h'], [m, 'tour_m']].map(function (x) { return '<span class="tr-chip tr-num">' + x[0] + '<small>' + t(x[1]) + '</small></span>'; }).join('') + '</div>';
}
function ptPct(p) { p = +p || 0; return (p >= 0 ? '+' : '') + nf(p, 2) + '%'; }
function ptAv(name, big) { var c = String(name || '?').replace(/^@/, '').charAt(0).toUpperCase(); return '<span class="tr-av' + (big ? ' big' : '') + '">' + esc(c) + '</span>'; }
function ptIco(p) {
  if (p.asset_class === 'gift') return '<img class="tr-ico" src="' + esc(Gifts.img(p.asset_name)) + '" alt="" onerror="this.outerHTML=\'<span class=&quot;tr-ico&quot;>🎁</span>\'">';
  return '<span class="tr-ico" style="background:#2b3445">' + esc(String(p.asset_name || '?').charAt(0)) + '</span>';
}
function ptRow(p) {
  var fut = p.type === 'futures', val = fut ? +p.margin + (+p.pnl || 0) : +p.value;
  var tag = fut ? '<span class="tr-tag ' + (p.side === 'long' ? 'l' : 's') + '">' + (p.side === 'long' ? 'LONG' : 'SHORT') + ' ×' + p.leverage + '</span>' : '';
  var st = p.price_state && p.price_state !== 'valid' ? '<span class="tr-tag s">' + t(p.price_state === 'halted' ? 'tour_halted' : 'tour_degraded') + '</span>' : '';
  var liq = fut ? '<small class="tr-num tr-liq">' + t('tour_liq') + ' ' + nf(p.liq_price, 2) + '</small>' : '';
  return '<div class="tr-row" data-act="ptpos" data-v="' + p.position_id + '">' + ptIco(p) + '<div class="tr-nm"><b>' + esc(p.asset_name) + '</b>' + tag + st + liq + '</div><div class="tr-pr"><b class="tr-num">' + GEM + nf(val, 2) + '</b><span class="tr-num ' + (+p.pnl_pct < 0 ? 'down-t' : 'up-t') + '">' + ptPct(p.pnl_pct) + '</span></div></div>';
}
function ptNeed() { var c = PT.cfg; return c && c.season === 'official' && c.required_completed_trades ? c.required_completed_trades : 0; }
function ptStatusBar() {
  var c = PT.cfg, r = c.round || {}, s = r.status, h = '';
  if (c.season === 'practice') h += '<div class="tr-warn">🧪 <b>' + t('tour_practice') + '</b> — ' + t('tour_practice_note') + '</div>';
  if (c.season === 'official' && s && s !== 'live' && s !== 'upcoming') h += '<div class="tr-warn">' + t('tour_st_' + s) + '</div>';
  if (s === 'upcoming' && r.starts_at) h += '<div class="tr-end"><span>' + t('tour_starts') + '</span>' + ptCd(r.starts_at) + '</div>';
  else if (s === 'live' && r.ends_at) h += '<div class="tr-end"><span>' + t('tour_ends') + '</span>' + ptCd(r.ends_at) + '</div>';
  if (c.trading_enabled === false && (s === 'live')) h += '<div class="tr-warn">⏸ ' + t('tour_trading_off') + '</div>';
  if (c.season === 'official' && r.registration_open && r.registration_closes_at && s === 'live') h += '<div class="tr-end"><span>' + t('tour_reg_closes') + '</span>' + ptCd(r.registration_closes_at) + '</div>';
  return h;
}
function ptAssets() {
  var m = PT.me, c = PT.cfg, need = ptNeed();
  if (!m || !m.joined) {
    var closed = c.season === 'official' && c.round && c.round.registration_open === false;
    return '<div class="tr-hero"><div class="tr-bal tr-num">' + GEM + nf(c.starting_balance, 2) + '</div><div class="tr-sub">' + t('tour_start_note') + '</div>'
      + (closed ? '<div class="tr-warn">' + t('tour_reg_closed') + '</div>' : '<button class="btn" data-act="tourjoin">' + t('tour_join') + '</button>') + '</div>'
      + '<button class="btn ghost" data-act="tourhow">' + t('tour_how') + '</button>';
  }
  var fut = (m.positions || []).filter(function (p) { return p.type === 'futures'; }), spot = (m.positions || []).filter(function (p) { return p.type === 'spot'; });
  var warn = '';
  if (m.account_status && m.account_status !== 'active') warn += '<div class="tr-warn">' + t('tour_acc_' + m.account_status) + '</div>';
  if (c.channel_required && m.channel_status === 'not_subscribed') warn += '<div class="tr-warn">' + t('tour_chan_no') + '<div class="btns"><button class="btn" data-act="tourchan">' + t('tour_chan_go') + '</button><button class="btn ghost" data-act="tourrecheck">' + t('tour_chan_chk') + '</button></div></div>';
  else if (c.channel_required && m.channel_status === 'pending_verify') warn += '<div class="tr-note">' + t('tour_chan_pend') + '</div>';
  var pendN = (m.pending_orders || []).length;
  return warn + '<div class="tr-hero"><div class="tr-who"><span class="tr-whol">' + ptAv(m.display_name) + esc(m.display_name || '') + '</span></div>'
    + '<div class="tr-bal tr-num">' + GEM + nf(m.equity, 2) + '</div>'
    + '<div class="tr-sub"><span class="tr-num">' + t('tour_base') + ' ' + nf(m.base_gram, 0) + '</span> <b class="tr-num ' + (+m.pnl_pct >= 0 ? 'up-t' : 'down-t') + '">' + ptPct(m.pnl_pct) + '</b></div>'
    + '<div class="tr-two"><div class="tr-mini"><small>' + t('tour_place') + '</small><b class="tr-num">' + (m.rank != null ? '#' + m.rank + ' / ' + m.participants : '—') + '</b></div><div class="tr-mini"><small>' + t('tour_cash') + '</small><b class="tr-num">' + GEM + nf(m.cash, 2) + '</b></div></div>'
    + (need && m.required_trades ? '<div class="tr-qual"><span>' + t('tour_q') + ' <b class="tr-num">' + m.completed_trades + '/' + m.required_trades + '</b></span><div class="tr-bar"><i style="width:' + Math.min(100, m.completed_trades / m.required_trades * 100) + '%"></i></div></div>' : '') + '</div>'
    + (pendN ? '<div class="tr-note">' + t('tour_pending') + ' ' + pendN + '</div>' : '')
    + (fut.length ? '<h3 class="tr-sec">' + t('tour_fut') + '</h3>' + fut.map(ptRow).join('') : '')
    + (spot.length ? '<h3 class="tr-sec">' + t('tour_spot') + '</h3>' + spot.map(ptRow).join('') : '')
    + (!fut.length && !spot.length ? '<div class="empty">' + t('tour_empty') + '</div>' : '')
    + '<button class="btn ghost" data-act="tourhow">' + t('tour_how') + '</button>';
}
function ptRating() {
  var c = PT.cfg, L = PT.lb;
  if (c.ranking_enabled === false) return '<div class="empty">' + t('tour_noranking') + '</div>';
  if (!L) return '<div class="loading">' + t('loading') + '</div>';
  if (!L.ok) return '<div class="empty">' + esc(ptErr(L)) + '</div>';
  var B = L.entries || [], need = ptNeed();
  function pod(i, cls) { var r = B[i]; if (!r) return '<div class="tr-pc ' + cls + '"></div>'; return '<div class="tr-pc ' + cls + '"><div class="tr-pu">' + ptAv(r.display_name, i === 0) + '<b>' + esc(r.display_name) + '</b><span class="tr-num">' + GEM + nf(r.equity, 2) + '</span><span class="tr-num ' + (+r.pnl_pct < 0 ? 'down-t' : 'up-t') + '">' + ptPct(r.pnl_pct) + '</span></div><div class="tr-pb"><i>' + r.rank + '</i></div></div>'; }
  var h = '<div class="tr-players">● ' + L.participants + ' ' + t('tour_players') + '</div>';
  if (!B.length) return h + '<div class="empty">' + t('tour_empty_lb') + '</div>';
  h += '<div class="tr-pod">' + pod(1, 'p2') + pod(0, 'p1') + pod(2, 'p3') + '</div>';
  for (var i = 3; i < B.length; i++) {
    var r = B[i], q = need && r.eligible === false ? '<span class="tr-badge tr-num">' + esc(r.eligibility_progress || '') + '</span>' : '';
    h += '<div class="tr-lb' + (r.rank <= 10 ? ' pz' : '') + (r.is_me ? ' me' : '') + '"><span class="tr-n">' + r.rank + '</span>' + ptAv(r.display_name) + '<b class="tr-lbn">' + esc(r.display_name) + '</b>' + q + '<div class="tr-pr"><b class="tr-num">' + GEM + nf(r.equity, 2) + '</b><span class="tr-num ' + (+r.pnl_pct < 0 ? 'down-t' : 'up-t') + '">' + ptPct(r.pnl_pct) + '</span></div></div>';
  }
  var m = PT.me;
  if (m && m.joined) h += '<div class="tr-me"><div class="tr-mp"><b class="tr-num">' + (m.rank != null ? m.rank : '—') + '</b><small>' + t('tour_place') + '</small></div>' + ptAv(m.display_name) + '<div class="tr-mn"><b>' + esc(m.display_name || '') + '</b><small class="tr-num">' + GEM + nf(m.equity, 2) + (m.required_trades ? ' · ' + m.completed_trades + '/' + m.required_trades : '') + '</small></div><b class="tr-num ' + (+m.pnl_pct < 0 ? 'down-t' : 'up-t') + '">' + ptPct(m.pnl_pct) + '</b></div>';
  return h;
}
function ptPaint() {
  if (S.tab !== 'tour' || S.view) return;
  var c = PT.cfg, v = $('#view'); if (!v) return;
  var top = '<div class="tr-top"><h2>' + t('tour_title') + '</h2>' + (c && c.prizes_enabled && c.season === 'official' ? '<button class="tr-gold" data-act="tourprz">🏆 ' + t('tour_prizes') + '</button>' : '') + '</div>';
  var html;
  if (!c) html = top + (PT.cfgErr ? '<div class="empty">' + t('tour_e_unavailable') + '<div class="btns"><button class="btn" data-act="tourretry">' + t('retry') + '</button></div></div>' : '<div class="loading">' + t('loading') + '</div>');
  else if (c.enabled === false) html = top + '<div class="empty">' + t('tour_off') + '</div>';
  else if (!c.season) html = top + '<div class="empty">' + t('tour_soon') + '</div>';
  else {
    var tb = PT.tab;
    html = top + ptStatusBar()
      + '<div class="tr-seg"><button class="' + (tb === 'assets' ? 'on' : '') + '" data-act="tourtab" data-v="assets">' + t('tour_assets') + '</button><button class="' + (tb === 'rating' ? 'on' : '') + '" data-act="tourtab" data-v="rating">' + t('tour_rating') + '</button></div>'
      + (PT.me === null ? '<div class="loading">' + t('loading') + '</div>' : (tb === 'assets' ? ptAssets() : ptRating()));
  }
  if (html !== PT.sig) { PT.sig = html; v.innerHTML = html; }
}
function ptLoadMe(done) {
  ptReq('GET', '/me').then(function (j) { if (j && j.ok) PT.me = j; else if (PT.me === null) PT.me = { joined: false }; done && done(j); ptPaint(); });
}
function ptLoadLb(done) {
  ptReq('GET', '/leaderboard?limit=50').then(function (j) { PT.lb = j; done && done(j); ptPaint(); });
}
function ptRefresh() {
  if (S.tab !== 'tour' || S.view || document.hidden) return;
  ptConfig(function () {
    if (!PT.cfg || PT.cfg.enabled === false || !PT.cfg.season) return ptPaint();
    ptLoadMe(); if (PT.tab === 'rating') ptLoadLb();
  });
}
function vTour(tok) {
  PT.sig = ''; PT.me = PT.me || null; ptPaint();
  ptConfig(function () { if (tok !== S.tok) return; ptPaint(); ptRefresh(); if (PT.cfg && PT.cfg.season && PT.tab === 'rating') ptLoadLb(); });
}
setInterval(function () { PT.tick++; if (S.tab === 'tour') { if (PT.tick % 3 === 0 || PT.tab === 'assets') ptRefresh(); } }, 10000);
function ptJoinModal() {
  var c = PT.cfg, J = PT.j, off = c.season === 'official';
  var opts = [['player', t('tour_dm_player')]];
  if (U.username) opts.push(['username', '@' + U.username]);
  if (U.first_name) opts.push(['first_name', U.first_name]);
  var needC = J.mode !== 'player';
  modal('<h3>' + t('tour_join') + '</h3>'
    + '<div class="tr-form"><label class="tr-ck"><input type="checkbox" data-pj="terms"' + (J.terms ? ' checked' : '') + '> <span>' + t('tour_terms') + (c.terms_url ? ' <a href="#" data-act="tourterms">' + t('tour_terms_read') + '</a>' : '') + '</span></label>'
    + '<label class="tr-ck"><input type="checkbox" data-pj="age"' + (J.age ? ' checked' : '') + '> <span>' + t('tour_age') + '</span></label>'
    + (off ? '<div class="tr-note">' + t('tour_countries') + (c.excluded_countries_text_ar ? '<br>' + esc(c.excluded_countries_text_ar) : '') + '</div>' : '')
    + '<div class="tr-sec">' + t('tour_dm') + '</div>'
    + opts.map(function (o) { return '<label class="tr-ck"><input type="radio" name="pjm" data-pj="mode" value="' + esc(o[0]) + '"' + (J.mode === o[0] ? ' checked' : '') + '> <span>' + esc(o[1]) + '</span></label>'; }).join('')
    + (needC ? '<label class="tr-ck"><input type="checkbox" data-pj="consent"' + (J.consent ? ' checked' : '') + '> <span>' + esc(c.display_consent_text_ar || t('tour_consent')) + '</span></label>' : '')
    + (J.err ? '<div class="tr-warn">' + esc(J.err) + '</div>' : '') + '</div>'
    + '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('cancel') + '</button><button class="btn" data-act="tourgo"' + (J.busy ? ' disabled' : '') + '>' + t('tour_join') + '</button></div>');
}
document.addEventListener('change', function (e) {
  var k = e.target && e.target.getAttribute && e.target.getAttribute('data-pj'); if (!k) return;
  if (k === 'mode') { PT.j.mode = e.target.value; if (PT.j.mode === 'player') PT.j.consent = false; ptJoinModal(); } else PT.j[k] = e.target.checked;
  if (k === 'consent') { /* لا إعادة رسم */ }
});
function ptJoin() {
  var c = PT.cfg, J = PT.j;
  if (!J.terms || !J.age) { J.err = t('tour_need_both'); return ptJoinModal(); }
  if (J.mode !== 'player' && !J.consent) { J.err = t('tour_need_consent'); return ptJoinModal(); }
  J.err = ''; J.busy = true; ptJoinModal();
  ptReq('POST', '/join', { terms_accepted: true, terms_version: c.terms_version, age_confirmed: true, display_mode: J.mode, display_consent_accepted: J.mode !== 'player' && J.consent, display_consent_version: c.display_consent_version }).then(function (j) {
    J.busy = false;
    if (j && j.ok) { closeModal(); PT.me = null; PT.tab = 'assets'; ptRefresh(); return; }
    if (j && j.error === 'display_consent_stale') { ptConfig(function () { J.err = ptErr(j); ptJoinModal(); }, true); return; }
    J.err = ptErr(j) + (j && j.retry_after ? ' (' + j.retry_after + 's)' : ''); ptJoinModal();
    if (j && j.error === 'channel_not_subscribed') J.chan = true;
  });
}
function ptHow() {
  var c = PT.cfg, ml = c.max_leverage_by_class || {}, off = c.season === 'official';
  modal('<h3>' + t('tour_how') + '</h3><div class="tr-how"><p>' + t('tour_how1').replace('{n}', nf(c.starting_balance, 0)) + '</p><p>' + t('tour_how2').replace('{c}', ml.crypto || '').replace('{g}', ml.gift || '') + '</p><p>' + t('tour_how3') + '</p>' + (off ? '<p>' + t('tour_how4').replace('{k}', c.required_completed_trades || 5) + '</p>' : '') + '</div><div class="btns"><button class="btn ghost" data-act="mclose">OK</button></div>');
}
function tourPrizes() {
  var P = (PT.cfg && PT.cfg.prizes) || [];
  modal('<h3 style="text-align:center">' + t('tour_prizes') + '</h3><div class="tr-pzs">' + (P.length ? P.map(function (p) { var m = ['🥇', '🥈', '🥉'][p.rank - 1] || '🎁'; return '<div class="tr-pz ' + (p.rank <= 3 ? 'g' + p.rank : '') + '"><span>' + m + '</span><b>' + esc(p.label_ar || (t('tour_pl') + ' ' + p.rank)) + '</b></div>'; }).join('') : '<div class="empty">' + t('tour_prz_tbd') + '</div>') + '</div><p class="tr-note">' + t('tour_prz_note') + '</p><div class="btns"><button class="btn ghost" data-act="mclose">OK</button></div>');
}
/* ---------- Paper trading: أزرار Buy + شاشة التداول + المراكز (الأرقام كلها من quote السيرفر) ---------- */
function ptNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function ptLoadAssets(cb) {
  if (PT.assets && Date.now() - PT.assetsAt < 15000) return cb && cb();
  ptReq('GET', '/prices').then(function (j) {
    if (j && j.ok && j.prices) {
      var had = !!PT.assets, by = {}, bn = {};
      j.prices.forEach(function (a) { by[a.asset_id] = a; bn[ptNorm(a.asset_name)] = a; });
      PT.assets = { byId: by, byNorm: bn }; PT.assetsAt = Date.now();
      if (!had && !S.view && (S.tab === 'crypto' || S.tab === 'gifts') && !$('.sheet')) { try { render(); } catch (e) {} }
    }
    cb && cb();
  });
}
function ptCanBuy() { var c = PT.cfg; return !!(c && c.enabled !== false && c.season && c.ui_visible !== false); }
function ptFind(id, name) { var A = PT.assets; if (!A) return null; return A.byId[id] || A.byNorm[ptNorm(name)] || null; }
function ptBuyBtn(id, name) {
  if (!ptCanBuy()) return '';
  var a = ptFind(id, name); if (!a) return '';
  return '<button class="tr-buy" data-act="ptbuy" data-v="' + esc(a.asset_id) + '">' + t('tour_buy') + '</button>';
}
function ptUuid() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
function ptAmt(v) { v = parseFloat(String(v).replace(',', '.')); return isFinite(v) && v > 0 ? v.toFixed(6) : ''; }
function ptHold(aid) { var ps = (PT.me && PT.me.positions) || []; return ps.filter(function (p) { return p.asset_id === aid; }); }
function ptOpenTrade(aid, mode) {
  var go = function () {
    var a = PT.assets && PT.assets.byId[aid]; if (!a) return;
    if (!PT.me || !PT.me.joined) { S.view = null; S.tab = 'tour'; render(); return; }
    var spotPos = ptHold(aid).filter(function (p) { return p.type === 'spot'; })[0];
    PT.tr = { a: a, mode: mode || 'spot', sell: false, amt: '', lev: 5, q: null, coid: ptUuid(), busy: false, msg: '', spotPos: spotPos };
    ptTradeModal(); ptQuoteSoon(0);
  };
  ptConfig(function () { ptLoadAssets(function () { if (PT.me) go(); else ptLoadMe(go); }); });
}
function ptMaxLev(a) { var m = (PT.cfg.max_leverage_by_class || {})[a.asset_class]; return m || a.max_leverage || 1; }
function ptTradeModal() {
  var T = PT.tr, a = T.a, c = PT.cfg, fut = T.mode !== 'spot', ml = ptMaxLev(a), canF = c.futures_enabled !== false && (c.open_by_class || {})[a.asset_class] !== false;
  var tabs = [['spot', t('tour_spot_tab')]]; if (canF) tabs.push(['long', 'Long'], ['short', 'Short']);
  var h = '<h3>' + ptIco(a) + ' ' + esc(a.asset_name) + ' <small class="tr-num" style="opacity:.7">' + GEM + nf(a.mark_price_gram, a.mark_price_gram < 10 ? 4 : 2) + '</small></h3>'
    + '<div class="tr-seg sm">' + tabs.map(function (x) { return '<button class="' + (T.mode === x[0] ? 'on' : '') + '" data-act="pttmode" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
  if (T.mode === 'spot' && T.spotPos) h += '<div class="tr-seg sm"><button class="' + (!T.sell ? 'on' : '') + '" data-act="pttside" data-v="buy">' + t('tour_buy') + '</button><button class="' + (T.sell ? 'on' : '') + '" data-act="pttside" data-v="sell">' + t('tour_sell') + '</button></div>';
  if (!(T.mode === 'spot' && T.sell)) {
    h += '<label class="tr-lbl">' + t(fut ? 'tour_margin' : 'tour_amount') + ' <small class="tr-num">(' + t('tour_cash') + ' ' + nf(PT.me.cash, 2) + ')</small></label>'
      + '<input class="tr-inp tr-num" id="pt_amt" inputmode="decimal" placeholder="0" value="' + esc(T.amt) + '" data-pt="amt">'
      + '<div class="tr-quick">' + [25, 50, 100].map(function (p) { return '<button data-act="ptquick" data-v="' + p + '">' + p + '%</button>'; }).join('') + '</div>';
  } else h += '<div class="tr-note">' + t('tour_sell_all') + '</div>';
  if (fut) h += '<label class="tr-lbl">' + t('tour_lev') + ' <b class="tr-num" id="pt_levv">×' + T.lev + '</b> <small>(max ×' + ml + ')</small></label><input type="range" class="tr-rng" min="1" max="' + ml + '" step="1" value="' + Math.min(T.lev, ml) + '" data-pt="lev">';
  h += '<div id="pt_q" class="tr-q"></div><div id="pt_msg"></div>'
    + '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('cancel') + '</button><button class="btn" id="pt_go" data-act="ptgo" disabled>' + t('tour_confirm') + '</button></div>';
  modal(h); ptQuoteView();
}
function ptQuoteReq() {
  var T = PT.tr, a = T.a, o = { asset_id: a.asset_id, asset_class: a.asset_class };
  if (T.mode === 'spot') {
    if (T.sell) { o.kind = 'spot_sell'; o.sell_all = true; return o; }
    var m = ptAmt(T.amt); if (!m) return null; o.kind = 'spot_buy'; o.amount_gram = m; return o;
  }
  var g = ptAmt(T.amt); if (!g) return null;
  o.kind = 'futures_open'; o.side = T.mode; o.leverage = Math.min(T.lev, ptMaxLev(a)); o.margin_gram = g; return o;
}
var ptQT = 0, ptQSeq = 0;
function ptQuoteSoon(ms) {
  clearTimeout(ptQT); var T = PT.tr; if (!T) return;
  T.q = null; ptQuoteView();
  var req = ptQuoteReq(); if (!req) return;
  var seq = ++ptQSeq;
  ptQT = setTimeout(function () {
    ptReq('POST', '/quote', req).then(function (j) { if (seq !== ptQSeq || PT.tr !== T) return; T.q = j; ptQuoteView(); });
  }, ms == null ? 500 : ms);
}
function ptRow2(k, v, cls) { return '<div class="kv"><span>' + k + '</span><b class="tr-num ' + (cls || '') + '">' + v + '</b></div>'; }
function ptQuoteView() {
  var T = PT.tr, box = $('#pt_q'), go = $('#pt_go'); if (!T || !box) return;
  var q = T.q, h = '', ok = false;
  if (!q) h = ptQuoteReq() ? '<div class="loading">' + t('loading') + '</div>' : '';
  else if (!q.ok) h = '<div class="tr-warn">' + esc(ptErr(q)) + '</div>';
  else {
    var rej = q.would_reject;
    h = ptRow2(t('tour_px'), GEM + nf(q.est_exec_price, +q.est_exec_price < 10 ? 4 : 2)) + ptRow2(t('tour_qty'), esc(q.qty));
    if (q.notional) h += ptRow2(t('tour_notional'), GEM + nf(q.notional, 2));
    h += ptRow2(t('tour_fee'), GEM + nf(q.fee, 4)) + ptRow2(t('tour_spread'), GEM + nf(q.spread_cost, 4));
    if (q.liq_price) h += '<div class="tr-liqbox"><span>' + t('tour_liq_px') + '</span><b class="tr-num">' + nf(q.liq_price, +q.liq_price < 10 ? 4 : 2) + '</b></div><div class="tr-note">' + t('tour_liq_hint') + '</div>';
    if (rej) h += '<div class="tr-warn">⛔ ' + esc(ptErr({ error: rej })) + '</div>';
    (q.warnings || []).forEach(function (w) { var k = 'tour_w_' + w; if (I18N.en[k]) h += '<div class="tr-note">⚠️ ' + t(k) + '</div>'; });
    h += '<div class="tr-note">' + t('tour_est_note') + '</div>';
    ok = !rej;
  }
  box.innerHTML = h; if (go) go.disabled = !ok || T.busy;
}
document.addEventListener('input', function (e) {
  var k = e.target && e.target.getAttribute && e.target.getAttribute('data-pt'); if (!k || !PT.tr) return;
  if (k === 'amt') PT.tr.amt = e.target.value; else if (k === 'lev') { PT.tr.lev = +e.target.value; var l = $('#pt_levv'); if (l) l.textContent = '×' + PT.tr.lev; }
  ptQuoteSoon();
});
function ptTradeDone(j, okMsg) {
  var T = PT.tr; if (T) T.busy = false;
  if (j && (j.ok || j.st === 202)) {
    T && (T.coid = ptUuid());
    closeModal(); PT.me = PT.me; ptLoadMe();
    toast(j.status === 'pending_next_snapshot' ? t('tour_pending_ok') : okMsg);
    return;
  }
  var box = $('#pt_msg'), txt = ptErr(j) + (j && j.retry_after ? ' (' + j.retry_after + 's)' : '');
  if (j && j.error !== 'unavailable' && j.error !== 'rate_limited' && T) T.coid = ptUuid();
  if (box) box.innerHTML = '<div class="tr-warn">' + esc(txt) + '</div>'; else toast(txt);
  var go = $('#pt_go'); if (go) go.disabled = false;
}
function ptConfirm() {
  var T = PT.tr; if (!T || T.busy || !T.q || !T.q.ok || T.q.would_reject) return;
  T.busy = true; var go = $('#pt_go'); if (go) go.disabled = true;
  var a = T.a, base = { client_order_id: T.coid, asset_id: a.asset_id, asset_class: a.asset_class };
  if (T.mode === 'spot') {
    var b = Object.assign({}, base, T.sell ? { side: 'sell', sell_all: true } : { side: 'buy', amount_gram: ptAmt(T.amt) });
    return ptReq('POST', '/trade', b).then(function (j) { ptTradeDone(j, t('tour_done')); });
  }
  var f = Object.assign({}, base, { side: T.mode, leverage: Math.min(T.lev, ptMaxLev(a)), margin_gram: ptAmt(T.amt) });
  ptReq('POST', '/futures/open', f).then(function (j) { ptTradeDone(j, t('tour_done')); });
}
function ptPosModal(pid) {
  var p = ((PT.me && PT.me.positions) || []).filter(function (x) { return x.position_id === pid; })[0]; if (!p) return;
  if (p.type === 'spot') return ptOpenTrade(p.asset_id, 'spot');
  PT.pos = { p: p, coid: ptUuid(), busy: false, q: null };
  var lq = p.liq_price ? '<div class="tr-liqbox"><span>' + t('tour_liq_px') + '</span><b class="tr-num">' + nf(p.liq_price, +p.liq_price < 10 ? 4 : 2) + '</b></div>' : '';
  modal('<h3>' + ptIco(p) + ' ' + esc(p.asset_name) + ' <span class="tr-tag ' + (p.side === 'long' ? 'l' : 's') + '">' + (p.side === 'long' ? 'LONG' : 'SHORT') + ' ×' + p.leverage + '</span></h3>'
    + ptRow2(t('tour_entry'), nf(p.entry_price, +p.entry_price < 10 ? 4 : 2)) + ptRow2(t('tour_mark'), nf(p.mark_price, +p.mark_price < 10 ? 4 : 2))
    + ptRow2(t('tour_margin'), GEM + nf(p.margin, 2)) + ptRow2('PnL', nf(p.pnl, 2) + ' (' + ptPct(p.pnl_pct) + ')', +p.pnl < 0 ? 'down-t' : 'up-t') + lq
    + '<label class="tr-lbl">' + t('tour_addm') + '</label><div class="tr-addm"><input class="tr-inp tr-num" id="pt_addm" inputmode="decimal" placeholder="0"><button class="btn" data-act="ptaddm">' + t('tour_add') + '</button></div>'
    + '<div id="pt_q" class="tr-q"><div class="loading">' + t('loading') + '</div></div><div id="pt_msg"></div>'
    + '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn danger" id="pt_go" data-act="ptclose" disabled>' + t('tour_close_all') + '</button></div>');
  ptReq('POST', '/quote', { kind: 'futures_close', position_id: pid }).then(function (j) {
    if (!PT.pos || PT.pos.p !== p) return; PT.pos.q = j; var b = $('#pt_q'), go = $('#pt_go');
    if (!b) return;
    if (!j.ok) { b.innerHTML = '<div class="tr-warn">' + esc(ptErr(j)) + '</div>'; return; }
    b.innerHTML = ptRow2(t('tour_px'), nf(j.est_exec_price, +j.est_exec_price < 10 ? 4 : 2)) + ptRow2(t('tour_est_pnl'), nf(j.est_realized_pnl, 2), +j.est_realized_pnl < 0 ? 'down-t' : 'up-t') + ptRow2(t('tour_fee'), nf(j.fee, 4)) + (j.would_reject ? '<div class="tr-warn">⛔ ' + esc(ptErr({ error: j.would_reject })) + '</div>' : '') + '<div class="tr-note">' + t('tour_est_note') + '</div>';
    if (go) go.disabled = !!j.would_reject;
  });
}
function ptPosDone(j, okMsg) {
  if (PT.pos) { PT.pos.busy = false; }
  if (j && (j.ok || j.st === 202)) { if (PT.pos) PT.pos.coid = ptUuid(); closeModal(); ptLoadMe(); toast(j.status === 'pending_next_snapshot' ? t('tour_pending_ok') : okMsg); return; }
  if (j && j.error !== 'unavailable' && j.error !== 'rate_limited' && PT.pos) PT.pos.coid = ptUuid();
  var box = $('#pt_msg'), txt = ptErr(j) + (j && j.retry_after ? ' (' + j.retry_after + 's)' : '');
  if (box) box.innerHTML = '<div class="tr-warn">' + esc(txt) + '</div>'; else toast(txt);
  var go = $('#pt_go'); if (go && PT.pos && PT.pos.q && PT.pos.q.ok && !PT.pos.q.would_reject) go.disabled = false;
}

(function () { if (PT_DEV || (CONFIG.API_URL && window.Telegram && Telegram.WebApp && Telegram.WebApp.initData)) setTimeout(function () { ptConfig(); }, 600); })();

function killChart() {
  if (S.ro) { S.ro.disconnect(); S.ro = null; }
  if (S.chart) { try { S.chart.remove(); } catch (e) {} S.chart = null; }
}

function render() {
  killChart();
  // كلاس صفحة شارت الهدية السودا (v155) ما يسرّبش لباقي الصفحات
  var vw = $('#view'); if (vw) vw.className = '';
  var tok = ++S.tok;
  renderNav();
  try { document.body.setAttribute('data-tab', S.tab); } catch (e) {}
  try { if (tg) { if (S.view) tg.BackButton.show(); else tg.BackButton.hide(); } } catch (e) {}
  var v = S.view;
  if (v) {
    window.scrollTo(0, 0);
    if (v.type === 'coin') return vCoin(tok);
    if (v.type === 'gift') return vGift(tok);
    if (v.type === 'sticker') return vSticker(tok);
    if (v.type === 'gsearch') return vGsearch(tok);
    if (v.type === 'arb') return vArb(tok);
    if (v.type === 'gem') return vGem(tok);
    if (v.type === 'stat') return diagOn() ? vStat(tok) : vSettings(tok);
    if (v.type === 'apr') return vApr(tok);
    if (v.type === 'models') return vModels(tok);
    if (v.type === 'glist') return vGlist(tok);
    if (v.type === 'gstats') return vGstats(tok);
    if (v.type === 'portfolio') return vPortfolio(tok);
  }
  ({ crypto: vCrypto, gifts: vGifts, hush: vHush, portfolio: vPfTab, stickers: vStickers, profile: vProfile, settings: vSettings, tour: vTour })[S.tab](tok);
}

/* ---------- modal helpers ---------- */

function alertDesc(x) {
  if (x.k === 'coin' && (x.t === 'rise' || x.t === 'drop')) return esc(x.n + ' (' + x.s + ')') + (x.t === 'rise' ? ' ⬆ ' : ' ⬇ ') + esc(x.p) + '% / 24h';
  if (x.k === 'coin') return esc(x.n + ' (' + x.s + ')') + ' ' + (x.op === '<=' ? '≤' : '≥') + ' $' + fmtPrice(x.p);
  var nm = esc(x.c + (x.m ? ' · ' + x.m : '') + (x.b ? ' · ' + x.b : ''));
  if (x.t === 'drop') return nm + ' ⬇ ' + esc(x.p) + '% / 24h';
  if (x.t === 'rise') return nm + ' ⬆ ' + esc(x.p) + '% / 24h';
  if (x.t === 'deal') return nm + ' 🏷 ' + esc(x.p) + '% ' + t('a_deal').replace(/^%\s*/, '');
  if (x.t === 'vol') return nm + ' 📈 ≥ ' + esc(x.p) + ' ' + t('sales7').split('/')[0].trim();
  return nm + ' ' + (x.op === '<=' ? '≤' : '≥') + ' ' + '💎 ' + nf(x.p, 2);
}
function paintSubList(r) {
  var box = $('#sub_list'); if (!box) return; var L = r && r.subs || []; if (!L.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h4 style="margin:12px 0 6px">' + t('sub_title') + '</h4>' + L.map(function (x, i) {
    var f = [(x.ms || []).join(', '), (x.bd || []).join(', '), (x.sy || []).join(', ')].filter(Boolean).join(' · ');
    return '<div class="kv"><span>' + esc(x.c) + ' ≤ ' + GEM + nf(x.p, 2) + (f ? '<br><small>' + esc(f) + '</small>' : '') + '</span><span class="subed"><input id="subp_' + i + '" type="number" inputmode="decimal" min="0" step="any" value="' + esc(x.p) + '"><button class="ib" data-act="subsave" data-v="' + i + '">✓</button><button class="ib" data-act="subdel" data-v="' + i + '">×</button></span></div>';
  }).join('');
}
function paintTkList(r) {
  var box = $('#tk_list'); if (!box) return; var L = r && r.tracks || [];
  box.innerHTML = L.map(function (x, i) { return '<div class="kv"><span>' + esc(x.slug) + '<br><small>' + esc([x.ms, x.bd, x.sy].filter(Boolean).join(' · ')) + (x.st ? ' · ' + GEM + nf(x.st, 2) : '') + '</small></span><button class="ib" data-act="tkdel" data-v="' + i + '">×</button></div>'; }).join('');
}
function paintAlertList(r) {
  var box = $('#al_list'); if (!box) return;
  var L = r && r.alerts || [];
  box.innerHTML = L.length ? L.map(function (x, i) { return '<div class="kv"><span>' + alertDesc(x) + '</span><button class="ib" data-act="aldel" data-v="' + i + '">×</button></div>'; }).join('') : '<div class="empty">' + t('no_alerts_yet') + '</div>';
}
function calcUpdate(id) {
  var r = Gifts.tonUsd || 0, v = function (k) { var el = $('#' + k); return el ? parseFloat(el.value) : NaN; };
  if (id === 'cc_ton' && r) { var x = v('cc_ton'); $('#cc_usd').value = isNaN(x) ? '' : (x * r).toFixed(2); }
  if (id === 'cc_usd' && r) { var y = v('cc_usd'); $('#cc_ton').value = isNaN(y) ? '' : (y / r).toFixed(3); }
  var buy = v('cc_buy'), sell = v('cc_sell'), q = v('cc_qty') || 1, fee = v('cc_fee') || 0, out = $('#cc_out');
  if (!out || !(buy > 0) || !(sell > 0)) return;
  var net = (sell * (1 - fee / 100) - buy) * q, roi = net / (buy * q) * 100;
  out.innerHTML = '<div class="kv"><span>' + t('c_net') + '</span><b class="' + (net >= 0 ? 'up-t' : 'down-t') + '">' + (net >= 0 ? '+' : '') + '💎 ' + nf(net, 2) + (r ? ' · $' + nf(net * r, 2) : '') + '</b></div>' +
    '<div class="kv"><span>' + t('c_roi') + '</span><b class="' + (roi >= 0 ? 'up-t' : 'down-t') + '">' + (roi >= 0 ? '+' : '') + roi.toFixed(2) + '%</b></div>';
}
function apiOn() { return !!(CONFIG.API_URL && window.Telegram && Telegram.WebApp && Telegram.WebApp.initData); }
// قاطع دائرة: لو مصدر الأسعار (Gift Satellite) رجّع أخطاء كتير ورا بعض، نوقف الفحوص الجماعية دقيقتين بدل ما نزوّد الضغط عليه
var GSB = { fail: 0, until: 0 };
function gsBusyMsg(e) { return e === 'busy' ? t('gs_busy') : ''; }
function apiPost(path, body, bulk, opts) {
  // opts اختياري: {timeoutMs, noRetry} لمسارات الرسم (supply/tape).
  // v147: الطلبات التفاعلية الخفيفة (تنبيهات/اشتراكات/تتبّع/إعدادات/ping)
  // مهلتها 12 ثانية بدل 40 عشان المستخدم ما يفضلش مستني، مع إعادة واحدة
  // على الفشل المؤقت لو العملية آمنة للإعادة (قراءة أو ضبط نفس القيمة أو
  // حذف). الإضافة والتأكيد والسؤال والتحليل والصورة مش بتتعاد تلقائيًا على
  // timeout عشان ما تتكررش لو السيرفر نفّذها والرد ضاع. البحث الثقيل
  // (/api/gs) وcolstats/rank/mcap/liq/giftinfo بيضلوا 40 ثانية زي ما هم.
  // v170: حارس مركزي — HUSH مقفولة، فأي نداء /api/hush من أي
  // مكان (صفحة مقفولة أو أكشن قديم) بيقف هنا قبل أي fetch.
  if (HUSH_CLOSED && path === '/api/hush') return Promise.resolve({ ok: false, error: 'disabled' });
  var act = body && body.action;
  var interactive = !bulk && (
    path === '/api/ping' ||
    ((path === '/api/alerts' || path === '/api/subs' || path === '/api/track' ||
      path === '/api/blackalerts' || path === '/api/pumpalerts') && act !== undefined) ||
    (path === '/api/hush' && act !== 'ask'));
  var retrySafe = interactive && (
    path === '/api/ping' ||
    ['get', 'list', 'status', 'history', 'set', 'edit', 'del', 'clear', 'cancel', 'memory_clear'].indexOf(act) >= 0);
  var timeoutMs = (opts && typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0) ? opts.timeoutMs : (interactive ? 12000 : 40000);
  var noRetry = !!(opts && opts.noRetry);
  var gsP = path === '/api/gs' && body.kind !== 'collections';
  if (bulk && gsP && Date.now() < GSB.until) return Promise.resolve({ ok: false, error: 'paused' });
  body.initData = Telegram.WebApp.initData;
  var url = CONFIG.API_URL.replace(/\/$/, '') + path, payload = JSON.stringify(body);
  function once() {
    var hasSignal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout;
    var p = fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload, signal: hasSignal ? AbortSignal.timeout(timeoutMs) : undefined })
      .then(function (res) {
        var ra = +res.headers.get('Retry-After') || 0;
        return res.json().then(function (j) { return { j: j, st: res.status, ra: ra }; }, function () { return { j: { ok: false }, st: res.status, ra: ra }; });
      }).catch(function () { return { j: { ok: false }, st: 0, ra: 0 }; });
    // WebView قديم من غير AbortSignal.timeout: سباق مهلة بيحسم النتيجة في وقتها
    // (الطلب نفسه ممكن يكمل في الخلفية، بس المستدعي مش هيتعلّق عليه)
    if (!hasSignal) {
      return Promise.race([p, new Promise(function (res) {
        setTimeout(function () { res({ j: { ok: false, error: 'timeout' }, st: 0, ra: 0 }); }, timeoutMs);
      })]);
    }
    return p;
  }
  // حد الطلبات (rate_limited / 429) أو خطأ مؤقت (502/503/504): نستنى
  // Retry-After ونعيد مرة واحدة، ومش بنحسبه فشل في القاطع. v147: العملية
  // التفاعلية الآمنة للإعادة بتتعاد كمان على انقطاع الشبكة/timeout (st=0)
  // بعد 0.8 ثانية، وانتظار Retry-After التفاعلي سقفه 3 ثواني مش 8.
  return once().then(function (x) {
    var soft = x.st === 429 || x.st === 502 || x.st === 503 || x.st === 504 || (x.j && x.j.error === 'rate_limited');
    var transient = soft || (retrySafe && x.st === 0);
    if (!transient) return x;
    if (noRetry) { // مسار رسم: مفيش إعادة، و429 من غير جسم مميز بيبان rate_limited للمستدعي
      if (soft) x.soft = true;
      if (x.st === 429 && !(x.j && x.j.ok === false && x.j.error)) x.j = { ok: false, error: 'rate_limited' };
      return x;
    }
    var waitMs = x.st === 0 ? 800 : Math.min(Math.max(x.ra, 1), interactive ? 3 : 8) * 1000;
    return new Promise(function (ok) { setTimeout(ok, waitMs); }).then(once).then(function (y) {
      var again = y.st === 429 || y.st === 502 || y.st === 503 || y.st === 504 || (y.j && y.j.error === 'rate_limited');
      if (again) y.soft = true;
      return y;
    });
  }).then(function (x) {
    var r = x.j;
    // v159 blocker 5: Retry-After بييجي هيدر بس من السيرفر
    // (rateLimited) وكان بيضيع هنا، فالمستدعي (floorhist)
    // ماكانش بيشوفه أبدًا. بنمرّره على الرد نفسه بنفس الاسمين
    // اللي المستدعين بيقروهم، من غير ما نغيّر شكل النجاح
    if (x.ra > 0 && r && typeof r === 'object' && !Array.isArray(r)) {
      r.retry_after = x.ra;
      r.retryAfter = x.ra;
    }
    if (x.soft) return r && r.ok === false ? r
      : { ok: false, error: 'rate_limited', retry_after: x.ra || 0, retryAfter: x.ra || 0 };
    if (gsP) {
      // فشل جزئي (سوق واحد واقع) مش بيعتبر فشل: القاطع بيعدّ بس لما الطلب كله يفشل
      var bad = !r || !r.ok;
      if (bad) { GSB.fail++; if (GSB.fail >= 10 && Date.now() >= GSB.until) { GSB.until = Date.now() + 40000; GSB.fail = 0; if (bulk) softToast(t('gs_paused')); } } else GSB.fail = 0;
    }
    // v166: علم أدمن من رد متحقّق منه بالـinitData على السيرفر
    diagAdminFlag(r);
    return r;
  });
}
function softToast(msg) {
  var d = document.getElementById('softtoast'); if (!d) { d = document.createElement('div'); d.id = 'softtoast'; d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:96px;z-index:99;background:rgba(20,20,20,.92);color:#fff;padding:10px 14px;border-radius:12px;font-size:13px;text-align:center;pointer-events:none'; document.body.appendChild(d); }
  d.textContent = msg; d.style.display = 'block'; clearTimeout(d._t); d._t = setTimeout(function () { d.style.display = 'none'; }, 5000);
}
function toast(msg) { try { Telegram.WebApp.showAlert(msg); } catch (e) { alert(msg); } }
/* شريط ترحيب أول مرة بس (v147): بيظهر أعلى الكريبتو والهدايا لحد ما
   المستخدم يقفله، وبيتسجل في localStorage فمش بيرجع تاني */
function welcomeHtml() {
  if (store.get('welcome_seen', 0)) return '';
  return '<div class="welcome" id="welcome"><div class="welcome-t">👋 ' + t('welcome_t') + '</div>' +
    '<div class="welcome-d">' + t('welcome_d') + '</div>' +
    '<button class="welcome-x" data-act="welcome_x" aria-label="' + esc(t('welcome_x')) + '">×</button></div>';
}
function modal(html) { var m = $('#modal'); m.innerHTML = '<div class="sheet">' + html + '</div>'; m.classList.remove('hidden'); }
function closeModal() { var m = $('#modal'); m.classList.add('hidden'); m.innerHTML = ''; }
var SHEET_FN = [];
function sheet(title, rows) {
  SHEET_FN = rows.map(function (r) { return r.f; });
  modal('<h3>' + esc(title) + '</h3>' + rows.map(function (r, i) {
    return '<button class="opt ' + (r.on ? 'on' : '') + ' ' + (r.red ? 'red' : '') + '" data-act="sheetpick" data-v="' + i + '"><span>' + esc(r.l) + '</span><span>' + (r.on ? '✓' : '') + '</span></button>';
  }).join(''));
}
var PICK = null;
function picker(opts) { // {title, items:[{id,name,sub,img}], isSel, multi, onPick}
  PICK = opts;
  modal('<h3>' + esc(opts.title) + '</h3><div class="search">' + ICON.search + '<input id="pq" placeholder="' + esc(t('name')) + '"></div><div id="pl"></div>');
  paintPicker('');
}
function paintPicker(q) {
  q = q.toLowerCase();
  $('#pl').innerHTML = PICK.items.filter(function (x) { return !q || (x.name + ' ' + (x.sub || '')).toLowerCase().indexOf(q) >= 0; }).map(function (x) {
    return '<button class="pk" data-act="pkpick" data-v="' + esc(x.id) + '">' + (x.html || '<img class="lg ' + (x.sq ? 'sq' : '') + '" src="' + esc(x.img) + '">') + '<span class="nm">' + esc(x.name) + (x.sub ? ' <small style="color:var(--muted)">' + esc(x.sub) + '</small>' : '') + '</span><span class="ck">' + (PICK.multi && PICK.isSel(x.id) ? '✓' : '') + '</span></button>';
  }).join('');
}

/* ---------- charts ---------- */
// محور قوي ضد سبايك بداية هدية جديدة (v141): أول فلور ممكن يبقى 1100 وبعدين
// العروض تملأ السوق وينزل لـ28، فالمحور العادي يطلع لـ1400 وباقي الشارت يبقى
// خطًا مسطحًا تحت. الحل قصّ المحور بس (الداتا زي ما هي، والخط بيخرج من فوق)
// لما القمة شاذة فعلًا: برّه سور Tukey (Q3+1.5×IQR) وأكبر من 3×Q3، أو سبايك
// في أول ربع السلسلة أكبر من 4×أعلى النص التاني و8×وسيطه (اكتشاف سعر أولي).
// السعر الحالي عمره ما يتقصّ: لو آخر إغلاق نفسه هو الشاذ مفيش قصّ من ناحيته.
// والقصّ معلن دايمًا بنوتة فيها القمة/القاع الفعلي (chartClipNoteTxt)، في
// الشارت الحي وفي صورة التصدير، فمفيش رقم بيختفي من غير ما يتقال.
function chartRobustRange(data) {
  if (!data || data.length < 8) return null;
  var closes = [], maxV = -Infinity, minV = Infinity;
  for (var i = 0; i < data.length; i++) {
    var x = data[i], c = x.close != null ? x.close : x.value;
    if (typeof c !== 'number' || !isFinite(c) || c <= 0) continue;
    closes.push(c);
    var hi = typeof x.high === 'number' && isFinite(x.high) ? x.high : c;
    var lo = typeof x.low === 'number' && isFinite(x.low) && x.low > 0 ? x.low : c;
    if (hi > maxV) maxV = hi;
    if (lo < minV) minV = lo;
  }
  if (closes.length < 8 || !(maxV > minV)) return null;
  var sorted = closes.slice().sort(function (a, b) { return a - b; });
  var q = function (p) {
    var idx = (sorted.length - 1) * p, a = Math.floor(idx), b = Math.ceil(idx);
    return sorted[a] + (sorted[b] - sorted[a]) * (idx - a);
  };
  var q1 = q(0.25), q3 = q(0.75), iqr = q3 - q1;
  var fenceHi = q3 + 1.5 * iqr, fenceLo = q1 - 1.5 * iqr;
  var last = closes[closes.length - 1];
  // النص التاني = النظام الحالي؛ سبايك البداية بيتحكم عليه ضده
  var tail = closes.slice(Math.floor(closes.length / 2));
  var tailSorted = tail.slice().sort(function (a, b) { return a - b; });
  var tailMed = tailSorted[Math.floor((tailSorted.length - 1) / 2)];
  var tailMax = tailSorted[tailSorted.length - 1], tailMin = tailSorted[0];
  var headN = Math.max(1, Math.ceil(closes.length / 4));
  var headMax = -Infinity, headMin = Infinity;
  for (var h = 0; h < headN; h++) {
    if (closes[h] > headMax) headMax = closes[h];
    if (closes[h] < headMin) headMin = closes[h];
  }
  var inHi = null, inLo = null, outHi = 0, outLo = 0;
  closes.forEach(function (v) {
    if (v > fenceHi) outHi++; else if (inHi === null || v > inHi) inHi = v;
    if (v < fenceLo) outLo++; else if (inLo === null || v < inLo) inLo = v;
  });
  // قفزة مفاجئة بين نقطتين متتاليتين = تغيير نظام (سبايك بداية/انهيار)،
  // وترند ناعم صاعد أو هابط خطوة خطوة مش سبايك ومش بيتقصّ أبدًا
  var abruptHi = false, abruptLo = false;
  for (var j = 1; j < closes.length; j++) {
    if (closes[j - 1] > tailMax * 2 && closes[j - 1] / closes[j] >= 2.5) abruptHi = true;
    if (closes[j - 1] < tailMin / 2 && closes[j] / closes[j - 1] >= 2.5) abruptLo = true;
  }
  var capHi = null, capLo = null;
  if (last <= fenceHi && inHi !== null && maxV > fenceHi && maxV > q3 * 3 && outHi <= closes.length * 0.25) {
    capHi = inHi * 1.12;
  }
  if (abruptHi && last <= tailMax && headMax > tailMax * 4 && headMax > tailMed * 8 && maxV >= headMax) {
    var headCap = tailMax * 1.2;
    if (capHi === null || headCap < capHi) capHi = headCap;
  }
  if (capHi !== null && !(capHi < maxV * 0.8 && capHi > last)) capHi = null;
  if (last >= fenceLo && inLo !== null && minV < fenceLo && fenceLo > 0 && minV < q1 / 3 && outLo <= closes.length * 0.25) {
    capLo = inLo * 0.88;
  }
  if (abruptLo && last >= tailMin && headMin < tailMin / 4 && headMin < tailMed / 8 && minV <= headMin) {
    var headFloor = tailMin * 0.8;
    if (capLo === null || headFloor > capLo) capLo = headFloor;
  }
  if (capLo !== null && !(capLo > minV * 1.25 && capLo < last)) capLo = null;
  if (capHi === null && capLo === null) return null;
  return {
    min: capLo !== null ? capLo : minV,
    max: capHi !== null ? capHi : maxV,
    peak: maxV, trough: minV,
    clipHi: capHi !== null, clipLo: capLo !== null
  };
}
function chartClipNoteTxt(range) {
  if (!range) return '';
  var fmt = function (v) { return nf(v, v >= 100 ? 0 : 2); }, parts = [];
  if (range.clipHi) parts.push(t('chart_clip_hi').replace('{n}', fmt(range.peak)));
  if (range.clipLo) parts.push(t('chart_clip_lo').replace('{n}', fmt(range.trough)));
  return parts.join(' · ');
}
/* v154: أرقام الهيدر من السلسلة المعروضة نفسها (أول/آخر إغلاق حقيقي
   في المدى والسوق المختارين) — مش من فلور الصفحة ولا تغيّر 24 ساعة.
   نقاط الـwhitespace بتاعة الفجوات بتتخطى. نقطة واحدة = مفيش نسبة. */
function chartStats(data) {
  var first = null, last = null, n = 0;
  (data || []).forEach(function (x) {
    var v = x && (x.close != null ? x.close : x.value);
    if (typeof v !== 'number' || !isFinite(v) || v <= 0) return;
    if (first == null) first = v;
    last = v; n++;
  });
  if (!n) return null;
  return { first: first, last: last, n: n, chg: n > 1 && first > 0 ? (last - first) / first * 100 : null };
}
/* v159/v162: نسبة التغيّر المعروضة من meta.chg بتاعة
   data.js — أول نقطة مسعّرة معروضة فعلًا في المدى → آخر
   نقطة معروضة، زي المنافس (17.50→25.00 = +42.86%).
   meta موجودة وchg بتاعها null يعني النسبة مش مثبتة
   (نقطة واحدة/قطع منتهي): الهيدر «—» وممنوع نبعث نسبة
   أول→آخر إغلاق من وراها. من غير meta أصلًا
   (عملات/محفظة) بنرجع لأول→آخر إغلاق زي v154 بالظبط.
   اللون والتصدير والهيدر كلهم من هنا فمفيش سطح بيقول
   رقم وسطح تاني. */
function chartChg(data, meta) {
  var m = meta || (data && data.meta);
  if (m && 'chg' in m) {
    return typeof m.chg === 'number' && isFinite(m.chg) ? m.chg : null;
  }
  var st = chartStats(data);
  return st ? st.chg : null;
}
/* سعر خط الأساس (Baseline): الأساس المستقر من meta لما موجود،
   وإلا أول إغلاق حقيقي. خط أساس عند سبايك الاكتشاف ملوش معنى
   والمحور بيقصّه أصلًا. في وضع USD البيانات بتتحول وmeta.base
   بيفضل بعملة GRAM، فالأساس بيتحسب من نسبة meta نفسها:
   last / (1 + chg/100) بنفس عملة السلسلة المعروضة. */
function chartBasePrice(data, meta) {
  var st = chartStats(data);
  if (!st) return null;
  var chg = chartChg(data, meta);
  if (chg != null && chg > -100) return st.last / (1 + chg / 100);
  return st.first;
}
function chartDirColor(data) {
  var chg = chartChg(data);
  return chg != null && chg < 0 ? '#ef4444' : '#22c55e';
}
/* حارس الـwhitespace والـNaN: نقطة الفجوة {time} من غير إغلاق، أو
   إغلاق NaN/Infinity، عمرها ما توصل للمكتبة كقيمة — بتتحوّل
   whitespace صريحة (قطع في الخط) في كل الأنماط بما فيها الشموع،
   ونقطة بوقت غير صالح بتتسقط خالص. ده بيحمي كل مستهلكي الشارت
   المشترك (هدية/عملة/ستيكر/محفظة) مش الهدية بس. */
function chartCloseOk(x) { return !!x && isFinite(x.time) && isFinite(x.close) && x.close > 0; }
function chartCandleOk(x) {
  return chartCloseOk(x) && isFinite(x.open) && x.open > 0 &&
    isFinite(x.high) && x.high > 0 && isFinite(x.low) && x.low > 0;
}
/* v161: شموع من إغلاقات حقيقية لما النقط مفيهاش OHLC
   (لقطات الفلور القديمة): بنجمّع الإغلاقات المتتالية في
   باكيتات زمنية، open أول إغلاق وhigh/low أقصى/أدنى
   إغلاق وclose آخر إغلاق في الباكيت — كلها أرقام حقيقية
   من السلسلة، مفيش قيمة مخترعة. من غير ده اختيار
   «شموع» كان بيقع صامتًا لمساحة وشكله ما بيتغيرش.
   الفجوة بتقفل الباكيت، وهدفنا حوالي 60 شمعة بالكتير. */
function candleData(data) {
  var rows = (data || []).filter(function (x) { return x && isFinite(x.time); });
  if (rows.some(chartCandleOk) && rows.every(function (x) {
    return !chartCloseOk(x) || chartCandleOk(x);
  })) {
    return rows.map(function (x) { return chartCandleOk(x) ? x : { time: x.time }; });
  }
  var real = rows.filter(chartCloseOk);
  if (!real.length) return rows.map(function (x) { return { time: x.time }; });
  var span = real[real.length - 1].time - real[0].time;
  var bucket = Math.max(60, Math.ceil(span / 60 / 60) * 60);
  var out = [], cur = null;
  var flush = function () { if (cur) { out.push(cur); cur = null; } };
  rows.forEach(function (x) {
    if (!chartCloseOk(x)) { flush(); out.push({ time: x.time }); return; }
    var k = Math.floor(x.time / bucket) * bucket;
    if (cur && cur.time === k) {
      cur.high = Math.max(cur.high, x.close);
      cur.low = Math.min(cur.low, x.close);
      cur.close = x.close;
    } else {
      flush();
      cur = { time: k, open: x.close, high: x.close, low: x.close, close: x.close };
    }
  });
  flush();
  // أوقات طالعة strictly: باكيت بعد فجوة ممكن يصطدم
  // بوقت فجوة/باكيت قبله. المسعّرة بتكسب الـwhitespace،
  // وشمعتين في نفس الباكيت بيندمجوا — مفيش إغلاق حقيقي
  // بيضيع في الـdedupe.
  var byTime = {}, order = [];
  out.forEach(function (x) {
    var prev = byTime[x.time];
    if (!prev) { byTime[x.time] = x; order.push(x.time); return; }
    if (!chartCandleOk(prev) && chartCandleOk(x)) { byTime[x.time] = x; return; }
    if (chartCandleOk(prev) && chartCandleOk(x)) {
      prev.high = Math.max(prev.high, x.high);
      prev.low = Math.min(prev.low, x.low);
      prev.close = x.close;
    }
  });
  order.sort(function (a, b) { return a - b; });
  return order.map(function (tm) { return byTime[tm]; });
}
/* ---------- v155: إعدادات شارت الهدية/الموديل ----------
   النوع: line (مساحة مملوءة زي المرجع) / baseline / bar / candle.
   البيانات الإضافية: none / ma2 / ma6 / ma26 (متوسط متحرك 2/6 ساعة).
   الاختيار محفوظ في localStorage (arbton_gchset) وبيتطبق على شارت
   الهدية والموديل بس — العملات/المحفظة على S.cs زي ما هي، من غير
   أي أثر جانبي. أي قيمة غريبة/تالفة بترجع للافتراضي line+none. */
var GCH_TYPES = ['line', 'baseline', 'bar', 'candle'];
var GCH_MAS = ['none', 'ma2', 'ma6', 'ma26'];
function giftChartSettings() {
  var v = store.get('gchset', null) || {};
  return {
    type: GCH_TYPES.indexOf(v.type) >= 0 ? v.type : 'line',
    ma: GCH_MAS.indexOf(v.ma) >= 0 ? v.ma : 'none'
  };
}
function saveGiftChartSettings(v) {
  var clean = {
    type: GCH_TYPES.indexOf(v && v.type) >= 0 ? v.type : 'line',
    ma: GCH_MAS.indexOf(v && v.ma) >= 0 ? v.ma : 'none'
  };
  store.set('gchset', clean);
  return clean;
}
/* ترجمة نوع الإعدادات لاسم السلسلة الداخلي في addSeries/svgChartHtml.
   line بتاع المرجع مساحة مملوءة، فبيروح لـ'area' مش خط عادي. */
function giftTypeToSeries(type) {
  if (type === 'baseline') return 'baseline';
  if (type === 'bar') return 'bar';
  if (type === 'candle') return 'candles';
  return 'area';
}
/* v164: الرسم الدرجي للمدى القصير بس (24H/3D) — الفلور ثابت
   بين اللقطات فالخط الأفقي ثم القفزة أصدق وأمتلأ من الميل،
   والمدى الأطول يفضل خطه العادي عشان ما يبقاش سلّم مزدحم.
   الأعمدة/الشموع أصلًا من غير تنعيم فمش محتاجة الدرج. */
function giftStepFor(tf, type) {
  return (tf === '1D' || tf === '24H' || tf === '3D') &&
    type !== 'bar' && type !== 'candle';
}
/* متوسط متحرك بسيط بنافذة زمنية حقيقية (مش عدد نقط): لكل نقطة
   متوسط الإغلاقات الحقيقية في (t-window, t]. نقطة الفجوة بتفضل
   whitespace، والنقطة اللي نافذتها فيها إغلاق واحد بس whitespace
   برضه (متوسط نقطة واحدة = السعر نفسه، خط مزيف فوق الشارت).
   مؤشرين ماشيين لقدام بس: O(n) مهما كبرت السلسلة. */
function maSeries(data, windowSec) {
  var out = [], queue = [], sum = 0, head = 0, seg = [];
  (data || []).forEach(function (x) {
    if (!x || !isFinite(x.time)) return;
    if (!chartCloseOk(x)) {
      // v159: القطع بيصفّر نافذة المتوسط، مفيش متوسط عبر فجوة
      queue = []; sum = 0; head = 0; seg = [];
      out.push({ time: x.time }); return;
    }
    queue.push(x); sum += x.close; seg.push(x.close);
    while (head < queue.length && queue[head].time <= x.time - windowSec) {
      sum -= queue[head].close; head++;
    }
    var n = queue.length - head;
    if (n >= 2) out.push({ time: x.time, value: sum / n });
    else if (seg.length >= 3) {
      // v161: سلسلة لقطات متباعدة (فجوات أطول من النافذة)
      // كانت بتخلي المتوسط يختفي خالص وشكله «مش شغال».
      // بنرجع لمتوسط آخر إغلاقات حقيقية في نفس المقطع،
      // وطول الذيل بيتناسب مع النافذة (2س: 4، 6س: 8)
      // عشان الخطين ما يبقوش متطابقين في الشحيح.
      var tail = seg.slice(windowSec > 7200 ? -8 : -4), ts = 0;
      tail.forEach(function (v) { ts += v; });
      out.push({ time: x.time, value: ts / tail.length });
    } else out.push({ time: x.time });
  });
  return out;
}
/* «من 4 دقائق» لحبة آخر تحديث، من meta.liveAt/lastAt الحقيقي */
function chartAgoTxt(ts) {
  if (!ts || !isFinite(ts)) return '';
  var sec = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (sec < 60) return t('ch_ago_now');
  if (sec < 3600) return t('ch_ago_min').replace('{n}', Math.floor(sec / 60));
  if (sec < 86400) return t('ch_ago_hour').replace('{n}', Math.floor(sec / 3600));
  return t('ch_ago_day').replace('{n}', Math.floor(sec / 86400));
}
/* opts اختياري (v155): {ma:'none|ma2|ma6|ma26'} لشارت الهدية/الموديل
   بس. من غير opts السلوك القديم بالظبط (عملات/محفظة/تصدير عام). */
function addSeries(chart, data, forced, opts) {
  var up = '#22c55e', down = '#ef4444', s, st = forced || S.cs;
  var dir = chartDirColor(data);
  var range = chartRobustRange(data);
  var scaleOpt = range ? {
    autoscaleInfoProvider: function () {
      return { priceRange: { minValue: range.min, maxValue: range.max }, margins: { above: 12, below: 12 } };
    }
  } : {};
  // خط آخر سعر المتقطع + حبة السعر على المحور اليمين، بلون اتجاه المدى
  // v159: سلسلة منتهية بقطع ملهاش حبة/خط آخر سعر (مش حالي)
  var lastOpt = { priceLineVisible: false, lastValueVisible: !(opts && opts.noLast) };
  // v164: رسم درجي (step) لشارت الهدية/الموديل في 24H/3D —
  // السعر ثابت أفقيًا لحد النقطة الجاية وبعدين يقفز عموديًا،
  // من غير أي تنعيم/ميل مخترع بين النقط، فالمدى القصير بيبان
  // ممتلئ على عرضه الحقيقي. LineType.WithSteps في المكتبة.
  var stepOpt = (opts && opts.step) ? {
    lineType: (window.LightweightCharts && window.LightweightCharts.LineType &&
      window.LightweightCharts.LineType.WithSteps != null)
      ? window.LightweightCharts.LineType.WithSteps : 1
  } : {};
  var pts = (data || []).filter(function (x) { return x && isFinite(x.time); }).map(function (x) {
    return chartCloseOk(x) ? { time: x.time, value: x.close } : { time: x.time };
  });
  if (st === 'candles') {
    s = chart.addCandlestickSeries(Object.assign({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, borderVisible: true, wickUpColor: up, wickDownColor: down }, scaleOpt, lastOpt));
    s.setData(candleData(data));
  } else if (st === 'baseline' && chart.addBaselineSeries && chartStats(data)) {
    // خط أساس عند أول سعر مستقر في المدى (meta.base عبر chartBasePrice،
    // وإلا أول قيمة): أخضر فوقها وأحمر تحتها.
    // Lightweight Charts 4.1.3 فيها BaselineSeries أصلًا؛ لو نسخة
    // أقدم وصلت من CDN، الفرع اللي تحت بيقرّبها بمساحة + خط الأساس.
    var base = chartBasePrice(data);
    s = chart.addBaselineSeries(Object.assign({
      baseValue: { type: 'price', price: base },
      topLineColor: up, topFillColor1: 'rgba(34,197,94,.35)', topFillColor2: 'rgba(34,197,94,0)',
      bottomLineColor: down, bottomFillColor1: 'rgba(239,68,68,0)', bottomFillColor2: 'rgba(239,68,68,.35)',
      lineWidth: 3, pointMarkersVisible: false
    }, scaleOpt, lastOpt, stepOpt));
    s.setData(pts);
    if (s.createPriceLine) {
      try {
        s.createPriceLine({
          price: base, color: 'rgba(255,255,255,.45)', lineWidth: 1,
          lineStyle: (window.LightweightCharts && LightweightCharts.LineStyle && LightweightCharts.LineStyle.Dashed) || 2,
          axisLabelVisible: false, title: ''
        });
      } catch (e) {}
    }
  } else if (st === 'bar') {
    // أعمدة من قاعدة تحت أدنى إغلاق بشوية (مش من الصفر، وإلا المحور
    // يتمدد لصفر والأعمدة تبقى شريط مسطح). لون العمود باتجاهه عن
    // الإغلاق اللي قبله، وأول عمود بلون اتجاه المدى.
    var closes = (data || []).filter(chartCloseOk).map(function (x) { return x.close; });
    var loC = closes.length ? Math.min.apply(null, closes) : 0;
    var hiC = closes.length ? Math.max.apply(null, closes) : 0;
    var baseV = hiC > loC ? loC - (hiC - loC) * 0.08 : loC * 0.98;
    s = chart.addHistogramSeries(Object.assign({ base: baseV }, scaleOpt, lastOpt));
    var prevClose = null;
    s.setData((data || []).filter(function (x) { return x && isFinite(x.time); }).map(function (x) {
      if (!chartCloseOk(x)) return { time: x.time };
      var col = prevClose == null ? dir : (x.close >= prevClose ? up : down);
      prevClose = x.close;
      return { time: x.time, value: x.close, color: col };
    }));
  } else if (st === 'dots') {
    s = chart.addLineSeries(Object.assign({ color: dir, lineWidth: 2, pointMarkersVisible: true, pointMarkersRadius: 5, crosshairMarkerRadius: 6 }, scaleOpt, lastOpt));
    s.setData(pts);
  } else if (st === 'line') {
    s = chart.addLineSeries(Object.assign({ color: dir, lineWidth: 3, crosshairMarkerRadius: 5 }, scaleOpt, lastOpt, stepOpt));
    s.setData(pts);
  } else {
    s = chart.addAreaSeries(Object.assign({
      lineColor: dir, lineWidth: 3,
      topColor: dir === up ? 'rgba(34,197,94,.35)' : 'rgba(239,68,68,.35)',
      bottomColor: dir === up ? 'rgba(34,197,94,0)' : 'rgba(239,68,68,0)',
      pointMarkersVisible: false
    }, scaleOpt, lastOpt, stepOpt));
    s.setData(pts);
  }
  var stats = chartStats(data);
  if (stats && s.createPriceLine && !(opts && opts.noLast)) {
    try {
      s.createPriceLine({
        price: stats.last, color: dir, lineWidth: 1,
        lineStyle: (window.LightweightCharts && LightweightCharts.LineStyle && LightweightCharts.LineStyle.Dashed) || 2,
        axisLabelVisible: false, title: ''
      });
      // تقريب baseline لو المكتبة من غير BaselineSeries: مساحة
      // باتجاه المدى + خط أساس متقطع عند الأساس المستقر
      if (st === 'baseline' && !chart.addBaselineSeries) {
        s.createPriceLine({
          price: chartBasePrice(data), color: 'rgba(255,255,255,.45)', lineWidth: 1,
          lineStyle: (window.LightweightCharts && LightweightCharts.LineStyle && LightweightCharts.LineStyle.Dashed) || 2,
          axisLabelVisible: false, title: ''
        });
      }
    } catch (e) {}
  }
  // متوسطات متحركة فوق السلسلة الأساسية (هدية/موديل بس، بـopts).
  // نفس scaleOpt عشان ما توسّعش محور مقصوص، ومن غير حبة/خط سعر
  // خاص بيها عشان ما تزحمش محور اليمين.
  var ma = opts && opts.ma;
  if (ma === 'ma2' || ma === 'ma26') addMaLine(chart, data, 7200, '#f5b301', scaleOpt);
  if (ma === 'ma6' || ma === 'ma26') addMaLine(chart, data, 21600, '#38bdf8', scaleOpt);
  // v161: مفيش نقط مبيعات فوق الشارت — خط فلور نضيف
  // زي المرجع بالظبط (مصطفى رفض النقط الذهبية).
  return s;
}
function addMaLine(chart, data, windowSec, color, scaleOpt) {
  var pts = maSeries(data, windowSec);
  if (!pts.some(function (p) { return p.value != null; })) return null;
  var s = chart.addLineSeries(Object.assign({
    color: color, lineWidth: 2, priceLineVisible: false,
    lastValueVisible: false, crosshairMarkerVisible: false
  }, scaleOpt || {}));
  s.setData(pts);
  return s;
}
/* بديل SVG محلي لو مكتبة الشارت ما وصلتش من أي CDN: نفس الشكل
   (مساحة خضرا/حمرا، فجوات مقطوعة، خط متقطع وحبة آخر سعر، محاور،
   علامة ARBTON صغيرة) بدل شاشة فاضية. v155: بيحترم نوع إعدادات
   الهدية (baseline/bar/candles) والمتوسطات، تقريبًا بنفس الألوان. */
function svgChartHtml(data, w, h, forced, opts) {
  var real = (data || []).filter(chartCloseOk);
  if (!real.length) return '<div class="empty">' + t('no_history') + '</div>';
  w = w || 640; h = h || 340;
  // padR واسع كفاية لحبة/محور fmtPrice (ميكرو كوين 0.00001834 أو
  // هدية 12,345.67) من غير ما النص يطلع برّه الشارت
  var padR = 80, padB = 26, padT = 14, padL = 8;
  var t0 = real[0].time, t1 = real[real.length - 1].time;
  if (t1 <= t0) t1 = t0 + 3600;
  var vals = real.map(function (x) { return x.close; });
  var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
  if (hi <= lo) { hi = lo * 1.02 + 0.01; lo = lo * 0.98; }
  var padV = (hi - lo) * 0.12; hi += padV; lo -= padV;
  var X = function (tm) { return padL + (tm - t0) / (t1 - t0) * (w - padL - padR); };
  var Y = function (v) { return padT + (hi - v) / (hi - lo) * (h - padT - padB); };
  var dir = chartDirColor(data), stats = chartStats(data);
  var segs = [], cur = [];
  (data || []).forEach(function (x) {
    if (chartCloseOk(x)) cur.push([X(x.time), Y(x.close)]);
    else if (cur.length) { segs.push(cur); cur = []; }
  });
  if (cur.length) segs.push(cur);
  var paths;
  var slotW = real.length > 1 ? Math.max(2, (w - padL - padR) / real.length * 0.7) : 8;
  if (forced === 'bar') {
    var prevB = null;
    paths = real.map(function (x) {
      var col = prevB == null ? dir : (x.close >= prevB ? '#22c55e' : '#ef4444');
      prevB = x.close;
      var yTop = Y(x.close);
      return '<rect x="' + (X(x.time) - slotW / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + slotW.toFixed(1) + '" height="' + Math.max(1, h - padB - yTop).toFixed(1) + '" fill="' + col + '"/>';
    }).join('');
  } else if (forced === 'candles') {
    var cd = candleData(data).filter(chartCandleOk);
    var cslot = cd.length > 1 ? Math.max(2, (w - padL - padR) / cd.length * 0.7) : 8;
    paths = cd.map(function (x) {
      var col = x.close >= x.open ? '#22c55e' : '#ef4444', cx = X(x.time);
      var yO = Y(x.open), yC = Y(x.close);
      return '<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + Y(x.high).toFixed(1) + '" y2="' + Y(x.low).toFixed(1) + '" stroke="' + col + '" stroke-width="1.5"/>' +
        '<rect x="' + (cx - cslot / 2).toFixed(1) + '" y="' + Math.min(yO, yC).toFixed(1) + '" width="' + cslot.toFixed(1) + '" height="' + Math.max(1.5, Math.abs(yC - yO)).toFixed(1) + '" fill="' + col + '"/>';
    }).join('');
  } else if (forced === 'baseline') {
    // مقاطع ملونة فوق/تحت الأساس المستقر + تعبئة خفيفة لحد خط الأساس
    var baseP = chartBasePrice(data);
    var yBase = Y(baseP), baseSegs = [], curB = [];
    var flushB = function () { if (curB.length) { baseSegs.push(curB); curB = []; } };
    (data || []).forEach(function (x) {
      if (chartCloseOk(x)) curB.push(x); else flushB();
    });
    flushB();
    paths = baseSegs.map(function (seg) {
      var out = '';
      for (var i = 1; i < seg.length; i++) {
        var a = seg[i - 1], b = seg[i];
        var col = b.close >= baseP ? '#22c55e' : '#ef4444';
        if (opts && opts.step) {
          // v164: درجي — أفقي بسعر a لحد وقت b، ثم عمودي لسعر b
          out += '<path d="M' + X(a.time).toFixed(1) + ' ' + Y(a.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + Y(a.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + Y(b.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + yBase.toFixed(1) + ' L' + X(a.time).toFixed(1) + ' ' + yBase.toFixed(1) + ' Z" fill="' + col + '" opacity=".22"/>' +
            '<path d="M' + X(a.time).toFixed(1) + ' ' + Y(a.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + Y(a.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + Y(b.close).toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="2.5" stroke-linejoin="round"/>';
        } else {
          out += '<path d="M' + X(a.time).toFixed(1) + ' ' + Y(a.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + Y(b.close).toFixed(1) + ' L' + X(b.time).toFixed(1) + ' ' + yBase.toFixed(1) + ' L' + X(a.time).toFixed(1) + ' ' + yBase.toFixed(1) + ' Z" fill="' + col + '" opacity=".22"/>' +
            '<line x1="' + X(a.time).toFixed(1) + '" y1="' + Y(a.close).toFixed(1) + '" x2="' + X(b.time).toFixed(1) + '" y2="' + Y(b.close).toFixed(1) + '" stroke="' + col + '" stroke-width="2.5" stroke-linecap="round"/>';
        }
      }
      if (seg.length === 1) out += '<circle cx="' + X(seg[0].time).toFixed(1) + '" cy="' + Y(seg[0].close).toFixed(1) + '" r="4" fill="' + dir + '"/>';
      return out;
    }).join('') + '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + yBase.toFixed(1) + '" y2="' + yBase.toFixed(1) + '" stroke="rgba(255,255,255,.45)" stroke-dasharray="5 5"/>';
  } else {
    paths = segs.map(function (seg) {
      if (seg.length === 1) return '<circle cx="' + seg[0][0].toFixed(1) + '" cy="' + seg[0][1].toFixed(1) + '" r="4" fill="' + dir + '"/>';
      // v164: درجي في 24H/3D — أفقي لحد النقطة الجاية ثم عمودي،
      // من غير ميل/تنعيم بين النقط (نفس WithSteps بتاعة المكتبة)
      var line = (opts && opts.step)
        ? seg.map(function (p, i) {
            return i === 0 ? 'M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)
              : 'L' + p[0].toFixed(1) + ' ' + seg[i - 1][1].toFixed(1) +
                ' L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
          }).join(' ')
        : seg.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
      var area = line + ' L' + seg[seg.length - 1][0].toFixed(1) + ' ' + (h - padB) + ' L' + seg[0][0].toFixed(1) + ' ' + (h - padB) + ' Z';
      return '<path d="' + area + '" fill="' + dir + '" opacity=".22"/><path d="' + line + '" fill="none" stroke="' + dir + '" stroke-width="2.5" stroke-linejoin="round"/>';
    }).join('');
  }
  // خطوط المتوسط المتحرك فوق أي نوع (نفس ألوان المكتبة)
  var maSvg = function (windowSec, color) {
    var pts = maSeries(data, windowSec).filter(function (p) { return p.value != null; });
    if (pts.length < 2) return '';
    return '<path d="' + pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p.time).toFixed(1) + ' ' + Y(p.value).toFixed(1); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round"/>';
  };
  var maOpt = opts && opts.ma;
  if (maOpt === 'ma2' || maOpt === 'ma26') paths += maSvg(7200, '#f5b301');
  if (maOpt === 'ma6' || maOpt === 'ma26') paths += maSvg(21600, '#38bdf8');
  // المحور والحبة بـfmtPrice زي هيدر العملة: الميكرو كوين ما يبقاش
  // 0.00 في كل المحور (nf(v,2) كانت بتمسح سعره الحقيقي)
  var fmtV = function (v) { return fmtPrice(v); };
  var grid = [0, 0.25, 0.5, 0.75, 1].map(function (f) {
    var v = lo + (hi - lo) * f, y = Y(v);
    return '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="rgba(255,255,255,.08)"/>' +
      '<text x="' + (w - padR + 6) + '" y="' + (y + 4).toFixed(1) + '" fill="#9aa3b2" font-size="11">' + fmtV(v) + '</text>';
  }).join('');
  var fmtT = function (tm) { return cairoAxisTxt(tm, t1 - t0); };
  var times = [t0, t0 + (t1 - t0) / 2, t1].map(function (tm, i) {
    return '<text x="' + X(tm).toFixed(1) + '" y="' + (h - 8) + '" fill="#9aa3b2" font-size="11" text-anchor="' + (i === 0 ? 'start' : i === 2 ? 'end' : 'middle') + '">' + fmtT(tm) + '</text>';
  }).join('');
  var ly = Y(stats.last);
  var lastTag = (opts && opts.noLast) ? '' :
    '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="' + dir + '" stroke-dasharray="5 5"/>' +
    '<rect x="' + (w - padR + 2) + '" y="' + (ly - 11).toFixed(1) + '" width="' + (padR - 4) + '" height="22" rx="6" fill="' + dir + '"/>' +
    '<text x="' + (w - padR / 2) + '" y="' + (ly + 4).toFixed(1) + '" fill="#fff" font-size="12" font-weight="700" text-anchor="middle">' + fmtV(stats.last) + '</text>';
  return '<svg class="svgchart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img">' + grid + paths +
    lastTag + times + '</svg>';
}
function makeChart(box, data, forced, opts) {
  killChart();
  S.lastData = data; S.lastForced = forced; S.lastChartOpts = opts || null;
  if (!data || !chartStats(data)) { box.innerHTML = '<div class="empty">' + t('no_history') + '</div>'; return; }
  var giftDark = !!(S.cp && S.cp.giftChart);
  var paintFallback = function () {
    box.innerHTML = svgChartHtml(data, Math.max(320, box.clientWidth || 640), Math.max(260, box.clientHeight || 340), forced, opts);
    var wm2 = document.createElement('div'); wm2.className = 'chwm'; wm2.innerHTML = LOGO + esc(CONFIG.BRAND); box.appendChild(wm2);
  };
  if (!window.LightweightCharts) {
    // المكتبة لسه بتحمّل: SVG فورًا (مفيش شاشة فاضية) وبعدين نبدّل
    // للمكتبة لو وصلت ولسه نفس الصندوق على الشاشة
    paintFallback();
    loadLWC().then(function (ok) { if (ok && box.isConnected && S.lastData === data) makeChart(box, data, forced, opts); });
    return;
  }
  box.innerHTML = '';
  var dark = giftDark || S.theme !== 'light';
  // v159: محور الوقت بتوقيت القاهرة (المكتبة افتراضيًا UTC/جهاز)
  var realPts = (data || []).filter(chartCloseOk);
  var spanSec = realPts.length > 1 ? realPts[realPts.length - 1].time - realPts[0].time : 0;
  var chart = LightweightCharts.createChart(box, {
    width: box.clientWidth, height: box.clientHeight,
    // v155: شارت الهدية/الموديل أسود صريح زي المرجع، مش شفاف فوق كارت كحلي
    layout: { background: { color: giftDark ? '#000000' : 'transparent' }, textColor: dark ? '#9aa3b2' : '#333', fontSize: 12 },
    grid: { vertLines: { color: dark ? 'rgba(255,255,255,.05)' : '#e2e2ea' }, horzLines: { color: dark ? 'rgba(255,255,255,.07)' : '#e2e2ea' } },
    rightPriceScale: { borderVisible: false },
    localization: {
      timeFormatter: function (ts) { return fmtDate(ts); }
    },
    timeScale: {
      borderVisible: false, timeVisible: true, secondsVisible: false,
      tickMarkFormatter: function (ts) { return cairoAxisTxt(ts, spanSec); }
    },
    crosshair: { horzLine: { labelVisible: true }, vertLine: { labelVisible: true } },
    watermark: { visible: false }
  });
  var wm = document.createElement('div'); wm.className = 'chwm'; wm.innerHTML = LOGO + esc(CONFIG.BRAND); box.appendChild(wm);
  S.series = addSeries(chart, data, forced, opts);
  chart.timeScale().fitContent();
  S.chart = chart;
  if (window.ResizeObserver) {
    S.ro = new ResizeObserver(function () { try { chart.applyOptions({ width: box.clientWidth }); } catch (e) {} });
    S.ro.observe(box);
  }
}

/* generic chart page used by coins, gifts, models, portfolio.
   v155 شارت الهدية/الموديل (cfg.giftChart) زي سكرينشوت المرجع بالظبط
   بهوية ARBTON: صفحة سودا، هيدر أيقونة+اسم+سابلاي/ندرة شمال والسعر
   يمين ونسبة المدى تحته (من السلسلة المعروضة نفسها)، صف GRAM/USD +
   زرار إعدادات + حبة آخر تحديث، شارت أسود، شريط مدى 6M…24H، وحبة
   سوق عائمة في النص تحت. أزرار الموديلات/المشاركة/التنزيل/التنبيه/
   المفضلة في صف التابات عشان الهيدر يفضل زي المرجع. باقي الصفحات
   (عملات/محفظة) زي ما هي بالظبط. */
function chartPage(cfg) {
  S.cp = cfg; S.cpState = { tab: 'price', tf: cfg.tf, mode: cfg.mode || null, market: 'all', sn: 40, cur: 'gem' };
  var fav = cfg.isFav ? cfg.isFav() : false;
  var actions =
    (cfg.models ? '<button class="chip" data-act="cpmodels">' + t('models') + '</button>' : '') +
    '<button class="ib" data-act="share">' + ICON.share + '</button>' +
    '<button class="ib" data-act="dl">' + ICON.dl + '</button>' +
    (cfg.analyze && apiOn() ? '<button class="chip" data-act="pan">' + t('an_btn') + '</button>' : '') +
    (cfg.alertName && apiOn() ? '<button class="ib" data-act="palert">' + ICON.bell + '</button>' : '') +
    (cfg.isFav ? '<button class="ib ' + (fav ? 'on' : '') + '" id="favbtn" data-act="fav">' + (fav ? ICON.heartF : ICON.heart) + '</button>' : '');
  var tabs = '<button class="on" data-act="cptab" data-v="price">' + t('price') + '</button>' +
    (cfg.extra || []).map(function (x) { return '<button data-act="cptab" data-v="' + x.id + '">' + esc(x.label) + '</button>'; }).join('') +
    (cfg.overview ? '<button data-act="cptab" data-v="ov">' + t('overview') + '</button>' : '');
  var view = $('#view');
  if (cfg.giftChart) {
    view.className = 'gpage';
    view.innerHTML =
      '<div class="dhead ghead"><button class="ib" data-act="back">' + ICON.back + '</button>' +
      (cfg.imgHtml || '<img class="lg ' + (cfg.sq ? 'sq' : '') + '" src="' + esc(cfg.img) + '">') +
      '<div class="dt"><div class="dn">' + esc(cfg.title) + '</div>' + (cfg.sub ? '<div class="ds">' + esc(cfg.sub) + '</div>' : '') + '</div>' +
      // v164: عين المشاهدات جنب كتلة السعر/النسبة (هدية أو
      // موديل حسب الصفحة)، والضغط عليها بيفتح أعمدة يومية.
      // العدد مكانه محجوز «…» لحد ما الرد يوصل، من غير قفزة
      '<button class="gch-views" id="cpviews" data-act="chviews" aria-label="' + esc(t('views')) + '">' +
      ICON.eye + '<span id="cpviewsn">…</span></button>' +
      // v162: النسبة تحت السعر على طول وبمكان محجوز من أول
      // رسم («—») عشان تبان بوضوح ومفيش قفزة تخطيط لما توصل
      '<div class="gch-px" id="gpx"><div id="cpprice" class="gch-price">…</div><div id="cpchg" class="gch-chg"><span class="gch-pct flat">—</span></div></div>' +
      '</div>' +
      '<div class="tabs2 gtabs">' + tabs + '<span class="grow"></span>' + actions + '</div>' +
      '<div id="cpbody"></div>';
    // مشاهدة واحدة لكل فتحة صفحة: الجلب هنا بس، مش في
    // paintCP/drawCP (تبديل تاب/مدى وتحديث دوري ما يعدّوش)
    if (cfg.viewsGift) {
      viewsFetch(cfg).then(function (v) {
        cfg._views = v;
        viewsPaintHead(cfg, v);
      });
    }
  } else {
    view.className = '';
    view.innerHTML =
      '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button>' +
      (cfg.imgHtml || '<img class="lg ' + (cfg.sq ? 'sq' : '') + '" src="' + esc(cfg.img) + '">') +
      '<div class="dt"><div class="dn">' + esc(cfg.title) + '</div>' + (cfg.sub ? '<div class="ds">' + esc(cfg.sub) + '</div>' : '') +
      '<div class="dp">' + cfg.price + '</div></div>' + pillN(cfg.chg) +
      '<div class="grow"></div>' + actions +
      '</div>' +
      '<div class="tabs2">' + tabs + '</div>' +
      '<div id="cpbody"></div>';
  }
  paintCP();
}
function cpCtl(noModes) {
  var cfg = S.cp, st = S.cpState, h = '';
  // شارت الهدية: كنترولز السعر تحت الشارت (giftCtlHtml)، وهنا بس
  // شرائح السوق لتابات المبيعات/الفوليوم. الموديل كل الأسواق فقط.
  if (cfg.giftChart) {
    if (noModes && cfg.markets && !cfg.isModel) {
      h += '<div class="chips">' + MKT.map(function (m) { return '<button class="chip2 ' + (st.market === m ? 'on' : '') + '" data-act="cpmkt" data-v="' + m + '">' + esc(mktName(m)) + '</button>'; }).join('') + '</div>';
    }
    return h;
  }
  if (!noModes && cfg.modes && cfg.modes.length > 1) {
    h += '<div class="chips">' + cfg.modes.map(function (m) { return '<button class="chip2 ' + (st.mode === m ? 'on' : '') + '" data-act="cpmode" data-v="' + m + '">' + t('mode_' + m) + '</button>'; }).join('') + '</div>';
  }
  if (cfg.markets && !(cfg.hideMkt || ['frag']).includes(noModes ? '' : st.mode)) {
    h += '<div class="chips">' + MKT.map(function (m) { return '<button class="chip2 ' + (st.market === m ? 'on' : '') + '" data-act="cpmkt" data-v="' + m + '">' + esc(mktName(m)) + '</button>'; }).join('') + '</div>';
  }
  if (!noModes && cfg.curToggle) {
    h += '<div class="chips"><button class="chip2 ' + (st.cur !== 'usd' ? 'on' : '') + '" data-act="cpcur" data-v="gem">' + GEM + ' TON</button><button class="chip2 ' + (st.cur === 'usd' ? 'on' : '') + '" data-act="cpcur" data-v="usd">$USDT</button>' +
      '<span class="gapx"></span><button class="chip2 ' + (st.style !== 'line' ? 'on' : '') + '" data-act="cpstyle" data-v="candle">' + t('candles') + '</button><button class="chip2 ' + (st.style === 'line' ? 'on' : '') + '" data-act="cpstyle" data-v="line">' + t('line') + '</button></div>';
  }
  return h;
}
/* كنترولز شارت الهدية تحت الشارت (v155 زي المرجع): شريط مدى
   6M 3M 1M 7D 3D 24H، تحته حبة سوق عائمة في النص (لوجو + اسم
   السوق + Lowest price)، وتحتها صف صغير للوضع (فلور/مبيعات/
   Fragment) عشان يفضل متاح من غير ما يزحم الشكل. الأسواق المعروضة
   هي اللي ليها سلسلة فعلية بس (meta.markets بعد الجلب). */
function giftMarketLabel(m) {
  var st = S.cpState;
  return mktName(m) + (st.mode === 'floor' ? ' ' + t('ch_lowest') : st.mode === 'sales' ? ' · ' + t('mode_sales') : '');
}
function giftMarketLogo(m) {
  if (MKI[m]) return '<img class="gch-mktlogo" src="' + MKI[m] + '" alt="">';
  return GEM;
}
function giftMarketPillHtml() {
  var st = S.cpState;
  if (st.mode === 'frag') {
    return '<span class="gch-mktpill fixed">' + esc(t('mode_frag')) + '</span>';
  }
  return '<button class="gch-mktpill" data-act="chmkt" aria-label="' + esc(t('market')) + '">' +
    giftMarketLogo(st.market) + '<b>' + esc(giftMarketLabel(st.market)) + '</b>' +
    '<span class="gch-chev">⌄</span></button>';
}
function openGiftMarketSheet() {
  var cfg = S.cp, st = S.cpState;
  if (!cfg || !cfg.giftChart || st.mode === 'frag') return;
  var markets = st.metaMarkets || (cfg.isModel ? ['all'] : MKT);
  modal('<div class="chset"><div class="chset-grab"></div>' +
    '<h3 class="chset-title">' + esc(t('market')) + '</h3>' +
    '<div class="chset-mkts">' + markets.map(function (m) {
      return '<button class="chset-mkt' + (st.market === m ? ' on' : '') + '" data-act="chmktpick" data-v="' + esc(m) + '">' +
        giftMarketLogo(m) + '<span>' + esc(giftMarketLabel(m)) + '</span>' +
        (st.market === m ? '<span class="chset-check">✓</span>' : '') + '</button>';
    }).join('') + '</div></div>');
}
/* ---------- v164: مشاهدات الهدية/الموديل (عين جنب السعر) ----------
   عقد الباك إند الحقيقي: POST /api/views
   {collection, model?, days?} وinitData عبر apiPost نفسه،
   والرد {ok, total, today, days:[{day, n}]}. بنطلب 7 أيام
   صراحة عشان أعمدة الشيت تبقى أسبوع ثابت مهما كان افتراضي
   الباك إند. viewsNorm بيحوّل day لتسمية العمود الداخلية d
   وبيحتفظ بـtoday منظّف (null لو مش رقم صالح، مش صفر مخترع).
   الطلب مرة واحدة عند فتح الصفحة (هو اللي بيعدّ المشاهدة)،
   ومفيش إعادة عند تبديل تاب/مدى/سوق أو تحديث الـ60 ثانية،
   عشان العدد ما يتضخمش من نفس الفتحة. الفشل/غياب الباك إند
   بيبان «—» بصراحة، مش صفر مخترع. */
function viewsNorm(r) {
  if (!r || !r.ok) return null;
  var total = (r.total == null || r.total === '') ? NaN : +r.total;
  if (!isFinite(total) || total < 0) return null;
  var today = (r.today == null || r.today === '') ? NaN : +r.today;
  var days = (Array.isArray(r.days) ? r.days : []).map(function (x) {
    var n = +(x && x.n);
    return { d: x && x.day, n: isFinite(n) && n > 0 ? Math.round(n) : 0 };
  }).filter(function (x) { return x.d != null && x.d !== ''; });
  return {
    total: Math.round(total),
    today: isFinite(today) && today >= 0 ? Math.round(today) : null,
    days: days
  };
}
function viewsFetch(cfg) {
  if (cfg._viewsP) return cfg._viewsP;
  if (!apiOn() || !cfg.viewsGift) {
    cfg._viewsP = Promise.resolve(null);
    return cfg._viewsP;
  }
  var body = { collection: cfg.viewsGift };
  if (cfg.viewsModel) body.model = cfg.viewsModel;
  body.days = 7;
  cfg._viewsP = apiPost('/api/views', body, false,
    { timeoutMs: 8000, noRetry: true })
    .then(viewsNorm).catch(function () { return null; });
  return cfg._viewsP;
}
function viewsPaintHead(cfg, v) {
  if (S.cp !== cfg) return;
  var el = $('#cpviewsn');
  if (el) el.textContent = v ? nf(v.total, 0) : '—';
}
function viewsDayLabel(d) {
  // d ممكن تيجي 'YYYY-MM-DD' أو timestamp (ثواني/مللي) —
  // التسمية يوم/شهر بتوقيت القاهرة، والغريب يبان زي ما هو
  var ts = null;
  if (typeof d === 'number' || /^\d+$/.test(String(d))) {
    var num = +d;
    ts = num > 1e12 ? Math.floor(num / 1000) : num > 1e9 ? num : null;
  } else {
    var parsed = Date.parse(String(d));
    if (isFinite(parsed)) ts = Math.floor(parsed / 1000);
  }
  if (!ts) return String(d);
  return new Date(ts * 1000).toLocaleDateString('en-GB',
    { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short' });
}
function viewsSheetHtml(cfg, v) {
  var head = '<div class="chset"><div class="chset-grab"></div>' +
    '<h3 class="chset-title">' + ICON.eye + ' ' + esc(t('views')) +
    (v ? ' · ' + nf(v.total, 0) : '') + '</h3>' +
    '<p class="chset-sub">' + esc(cfg.title) + '</p>';
  if (!v) {
    return head + '<div class="empty gch-views-empty">' +
      esc(t('views_unavailable')) + '</div></div>';
  }
  if (!v.days.length) {
    return head + '<div class="empty gch-views-empty">' +
      esc(t('views_no_days')) + '</div></div>';
  }
  var mx = Math.max.apply(null, v.days.map(function (x) { return x.n; }).concat([1]));
  // أعمدة يومية: العدد فوق العمود والتاريخ تحته، وارتفاع
  // العمود بنسبة اليوم الأعلى (يوم صفر = خط أرضي صغير باين)
  var bars = v.days.map(function (x) {
    var h = x.n > 0 ? Math.max(4, Math.round(x.n / mx * 100)) : 2;
    return '<div class="gch-vcol" title="' + esc(viewsDayLabel(x.d)) +
      ': ' + nf(x.n, 0) + '"><b>' + nf(x.n, 0) + '</b>' +
      '<i style="height:' + h + '%"></i>' +
      '<small>' + esc(viewsDayLabel(x.d)) + '</small></div>';
  }).join('');
  return head + '<div class="gch-vbars">' + bars + '</div></div>';
}
function openViewsSheet() {
  var cfg = S.cp;
  if (!cfg || !cfg.giftChart) return;
  if (cfg._views !== undefined) {
    modal(viewsSheetHtml(cfg, cfg._views));
    return;
  }
  // لسه بيحمّل: شيت فيه skeleton في نفس مكان الأعمدة،
  // ويتملى لما الرد يوصل لو الشيت لسه مفتوح على نفس الصفحة
  modal('<div class="chset"><div class="chset-grab"></div>' +
    '<h3 class="chset-title">' + ICON.eye + ' ' + esc(t('views')) + '</h3>' +
    '<p class="chset-sub">' + esc(cfg.title) + '</p>' +
    '<div class="gch-vbars" id="cpviewsbars">' +
    '<span class="sup-skel-line" style="min-width:70%"></span></div></div>');
  viewsFetch(cfg).then(function (v) {
    cfg._views = v;
    viewsPaintHead(cfg, v);
    var box = $('#cpviewsbars');
    if (box && S.cp === cfg) modal(viewsSheetHtml(cfg, v));
  });
}
function giftCtlHtml() {
  var cfg = S.cp, st = S.cpState;
  var h = '<div class="tfs granges">' + cfg.tfs.map(function (x) {
    return '<button class="tf ' + (x === st.tf ? 'on' : '') + '" data-act="tf" data-v="' + x + '">' + (TF_LABEL[x] || x) + '</button>';
  }).join('') + '</div>';
  h += '<div class="gch-mktrow" id="gchmktwrap">' + giftMarketPillHtml() + '</div>';
  if (cfg.modes && cfg.modes.length > 1) {
    h += '<div class="gch-modes">' + cfg.modes.map(function (m) {
      return '<button class="chip2 ' + (st.mode === m ? 'on' : '') + '" data-act="cpmode" data-v="' + m + '">' + t('mode_' + m) + '</button>';
    }).join('') + '</div>';
  }
  if (diagOn() && cfg.isModel && st.mode === 'floor') h += '<div class="note gch-note" id="gchmodelnote">' + esc(t('ch_model_all')) + '</div>';
  return h;
}
function bindGiftCtl() {
  var cur = $('#cpcursel');
  if (cur) cur.onchange = function () { S.cpState.cur = cur.value; paintCP(); };
}
/* ---------- v155: شيت إعدادات الشارت ----------
   شيت سفلي داكن (مقبض + عنوان + وصف): شبكة نوع الشارت (٤)، شبكة
   البيانات الإضافية (٤)، وزرار Done أزرق كبير. الاختيار مسودة
   لحد Done؛ Done بيحفظ في localStorage وبيعبد رسم الشارت الحالي
   من نفس الداتا المعروضة من غير جلب جديد. */
function chPrevSvg(kind) {
  var line = '<path d="M4 26 L14 18 L22 22 L32 10 L42 14 L52 5" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
  var inner = '';
  if (kind === 'line') {
    inner = '<path d="M4 26 L14 18 L22 22 L32 10 L42 14 L52 5 L52 32 L4 32 Z" fill="rgba(34,197,94,.28)"/>' + line;
  } else if (kind === 'baseline') {
    inner = '<line x1="2" x2="54" y1="19" y2="19" stroke="rgba(255,255,255,.45)" stroke-dasharray="4 4"/>' +
      '<path d="M4 26 L14 18 L22 22" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M22 22 L32 10 L42 14 L52 5" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
  } else if (kind === 'bar') {
    inner = [10, 16, 12, 20, 15, 24].map(function (hh, i) {
      return '<rect x="' + (5 + i * 9) + '" y="' + (32 - hh) + '" width="5.5" height="' + hh + '" rx="1.5" fill="' + (i % 2 ? '#ef4444' : '#22c55e') + '"/>';
    }).join('');
  } else if (kind === 'candle') {
    inner = [[8, 12, 24, 1], [19, 8, 20, 0], [30, 6, 18, 1], [41, 10, 22, 1], [50, 5, 15, 0]].map(function (c) {
      var col = c[3] ? '#22c55e' : '#ef4444';
      return '<line x1="' + c[0] + '" x2="' + c[0] + '" y1="' + c[1] + '" y2="' + c[2] + '" stroke="' + col + '" stroke-width="1.6"/>' +
        '<rect x="' + (c[0] - 3) + '" y="' + (c[1] + 3) + '" width="6" height="' + (c[2] - c[1] - 6) + '" rx="1" fill="' + col + '"/>';
    }).join('');
  } else if (kind === 'none') {
    inner = line;
  } else if (kind === 'ma2') {
    inner = line + '<path d="M4 29 L16 24 L26 25 L38 16 L52 11" fill="none" stroke="#f5b301" stroke-width="2" stroke-linecap="round"/>';
  } else if (kind === 'ma6') {
    inner = line + '<path d="M4 30 L18 27 L32 22 L52 15" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>';
  } else {
    inner = line +
      '<path d="M4 29 L16 24 L26 25 L38 16 L52 11" fill="none" stroke="#f5b301" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M4 30 L18 27 L32 22 L52 15" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>';
  }
  return '<svg class="chset-prev" viewBox="0 0 56 36" aria-hidden="true">' + inner + '</svg>';
}
function paintChartSettings() {
  var d = S.chDraft || giftChartSettings();
  S.chDraft = d;
  var typeCard = function (v, labelKey) {
    return '<button class="chset-card' + (d.type === v ? ' on' : '') + '" data-act="chsettype" data-v="' + v + '">' +
      chPrevSvg(v) + '<span>' + esc(t(labelKey)) + '</span></button>';
  };
  var maCard = function (v, labelKey) {
    return '<button class="chset-card' + (d.ma === v ? ' on' : '') + '" data-act="chsetma" data-v="' + v + '">' +
      chPrevSvg(v) + '<span>' + esc(t(labelKey)) + '</span></button>';
  };
  modal('<div class="chset"><div class="chset-grab"></div>' +
    '<h3 class="chset-title">' + esc(t('ch_set_title')) + '</h3>' +
    '<p class="chset-sub">' + esc(t('ch_set_sub')) + '</p>' +
    '<div class="chset-sec">' + esc(t('ch_type')) + '</div>' +
    '<div class="chset-grid">' +
    typeCard('line', 'ch_type_line') + typeCard('baseline', 'ch_type_baseline') +
    typeCard('bar', 'ch_type_bar') + typeCard('candle', 'ch_type_candle') +
    '</div>' +
    '<div class="chset-sec">' + esc(t('ch_add_data')) + '</div>' +
    '<div class="chset-grid">' +
    maCard('none', 'ch_ma_none') + maCard('ma2', 'ch_ma_2h') +
    maCard('ma6', 'ch_ma_6h') + maCard('ma26', 'ch_ma_both') +
    '</div>' +
    '<button class="chset-done" data-act="chsetdone">' + esc(t('done')) + '</button>' +
    '</div>');
}
function openChartSettings() {
  S.chDraft = giftChartSettings();
  paintChartSettings();
}
/* v161: الاختيار بيتحفظ ويتطبق فورًا عند لمس الكارت،
   مش مستني Done — مصطفى بدّل النوع ومشافش أي تغيير.
   Done بيقفل الشيت بس. التطبيق من نفس الداتا المعروضة
   من غير جلب جديد، ولو مفيش داتا الاختيار محفوظ لأول رسم. */
function applyGiftChartSettings() {
  var saved = saveGiftChartSettings(S.chDraft || giftChartSettings());
  S.chDraft = saved;
  if (S.cp && S.cp.giftChart && S.cpState && S.cpState.tab === 'price' &&
      S.lastData && $('#chart')) {
    var prevOpts = S.lastChartOpts || {};
    makeChart($('#chart'), S.lastData, giftTypeToSeries(saved.type),
      { ma: saved.ma, noLast: prevOpts.noLast,
        step: giftStepFor(S.cpState.tf, saved.type) });
  }
  return saved;
}
function paintCP() {
  var cfg = S.cp, st = S.cpState, body = $('#cpbody');
  killChart();
  // سعر الهيدر بتاع تاب السعر بس: في التابات التانية بيختفي بدل
  // ما يفضل معلّق بسعر مدى مش معروض دلوقتي
  if (cfg.giftChart) {
    var gpx = $('#gpx');
    if (gpx) gpx.style.display = st.tab === 'price' ? '' : 'none';
  }
  if (st.tab === 'ov') {
    // كارت Supply فوق كارت الـkv (لكل مجموعة هدية، مش صفحة موديل)، وصفوفه المكررة بتتشال عند ظهوره فعلًا
    body.innerHTML = (cfg.supply ? supplyMountHtml(cfg.supply) : '') +
      '<div class="card" id="ovc">' + cfg.overview.map(function (r) { return '<div class="kv"' + (r[3] ? ' data-supdup="1"' : '') + '><span>' + (r[2] ? r[0] : esc(r[0])) + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>';
    if (cfg.supply) supplyMount(cfg.supply);
    if (cfg.card) body.insertAdjacentHTML('beforeend', '<button class="btn" data-act="gcard" style="width:100%;margin:6px 0">' + t('card') + '</button>');
    if (cfg.ovAsync) {
      var otk = S.ctok;
      cfg.ovAsync().then(function (rows) {
        var c = $('#ovc'); if (!c || otk !== S.ctok || !rows || !rows.length) return;
        c.insertAdjacentHTML('beforeend', rows.map(function (r) { return '<div class="kv"><span>' + esc(r[0]) + '</span><b>' + r[1] + '</b></div>'; }).join(''));
      }).catch(function () {});
    }
    return;
  }
  var ex = (cfg.extra || []).find(function (x) { return x.id === st.tab; });
  if (ex) { body.innerHTML = cpCtl(true) + '<div id="cpx"><div class="loading">' + t('loading') + '</div></div>'; var tk = ++S.ctok; ex.render($('#cpx'), st, function () { return tk === S.ctok && $('#cpx'); }); return; }
  var note = diagOn() ? (typeof cfg.note === 'function' ? cfg.note(st) : (cfg.note || '')) : '';
  if (cfg.giftChart) {
    // v155 زي المرجع: صف [GRAM Price ⌄] [إعدادات] … [🕐 من كام]،
    // الشارت الأسود، وبعده المدى وحبة السوق والوضع الصغير.
    // السعر والنسبة في الهيدر وبيتمَلوا من السلسلة في drawCP،
    // وحبة آخر تحديث من meta.liveAt/lastAt في giftChartMetaUi.
    body.innerHTML =
      '<div class="gchartcard">' +
      '<div class="gch-ctlrow">' +
      '<select id="cpcursel" class="gch-sel" aria-label="' + esc(t('ch_gram_price')) + '">' +
      '<option value="gem"' + (st.cur !== 'usd' ? ' selected' : '') + '>' + esc(t('ch_gram_price')) + '</option>' +
      '<option value="usd"' + (st.cur === 'usd' ? ' selected' : '') + '>' + esc(t('ch_usd_price')) + '</option></select>' +
      '<button class="gch-setbtn" data-act="chset" aria-label="' + esc(t('ch_set_title')) + '">' + ICON.settings + '</button>' +
      '<span class="grow"></span>' +
      '<span class="gch-ago" id="cpago" style="display:none"></span>' +
      '</div>' +
      '<div id="chart" class="chart gchart"></div>' +
      giftCtlHtml() +
      '<div class="note gch-note" id="cpnote"' + (note ? '' : ' style="display:none"') + '>' + esc(note) + '</div>' +
      '</div>';
    bindGiftCtl();
    drawCP();
    return;
  }
  body.innerHTML = cpCtl() + '<div class="tfs">' + cfg.tfs.map(function (x) { return '<button class="tf ' + (x === st.tf ? 'on' : '') + '" data-act="tf" data-v="' + x + '">' + x + '</button>'; }).join('') + '</div><div id="chart" class="chart"></div>' + '<div class="note" id="cpnote"' + (note ? '' : ' style="display:none"') + '>' + esc(note) + '</div>';
  drawCP();
}
/* تحديث هيدر شارت الهدية + حالات المدى/السوق + النوتة من meta
   السلسلة اللي اتجلبت فعلًا. مفيش تبديل صامت لوضع تاني أبدًا. */
function giftChartMetaUi(data, meta) {
  var cfg = S.cp, st = S.cpState, stats = chartStats(data);
  var priceEl = $('#cpprice'), chgEl = $('#cpchg');
  if (priceEl && chgEl) {
    if (stats && !(meta && meta.endBreak)) {
      priceEl.innerHTML = st.cur === 'usd' ? '$' + fmtPrice(stats.last) : GEM + fmtPrice(stats.last);
      // v162: النسبة من meta.chg — أول نقطة معروضة → آخر
      // نقطة معروضة، واللون من إشارة نفس الرقم. سلسلة
      // منتهية بقطع (مفيش عروض/مش معروف) سعرها «—» مش
      // آخر قديم.
      var headChg = chartChg(data, meta);
      if (headChg != null) {
        var chgR = Math.round(headChg * 100) / 100;
        // v162: سهم اتجاه + إشارة، تحت السعر وبخط كبير واضح
        chgEl.innerHTML = '<span class="gch-pct ' + (chgR > 0 ? 'up' : chgR < 0 ? 'down' : 'flat') + '">' +
          (chgR > 0 ? '▲ +' : chgR < 0 ? '▼ ' : '') + chgR.toFixed(2) + '%</span>';
      } else {
        chgEl.innerHTML = '<span class="gch-pct flat">—</span>';
      }
    } else {
      priceEl.textContent = '—';
      chgEl.innerHTML = '<span class="gch-pct flat">—</span>';
    }
  }
  // حبة آخر تحديث: وقت النقطة الحية لو موجودة، وإلا آخر نقطة
  // مسجلة — الاتنين من meta الحقيقي، ومفيش حبة من غير وقت
  var agoEl = $('#cpago');
  if (agoEl) {
    var agoTs = diagOn() && meta && Math.max(meta.liveAt || 0, meta.lastAt || 0,
      meta.recAsOf || 0, meta.breakAt || 0) || null;
    var agoTxt = agoTs ? chartAgoTxt(agoTs) : '';
    if (agoTxt) {
      agoEl.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' + esc(agoTxt);
      agoEl.style.display = '';
    } else {
      agoEl.innerHTML = '';
      agoEl.style.display = 'none';
    }
  }
  if (!meta) return;
  var now = Math.floor(Date.now() / 1000);
  // حالات المدى من meta العالمية (availableFrom/lastAt قبل قصّ
  // المدى): مفيش نقطة في النافذة = معطّل حتى لو المدى الحالي فاضي،
  // والبيانات أقصر من المدى = موسوم «أقصر» بدل ما يبان كامل
  // أحدث معرفة فعلية: آخر سعر أو آخر فحص كثيف أو قطع مؤكد
  var knownAt = Math.max(meta.lastAt || 0, meta.recAsOf || 0, meta.breakAt || 0) || null;
  document.querySelectorAll('.granges .tf').forEach(function (b) {
    var sec = TF_SEC[b.dataset.v] || 0;
    var empty = sec > 0 && (knownAt == null || knownAt < now - sec);
    var short = sec > 0 && meta.availableFrom != null && meta.availableFrom > now - sec + 3600;
    // المدى المختار حاليًا ما يتعطّلش وهو مختار (شريط v155 مفيهوش
    // All كمخرج): الفاضي بيبان من رسالة الشارت نفسه
    b.disabled = !!empty && b.dataset.v !== st.tf;
    // v166: وسم «أقصر من المدى» (نقطة + عنوان) تشخيص بس؛
    // تعطيل المدى الفاضي نفسه سلوك واجهة ويفضل زي ما هو
    b.classList.toggle('short', diagOn() && !!short && !empty);
    b.title = diagOn() ? (empty ? t('ch_range_empty') : short ? t('ch_short') : '') : '';
    b.textContent = (TF_LABEL[b.dataset.v] || b.dataset.v) + (diagOn() && short && !empty ? ' ·' : '');
  });
  // حبة السوق: أسواق ليها سلسلة فعلية بس، وبتتحدث في مكانها
  if (meta.markets && meta.markets.length) {
    st.metaMarkets = meta.markets;
    var wrap = $('#gchmktwrap');
    if (wrap) wrap.innerHTML = giftMarketPillHtml();
  }
  var notes = [];
  // v166: كل نوتات الشارت دي (تعريف/منذ/أقصر/كثيف جزئي أو
  // قديم/حي أو لقطة بوقته) تشخيص بس، مش للمستخدم العادي
  var base = diagOn() ? (typeof cfg.note === 'function' ? cfg.note(st) : (cfg.note || '')) : '';
  if (base) notes.push(base);
  if (diagOn()) {
  if (meta.availableFrom) notes.push(t('ch_since').replace('{d}', fmtDate(meta.availableFrom)));
  var sec2 = TF_SEC[st.tf] || 0;
  if (sec2 > 0 && meta.availableFrom != null && meta.availableFrom > now - sec2 + 3600) notes.push(t('ch_short'));
  // v159: وسم التاريخ الكثيف — جزئي/قديم/منتهي بقطع، بوقته
  if (meta.endBreak && meta.breakAt) {
    notes.push(t(meta.endState === 'none' ? 'ch_rec_none' : 'ch_rec_gap')
      .replace('{t}', fmtDate(meta.breakAt)));
  } else if (meta.recStale && meta.recAsOf) {
    notes.push(t('ch_rec_stale').replace('{t}', fmtDate(meta.recAsOf)));
  }
  if (meta.recPartial) notes.push(t('ch_rec_partial'));
  // آخر نقطة معروفة بتتسمى بنوعها الحقيقي: حية (ولو جزئية) حتى لو
  // برّه المدى المعروض، ولقطة لو هي آخر نقطة مسجلة
  if (meta.liveAt) notes.push(t(meta.partial ? 'ch_partial_at' : 'ch_live_at').replace('{t}', fmtDate(meta.liveAt)));
  else if (meta.lastAt && !meta.endBreak) notes.push(t(meta.lastIsLive ? (meta.partial ? 'ch_partial_at' : 'ch_live_at') : 'ch_snap_at').replace('{t}', fmtDate(meta.lastAt)));
  }
  // نوتة الموديل بتتبدل لو الكثيف أعلن أسواق بعينها للموديل
  var mn = $('#gchmodelnote');
  if (mn && cfg.isModel) {
    mn.textContent = meta.markets && meta.markets.length > 1
      ? t('ch_model_markets') : t('ch_model_all');
  }
  var nt = $('#cpnote');
  if (nt) { nt.style.display = notes.length ? '' : 'none'; nt.textContent = notes.join(' · '); }
}
function drawCP() {
  var tok = ++S.ctok, box = $('#chart');
  if (!box) return;
  // تصفير هيدر الهدية قبل الجلب: تغيير المدى (tf) بينده drawCP على
  // طول من غير paintCP، فمن غير التصفير سعر ونسبة المدى اللي فات
  // يفضلوا باينين تحت المدى الجديد أثناء التحميل ولو الجلب فشل.
  // وS.lastData بتتصفّر عشان التصدير ما يستخدمش سلسلة مدى قديم
  // بعنوان المدى الجديد.
  S.lastData = null;
  if (S.cp && S.cp.giftChart) {
    var priceEl = $('#cpprice'), chgEl = $('#cpchg');
    if (priceEl) priceEl.textContent = '…';
    // مكان النسبة تحت السعر محجوز «—» أثناء التحميل، مش فاضي
    if (chgEl) chgEl.innerHTML = '<span class="gch-pct flat">—</span>';
    // نوتة الـmeta القديمة (أقصر من المدى/وقت حي أو لقطة) بتاعة
    // المدى اللي فات، فبتتمسح مع الهيدر وترجع من meta الجلب الجديد
    var noteEl = $('#cpnote');
    if (noteEl) { noteEl.textContent = ''; noteEl.style.display = 'none'; }
    var agoEl = $('#cpago');
    if (agoEl) { agoEl.innerHTML = ''; agoEl.style.display = 'none'; }
  }
  box.innerHTML = loadingBox();
  S.cp.fetch(S.cpState.tf, S.cpState).then(function (data) {
    if (tok !== S.ctok || !$('#chart')) return;
    var meta = data && data.meta ? data.meta : null;
    // السوق المختار ملوش سلسلة فعلية: نرجع «كل الأسواق» مرة واحدة
    // ونعيد الرسم بيها، بدل شارت فاضي بسوق وهمي
    if (S.cp.giftChart && meta && meta.markets && meta.markets.length &&
        S.cpState.mode !== 'frag' && meta.markets.indexOf(S.cpState.market) < 0) {
      S.cpState.market = 'all'; S.cpState.metaMarkets = meta.markets; paintCP(); return;
    }
    if (data && data.length && S.cp.curToggle && S.cpState.cur === 'usd') {
      var converted = data.map(function (p) { var r = {}; for (var k in p) r[k] = p[k]; ['open', 'high', 'low', 'close', 'value'].forEach(function (f) { if (typeof r[f] === 'number') r[f] *= Gifts.tonUsd; }); return r; });
      converted.meta = meta;
      data = converted;
    }
    var stats = chartStats(data);
    if (S.cp.giftChart) giftChartMetaUi(data, meta);
    if (!stats) {
      // فاضي بصراحة في نفس الوضع والمدى والسوق — مفيش تبديل صامت
      // للمبيعات ولا لأي مصدر تاني (v154)
      S.lastData = null;
      var msg = S.cp.emptyMsg ? S.cp.emptyMsg(S.cpState) : t('no_history');
      if (diagOn() && meta && meta.lastAt) msg += ' ' + t(meta.lastIsLive ? (meta.partial ? 'ch_partial_at' : 'ch_live_at') : 'ch_snap_at').replace('{t}', fmtDate(meta.lastAt));
      $('#chart').innerHTML = '<div class="empty">' + esc(msg) + '</div>';
      return;
    }
    // v159: نقطة واحدة في المدى = رسالة صادقة بسعرها ووقتها،
    // مش خط مسطح مزيف ولا نسبة مخترعة (الهيدر بيقول «—»).
    if (S.cp.giftChart && stats.n < 2) {
      S.lastData = null;
      var oneT = meta && meta.firstAt ? meta.firstAt : null;
      var oneP = S.cpState.cur === 'usd' ? '$' + fmtPrice(stats.last) : GEM + fmtPrice(stats.last);
      $('#chart').innerHTML = '<div class="empty">' + esc(t('ch_one_point'))
        .replace('{p}', function () { return oneP; })
        .replace('{t}', esc(oneT ? fmtDate(oneT) : '—')) + '</div>';
      return;
    }
    // v155: نوع شارت الهدية/الموديل والمتوسطات من إعدادات الشارت
    // المحفوظة. المبيعات القليلة بتتعلن بنوتة few_pts زي ما هي،
    // والنقط بتظهر على المساحة نفسها (pointMarkersVisible ≤15).
    var sparse = diagOn() && stats.n <= 15 && S.cp.giftChart && S.cpState.mode === 'sales';
    var gset = S.cp.giftChart ? giftChartSettings() : null;
    var forced = S.cp.giftChart ? giftTypeToSeries(gset.type)
      : (stats.n <= 15 && !S.cpState.style && (S.cp.curToggle || S.cp.sparse) ? 'dots'
        : S.cpState.style === 'line' ? 'area' : S.cp.forceStyle);
    makeChart($('#chart'), data, forced,
      gset ? { ma: gset.ma, noLast: !!(meta && meta.endBreak),
        step: giftStepFor(S.cpState.tf, gset.type) } : null);
    // نوتة قصّ المحور (v141) بتتضاف على نوتة الصفحة، مش بتمسحها: القمة الفعلية معلنة
    var clipTxt = chartClipNoteTxt(chartRobustRange(data));
    if (sparse || clipTxt) {
      var nt = $('#cpnote');
      if (nt) {
        var notes = [];
        if (nt.textContent) notes.push(nt.textContent);
        if (sparse) notes.push(t('few_pts').replace('{n}', stats.n));
        if (clipTxt) notes.push(clipTxt);
        nt.style.display = ''; nt.textContent = notes.join(' ');
      }
    }
  }).catch(function () {
    if (tok !== S.ctok || !$('#chart')) return;
    $('#chart').innerHTML = errBox('retrychart');
    // الجلب فشل: الهيدر ما يفضلش «…» كأنه لسه بيحمّل
    if (S.cp && S.cp.giftChart) {
      var priceEl = $('#cpprice'), chgEl = $('#cpchg');
      if (priceEl) priceEl.textContent = '—';
      if (chgEl) chgEl.innerHTML = '<span class="gch-pct flat">—</span>';
    }
  });
}

/* ---------- CRYPTO ---------- */
function setTon() {
  if (Gifts.rateSrc) return; // سعر الصرف جاي من Baltic Assets
  var ton = S.cache.coins && S.cache.coins.find(function (c) { return c.id === 'the-open-network'; });
  if (ton) Gifts.tonUsd = ton.current_price;
}
/* ---------- STOCKS (داخل صفحة الكريبتو) ---------- */
function loadStocks() {
  if (S.cache.stocks && Date.now() - (S.cache.stT || 0) < 300000) return Promise.resolve(S.cache.stocks);
  return Gifts.json('stocks.json').then(function (j) {
    if (!j || !j.items) throw 0;
    S.cache.stU = j.u; S.cache.stT = Date.now();
    S.cache.stocks = j.items.slice().sort(function (a, b) { return b.mc - a.mc; }).map(function (x, i) {
      return { id: 's:' + x.s, stock: true, name: x.n, symbol: x.s, image: x.logo ? Gifts.thumb(x.logo, 128, 'png') : '', current_price: x.p, price_change_percentage_24h: x.c1,
        market_cap: x.mc, market_cap_rank: i + 1, total_volume: x.v, high_24h: x.h, low_24h: x.l, ath: x.hi52, atl: x.lo52, ind: x.ind, circulating_supply: 0 };
    });
    return S.cache.stocks;
  });
}
function curList() { return S.c.kind === 'stock' ? (S.cache.stocks || []) : (S.cache.coins || []); }
function stockHist(sym) { return Gifts.json('stocks/h/' + sym.replace(/[^A-Z0-9]/g, '') + '.json'); }
var STFS = ['1M', '3M', '6M', '1Y'];
function stockCandles(sym, tf) {
  return stockHist(sym).then(function (h) {
    if (!h || !h.length) return [];
    var days = { '1M': 31, '3M': 92, '6M': 183, '1Y': 366 }[tf] || 92, from = Date.now() / 1000 - days * 86400;
    return h.filter(function (r) { return r[0] >= from; }).map(function (r) { return { time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }; });
  });
}
function vCrypto(tok) {
  var el = $('#view');
  if (S.c.kind === 'news') return paintNews();
  if (S.c.kind === 'stock') {
    el.innerHTML = loadingBox();
    return loadStocks().then(function () { if (tok === S.tok) paintCrypto(); }).catch(function () { if (tok === S.tok) el.innerHTML = '<div class="empty"><p>' + t('stocks_wait') + '</p></div>'; });
  }
  var fresh = S.cache.coins && Date.now() - S.cache.ct < 60000;
  if (fresh) return paintCrypto();
  el.innerHTML = loadingBox();
  Promise.all([Crypto.markets(), Crypto.global().catch(function () { return null; })]).then(function (r) {
    S.cache.coins = r[0]; S.cache.glob = r[1]; S.cache.ct = Date.now(); setTon();
    if (tok === S.tok) paintCrypto();
  }).catch(function () {
    if (tok !== S.tok) return;
    if (S.cache.coins) paintCrypto(); else el.innerHTML = errBox();
  });
}
/* ---------- الخوف والطمع + الأخبار ---------- */
function fngColor(v) { return v < 25 ? '#ea3943' : v < 45 ? '#ea8c00' : v < 56 ? '#c8b400' : v < 76 ? '#93d900' : '#16c784'; }
function loadFng() {
  if (S.cache.fng && Date.now() - S.cache.fngT < 600000) return Promise.resolve(S.cache.fng);
  return fetch('https://api.alternative.me/fng/?limit=8').then(function (r) { return r.json(); }).then(function (j) {
    var d = j && j.data; if (!d || !d.length) throw 0; S.cache.fng = d; S.cache.fngT = Date.now(); return d;
  });
}
function fngLbl(v) { return t(v < 25 ? 'fng_xf' : v < 45 ? 'fng_f' : v < 56 ? 'fng_n' : v < 76 ? 'fng_g' : 'fng_xg'); }
function paintFng() {
  var box = $('#fng'); if (!box) return;
  loadFng().then(function (d) {
    box = $('#fng'); if (!box) return;
    var v = +d[0].value, row = function (k, x) { return x ? '<div><small>' + t(k) + '</small><b style="color:' + fngColor(+x.value) + '">' + (+x.value || 0) + ' · ' + fngLbl(+x.value) + '</b></div>' : ''; };
    box.innerHTML = '<div class="fng"><div class="fngt"><div><small>' + t('fng_title') + '</small><div class="fngv" style="color:' + fngColor(v) + '">' + v + '<span>' + fngLbl(v) + '</span></div></div></div>' +
      '<div class="fngbar"><i style="left:' + v + '%"></i></div><div class="fngr">' + row('fng_yday', d[1]) + row('fng_week', d[7]) + '</div></div>';
  }).catch(function () { box.innerHTML = ''; });
}
function agoTxt(ms) {
  var m = Math.round((ms - Date.now()) / 60000), f;
  try { f = new Intl.RelativeTimeFormat(S.lang === 'ar' ? 'ar' : S.lang === 'ru' ? 'ru' : 'en', { numeric: 'auto' }); } catch (e) { return ''; }
  if (m > -60) return f.format(Math.min(0, m), 'minute'); if (m > -1440) return f.format(Math.round(m / 60), 'hour'); return f.format(Math.round(m / 1440), 'day');
}
function openExt(u) { try { if (tg && tg.openLink) return tg.openLink(u); } catch (e) {} window.open(u, '_blank'); }
function loadNews() {
  if (S.cache.news && Date.now() - S.cache.newsT < 240000) return Promise.resolve(S.cache.news);
  return Gifts.json('news.json').then(function (j) { if (!j || !j.items) throw 0; S.cache.news = j; S.cache.newsT = Date.now(); return j; });
}
function newsListHtml(j) {
  var src = S.c.nsrc || '', items = j.items.filter(function (x) { return !src || x.s === src; });
  var srcs = []; j.items.forEach(function (x) { if (srcs.indexOf(x.s) < 0) srcs.push(x.s); });
  return '<div class="tabs"><button class="' + (!src ? 'on' : '') + '" data-act="nsrc" data-v="">' + t('all') + '</button>' + srcs.map(function (s) { return '<button class="' + (src === s ? 'on' : '') + '" data-act="nsrc" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>' +
    items.slice(0, 60).map(function (x) {
      return '<div class="news" data-act="nopen" data-v="' + esc(x.u) + '">' + (x.i ? '<img src="' + esc(Gifts.thumb(x.i, 200, 'webp')) + '" loading="lazy" alt="">' : '') +
        '<div class="nb"><b dir="auto">' + esc(x.t) + '</b><div class="nm"><span class="nsrc">' + esc(x.s) + '</span><span>' + esc(agoTxt(x.d)) + '</span>' + (S.lang === 'ar' ? '<button class="chip" data-act="ntr" data-v="' + esc(x.u) + '">' + t('news_tr') + '</button>' : '') + '</div></div></div>';
    }).join('') + '<div class="note">' + t('news_note') + '</div>';
}
function paintNews() {
  $('#view').innerHTML = '<div class="mrow">' + ckSeg('news') + '</div><div id="news_box">' + loadingBox() + '</div>';
  loadNews().then(function (j) { var b = $('#news_box'); if (b && S.tab === 'crypto' && S.c.kind === 'news') b.innerHTML = newsListHtml(j); }).catch(function () { var b = $('#news_box'); if (b) b.innerHTML = '<div class="empty"><p>' + t('news_wait') + '</p></div>'; });
}
function ckSeg(kind) {
  var b = function (v, l) { return '<button class="' + (kind === v ? 'on' : '') + '" data-act="ckind" data-v="' + v + '" style="flex:1">' + l + '</button>'; };
  return '<div class="seg" style="flex:1">' + b('coin', t('coins')) + b('stock', t('stocks')) + b('news', t('news')) + '</div>';
}
function paintCrypto() {
  if (S.c.kind === 'news') return paintNews();
  var c = S.c, g = S.cache.glob;
  var tabs = [['all', ICON.chartI.replace('<svg', '<svg').replace('M3 17l6-6 4 4 8-9', 'M3 17l6-6 4 4 8-9'), t('all')], ['hot', ICON.fireX, t('hot')], ['fav', ICON.heartS, t('favorites')], ['gain', ICON.upX, t('gainers')], ['loss', ICON.downX, t('losers')]];
  var sum = '';
  if (g) {
    var cap = g.total_market_cap.usd, pc = g.market_cap_change_percentage_24h_usd || 0;
    var abs = cap * (pc / 100) / (1 + pc / 100);
    sum = '<div class="sum"><div><small>' + t('market_cap') + '</small><b>$' + fmtBig(cap) + '</b>' + pill(pc).replace('class="pill', 'class="pill') + '</div>' +
      '<div><small>' + t('change24') + '</small><b class="' + (abs >= 0 ? 'up-t' : 'down-t') + '">' + (abs >= 0 ? '+' : '-') + '$' + fmtBig(Math.abs(abs)) + '</b></div></div>';
  }
  var stock = S.c.kind === 'stock';
  if (stock) sum = '';
  $('#view').innerHTML = welcomeHtml() +
    '<div class="mrow">' + ckSeg(stock ? 'stock' : 'coin') + '</div>' + (stock ? '' : '<div id="fng"></div>') +
    '<div class="tabs">' + tabs.map(function (x) { return '<button class="' + (c.tab === x[0] ? 'on' : '') + '" data-act="ctab" data-v="' + x[0] + '">' + x[1] + x[2] + '</button>'; }).join('') + '</div>' +
    '<div class="bar"><label class="search">' + ICON.search + '<input id="q" value="' + esc(c.q) + '" placeholder="' + t(stock ? 'search_stocks' : 'search_coins') + '"></label>' +
    (stock ? '' : '<button class="ib" data-act="liq" style="width:auto;padding:0 12px;font-weight:800;font-size:12px">LIQ</button>') +     '<button class="ib" data-act="csort">' + ICON.sort + '</button>' +
    '<button class="ib ' + (!c.grid && !c.map ? 'act' : '') + '" data-act="cview" data-v="list">' + ICON.list + '</button>' +
    '<button class="ib ' + (c.grid && !c.map ? 'act' : '') + '" data-act="cview" data-v="grid">' + ICON.grid + '</button>' +
    '<button class="ib ' + (c.map ? 'act' : '') + '" data-act="cview" data-v="map">' + ICON.tmap + '</button></div>' +
    (c.map ? '' : sum) + '<div id="list"></div>';
  paintCryptoList(); if (!stock) paintFng();
}
function coinList() {
  var c = S.c, L = curList().slice();
  if (c.q) L = L.filter(function (x) { return (x.name + ' ' + x.symbol).toLowerCase().indexOf(c.q.toLowerCase()) >= 0; });
  var ch = function (x) { return x.price_change_percentage_24h || 0; };
  if (c.tab === 'fav') L = L.filter(function (x) { return S.favC.indexOf(x.id) >= 0; });
  else if (c.tab === 'gain') L = L.filter(function (x) { return ch(x) > 0; }).sort(function (a, b) { return ch(b) - ch(a); });
  else if (c.tab === 'loss') L = L.filter(function (x) { return ch(x) < 0; }).sort(function (a, b) { return ch(a) - ch(b); });
  else if (c.tab === 'hot') L = L.sort(function (a, b) { return Math.abs(ch(b)) - Math.abs(ch(a)); }).slice(0, 30);
  if (c.tab === 'all' || c.tab === 'fav') {
    var f = { cap: function (x) { return x.market_cap_rank || 9999; }, price: function (x) { return x.current_price; }, chg: ch, name: function (x) { return x.name.toLowerCase(); } }[c.key];
    var dirMul = c.key === 'cap' ? (c.asc ? -1 : 1) : (c.asc ? 1 : -1);
    L.sort(function (a, b) { var A = f(a), B = f(b); return (A > B ? 1 : A < B ? -1 : 0) * (c.key === 'cap' ? -dirMul : dirMul) * (c.key === 'cap' ? -1 : 1); });
  }
  return L;
}
function paintCryptoList() {
  var c = S.c, L = coinList(), box = $('#list');
  if (!box) return;
  var addBtn = c.kind === 'stock' ? '' : '<div class="empty" style="padding:16px"><button class="btn" data-act="addcoins">+ ' + t('add_coins') + '</button></div>';
  if (c.tab === 'fav' && !L.length && !c.q) { box.innerHTML = '<div class="empty"><p>' + t('no_favs') + '</p>' + (c.kind === 'stock' ? '' : '<button class="btn" data-act="addcoins">+ ' + t('add_coins') + '</button>') + '</div>'; return; }
  var html;
  if (c.map) return paintCoinMap(L, box);
  if (c.grid) {
    html = '<div class="grid">' + L.map(function (x) {
      return '<div class="cell" data-act="coin" data-v="' + esc(x.id) + '"><img class="lg" src="' + esc(x.image) + '" loading="lazy"><b>' + esc(x.symbol.toUpperCase()) + '</b><span class="p">$' + fmtPrice(x.current_price) + '</span>' + pill(x.price_change_percentage_24h) + '</div>';
    }).join('') + '</div>';
  } else {
    html = L.map(function (x) {
      return '<div class="row" data-act="coin" data-v="' + esc(x.id) + '"><img class="lg" src="' + esc(x.image) + '" loading="lazy"><div class="nm">' + esc(x.name) + '</div><div class="pr">$' + fmtPrice(x.current_price) + '</div>' + pill(x.price_change_percentage_24h) + ptBuyBtn(x.id, x.name) + '</div>';
    }).join('');
  }
  box.innerHTML = html + (c.tab === 'fav' ? addBtn : '') + (c.kind !== 'stock' && c.q && c.q.length >= 2 && (c.tab === 'all' || c.tab === 'fav') ? '<div id="xs"></div>' : '');
  if (c.kind !== 'stock' && c.q && c.q.length >= 2 && (c.tab === 'all' || c.tab === 'fav')) xSearch(c.q);
}
// تحديث الأسعار الحية في مكانها كل 5 ثواني من غير إعادة بناء القائمة (أخف بكتير على الموبايلات الضعيفة: مفيش هدم DOM ولا ضياع سكرول)
function paintLivePrices() {
  var box = $('#list'); if (!box || !S.cache.coins) return;
  var byId = {};
  S.cache.coins.forEach(function (c) { byId[c.id] = c; });
  var els = box.querySelectorAll('.row[data-v], .cell[data-v]');
  for (var i = 0; i < els.length; i++) {
    var el = els[i], c = byId[el.getAttribute('data-v')];
    if (!c) continue;
    var pr = el.querySelector('.pr') || el.querySelector('.p');
    if (pr) pr.textContent = '$' + fmtPrice(c.current_price);
    var pl = el.querySelector('.pill');
    if (pl) {
      var n = Math.round((+c.price_change_percentage_24h || 0) * 100) / 100;
      pl.className = 'pill ' + (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');
      pl.textContent = (n > 0 ? '+' : '') + n.toFixed(2) + '%';
    }
  }
}
// بحث بالاسم في كل العملات (أكتر من أول 100) عبر CoinGecko
var xTimer = null, xTok = 0;
function xSearch(q) {
  clearTimeout(xTimer);
  var tk = ++xTok;
  xTimer = setTimeout(function () {
    Crypto.search(q).then(function (arr) {
      if (tk !== xTok || !$('#xs')) return;
      var have = {}; (S.cache.coins || []).forEach(function (x) { have[x.id] = 1; });
      var res = arr.filter(function (x) { return !have[x.id]; }).slice(0, 12);
      $('#xs').innerHTML = res.length
        ? '<div class="xh">' + t('search_all') + '</div>' + res.map(function (x) {
          return '<div class="row" data-act="xcoin" data-v="' + esc(x.id) + '"><img class="lg" src="' + esc(x.thumb || x.large || '') + '" loading="lazy"><div class="nm">' + esc(x.name) + ' <small style="color:var(--muted)">' + esc((x.symbol || '').toUpperCase()) + '</small></div><div class="pr" style="color:var(--muted)">' + (x.market_cap_rank ? '#' + x.market_cap_rank : '') + '</div></div>';
        }).join('')
        : (coinList().length ? '' : '<div class="empty"><p>' + t('no_results') + '</p></div>');
    }).catch(function () {});
  }, 450);
}
function vCoin(tok) {
  if (/^s:/.test(S.view.id)) return vStock(tok);
  var load = S.cache.coins ? Promise.resolve(S.cache.coins) : Crypto.markets().then(function (c) { S.cache.coins = c; S.cache.ct = Date.now(); return c; });
  $('#view').innerHTML = loadingBox();
  load.then(function (coins) {
    if (tok !== S.tok) return;
    var c = coins.find(function (x) { return x.id === S.view.id; }) || (S.cache.extra && S.cache.extra[S.view.id]);
    if (!c) return back();
    chartPage({
      img: c.image, title: c.name, price: '$' + fmtPrice(c.current_price), chg: c.price_change_percentage_24h,
      priceTxt: '$' + fmtPrice(c.current_price), imgUrls: function () { return [Gifts.thumb(c.image, 160, 'png')]; }, subTxt: function () { return c.symbol.toUpperCase() + '/USD'; },
      tfs: CTFS, tf: '1h', fname: c.symbol,
      fetch: function (tf) { return Crypto.candles(c.symbol, c.id, tf); },
      isFav: function () { return S.favC.indexOf(c.id) >= 0; }, toggleFav: function () { toggle(S.favC, c.id, 'favC'); },
      alertName: c.name, alertCoin: { id: c.id, name: c.name, symbol: c.symbol }, analyze: { symbol: c.symbol },
      shareText: c.name + ' — $' + fmtPrice(c.current_price),
      overview: [
        [t('rank'), '#' + (c.market_cap_rank || '—')], [t('market_cap'), '$' + fmtBig(c.market_cap)], [t('volume'), '$' + fmtBig(c.total_volume)],
        [t('high24'), '$' + fmtPrice(c.high_24h)], [t('low24'), '$' + fmtPrice(c.low_24h)], [t('ath'), '$' + fmtPrice(c.ath)],
        [t('supply'), c.circulating_supply ? fmtBig(c.circulating_supply) + ' ' + c.symbol.toUpperCase() : '—']
      ]
    });
  }).catch(function () { if (tok === S.tok) $('#view').innerHTML = errBox(); });
}

function vStock(tok) {
  $('#view').innerHTML = loadingBox();
  loadStocks().then(function (list) {
    if (tok !== S.tok) return;
    var c = list.find(function (x) { return x.id === S.view.id; }); if (!c) return back();
    chartPage({
      img: c.image, title: c.name, price: '$' + fmtPrice(c.current_price), chg: c.price_change_percentage_24h,
      priceTxt: '$' + fmtPrice(c.current_price), imgUrls: function () { return c.image ? [c.image] : []; }, subTxt: function () { return c.symbol + ' · USD'; },
      tfs: STFS, tf: '3M', fname: c.symbol, note: t('stocks_note'),
      fetch: function (tf) { return stockCandles(c.symbol, tf); },
      isFav: function () { return S.favC.indexOf(c.id) >= 0; }, toggleFav: function () { toggle(S.favC, c.id, 'favC'); },
      shareText: c.name + ' (' + c.symbol + ') — $' + fmtPrice(c.current_price),
      overview: [
        [t('rank'), '#' + c.market_cap_rank], [t('market_cap'), '$' + fmtBig(c.market_cap)], [t('volume'), c.total_volume ? '$' + fmtBig(c.total_volume) : '—'],
        [t('day_high'), '$' + fmtPrice(c.high_24h)], [t('day_low'), '$' + fmtPrice(c.low_24h)], [t('wk52_high'), '$' + fmtPrice(c.ath)], [t('wk52_low'), '$' + fmtPrice(c.atl)],
        [t('industry'), esc(c.ind || '—')]
      ]
    });
  }).catch(function () { if (tok === S.tok) $('#view').innerHTML = errBox(); });
}

/* ---------- STICKERS (TON + Ethereum/OpenSea) ---------- */
function loadStickers() {
  var p = S.cache.stickers && Date.now() - (S.cache.skT || 0) < 300000 ? Promise.resolve(S.cache.stickers) : Gifts.json('stickers.json').then(function (j) {
    if (!j || !j.items) throw 0; S.cache.skT = Date.now(); S.cache.stickers = j.items; return j.items;
  });
  var ep = S.cache.coins ? Promise.resolve() : Crypto.markets().then(function (c) { S.cache.coins = c; S.cache.ct = Date.now(); }).catch(function () {});
  return Promise.all([p, ep]).then(function (r) { return r[0]; });
}
function ethUsd() { var e = S.cache.coins && S.cache.coins.find(function (c) { return c.id === 'ethereum'; }); return e ? e.current_price : 0; }
function stRate(x) { return x.cur === 'ETH' ? ethUsd() : Gifts.tonUsd; }
function stP(x, v) { return v == null ? '—' : (x.cur === 'ETH' ? 'Ξ ' + fmtPrice(v) : GEM + nf(v, 2)); }
function stUsd(x, v) { var r = stRate(x); return v == null || !r ? '' : '$' + (v * r >= 100 ? nf(v * r, 0) : nf(v * r, 2)); }
function stCap(x) { return x.floor != null && x.supply ? x.floor * x.supply * stRate(x) : 0; }
function stSub(x) { return (x.chain === 'ton' ? 'TON' : 'Ethereum') + (x.supply ? ' · ' + nf(x.supply, 0) : ''); }
function stImg(x, cls) { return x.img ? '<img class="' + (cls || 'lg') + '" src="' + esc(Gifts.thumb(x.img, 160, 'png')) + '" loading="lazy" alt="">' : '<span class="' + (cls || 'lg') + '"></span>'; }
function vStickers(tok) {
  var el = $('#view'); el.innerHTML = loadingBox();
  loadStickers().then(function () { if (tok === S.tok) paintStickers(); }).catch(function () { if (tok === S.tok) el.innerHTML = '<div class="empty"><p>' + t('stickers_wait') + '</p></div>'; });
}
function paintStickers() {
  var c = S.st, tabs = [['all', t('all_st')], ['ton', 'TON'], ['eth', 'Ethereum'], ['fav', t('favorites')], ['hot', t('hot')]];
  $('#view').innerHTML = '<div class="tabs">' + tabs.map(function (x) { return '<button class="' + (c.tab === x[0] ? 'on' : '') + '" data-act="sttab" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
    '<div class="bar"><label class="search">' + ICON.search + '<input id="q" value="' + esc(c.q) + '" placeholder="' + t('search_stickers') + '"></label>' +
    '<button class="ib ' + (!c.map ? 'act' : '') + '" data-act="stview" data-v="list">' + ICON.list + '</button>' +
    '<button class="ib ' + (c.map ? 'act' : '') + '" data-act="stview" data-v="map">' + ICON.tmap + '</button><button class="ib" data-act="stbulletin" title="' + t('bul_title') + '">' + ICON.news + '</button></div><div id="list"></div>';
  paintStickerList();
}
function stickerFiltered() {
  var c = S.st, L = (S.cache.stickers || []).slice();
  if (c.q) L = L.filter(function (x) { return x.name.toLowerCase().indexOf(c.q.toLowerCase()) >= 0; });
  if (c.tab === 'ton' || c.tab === 'eth') L = L.filter(function (x) { return x.chain === c.tab; });
  else if (c.tab === 'fav') L = L.filter(function (x) { return S.favS.indexOf(x.id) >= 0; });
  if (c.tab === 'hot') L.sort(function (a, b) { return (b.vol1 || 0) * stRate(b) - (a.vol1 || 0) * stRate(a); });
  else L.sort(function (a, b) { return stCap(b) - stCap(a); });
  return L;
}
function paintStickerList() {
  var c = S.st, L = stickerFiltered(), box = $('#list'); if (!box) return;
  if (!L.length) { box.innerHTML = '<div class="empty"><p>' + t(c.tab === 'fav' ? 'no_favs' : 'no_results') + '</p></div>'; return; }
  if (c.map) return paintStickerMap(L, box);
  box.innerHTML = L.map(function (x) {
    return '<div class="row" data-act="stk" data-v="' + esc(x.id) + '">' + stImg(x) + '<div class="nm">' + esc(x.name) + '<div class="sub">' + esc(stSub(x)) + '</div></div><div class="pr">' + stP(x, x.floor) + '<div class="sub">' + stUsd(x, x.floor) + '</div></div>' + pillN(x.c1) + '</div>';
  }).join('');
}
function paintStickerMap(L, box) {
  var m = S.st.metric, top = S.st.top || 50;
  var val = function (x) { return Math.max(1, m === 'vol' ? (x.vol7 || 0) * stRate(x) : stCap(x)); };
  var all = L.slice().sort(function (a, b) { return val(b) - val(a); }), pick = all.slice(0, top), vals = tmScale(pick, val);
  var items = pick.map(function (x, i) {
    var pt = x.floor == null ? '—' : stP(x, x.floor).replace(GEM, '');
    return { id: x.id, act: 'stk', value: vals[i], name: x.name, short: x.name.split(' ')[0], price: pt, priceTxt: pt, gem: false, change: x.c1,
             imgUrls: function () { return x.img ? [Gifts.thumb(x.img, 128, 'png')] : []; }, imgFn: function () { return x.img ? '<img class="tim" src="' + esc(Gifts.thumb(x.img, 128, 'png')) + '" alt="">' : ''; } };
  });
  box.innerHTML = mapRow('<select id="stmetric"><option value="cap" ' + (m === 'cap' ? 'selected' : '') + '>' + t('market_cap') + '</option><option value="vol" ' + (m === 'vol' ? 'selected' : '') + '>' + t('volume') + ' 7d</option></select>', topSelect('sttop', top)) +
    '<div class="tm" id="tm"></div><div class="note" id="tmcount"></div><div class="note">' + t('size_note') + '</div>';
  fillTreemap(items, t('map_title_stickers') + ' · ' + t('map_top') + ' ' + top, all.length);
}
function stSeries(x, tf, mode) {
  return Gifts.json('stickers/' + x.id.replace(/[^A-Za-z0-9_-]/g, '') + '.json').then(function (d) {
    d = d || { sales: [], snaps: [] };
    var pts = mode === 'sales' ? d.sales.slice().reverse().map(function (r) { return { t: r[0], v: r[1] }; }) : d.snaps.map(function (r) { return { t: r[0], v: r[1] }; });
    return Gifts._t.toOHLC(pts, tf, mode === 'floor');
  }).catch(function () { return []; });
}
function stSalesTab(x) {
  return function (box, st, alive) {
    Gifts.json('stickers/' + x.id.replace(/[^A-Za-z0-9_-]/g, '') + '.json').then(function (d) {
      if (!alive()) return;
      var rows = (d && d.sales) || [];
      if (!rows.length) { box.innerHTML = '<div class="empty">' + t('no_sales') + (diagOn() && x.chain === 'ton' ? '<br><small>' + t('ton_sales_note') + '</small>' : '') + '</div>'; return; }
      var n = st.sn || 40;
      box.innerHTML = (diagOn() && x.inferred ? '<div class="note">' + t('ton_sales_note') + '</div>' : '') + '<div class="stbl"><div class="srow sh"><span>' + t('date') + '</span><span>' + t('price') + '</span><span>USD</span><span>#</span></div>' +
        rows.slice(0, n).map(function (r) {
          return '<div class="srow"><span class="sd">' + fmtDate(r[0]) + '</span><b>' + stP(x, r[1]) + '</b><span>' + stUsd(x, r[1]) + '</span><span class="sn">' + esc(r[2] ? '#' + r[2] : '') + '</span></div>';
        }).join('') + '</div>' + (rows.length > n ? '<div class="empty" style="padding:12px"><button class="btn ghost" data-act="smore">' + t('show_more') + '</button></div>' : '');
    }).catch(function () { if (alive()) box.innerHTML = '<div class="empty">' + t('no_sales') + '</div>'; });
  };
}
function stVolTab(x) {
  return function (box, st, alive) {
    if (!alive()) return;
    var cards = [['w24', x.vol1, x.sales1], ['w7', x.vol7, x.sales7], ['w30', x.vol30, x.sales30], ['w_all', x.volAll, x.salesAll]].map(function (w) {
      var avg = w[1] != null && w[2] ? w[1] / w[2] : null;
      return '<div class="vc"><small>' + t(w[0]) + '</small><b>' + (w[1] != null ? stP(x, w[1]) : '—') + '</b><span>' + stUsd(x, w[1]) + '</span><span>' + (w[2] != null ? w[2] + ' ' + t('sales_count') : '') + '</span>' +
        (avg != null ? '<span>' + t('avg_price') + ' ' + stP(x, avg) + '</span>' : '') + '</div>';
    }).join('');
    box.innerHTML = (diagOn() && x.inferred ? '<div class="note">' + t('ton_sales_note') + '</div>' : '') + '<div class="vgrid">' + cards + '</div>';
  };
}
function vSticker(tok) {
  $('#view').innerHTML = loadingBox();
  loadStickers().then(function (list) {
    if (tok !== S.tok) return;
    var x = list.find(function (y) { return y.id === S.view.id; }); if (!x) return back();
    var ov = [[t('chain'), x.chain === 'ton' ? 'TON' : 'Ethereum'], [t('floor'), stP(x, x.floor) + (x.floor != null ? ' <small style="color:var(--muted)">' + stUsd(x, x.floor) + '</small>' : '')],
      [t('market_cap'), stCap(x) > 0 ? '$' + fmtBig(stCap(x)) : '—'], [t('minted'), x.supply ? nf(x.supply, 0) : '—'], [t('owners'), x.owners != null ? nf(x.owners, 0) : '—']];
    if (x.listings != null) ov.push([t('listings'), nf(x.listings, 0)]);
    ov.push([t('tab_volume') + ' · ' + t('w24'), x.vol1 != null ? stP(x, x.vol1) : '—'], [t('tab_volume') + ' · ' + t('w7'), x.vol7 != null ? stP(x, x.vol7) : '—'], [t('tab_volume') + ' · ' + t('w_all'), x.volAll != null ? stP(x, x.volAll) : '—'],
      [t('recent_sales'), x.salesAll != null ? nf(x.salesAll, 0) : '—'], ['', '<a href="' + esc(/^https:\/\//i.test(x.url || '') ? x.url : '#') + '" target="_blank" rel="noopener" style="color:var(--accent)">' + (x.chain === 'ton' ? 'GetGems' : 'OpenSea') + ' ↗</a>']);
    chartPage({
      imgHtml: stImg(x, 'lg sq'), title: x.name, price: x.floor != null ? stP(x, x.floor) : '—', chg: x.c1,
      tfs: ['4h', '1d', '1w', '1M'], tf: '1d', sparse: true, fname: x.id, modes: ['floor', 'sales'], mode: 'floor',
      priceTxt: x.floor != null ? (x.cur === 'ETH' ? fmtPrice(x.floor) + ' ETH' : '💎 ' + nf(x.floor, 2)) : '', imgUrls: function () { return x.img ? [Gifts.thumb(x.img, 256, 'png')] : []; },
      subTxt: function (st) { return t('mode_' + st.mode) + ' · ' + x.cur; },
      fetch: function (tf, st) { return stSeries(x, tf, st.mode); },
      emptyMsg: function (st) { return st.mode === 'floor' ? t(diagOn() ? 'no_floor_hist' : 'no_history') : t('no_sales'); },
      note: function (st) { return st.mode === 'floor' ? t('st_floor_note') : ''; },
      extra: [{ id: 'sales', label: t('tab_sales'), render: stSalesTab(x) }, { id: 'vol', label: t('tab_volume'), render: stVolTab(x) }],
      isFav: function () { return S.favS.indexOf(x.id) >= 0; }, toggleFav: function () { toggle(S.favS, x.id, 'favS'); },
      shareText: x.name + (x.floor != null ? ' — ' + stP(x, x.floor).replace(GEM, '') + ' ' + x.cur : ''), overview: ov
    });
  }).catch(function () { if (tok === S.tok) $('#view').innerHTML = errBox(); });
}

/* ---------- GIFTS ---------- */
function getGifts() {
  if (S.cache.gifts) return Promise.resolve(S.cache.gifts);
  return Gifts.list().then(function (l) { S.cache.gifts = l; return l; });
}
/* ---------- مصدر فلور حي واحد لكل الأسطح (v144) ----------
   المشكلة: النظرة العامة كانت بتقرأ floors.json (لقطة Actions كل كام ساعة
   + SWR لحد 24 ساعة) بينما البحث بيقرأ حي من /api/gs، فالرقمين اختلفوا.
   الحل: نفس بحث الهدايا الحي هو المصدر الوحيد عند فتح الهدية/عروضها/
   إحصائياتها/الهيرو المختار، والنتيجة بتتكتب في كائن الهدية نفسه
   (g.floor/g.markets/g.best) فكل سطح يرث نفس الرقم. floors.json يفضل
   احتياطي بس وموسوم بوقته صراحة، ومفيش قيمة كويسة بتتمسح بفشل جزئي. */
var LF = {}; // id -> {at, p} دمج الطلبات المتزامنة + كاش 120 ثانية
function floorSnapAt() {
  var u = Gifts.mk && +Gifts.mk.updated;
  if (!(u > 0)) return null;
  return u > 1e12 ? u : u * 1000;
}
function floorTimeTxt(ms) {
  if (!ms) return '';
  // v159: بتوقيت القاهرة دايمًا (كان توقيت الجهاز)
  try {
    var fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var parts = function (x) {
      var o = {};
      fmt.formatToParts(new Date(x)).forEach(function (p) { o[p.type] = p.value; });
      return o;
    };
    var a = parts(ms), b = parts(Date.now());
    var sameDay = a.day === b.day && a.month === b.month && a.year === b.year;
    return (sameDay ? '' : a.day + '/' + a.month + ' ') + a.hour + ':' + a.minute;
  } catch (e) { return ''; }
}
// نص مصدر الفلور المعروض: حي بوقته، أو لقطة floors.json بوقتها، أو جزئي
function floorAsOfTxt(g) {
  if (!diagOn()) return '';
  if (g && g.floorLive && g.floorAt) {
    return t(g.floorPartial ? 'floor_partial_at' : 'floor_live_at').replace('{t}', floorTimeTxt(g.floorAt));
  }
  var u = floorSnapAt();
  return u ? t('floor_snap_at').replace('{t}', floorTimeTxt(u)) : '';
}
// تطبيق رد بحث حي على كائن الهدية: فلور كل سوق = أقل سعر فعلي في صفه
// (مش افتراض ترتيب السيرفر)، والسوق اللي فشل يحتفظ بقيمته القديمة موسومة
function liveFloorApply(g, data, errs) {
  if (!g || !data) return false;
  var old = g.markets || {}, out = {}, best = null, partial = false, liveN = 0, at = Date.now();
  Object.keys(GS_MKN).forEach(function (k) {
    var rows = data[k], mn = null, n = 0;
    (rows || []).forEach(function (x) {
      var p = x && +x[5];
      if (p > 0) { n++; if (mn == null || p < mn) mn = p; }
    });
    // live + at صراحة: دمج tape بعد كده لازم يفرّق السوق الحي من لقطة
    // floors.json، والأفضل بيتحسب من الحي/tape بس (P1-3)
    if (mn != null) { out[k] = { p: mn, n: n, live: 1, at: at }; liveN++; return; }
    // سوق فشل صراحة: القديم يفضل موسوم قديم (getgems القديم = onchain الحي).
    // سوق فاضي من غير خطأ = مفيش عروض فعلًا، فصفه بيتمسح مش بيتحوّل قديم.
    if (errs && errs[k]) {
      var prev = old[k] || (k === 'onchain' ? old.getgems : null);
      if (prev && prev.p > 0) out[k] = { p: prev.p, n: prev.n, stale: 1, at: prev.at || null };
      partial = true;
    }
  });
  // فشل كلي (مفيش سوق حي واحد): مفيش لمس للقديم ولا لبس «حي»
  if (!liveN) return false;
  // الفلور/الأفضل من الأسواق الحية بس، القديم الموسوم ما يكسبش الصدارة
  Object.keys(out).forEach(function (k) { if (out[k].live && !out[k].stale && (!best || out[k].p < out[best].p)) best = k; });
  g.markets = out; g.best = best; g.floor = out[best].p;
  g.floorNone = {}; g.floorSatMk = {};
  g.floorAt = at; g.floorLive = 1; g.floorPartial = partial ? 1 : 0; g.floorSrc = 'live';
  return true;
}
function liveFloor(g) {
  if (!g || !apiOn() || Gifts.mode !== 'live') return Promise.resolve(false);
  var c = LF[g.id];
  // v146: كاش 60 ثانية بدل 120 — الفلور الحي ما يعيشش أكتر من دقيقة
  if (c && Date.now() - c.at < 60000) return c.p;
  var p = apiPost('/api/gs', { kind: 'search', collection: g.name, models: [], backdrops: [], symbols: [], number: '' })
    .then(function (r) {
      var ok = !!(r && r.ok && r.data && liveFloorApply(g, r.data, r.errs));
      // بحث ناجح ومفيش عرض حي أصلًا = فشل حتمي، إعادة المحاولة ما تنفعش
      if (!ok && r && r.ok && r.data) g._lfNoneAt = Date.now();
      return ok;
    })
    .catch(function () { return false; });
  LF[g.id] = { at: Date.now(), p: p };
  // v156: الفشل ما يتكاشش 60 ثانية. قبل كده طلب واحد فاشل (busy/429)
  // كان بيحبس الشارت على لقطة من ساعات («من 5 ساعات») وكل إعادة فتح
  // في الدقيقة دي ترجع نفس الوعد الفاشل من غير محاولة جديدة.
  p.then(function (ok) { if (!ok && LF[g.id] && LF[g.id].p === p) delete LF[g.id]; });
  return p;
}
/* فلور النموذج الحي عند فتح صفحة النموذج (2026-12-28): كان بيقرأ
   floors.json القديم الناقص أو see بس، فطلع غلط أو «—». بحث حي
   بنفس عقد liveFloor، صفوف متتحققة باسم النموذج، كاش 60 ثانية.
   الأساس معلن: أقل عرض حي بين الأسواق اللي ردّت (بما فيها onchain).
   سوق وقع في البحث (r.errs) = النتيجة جزئية وبتتخزن partial عشان
   نقطة الشارت وصف الـOverview يتسمّوا جزئي، زي فلور المجموعة. */
var LMF = {};
function liveModelFloor(g, model) {
  if (!g || !model || !apiOn() || Gifts.mode !== 'live') return Promise.resolve(false);
  var key = g.id + '|' + model, c = LMF[key];
  if (c && Date.now() - c.at < 60000) return c.p;
  var p = apiPost('/api/gs', { kind: 'search', collection: g.name, models: [model], backdrops: [], symbols: [], number: '' })
    .then(function (r) {
      if (!r || !r.ok || !r.data) return false;
      var mk = {}, best = null, partial = false;
      Object.keys(GS_MKN).forEach(function (k) {
        if (r.errs && r.errs[k]) partial = true;
        var mn = null;
        (r.data[k] || []).forEach(function (x) {
          var pr = x && +x[5];
          if (isFinite(pr) && pr > 0 && String(x[2] || '').toLowerCase() === String(model).toLowerCase() && (mn == null || pr < mn)) mn = pr;
        });
        if (mn != null) { mk[k] = mn; if (!best || mn < mk[best]) best = k; }
      });
      if (!best) { g._lmfNone = g._lmfNone || {}; g._lmfNone[model] = Date.now(); return false; }
      g._lmf = g._lmf || {};
      g._lmf[model] = { floor: mk[best], mk: mk, best: best, at: Date.now(), partial: partial ? 1 : 0 };
      return true;
    }).catch(function () { return false; });
  LMF[key] = { at: Date.now(), p: p };
  // v156: زي liveFloor — فشل النموذج ما يتكاشش، المحاولة الجاية حقيقية
  p.then(function (ok) { if (!ok && LMF[key] && LMF[key].p === p) delete LMF[key]; });
  return p;
}
/* v156: فلور حي عند الفتح بإعادة محاولة. الشارت كان بيترسم من لقطات
   التاريخ فورًا والفلور الحي بييجي في الخلفية، فلو الطلب فشل أو اتأخر
   الشارت يفضل على «من 5 ساعات». دلوقتي جلب الشارت نفسه بيستنى الحي
   (لحد 8 ثواني) قبل ما يقرأ السلسلة، ولو فشل بيعيد بعد ثانية و2.5
   ثانية في الخلفية ويرسم تاني أول ما يوصل. */
var LFN = {};
function liveFloorNow(g, model) {
  if (!g || !apiOn() || Gifts.mode !== 'live') return Promise.resolve(false);
  var key = g.id + '|' + (model || '');
  if (LFN[key]) return LFN[key];
  var attempt = function () { return model ? liveModelFloor(g, model) : liveFloor(g); };
  var noneAt = function () {
    return model ? (g._lmfNone && g._lmfNone[model]) || 0 : g._lfNoneAt || 0;
  };
  var wait = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
  var p = attempt().then(function (ok) {
    if (ok || Date.now() - noneAt() < 60000) return ok;
    return wait(1000).then(attempt).then(function (ok2) {
      if (ok2 || Date.now() - noneAt() < 60000) return ok2;
      return wait(2500).then(attempt);
    });
  }).catch(function () { return false; });
  LFN[key] = p;
  p.then(function () { if (LFN[key] === p) delete LFN[key]; });
  return p;
}
function liveFloorAtMs(g, model) {
  if (model) { var lm = g && g._lmf && g._lmf[model]; return lm && lm.at ? lm.at : 0; }
  return g && g.floorLive && g.floorAt ? g.floorAt : 0;
}
/* ---------- حجم/مبيعات كل المجموعات من مصدر واحد صحيح (v144) ----------
   ملفات المبيعات المحلية بتسحب 200 عملية/تشغيل وبتحتفظ بـ800 بس، فهدية
   بـ39 ألف عملية/يوم (Creamy) ظهرت 397 عملية وحجم 7 آلاف بدل 569 ألف
   واختفت من صدارة الحجم. المصدر الصح: GiftSniper /collections عبر
   السيرفر (وحدة واحدة، تجديد 90 دقيقة في الخلفية على السيرفر) من POST /api/colstats.
   opps.json يفضل احتياطي بس لو السيرفر واقع، وموسوم إنه لقطة. */
var CS = { at: 0, p: null, data: null };
function tsMs(v) { v = +v || 0; return v > 0 ? (v > 1e12 ? v : v * 1000) : null; }
function payloadAtMs2(o) { return o ? tsMs(o.u || o.updated || o.at) : null; }
// لقطة متحركة أقدم من 15 دقيقة ما تتعرضش كحالية (v145)
function volStaleAt(atMs, nowMs) { return !atMs || (nowMs || Date.now()) - atMs > 15 * 60 * 1000; }
/* انتهاء colstats من وقت المصدر نفسه (data.at) مش من وقت الجلب.
   v157: 5 دقايق بس (كانت 91 دقيقة) عشان أي تجديد على السيرفر
   يتلقط بسرعة في التحديث الدوري، وCS.at وقت آخر محاولة بيعمل
   throttle 60 ثانية فمفيش ضرب طلبات لو السيرفر لسه ما جدّدش
   أو واقع — الرقم القديم يفضل باين بوقته ووسم القدم بعد 15د. */
var CS_REFRESH_MS = 5 * 60 * 1000, CS_RETRY_MS = 60000;
function colstatsExpired(data, nowMs) {
  if (!data) return true;
  var at = tsMs(data.at);
  if (!at) return true;
  return (nowMs || Date.now()) >= at + CS_REFRESH_MS;
}
// وسم وقت الحجم: بعد 15 دقيقة بيبان إنه قديم صراحة (مش «حالي»)
function volAtTxt(atMs) {
  if (!diagOn() || !atMs) return '';
  return t('vol_at').replace('{t}', floorTimeTxt(atMs)) + (volStaleAt(atMs) ? ' · ' + t('snap_old') : '');
}
function loadColStats() {
  if (!apiOn()) return Promise.resolve(null);
  if (CS.data && !colstatsExpired(CS.data)) return Promise.resolve(CS.data);
  if (CS.p) return CS.p;
  if (CS.at && Date.now() - CS.at < CS_RETRY_MS) return Promise.resolve(CS.data);
  CS.p = apiPost('/api/colstats', {}).then(function (r) {
    CS.p = null; CS.at = Date.now(); // وقت المحاولة (throttle) — الانتهاء من data.at
    if (r && r.ok && r.cols && Object.keys(r.cols).length) {
      r.at = Math.min(tsMs(r.at) || Date.now(), Date.now()); // وقت المصدر بالملي ثانية، ومش من المستقبل
      CS.data = r; return r;
    }
    return CS.data;
  }).catch(function () { CS.p = null; CS.at = Date.now(); return CS.data; });
  return CS.p;
}
/* إجماليات 24س/7أيام من colstats وحده (v145): totals جاهزة من السيرفر لو
   موجودة، وإلا جمع cols مرة واحدة لكل مجموعة (مفتاح مطبّع، من غير صف
   إجمالي ومن غير ما نضيف hub فوقها — مفيش عدّ مزدوج). */
function colstatsTotalsFrom(data) {
  if (!data) return null;
  var cols = data.cols, seen = {}, any = false;
  // تغطية صريحة: مجموعة فيها null في نافذة ما بتتحسبش مغطاة في النافذة دي،
  // فالإجمالي الناقص يتوسم جزئي بعدد المغطى/الكل بدل ما يبان كامل (P2)
  var cov = { total: 0, n1: 0, n7: 0 };
  var out = { v1: 0, c1: 0, v7: 0, c7: 0, at: tsMs(data.at), cov: cov };
  if (cols) Object.keys(cols).forEach(function (n) {
    var nk = String(n).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!nk || nk === 'total' || nk === 'all' || seen[nk]) return;
    seen[nk] = 1;
    var r = cols[n] || {};
    cov.total++;
    if (r.v1 != null && r.c1 != null) cov.n1++;
    if (r.v7 != null && r.c7 != null) cov.n7++;
    out.v1 += +r.v1 || 0; out.c1 += +r.c1 || 0; out.v7 += +r.v7 || 0; out.c7 += +r.c7 || 0;
    if (r.v1 > 0 || r.c1 > 0 || r.v7 > 0 || r.c7 > 0) any = true;
  });
  var tot = data.totals || data.total;
  if (tot && (+tot.v1 > 0 || +tot.c1 > 0 || +tot.v7 > 0 || +tot.c7 > 0)) {
    return { v1: +tot.v1 || 0, c1: +tot.c1 || 0, v7: +tot.v7 || 0, c7: +tot.c7 || 0, at: tsMs(data.at), cov: cov.total ? cov : null };
  }
  if (!cols) return null;
  return any ? out : null;
}
function colstatsTotals() { return colstatsTotalsFrom(CS.data); }
// وسم تغطية colstats لنافذة بعينها — بس لو فيه null فعلي فيها
function colstatsCovTxt(tot, win) {
  if (!diagOn()) return '';
  var cov = tot && tot.cov;
  if (!cov || !(cov.total > 0)) return '';
  var n = win === 'd7' ? cov.n7 : cov.n1;
  return n < cov.total ? t('tape_partial') + ' ' + n + '/' + cov.total : '';
}
function colStatOf(g) {
  var cols = CS.data && CS.data.cols;
  if (!cols || !g) return null;
  if (cols[g.name]) return cols[g.name];
  var nk = String(g.name).toLowerCase().replace(/[^a-z0-9]/g, '');
  var hit = Object.keys(cols).find(function (n) { return n.toLowerCase().replace(/[^a-z0-9]/g, '') === nk; });
  return hit ? cols[hit] : null;
}
/* v157: اختيار Crafted بالأحدث وقتًا مش بأولوية مصدر ثابتة.
   كان رقم دقيق قديم (Creamy: 2084 الساعة 02:11) بيخبي رقمًا
   مباشرًا أحدث (5862 الساعة 08:57) وتعدادًا أحدث (~5994
   الساعة 13:33). دلوقتي الأحدث يكسب، والتعادل بس هو اللي
   بيتحسم api ثم direct ثم census. كل مرشح {n,u,kind} وu
   بالثواني؛ التعداد دايمًا ≈ وبوقته، والدقيق/المباشر بوقته. */
function craftedPick(cands) {
  var rank = { api: 0, direct: 1, census: 2 }, best = null;
  (cands || []).forEach(function (c) {
    if (!c || typeof c.n !== 'number' || !isFinite(c.n) || c.n < 0) return;
    if (typeof c.u !== 'number' || !isFinite(c.u) || c.u <= 0) return;
    if (!best || c.u > best.u || (c.u === best.u && rank[c.kind] < rank[best.kind])) best = c;
  });
  return best;
}
// مرشحون متحقَّق منهم ضد t/up المعروضين (نفس بوابات الكارت)
function craftedFor(g, t, up) {
  if (!g) return null;
  var api = typeof supplyCraftedApi === 'function' ? supplyCraftedApi(g, t) : null;
  var direct = typeof supplyCraftedDirect === 'function' ? supplyCraftedDirect(g, t) : null;
  var census = (typeof g.crafted === 'number' && g.crafted >= 0 &&
    (up == null || g.crafted <= up) &&
    typeof g.craftedU === 'number' && g.craftedU > 0 &&
    Date.now() - g.craftedU * 1000 <= 72 * 3600000 &&
    g.craftedU * 1000 - Date.now() <= 3600000)
    ? { n: g.crafted, u: g.craftedU, kind: 'census' } : null;
  return craftedPick([
    api ? { n: api.n, u: api.u, kind: 'api' } : null,
    direct ? { n: direct.n, u: direct.u, kind: 'direct' } : null,
    census
  ]);
}
/* v157: ملف المبيعات المحلي بيحتفظ بآخر 800 عملية بس، فأي
   إجمالي منه عيّنة مسجّلة مش إجمالي كامل. النافذة جزئية لو
   الصفوف عند السقف أو أقدم عملية أحدث من بداية النافذة
   (المدى المسجّل أقصر من النافذة المطلوبة). */
function salesWindowPartial(rows, allCount, winSec, nowMs) {
  var list = rows || [];
  if ((allCount != null && allCount >= 800) || list.length >= 800) return true;
  if (!winSec) return false;
  if (!list.length) return true;
  var oldest = Infinity;
  list.forEach(function (x) { var ts = +x[0]; if (ts > 0 && ts < oldest) oldest = ts; });
  if (!isFinite(oldest)) return true;
  var nowSec = Math.floor((nowMs || Date.now()) / 1000);
  return oldest > nowSec - winSec;
}
function numbersTickShouldRun(st) {
  return !!(st && !st.hidden && !st.typing && st.tab === 'gifts');
}
/* ---------- بحث الهدايا بالفلاتر (Gift Satellite عبر الباك إند) ---------- */
var STAR_USD = 0.015, BDMAP = {}, BDP = null, BDN = {};
var GS_MKN = { portals: 'Portals', mrkt: 'MRKT', onchain: 'On-chain', tg: 'Telegram' };
function mkIc(k) { var u = MKI[k === 'onchain' ? 'getgems' : k]; return u ? '<img class="mki" src="' + u + '" alt="">' : ''; }
function mkTag(k, name) { return mkIc(k) + esc(name || k); }
function gsS() { return S.gsr || (S.gsr = { mode: 'list', col: '', cols: [], m: [], bd: [], sym: [], num: '', attrs: null, res: null, rows: [], page: 0, pages: 0, busy: false, err: '' }); }
function gsLbl(arr, ph) { return arr.length ? (arr.length === 1 ? arr[0] : arr[0] + ' +' + (arr.length - 1)) : ph; }
function hx(v) { return typeof v === 'number' ? '#' + ('000000' + (v & 0xffffff).toString(16)).slice(-6) : (typeof v === 'string' ? (v.charAt(0) === '#' ? v : '#' + v) : null); }
function bdColors() {
  return BDP || (BDP = fetch('https://api.changes.tg/backdrops').then(function (r) { return r.json(); }).then(function (a) {
    (Array.isArray(a) ? a : []).forEach(function (x) { var c1 = hx(x.centerColor), c2 = hx(x.edgeColor); if (x.name && c1 && c2) BDMAP[String(x.name).toLowerCase()] = [c1, c2]; if (x.name) BDN[String(x.name)] = 1; });
  }).catch(function () {}));
}
function applyBd() {
  var els = document.querySelectorAll('.gst[data-bd]');
  for (var i = 0; i < els.length; i++) { var c = BDMAP[els[i].dataset.bd]; if (c) els[i].style.background = 'radial-gradient(circle at 50% 35%,' + c[0] + ',' + c[1] + ')'; }
}
function gsTile(col, model, bd, cls, ani) {
  var g = giftByName(col);
  return '<div class="gst ' + (cls || '') + '" data-bd="' + esc(String(bd || '').toLowerCase()) + '"' + (ani ? ' data-ani="1" data-col="' + esc(col || '') + '" data-model="' + esc(model || '') + '"' : '') + '>' + (g ? gImg(g, model || null, 'gsi') : '') + '</div>';
}
/* ---------- الرسوم المتحركة للهدايا (Lottie من cdn.changes.tg) — بتشتغل بس في الأماكن اللي فيها هدية واحدة ---------- */
var LOT = { lib: null, p: null, cache: {}, act: [] };
function lotLoad() {
  if (LOT.lib) return Promise.resolve(LOT.lib);
  return LOT.p || (LOT.p = new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie_light.min.js'; sc.onload = function () { LOT.lib = window.lottie; LOT.lib ? res(LOT.lib) : rej(new Error('lottie')); }; sc.onerror = function () { LOT.p = null; rej(new Error('lottie lib')); }; document.head.appendChild(sc); }));
}
function aniUrl(col, model) { var g = giftByName(col), nm = (g && (g.official || g.name)) || col; return 'https://cdn.changes.tg/gifts/models/' + encodeURIComponent(nm) + '/lottie/' + encodeURIComponent(model || 'Original') + '.json'; }
function aniPlay(el) {
  if (!el || el.dataset.aniOn) return Promise.resolve(false); el.dataset.aniOn = '1';
  var url = aniUrl(el.dataset.col, el.dataset.model);
  var js = LOT.cache[url] || (LOT.cache[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
  return Promise.all([lotLoad(), js]).then(function (z) {
    if (!document.body.contains(el)) return false;
    var box = document.createElement('div'); box.className = 'gsani'; el.appendChild(box);
    var an = z[0].loadAnimation({ container: box, renderer: 'svg', loop: true, autoplay: true, animationData: JSON.parse(JSON.stringify(z[1])) });
    LOT.act.push({ an: an, box: box }); an.addEventListener('DOMLoaded', function () { var im = el.querySelector('.gsi'); if (im) im.style.visibility = 'hidden'; });
    return true;
  }).catch(function () { el.dataset.aniOn = 'x'; delete LOT.cache[url]; return false; });
}
function aniScan(root) {
  LOT.act = LOT.act.filter(function (a) { if (document.body.contains(a.box)) return true; try { a.an.destroy(); } catch (e) {} return false; });
  var out = []; (root || document).querySelectorAll('.gst[data-ani]').forEach(function (el) { out.push(aniPlay(el)); }); return Promise.all(out);
}
function gsUsd(ton) { return ton * (Gifts.tonUsd || 0); }
/* ---------- رادار فروق الأسعار بين الأسواق ---------- */
function arbS() { return S.arb || (S.arb = store.get('arb', { fee: '5', min: '10' })); }
function arbRows() {
  var s = arbS(), fee = Math.max(0, parseFloat(s.fee) || 0), mn = parseFloat(s.min) || 0, out = [];
  (S.cache.gifts || []).forEach(function (g) {
    var m = g.markets || {}, e = Object.keys(m).filter(function (k) { return m[k] && m[k].p > 0; }).map(function (k) { return { k: k, p: m[k].p, n: m[k].n, s: m[k].s }; });
    if (e.length < 2) return;
    e.sort(function (x, y) { return x.p - y.p; });
    var buy = e[0], sell = e[e.length - 1]; if (buy.p < mn) return;
    var spread = (sell.p - buy.p) / buy.p * 100, net = (sell.p * (1 - fee / 100) - buy.p) / buy.p * 100;
    out.push({ g: g, buy: buy, sell: sell, spread: spread, net: net, profit: sell.p * (1 - fee / 100) - buy.p });
  });
  return out.sort(function (a, b) { return b.net - a.net; });
}
function arbListHtml() {
  var L = arbRows().slice(0, 60); if (!L.length) return '<div class="empty">' + t('arb_none') + '</div>';
  return L.map(function (r) {
    return '<div class="arb" data-act="gift" data-v="' + esc(r.g.id) + '"><div class="ai">' + gImg(r.g, null, 'lg sq') + '</div><div class="ab"><b>' + esc(r.g.name) + '</b>' +
      '<div class="al"><span>' + t('arb_buy') + '</span> ' + mkTag(r.buy.k, G_MK(r.buy.k)) + ' · <b>' + GEM + nf(r.buy.p, 2) + '</b></div>' +
      '<div class="al"><span>' + t('arb_sell') + '</span> ' + mkTag(r.sell.k, G_MK(r.sell.k)) + ' · <b>' + GEM + nf(r.sell.p, 2) + '</b></div></div>' +
      '<div class="ar ' + (r.net > 0 ? 'up-t' : 'down-t') + '"><b>' + (r.net > 0 ? '+' : '') + r.net.toFixed(1) + '%</b><small>' + (r.profit > 0 ? '+' : '') + nf(r.profit, 2) + '</small><small class="mu">' + t('arb_gap') + ' ' + r.spread.toFixed(1) + '%</small></div></div>';
  }).join('');
}
function G_MK(k) { return (Gifts.marketLabel || {})[k] || k; }
function vArb(tok) { $('#view').innerHTML = loadingBox(); getGifts().then(function () { if (tok === S.tok) paintArb(); }); }
function paintArb() {
  var s = arbS();
  $('#view').innerHTML = '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button><div class="dn" style="flex:1;text-align:center;margin-inline-end:36px">' + t('arb_title') + '</div></div>' +
    '<div class="note">' + t('arb_note') + '</div>' +
    '<div class="gsf"><label class="arbf">' + t('arb_fee') + '<input id="arb_fee" type="number" inputmode="decimal" min="0" step="any" value="' + esc(s.fee) + '"></label><label class="arbf">' + t('arb_min') + '<input id="arb_min" type="number" inputmode="decimal" min="0" step="any" value="' + esc(s.min) + '"></label></div>' +
    '<div id="arb_list">' + arbListHtml() + '</div>';
}
function vGsearch(tok) {
  $('#view').innerHTML = loadingBox();
  Promise.all([getGifts(), gsCols()]).then(function () { if (tok === S.tok) paintGsearch(); });
  bdColors().then(applyBd);
}
function paintGsearch() {
  var s = gsS();
  $('#view').innerHTML =
    '<div class="seg gsm"><button class="' + (s.mode === 'list' ? 'on' : '') + '" data-act="gsmode" data-v="list">' + t('gs_prices') + '</button><button class="' + (s.mode === 'sales' ? 'on' : '') + '" data-act="gsmode" data-v="sales">' + t('gs_sales') + '</button></div>' +
    (apiOn() ? '' : '<div class="demo">' + t('gs_need_backend') + '</div>') +
    '<div class="gsf">' + gsPickBtn('col', s.cols.length > 1 ? s.cols.length + ' ' + t('gs_gifts_n') : (s.cols[0] || t('gs_gift')), s.cols.length ? gsTile(s.cols[0], null, '', 'xs') : '', false) +
    gsPickBtn('m', gsLbl(s.m, t('gs_models')), s.m.length && s.col ? gsTile(s.col, s.m[0], '', 'xs') : '', !s.col) +
    gsPickBtn('bd', gsLbl(s.bd, t('gs_bds')), s.bd.length ? '<span class="gst xs" data-bd="' + esc(s.bd[0].toLowerCase()) + '"></span>' : '', !s.cols.length) +
    gsPickBtn('sym', gsLbl(s.sym, t('gs_syms')), '', !s.col) +
    '<input id="gs_n" maxlength="6" value="' + esc(s.num) + '" placeholder="' + esc(t('gs_num')) + '"></div>' +
    '<button class="btn" data-act="gsgo" style="width:100%;margin:10px 0 6px">' + t('gs_go') + '</button>' + (apiOn() ? '<button class="btn ghost" data-act="gssub" style="width:100%;margin:0 0 8px">🔔 ' + t('sub_btn') + '</button><button class="btn ghost" data-act="gstrack" style="width:100%;margin:0 0 10px">🎯 ' + t('tk_title') + '</button>' : '') + '<div id="gsres"></div>' +
    '<div class="note">⭐ ≈ $' + STAR_USD + '</div>';
  paintGsRes();
}
function gsPickBtn(kind, label, ic, dis) { return '<button class="gspick' + (dis ? ' dis' : '') + (kind === 'col' ? ' wide' : '') + '" data-act="gspick" data-v="' + kind + '">' + ic + '<span>' + esc(label) + '</span><i>▾</i></button>'; }
function gsCols() {
  if (S.gscols) return Promise.resolve(S.gscols);
  if (!apiOn()) return Promise.resolve([]);
  return apiPost('/api/gs', { kind: 'collections' }).then(function (r) { S.gscols = r && r.ok && r.data && r.data.length ? r.data.slice().sort() : null; if (S.gscols) { var have = {}; S.gscols.forEach(function (x) { have[String(x).toLowerCase().replace(/[^a-z0-9]/g, '')] = 1; }); ['Hoarse Horse', 'Creamy Bowl'].forEach(function (x) { if (!have[x.toLowerCase().replace(/[^a-z0-9]/g, '')]) { S.gscols.push(x); } }); S.gscols.sort(); } return S.gscols || []; });
}
function gsPickRows(kind) {
  var s = gsS(), a = s.attrs || {}, list, ph = { col: null, m: t('gs_models'), bd: t('gs_bds'), sym: t('gs_syms') }[kind];
  if (kind === 'col') list = S.gscols && S.gscols.length ? S.gscols : (S.cache.gifts || []).map(function (x) { return x.name; }).sort();
  else if (kind === 'bd' && !s.col) list = Object.keys(BDN).sort();
  else if (kind === 'bd' && !(a.backdrops && a.backdrops.length)) list = Object.keys(BDN).sort();
  else list = ((kind === 'm' ? a.models : kind === 'bd' ? a.backdrops : (a.patterns || a.symbols)) || []).map(function (x) { return x.name; });
  var cur = kind === 'col' ? s.cols : s[kind], h = ph ? '<button class="opt gspr' + (cur.length ? '' : ' on') + '" data-act="gspsel" data-v="' + kind + '" data-n=""><span>' + esc(ph) + '</span></button>' : '';
  if (kind === 'col') h = '<button class="opt gspr' + (cur.length ? '' : ' on') + '" data-act="gspsel" data-v="col" data-n=""><span>' + esc(t('gs_gift')) + '</span></button><button class="opt gspr' + (list.length && cur.length === list.length ? ' on' : '') + '" data-act="gspsel" data-v="col" data-n="*all"><span>☑ ' + esc(t('gs_all')) + ' (' + list.length + ')</span></button>';
  return h + list.map(function (n) {
    var ic = kind === 'col' ? gsTile(n, null, '', 'sm') : kind === 'm' ? gsTile(s.col, n, '', 'sm') : kind === 'bd' ? '<span class="gst sm" data-bd="' + esc(n.toLowerCase()) + '"></span>' : '';
    return '<button class="opt gspr' + (cur.indexOf(n) >= 0 ? ' on' : '') + '" data-act="gspsel" data-v="' + kind + '" data-n="' + esc(n) + '" data-q="' + esc(n.toLowerCase()) + '">' + ic + '<span class="gsn2">' + esc(n) + '</span><span>' + (cur.indexOf(n) >= 0 ? '✓' : '') + '</span></button>';
  }).join('');
}
function gsLoadAttrs() {
  var s = gsS(); if (!s.col || !apiOn()) return;
  var col = s.col, g = giftByName(col);
  apiPost('/api/gs', { kind: 'attrs', collection: col }).then(function (r) {
    if (s.col !== col || !S.view || S.view.type !== 'gsearch') return;
    var d = r && r.ok && r.data ? r.data : null, needM = !d || !(d.models && d.models.length), needB = !d || !(d.backdrops && d.backdrops.length);
    // لو المصدر مش بيرد: نجيب النماذج من بيانات التطبيق والباجراوند من قائمة changes.tg
    return Promise.all([needM && g ? Gifts.models(g.id).catch(function () { return []; }) : Promise.resolve(null), needB ? bdColors() : Promise.resolve()]).then(function (z) {
      if (s.col !== col || !S.view || S.view.type !== 'gsearch') return;
      d = d || { models: [], backdrops: [], patterns: [] };
      if (needM && z[0]) d.models = z[0].map(function (m) { return { name: m.name }; });
      if (needB) d.backdrops = Object.keys(BDN).sort().map(function (n) { return { name: n }; });
      s.attrs = d; paintGsearch();
    });
  });
}
function gsCard(x, mk) {
  var mb = typeof mk === 'string' && mk ? '<span class="gsmb">' + mkIc(mk) + '</span>' : '', ton = +x[5], usd = gsUsd(ton), n = String(x[0] || '').split('-').pop();
  return '<div class="gsc" data-act="gsact" data-v="' + esc(x[0]) + '" data-mk="' + esc(typeof mk === 'string' ? mk : '') + '" data-link="' + esc(x[6] || '') + '" data-col="' + esc(x[1] || '') + '" data-model="' + esc(x[2] || '') + '" data-bdn="' + esc(x[3] || '') + '" data-price="' + esc(String(x[5])) + '">' + mb + '<div class="gsn">' + (x[7] ? esc(x[2] || '') : '#' + esc(n)) + '</div>' + gsTile(x[1], x[2], x[3]) +
    '<div class="gsp"><b>' + GEM + nf(ton, 2) + '</b><small>$' + (usd >= 100 ? nf(usd, 0) : nf(usd, 2)) + '</small><small>⭐ ' + nf(Math.round(usd / STAR_USD), 0) + '</small></div></div>';
}
function gsShare() {
  var s = gsS(), el = $('#gsshare'); if (!el || s.mode !== 'sales' || s.cols.length !== 1) return;
  var g = giftByName(s.cols[0]); if (!g) { el.innerHTML = ''; return; }
  var lc = function (z) { return (z || []).map(function (x) { return String(x).toLowerCase(); }); }, M = lc(s.m), B = lc(s.bd), Y = lc(s.sym), N = String(s.num || '').trim();
  Gifts.salesRows(g, 'all').then(function (r) {
    var rows = r.rows.filter(function (x) {
      return (!M.length || M.indexOf(String(x[4]).toLowerCase()) >= 0) && (!B.length || B.indexOf(String(x[5]).toLowerCase()) >= 0) && (!Y.length || Y.indexOf(String(x[6]).toLowerCase()) >= 0) && (!N || String(x[3]) === N);
    });
    var cur = $('#gsshare'); if (cur) { var snTxt = salesNote({ all: rows.length, since: rows.length ? rows[rows.length - 1][0] : null }); cur.innerHTML = shareHtml(rows, s, r.rows) + (snTxt ? '<div class="note">' + esc(snTxt) + '</div>' : ''); }
  }).catch(function () {});
}
// بحث كل الهدايا: إعادة محاولة تلقائية + دمج بدون تكرار + عرض كل النتايج
function gsMulti(list, fresh) {
  var s = gsS(); if (fresh) { s.perCol = {}; s.bad = {}; s.exp = {}; s.order = s.cols.slice(); s.seen = {}; }
  s.res = s.res || {}; s.busy = true; s.err = ''; s.lastErr = ''; s.down = false; var tok = s.runTok = (s.runTok || 0) + 1, q = list.slice(), done = 0, tot = list.length;
  var delay = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  paintGsRes();
  function prog() { var b = $('#gsres'); if (b && s.busy) b.innerHTML = loadingBox() + '<div class="note" style="text-align:center">' + Math.max(0, done) + ' / ' + tot + '</div>' + (coolUntil > Date.now() ? '<div class="note" style="text-align:center">⏳ ' + t('gs_wait') + ' (' + Math.ceil((coolUntil - Date.now()) / 1000) + 's)</div>' : ''); }
  function merge(c, data) { Object.keys(data || {}).forEach(function (k) { (data[k] || []).forEach(function (x) { var key = c + '|' + k + '|' + x[0]; if (s.seen[key]) return; s.seen[key] = 1; (s.perCol[c] = s.perCol[c] || []).push({ x: x, k: k }); }); }); }
  function fetchCol(c, attempt) {
    return apiPost('/api/gs', { kind: 'search', collection: c, models: [], backdrops: s.bd, symbols: s.sym, number: s.num }).then(function (r) {
      if (r && r.error === 'busy') s.lastErr = 'busy';
      var d = r && r.ok && r.data, ks = d ? Object.keys(d) : [], nulls = ks.filter(function (k) { return d[k] == null; }).length, total = !d || (ks.length > 0 && nulls === ks.length), partial = !total && nulls > 0;
      if (d && !total) merge(c, d);
      if ((total || partial) && attempt < 3) return delay(700 * attempt).then(function () { return fetchCol(c, attempt + 1); });
      if (total) s.bad[c] = 'f'; else if (partial) s.bad[c] = 'p'; else delete s.bad[c];
    }).catch(function () { if (attempt < 3) return delay(700 * attempt).then(function () { return fetchCol(c, attempt + 1); }); s.bad[c] = 'f'; });
  }
  // لو المصدر حدّ السرعة (أخطاء ورا بعض) بنوقف 30 ثانية، نبطّأ، ونعيد اللي فشل تلقائيًا (لحد 3 مرات) بدل ما نوقف
  var cf = 0, cools = 0, coolUntil = 0, slow = false, recent = [], aborted = false;
  function w() {
    if (s.runTok !== tok || aborted) return Promise.resolve();
    var wt = coolUntil - Date.now(); if (wt > 0) return delay(Math.min(wt, 1000)).then(function () { prog(); return w(); });
    var c = q.shift(); if (!c) return Promise.resolve();
    return fetchCol(c, 1).then(function () {
      done++;
      if (s.bad[c] === 'f') { cf++; recent.push(c); } else { cf = 0; recent = []; }
      if (cf >= 3 && Date.now() >= coolUntil) {
        cools++; cf = 0;
        if (cools > 3) { aborted = true; q.forEach(function (x) { s.bad[x] = 'f'; }); q = []; s.down = true; return; }
        recent.forEach(function (x) { delete s.bad[x]; done--; }); q = recent.concat(q); recent = []; coolUntil = Date.now() + 30000; slow = true;
      }
      prog(); return delay(slow ? 1200 : 0).then(w);
    });
  }
  // المرحلة 2: أي هدية سوق فيها وصل لحد 20 نتيجة (الحد الأقصى للـ API) نفحصها نموذج نموذج عشان نجيب الباقي
  function deep() {
    if (s.runTok !== tok || !(s.bd.length || s.sym.length || s.num)) return Promise.resolve();
    var capped = (s.order || []).filter(function (c) { var cnt = {}; (s.perCol[c] || []).forEach(function (it) { cnt[it.k] = (cnt[it.k] || 0) + 1; }); return Object.keys(cnt).some(function (k) { return cnt[k] >= 20; }); });
    if (!capped.length) return Promise.resolve();
    return Promise.all(capped.map(function (c) { var g = giftByName(c); return (g ? Gifts.models(g.id) : Promise.resolve([])).then(function (ms) { return { c: c, names: (ms || []).map(function (m) { return m.name; }).filter(Boolean) }; }).catch(function () { return { c: c, names: [] }; }); })).then(function (arr) {
      var jobs = []; arr.forEach(function (x) { x.names.forEach(function (n) { jobs.push([x.c, n]); }); }); jobs = jobs.slice(0, 3000); var d2 = 0, t2 = jobs.length;
      var dp = function () { var b = $('#gsres'); if (b && s.busy) b.innerHTML = loadingBox() + '<div class="note" style="text-align:center">' + t('gs_deep') + ' ' + d2 + ' / ' + t2 + ' · ' + capped.length + ' ' + t('gs_gifts_n') + '</div>'; };
      var w2 = function () { if (s.down) return Promise.resolve(); if (s.runTok !== tok || GM_QMAX <= gmQuota()) return Promise.resolve(); var j = jobs.shift(); if (!j) return Promise.resolve(); gmQ(1);
        return apiPost('/api/gs', { kind: 'search', collection: j[0], models: [j[1]], backdrops: s.bd, symbols: s.sym, number: s.num }, true).then(function (r) { if (r && r.ok && r.data) merge(j[0], r.data); }).catch(function () {}).then(function () { d2++; if (d2 % 5 === 0) dp(); return w2(); }); };
      dp(); return Promise.all([w2(), w2()]);
    });
  }
  Promise.all([w(), w(), w()]).then(deep).then(function () {
    if (s.runTok !== tok) return; s.busy = false;
    s.multi = (s.order || []).map(function (c) { var it = (s.perCol[c] || []).slice(); it.sort(function (p, q2) { return p.x[5] - q2.x[5]; }); return { c: c, items: it }; });
    s.multi.sort(function (p, q2) { return (q2.items.length ? 1 : 0) - (p.items.length ? 1 : 0); });
    if (!s.multi.some(function (g) { return g.items.length; }) && Object.keys(s.bad).length === s.multi.length) { s.err = gsBusyMsg(s.lastErr) || (t('gs_err') + '\n' + t('gs_down')); s.multi = null; }
    else if (s.down) toast(t('gs_down'));
    paintGsRes();
  });
}
function paintGsRes() {
  var s = gsS(), box = $('#gsres'); if (!box) return;
  if (s.busy) { box.innerHTML = loadingBox(); return; }
  if (s.err) { box.innerHTML = '<div class="empty" style="white-space:pre-line">' + esc(s.err) + '</div>'; return; }
  var h = '';
  if (s.mode === 'list') {
    if (s.multi && s.multi.length) {
      var nb = Object.keys(s.bad || {}).length, tot = 0; s.multi.forEach(function (g) { tot += g.items.length; });
      box.innerHTML = '<div class="note" style="text-align:center">' + tot + ' ' + t('gs_found') + '</div>' + (nb ? '<button class="btn ghost" data-act="gsretry" style="width:100%;margin:0 0 8px">🔁 ' + t('gs_retry') + ' (' + nb + ')</button>' : '') + s.multi.map(function (g) {
        var best = g.items[0], ex = s.exp && s.exp[g.c], list = ex ? g.items : g.items.slice(0, 12), bad = s.bad && s.bad[g.c];
        return '<div class="gsmk gsmc"><span>' + esc(g.c) + ' <small style="color:var(--muted)">' + g.items.length + '</small></span>' + (best ? '<b>' + GEM + nf(best.x[5], 2) + '</b>' : '') + '</div>' +
          (best ? '<div class="gsr' + (ex ? ' wrap' : '') + '">' + list.map(function (it) { return gsCard(it.x, it.k); }).join('') + '</div>' + (g.items.length > 12 ? '<button class="chip" data-act="gsexp" data-v="' + esc(g.c) + '">' + (ex ? t('gs_less') : t('gs_showall') + ' (' + g.items.length + ')') + '</button>' : '') : '<div class="note">' + (bad ? '⚠ ' + t('gs_failed') : t('gs_none')) + '</div>') +
          (best && bad ? '<div class="note">⚠ ' + t('gs_partial') + '</div>' : '');
      }).join(''); applyBd(); return;
    }
    if (!s.res) { box.innerHTML = '<div class="empty">' + t('gs_hint') + '</div>'; return; }
    var ks = Object.keys(GS_MKN), floors = '';
    ks.forEach(function (k) { var l = s.res[k], mn = null; (l || []).forEach(function (x) { var p = x && +x[5]; if (p > 0 && (mn == null || p < mn)) mn = p; }); if (mn != null) floors += '<div class="gsfl"><small>' + mkTag(k, GS_MKN[k]) + '</small><b>' + GEM + nf(mn, 2) + '</b></div>'; });
    if (!floors) { box.innerHTML = '<div class="empty">' + t('gs_none') + '</div>'; return; }
    h = '<div class="sum gsfls">' + floors + '</div>' +
      (diagOn() && s.at ? '<div class="note" style="text-align:center">' + t(Object.keys(s.errs || {}).length ? 'floor_partial_at' : 'floor_live_at').replace('{t}', floorTimeTxt(s.at)) + '</div>' : '');
    ks.forEach(function (k) { var l = s.res[k]; if (!l || !l.length) return; h += '<div class="gsmk"><span>' + mkTag(k, GS_MKN[k]) + '</span></div><div class="gsr">' + l.map(function (x) { return gsCard(x, k); }).join('') + '</div>'; });
  } else {
    if (!s.rows.length) { box.innerHTML = '<div class="empty">' + (s.page ? t('gs_none') : t('gs_hint')) + '</div>'; return; }
    h = '<div id="gsshare"></div>' + s.rows.map(function (x) {
      var ton = +x[6], usd = gsUsd(ton), ts = Date.parse(x[7]) / 1000;
      return '<div class="row" data-act="gsopen" data-v="' + esc(x[0]) + '">' + gsTile(x[2], x[3], x[4], 'sm') + '<div class="nm">' + esc(x[2]) + ' #' + esc(x[1]) +
        '<div class="sub">' + esc(x[3] || '') + ' · ' + esc(x[4] || '') + '</div></div><div class="pr">' + GEM + nf(ton, 2) + '<div class="sub">$' + nf(usd, usd >= 100 ? 0 : 2) + ' · ⭐ ' + nf(Math.round(usd / STAR_USD), 0) + '</div><div class="sub">' + (ts ? fmtDate(ts) : '') + '</div></div></div>';
    }).join('') + (s.page < s.pages ? '<button class="btn ghost" data-act="gsmore" style="width:100%;margin-top:8px">' + t('gs_more') + '</button>' : '');
  }
  box.innerHTML = h; applyBd(); if (s.mode === 'sales') gsShare();
}
function gsFetchSales(page) {
  var s = gsS(); s.busy = true; s.err = ''; paintGsRes();
  apiPost('/api/gs', { kind: 'history', collection: s.col, models: s.m, backdrops: s.bd, symbols: s.sym, number: s.num, page: page, sortBy: 'date' }).then(function (r) {
    s.busy = false;
    if (!r || !r.ok) { s.err = (r && r.error === 'busy') ? t('gs_busy') : t('gs_err'); } else { s.rows = (page ? s.rows : []).concat(r.data.rows || []); s.page = page + 1; s.pages = r.data.pages || 1; }
    paintGsRes();
  });
}

function vGifts(tok) {
  $('#view').innerHTML = loadingBox();
  getGifts().then(function () { if (tok === S.tok) paintGifts(); });
}
// كارت GRAM (= TON) أعلى صفحة الهدايا: سعر حقيقي + شارت 24 ساعة
function gramHtml() {
  var q = S.gram; if (!q || !q.pts || q.pts.length < 2) return '<div id="gramcard"></div>';
  var p = q.pts, mn = Math.min.apply(null, p), mx = Math.max.apply(null, p), W = 220, H = 44, up = q.chg >= 0, col = up ? '#22c55e' : '#ef4444';
  var xy = p.map(function (v, i) { return [(i / (p.length - 1) * W).toFixed(1), (H - 3 - (mx === mn ? 0.5 : (v - mn) / (mx - mn)) * (H - 6)).toFixed(1)]; });
  var line = xy.map(function (a, i) { return (i ? 'L' : 'M') + a[0] + ' ' + a[1]; }).join(' ');
  return '<div id="gramcard" class="gramc" style="display:flex;align-items:center;gap:12px;padding:12px 14px;margin:0 0 10px;border-radius:16px;background:linear-gradient(135deg,#3a4663,#586381)">' +
    '<span style="display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:12px;background:#2f9bff;font-size:20px">' + GEM + '</span>' +
    '<div style="min-width:0"><b style="font-size:17px;color:#fff">GRAM</b><div style="font-size:12px;opacity:.75;color:#fff">24H</div></div>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" style="flex:1;height:44px;min-width:60px"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".45"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs><path d="' + line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z" fill="url(#gg)"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round"/></svg>' +
    '<div style="text-align:right"><b style="font-size:17px;color:#fff">$' + nf(q.price, q.price < 10 ? 4 : 2) + '</b><div style="font-size:13px;font-weight:700;color:' + col + '">' + (up ? '▲ ' : '▼ ') + nf(Math.abs(q.chg), 2) + '%</div></div></div>';
}
function gramLoad() {
  if (S.gramT && Date.now() - S.gramT < 60000) return; S.gramT = Date.now();
  // المصدر: CoinGecko (GRAM = TON سابقًا). زوج TONUSDT القديم في Binance سعره متأخر فمش بنستخدمه
  var done = function (pts) { if (!pts || pts.length < 2) throw 0; var price = pts[pts.length - 1]; S.gram = { pts: pts, price: price, chg: (price / pts[0] - 1) * 100 }; var el = $('#gramcard'); if (el) el.outerHTML = gramHtml(); };
  fetch('https://api.coingecko.com/api/v3/coins/the-open-network/market_chart?vs_currency=usd&days=1').then(function (r) { return r.json(); }).then(function (j) { done((j.prices || []).map(function (x) { return x[1]; })); })
    .catch(function () { return fetch('https://api.binance.com/api/v3/klines?symbol=GRAMUSDT&interval=30m&limit=48').then(function (r) { return r.json(); }).then(function (k) { if (!Array.isArray(k)) throw 0; done(k.map(function (x) { return +x[4]; })); }); }).catch(function () {});
}
/* ---------- Gifts hero (v143): أعلى 5 مجموعات بحجم 24 ساعة أعلى صفحة الهدايا ----------
   المصدر: loadExtra() المشترك (opps.json cols: v1=حجم 24س، c1=عدد مبيعات 24س)،
   والفلور/تغيّر اليوم من S.cache.gifts الحي. بيظهر في التابات العادية بس
   (مش deals/top/rank). السكيليتون في نفس المكان والمقاسات لحد ما الداتا تيجي،
   والصور lazy (gImg) عشان الموبايلات الضعيفة. */
var GHERO = { sel: 0, id: null, waitedFor: null };
function heroTop(ex) {
  // المصدر الصح الأول: colstats الحي من السيرفر؛ opps.json احتياطي بس
  var cols = (CS.data && CS.data.cols) || (ex && ex.opps && ex.opps.cols) || (ex && ex.top && ex.top.cols) || {};
  var norm = {};
  Object.keys(cols).forEach(function (n) { norm[String(n).toLowerCase().replace(/[^a-z0-9]/g, '')] = cols[n]; });
  return (S.cache.gifts || []).map(function (g) {
    var r = cols[g.name] || norm[String(g.name).toLowerCase().replace(/[^a-z0-9]/g, '')] || {};
    return { g: g, v1: +r.v1 || 0, c1: +r.c1 || 0 };
  }).filter(function (x) { return x.v1 > 0; })
    .sort(function (a, b) { return b.v1 - a.v1 || b.c1 - a.c1; }).slice(0, 5);
}
function heroSkeletonHtml() {
  var th = '';
  for (var i = 0; i < 5; i++) th += '<span class="gh-th gh-skel"></span>';
  return '<section class="ghero" aria-busy="true"><div class="gh-top"><span class="gh-skel gh-sk-t"></span></div>' +
    '<div class="gh-main"><span class="gh-skel gh-sk-img"></span><div class="gh-info">' +
    '<span class="gh-skel gh-sk-n"></span><span class="gh-skel gh-sk-s"></span></div></div>' +
    '<div class="gh-stats"><span class="gh-skel gh-sk-st"></span><span class="gh-skel gh-sk-st"></span><span class="gh-skel gh-sk-st"></span></div>' +
    '<div class="gh-btns"><span class="gh-skel gh-sk-b"></span><span class="gh-skel gh-sk-b"></span></div>' +
    '<div class="gh-strip">' + th + '</div></section>';
}
function heroHtml(items) {
  if (!items.length) return '';
  // الاختيار بالهدية نفسها مش بالترتيب: لو التحديث بدّل ترتيب الخمسة،
  // اللي المستخدم اختاره يفضل هو المعروض (والضغطة بتصفّر id في A.ghero)
  var byId = GHERO.id ? items.findIndex(function (y) { return y.g.id === GHERO.id; }) : -1;
  var sel = byId >= 0 ? byId : Math.min(Math.max(GHERO.sel || 0, 0), items.length - 1);
  GHERO.sel = sel; GHERO.id = items[sel].g.id;
  var x = items[sel], g = x.g;
  var strip = items.map(function (y, i) {
    return '<button class="gh-th' + (i === sel ? ' on' : '') + '" data-act="ghero" data-v="' + i + '" aria-label="' + esc(y.g.name) + '">' +
      gImg(y.g, null, 'gh-thi') + '<small>' + (i === 0 ? t('hero_no1') : '#' + (i + 1)) + '</small></button>';
  }).join('');
  return '<section class="ghero"><div class="gh-top"><span class="gh-kick">🔥 ' + t('hero_top') + '</span>' +
    (sel === 0 ? '<span class="gh-no1">🏆 ' + t('hero_no1') + '</span>' : '<span class="gh-rank">#' + (sel + 1) + '</span>') + '</div>' +
    '<div class="gh-main">' + gImg(g, null, 'gh-img') + '<div class="gh-info"><b class="gh-name">' + esc(g.name) + '</b>' +
    '<span class="gh-sub">' + nf(x.c1, 0) + ' ' + t('sales24') + '</span></div></div>' +
    '<div class="gh-stats">' +
    '<div><small>' + t('floor') + '</small><b>' + gv(g.floor) + '</b></div>' +
    '<div><small>1D · ' + t('daily_change') + '</small><b>' + (g.floor == null || g.change == null ? '—' : pill(g.change)) + '</b></div>' +
    '<div><small>' + t('vol24') + '</small><b>' + gvBig(x.v1) + '</b></div></div>' +
    ((diagOn() && (floorAsOfTxt(g) || (CS.data && CS.data.at) || heroVolSnapAt())) ? '<div class="gh-asof" style="font-size:11px;opacity:.75;margin-top:4px">' + [floorAsOfTxt(g), CS.data && CS.data.at ? volAtTxt(CS.data.at) : (heroVolSnapAt() ? t('vol_snap_at').replace('{t}', floorTimeTxt(heroVolSnapAt())) + (volStaleAt(heroVolSnapAt()) ? ' · ' + t('snap_old') : '') : '')].filter(Boolean).join(' · ') + '</div>' : '') +
    '<div class="gh-btns"><button class="gh-open" data-act="gopen" data-v="' + esc(g.id) + '">' + t('hero_open') + '</button>' +
    '<button class="gh-stat" data-act="gstats" data-v="' + esc(g.id) + '">📊 ' + t('hero_stats') + '</button></div>' +
    '<div class="gh-strip">' + strip + '</div></section>';
}
function heroVolSnapAt() {
  if (CS.data) return null;
  var ex = S.cache.extraData;
  return payloadAtMs2(ex && (ex.opps || ex.top));
}
function paintHero() {
  var box = $('#ghero'); if (!box) return;
  var ex = S.cache.extraData;
  /* v145: أرقام حجم لقطة أقدم من 15 دقيقة (ومن غير colstats) ما تترسمش
     كحالية: سكيليتون في نفس المكان لحد ما الطازج/المهلة يخلصوا، وبعدها
     اللقطة بتترسم موسومة بوقتها. GHERO.waitedFor بيمنع وميض سكيليتون
     متكرر لنفس اللقطة القديمة بعد ما استنينا عليها مرة. */
  var snapAt = heroVolSnapAt();
  var staleOnly = !CS.data && ex && volStaleAt(snapAt) && GHERO.waitedFor !== snapAt;
  box.innerHTML = (ex || CS.data) && !staleOnly ? heroHtml(heroTop(ex)) : heroSkeletonHtml();
  Promise.all([loadExtra(), loadColStats()]).then(function (z) { var x = z[0];
    if (!box.isConnected) return;
    GHERO.waitedFor = heroVolSnapAt();
    var items = heroTop(x);
    box.innerHTML = heroHtml(items);
    // فلور الهدية المختارة بس بييجي حي بإعادة محاولة (v157 زي
    // الشارت)، وباقي الخمسة لقطة موسومة بوقتها لحد اختيارهم
    var sel = items.find(function (y) { return y.g.id === GHERO.id; }) || items[0];
    if (sel) liveFloorNow(sel.g).then(function (ok) {
      if (ok && box.isConnected && GHERO.id === sel.g.id) box.innerHTML = heroHtml(heroTop(x));
    });
  }).catch(function () { if (box.isConnected && !ex) box.innerHTML = ''; });
}
/* ---------- Collection listings + stats (v143, من زرارين الهيرو) ----------
   العروض الحية من نفس بحث الهدايا: POST /api/gs {kind:'search', collection}
   وبيرجع {market: [[slug,col,model,backdrop,symbol,price,link,...], ...]}.
   مفيش مصدر صادق في الفرونت لأفضل عرض شراء (best offer) ولا للملّاك،
   فبيتعرضوا «—» ومش بنخترع أرقام. NEW LISTING بيظهر بس لو الصف شايل
   وقت إدراج فعلي (epoch) خلال 24 ساعة. */
var GL = { id: '', q: '', mk: 'all', sort: 'pa', n: 60, items: null, busy: false, err: '', msales: null, at: 0 };
var GST = { id: '', mode: 'vol', rows: null, vol: null, busy: false, at: 0 };
function glForSale(g, loaded) {
  var ks = g.markets ? Object.keys(g.markets).filter(function (k) { var m = g.markets[k]; return m && m.p > 0 && m.n != null; }) : [];
  if (ks.length) {
    var sum = 0, capped = false;
    ks.forEach(function (k) { sum += +g.markets[k].n || 0; if (g.markets[k].n >= 50) capped = true; });
    return nf(sum, 0) + (capped ? '+' : '');
  }
  return loaded != null ? nf(loaded, 0) : '—';
}
function glHead(g, titleKey, otherAct, otherKey) {
  return '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button>' + gImg(g, null, 'lg sq') +
    '<div style="flex:1;min-width:0"><div class="dn">' + esc(g.name) + '</div><small style="color:var(--muted)">' + t(titleKey) + '</small></div>' +
    '<button class="chip2" data-act="' + otherAct + '" data-v="' + esc(g.id) + '">' + t(otherKey) + '</button>' +
    '<button class="chip2" data-act="gift" data-v="' + esc(g.id) + '">' + t('gl_detail') + '</button></div>';
}
function glStrip(g, loaded) {
  var cell = function (lb, val) { return '<div><small>' + lb + '</small><b>' + val + '</b></div>'; };
  return '<div class="sum gl-strip">' + cell(t('floor'), gv(g.floor)) +
    cell('1D · ' + t('daily_change'), g.floor == null || g.change == null ? '—' : pill(g.change)) +
    cell(t('gl_forsale'), glForSale(g, loaded)) + cell(t('gl_best_offer'), '—') + '</div>' +
    (floorAsOfTxt(g) ? '<div class="note" style="text-align:center">' + floorAsOfTxt(g) + '</div>' : '');
}
function glRecent(x, nowMs) {
  for (var i = 7; i < x.length; i++) {
    var v = +x[i]; if (!isFinite(v) || v <= 0) continue;
    var ms = v > 1e12 ? v : v * 1000;
    if (ms > 1.5e12 && ms <= (nowMs || Date.now()) + 300000 && (nowMs || Date.now()) - ms < 86400000) return true;
  }
  return false;
}
function glMerge(data) {
  var out = [], seen = {};
  Object.keys(data || {}).forEach(function (mk) {
    (data[mk] || []).forEach(function (x) {
      if (!x || !(+x[5] > 0)) return;
      var key = mk + '|' + x[0]; if (seen[key]) return; seen[key] = 1;
      out.push({ x: x, mk: mk, num: String(x[0] || '').split('-').pop(), price: +x[5] });
    });
  });
  return out;
}
function glFiltered() {
  var q = GL.q.trim().toLowerCase();
  var L = (GL.items || []).filter(function (it) {
    if (GL.mk !== 'all' && it.mk !== GL.mk) return false;
    if (!q) return true;
    var hay = (it.num + ' ' + (it.x[2] || '') + ' ' + (it.x[3] || '') + ' ' + (typeof it.x[4] === 'string' ? it.x[4] : '')).toLowerCase();
    return hay.indexOf(q) >= 0;
  });
  var num = function (it) { var n = parseInt(it.num, 10); return isFinite(n) ? n : 1e18; };
  L.sort(GL.sort === 'pd' ? function (a, b) { return b.price - a.price; }
    : GL.sort === 'na' ? function (a, b) { return num(a) - num(b) || a.price - b.price; }
    : GL.sort === 'nd' ? function (a, b) { return num(b) - num(a) || a.price - b.price; }
    : function (a, b) { return a.price - b.price; });
  return L;
}
function glCard(g, it) {
  var x = it.x, sym = typeof x[4] === 'string' ? x[4] : '';
  var ms = GL.msales && x[2] != null ? GL.msales[String(x[2]).toLowerCase()] : null;
  return '<div class="gl-card" data-act="gsact" data-v="' + esc(x[0]) + '" data-mk="' + esc(it.mk) + '" data-link="' + esc(x[6] || '') +
    '" data-col="' + esc(x[1] || g.name) + '" data-model="' + esc(x[2] || '') + '" data-bdn="' + esc(x[3] || '') + '" data-price="' + esc(String(x[5])) + '">' +
    '<div class="gl-img">' + gsTile(x[1] || g.name, x[2], x[3], 'gl-tile') +
    (glRecent(x) ? '<span class="gl-new">' + t('gl_new') + '</span>' : '') + '</div>' +
    '<b class="gl-t">#' + esc(it.num) + (x[2] ? ' · ' + esc(x[2]) : '') + '</b>' +
    '<small class="gl-s">' + esc([x[3], sym].filter(Boolean).join(' · ') || '—') + '</small>' +
    '<div class="gl-p"><b>' + gv(it.price) + '</b><span>' + mkTag(it.mk, GS_MKN[it.mk] || it.mk) + '</span></div>' +
    '<small class="gl-s">' + (ms != null ? nf(ms, 0) + ' ' + t('gl_model_sales') + (diagOn() ? ' · ' + t('recorded') : '') : '— ' + t('gl_model_sales')) + '</small></div>';
}
function paintGlistBody(g) {
  var box = $('#glbody'); if (!box) return;
  // سكيليتون بس لو مفيش عروض معروضة أصلًا؛ التحديث في الخلفية بيخلّي القديم باين
  if (GL.busy && !GL.items) { box.innerHTML = '<div class="gl-grid">' + new Array(7).join('<span class="gl-skel"></span>') + '</div>'; return; }
  if (GL.err) { box.innerHTML = '<div class="empty"><p>' + esc(GL.err) + '</p><button class="btn" data-act="glretry">' + t('retry') + '</button></div>'; return; }
  var L = glFiltered();
  if (!L.length) { box.innerHTML = '<div class="empty">' + t('gs_none') + '</div>'; return; }
  box.innerHTML = '<div class="note">' + nf(L.length, 0) + ' ' + t('gs_found') + '</div><div class="gl-grid">' +
    L.slice(0, GL.n).map(function (it) { return glCard(g, it); }).join('') + '</div>' +
    (L.length > GL.n ? '<button class="btn ghost" data-act="glmore" style="width:100%;margin-top:10px">' + t('show_more') + ' (' + (L.length - GL.n) + ')</button>' : '');
  applyBd(); bdColors().then(applyBd);
}
function glFetch(g) {
  if (GL.busy) { paintGlistBody(g); return; } // طلب واحد بس، المتكرر بيندمج فيه
  if (!apiOn()) { if (!GL.items) GL.err = t('gs_need_backend'); paintGlistBody(g); return; }
  GL.busy = true; GL.err = ''; paintGlistBody(g);
  // نفس عقد بحث الهدايا الحالي (A.gsgo): فشل جزئي (سوق واقع) بيُعاد لحد
  // 3 محاولات وبنحتفظ بالرد الأكمل، ولو كل الأسواق واقعة ده خطأ صريح
  // بزر إعادة — مش «مفيش نتائج» كاذبة
  var cnt = function (r) { var n = 0; if (r && r.ok && r.data) Object.keys(r.data).forEach(function (k) { n += (r.data[k] || []).length; }); return n; };
  var attempt = function (att) {
    return apiPost('/api/gs', { kind: 'search', collection: g.name, models: [], backdrops: [], symbols: [], number: '' }).then(function (r) {
      var part = r && r.ok && Object.keys(r.errs || {}).length;
      if (part && att < 3) return new Promise(function (y) { setTimeout(y, 600 * att); }).then(function () { return attempt(att + 1); })
        .then(function (r2) { return cnt(r2) >= cnt(r) ? r2 : r; });
      return r;
    });
  };
  attempt(1).then(function (r) {
    if (GL.id !== g.id) return;
    GL.busy = false;
    var ek = r && r.ok ? Object.keys(r.errs || {}) : [], dk = r && r.ok && r.data ? Object.keys(r.data) : [];
    if (!r || !r.ok || !r.data || (dk.length && ek.length === dk.length)) {
      // تحديث فاشل فوق عروض معروضة: القديم يفضل باين وat مبيتقدّمش
      if (!GL.items) GL.err = (r && r.error === 'busy') ? t('gs_busy') : t('gs_err');
    } else {
      GL.items = glMerge(r.data); GL.at = Date.now();
      mergeTapeOffersIntoGlist(g); // عروض tape بنفس الشكل بس بتندمج فوق الحي، مش بداله
      liveFloorApply(g, r.data, r.errs); // نفس الرد الحي بيحدّث فلور كل الأسطح
      var st = $('#glstrip'); if (st) st.innerHTML = glStrip(g, GL.items.length);
    }
    paintGlistBody(g);
  }).catch(function () { if (GL.id === g.id) { GL.busy = false; if (!GL.items) GL.err = t('gs_err'); paintGlistBody(g); } });
  // عدد مبيعات النموذج من المبيعات المسجلة (بيانات موجودة أصلًا)، بالتوازي
  Gifts.salesRows(g, 'all').then(function (r) {
    if (GL.id !== g.id) return;
    var by = {};
    (r.rows || []).forEach(function (x) { var k = String(x[4] || '').toLowerCase(); if (k) by[k] = (by[k] || 0) + 1; });
    GL.msales = by; if (!GL.busy && GL.items) paintGlistBody(g);
  }).catch(function () {});
}
function vGlist(tok) {
  $('#view').innerHTML = loadingBox();
  getGifts().then(function (list) {
    if (tok !== S.tok) return;
    var g = list.find(function (x) { return x.id === S.view.id; }); if (!g) return back();
    if (GL.id !== g.id) { GL = { id: g.id, q: '', mk: 'all', sort: 'pa', n: 60, items: null, busy: false, err: '', msales: null, at: 0 }; }
    var mks = ['all'].concat(Object.keys(GS_MKN));
    $('#view').innerHTML = glHead(g, 'gl_listings', 'gstats', 'hero_stats') +
      '<div id="glstrip">' + glStrip(g, GL.items ? GL.items.length : null) + '</div>' +
      '<div class="bar"><label class="search">' + ICON.search + '<input id="gl_q" value="' + esc(GL.q) + '" placeholder="' + esc(t('gl_search_ph')) + '"></label>' +
      '<select id="gl_sort" class="gl-sort">' + [['pa', 'gl_sort_pa'], ['pd', 'gl_sort_pd'], ['na', 'gl_sort_na'], ['nd', 'gl_sort_nd']].map(function (o) {
        return '<option value="' + o[0] + '"' + (GL.sort === o[0] ? ' selected' : '') + '>' + t(o[1]) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="chips">' + mks.map(function (k) {
        return '<button class="chip2' + (GL.mk === k ? ' on' : '') + '" data-act="glmk" data-v="' + k + '">' + (k === 'all' ? t('all_markets') : mkTag(k, GS_MKN[k])) + '</button>';
      }).join('') + '</div><div id="glbody"></div>';
    // العروض الحية متفضلش مكاشة طول الجلسة: بعد دقيقتين تحديث في
    // الخلفية فوق المعروض، ومن غير معروض سكيليتون لحد ما تيجي
    if (GL.items) paintGlistBody(g);
    if (!GL.items || Date.now() - GL.at > 120000) glFetch(g);
  });
}
/* إحصائيات المجموعة: Supply من نفس كارت/مصادر صفحة الهدية، والحجم من
   المبيعات المسجلة (salesRows + Gifts.volume)، والرسم مبيعات آخر 14 يوم. */
function gstDayBuckets(rows, days, nowMs) {
  var out = [], dayMs = 86400000, end = Math.floor((nowMs || Date.now()) / dayMs);
  for (var i = days - 1; i >= 0; i--) out.push({ d: end - i, n: 0, v: 0 });
  var by = {}; out.forEach(function (b) { by[b.d] = b; });
  (rows || []).forEach(function (x) {
    var b = by[Math.floor((+x[0] * 1000) / dayMs)];
    if (b && +x[1] > 0) { b.n++; b.v += +x[1]; }
  });
  return out;
}
function gstChartHtml(rows) {
  var bs = gstDayBuckets(rows, 14), mode = GST.mode;
  var mx = Math.max.apply(null, bs.map(function (b) { return mode === 'vol' ? b.v : b.n; }).concat([0.0001]));
  var bars = bs.map(function (b) {
    var val = mode === 'vol' ? b.v : b.n, h = Math.max(2, val / mx * 100);
    var dt = new Date(b.d * 86400000);
    return '<div class="gst-col" title="' + dt.toISOString().slice(0, 10) + '"><small>' + (mode === 'vol' ? gvBig(b.v) : nf(b.n, 0)) + '</small>' +
      '<i style="height:' + h.toFixed(0) + '%"></i><span>' + dt.getUTCDate() + '/' + (dt.getUTCMonth() + 1) + '</span></div>';
  }).join('');
  return '<div class="card" style="padding:12px"><div class="vt">' + t('gl_sales_by_day') + '</div>' +
    (diagOn() ? '<div class="note">' + t('rec_partial') + '</div>' : '') +
    '<div class="seg" style="display:flex;gap:6px;margin:8px 0">' +
    '<button class="chip2' + (mode === 'vol' ? ' on' : '') + '" data-act="gstmode" data-v="vol">' + t('gl_vol') + '</button>' +
    '<button class="chip2' + (mode === 'cnt' ? ' on' : '') + '" data-act="gstmode" data-v="cnt">' + t('gl_count') + '</button></div>' +
    (rows && rows.length ? '<div class="gst-chart">' + bars + '</div>' : '<div class="empty" style="padding:14px">' + t('no_sales') + '</div>') + '</div>';
}
function gstGridHtml(g) {
  var seed = Gifts.supplySeed(g), c = supplyCalc(g, seed);
  var crafted = '—';
  // v157: نفس اختيار كارت Supply — الأحدث وقتًا يكسب، والتعداد ≈
  var pick = craftedFor(g, c ? c.t : g.total, c ? c.up : g.issued);
  if (pick) crafted = (pick.kind === 'census' ? '≈ ' : '') + nf(pick.n, 0);
  var num = function (v) { return v == null ? '—' : nf(v, 0); };
  var ex = S.cache.extraData, cols = ex && ex.opps && ex.opps.cols || {};
  // نفس مطابقة الهيرو: الاسم الحرفي أو المطبّع (Durov's Cap وأشباهه)
  var r = cols[g.name];
  if (!r) { var nk = Object.keys(cols).find(function (n) { return n.toLowerCase().replace(/[^a-z0-9]/g, '') === String(g.name).toLowerCase().replace(/[^a-z0-9]/g, ''); }); r = nk ? cols[nk] : {}; }
  var v = GST.vol;
  // الحجم/المبيعات من colstats الصح الأول؛ ملفات المبيعات المحلية ناقصة
  // للهدايا الساخنة (800 عملية كحد أقصى) فهي احتياطي بس
  var cs = colStatOf(g);
  var vol24 = cs && cs.v1 > 0 ? gvBig(cs.v1) : (v && v.d1 && v.d1.n ? gvBig(v.d1.vol) : (r.v1 > 0 ? gvBig(r.v1) : '—'));
  var sales24 = cs && cs.c1 != null ? nf(cs.c1, 0) : (v && v.d1 && v.d1.n ? nf(v.d1.n, 0) : (r.c1 != null ? nf(r.c1, 0) : '—'));
  var cells = [
    [t('minted'), num(c ? c.t0 : g.t0)], [t('crafted'), crafted],
    [t('ab_up'), num(c ? c.up : g.issued)], [t('current_supply'), num(c ? c.t : g.total)],
    [t('burned'), num(c ? c.burned : null)], [t('not_upgraded'), num(c ? c.notUp : null)],
    [t('floor'), gv(g.floor)], [t('gl_best_offer'), '—'],
    ['1D · ' + t('daily_change'), g.floor == null || g.change == null ? '—' : pill(g.change)],
    [t('gl_forsale'), cs && cs.listed != null ? nf(cs.listed, 0) : glForSale(g, GL.id === g.id && GL.items ? GL.items.length : null)],
    [t('vol24'), vol24], [t('gl_vol7'), cs && cs.v7 > 0 ? gvBig(cs.v7) : (v && v.d7 && v.d7.n ? gvBig(v.d7.vol) : '—')],
    [t('sales24'), sales24], [t('owners'), cs && cs.owners != null ? nf(cs.owners, 0) : '—']
  ];
  return '<div class="vgrid gst-grid">' + cells.map(function (x) {
    return '<div class="vc"><small>' + x[0] + '</small><b>' + x[1] + '</b></div>';
  }).join('') + '</div>';
}
/* وسم وقت كل رقم في الإحصائيات (v147): الفلور حي/لقطة بوقته، الحجم من
   colstats بوقت مصدره أو لقطة opps بوقتها، والمبيعات المسجلة بأحدث عملية
   فيها — مفيش رقم من غير وقته ومفيش لقطة لابسة لبس الحي */
function gstAsOfTxt(g) {
  if (!diagOn()) return '';
  var parts = [];
  var fl = floorAsOfTxt(g); if (fl) parts.push(fl);
  if (CS.data && CS.data.at) parts.push(volAtTxt(CS.data.at));
  else {
    var ex = S.cache.extraData, at = payloadAtMs2(ex && (ex.opps || ex.top));
    if (at) parts.push(t('vol_snap_at').replace('{t}', floorTimeTxt(at)) + (volStaleAt(at) ? ' · ' + t('snap_old') : ''));
  }
  // وقت Crafted المعروض في الجريد (الأحدث) ووقت الـsupply نفسه
  var seed = Gifts.supplySeed(g), c = supplyCalc(g, seed);
  if (seed > 0) {
    var pick = craftedFor(g, c ? c.t : g.total, c ? c.up : g.issued);
    if (pick) parts.push(t('crafted') + ' · ' + supplyAsofTxt(pick.u));
  }
  var supU = supplyCurU(g);
  if (supU > 0) parts.push(t('hub_supply') + ' · ' + supplyAsofTxt(supU));
  var latest = 0;
  (GST.rows || []).forEach(function (x) { var ms = tsMs(x && x[0]); if (ms && ms > latest && ms <= Date.now() + 300000) latest = ms; });
  if (latest) parts.push(t('tape_snap_at').replace('{t}', floorTimeTxt(latest)));
  if ((GST.rows || []).length >= 800) parts.push(t('rec_partial'));
  return parts.join(' · ');
}
function paintGstatsBody(g) {
  var box = $('#gstbody'); if (!box) return;
  var asOf = gstAsOfTxt(g);
  box.innerHTML = gstGridHtml(g) +
    (asOf ? '<div class="note" style="text-align:center">' + asOf + '</div>' : '') +
    gstChartHtml(GST.rows);
}
function vGstats(tok) {
  $('#view').innerHTML = loadingBox();
  getGifts().then(function (list) {
    if (tok !== S.tok) return;
    var g = list.find(function (x) { return x.id === S.view.id; }); if (!g) return back();
    if (GST.id !== g.id) GST = { id: g.id, mode: 'vol', rows: null, vol: null, busy: false, at: 0 };
    $('#view').innerHTML = glHead(g, 'hero_stats', 'gopen', 'hero_open') +
      supplyMountHtml(g) + '<div id="gstbody"></div>';
    supplyMount(g);
    paintGstatsBody(g);
    liveFloorNow(g).then(function (ok) { if (ok && GST.id === g.id && S.view && S.view.type === 'gstats') paintGstatsBody(g); });
    loadColStats().then(function () { if (GST.id === g.id && S.view && S.view.type === 'gstats') paintGstatsBody(g); });
    loadExtra().then(function () { if (GST.id === g.id && S.view && S.view.type === 'gstats') paintGstatsBody(g); }).catch(function () {});
    // المبيعات بتتجدد عند إعادة الفتح بعد 5 دقايق، مش بتفضل مكاشة طول الجلسة
    if ((!GST.rows || Date.now() - GST.at > 300000) && !GST.busy) {
      GST.busy = true;
      Gifts.salesRows(g, 'all').then(function (r) {
        GST.busy = false; if (GST.id !== g.id) return;
        GST.rows = r.rows || []; GST.vol = Gifts.volume(GST.rows); GST.at = Date.now();
        if (S.view && S.view.type === 'gstats') paintGstatsBody(g);
      }).catch(function () { GST.busy = false; if (!GST.rows) GST.rows = []; if (GST.id === g.id && S.view && S.view.type === 'gstats') paintGstatsBody(g); });
    }
  });
}
function paintGifts() {
  var g = S.g; gramLoad();
  var tabs = [['all', TIC_ALL, t('all_gifts')], ['hot', ICON.fireX, t('hot')], ['fav', ICON.heartS, t('favorites')], ['gain', ICON.upX, t('gainers')], ['loss', ICON.downX, t('losers')], ['deals', ICON.dealsX, t('deals')], ['top', ICON.topX, t('top_sales')], ['rank', ICON.rankX, t('rank_top')]];
  var L = S.cache.gifts, sumHtml;
  if (Gifts.hasSupply) {
    var mc = L.reduce(function (a, x) { return a + (x.floor != null && x.supply ? x.floor * x.supply : 0); }, 0);
    var fdv = L.reduce(function (a, x) { return a + (x.floor != null && x.maxSupply ? x.floor * x.maxSupply : 0); }, 0);
    var avgCh = mc ? L.reduce(function (a, x) { return a + (x.floor != null && x.supply ? x.change * x.floor * x.supply : 0); }, 0) / mc : 0;
    sumHtml = '<div class="sum"><div><small>' + t('market_cap') + '</small><b>' + gvBig(mc) + '</b>' + pill(avgCh) + '</div>' +
      '<div><small>' + t('fdv') + '</small><b>' + gvBig(fdv) + '</b>' + pill(avgCh) + '</div></div>';
  } else {
    // المصدر الحي مفيهوش supply، فمفيش Market Cap: بنعرض عدد الكوليكشنز ومتوسط التغير
    var priced = L.filter(function (x) { return x.floor != null; });
    var avg = priced.reduce(function (a, x) { return a + x.change; }, 0) / (priced.length || 1);
    sumHtml = '<div class="sum"><div><small>' + t('collections') + '</small><b>' + L.length + '</b></div>' +
      '<div><small>' + t('daily_change') + '</small>' + pill(avg) + '</div></div>';
  }
  var badge = Gifts.demo
    ? '<div class="demo">' + t('demo_note') + (Gifts.err ? ' — ' + esc(Gifts.err) : '') + ' <button data-act="gretry" style="color:var(--accent);font-weight:700">' + t('retry') + '</button></div>'
    : diagOn() ? '<div class="demo" id="gfbadge" style="color:var(--up);border-color:#22c55e55">● ' + (floorSnapAt() ? t('floor_snap_at').replace('{t}', floorTimeTxt(floorSnapAt())) : t('live')) + '</div>' : '';
  var special = g.tab === 'deals' || g.tab === 'top' || g.tab === 'rank';
  $('#view').innerHTML = welcomeHtml() +
    badge + gramHtml() + (special ? '' : '<div id="ghero">' + heroSkeletonHtml() + '</div>') +
    '<div class="tabs"><button data-act="gsrch" data-v="' + (g.tab === 'top' ? 'sales' : 'list') + '" style="color:var(--accent)">' + ICON.search + t('adv_search') + '</button><button data-act="arb" style="color:var(--accent)">📡 ' + t('arb_title') + '</button><button data-act="gems" style="color:var(--accent)">' + TIC_OPP + ' ' + t('gm_title') + '</button><button data-act="apr" style="color:var(--accent)">🧮 ' + t('ap_title') + '</button>' + tabs.map(function (x) { return '<button class="' + (g.tab === x[0] ? 'on' : '') + '" data-act="gtab" data-v="' + x[0] + '">' + x[1] + x[2] + '</button>'; }).join('') + '</div>' +
    (special ? '' : '<div class="bar"><label class="search">' + ICON.search + '<input id="q" value="' + esc(g.q) + '" placeholder="' + t('search_gifts') + '"></label>' +
    '<button class="ib" data-act="mcap" style="width:auto;padding:0 12px;font-weight:800;font-size:12px;letter-spacing:.3px">MCAP</button>' + '<button class="ib ' + (S.gs.sort !== 'floor_d' || S.gs.min !== '' || S.gs.max !== '' ? 'act' : '') + '" data-act="gsort">' + ICON.sort + '</button>' +
    '<button class="ib ' + (g.map ? 'act' : '') + '" data-act="gmap">' + (g.map ? ICON.list : ICON.grid) + '</button><button class="ib" data-act="bulletin" title="' + t('bul_title') + '">' + ICON.news + '</button></div>' + sumHtml + '<div id="mstat"></div>') + '<div id="glist"></div>';
  if (!special) { paintHero(); paintMStat($('#mstat')); }
  paintGiftList();
  // فرز المبيعات/الحجم من colstats أول ما يوصل (v157)، مش لقطة opps
  if (!special && (S.gs.sort === 'sales' || S.gs.sort === 'vol')) {
    loadColStats().then(function () {
      var ae = document.activeElement;
      if (S.tab === 'gifts' && !S.view && !(ae && ae.id === 'q')) withScrollKept(paintGiftList);
    }).catch(function () {});
  }
}


/* ---------- MCAP: القيمة السوقية لكل الهدايا (بيانات من الباك إند) ---------- */
var MC_TX = {
  en: { sub: 'Market Cap', top: 'Top contributors', now: 'just now', ago: '{n} min ago', cov: 'Based on {a} of {b} collections', none: 'No data yet', fill: 'The chart fills in as data is collected', since: 'Data since', fail: 'Could not load MCAP right now.', retry: 'Retry', loading: 'Loading…' },
  ar: { sub: 'القيمة السوقية', top: 'أعلى المساهمين', now: 'الآن', ago: 'من {n} دقيقة', cov: 'محسوبة من {a} من {b} مجموعة', none: 'مفيش بيانات لسه', fill: 'الشارت بيمتلي مع تجميع البيانات', since: 'البيانات من', fail: 'مقدرتش أحمّل MCAP دلوقتي.', retry: 'إعادة المحاولة', loading: 'جاري التحميل…' },
  ru: { sub: 'Рыночная капитализация', top: 'Главные вкладчики', now: 'только что', ago: '{n} мин назад', cov: 'Рассчитано по {a} из {b} коллекций', none: 'Данных пока нет', fill: 'График заполнится по мере сбора данных', since: 'Данные с', fail: 'Не удалось загрузить MCAP.', retry: 'Повторить', loading: 'Загрузка…' }
};
function mct(k) { return (MC_TX[S.lang] || MC_TX.en)[k] || MC_TX.en[k] || k; }
var MCS = { range: '7d', cur: null, data: null, at: 0, key: '', busy: false };
function mcStyle() {
  if (document.getElementById('mcstyle')) return;
  var st = document.createElement('style'); st.id = 'mcstyle';
  st.textContent = '.mcp{display:flex;flex-direction:column;gap:12px}.mch{display:flex;align-items:center;gap:12px;flex-wrap:wrap}' +
    '.mcav{display:flex;flex:none}.mcav img{width:40px;height:40px;border-radius:50%;object-fit:cover;background:var(--card2);border:2px solid var(--card);margin-inline-start:-12px}.mcav img:first-child{margin-inline-start:0}' +
    '.mct{min-width:0}.mct b{font-size:20px;display:block;line-height:1.1}.mct small{color:var(--muted);font-size:12px}' +
    '.mcv{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mcv .big{font-size:22px;font-weight:800;display:inline-flex;align-items:center;gap:6px}.mcv .gem{width:20px;height:20px}' +
    '.mcago{margin-inline-start:auto;font-size:12px;color:var(--muted);background:var(--card2);padding:6px 10px;border-radius:999px;white-space:nowrap}' +
    '.mcbox{background:var(--card2);border-radius:16px;padding:10px 10px 8px}.mcbar{display:flex;gap:8px;align-items:center;margin-bottom:6px}' +
    '.mcpl{padding:6px 12px;border-radius:999px;background:var(--card);font-weight:700;font-size:13px;color:var(--text)}.mcpl.on{background:var(--accent);color:#fff}' +
    '.mcrg{display:flex;gap:6px;justify-content:space-between;margin-top:8px}.mcrg button{flex:1;padding:8px 0;border-radius:999px;font-weight:700;font-size:13px;color:var(--muted);background:var(--card)}.mcrg button.on{background:var(--accent);color:#fff}' +
    '.mcsv{width:100%;height:auto;display:block;direction:ltr}.mcc{padding:10px 12px;border-radius:14px;background:var(--card2)}' +
    '.mcr{display:flex;align-items:center;gap:10px;padding:8px 0}.mcr img{width:38px;height:38px;border-radius:50%;object-fit:cover;background:var(--card);flex:none}' +
    '.mcr .nm{flex:1;min-width:0}.mcr .nm b{display:block;font-size:14px}.mcr .nm small{color:var(--muted);font-size:12px;display:inline-flex;align-items:center;gap:4px}.mcr .nm .gem{width:12px;height:12px}' +
    '.mcr .pc{font-weight:800;font-size:15px}.mcbar2{height:5px;border-radius:3px;background:var(--card);margin-top:5px;overflow:hidden}.mcbar2 i{display:block;height:100%;background:var(--accent);border-radius:3px}' +
    '.mcnote{font-size:11px;color:var(--muted);text-align:center}' +
    '.mcwrap{position:relative}.mcwm{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:8px;font-weight:800;font-size:26px;color:var(--text);opacity:.13;pointer-events:none;white-space:nowrap;direction:ltr}.mcwm .brandlogo{height:42px;width:auto}' +
    '.mcdl{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:var(--card2);color:var(--accent)}.mcdl svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}';
  document.head.appendChild(st);
}
function mcRanges(d) {
  var all = ['24h', '3d', '7d', '1m', '3m', '6m'], r = d && d.ranges, out = [];
  if (Array.isArray(r)) r.forEach(function (x) {
    var id = typeof x === 'string' ? x : x && (x.range || x.id || x.key || x.r);
    if (typeof x === 'object' && x && (x.available === false || x.ok === false)) return;
    id = String(id || '').toLowerCase(); if (all.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
  });
  return out.length ? out : ['24h', '3d', '7d', '1m'];
}
function mcShort(n, usd) {
  n = +n || 0; var a = Math.abs(n), v;
  if (a >= 1e9) v = (n / 1e9).toFixed(2) + 'B'; else if (a >= 1e6) v = (n / 1e6).toFixed(a >= 1e8 ? 0 : 2) + 'M'; else if (a >= 1e3) v = (n / 1e3).toFixed(1) + 'K'; else v = n.toFixed(2);
  return v;
}
function mcChart(d, up) {
  var pts = (d.series || []).filter(function (p) { return p && p.length >= 2 && isFinite(+p[0]) && isFinite(+p[1]); });
  if (pts.length < 2) return '<div class="empty" style="padding:30px 10px"><p>' + mct('fill') + '</p>' + (diagOn() && d.availableFrom ? '<p class="note">' + mct('since') + ': ' + esc(String(d.availableFrom).slice(0, 10)) + '</p>' : '') + '</div>';
  var W = 620, H = 270, pl = 8, pr = 64, pt = 14, pb = 26, xs = pts.map(function (p) { return +p[0]; }), ys = pts.map(function (p) { return +p[1]; });
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), pad = (y1 - y0) * 0.08 || y1 * 0.02 || 1; y0 -= pad; y1 += pad;
  var X = function (v) { return pl + (v - x0) / ((x1 - x0) || 1) * (W - pl - pr); }, Y = function (v) { return pt + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - pt - pb); };
  var col = up ? '#22c55e' : '#ef4444', line = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(+p[0]).toFixed(1) + ' ' + Y(+p[1]).toFixed(1); }).join(' ');
  var area = line + ' L' + X(x1).toFixed(1) + ' ' + (H - pb) + ' L' + X(x0).toFixed(1) + ' ' + (H - pb) + ' Z', g = '', i;
  for (i = 0; i < 5; i++) { var yv = y0 + (y1 - y0) * i / 4, yy = Y(yv); g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="rgba(255,255,255,.07)"/><text x="' + (W - pr + 6) + '" y="' + (yy + 4).toFixed(1) + '" fill="#8b93a1" font-size="12">' + mcShort(yv) + '</text>'; }
  var span = x1 - x0, hrs = span < 3 * 864e5;
  for (i = 0; i < 4; i++) { var tv = x0 + span * i / 3, dt = new Date(tv), lb = hrs ? ('0' + dt.getHours()).slice(-2) + ':' + ('0' + dt.getMinutes()).slice(-2) : dt.getDate() + '/' + (dt.getMonth() + 1); g += '<text x="' + Math.min(W - pr - 14, Math.max(pl + 4, X(tv))).toFixed(1) + '" y="' + (H - 7) + '" fill="#8b93a1" font-size="12" text-anchor="' + (i === 0 ? 'start' : i === 3 ? 'end' : 'middle') + '">' + lb + '</text>'; }
  var ly = Y(ys[ys.length - 1]), lx = X(x1), tag = mcShort(ys[ys.length - 1]);
  return '<svg class="mcsv" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet"><defs><linearGradient id="mcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".32"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>' + g +
    '<path d="' + area + '" fill="url(#mcg)"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="' + col + '" stroke-dasharray="3 4" opacity=".7"/><circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4.5" fill="#fff" stroke="' + col + '" stroke-width="2"/>' +
    '<rect x="' + (W - pr + 2) + '" y="' + (ly - 11).toFixed(1) + '" width="' + (pr - 4) + '" height="22" rx="6" fill="' + col + '"/><text x="' + (W - pr + 2 + (pr - 4) / 2) + '" y="' + (ly + 4).toFixed(1) + '" fill="#fff" font-size="12" font-weight="700" text-anchor="middle">' + tag + '</text></svg>';
}
function mcHtml() {
  var d = MCS.data, usd = MCS.cur === 'usd', money = function (n, big) { return (usd ? '$' : GEM) + (big ? nf(n, 2) : mcShort(n)); };
  var head = '<div class="mch"><div class="mcav">';
  var av = (d && d.avatars || []).slice(0, 3);
  av.forEach(function (n) { var g = giftByName(n) || { name: n }; head += gImg(g, null, ''); });
  head += '</div><div class="mct"><b>MCAP</b><small>' + mct('sub') + '</small></div>';
  if (d && d.ok) {
    var mins = d.updatedAt ? Math.max(0, Math.round((Date.now() - new Date(d.updatedAt).getTime()) / 60000)) : null, up = (+d.changePct || 0) >= 0;
    head += '<button class="mcdl" data-act="mcdl" aria-label="' + esc(t('save_img')) + '" style="margin-inline-start:auto">' + ICON.dl + '</button>' + (diagOn() && mins != null ? '<span class="mcago" style="margin-inline-start:0">' + (mins < 1 ? mct('now') : mct('ago').replace('{n}', mins)) + '</span>' : '') + '<div class="mcv" style="flex-basis:100%"><span class="big">' + (usd ? '$' + nf(d.total, 2) : GEM + nf(d.total, 2)) + '</span>' + pill(d.changePct) + '</div>';
  }
  head += '</div>';
  var rg = mcRanges(d), cb = '<div class="mcbar"><button class="mcpl ' + (usd ? '' : 'on') + '" data-act="mccur" data-v="gram">GRAM</button><button class="mcpl ' + (usd ? 'on' : '') + '" data-act="mccur" data-v="usd">USD</button></div>';
  var body;
  if (MCS.busy && !d) body = '<div class="loading">' + mct('loading') + '</div>';
  else if (!d || !d.ok) body = '<div class="empty"><p>' + mct('fail') + '</p><button class="btn" data-act="mcretry">' + mct('retry') + '</button></div>';
  else {
    var up2 = (+d.changePct || 0) >= 0;
    var hasSer = (d.series || []).filter(function (p) { return p && p.length >= 2 && isFinite(+p[0]) && isFinite(+p[1]); }).length >= 2;
    body = '<div class="mcbox">' + cb + '<div class="mcwrap">' + mcChart(d, up2) + (hasSer ? '<div class="mcwm">' + LOGO + '@' + esc(CONFIG.BRAND) + '</div>' : '') + '</div></div><div class="mcrg">' + rg.map(function (r) { return '<button class="' + (MCS.range === r ? 'on' : '') + '" data-act="mcrange" data-v="' + r + '">' + r.toUpperCase() + '</button>'; }).join('') + '</div>';
    var top = (d.top || []).slice(0, 5), mx = Math.max.apply(null, top.map(function (x) { return +x.pct || 0; }).concat([0.01]));
    if (top.length) body += '<div class="lbl" style="margin-top:6px">' + mct('top') + '</div><div class="mcc">' + top.map(function (x) {
      var g = giftByName(x.name) || giftByName(x.slug) || { name: x.name };
      return '<div class="mcr">' + gImg(g, null, '') + '<div class="nm"><b>' + esc(x.name) + '</b><small>' + (usd ? '$' : GEM) + mcShort(x.mcap) + '</small><div class="mcbar2"><i style="width:' + Math.max(3, (+x.pct || 0) / mx * 100).toFixed(0) + '%"></i></div></div><span class="pc">' + (+x.pct || 0).toFixed(2) + '%</span></div>';
    }).join('') + '</div>';
    // تغطية MCAP: تشخيص دايمًا، وللمستخدم بس لو أقل من 80%
    // (ساعتها الإجمالي مش نهائي ولازم يبان ناقص، قاعدة v145)
    if (d.counted != null && d.skipped != null && (diagOn() || (+d.counted) / Math.max(1, (+d.counted) + (+d.skipped)) < 0.8)) body += '<div class="mcnote">' + mct('cov').replace('{a}', d.counted).replace('{b}', (+d.counted) + (+d.skipped)) + '</div>';
  }
  return '<div class="mcp">' + head + body + '</div>';
}
function mcLoad(force) {
  mcStyle();
  if (!MCS.cur) MCS.cur = S.cur === 'gem' ? 'gram' : 'usd';
  var key = MCS.range + '|' + MCS.cur;
  if (!force && MCS.data && MCS.key === key && Date.now() - MCS.at < 60000) { modal(mcHtml()); return; }
  MCS.busy = true; modal(mcHtml());
  apiPost('/api/mcap', { range: MCS.range, cur: MCS.cur }).then(function (r) {
    MCS.busy = false; MCS.data = r; MCS.key = key; MCS.at = Date.now();
    if (r && r.ok) { var rg = mcRanges(r); if (rg.indexOf(MCS.range) < 0) { MCS.range = rg[Math.min(2, rg.length - 1)]; } }
    var m = $('#modal'); if (m && !m.classList.contains('hidden') && m.querySelector('.mcp')) modal(mcHtml());
  });
}

function mcDl() { // تحميل صفحة MCAP كاملة كصورة (نفس الشارت + علامة @ARBTON + أعلى المساهمين)
  var d = MCS.data; if (!d || !d.ok) return;
  modal('<div class="loading">' + t('generating') + '</div>');
  var usd = MCS.cur === 'usd', top = (d.top || []).slice(0, 5), av = (d.avatars || []).slice(0, 3);
  function imgOf(name) { var g = giftByName(name); if (!g) return Promise.resolve(null); var u = []; try { u = Gifts.exportImgs(g) || []; } catch (e) {} return loadImgTry(u, 7000); }
  Promise.all(av.map(imgOf).concat(top.map(function (x) { return imgOf(x.name); }))).then(function (imgs) {
    var avI = imgs.slice(0, av.length), topI = imgs.slice(av.length);
    var W = 1080, pad = 48, th = S.theme, light = th === 'light', gold = th === 'gold';
    var hdrH = 250, chH = 600, rgH = 110, topH = top.length ? 90 + top.length * 118 : 0, noteH = 70, ftH = 100, H = hdrH + chH + rgH + topH + noteH + ftH;
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, H);
    if (gold) { gr.addColorStop(0, '#1d1404'); gr.addColorStop(1, '#3a2806'); } else if (light) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#e9edf5'); } else { gr.addColorStop(0, '#0b0b0d'); gr.addColorStop(1, '#161a26'); }
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    var fg = light ? '#111' : '#fff', mu = light ? '#666' : (gold ? '#c9a95a' : '#9aa0aa'), acc = gold ? '#f5b301' : '#3b82f6', card = light ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.07)';
    var up = (+d.changePct || 0) >= 0, col = up ? '#22c55e' : '#ef4444';
    function gemAt(x, y, sz) { if (GEMIMG.complete && GEMIMG.naturalWidth) { c.save(); c.beginPath(); c.arc(x + sz / 2, y, sz / 2, 0, 6.2832); c.clip(); c.drawImage(GEMIMG, x, y - sz / 2, sz, sz); c.restore(); } else { c.fillStyle = acc; c.beginPath(); c.arc(x + sz / 2, y, sz / 2, 0, 6.2832); c.fill(); } }
    function circ(im, x, y, sz, ring, letter) { c.save(); c.beginPath(); c.arc(x + sz / 2, y + sz / 2, sz / 2, 0, 6.2832); c.clip(); if (im) c.drawImage(im, x, y, sz, sz); else { c.fillStyle = 'rgba(128,128,128,.35)'; c.fillRect(x, y, sz, sz); c.fillStyle = fg; c.font = '800 ' + sz * 0.45 + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(letter || '?').charAt(0).toUpperCase(), x + sz / 2, y + sz / 2 + 2); } c.restore(); if (ring) { c.lineWidth = 5; c.strokeStyle = ring; c.beginPath(); c.arc(x + sz / 2, y + sz / 2, sz / 2, 0, 6.2832); c.stroke(); } }
    // رأس الصفحة
    c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = acc; c.font = '800 40px ' + FONT; drawBrand(c, pad, 54, 40);
    c.textAlign = 'right'; c.fillStyle = mu; c.font = '600 28px ' + FONT; c.fillText(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), W - pad, 54);
    var y0 = 100, ax = pad;
    av.forEach(function (n, i) { circ(avI[i], ax + i * 62, y0, 96, light ? '#fff' : '#161a26', n); });
    var tx = ax + (av.length ? (av.length - 1) * 62 + 96 + 24 : 0);
    c.textAlign = 'left'; c.fillStyle = fg; c.font = '800 54px ' + FONT; c.fillText('MCAP', tx, y0 + 34);
    c.fillStyle = mu; c.font = '600 30px ' + FONT; c.fillText(mct('sub'), tx, y0 + 78);
    var vy = y0 + 150, vtxt = nf(d.total, 2);
    c.font = '800 70px ' + FONT; c.fillStyle = fg;
    if (usd) { c.fillText('$' + vtxt, pad, vy); var vw = c.measureText('$' + vtxt).width; } else { gemAt(pad, vy, 62); c.fillText(vtxt, pad + 76, vy); var vw = 76 + c.measureText(vtxt).width; }
    var ptx = (up ? '+' : '') + (+d.changePct || 0).toFixed(2) + '%'; c.font = '800 34px ' + FONT; var pw = c.measureText(ptx).width + 40;
    c.fillStyle = col; rr(c, pad + vw + 24, vy - 30, pw, 60, 30); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(ptx, pad + vw + 24 + pw / 2, vy + 2);
    // الشارت
    var cx0 = pad, cy0 = hdrH, cw = W - pad * 2, chh = chH - 30;
    c.fillStyle = card; rr(c, cx0, cy0, cw, chh, 36); c.fill();
    var pts = (d.series || []).filter(function (p) { return p && p.length >= 2 && isFinite(+p[0]) && isFinite(+p[1]); });
    var pl = cx0 + 26, pr = cx0 + cw - 150, pt = cy0 + 36, pb = cy0 + chh - 56;
    if (pts.length < 2) { c.textAlign = 'center'; c.fillStyle = mu; c.font = '600 32px ' + FONT; c.fillText(mct('fill'), cx0 + cw / 2, cy0 + chh / 2); }
    else {
      var xs = pts.map(function (p) { return +p[0]; }), ys = pts.map(function (p) { return +p[1]; }), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0v = Math.min.apply(null, ys), y1v = Math.max.apply(null, ys), pd = (y1v - y0v) * 0.08 || y1v * 0.02 || 1; y0v -= pd; y1v += pd;
      var X = function (v) { return pl + (v - x0) / ((x1 - x0) || 1) * (pr - pl); }, Y = function (v) { return pt + (1 - (v - y0v) / ((y1v - y0v) || 1)) * (pb - pt); }, i;
      c.font = '600 24px ' + FONT; c.textBaseline = 'middle';
      for (i = 0; i < 5; i++) { var yv = y0v + (y1v - y0v) * i / 4, yy = Y(yv); c.strokeStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.08)'; c.lineWidth = 2; c.beginPath(); c.moveTo(pl, yy); c.lineTo(pr, yy); c.stroke(); c.textAlign = 'left'; c.fillStyle = mu; c.fillText(mcShort(yv), pr + 14, yy); }
      var span = x1 - x0, hrs = span < 3 * 864e5; c.textBaseline = 'alphabetic';
      for (i = 0; i < 4; i++) { var tv = x0 + span * i / 3, dt = new Date(tv), lb = hrs ? ('0' + dt.getHours()).slice(-2) + ':' + ('0' + dt.getMinutes()).slice(-2) : dt.getDate() + '/' + (dt.getMonth() + 1); c.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center'; c.fillStyle = mu; c.fillText(lb, i === 0 ? pl : i === 3 ? pr : X(tv), cy0 + chh - 20); }
      var fl = c.createLinearGradient(0, pt, 0, pb); fl.addColorStop(0, up ? 'rgba(34,197,94,.34)' : 'rgba(239,68,68,.34)'); fl.addColorStop(1, 'rgba(0,0,0,0)');
      c.beginPath(); pts.forEach(function (p, k) { var px = X(+p[0]), py = Y(+p[1]); if (k) c.lineTo(px, py); else c.moveTo(px, py); }); c.lineTo(X(x1), pb); c.lineTo(X(x0), pb); c.closePath(); c.fillStyle = fl; c.fill();
      c.beginPath(); pts.forEach(function (p, k) { var px = X(+p[0]), py = Y(+p[1]); if (k) c.lineTo(px, py); else c.moveTo(px, py); }); c.strokeStyle = col; c.lineWidth = 6; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
      var ly = Y(ys[ys.length - 1]), lx = X(x1);
      c.setLineDash([8, 10]); c.lineWidth = 2; c.globalAlpha = .7; c.beginPath(); c.moveTo(pl, ly); c.lineTo(pr, ly); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(lx, ly, 10, 0, 6.2832); c.fill(); c.lineWidth = 5; c.strokeStyle = col; c.stroke();
      var tag = mcShort(ys[ys.length - 1]); c.font = '800 24px ' + FONT; c.fillStyle = col; rr(c, pr + 8, ly - 22, 128, 44, 12); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(tag, pr + 72, ly + 1);
      // علامة ARBTON في منتصف الشارت (نفس باقي الشارتات)
      c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = light ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.16)'; c.font = '800 70px ' + FONT;
      var bw = 70 * 1.684 + c.measureText('@' + CONFIG.BRAND).width; drawBrand(c, pl + (pr - pl - bw) / 2, pt + (pb - pt) / 2, 70, 0.18); c.restore();
    }
    // أزرار الفترة (المختارة بس مظللة)
    var ry = hdrH + chH + 30, rg = mcRanges(d), bwid = (W - pad * 2 - (rg.length - 1) * 12) / rg.length;
    rg.forEach(function (r, k) { var on = MCS.range === r; c.fillStyle = on ? '#f5b301' : card; rr(c, pad + k * (bwid + 12), ry, bwid, 70, 35); c.fill(); c.fillStyle = on ? '#111' : mu; c.font = '800 30px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(r.toUpperCase(), pad + k * (bwid + 12) + bwid / 2, ry + 36); });
    // أعلى المساهمين
    var yy2 = hdrH + chH + rgH;
    if (top.length) {
      c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#f5b301'; c.font = '700 30px ' + FONT; c.fillText(mct('top'), pad, yy2 + 30);
      var by = yy2 + 70, mx = Math.max.apply(null, top.map(function (x) { return +x.pct || 0; }).concat([0.01]));
      c.fillStyle = card; rr(c, pad, by - 10, W - pad * 2, top.length * 118 + 8, 30); c.fill();
      top.forEach(function (x, k) {
        var ry2 = by + k * 118 + 10; circ(topI[k], pad + 24, ry2 + 4, 84, null, x.name);
        c.textAlign = 'left'; c.fillStyle = fg; c.font = '800 32px ' + FONT; c.textBaseline = 'middle'; c.fillText(fitText(c, x.name, 460), pad + 128, ry2 + 20);
        var mt = mcShort(x.mcap); c.fillStyle = mu; c.font = '600 26px ' + FONT;
        if (usd) c.fillText('$' + mt, pad + 128, ry2 + 56); else { gemAt(pad + 128, ry2 + 57, 24); c.fillText(mt, pad + 128 + 32, ry2 + 56); }
        var bx = pad + 128, bwm = W - pad * 2 - 128 - 170; c.fillStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.1)'; rr(c, bx, ry2 + 76, bwm, 10, 5); c.fill();
        c.fillStyle = '#f5b301'; rr(c, bx, ry2 + 76, Math.max(14, bwm * (+x.pct || 0) / mx), 10, 5); c.fill();
        c.textAlign = 'right'; c.fillStyle = fg; c.font = '800 36px ' + FONT; c.fillText((+x.pct || 0).toFixed(2) + '%', W - pad - 24, ry2 + 40);
      });
    }
    if (d.counted != null && d.skipped != null && (diagOn() || (+d.counted) / Math.max(1, (+d.counted) + (+d.skipped)) < 0.8)) { c.textAlign = 'center'; c.fillStyle = mu; c.font = '600 24px ' + FONT; c.fillText(mct('cov').replace('{a}', d.counted).replace('{b}', (+d.counted) + (+d.skipped)), W / 2, H - ftH - 14); }
    c.textAlign = 'center'; c.fillStyle = mu; c.font = '600 28px ' + FONT; c.fillText('t.me/' + CONFIG.BOT_USERNAME, W / 2, H - 46);
    showImage(cv, CONFIG.BRAND + '-mcap.png');
  });
}


/* ---------- فرص Black الجاهزة من السيرفر (kind:"ready") + تنبيهات الخاص ---------- */
var BK_TX = {
  en: { title: 'Black gifts', all: 'All', good: 'Good price', num: 'Special number', rare: 'Rare model', below: 'Below floor', more: 'Show more', alert: 'Alerts', cov: '{a}/{b} collections scanned', ago: '{n}s ago', agem: '{n} min ago', cf: 'combo floor', none: 'No Black gifts right now — the scan is still running.', fail: 'Could not load Black gifts.', retry: 'Retry', r_special_number: 'Special number', r_rare_model: 'Rare model', r_symbol_match: 'Matching symbol', r_below_floor: 'Below floor', r_at_floor: 'At floor', buy: 'Buy', abt: 'Black gift alerts', abd: 'Get a private message from the bot when a Black gift opportunity appears.', aon: 'Alerts on', mode: 'Which gifts', m_all: 'All Black opportunities', m_special: 'Special number or rare model', m_below: 'Below floor only', amax: 'Max price (GRAM, optional)', save: 'Save', saved: 'Saved', afail: 'Alerts are not available yet.', ab: 'Open the bot chat once and press Start, or the bot cannot message you.' },
  ar: { title: 'هدايا Black', all: 'الكل', good: 'سعر كويس', num: 'رقم مميز', rare: 'موديل نادر', below: 'تحت الفلور', more: 'عرض المزيد', alert: 'تنبيهات', cov: 'تم فحص {a}/{b} مجموعة', ago: 'من {n} ثانية', agem: 'من {n} دقيقة', cf: 'فلور الموديل+Black', none: 'مفيش هدايا Black دلوقتي — الفحص لسه شغال.', fail: 'مقدرتش أحمّل هدايا Black.', retry: 'إعادة المحاولة', r_special_number: 'رقم مميز', r_rare_model: 'موديل نادر', r_symbol_match: 'سيمبول مطابق', r_below_floor: 'تحت الفلور', r_at_floor: 'بسعر الفلور', buy: 'شراء', abt: 'تنبيهات هدايا Black', abd: 'يجيلك إشعار من البوت في الخاص لما تظهر فرصة هدية Black.', aon: 'التنبيهات شغالة', mode: 'أنهي هدايا', m_all: 'كل فرص Black', m_special: 'الرقم المميز أو الموديل النادر', m_below: 'اللي تحت الفلور بس', amax: 'أقصى سعر (GRAM، اختياري)', save: 'حفظ', saved: 'اتحفظ', afail: 'التنبيهات مش متاحة لسه.', ab: 'افتح شات البوت مرة واضغط Start، وإلا البوت مش هيقدر يبعتلك.' },
  ru: { title: 'Black подарки', all: 'Все', good: 'Хорошая цена', num: 'Особый номер', rare: 'Редкая модель', below: 'Ниже флора', more: 'Показать ещё', alert: 'Уведомления', cov: 'Проверено {a}/{b} коллекций', ago: '{n} с назад', agem: '{n} мин назад', cf: 'флор модель+Black', none: 'Black подарков пока нет — сканирование идёт.', fail: 'Не удалось загрузить Black.', retry: 'Повторить', r_special_number: 'Особый номер', r_rare_model: 'Редкая модель', r_symbol_match: 'Совпадает символ', r_below_floor: 'Ниже флора', r_at_floor: 'По флору', buy: 'Купить', abt: 'Уведомления о Black', abd: 'Бот пришлёт личное сообщение, когда появится Black-возможность.', aon: 'Уведомления включены', mode: 'Какие подарки', m_all: 'Все Black', m_special: 'Особый номер или редкая модель', m_below: 'Только ниже флора', amax: 'Макс. цена (GRAM, необязательно)', save: 'Сохранить', saved: 'Сохранено', afail: 'Уведомления пока недоступны.', ab: 'Откройте чат с ботом и нажмите Start, иначе бот не сможет вам написать.' }
};
function bkt(k) { return (BK_TX[S.lang] || BK_TX.en)[k] || BK_TX.en[k] || k; }
var BK = { items: [], cov: null, at: 0, busy: false, err: false, f: 'all', lim: 20, al: { on: false, mode: 'all', maxPrice: '' } };
function bkStyle() {
  if (document.getElementById('bkstyle')) return;
  var st = document.createElement('style'); st.id = 'bkstyle';
  st.textContent = '.bkh{display:flex;align-items:center;gap:8px;margin:12px 0 6px;flex-wrap:wrap}.bkh b{font-size:17px;flex:1;display:inline-flex;align-items:center;gap:8px}.bkh b i{width:14px;height:14px;border-radius:50%;background:#000;border:2px solid #666;display:inline-block}' +
    '.bkal{padding:7px 12px;border-radius:999px;font-weight:700;font-size:13px;background:var(--card2);color:var(--accent)}.bkal.on{background:var(--accent);color:#fff}.bkcv{font-size:11px;color:var(--muted);width:100%}' +
    '.bkc .rc{margin-inline-end:4px}.bkc .bkb{margin-top:4px;align-self:flex-start;padding:5px 10px;border-radius:999px;background:var(--accent);color:#fff;font-weight:700;font-size:12px}' +
    '.bkm{display:flex;flex-direction:column;gap:8px;margin:10px 0}.bkm button{padding:12px;border-radius:12px;background:var(--card2);text-align:start;font-weight:600;border:2px solid transparent}.bkm button.on{border-color:var(--accent)}' +
    '.bki{width:100%;padding:12px;border-radius:12px;background:var(--card2);color:var(--text);border:1px solid var(--line);font-size:15px}';
  document.head.appendChild(st);
}
function bkReasons(x) {
  var m = { special_number: 'r_special_number', num: 'r_special_number', rare_model: 'r_rare_model', rar: 'r_rare_model', symbol_match: 'r_symbol_match', below_floor: 'r_below_floor', at_floor: 'r_at_floor' }, out = [];
  (x.reasons || []).forEach(function (r) { var k = m[r]; if (k && out.indexOf(k) < 0) out.push(k); });
  if (x.under && out.indexOf('r_below_floor') < 0) out.push('r_below_floor');
  return out;
}
function bkGood(x) { return x.comboGap != null && x.comboGap <= 15; }
function bkList() {
  var f = BK.f;
  return BK.items.filter(function (x) {
    if (f === 'good') return bkGood(x);
    if (f === 'num') return (x.reasons || []).indexOf('special_number') >= 0 || (x.reasons || []).indexOf('num') >= 0;
    if (f === 'rare') return (x.reasons || []).indexOf('rare_model') >= 0 || (x.reasons || []).indexOf('rar') >= 0;
    if (f === 'below') return x.under || (x.reasons || []).indexOf('below_floor') >= 0 || (x.comboGap != null && x.comboGap < 0);
    return true;
  }).sort(function (a, b) { return (a.comboGap == null ? 1e9 : a.comboGap) - (b.comboGap == null ? 1e9 : b.comboGap) || (b.score || 0) - (a.score || 0); });
}
function bkHtml() {
  var h = '<div class="bkh"><b><i></i>' + bkt('title') + '</b><button class="bkal ' + (BK.al.on ? 'on' : '') + '" data-act="bkalert">🔔 ' + bkt('alert') + '</button>';
  if (diagOn() && BK.cov && BK.cov.total) { var ag = +BK.cov.ageSec || 0; h += '<span class="bkcv">' + bkt('cov').replace('{a}', BK.cov.scanned).replace('{b}', BK.cov.total) + (ag ? ' · ' + (ag >= 90 ? bkt('agem').replace('{n}', Math.round(ag / 60)) : bkt('ago').replace('{n}', Math.round(ag))) : '') + '</span>'; }
  h += '</div>';
  if (BK.busy && !BK.items.length) return h + '<div class="loading">' + t('loading') + '</div>';
  if (BK.err && !BK.items.length) return h + '<div class="empty"><p>' + bkt('fail') + '</p><button class="btn" data-act="bkretry">' + bkt('retry') + '</button></div>';
  var fl = [['all', 'all'], ['good', 'good'], ['num', 'num'], ['rare', 'rare'], ['below', 'below']], cnt = function (k) { var o = BK.f; BK.f = k; var n = bkList().length; BK.f = o; return n; };
  h += '<div class="chips">' + fl.map(function (c) { return '<button class="chip2 ' + (BK.f === c[0] ? 'on' : '') + '" data-act="bkf" data-v="' + c[0] + '">' + bkt(c[1]) + ' <b>' + cnt(c[0]) + '</b></button>'; }).join('') + '</div>';
  var L = bkList(), all = L.length; L = L.slice(0, BK.lim);
  if (!L.length) return h + '<div class="empty">' + bkt('none') + '</div>';
  h += '<div class="gmg">' + L.map(function (x) {
    var i = BK.items.indexOf(x), dsc = x.comboGap != null ? -x.comboGap : null, rs = bkReasons(x);
    return '<div class="gmc bkc" data-act="bkopen" data-v="' + i + '">' + gsTile(x.collection, x.model, x.backdrop, 'pf') + '<div class="gmi"><b>' + esc(x.collection) + ' #' + esc(x.number) + '</b><small>' + esc([x.model, x.backdrop, x.symbol].filter(Boolean).join(' · ')) + '</small>' +
      '<div class="gmp">' + gv(x.price) + (dsc != null ? ' <span class="pill ' + (dsc >= 0 ? 'up' : 'down') + '">' + (dsc >= 0 ? '−' : '+') + nf(Math.abs(dsc), Math.abs(dsc) >= 100 ? 0 : 1) + '%</span>' : '') + '</div>' +
      '<small>' + mkTag(x.market, mkName(x.market)) + (x.comboFloor ? ' · ' + bkt('cf') + ' ' + gv(x.comboFloor) : '') + '</small><div>' + rs.map(function (k) { return '<span class="rc">' + bkt(k) + '</span>'; }).join('') + '</div>' +
      (x.buy ? '<button class="bkb" data-act="bkbuy" data-v="' + i + '">' + bkt('buy') + '</button>' : '') + '</div></div>';
  }).join('') + '</div>';
  if (all > L.length) h += '<div class="pacts" style="justify-content:center"><button class="chip on" data-act="bkmore">' + bkt('more') + ' (' + (all - L.length) + ')</button></div>';
  return h;
}
function bkMount() {
  bkStyle();
  var v = $('#view'); if (!v) return;
  var box = $('#bkbox');
  if (!box) { box = document.createElement('div'); box.id = 'bkbox'; var hd = v.querySelector('.dhead'); if (hd && hd.nextSibling) v.insertBefore(box, hd.nextSibling); else v.insertBefore(box, v.firstChild); }
  box.innerHTML = bkHtml();
  if (!BK.busy && Date.now() - BK.at > 60000) bkLoad(false);
}
function bkLoad(force) {
  if (BK.busy) return; BK.busy = true; BK.err = false;
  apiPost('/api/gs', { kind: 'ready' }).then(function (r) {
    BK.busy = false; BK.at = Date.now();
    var d = r && (r.data || r);
    if (r && r.ok !== false && d && Array.isArray(d.items)) {
      BK.items = d.items.filter(function (x) { return x && (x.category === 'black' || String(x.backdrop || '').toLowerCase() === 'black'); });
      BK.cov = d.coverage || r.coverage || (d.scannedCollections != null ? { scanned: d.scannedCollections, total: d.totalCollections, ageSec: d.updatedAt ? Math.round((Date.now() - d.updatedAt) / 1000) : 0 } : null);
    } else if (!BK.items.length) BK.err = true;
    var box = $('#bkbox'); if (box && S.view && S.view.type === 'gem') box.innerHTML = bkHtml();
  });
}
function bkAlertSheet() {
  var a = BK.al;
  modal('<h3>🔔 ' + bkt('abt') + '</h3><p class="note">' + bkt('abd') + '</p>' +
    '<button class="chip ' + (a.on ? 'on' : '') + '" data-act="bkon">' + bkt('aon') + ': ' + (a.on ? 'ON' : 'OFF') + '</button>' +
    '<div class="lbl" style="margin-top:12px">' + bkt('mode') + '</div><div class="bkm">' + [['all', 'm_all'], ['special', 'm_special'], ['below', 'm_below']].map(function (m) { return '<button class="' + (a.mode === m[0] ? 'on' : '') + '" data-act="bkmode" data-v="' + m[0] + '">' + bkt(m[1]) + '</button>'; }).join('') + '</div>' +
    '<div class="lbl">' + bkt('amax') + '</div><input id="bkmax" class="bki" type="number" inputmode="decimal" min="0" value="' + esc(a.maxPrice || '') + '"><p class="note">' + bkt('ab') + '</p><button class="btn" data-act="bksave">' + bkt('save') + '</button>');
}


/* ---------- خريطة التصفيات (Liquidations) في الكريبتو — بيانات من /api/liq ---------- */
var LQ_TX = {
  en: { title: 'Liquidations', total: 'Total liquidated', cnt: 'Liquidations', longs: 'Longs', shorts: 'Shorts', hm: 'Liquidation Heatmap', assets: 'Assets', ex: 'Exchanges', exa: 'Exchange › Asset', part: 'Partial data: collecting since {t} ({c}% of the window)', src: 'Sources: {s}', fail: 'Could not load liquidations.', retry: 'Retry', loading: 'Loading…', none: 'No data yet', oth: 'Others' },
  ar: { title: 'التصفيات', total: 'إجمالي التصفيات', cnt: 'عدد التصفيات', longs: 'لونج', shorts: 'شورت', hm: 'خريطة التصفيات', assets: 'العملات', ex: 'البورصات', exa: 'بورصة › عملة', part: 'بيانات جزئية: بنجمع من {t} ({c}% من الفترة)', src: 'المصادر: {s}', fail: 'مقدرتش أحمّل التصفيات.', retry: 'إعادة المحاولة', loading: 'جاري التحميل…', none: 'مفيش بيانات لسه', oth: 'أخرى' },
  ru: { title: 'Ликвидации', total: 'Всего ликвидировано', cnt: 'Ликвидаций', longs: 'Лонги', shorts: 'Шорты', hm: 'Карта ликвидаций', assets: 'Активы', ex: 'Биржи', exa: 'Биржа › Актив', part: 'Неполные данные: сбор с {t} ({c}% периода)', src: 'Источники: {s}', fail: 'Не удалось загрузить ликвидации.', retry: 'Повторить', loading: 'Загрузка…', none: 'Данных пока нет', oth: 'Прочие' }
};
function lqt(k) { return (LQ_TX[S.lang] || LQ_TX.en)[k] || LQ_TX.en[k] || k; }
var LQ = { w: '12h', view: 'assets', data: null, busy: false, err: false, timer: null };
function lqStyle() {
  if (document.getElementById('lqstyle')) return;
  var st = document.createElement('style'); st.id = 'lqstyle';
  st.textContent = '.lqp{display:flex;flex-direction:column;gap:10px}.lqt{display:flex;justify-content:space-between;align-items:flex-end;gap:10px}.lqt small{color:var(--muted);font-size:12px;display:block}.lqt b{font-size:30px;line-height:1.1;font-weight:800}.lqt .r{text-align:end}.lqt .r b{font-size:20px}' +
    '.lqw{display:flex;gap:6px}.lqw button,.lqv button{flex:1;padding:8px 0;border-radius:999px;background:var(--card2);color:var(--muted);font-weight:700;font-size:13px}.lqw button.on,.lqv button.on{background:var(--accent);color:#fff}' +
    '.lqb{height:10px;border-radius:6px;overflow:hidden;display:flex;background:var(--card2)}.lqb i{display:block;height:100%}.lqls{display:flex;justify-content:space-between;font-size:13px;gap:8px}.lqls span b{font-weight:800}' +
    '.lqtm{position:relative;width:100%;height:420px;border-radius:12px;overflow:hidden;background:var(--card2);direction:ltr}.lqc{position:absolute;box-sizing:border-box;border:1.5px solid var(--card);border-radius:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-align:center;overflow:hidden;padding:2px;line-height:1.15}' +
    '.lqc img{width:34%;max-width:56px;min-width:14px;aspect-ratio:1;border-radius:50%;object-fit:cover;background:#fff2}.lqc b{font-weight:800;font-size:14px}.lqc span{font-size:12px;opacity:.9}.lqc small{font-size:10px;opacity:.75}' +
    '.lqn{font-size:11px;color:var(--muted);text-align:center}';
  document.head.appendChild(st);
}
function lqMoney(n) { n = +n || 0; var a = Math.abs(n); return '$' + (a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n.toFixed(0)); }
function lqSquarify(items, W, H) {
  var out = [], list = items.filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; }), tot = list.reduce(function (s, x) { return s + x.v; }, 0);
  if (!tot) return out;
  var area = W * H; list.forEach(function (x) { x.a = x.v / tot * area; });
  var x0 = 0, y0 = 0, w = W, h = H, row = [], i = 0;
  function worst(r, side) { var s = r.reduce(function (p, c) { return p + c.a; }, 0), mx = Math.max.apply(null, r.map(function (c) { return c.a; })), mn = Math.min.apply(null, r.map(function (c) { return c.a; })); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); }
  function layout(r) {
    var s = r.reduce(function (p, c) { return p + c.a; }, 0), side = Math.min(w, h), k;
    if (w >= h) { var cw = s / h, yy = y0; r.forEach(function (c) { var ch = c.a / cw; out.push({ it: c, x: x0, y: yy, w: cw, h: ch }); yy += ch; }); x0 += cw; w -= cw; }
    else { var rh = s / w, xx = x0; r.forEach(function (c) { var cw2 = c.a / rh; out.push({ it: c, x: xx, y: y0, w: cw2, h: rh }); xx += cw2; }); y0 += rh; h -= rh; }
  }
  while (i < list.length) {
    var c = list[i], side = Math.min(w, h);
    if (!row.length || worst(row.concat([c]), side) <= worst(row, side)) { row.push(c); i++; } else { layout(row); row = []; }
  }
  if (row.length) layout(row);
  return out;
}
function lqIcon(sym) {
  var l = (S.cache.coins || []), s = String(sym || '').toLowerCase(), i;
  for (i = 0; i < l.length; i++) if (String(l[i].symbol).toLowerCase() === s) return l[i].image || '';
  return '';
}
function lqItems(d) {
  var v = LQ.view, o = [];
  if (v === 'exchanges') (d.exchangesList || []).forEach(function (x) { o.push({ k: x.name, l: String(x.name).toUpperCase(), v: +x.total, lo: +x.longs, sh: +x.shorts }); });
  else if (v === 'exa') (d.byExchangeAsset || []).forEach(function (x) { o.push({ k: x.symbol, l: x.symbol, s: x.exchange, v: +x.total, lo: +x.longs, sh: +x.shorts, ic: 1 }); });
  else (d.assets || []).forEach(function (x) { o.push({ k: x.symbol, l: x.symbol === 'Others' ? lqt('oth') : x.symbol, v: +x.total, lo: +x.longs, sh: +x.shorts, ic: x.symbol !== 'Others' }); });
  return o;
}
function lqTree(d) {
  var W = 360, H = 420, items = lqItems(d), rects = lqSquarify(items, W, H);
  if (!rects.length) return '<div class="empty" style="padding:30px 0"><p>' + lqt('none') + '</p></div>';
  return '<div class="lqtm">' + rects.map(function (r) {
    var x = r.it, tot = (x.lo + x.sh) || 1, lp = x.lo / tot, red = lp >= 0.5, k = Math.abs(lp - 0.5) * 2, bg = red ? 'rgba(' + Math.round(170 - k * 20) + ',' + Math.round(80 - k * 20) + ',80,1)' : 'rgba(' + Math.round(70 - k * 20) + ',' + Math.round(150 + k * 20) + ',110,1)';
    var big = r.w > 64 && r.h > 58, mid = r.w > 36 && r.h > 30, ic = x.ic ? lqIcon(x.k) : '';
    return '<div class="lqc" style="left:' + (r.x / W * 100).toFixed(2) + '%;top:' + (r.y / H * 100).toFixed(2) + '%;width:' + (r.w / W * 100).toFixed(2) + '%;height:' + (r.h / H * 100).toFixed(2) + '%;background:' + bg + '">' +
      (big && ic ? '<img src="' + esc(ic) + '" alt="">' : '') + (mid ? '<b>' + esc(x.l) + '</b>' : '') + (big ? '<span>' + lqMoney(x.v) + '</span>' : '') + (big && x.s ? '<small>' + esc(x.s) + '</small>' : '') + '</div>';
  }).join('') + '</div>';
}
function lqHtml() {
  var d = LQ.data, w = ['1h', '4h', '12h', '24h'];
  var head = '<h3 style="margin:0">' + lqt('title') + '</h3><div class="lqw">' + w.map(function (x) { return '<button class="' + (LQ.w === x ? 'on' : '') + '" data-act="lqw" data-v="' + x + '">' + x.toUpperCase() + '</button>'; }).join('') + '</div>';
  if (!d) return '<div class="lqp">' + head + (LQ.err ? '<div class="empty"><p>' + lqt('fail') + '</p><button class="btn" data-act="lqretry">' + lqt('retry') + '</button></div>' : '<div class="loading">' + lqt('loading') + '</div>') + '</div>';
  var tot = (+d.longs || 0) + (+d.shorts || 0) || 1, lp = (+d.longs || 0) / tot * 100, sp = 100 - lp;
  var h = '<div class="lqp">' + head + '<div class="lqt"><div><small>' + lqt('total') + ' (' + LQ.w + ')</small><b>' + lqMoney(d.total) + '</b></div><div class="r"><small>' + lqt('cnt') + '</small><b>' + nf(d.count || 0, 0) + '</b></div></div>' +
    '<div class="lqb"><i style="width:' + lp.toFixed(1) + '%;background:#d9534f"></i><i style="width:' + sp.toFixed(1) + '%;background:#3fb27f"></i></div>' +
    '<div class="lqls"><span style="color:#d9534f">' + lqt('longs') + ' <b>' + lqMoney(d.longs) + '</b> ' + lp.toFixed(0) + '%</span><span style="color:#3fb27f">' + sp.toFixed(0) + '% <b>' + lqMoney(d.shorts) + '</b> ' + lqt('shorts') + '</span></div>' +
    '<div class="lbl" style="margin:4px 0 0">' + lqt('hm') + '</div><div class="lqv" style="display:flex;gap:6px">' + [['assets', 'assets'], ['exchanges', 'ex'], ['exa', 'exa']].map(function (v) { return '<button class="' + (LQ.view === v[0] ? 'on' : '') + '" data-act="lqv" data-v="' + v[0] + '">' + lqt(v[1]) + '</button>'; }).join('') + '</div>' + lqTree(d);
  if (diagOn() && d.partial) { var cv = Math.round((+d.coverage || 0) * 100), at = d.availableFrom ? new Date(d.availableFrom) : null; h += '<div class="lqn">' + lqt('part').replace('{t}', at ? ('0' + at.getHours()).slice(-2) + ':' + ('0' + at.getMinutes()).slice(-2) : '—').replace('{c}', cv) + '</div>'; }
  if (d.exchanges && d.exchanges.length) h += '<div class="lqn">' + lqt('src').replace('{s}', d.exchanges.map(function (e) { return String(e).charAt(0).toUpperCase() + String(e).slice(1); }).join(' · ')) + '</div>';
  return h + '</div>';
}
function lqLoad(show) {
  lqStyle(); if (show) { LQ.data = LQ.data || null; modal(lqHtml()); }
  if (LQ.busy) return; LQ.busy = true; LQ.err = false;
  var w = LQ.w;
  apiPost('/api/liq', { window: w }).then(function (r) {
    if (w !== LQ.w) return;
    LQ.busy = false;
    if (r && r.ok) { LQ.data = r; } else if (!LQ.data) LQ.err = true;
    var m = $('#modal'); if (m && !m.classList.contains('hidden') && m.querySelector('.lqp')) modal(lqHtml());
  });
  clearInterval(LQ.timer);
  LQ.timer = setInterval(function () { var m = $('#modal'); if (!m || m.classList.contains('hidden') || !m.querySelector('.lqp')) { clearInterval(LQ.timer); LQ.timer = null; return; } lqLoad(false); }, 20000);
}

/* ---------- فرص داخل التطبيق + تقييم هدية ---------- */
var GM_FAM_SKIP = { dark: 1, light: 1, gray: 1, '': 1 }, GM_COLOR_MIN = 88;
// تطابق لون النموذج مع الباجراوند (v2): Lab — الدرجة (hue) أولًا، وبعدها التشبّع والإضاءة. null = مفيش بيانات كفاية (مش بنخمّن)
function gmColorMatch(mc, ck, model, bk) {
  var m = mc && mc.ml && mc.ml[ck] && mc.ml[ck][model], b = mc && mc.bl && mc.bl[bk]; if (!m || m.length < 4 || !b || b.length < 6) return null;
  var ch = function (a1, b1) { return Math.sqrt(a1 * a1 + b1 * b1); }, hu = function (a1, b1) { return (Math.atan2(b1, a1) * 180 / Math.PI + 360) % 360; };
  var cm = ch(m[1], m[2]), cc = ch(b[1], b[2]), ce = ch(b[4], b[5]), cb = Math.max(cc, ce), CMIN = 15;
  if (m[3] < 35) return 0; // مفيش لون سائد واضح في النموذج
  if (cm >= CMIN && cb >= CMIN) {
    var hb = cc >= ce ? hu(b[1], b[2]) : hu(b[4], b[5]), d = Math.abs(hu(m[1], m[2]) - hb); if (d > 180) d = 360 - d;
    return Math.max(0, Math.round(100 - d / 3 - Math.min(8, Math.abs(cm - cb) / 5) - Math.max(0, (55 - m[3]) / 5)));
  }
  if (cm < CMIN && cb < CMIN) { var dl = Math.abs(m[0] - (b[0] + b[3]) / 2); return Math.max(0, Math.round(100 - dl * 0.8)); } // أحادي (أسود/أبيض/رمادي) مع باجراوند أحادي
  return 0; // واحد ملوّن والتاني لأ
}
function gmNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function gmNumPat(n) {
  var s = String(n == null ? '' : n).replace(/\D/g, ''); if (s.length < 2) return null;
  if (/^(\d)\1+$/.test(s)) return 'same';
  if (s.length === 4 && /^(\d)\1(\d)\2$/.test(s)) return 'aabb';
  if (s.length === 4 && (/^(\d)\1\1\d$/.test(s) || /^\d(\d)\1\1$/.test(s))) return 'aaab';
  if (s.length >= 3) { var up = 1, dn = 1; for (var i = 1; i < s.length; i++) { if (+s[i] !== +s[i - 1] + 1) up = 0; if (+s[i] !== +s[i - 1] - 1) dn = 0; } if (up || dn) return 'seq'; }
  if (s.length >= 4 && s === s.split('').reverse().join('')) return 'pal';
  return null;
}
function gmMedian(a) { a = a.filter(function (x) { return x > 0; }).sort(function (x, y) { return x - y; }); if (!a.length) return 0; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
var GM = { pk: false, ctot: 0, stop: 0, items: [], busy: false, f: 'all', done: 0, total: 0, jd: 0, jt: 0, at: 0, auto: 0, seen: {}, pos: {}, tot: {}, round: {}, batch: 0, lim: 60, last: null, rid: 0, mode: '' };
(function () { try { var s = document.createElement('style'); s.textContent = '.pacts .chip{transition:transform .08s,filter .08s}.pacts .chip:active:not([disabled]){transform:scale(.94);filter:brightness(1.35)}.pacts .chip[disabled]{opacity:.45}.pacts .chip.gmrun[disabled]{opacity:1;animation:gmpulse 1s ease-in-out infinite}@keyframes gmpulse{50%{filter:brightness(1.5)}}'; document.head.appendChild(s); } catch (e) {} })();
function gmColors() {
  if (S.cache.mcol) return Promise.resolve(S.cache.mcol);
  var ok = function (j) { return j && j.ml && j.bl; }, empty = { b: {}, m: {} };
  // اللقطة المحلية ممكن تبقى بالشكل القديم (من غير ml/bl): لو كده نجيب النسخة الحالية مباشرة بدل ما نثبّت القديمة طول الجلسة
  return Gifts.json('mcolor.json').then(function (j) { return ok(j) ? j : Gifts.jsonFresh('mcolor.json').then(function (f) { return ok(f) ? f : (j || f || empty); }); })
    .catch(function () { return Gifts.jsonFresh('mcolor.json').catch(function () { return empty; }).then(function (f) { return f || empty; }); })
    .then(function (j) { if (ok(j)) S.cache.mcol = j; return j || empty; });
}
function gmPool(fns, n, onDone) { var i = 0; function w() { if (i >= fns.length || GM.stop) return Promise.resolve(); var f = fns[i++]; return f().catch(function () { return {}; }).then(function (r) { if (onDone) onDone(); return r; }).then(function (r) { return w().then(function (rest) { return [r].concat(rest); }); }); } var ws = []; for (var k = 0; k < n; k++) ws.push(w()); return Promise.all(ws).then(function (z) { return [].concat.apply([], z); }); }
function gmChunk(a, n) { var o = []; for (var i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }
var GM_BATCH = 20, GM_QMAX = 80000;
function gmDay() { return new Date().toISOString().slice(0, 10); }
function gmQ(n) { var o = store.get('gm_q', null); if (!o || o.d !== gmDay()) o = { d: gmDay(), n: 0 }; o.n += n || 0; store.set('gm_q', o); return o.n; }
function gmQuota() { var o = store.get('gm_q', null); return o && o.d === gmDay() ? o.n : 0; }
// أرقام الأنماط (متكررة/متسلسلة/متناظرة) نبحث عنها بالرقم مباشرة في كل الأسواق
function gmPatNums() {
  var o = {}, add = function (n) { n = String(n); if (n.length < 2 || n[0] === '0') return; if (gmNumPat(n)) o[n] = 1; }, d, L, a, b;
  for (d = 1; d <= 9; d++) for (L = 2; L <= 6; L++) add(new Array(L + 1).join(d));
  for (a = 1; a <= 9; a++) for (b = 0; b <= 9; b++) { add('' + a + a + b + b); add('' + a + a + a + b); add('' + a + b + b + b); add('' + a + b + b + a); }
  var sq = '0123456789'; for (L = 3; L <= 6; L++) for (var s0 = 0; s0 + L <= 10; s0++) { var up = sq.substr(s0, L); add(up); add(up.split('').reverse().join('')); }
  return Object.keys(o).sort(function (x, y) { return x.length - y.length || x - y; });
}
// from/cnt: شريحة النماذج اللي هتتفحص (فحص على مراحل). light: مجموعات أكبر لفحص أسرع (أعلى 8)
function gmScanCol(g, from, cnt, light, short) {
  var q = function (b) { b.kind = 'search'; b.collection = g.name; b.symbols = []; if (b.number == null) b.number = ''; var run = function (att) { gmQ(1); return apiPost('/api/gs', b, true).then(function (r) { if (r && r.error === 'paused' && att < 3) return new Promise(function (y) { setTimeout(y, Math.max(1000, GSB.until - Date.now() + 500)); }).then(function () { return run(att + 1); }); var d = r && r.ok && r.data ? r.data : null, ks = d ? Object.keys(d) : [], all = !d || (ks.length && ks.every(function (k) { return d[k] == null; })); if (all && att < 2) return new Promise(function (y) { setTimeout(y, 1500); }).then(function () { return run(att + 1); }); return d || {}; }).catch(function () { return {}; }); }; return function () { return run(0); }; };
  return Promise.all([Gifts.models(g.id).catch(function () { return []; }), Gifts.salesRows(g, 'all').catch(function () { return { rows: [] }; }), gmColors()]).then(function (r) {
    var ms = r[0] || [], sales = (r[1] && r[1].rows) || [], mcol = r[2], mf = {}, rar = {};
    ms.forEach(function (m) { if (m.floor > 0) mf[m.name] = m.floor; rar[m.name] = m.tier ? ({ L: 0.5, E: 0.5, U: 0.5 }[m.tier] != null ? 0.5 : null) : (m.rarity > 0 ? m.rarity / 10 : null); });
    var names = ms.map(function (m) { return m.name; }).filter(Boolean);
    var rareNames = names.filter(function (n) { return rar[n] != null && rar[n] >= 0.1 && rar[n] <= 1; }).slice(0, 10);
    var isBlack = function (b) { return /^black$/i.test(String(b || '').trim()); }, bsm = {}, ball = [];
    sales.forEach(function (x) { if (isBlack(x[5]) && x[1] > 0) { (bsm[x[4]] = bsm[x[4]] || []).push(x[1]); ball.push(x[1]); } });
    var bref = function (m) { var a = (bsm[m] || []).slice(0, 5); return a.length >= 2 ? gmMedian(a) : (ball.length >= 3 ? gmMedian(ball.slice(0, 15)) : 0); };
    var nums = short ? [] : gmPatNums(), inNums = from >= names.length, slice = inNums ? [] : names.slice(from, from + cnt), nsl = inNums ? nums.slice(from - names.length, from - names.length + 60) : [], jobs = [];
    if ((!names.length || short) && from === 0) jobs.push(q({ models: [], backdrops: [] }));
    nsl.forEach(function (n) { jobs.push(q({ models: [], backdrops: [], number: n })); });
    if (!short) slice.forEach(function (n) { jobs.push(q({ models: [n], backdrops: [] })); });
    gmChunk(slice, short ? 10 : (light ? 5 : 3)).forEach(function (grp) { jobs.push(q({ models: grp, backdrops: ['Black'] })); });
    if (from === 0) { jobs.push(q({ models: [], backdrops: ['Black'] })); if (rareNames.length) jobs.push(q({ models: rareNames, backdrops: [] })); }
    GM.jt += jobs.length;
    return gmPool(jobs, light ? 2 : 3, function () { GM.jd++; if (GM.jd % 6 === 0 && S.view && S.view.type === 'gem') gmProg(); }).then(function (L) {
      var seen = {}, out = [], cf = g.floor || 0;
      L.forEach(function (d) { Object.keys(d || {}).forEach(function (mk) { (d[mk] || []).forEach(function (x) {
        var price = +x[5]; if (!(price > 0) || seen[x[0]] || GM.seen[x[0]]) return; seen[x[0]] = 1;
        var model = x[2], bd = x[3], num = String(x[0] || '').split('-').pop(), R = [], ref = 0, m0 = mf[model], rp = rar[model];
        if (m0 > 0 && price < m0 - 0.0005) { R.push('under'); ref = m0; }
        var isRare = rp != null && rp >= 0.1 && rp <= 1; if (isRare && ((m0 > 0 && price <= m0 * 1.10) || (!(m0 > 0) && cf > 0 && price <= cf * 1.10))) { R.push('rare'); if (!ref && m0 > 0) ref = m0; }
        var np = gmNumPat(num); if (np) R.push('num');
        var ck = gmNorm(g.name), bk2 = String(bd || '').toLowerCase(), fm = mcol.m && mcol.m[ck] && mcol.m[ck][model], cs = gmColorMatch(mcol, ck, model, bk2);
        if (cs != null && cs >= GM_COLOR_MIN) R.push('color');
        if (isBlack(bd)) { var br = bref(model), lim = m0 > 0 ? m0 * 1.10 : (cf > 0 ? cf * 1.10 : 0); if ((br > 0 && price < br * 0.9) || (lim > 0 && price <= lim && (!(br > 0) || price <= br))) { R.push('black'); if (br > 0 && (!ref || br > ref)) ref = br; } }
        if (!R.length) return;
        if (!(ref > 0) && m0 > 0) ref = m0;
        GM.seen[x[0]] = 1;
        out.push({ g: g, slug: x[0], num: num, model: model, bd: bd, sym: x[4], price: price, mk: mk, link: x[6] || '', R: R, np: np, disc: ref > 0 ? (ref - price) / ref * 100 : 0, ref: ref, fam: fm, cs: cs, b: GM.batch });
      }); }); });
      return { out: out, total: names.length + nums.length, next: from + slice.length + nsl.length };
    });
  });
}
function gmProg() { var e = $('#gm_prog'); if (e) e.textContent = t('gm_scanning') + ' ' + Math.min(GM.jd, GM.jt) + '/' + GM.jt + (($('#gm_c') || {}).value === '__all__' ? ' · ' + (GM.ctot || 0) + '/' + (S.cache.gifts || []).length + ' ' + t('gm_gifts') : ''); }
// فحص مرحلة واحدة (أو كل المراحل لو all) لهدية واحدة — النتايج بتتراكم ومفيش تكرار
function gmNext(name, all) {
  if (GM.busy) return; var g = giftByName(name); if (!g) return;
  var rid = ++GM.rid; GM.mode = all ? 'all' : 'next'; GM.stop = 0; GM.busy = true; GM.jd = 0; GM.jt = 0; GM.done = 0; GM.total = 1; paintGem();
  var step = function () {
    GM.batch++; var from = GM.pos[g.name] || 0;
    return gmScanCol(g, from, GM_BATCH, false).then(function (o) {
      if (rid !== GM.rid || GM.stop) return;
      GM.items = GM.items.concat(o.out); GM.pos[g.name] = o.next >= o.total ? 0 : o.next; GM.tot[g.name] = o.total; GM.round[g.name] = o.next >= o.total ? (GM.round[g.name] || 0) + 1 : (GM.round[g.name] || 0);
      GM.last = { n: o.out.length, wrap: o.next >= o.total };
      if (S.view && S.view.type === 'gem') paintGem();
      if (all && o.next < o.total && rid === GM.rid && !GM.stop) return step();
    });
  };
  step().catch(function () {}).then(function () { if (rid !== GM.rid) return; GM.busy = false; GM.at = Date.now(); if (S.view && S.view.type === 'gem') paintGem(); });
}
// كل الهدايا: كل ضغطة = دفعة لكل هدية (أو تكمل لحد ما تخلص الكل لو loop). مفيش تكرار
function gmAllCols(loop) {
  if (GM.busy) return; var rid = ++GM.rid; GM.mode = loop ? 'all' : 'next'; GM.busy = true; GM.stop = 0; GM.jd = 0; GM.jt = 0; GM.ctot = 0;
  var cols = (S.cache.gifts || []).slice(), r0 = {}; cols.forEach(function (g) { r0[g.name] = GM.round[g.name] || 0; });
  var left = function () { return cols.filter(function (g) { return (GM.round[g.name] || 0) === r0[g.name]; }); };
  var rnd = function () {
    var todo = left(); if (!todo.length || GM.stop || gmQuota() >= GM_QMAX) return Promise.resolve();
    GM.batch++; var i = 0;
    var w = function () {
      if (i >= todo.length || GM.stop || gmQuota() >= GM_QMAX) return Promise.resolve(); var g = todo[i++], from = GM.pos[g.name] || 0;
      return gmScanCol(g, from, 40, true, true).then(function (o) {
        if (rid !== GM.rid || GM.stop) return;
        GM.items = GM.items.concat(o.out); GM.pos[g.name] = o.next >= o.total ? 0 : o.next; GM.tot[g.name] = o.total; if (o.next >= o.total) GM.round[g.name] = (GM.round[g.name] || 0) + 1;
        GM.ctot = cols.length - left().length; if (S.view && S.view.type === 'gem') gmProg();
      }).catch(function () {}).then(w);
    };
    return Promise.all([w(), w()]).then(function () { if (S.view && S.view.type === 'gem') paintGem(); if (loop && !GM.stop) return rnd(); });
  };
  paintGem(); rnd().catch(function () {}).then(function () { if (rid !== GM.rid) return; GM.busy = false; GM.at = Date.now(); GM.last = { n: GM.items.filter(function (x) { return x.b === GM.batch; }).length, wrap: false }; if (S.view && S.view.type === 'gem') paintGem(); });
}
// أعلى 8 بالمبيعات: فحص خفيف لأول دفعة من كل هدية
function gmRun(names) {
  if (GM.busy) return; var rid = ++GM.rid; GM.mode = 'top'; GM.stop = 0; GM.busy = true; GM.items = []; GM.seen = {}; GM.done = 0; GM.total = names.length; GM.jd = 0; GM.jt = 0; GM.at = 0; GM.batch++; paintGem();
  var i = 0, next = function () {
    if (i >= names.length || GM.stop || rid !== GM.rid) return Promise.resolve();
    var g = giftByName(names[i++]); if (!g) { GM.done++; return next(); }
    return gmScanCol(g, 0, 60, true).then(function (o) { if (rid !== GM.rid || GM.stop) return; GM.items = GM.items.concat(o.out); GM.pos[g.name] = o.next >= o.total ? 0 : o.next; GM.tot[g.name] = o.total; }).catch(function () {}).then(function () { GM.done++; return next(); });
  };
  Promise.all([next(), next()]).then(function () { if (rid !== GM.rid) return; GM.busy = false; GM.at = Date.now(); if (S.view && S.view.type === 'gem') paintGem(); });
}
function vGem(tok) { $('#view').innerHTML = loadingBox(); getGifts().then(function () { loadExtra().catch(function () {}).then(function () { if (tok !== S.tok) return; paintGem(); var last = store.get('gm_last', ''); if (!GM.auto && !GM.busy && !GM.items.length && last && last !== '__all__' && giftByName(last)) { GM.auto = 1; gmNext(last, false); } }); }); }
function gmStack() {
  var nm = ['Plush Pepe', 'Hoarse Horse', 'Heart Locket'], h = '';
  nm.forEach(function (n, i) { var g = giftByName(n); if (g) h += '<span class="gk" style="z-index:' + (9 - i) + '">' + gImg(g, null, 'gsk') + '</span>'; if (i === 0) h += '<span class="gk" style="z-index:8"><img class="gsk" src="bg/ic_allgifts.png" alt=""></span>'; });
  return '<span class="gstack">' + h + '</span>';
}
function gmPickBtn(v) {
  var g = v !== '__all__' ? giftByName(v) : null;
  return '<button class="gmpick" data-act="gmpick">' + (g ? gImg(g, null, 'lg sq') : gmStack()) + '<b>' + (g ? esc(g.name) : t('gm_allg')) + '</b><span>▾</span></button>';
}
function gmPickList(gs, v) {
  return '<div class="gmlist"><input id="gm_q" placeholder="' + t('search') + '"><div class="gmo' + (v === '__all__' ? ' on' : '') + '" data-act="gmsel" data-v="__all__" data-q="all">' + gmStack() + '<b>' + t('gm_allg') + '</b></div>' +
    gs.map(function (g) { return '<div class="gmo' + (v === g.name ? ' on' : '') + '" data-act="gmsel" data-v="' + esc(g.name) + '" data-q="' + esc(g.name.toLowerCase()) + '">' + gImg(g, null, 'lg sq') + '<b>' + esc(g.name) + '</b></div>'; }).join('') + '</div>';
}
function paintGem() {
  var gs = (S.cache.gifts || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); }), keep = ($('#gm_c') || {}).value || store.get('gm_last', '') || '__all__';
  var fl = [['all', 'f_all'], ['under', 'r_under'], ['rare', 'r_rare'], ['num', 'r_num'], ['color', 'r_color'], ['black', 'r_black']];
  var curN = keep === '__all__' ? ' ' + (S.cache.gifts || []).filter(function (g) { return GM.round[g.name]; }).length + '/' + (S.cache.gifts || []).length : keep && GM.tot[keep] ? ' ' + (GM.pos[keep] || GM.tot[keep]) + '/' + GM.tot[keep] : '', allL = GM.items.filter(function (x) { return GM.f === 'all' || x.R.indexOf(GM.f) >= 0; }).length;
  var cnt = function (k) { return GM.items.filter(function (x) { return k === 'all' || x.R.indexOf(k) >= 0; }).length; };
  var L = GM.items.filter(function (x) { return GM.f === 'all' || x.R.indexOf(GM.f) >= 0; }).sort(function (a, b) { return (b.b || 0) - (a.b || 0) || (GM.f === 'all' ? (b.R.length - a.R.length || b.disc - a.disc || a.price - b.price) : (b.disc - a.disc || a.price - b.price)); }).slice(0, GM.lim);
  var RT = { under: 'r_under', rare: 'r_rare', num: 'r_num', color: 'r_color', black: 'r_black' };
  var cards = L.map(function (x) {
    var chips = x.R.map(function (k) { return '<span class="rc">' + t(RT[k]) + (k === 'color' && x.cs != null ? ' ' + x.cs + '/100' : '') + '</span>'; }).join('');
    return '<div class="gmc" data-act="gsact" data-v="' + esc(x.slug) + '" data-mk="' + esc(x.mk || '') + '" data-link="' + esc(x.link || '') + '" data-col="' + esc(x.g.name) + '" data-model="' + esc(x.model || '') + '" data-bdn="' + esc(x.bd || '') + '" data-price="' + esc(String(x.price)) + '">' + gsTile(x.g.name, x.model, x.bd, 'pf') + '<div class="gmi"><b>' + esc(x.g.name) + ' #' + esc(x.num) + (x.b && x.b === GM.batch ? ' <span class="rc hot">NEW</span>' : '') + '</b><small>' + esc([x.model, x.bd].filter(Boolean).join(' · ')) + '</small>' +
      '<div class="gmp">' + GEM + nf(x.price, 2) + (x.ref > 0 ? ' <span class="pill ' + (x.disc >= 0 ? 'up' : 'down') + '">' + (x.disc >= 0 ? '−' : '+') + nf(Math.abs(x.disc), 1) + '%</span>' : '') + '</div><small>' + mkTag(x.mk, mkName(x.mk)) + (x.ref > 0 ? ' · ' + t('gm_ref') + ' ' + nf(x.ref, 2) + ' (' + (x.price <= x.ref ? '−' : '+') + nf(Math.abs(x.ref - x.price), 2) + ')' : '') + '</small>' + (x.R.length >= 2 ? '<div class="rc hot">🔥🔥 ' + t('gm_strong') + '</div>' : '') + '<div class="rcs">' + chips + '</div></div></div>';
  }).join('');
  $('#view').innerHTML = '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button><div class="dn" style="flex:1;text-align:center;margin-inline-end:36px"><span style="display:inline-flex;align-items:center;gap:6px">' + TIC_OPP + t('gm_title') + '</span></div></div><div class="note">' + t('gm_note') + '</div>' +
    '<div class="card" style="padding:12px"><input type="hidden" id="gm_c" value="' + esc(keep || '__all__') + '">' + gmPickBtn(keep || '__all__') + (GM.pk ? gmPickList(gs, keep || '__all__') : '') +
    '<div class="pacts" style="margin-top:8px">' + (GM.busy ? '<button class="chip on" data-act="gmstop">' + SIC.stop + ' ' + t('gm_stop') + '</button>' : '') + '<button class="chip on' + (GM.busy && GM.mode === 'next' ? ' gmrun' : '') + '" data-act="gmscan"' + (GM.busy ? ' disabled' : '') + '>' + SIC.next + ' ' + t('gm_next') + curN + '</button><button class="chip' + (GM.busy && GM.mode === 'all' ? ' on gmrun' : '') + '" data-act="gmall"' + (GM.busy ? ' disabled' : '') + '>' + SIC.layers + ' ' + t('gm_all') + '</button><button class="chip' + (GM.busy && GM.mode === 'top' ? ' on gmrun' : '') + '" data-act="gmtop"' + (GM.busy ? ' disabled' : '') + '>' + SIC.chart + ' ' + t('gm_top') + '</button></div>' +
    (GM.busy ? '<small id="gm_prog" style="color:var(--muted)">' + t('gm_scanning') + ' ' + Math.min(GM.jd, GM.jt) + '/' + GM.jt + '</small>' : (GM.at ? '<small style="color:var(--muted)">' + (diagOn() ? t('gm_live') + ' ' + agoTxt(GM.at) + ' · ' : '') + GM.items.length + (GM.last ? ' · ' + t('gm_new').replace('{n}', GM.last.n) + (GM.last.wrap ? ' · ' + t('gm_wrap') : '') : '') + '</small>' : '')) + '<small style="display:block;color:var(--muted);margin-top:4px">' + t('gm_quota') + ' ' + nf(gmQuota(), 0) + ' / ' + nf(GM_QMAX, 0) + '</small></div>' +
    '<div class="chips">' + fl.map(function (c) { return '<button class="chip2 ' + (GM.f === c[0] ? 'on' : '') + '" data-act="gmf" data-v="' + c[0] + '">' + t(c[1]) + ' <b>' + cnt(c[0]) + '</b></button>'; }).join('') + '</div>' +
    (L.length ? '<div class="gmg">' + cards + '</div>' + (allL > L.length ? '<div class="pacts" style="justify-content:center"><button class="chip on" data-act="gmmore">' + t('gm_more') + ' (' + (allL - L.length) + ')</button></div>' : '') : (GM.busy ? '' : '<div class="empty">' + t('gm_none') + '</div>'));
  bkMount(); applyBd(); bdColors().then(applyBd);
}
/* ---- تقييم هدية برابطها ---- */
/* v169: slug بيتحفظ عشان الخانة تتملى بيه (رابط عميق n_ أو إعادة
   محاولة)، وrid رقم تشغيل: نتيجة تشغيل قديم ما تكتبش فوق تشغيل أحدث. */
var AP = { busy: false, res: null, err: '', slug: '', rid: 0 };
function vApr(tok) {
  // v169: نرسم صفحة التقييم فورًا (بالـslug لو جاي من رابط عميق)
  // بدل تعليقها على getGifts؛ القائمة بتوصل في الخلفية وبنعيد
  // الرسم بس لو فيه حالة معروضة أو الخانة لسه فاضية، عشان ما
  // نمسحش كتابة المستخدم. فشل القائمة ما بيعلّقش الصفحة:
  // aprRun نفسه بيحسمه بخطأ صريح + زرار إعادة محاولة.
  paintApr();
  getGifts().then(function () {
    if (tok !== S.tok || !S.view || S.view.type !== 'apr') return;
    var el = $('#ap_link');
    if (AP.busy || AP.err || AP.res || !el || !el.value) paintApr();
  }).catch(function () {});
}
function aprMk(k) { return k === 'onchain' ? 'GetGems' : mkName(k); }
function aprMore(r) {
  var c = r.rec, h = '';
  if (c && c.fair > 0) {
    h += '<div class="lbl">🎯 ' + t('ap_rec') + '</div><div class="card" style="padding:12px;text-align:center">' +
      (c.best ? '<div style="font-size:13px;color:var(--muted)">' + t('ap_rec_where') + '</div><div style="font-size:19px;font-weight:800;margin:2px 0 8px">' + mkTag(c.best.k, aprMk(c.best.k)) + '</div>' : '') +
      '<div class="kv"><span>⚡ ' + t('ap_quick') + '</span><b>' + gv(c.quick) + '</b></div><div class="kv"><span>✅ ' + t('ap_fair') + '</span><b style="color:var(--accent)">' + gv(c.fair) + '</b></div><div class="kv"><span>⏳ ' + t('ap_patient') + '</span><b>' + gv(c.patient) + '</b></div>' +
      '<small style="color:var(--muted)">' + (c.best ? t('ap_why').replace('{n}', c.best.n).replace('{l}', c.best.l) + ' · ' : '') + (c.src === 'combo' ? t('ap_src_combo') : c.src === 'model' ? t('ap_src_model') : t('ap_src_none')) + '</small></div>';
    var ms = c.ms.filter(function (m) { return m.n || m.l; });
    if (ms.length) h += '<div class="lbl">' + t('ap_mkts') + '</div><div class="card" style="padding:6px 12px">' + ms.map(function (m) { return '<div class="kv"><span>' + mkTag(m.k, aprMk(m.k)) + ' <small>(' + m.n + ' ' + t('ap_sold') + ' · ' + m.l + ' ' + t('ap_listed_n') + ')</small></span><b>' + (m.med > 0 ? gv(m.med) : '—') + '</b></div>'; }).join('') + '</div>';
  }
  var sl = r.s10b || [], lvM = sl.some(function (o) { return o.lv === 2; }), lvC = sl.some(function (o) { return o.lv < 2; });
  h += '<div class="lbl">' + t('ap_sales_all') + '</div>' + (sl.length ? '<div class="card" style="padding:6px 12px">' + sl.map(function (o) { var x = o.x, k = aprNk(x[2]); return '<div class="kv" data-act="nft" data-v="' + esc(x[7]) + '"><span>' + mkTag(k, aprMk(k)) + ' <small>#' + esc(x[3]) + ' · ' + fmtDate(x[0]) + (o.lv === 2 ? ' · ' + esc(x[5] || '') : '') + (o.lv === 0 ? ' · ✔ ' + t('ap_same_gift') : '') + '</small></span><b>' + gv(x[1]) + '</b></div>'; }).join('') + '</div>' + (lvM && !lvC ? '<div class="note">' + t('ap_nobd_sales') + '</div>' : '') : '<div class="note">' + t('ap_nosales') + '</div>');
  return h;
}
function paintApr() {
  var r = AP.res, body = '';
  if (AP.busy) body = '<div class="empty">' + t('loading') + (AP.slug ? '<br><small style="color:var(--muted)">' + esc(AP.slug) + '</small>' : '') + '</div>';
  else if (AP.err) body = '<div class="empty">' + esc(AP.err) + (AP.slug ? '<div class="pacts" style="justify-content:center;margin-top:8px"><button class="chip on" data-act="aprgo">↻ ' + t('retry') + '</button></div>' : '') + '</div>';
  else if (r) {
    var rows = [[t('pw_floor'), r.cf], [t('pw_model'), r.mf], [t('pw_combo'), r.cmb], [t('ap_lastsales') + ' (' + t('pw_combo') + ')', r.cs, r.csn], [t('ap_lastsales') + ' (' + t('pw_model') + ')', r.ms, r.msn]];
    body = '<div class="card" style="padding:14px;text-align:center">' + '<div style="width:112px;margin:0 auto">' + gsTile(r.g.name, r.model, r.bd, 'pf', true) + '</div><div style="font-size:18px;font-weight:800;margin-top:8px">' + esc(r.g.name) + ' #' + esc(r.num) + '</div><small style="color:var(--muted)">' + esc([r.model, r.bd, r.sym].filter(Boolean).join(' · ')) + '</small>' +
      '<div style="margin-top:10px;font-size:13px;color:var(--muted)">' + t('ap_est') + '</div><div style="font-size:26px;font-weight:800;color:var(--accent)">' + (r.est ? GEM + nf(r.est, 2) : '—') + '</div><small style="color:var(--muted)">' + t(r.basis) + '</small></div>' +
      (aprSpecial(r.num) ? '<div class="note" style="margin:0 0 8px">🔢 ' + t('ap_special').replace('{n}', esc(r.num)) + '</div>' : '') + (r.cscore != null ? '<div class="card" style="padding:8px 12px"><div class="kv"><span>🎨 ' + t('ap_color') + '</span><b class="' + (r.cscore >= GM_COLOR_MIN ? 'up-t' : '') + '">' + r.cscore + '/100</b></div></div>' : '') + '<div class="card" style="padding:8px 12px">' + rows.map(function (x) { return '<div class="kv"><span>' + x[0] + (x[2] ? ' <small>(' + x[2] + ')</small>' : '') + '</span><b>' + (x[1] > 0 ? gv(x[1]) : '—') + '</b></div>'; }).join('') + '</div>' +
      (r.list.length ? '<div class="lbl">' + t('ap_listed') + '</div><div class="card" style="padding:6px 12px">' + r.list.map(function (x) { return '<div class="kv" data-act="gsact" data-v="' + esc(x.slug) + '" data-mk="' + esc(x.mk || '') + '" data-link="' + esc(x.link || '') + '" data-col="' + esc(r.g.name) + '" data-model="' + esc(r.model || '') + '" data-bdn="' + esc(r.bd || '') + '" data-price="' + esc(String(x.price)) + '"><span>' + mkTag(x.mk, mkName(x.mk)) + ' #' + esc(String(x.slug).split('-').pop()) + '</span><b>' + gv(x.price) + '</b></div>'; }).join('') + '</div>' : '<div class="note">' + t('ap_nolist') + '</div>') +
      aprMore(r) + '<div class="pacts"><button class="chip on" data-act="aprpf">➕ ' + t('ap_addpf') + '</button></div>';
  }
  $('#view').innerHTML = '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button><div class="dn" style="flex:1;text-align:center;margin-inline-end:36px">🧮 ' + t('ap_title') + '</div></div><div class="note">' + t('ap_note') + '</div>' +
    '<div class="card" style="padding:12px"><textarea id="ap_link" rows="2" placeholder="t.me/nft/PlushPepe-1234" style="width:100%;box-sizing:border-box">' + esc(AP.slug ? 't.me/nft/' + AP.slug : '') + '</textarea><div class="pacts" style="margin-top:6px"><button class="chip" data-act="pwpaste" data-v="ap_link">📋 ' + t('pw_paste') + '</button><button class="chip on" data-act="aprgo">🧮 ' + t('ap_go') + '</button></div></div>' + body; setTimeout(aniScan, 0);
  applyBd(); bdColors().then(applyBd);
}
function aprSpecial(n) { var s = String(n || '').replace(/\D/g, ''); if (!s) return false; return s.length <= 2 || /^[1-9]0{2,}$/.test(s) || !!gmNumPat(s); }
function aprNk(k) { return k === 'telegram' ? 'tg' : k === 'getgems' ? 'onchain' : k; }
function aprPct(a, p) { a = a.slice().sort(function (x, y) { return x - y; }); if (!a.length) return 0; var i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); }
// توصية: أفضل سوق للعرض + سعر عادل (سريع / عادل / صبور)
function aprRec(c10, mAll, list, est, cmb) {
  var base = c10.length >= 3 ? c10 : mAll, byM = {}, src = c10.length >= 3 ? 'combo' : (mAll.length ? 'model' : '');
  base.forEach(function (x) { var k = aprNk(x[2]); (byM[k] = byM[k] || { k: k, n: 0, p: [], l: 0, lp: 0 }); byM[k].n++; byM[k].p.push(+x[1]); });
  list.forEach(function (x) { var k = aprNk(x.mk); (byM[k] = byM[k] || { k: k, n: 0, p: [], l: 0, lp: 0 }); byM[k].l++; if (!byM[k].lp || x.price < byM[k].lp) byM[k].lp = x.price; });
  var ms = Object.keys(byM).map(function (k) { var m = byM[k]; m.med = m.p.length ? gmMedian(m.p) : 0; m.score = m.n / (1 + m.l * 0.5) + (m.med > 0 ? m.med / 1e9 : 0); return m; }).sort(function (a, b) { return b.score - a.score; });
  var prices = base.map(function (x) { return +x[1]; }), fair = prices.length >= 3 ? gmMedian(prices) : est, quick = prices.length >= 4 ? aprPct(prices, 0.25) : fair * 0.95, patient = prices.length >= 4 ? aprPct(prices, 0.75) : fair * 1.08;
  if (cmb > 0 && quick >= cmb) quick = cmb * 0.97; if (quick > fair) quick = fair * 0.95; if (patient < fair) patient = fair;
  var top = ms.filter(function (m) { return m.n > 0; })[0] || ms[0] || null;
  return { ms: ms, best: top, fair: fair, quick: quick, patient: patient, src: src, n: prices.length };
}
/* v169: سباق مهلة لأي وعد مساعد في التقييم — لو اتأخر أو وقع
   بيرجع البديل الفاضي بدل ما Promise.all يعلّق الصفحة للأبد. */
function aprRace(p, ms, fb) {
  return Promise.race([
    Promise.resolve(p).then(function (v) { return v; }, function () { return fb; }),
    new Promise(function (res) { setTimeout(function () { res(fb); }, ms); })
  ]);
}
function aprRun(slug) {
  /* v169: مهلة شاملة 15 ثانية للتشغيل كله. giftinfo وقائمة
     الهدايا بيتحركوا بالتوازي (giftByName محتاج القائمة بس بعد
     ما نعرف المجموعة)، وكل طلب له مهلته من غير إعادة تلقائية،
     والمساعدات (نماذج/مبيعات/ألوان) لها سباق ببديل فاضي، فمفيش
     حالة «جارٍ التحميل» بلا نهاية: يا نتيجة يا خطأ + إعادة. */
  var rid = ++AP.rid;
  AP.busy = true; AP.err = ''; AP.res = null; AP.slug = slug; paintApr();
  var deadline = Date.now() + 15000;
  var left = function () { return Math.max(1000, deadline - Date.now()); };
  var giP, giftsP;
  try { giP = apiPost('/api/giftinfo', { slug: slug }, false, { timeoutMs: 8000, noRetry: true }); }
  catch (e) { giP = Promise.resolve(null); }
  try { giftsP = aprRace(getGifts(), 10000, null); }
  catch (e2) { giftsP = Promise.resolve(null); }
  var work = Promise.all([giP, giftsP]).then(function (z0) {
    var gi = z0[0];
    if (!gi || !gi.ok || !gi.collection) throw new Error(t('ap_bad'));
    var g = giftByName(gi.collection);
    // القائمة نفسها ما وصلتش (فشل/مهلة) غير رابط غلط: خطأ صريح
    if (!g) throw new Error(S.cache.gifts ? t('ap_bad') : t('error'));
    var model = gi.model || '', bd = gi.backdrop || '', sym = gi.symbol || '', num = String(slug).split('-').pop();
    var rem = left(), gsP = null;
    if (model && bd) {
      try { gsP = apiPost('/api/gs', { kind: 'search', collection: g.name, models: [model], backdrops: [bd], symbols: [], number: '' }, false, { timeoutMs: Math.min(10000, rem), noRetry: true }); }
      catch (e3) { gsP = null; }
    }
    return Promise.all([
      aprRace(Gifts.models(g.id), rem, []),
      aprRace(Gifts.salesRows(g, 'all'), rem, { rows: [] }),
      gsP ? aprRace(gsP, rem, null) : Promise.resolve(null),
      aprRace(gmColors(), rem, { b: {}, m: {} })
    ]).then(function (z) {
      var mc = z[3] || {}, ck = gmNorm(g.name), bk2 = String(bd).toLowerCase(), cscore = gmColorMatch(mc, ck, model, bk2);
      var mfv = 0; (z[0] || []).forEach(function (m) { if (m.name === model && m.floor > 0) mfv = m.floor; });
      var sr = (z[1] && z[1].rows) || [], csAll = sr.filter(function (x) { return x[4] === model && String(x[5]).toLowerCase() === bd.toLowerCase() && x[1] > 0; }), cs = csAll.slice(0, 5), ms = sr.filter(function (x) { return x[4] === model && x[1] > 0; }).slice(0, 8);
      var list = [], cmb = 0; if (z[2] && z[2].ok && z[2].data) Object.keys(z[2].data).forEach(function (mk) { (z[2].data[mk] || []).forEach(function (x) { if (+x[5] > 0) { list.push({ mk: mk, slug: x[0], price: +x[5], link: x[6] || '' }); if (!cmb || +x[5] < cmb) cmb = +x[5]; } }); });
      list.sort(function (a, b) { return a.price - b.price; });
      var mAll = sr.filter(function (x) { return x[4] === model && x[1] > 0; }).slice(0, 10), c10 = csAll.slice(0, 10), csv = cs.length >= 3 ? gmMedian(cs.map(function (x) { return x[1]; })) : 0, msv = ms.length >= 3 ? gmMedian(ms.map(function (x) { return x[1]; })) : 0;
      var est = 0, basis = '';
      if (csv > 0) { est = csv; basis = 'ap_b_cs'; } else if (cmb > 0) { est = cmb; basis = 'ap_b_cmb'; } else if (msv > 0) { est = msv; basis = 'ap_b_ms'; } else if (mfv > 0) { est = mfv; basis = 'ap_b_mf'; } else if (g.floor > 0) { est = g.floor; basis = 'ap_b_cf'; }
      var s10b = [], used = {}, addS = function (arr, lv) { arr.forEach(function (x) { var k = x[7] + '|' + x[0]; if (s10b.length < 10 && !used[k]) { used[k] = 1; s10b.push({ x: x, lv: lv }); } }); };
      addS(sr.filter(function (x) { return x[7] === slug && x[1] > 0; }), 0); addS(csAll, 1); addS(sr.filter(function (x) { return x[4] === model && x[1] > 0; }), 2);
      if (rid !== AP.rid) return; // تشغيل أحدث بدأ: النتيجة دي ما تكتبش فوقه
      var rec = aprRec(c10, mAll, list, est, cmb); AP.res = { rec: rec, s10b: s10b, s10: c10, g: g, slug: slug, num: num, model: model, bd: bd, sym: sym, cf: g.floor, mf: mfv, cmb: cmb, cs: csv, csn: cs.length, ms: msv, msn: ms.length, est: est, basis: basis, list: list.slice(0, 10), cscore: cscore };
    });
  });
  Promise.race([work, new Promise(function (res, rej) {
    setTimeout(function () { rej(new Error(t('error'))); }, 15000);
  })]).catch(function (e) {
    if (rid !== AP.rid) return;
    AP.err = String(e && e.message || t('ap_bad')); AP.res = null;
  }).then(function () {
    if (rid !== AP.rid) return; // AP.busy بتاعة التشغيل الأحدث
    AP.busy = false;
    if (S.view && S.view.type === 'apr') paintApr();
  });
}
/* ---- حالة البيانات ---- */
var STAT_FILES = [['floors.json', 'st_floors', 'updated'], ['see.json', 'st_see', 'u'], ['top.json', 'st_top', 'u'], ['opps.json', 'st_opps', 'u'], ['mcolor.json', 'st_colors', 'u'], ['stickers.json', 'st_stk', 'u'], ['stocks.json', 'st_stocks', 'u'], ['news.json', 'st_news', 'd']];
function vStat(tok) {
  $('#view').innerHTML = loadingBox();
  var t0 = Date.now();
  Promise.all(STAT_FILES.map(function (f) { return Gifts.json(f[0]).then(function (j) { var ts = null; if (j) { if (f[2] === 'd') ts = (j.items || []).reduce(function (m, x) { return Math.max(m, +x.d || 0); }, 0) / 1000; else ts = +j[f[2]] || null; } return ts; }).catch(function () { return null; }); }).concat([apiPost('/api/ping', {}).then(function (r) { return r && r.ok ? Date.now() - t0 : -1; }).catch(function () { return -1; })])).then(function (r) {
    if (tok !== S.tok) return;
    var now = Date.now() / 1000, ping = r[r.length - 1];
    var dot = function (age, lim) { return age == null ? '🔴' : age < lim ? '🟢' : age < lim * 4 ? '🟡' : '🔴'; };
    var lim = { floors: 3600 * 3, see: 3600 * 12, top: 3600 * 3, opps: 3600 * 3, colors: 86400 * 2, stk: 3600 * 6, stocks: 3600 * 24, news: 3600 * 6 };
    var keys = ['floors', 'see', 'top', 'opps', 'colors', 'stk', 'stocks', 'news'];
    var ago = function (age) { return age == null ? t('st_none') : age < 3600 ? Math.round(age / 60) + ' ' + t('u_min') : age < 86400 ? nf(age / 3600, 1) + ' ' + t('u_hr') : nf(age / 86400, 1) + ' ' + t('u_day'); };
    $('#view').innerHTML = '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button><div class="dn" style="flex:1;text-align:center;margin-inline-end:36px">📊 ' + t('st_title') + '</div></div><div class="note">' + t('st_note') + '</div>' +
      '<div class="card" style="padding:6px 12px">' + STAT_FILES.map(function (f, i) { var age = r[i] ? now - r[i] : null; return '<div class="kv"><span>' + dot(age, lim[keys[i]]) + ' ' + t(f[1]) + '</span><b>' + ago(age) + '</b></div>'; }).join('') +
      '<div class="kv"><span>' + (ping >= 0 ? '🟢' : '🔴') + ' ' + t('st_backend') + '</span><b>' + (ping >= 0 ? ping + ' ms' : t('st_down')) + '</b></div></div>' +
      '<div class="note">' + t('st_store') + '</div>';
  });
}
/* ---------- بيانات الملخصات (top.json / opps.json) ---------- */
function loadExtra() {
  var c = S.cache;
  /* v145: كاش 5 دقايق للطازج بس؛ لقطة top/opps أقدم من 15 دقيقة بتتحاول
     تاني بعد 60 ثانية من آخر محاولة (dataGet نفسه بيستنى الطازج بمهلة
     وبيبلّغ الواجهة لما يوصل، فمفيش وعد قديم بيحبس الشاشة). */
  var at = c.extraData && payloadAtMs2(c.extraData.opps || c.extraData.top);
  if (c.extra && Date.now() - c.extraT < 300000 && (!volStaleAt(at) || Date.now() - c.extraT < 60000)) return c.extra;
  c.extraT = Date.now();
  return c.extra = Promise.all([Gifts.json('top.json'), Gifts.json('opps.json')]).then(function (r) { c.extraData = { top: r[0], opps: r[1] }; return c.extraData; });
}
function giftByName(n) { var k = String(n).toLowerCase().replace(/[^a-z0-9]/g, ''); return (S.cache.gifts || []).find(function (x) { return String(x.name).toLowerCase().replace(/[^a-z0-9]/g, '') === k; }); }
function mkName(k) { return Gifts.marketLabel[k] || k; }
function openGiftByName(n, m) { var g = giftByName(n); if (!g) return; go(m ? { type: 'gift', id: g.id, model: m } : { type: 'gift', id: g.id }); }
function giftRowHtml(g, model, mid, right, act) {
  return '<div class="row" data-act="' + act + '" data-v="' + esc(g ? g.id : '') + '" data-m="' + esc(model || '') + '">' + (g ? '<span class="lgb">' + gImg(g, model || null, 'lg sq') + '</span>' : '') + mid + right + '</div>';
}
function paintMStat(box) { // ملخص السوق (24 ساعة)
  if (!box) return;
  // سكيليتون في نفس مكان الملخص لحد ما رقم حالي يوصل (مش فراغ)
  if (!colstatsTotals() && !S.cache.extraData) box.innerHTML = '<span class="gh-skel" style="height:54px;margin:6px 0"></span>';
  Promise.all([loadExtra(), loadColStats()]).then(function (z) {
    var x = z[0]; if (!box.isConnected) return;
    var tot = colstatsTotals();
    if (tot) { // إجمالي colstats وحده، بوقته — من غير خلط بلقطة top
      var mCov = colstatsCovTxt(tot, 'd1');
      box.innerHTML = '<div class="sum"><div><small>' + t('vol24') + '</small><b>' + gvBig(tot.v1) + '</b></div><div><small>' + t('sales24') + '</small><b>' + nf(tot.c1, 0) + '</b></div></div>' +
        (diagOn() && (tot.at || mCov) ? '<div class="note" style="text-align:center">' + [tot.at ? volAtTxt(tot.at) : '', mCov].filter(Boolean).join(' · ') + '</div>' : '');
      return;
    }
    var s = x.top && x.top.stats; if (!s) { box.innerHTML = ''; return; }
    var d = s.d1, p = s.prev, chg = p && p.v > 0 ? (d.v - p.v) / p.v * 100 : null;
    var at = payloadAtMs2(x.top);
    box.innerHTML = '<div class="sum"><div><small>' + t('vol24') + '</small><b>' + gvBig(d.v) + '</b>' + (chg != null ? pill(chg) : '') + '</div><div><small>' + t('sales24') + '</small><b>' + nf(d.n, 0) + '</b></div></div>' +
      (diagOn() && at ? '<div class="note" style="text-align:center">' + t('vol_snap_at').replace('{t}', floorTimeTxt(at)) + (volStaleAt(at) ? ' · ' + t('snap_old') : '') + '</div>' : '');
  }).catch(function () { if (box.isConnected && !colstatsTotals()) box.innerHTML = ''; });
}
function usdBig(v) { return v >= 1e9 ? '$' + nf(v / 1e9, 2) + 'B' : v >= 1e6 ? '$' + nf(v / 1e6, 1) + 'M' : v >= 1e3 ? '$' + nf(v / 1e3, 1) + 'K' : '$' + nf(v, 0); }
/* الترتيب العالمي بالقيمة السوقية — من gramnews.org/numbers فقط (الباك إند بيقرا الصفحة ويحفظها 30 دقيقة) */
function paintRank(box) {
  box.innerHTML = loadingBox();
  apiPost('/api/rank', {}).then(function (r) {
    if (!box.isConnected || S.g.tab !== 'rank') return;
    if (!r || !r.ok || !r.rows || !r.rows.length) { S.rankErr = r || { error: 'no_response' }; return box.innerHTML = '<div class="empty"><p>' + t('rank_fail') + '</p><p class="note">' + esc((r && (r.error || '') + ' ' + (r.detail || '')) || 'no response') + '</p><button class="btn" data-act="rankretry">' + t('retry') + '</button> <button class="btn ghost" data-act="rankdiag">' + t('rank_diag') + '</button></div>'; }
    var prev = 0, h = '<div class="rk rkh"><span>#</span><span></span><span>' + t('rank_col') + '</span><span>' + t('rank_net') + '</span><span style="text-align:right">' + t('rank_cap') + '</span></div>';
    r.rows.forEach(function (x) {
      if (prev && x.rank > prev + 1) h += '<div class="rk rkg"><span>···</span><span></span><span>' + (x.rank - prev - 1) + ' ' + t('rank_more') + '</span><span></span><span></span></div>';
      prev = x.rank;
      h += '<div class="rk' + (/^ton$/i.test(x.network) ? ' ton' : '') + '"><span class="n">' + esc(x.rank) + '</span>' +
        (x.img ? '<img src="' + esc(x.img) + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility=\'hidden\'">' : '<span></span>') +
        '<span class="c"><b>' + esc(x.name) + '</b><small>' + esc(x.floor) + ' · ' + esc(x.items) + ' ' + t('rank_items') + '</small></span><span class="w">' + esc(x.network) + '</span><span class="m">' + (x.est ? '≈' : '') + esc(x.cap) + '</span></div>';
    });
    box.innerHTML = '<div class="card rkt">' + h + '</div>';
  });
}
/* ---------- Sales hub: Tape / Floors / Top / Research ---------- */
var HUB = { tab: 'tape', win: 'd1', rank: 'vol', mk: 'all', pr: 'any', col: '', below: false, n: 40, fs: 'floor', waitedFor: null };
var HUB_P = { any: [0, 1e12], p1: [0, 10], p2: [10, 100], p3: [100, 1000], p4: [1000, 1e12] };
function loadHub() {
  var c = S.cache;
  // زي loadExtra: لقطة hub قديمة ما تحبسش الوعد 5 دقايق، محاولة كل 60 ثانية
  var at = c.hubD && payloadAtMs2(c.hubD);
  if (c.hubP && Date.now() - c.hubT < 300000 && (!volStaleAt(at) || Date.now() - c.hubT < 60000)) return c.hubP;
  c.hubT = Date.now();
  return c.hubP = Gifts.json('hub.json').then(function (j) { if (!j || !j.w) { c.hubP = null; return null; } c.hubD = j; return j; }).catch(function () { c.hubP = null; return null; });
}
/* ---------- شريط مبيعات حي POST /api/tape (v145) ----------
   عقد السيرفر الفعلي: {ok,at,serverNow,cursor,coverage:{sales:{polled,
   total,oldestPollAt,saturatedCols,tiers},floors:{polled,total,oldestAt}},
   sales:[{id,slug,col,num,model,backdrop,symbol,price,market,soldAt,
   seenAt}],floors:{col:{at,mk:{m:{price,slug,link,saturated,state,at}}}},
   offers:[{slug,col,num,model,backdrop,symbol,price,market,link,seenAt}],
   degraded:{historyBackoffUntil,rateFactor,loading}} عبر apiPost نفسه
   (initData، limit:100). at/serverNow/cursor وقت رد السيرفر بس — عمرهم
   ما بيبقوا «آخر تحديث»؛ آخر تحديث = أحدث seenAt فعلي. بيندمج مع لقطة
   hub من غير تكرار، وبيتحدث كل 30 ثانية بس والشريط/الأعلى ظاهر فعلًا.
   فشل/غياب السيرفر = لقطة hub موسومة بوقت أحدث عملية فيها. */
var TAPE = { data: null, at: 0, p: null, timer: null, err: '', backoff: 0, nextAt: 0 };
function normKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
function mkKey2(k) {
  k = String(k || '').toLowerCase();
  if (k === 'telegram') return 'tg';
  if (k === 'getgems' || k === 'on-chain' || k === 'onchain') return 'onchain';
  return k;
}
function hubSaleNorm(r) {
  if (!r) return null;
  return { id: null, slug: typeof r[8] === 'string' ? r[8] : null, ts: +r[0] || 0, col: r[1] || '', model: r[2] || '', backdrop: r[3] || '', symbol: typeof r[4] === 'string' ? r[4] : '', num: r[5], price: +r[6] || 0, market: mkKey2(r[7]), floor: +r[9] || null, seenAt: null, src: 'hub' };
}
function tapeSaleNorm(x) {
  if (!x || !(+x.price > 0)) return null;
  var sold = tsMs(x.soldAt || x.ts || x.t), seen = tsMs(x.seenAt);
  var num = x.num;
  if (num == null && x.slug) { var tail = String(x.slug).split('-').pop(); if (/^\d+$/.test(tail)) num = +tail; }
  return { id: x.id != null ? String(x.id) : null, slug: x.slug || null, ts: sold ? Math.floor(sold / 1000) : 0, col: x.col || x.collection || '', model: x.model || '', backdrop: x.backdrop || '', symbol: x.symbol || '', num: num, price: +x.price, market: mkKey2(x.market), floor: +x.floor || null, seenAt: seen, src: 'tape' };
}
function saleKeys(s) {
  // السعر متقرب 3 خانات عشرية في مفتاح التكرار: hub وtape ممكن يختلفوا
  // في كسور أصغر من كده لنفس العملية فما تتعدش مرتين (P2)
  var pk = (Math.round(s.price * 1000) / 1000).toFixed(3), ks = [];
  if (s.id) ks.push('id|' + s.id);
  if (s.slug) ks.push('slug|' + normKey(s.slug) + '|' + s.ts + '|' + pk + '|' + s.market);
  if (s.col && s.num != null) ks.push('cn|' + normKey(s.col) + '|' + s.num + '|' + s.ts + '|' + pk + '|' + s.market);
  if (!ks.length) ks.push('x|' + normKey(s.col) + '|' + s.ts + '|' + pk + '|' + s.market);
  return ks;
}
// دمج hub + tape: الحي الأول (بيكسب عند التكرار)، ترتيب الأحدث، من غير عدّ مزدوج
function mergeTapeSales(hubRows, tapeSales) {
  var seen = {}, out = [];
  var add = function (s) {
    if (!s || !(s.price > 0) || !s.col) return;
    var ks = saleKeys(s);
    for (var i = 0; i < ks.length; i++) if (seen[ks[i]]) return;
    ks.forEach(function (k) { seen[k] = 1; });
    out.push(s);
  };
  (tapeSales || []).forEach(function (x) { add(tapeSaleNorm(x)); });
  (hubRows || []).forEach(function (r) { add(hubSaleNorm(r)); });
  out.sort(function (a, b) { return b.ts - a.ts || (b.seenAt || 0) - (a.seenAt || 0); });
  return out;
}
// آخر تحديث فعلي = أحدث seenAt في المبيعات بس. at/serverNow/cursor وقت
// توليد الرد، فلو أحدث عملية اتشافت من ساعتين الوسم يقول ساعتين (P1-2)
function tapeLastUpdate(data) {
  if (!data) return null;
  var last = 0;
  (data.sales || []).forEach(function (x) { var s = tsMs(x && x.seenAt); if (s && s > last) last = s; });
  return last || null;
}
function tapeOldestPollAt(data) {
  var cov = data && data.coverage && data.coverage.sales;
  return cov ? tsMs(cov.oldestPollAt) : null;
}
/* وسم جزئي بس عند نقص فعلي (P1-1): تغطية مبيعات/فلور ناقصة، backoff
   شغال، loading، أو مجموعات saturated. degraded السليم
   {historyBackoffUntil:null,rateFactor:1,loading:false} مع تغطية كاملة
   = مفيش وسم. التفاصيل دايمًا polled/total للمبيعات (والفلور لو ناقص). */
function tapePartialTxt(data, nowMs) {
  if (!diagOn() || !data) return '';
  var now = nowMs || Date.now(), partial = false, detail = [];
  var cov = data.coverage || {}, sc = cov.sales || {}, fc = cov.floors || {};
  if (+sc.total > 0 && +sc.polled < +sc.total) partial = true;
  if (+fc.total > 0 && +fc.polled < +fc.total) partial = true;
  if (+sc.saturatedCols > 0) partial = true;
  var dg = data.degraded || {};
  var backoffUntil = tsMs(dg.historyBackoffUntil);
  if (backoffUntil && backoffUntil > now) partial = true;
  if (dg.loading) partial = true;
  if (typeof dg.rateFactor === 'number' && dg.rateFactor > 0 && dg.rateFactor < 1) partial = true;
  // see WS واقع/صامت: المبيعات لسه بتيجي من GS بس أبطأ، ومبيعات
  // Portals أصلًا مش في WS — الوسم الجزئي يقول كده بدل «حي» كامل
  var ws = dg.seeWs;
  if (ws && ws.enabled && (!ws.connected || (ws.lastEventAgeSec != null && ws.lastEventAgeSec > 180)
      || (ws.disabledKinds && ws.disabledKinds.indexOf('sale') >= 0))) partial = true;
  if (TAPE.err && TAPE.data === data) partial = true;
  if (!partial) return '';
  if (+sc.total > 0) detail.push((+sc.polled || 0) + '/' + (+sc.total));
  if (+fc.total > 0 && +fc.polled < +fc.total) detail.push(t('hub_floors') + ' ' + (+fc.polled || 0) + '/' + (+fc.total));
  if (+sc.saturatedCols > 0) detail.push(t('tape_saturated') + ' ' + (+sc.saturatedCols));
  return t('tape_partial') + (detail.length ? ' · ' + detail.join(' · ') : '');
}
/* فلور tape بشكل السيرفر الفعلي بس (P0-1):
   floors:{col:{at,mk:{m:{price,slug,link,saturated,state,at}}}}.
   أسواق whitelist صريحة portals/mrkt/onchain/tg — مفاتيح at/mk نفسها أو
   أي سوق غريب عمرها ما تبقى سوق. state ok بسعر >0، وnone/saturated-none
   بسعر null صراحة. وقت كل سوق من at بتاعه هو بس،
   ووقت رد tape عمره ما بيبقى وقت فلور. */
var TAPE_MK = { portals: 1, mrkt: 1, onchain: 1, tg: 1 };
function tapeFloorEntries(floors) {
  var out = [];
  if (!floors || typeof floors !== 'object' || Array.isArray(floors)) return out;
  Object.keys(floors).forEach(function (col) {
    var v = floors[col];
    if (!v || typeof v !== 'object' || !v.mk || typeof v.mk !== 'object') return;
    Object.keys(v.mk).forEach(function (mk) {
      if (!TAPE_MK[mk]) return;
      var e = v.mk[mk];
      if (!e || typeof e !== 'object') return;
      var at = tsMs(e.at); // وقت السوق نفسه بس، ما نستلفش at المجموعة
      if (!at) return;
      if (e.state === 'ok' && +e.price > 0) {
        out.push({ col: col, market: mk, price: +e.price, slug: e.slug || null, link: e.link || null, saturated: !!e.saturated, state: 'ok', at: at });
      } else if ((e.state === 'none' || e.state === 'saturated-none') && e.price == null) {
        out.push({ col: col, market: mk, price: null, slug: null, link: null, saturated: e.state === 'saturated-none' || !!e.saturated, state: e.state, at: at });
      }
      // refused/حالة غريبة/سعر متناقض: تجاهل — المعروف يفضل بوقته
    });
  });
  return out;
}
/* دمج فلور tape لكل مجموعة/سوق بس لو أحدث من لقطة floors.json ومن
   المعروض لنفس السوق. الأفضل/الفلور من أسواق tape/حي بس — سوق لقطة
   أرخص عمره ما يكسب ويتلبس حي (P1-3). none بيمسح السوق من markets
   (tombstone في floorNone عشان يتحسب مغطى وما يرجعش من لقطة).
   floorAt = أقدم وقت سوق حي/tape مساهم، مش أحدثهم. */
function applyTapeFloorsTo(gifts, floors, snapAt) {
  var byNorm = {};
  (gifts || []).forEach(function (g) { byNorm[normKey(g.official || g.name)] = g; byNorm[normKey(g.name)] = g; });
  var changed = 0;
  tapeFloorEntries(floors).forEach(function (e) {
    var g = byNorm[normKey(e.col)]; if (!g) return;
    if (snapAt && e.at <= snapAt) return;                    // مش أحدث من floors.json
    g.markets = g.markets || {};
    g.floorNone = g.floorNone || {};
    g.floorSatMk = g.floorSatMk || {};
    var prev = g.markets[e.market];
    // أحدث معروض لنفس السوق (بحث حي أو tape) ما يتمسحش بأقدم منه
    if (prev && prev.at && prev.at >= e.at) return;
    if (g.floorNone[e.market] && g.floorNone[e.market] >= e.at) return;
    if (prev && (prev.live || prev.tape) && !prev.at && g.floorAt && g.floorAt > e.at) return;
    if (e.state === 'ok') {
      g.markets[e.market] = { p: e.price, n: prev && prev.n, tape: 1, at: e.at, slug: e.slug, link: e.link, saturated: e.saturated ? 1 : 0 };
      delete g.floorNone[e.market];
    } else {
      delete g.markets[e.market];                            // none: السوق يتمسح فعلًا
      g.floorNone[e.market] = e.at;
    }
    if (e.saturated) g.floorSatMk[e.market] = e.at; else delete g.floorSatMk[e.market];
    var best = null, partial = false, accounted = 0, oldestLive = null;
    Object.keys(TAPE_MK).forEach(function (k) {
      var m = g.markets[k];
      if (m && m.p > 0 && (m.tape || m.live) && !m.stale) {
        accounted++;
        if (m.at && (oldestLive == null || m.at < oldestLive)) oldestLive = m.at;
        if (!best || m.p < g.markets[best].p) best = k;
      } else if (g.floorNone[k]) {
        accounted++;
        if (oldestLive == null || g.floorNone[k] < oldestLive) oldestLive = g.floorNone[k];
      } else if (m && m.p > 0) {
        partial = true;                                      // سوق لقطة/قديم لسه معروض
      }
    });
    if (accounted < 4) partial = true;                       // سوق لسه ما اتغطاش حي
    if (Object.keys(g.floorSatMk).length) partial = true;    // saturated = غير مؤكد كامل
    g.best = best;
    g.floor = best ? g.markets[best].p : null;               // مفيش حي مسعّر = مفيش فلور حي
    g.floorAt = oldestLive || e.at;
    g.floorLive = 1; g.floorPartial = partial ? 1 : 0; g.floorSrc = 'tape';
    changed++;
  });
  return changed;
}
/* عروض tape بشكل السيرفر الفعلي (array): بتتطبع لشكل عروض Open
   collection الحي نفسه [slug,col,model,backdrop,symbol,price,link] بس
   لو الشكل سليم والسوق whitelist وseenAt جوه TTL 30 دقيقة (P1-4) —
   عرض أقدم من كده أو من غير seenAt ما يتعرضش كأنه متاح دلوقتي.
   بتندمج فوق الحي من غير ما تستبدله ولا تكرر slug/سوق. */
var TAPE_OFFER_TTL_MS = 30 * 60 * 1000;
function tapeOffersNorm(offers, colName, nowMs) {
  var out = [], want = normKey(colName), now = nowMs || Date.now();
  if (!Array.isArray(offers)) return out;
  offers.forEach(function (x) {
    if (!x || typeof x !== 'object') return;
    var slug = x.slug, price = +x.price || 0, mk = x.market;
    var seenAt = tsMs(x.seenAt);
    if (!slug || typeof slug !== 'string' || !(price > 0) || !TAPE_MK[mk]) return;
    if (!seenAt || now - seenAt > TAPE_OFFER_TTL_MS || seenAt - now > 60000) return;
    if (want && normKey(x.col || '') !== want) return;
    out.push({ x: [slug, x.col || colName, x.model || '', x.backdrop || '', x.symbol || '', price, x.link || ''], mk: mk, num: x.num != null ? String(x.num) : String(slug).split('-').pop(), price: price, tape: 1, seenAt: seenAt });
  });
  return out;
}
function mergeTapeOffersIntoGlist(g) {
  if (!g || !TAPE.data || !GL.items || GL.id !== g.id) return 0;
  var now = Date.now(), seen = {}, added = 0;
  // عروض tape من بول سابق عدّت الـTTL بتتشال، الحي ما يتمسش
  GL.items = GL.items.filter(function (it) { return !it.tape || (it.seenAt && now - it.seenAt <= TAPE_OFFER_TTL_MS); });
  GL.items.forEach(function (it) { seen[it.mk + '|' + it.x[0]] = 1; });
  tapeOffersNorm(TAPE.data.offers, g.name, now).forEach(function (it) {
    var k = it.mk + '|' + it.x[0];
    if (seen[k]) return;
    seen[k] = 1; GL.items.push(it); added++;
  });
  return added;
}
function tapeViewVisible(st) {
  st = st || { tab: S.tab, view: S.view, gtab: S.g.tab, hubtab: HUB.tab, hidden: typeof document !== 'undefined' && document.hidden };
  return !st.hidden && st.tab === 'gifts' && !st.view && st.gtab === 'top' && (st.hubtab === 'tape' || st.hubtab === 'top' || st.hubtab === 'floors');
}
function loadTape(force) {
  if (!apiOn()) return Promise.resolve(null);
  if (TAPE.p) return TAPE.p;
  if (!force && TAPE.data && Date.now() - TAPE.at < 12000) return Promise.resolve(TAPE.data);
  if (!force && Date.now() < TAPE.nextAt) return Promise.resolve(TAPE.data);
  TAPE.p = apiPost('/api/tape', { limit: 100 }, false, { timeoutMs: 8000, noRetry: true }).then(function (r) {
    TAPE.p = null;
    if (r && r.ok) {
      TAPE.data = r; TAPE.at = Date.now(); TAPE.err = ''; TAPE.backoff = 0; TAPE.nextAt = 0;
      applyTapeFloorsTo(S.cache.gifts || [], r.floors, floorSnapAt());
      if (S.view && S.view.type === 'glist') {
        var g = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; });
        if (g && mergeTapeOffersIntoGlist(g)) { paintGlistBody(g); var st = $('#glstrip'); if (st) st.innerHTML = glStrip(g, GL.items.length); }
      }
      if (tapeViewVisible()) hubRefresh();
      return r;
    }
    // فشل: القديم يفضل موسوم، والبولينج بيهدى (30→60→120 ثانية) بدل الضغط
    TAPE.err = (r && r.error) || 'tape_down';
    TAPE.backoff = Math.min(TAPE.backoff ? TAPE.backoff * 2 : 30000, 120000);
    TAPE.nextAt = Date.now() + TAPE.backoff;
    if (tapeViewVisible() && TAPE.data) hubRefresh();
    return TAPE.data;
  }).catch(function () { TAPE.p = null; TAPE.err = 'tape_down'; TAPE.backoff = Math.min(TAPE.backoff ? TAPE.backoff * 2 : 30000, 120000); TAPE.nextAt = Date.now() + TAPE.backoff; return TAPE.data; });
  return TAPE.p;
}
function ensureTapePoll() {
  loadTape(false);
  if (TAPE.timer) return;
  // مؤقت واحد خفيف: الشبكة بس والشريط/الأعلى ظاهر والصفحة مش مخفية
  // v146: بول كل 15 ثانية (كان 30) — مبيعات WS بتوصل السيرفر في ثواني
  TAPE.timer = setInterval(function () { if (tapeViewVisible()) loadTape(false); }, 15000);
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function () {
    if (!document.hidden && tapeViewVisible() && Date.now() - TAPE.at >= 15000) loadTape(false);
  });
}
function hubMoney(v) { return S.cur === 'gem' ? GEM + nf(v, 0) : '$' + nf(v * Gifts.tonUsd, 0); }
function hubMarkets(h) { var m = {}; Object.keys(h.cols || {}).forEach(function (n) { Object.keys(h.cols[n]).forEach(function (k) { m[k] = 1; }); }); return Object.keys(m).filter(function (k) { return k !== '?'; }).sort(); }
function hubAgg(h, win, mk) {
  var out = {};
  Object.keys(h.cols || {}).forEach(function (name) {
    var o = h.cols[name], n = 0, v = 0;
    Object.keys(o).forEach(function (m) { if (mk !== 'all' && m !== mk) return; var a = o[m][win]; if (a) { n += a[0]; v += a[1]; } });
    if (n) out[name] = { n: n, v: v };
  });
  return out;
}
function withScrollKept(fn) {
  var y = window.scrollY || 0;
  fn();
  if (Math.abs((window.scrollY || 0) - y) > 2) window.scrollTo(0, y);
}
function hubRefresh() {
  var box = $('#glist');
  if (!box || S.g.tab !== 'top' || !S.cache.hubD) return;
  var ae = document.activeElement;
  if (ae && ae.id === 'hubcol') return; // اختيار مجموعة مفتوح: التحديث يستنى التيك الجاي
  withScrollKept(function () { hubRender(box); });
}
function hubSkeletonHtml() {
  var rows = '';
  for (var i = 0; i < 6; i++) rows += '<span class="gh-skel" style="height:54px;margin:8px 0"></span>';
  return '<div aria-busy="true"><span class="gh-skel" style="height:118px;margin:6px 0 10px;border-radius:18px"></span>' +
    '<span class="gh-skel" style="height:38px;margin:0 0 10px;border-radius:12px"></span>' + rows + '</div>';
}
/* v157: مؤقّت أرقام واحد كل 60 ثانية للسطح الظاهر بس — بيقف
   والصفحة مخفية أو المستخدم بيكتب/مختار في حقل، وبيحافظ على
   السكرول. مؤقّت tape الـ15 ثانية زي ما هو للهب، وloadTape
   هنا مدمج فيه (TAPE.p/throttle) مش مؤقّت تاني. */
var NUM_TIMER = null, NUM_LAST = 0;
function numbersTyping() {
  var ae = typeof document !== 'undefined' && document.activeElement;
  return !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' ||
    ae.tagName === 'SELECT' || ae.isContentEditable));
}
function numbersTick() {
  if (!numbersTickShouldRun({ hidden: document.hidden, typing: numbersTyping(), tab: S.tab })) return;
  NUM_LAST = Date.now();
  var gifts = S.cache.gifts || [];
  if (!S.view) {
    if (S.g.tab === 'top') {
      loadTape(false);
      Promise.all([loadHub(), loadColStats()]).then(function () {
        if (S.tab === 'gifts' && !S.view && S.g.tab === 'top' && !numbersTyping()) hubRefresh();
      }).catch(function () {});
      return;
    }
    if (S.g.tab === 'deals' || S.g.tab === 'rank') {
      Promise.all([loadExtra(), loadColStats()]).then(function () {
        if (S.tab !== 'gifts' || S.view || numbersTyping()) return;
        if (S.g.tab === 'deals') { var b = $('#glist'); if (b) withScrollKept(function () { paintDeals(b); }); }
      }).catch(function () {});
      return;
    }
    gramLoad();
    Promise.all([loadTape(false), loadColStats(), loadExtra()]).then(function () {
      if (S.tab !== 'gifts' || S.view || numbersTyping()) return;
      if (S.g.tab === 'top' || S.g.tab === 'deals' || S.g.tab === 'rank') return;
      withScrollKept(function () {
        paintHero();
        var ms = $('#mstat'); if (ms) paintMStat(ms);
        paintGiftList();
      });
    }).catch(function () {});
    return;
  }
  var view = S.view;
  if (view.type === 'gstats') {
    var g1 = gifts.find(function (x) { return x.id === GST.id; });
    if (!g1) return;
    var repaintStats = function () {
      if (S.view && S.view.type === 'gstats' && GST.id === g1.id && !numbersTyping()) {
        withScrollKept(function () { paintGstatsBody(g1); });
      }
    };
    liveFloorNow(g1).then(repaintStats);
    loadColStats().then(repaintStats).catch(function () {});
    supplyMount(g1);
    if ((!GST.rows || Date.now() - GST.at > 55000) && !GST.busy) {
      GST.busy = true;
      Gifts.salesRows(g1, 'all').then(function (r) {
        GST.busy = false; if (GST.id !== g1.id) return;
        GST.rows = r.rows || []; GST.vol = Gifts.volume(GST.rows); GST.at = Date.now();
        repaintStats();
      }).catch(function () { GST.busy = false; });
    }
    return;
  }
  if (view.type === 'glist') {
    var g2 = gifts.find(function (x) { return x.id === GL.id; });
    if (!g2) return;
    loadTape(false);
    if (!GL.busy && (!GL.items || Date.now() - GL.at > 120000)) glFetch(g2);
    return;
  }
  if (view.type === 'models') {
    var g3 = gifts.find(function (x) { return x.id === view.id; });
    if (!g3) return;
    Gifts.models(g3.id).then(function (ms) {
      if (S.view && S.view.type === 'models' && S.view.id === g3.id && !numbersTyping()) {
        S.ms = ms;
        withScrollKept(function () { paintModels(g3); });
      }
    }).catch(function () {});
    return;
  }
  if (view.type === 'gift') {
    var g4 = gifts.find(function (x) { return x.id === view.id; });
    if (!g4 || !S.cp || !S.cp.giftChart || S.cp.gid !== view.id || !S.cpState) return;
    if (S.cpState.tab === 'ov') {
      if (S.cp.supply) supplyMount(S.cp.supply);
      loadColStats().catch(function () {});
      return;
    }
    if (S.cpState.tab !== 'price' || S.cpState.mode !== 'floor') return;
    var model = view.model || '', drawnAt = liveFloorAtMs(g4, model);
    var wantMode = S.cpState.mode, wantMarket = S.cpState.market, wantTf = S.cpState.tf;
    var wantFname = S.cp.fname;
    liveFloorNow(g4, model).then(function (ok) {
      if (!ok || liveFloorAtMs(g4, model) <= drawnAt) return;
      if (!S.view || S.view.type !== 'gift' || S.view.id !== view.id || (S.view.model || '') !== model) return;
      if (!S.cp || !S.cp.giftChart || S.cp.gid !== view.id || S.cp.fname !== wantFname) return;
      if (!S.cpState || S.cpState.tab !== 'price' || S.cpState.mode !== wantMode ||
          S.cpState.market !== wantMarket || S.cpState.tf !== wantTf) return;
      if (!$('#chart') || numbersTyping()) return;
      withScrollKept(drawCP);
    });
  }
}
function ensureNumbersPoll() {
  if (NUM_TIMER) return;
  NUM_TIMER = setInterval(numbersTick, 60000);
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - NUM_LAST >= 60000) numbersTick();
    });
  }
}
// كفاية الطزاجة: hub طازج أو أحدث seenAt فعلي طازج أو استنينا خلاص.
// وقت رد tape (at/cursor) مش داخل في الحساب أصلًا (P1-2)
function tapeFreshEnough(data, hubAt, waitedFor, nowMs) {
  var tapeAt = tapeLastUpdate(data);
  return !!((hubAt && !volStaleAt(hubAt, nowMs)) || (tapeAt && !volStaleAt(tapeAt, nowMs)) || (hubAt && waitedFor === hubAt));
}
function paintTop(box) {
  ensureTapePoll();
  var h = S.cache.hubD, hubAt = h && payloadAtMs2(h);
  var freshEnough = h && tapeFreshEnough(TAPE.data, hubAt, HUB.waitedFor);
  if (h && freshEnough) {
    hubRender(box);
    // تحديث خلفي دايمًا: وصوله بيبلّغ/يرسم من جديد من غير قفزة سكرول
    Promise.all([loadHub(), loadColStats()]).then(function () { if (box.isConnected && S.g.tab === 'top') hubRefresh(); }).catch(function () {});
    return;
  }
  // مفيش حالي أو اللقطة أقدم من 15 دقيقة: سكيليتون في نفس المكان لحد
  // الطازج/المهلة، وبعدها اللقطة موسومة قديمة بوقتها الحقيقي
  box.innerHTML = hubSkeletonHtml();
  Promise.all([loadHub(), loadTape(false), loadColStats()]).then(function (z) {
    if (!box.isConnected || S.g.tab !== 'top') return;
    HUB.waitedFor = payloadAtMs2(S.cache.hubD);
    if (!z[0] && !S.cache.hubD) { box.innerHTML = '<div class="empty">' + t('no_data_yet') + '</div>'; return; }
    hubRender(box);
  }).catch(function () { if (box.isConnected && S.g.tab === 'top' && S.cache.hubD) hubRender(box); });
}
function hubChips(arr, cur, act) { return '<div class="chips">' + arr.map(function (c) { return '<button class="chip2 ' + (String(cur) === String(c[0]) ? 'on' : '') + '" data-act="' + act + '" data-v="' + esc(c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>'; }
function hubMkChips(h, cur) {
  var m = {};
  hubMarkets(h).forEach(function (k) { m[mkKey2(k)] = 1; });
  ((TAPE.data && TAPE.data.sales) || []).forEach(function (x) { if (x && x.market) m[mkKey2(x.market)] = 1; });
  return hubChips([['all', t('hub_all')]].concat(Object.keys(m).filter(function (k) { return k && k !== '?'; }).sort().map(function (k) { return [k, mkTag(k, mkName(k))]; })), cur, 'hubmk');
}
function hubRender(box) {
  var h = S.cache.hubD, H = HUB, w = h.w[H.win] || { n: 0, v: 0 };
  /* 24س/7أيام من colstats وحده بوقته؛ 30يوم/الكل (أو غياب colstats)
     من لقطة hub موسومة بوقتها — المصدرين عمرهم ما يتجمعوا على بعض */
  var tot = (H.win === 'd1' || H.win === 'd7') ? colstatsTotals() : null;
  var srcTxt = '';
  if (tot) {
    w = H.win === 'd1' ? { v: tot.v1, n: tot.c1 } : { v: tot.v7, n: tot.c7 };
    var covTxt = colstatsCovTxt(tot, H.win);
    srcTxt = diagOn() ? ((tot.at ? ' · ' + volAtTxt(tot.at) : '') + (covTxt ? ' · ' + covTxt : '')) : '';
  } else {
    var hubAt = payloadAtMs2(h);
    srcTxt = diagOn() && hubAt ? ' · ' + t('snap_at').replace('{t}', floorTimeTxt(hubAt)) + (volStaleAt(hubAt) ? ' · ' + t('snap_old') : '') : '';
  }
  var wins = [['d1', t('w24')], ['d7', t('w7')], ['d30', t('w30')], ['all', t('w_all')]];
  var tabs = [['tape', t('hub_tape')], ['floors', t('hub_floors')], ['top', t('hub_top')], ['research', t('hub_research')]];
  var html = '<div class="hubh"><div class="hubt"><small>' + t('hub_rec') + '</small><div class="seg"><button class="' + (S.cur === 'gem' ? 'on' : '') + '" data-act="hubcur" data-v="gem">' + GEM + '</button><button class="' + (S.cur !== 'gem' ? 'on' : '') + '" data-act="hubcur" data-v="usd">USD</button></div></div>' +
    '<div class="hubv">' + hubMoney(w.v) + '</div>' +
    '<div class="hubs">' + nf(w.n, 0) + ' ' + t('sales_count') + ' · ≈ $' + fmtBig(w.v * Gifts.tonUsd) + (diagOn() && H.win === 'all' && h.since ? ' · ' + t('hub_since') + ' ' + fmtDate(h.since).split(',')[0] : '') + srcTxt + '</div>' +
    hubChips(wins, H.win, 'hubwin') + '</div>' +
    '<div class="seg hubtabs">' + tabs.map(function (x) { return '<button class="' + (H.tab === x[0] ? 'on' : '') + '" data-act="hubtab" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
  html += H.tab === 'tape' ? hubTape(h) : H.tab === 'floors' ? hubFloors() : H.tab === 'top' ? hubTopV(h) : '<div id="hubres">' + hubResearch(h) + '</div>';
  box.innerHTML = html;
  if (H.tab === 'research') hubResExtra();
}
function hubTape(h) {
  var H = HUB, pr = HUB_P[H.pr] || HUB_P.any, cols = {};
  // حي tape + لقطة hub مدموجين من غير تكرار، الأحدث الأول، نفس الفلاتر
  var all = mergeTapeSales(h.tape || [], TAPE.data && TAPE.data.sales);
  all.forEach(function (s) {
    cols[s.col] = 1;
    if (!(s.floor > 0)) { var g0 = giftByName(s.col); if (g0 && g0.floor > 0) s.floor = g0.floor; }
  });
  var L = all.filter(function (s) {
    if (s.price < pr[0] || s.price >= pr[1]) return false;
    if (H.mk !== 'all' && s.market !== mkKey2(H.mk)) return false;
    if (H.col && s.col !== H.col) return false;
    if (H.below && !(s.floor > 0 && s.price < s.floor)) return false;
    return true;
  });
  var opts = '<option value="">' + esc(t('hub_all_cols')) + '</option>' + Object.keys(cols).sort().map(function (n) { return '<option' + (H.col === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
  var tapeAt = tapeLastUpdate(TAPE.data), partial = tapePartialTxt(TAPE.data);
  var oldestPoll = tapeOldestPollAt(TAPE.data);
  var note;
  if (tapeAt) {
    // أقدم بول مجموعة تفصيلة صريحة: أحدث عملية طازجة ما تخبيش إن
    // مجموعة في الذيل آخر بول ليها من زمان (P1-2)
    note = t('tape_live_at').replace('{t}', agoTxt(tapeAt) + ' · ' + floorTimeTxt(tapeAt))
      + (oldestPoll ? ' · ' + t('tape_oldest_poll').replace('{t}', floorTimeTxt(oldestPoll)) : '')
      + (partial ? ' · ' + partial : '');
  } else {
    // احتياطي اللقطة: وقت أحدث عملية فعليًا، مش وقت توليد hub.u المضلّل
    var newest = all.length ? all[0].ts * 1000 : payloadAtMs2(h);
    note = t('tape_snap_at').replace('{t}', newest ? agoTxt(newest) + ' · ' + floorTimeTxt(newest) : '—') + (newest && volStaleAt(newest) ? ' · ' + t('snap_old') : '');
  }
  var out = '<div class="hubf"><select id="hubcol" class="sel">' + opts + '</select><button class="chip2 ' + (H.below ? 'on' : '') + '" data-act="hubbelow">▼ ' + t('hub_below') + '</button></div>' +
    hubChips([['any', t('hub_any')], ['p1', '< 10'], ['p2', '10–100'], ['p3', '100–1K'], ['p4', '> 1K']], H.pr, 'hubpr') + hubMkChips(h, H.mk) +
    (diagOn() ? '<div class="note">' + esc(note) + '</div>' : '');
  if (!L.length) return out + '<div class="empty">' + t('no_sales') + '</div>';
  out += L.slice(0, H.n).map(function (s) {
    var g = giftByName(s.col), d = s.floor > 0 ? (s.price - s.floor) / s.floor * 100 : null, sub = [s.model, s.backdrop].filter(Boolean).join(' · ');
    return giftRowHtml(g, s.model || null, '<div class="nm">' + esc(s.col) + '<small class="sub">' + esc(sub) + '</small><small class="sub">' + mkIc(s.market) + esc(mkName(s.market)) + (s.num != null ? ' · #' + esc(s.num) : '') + ' · ' + esc(agoTxt(s.ts * 1000)) + '</small></div>',
      '<div class="pr">' + gv(s.price) + (d != null ? '<small class="sub">' + pill(d) + ' ' + t('hub_floor') + '</small>' : '') + '</div>', s.model ? 'model' : 'gift');
  }).join('');
  if (L.length > H.n) out += '<button class="btn ghost" data-act="hubmore" style="width:100%;margin:10px 0">' + t('gs_more') + '</button>';
  return out;
}
/* وسم قايمة الفلور (P1-3): أقدم وقت حي في القايمة + عدد الحي/الكل —
   مجموعة واحدة طازجة عمرها ما تخلي القايمة كلها تبان حية دلوقتي.
   مفيش حي خالص = لقطة بوقتها. */
function floorsLabelTxt(L) {
  if (!diagOn()) return '';
  var liveN = 0, oldestLive = null, anyPartial = false;
  (L || []).forEach(function (g) {
    if (g.floorLive && g.floorAt) {
      liveN++;
      if (oldestLive == null || g.floorAt < oldestLive) oldestLive = g.floorAt;
      if (g.floorPartial) anyPartial = true;
    }
  });
  if (!liveN) return floorSnapAt() ? t('floor_snap_at').replace('{t}', floorTimeTxt(floorSnapAt())) : '';
  // عدد الحي/الكل بيقول النقص بنفسه؛ وسم «أسواق قديمة» بس لو مجموعة
  // حية فعلًا جزئية، مش لمجرد إن باقي القايمة لقطة
  return t(anyPartial ? 'floor_partial_at' : 'floor_live_at').replace('{t}', floorTimeTxt(oldestLive)) + ' · ' + liveN + '/' + L.length;
}
function hubFloors() {
  var H = HUB, L = (S.cache.gifts || []).filter(function (g) { return g.floor > 0; }).slice();
  L.sort(H.fs === 'chg_d' ? function (a, b) { return b.change - a.change; } : H.fs === 'chg_a' ? function (a, b) { return a.change - b.change; } : function (a, b) { return b.floor - a.floor; });
  var src = floorsLabelTxt(L);
  return hubChips([['floor', t('s_floor_d')], ['chg_d', t('s_chg_d')], ['chg_a', t('s_chg_a')]], H.fs, 'hubfs') +
    (src ? '<div class="note">' + esc(src) + '</div>' : '') +
    L.slice(0, 120).map(function (g, i) {
      return giftRowHtml(g, null, '<div class="nm"><span class="rk">' + (i + 1) + '</span> ' + esc(g.name) + '<small class="sub">' + (g.issued ? nf(g.issued, 0) + (g.total ? ' / ' + nf(g.total, 0) : '') + ' ' + t('hub_pcs') : '') + (g.c7 != null ? ' · 7d ' + (g.c7 > 0 ? '+' : '') + (+g.c7).toFixed(1) + '%' : '') + '</small></div>', '<div class="pr">' + gv(g.floor) + '<small class="sub">' + pillN(g.change) + '</small></div>', 'gift');
    }).join('');
}
function hubTopV(h) {
  var H = HUB, items = [], srcNote = '';
  if (H.rank === 'vol' && H.mk === 'all' && (H.win === 'd1' || H.win === 'd7') && CS.data && CS.data.cols) {
    // ترتيب الحجم 24س/7أيام من colstats وحده (مفيش تفصيل سوق فيه، ففلتر سوق = لقطة hub)
    var vk = H.win === 'd1' ? 'v1' : 'v7', ck = H.win === 'd1' ? 'c1' : 'c7', seenN = {};
    Object.keys(CS.data.cols).forEach(function (n) {
      var nk = normKey(n); if (!nk || nk === 'total' || nk === 'all' || seenN[nk]) return; seenN[nk] = 1;
      var r = CS.data.cols[n] || {};
      if (+r[vk] > 0) items.push({ n: n, val: +r[vk], main: gvBig(+r[vk]), sub: nf(+r[ck] || 0, 0) + ' ' + t('sales_count') });
    });
    if (CS.data.at) srcNote = volAtTxt(CS.data.at);
    var topCov = colstatsCovTxt(colstatsTotals(), H.win);
    if (topCov) srcNote += (srcNote ? ' · ' : '') + topCov;
  }
  else if (H.rank === 'vol') {
    var a = hubAgg(h, H.win, H.mk); Object.keys(a).forEach(function (n) { items.push({ n: n, val: a[n].v, main: gvBig(a[n].v), sub: nf(a[n].n, 0) + ' ' + t('sales_count') }); });
    var hubAt = payloadAtMs2(h);
    if (diagOn() && hubAt) srcNote = t('snap_at').replace('{t}', floorTimeTxt(hubAt)) + (volStaleAt(hubAt) ? ' · ' + t('snap_old') : '');
  }
  else (S.cache.gifts || []).forEach(function (g) {
    if (!(g.issued > 0)) return;
    if (H.rank === 'sup') items.push({ n: g.name, val: g.issued, main: fmtBig(g.issued), sub: g.total ? t('hub_of') + ' ' + fmtBig(g.total) : '' });
    else if (g.floor > 0) items.push({ n: g.name, val: g.issued * g.floor, main: gvBig(g.issued * g.floor), sub: nf(g.issued, 0) + ' ' + t('hub_pcs') + ' × ' + gv(g.floor) });
  });
  items.sort(function (x, y) { return y.val - x.val; }); items = items.slice(0, 40);
  var out = hubChips([['sup', t('hub_supply')], ['cap', t('market_cap')], ['vol', t('hub_vol')]], H.rank, 'hubrank') + (H.rank === 'vol' ? hubMkChips(h, H.mk) : '') +
    (srcNote ? '<div class="note">' + esc(srcNote) + '</div>' : '');
  if (!items.length) return out + '<div class="empty">' + t('no_data_yet') + '</div>';
  var pod = [1, 0, 2].filter(function (i) { return items[i]; }).map(function (i) {
    var x = items[i], g = giftByName(x.n);
    return '<div class="pd p' + (i + 1) + '" data-act="gift" data-v="' + esc(g ? g.id : '') + '" data-m=""><span class="pn">' + (i + 1) + '</span>' + (g ? gImg(g, null, 'pimg') : '') + '<b>' + esc(x.n) + '</b><span>' + x.main + '</span><small>' + x.sub + '</small></div>';
  }).join('');
  return out + '<div class="pod">' + pod + '</div>' + items.slice(3).map(function (x, i) {
    var g = giftByName(x.n);
    return giftRowHtml(g, null, '<div class="nm"><span class="rk">' + (i + 4) + '</span> ' + esc(x.n) + '<small class="sub">' + x.sub + '</small></div>', '<div class="pr">' + x.main + '</div>', 'gift');
  }).join('');
}
function hubResearch(h) {
  var H = HUB, ms = hubMarkets(h), tot = 0, by = ms.map(function (k) { var a = hubAgg(h, H.win, k), n = 0, v = 0; Object.keys(a).forEach(function (x) { n += a[x].n; v += a[x].v; }); tot += v; return { k: k, n: n, v: v }; }).sort(function (x, y) { return y.v - x.v; });
  var hubAt = payloadAtMs2(h);
  var out = '<div class="lbl">' + t('hub_share') + '</div>' +
    (diagOn() && hubAt ? '<div class="note">' + esc(t('snap_at').replace('{t}', floorTimeTxt(hubAt)) + (volStaleAt(hubAt) ? ' · ' + t('snap_old') : '')) + '</div>' : '') +
    '<div class="card">' + by.map(function (m) {
    var pc = tot ? m.v / tot * 100 : 0;
    return '<div class="bar2"><span>' + mkTag(m.k, mkName(m.k)) + '</span><i style="width:' + Math.max(3, pc).toFixed(0) + '%"></i><b>' + gvBig(m.v) + ' <small>· ' + m.n + ' · ' + pc.toFixed(0) + '%</small></b></div>';
  }).join('') + '</div>';
  out += '<div class="lbl">' + t('hub_tools') + '</div><div class="hubtools"><button class="btn ghost" data-act="arb">📡 ' + t('arb_title') + '</button><button class="btn ghost" data-act="gems">' + TIC_OPP + ' ' + t('gm_title') + '</button><button class="btn ghost" data-act="apr">🧮 ' + t('ap_title') + '</button><button class="btn ghost" data-act="gtab" data-v="deals">' + t('deals') + '</button></div>';
  return out + '<div id="hubmodels"></div>';
}
function hubResExtra() {
  loadExtra().then(function (x) {
    var box = $('#hubmodels'); if (!box || !x.top) return;
    box.innerHTML = '<div class="lbl">' + t('top_models') + (diagOn() ? ' · ' + t('recorded') : '') + '</div>' + (x.top.models || []).slice(0, 10).map(function (r, i) {
      var g = giftByName(r.n);
      return giftRowHtml(g, r.m, '<div class="nm"><span class="rk">' + (i + 1) + '</span> ' + esc(r.n) + ' · ' + esc(r.m) + '<small class="sub">' + (+r.c || 0) + ' ' + t('sales_count') + (diagOn() ? ' · ' + t('recorded') : '') + ' · ' + gvBig(r.v) + '</small></div>', '', 'model');
    }).join('');
  });
}
function paintDeals(box) {
  // تحديث خلفي فوق معروض: من غير وميض تحميل، القديم يفضل لحد الجديد
  if (!(S.cache.extraData && S.cache.extraData.opps)) box.innerHTML = loadingBox();
  loadExtra().then(function (x) {
    if (!box.isConnected || S.g.tab !== 'deals') return;
    var o = x.opps; if (!o || !o.items || !o.items.length) return box.innerHTML = '<div class="empty">' + t('no_data_yet') + '</div>';
    var f = S.df, L = o.items.filter(function (i) { return i.d >= 3 && (f === 'all' || (f === 'gifts' ? !i.m : !!i.m)); }).slice(0, 60);
    var chips = [['all', t('f_all')], ['gifts', t('f_gifts')], ['models', t('f_models')]].map(function (c) { return '<button class="chip2 ' + (f === c[0] ? 'on' : '') + '" data-act="dfilter" data-v="' + c[0] + '">' + c[1] + '</button>'; }).join('');
    box.innerHTML = '<div class="chips">' + chips + '</div><div class="note">' + t('deals_note') + '</div>' + (L.length ? L.map(function (i) {
      var g = giftByName(i.n);
      return giftRowHtml(g, i.m, '<div class="nm">' + esc(i.n) + (i.m ? ' · ' + esc(i.m) : '') + '<small class="sub">' + t('avg7') + ' ' + gv(i.avg) + ' · ' + t('last') + ' ' + (i.last != null ? gv(i.last) : '—') + ' · ' + (+i.c7 || 0) + ' ' + t('sales7') + '</small></div>',
        '<div class="pr">' + gv(i.f) + '<small class="sub">' + mkTag(i.mk, mkName(i.mk)) + '</small></div><span class="pill up">-' + i.d.toFixed(1) + '%</span>', i.m ? 'model' : 'gift');
    }).join('') : '<div class="empty">' + t('no_data_yet') + '</div>') +
      (diagOn() ? '<div class="note" style="text-align:center">' + t('updated_at') + ': ' + fmtDate(o.u) + (volStaleAt(payloadAtMs2(o)) ? ' · ' + t('snap_old') : '') + '</div>' : '');
  });
}
/* v145: تحديث خلفي وصل — حدّث الكاشات وارسم السطح المتأثر الحالي بس،
   من غير قفزة سكرول ومن غير ما نكسر بحث/اختيار شغال. */
function rerenderForData(path, d) {
  var c = S.cache;
  if (path === 'hub.json' && d && d.w) { c.hubD = d; c.hubT = Date.now(); c.hubP = Promise.resolve(d); HUB.waitedFor = payloadAtMs2(d); }
  if (path === 'top.json' || path === 'opps.json') {
    c.extraData = c.extraData || { top: null, opps: null };
    c.extraData[path === 'top.json' ? 'top' : 'opps'] = d;
    c.extraT = Date.now(); c.extra = Promise.resolve(c.extraData);
  }
  if (path === 'gifts' && Array.isArray(d) && d.length) c.gifts = d;
  if (S.tab !== 'gifts') return;
  var ae = document.activeElement;
  var typing = ae && (ae.id === 'q' || ae.id === 'gl_q' || ae.id === 'hubcol');
  var typingAny = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
  // ملف مجموعة بعينها؟ sales/<norm>.json وh/ وsee/m/ بنفس التطبيع
  var forGift = function (g, prefix) {
    return !!g && String(path).indexOf(prefix) === 0 &&
      String(path).slice(prefix.length).replace(/\.json$/, '') === normKey(g.official || g.name);
  };
  withScrollKept(function () {
    if (S.view) {
      if (S.view.type === 'gstats') {
        var g1 = (c.gifts || []).find(function (x) { return x.id === GST.id; });
        if (g1 && forGift(g1, 'sales/') && d && Array.isArray(d.s)) {
          // الصفوف الطازجة من الحمولة نفسها (كاش dataGet بيتلحق بعدنا)
          GST.rows = d.s; GST.vol = Gifts.volume(d.s); GST.at = Date.now();
          paintGstatsBody(g1);
        } else if (g1 && (path === 'floors.json' || path === 'see.json' || path === 'gifts' || path === 'top.json' || path === 'opps.json' || forGift(g1, 'see/m/'))) {
          paintGstatsBody(g1);
          if (path === 'see.json' || forGift(g1, 'see/m/')) supplyMount(g1);
        }
      }
      if (S.view.type === 'models' && (path === 'floors.json' || path === 'see.json' || path === 'gifts' || String(path).indexOf('see/m/') === 0)) {
        var g3 = (c.gifts || []).find(function (x) { return x.id === S.view.id; });
        if (g3) Gifts.models(g3.id).then(function (ms) { if (S.view && S.view.type === 'models' && S.view.id === g3.id) { S.ms = ms; withScrollKept(function () { paintModels(g3); }); } }).catch(function () {});
      }
      if (S.view.type === 'glist') {
        var g2 = (c.gifts || []).find(function (x) { return x.id === GL.id; });
        if (g2 && forGift(g2, 'sales/') && d && Array.isArray(d.s)) {
          var by = {};
          d.s.forEach(function (x) { var k = String(x[4] || '').toLowerCase(); if (k) by[k] = (by[k] || 0) + 1; });
          GL.msales = by;
          if (!GL.busy && GL.items && !typingAny) paintGlistBody(g2);
        } else if (g2 && (path === 'floors.json' || path === 'see.json' || path === 'gifts')) {
          var st = $('#glstrip');
          if (st) st.innerHTML = glStrip(g2, GL.items ? GL.items.length : null);
        }
      }
      if (S.view.type === 'gift' && !typingAny) {
        var g4 = (c.gifts || []).find(function (x) { return x.id === S.view.id; });
        var isSales = forGift(g4, 'sales/'), isHist = forGift(g4, 'h/'), isSeeM = forGift(g4, 'see/m/');
        if (g4 && (isSales || isHist || isSeeM || path === 'see.json')) {
          var viewId = S.view.id, viewModel = S.view.model || '';
          // مؤجل دورة واحدة: كاش dataGet بيستبدل بالطازج بعد emit
          setTimeout(function () {
            if (!S.view || S.view.type !== 'gift' || S.view.id !== viewId || (S.view.model || '') !== viewModel) return;
            var ae2 = document.activeElement;
            if (ae2 && (ae2.tagName === 'INPUT' || ae2.tagName === 'TEXTAREA' || ae2.tagName === 'SELECT' || ae2.isContentEditable)) return;
            if (!S.cp || !S.cp.giftChart || S.cp.gid !== viewId || !S.cpState) return;
            withScrollKept(function () {
              if (S.cpState.tab === 'price') {
                if ((S.cpState.mode === 'floor' && isHist) || (S.cpState.mode === 'sales' && isSales)) drawCP();
              } else if (S.cpState.tab === 'ov') {
                if (isSales) paintCP();
                else if (S.cp.supply) supplyMount(S.cp.supply);
              } else if (isSales || isSeeM) {
                paintCP(); // sales/vol/about بنفس حالة التاب/السوق
              }
            });
          }, 0);
        }
      }
      return;
    }
    if (path === 'hub.json' || path === 'top.json' || path === 'opps.json') {
      if (S.g.tab === 'top') hubRefresh();
      else if (S.g.tab === 'deals') { var b = $('#glist'); if (b && !typing) paintDeals(b); }
      else { paintHero(); var ms = $('#mstat'); if (ms) paintMStat(ms); if (!typing) paintGiftList(); }
      return;
    }
    if (path === 'floors.json' || path === 'see.json' || path === 'gifts') {
      var badge = $('#gfbadge');
      if (badge && floorSnapAt()) badge.innerHTML = '● ' + esc(t('floor_snap_at').replace('{t}', floorTimeTxt(floorSnapAt())));
      if (S.g.tab === 'top') hubRefresh();
      else if (S.g.tab !== 'deals' && S.g.tab !== 'rank') { paintHero(); if (!typing) paintGiftList(); }
    }
  });
}
if (Gifts.onData) Gifts.onData(rerenderForData);
function giftFiltered() {
  var g = S.g, L = S.cache.gifts.slice();
  if (g.q) L = L.filter(function (x) { return x.name.toLowerCase().indexOf(g.q.toLowerCase()) >= 0; });
  if (g.tab === 'fav') L = L.filter(function (x) { return S.favG.indexOf(x.id) >= 0; });
  if (g.tab === 'gain') L = L.filter(function (x) { return x.change > 0; }).sort(function (a, b) { return b.change - a.change; });
  else if (g.tab === 'loss') L = L.filter(function (x) { return x.change < 0; }).sort(function (a, b) { return a.change - b.change; });
  else if (g.tab === 'hot') L = L.filter(function (x) { return x.change !== 0; }).sort(function (a, b) { return Math.abs(b.change) - Math.abs(a.change); }).slice(0, 20);
  else {
    // v157: فرز المبيعات/الحجم من colstats الحي أولًا، ولقطة opps احتياطي
    var gs = S.gs, ex = S.cache.extraData, cols = (CS.data && CS.data.cols) || (ex && ex.opps && ex.opps.cols) || {};
    var cv = function (x, k) { var r = cols[x.name]; if (!r) { var nk = Object.keys(cols).find(function (n) { return n.toLowerCase().replace(/[^a-z0-9]/g, '') === x.name.toLowerCase().replace(/[^a-z0-9]/g, ''); }); r = nk ? cols[nk] : null; } return r ? r[k] || 0 : 0; };
    var mn = parseFloat(gs.min), mx = parseFloat(gs.max);
    if (mn > 0) L = L.filter(function (x) { return x.floor != null && x.floor >= mn; });
    if (mx > 0) L = L.filter(function (x) { return x.floor != null && x.floor <= mx; });
    var fn = { floor_d: function (p, q) { return (p.floor == null) - (q.floor == null) || q.floor - p.floor; }, floor_a: function (p, q) { return (p.floor == null) - (q.floor == null) || p.floor - q.floor; }, chg_d: function (p, q) { return (p.floor == null || p.change == null) - (q.floor == null || q.change == null) || q.change - p.change; }, chg_a: function (p, q) { return (p.floor == null || p.change == null) - (q.floor == null || q.change == null) || p.change - q.change; },
      name: function (p, q) { return p.name.localeCompare(q.name); }, sales: function (p, q) { return cv(q, 'c1') - cv(p, 'c1'); }, vol: function (p, q) { return cv(q, 'v1') - cv(p, 'v1'); } }[gs.sort] || function (p, q) { return (p.floor == null) - (q.floor == null) || q.floor - p.floor; };
    L.sort(fn);
  }
  return L;
}
function paintGiftList() {
  var g = S.g, box = $('#glist');
  if (!box) return;
  if (g.tab === 'deals') return paintDeals(box);
  if (g.tab === 'top') return paintTop(box);
  if (g.tab === 'rank') return paintRank(box);
  var L = giftFiltered();
  if (g.tab === 'fav' && !L.length && !g.q) { box.innerHTML = '<div class="empty"><p>' + t('no_favs') + '</p><button class="btn" data-act="addgifts">+ ' + t('add_gifts') + '</button></div>'; return; }
  if (g.map) return paintMap(L, box);
  box.innerHTML = L.map(function (x) {
    return '<div class="row"><button class="lgb" data-act="models" data-v="' + esc(x.id) + '">' + gImg(x, null, 'lg sq') + '</button>' +
      '<div class="nm" data-act="gift" data-v="' + esc(x.id) + '">' + esc(x.name) + '</div>' +
      '<button class="pr" data-act="gift" data-v="' + esc(x.id) + '">' + gv(x.floor) + '</button>' + (x.floor == null ? '' : pill(x.change)) + ptBuyBtn(x.id, x.name) + '</div>';
  }).join('') + (g.tab === 'fav' ? '<div class="empty" style="padding:16px"><button class="btn" data-act="addgifts">+ ' + t('add_gifts') + '</button></div>' : '');
}
function drawBrand(c, x, y, fs, ga) { // لوجو ARBTON + @ARBTON على الكانفس (x يسار، y منتصف)
  // اللوجو شفاف بنسبة 216×256: ارتفاعه 1.7× الخط وعرضه 1.434×
  var lh = fs * 1.7, lw = lh * 216 / 256;
  if (LOGOIMG.complete && LOGOIMG.naturalWidth) { c.save(); if (ga != null) c.globalAlpha = ga; c.drawImage(LOGOIMG, x, y - lh / 2, lw, lh); c.restore(); }
  c.fillText('@' + CONFIG.BRAND, x + lw + fs * 0.25, y);
}
function squarify(items, x, y, w, h) {
  var total = items.reduce(function (a, b) { return a + b.value; }, 0);
  var sc = w * h / total;
  var nodes = items.map(function (i) { return Object.assign({}, i, { area: i.value * sc }); });
  var out = [], rect = { x: x, y: y, w: w, h: h }, row = [];
  function worst(r, side) {
    var s = r.reduce(function (a, b) { return a + b.area; }, 0);
    var mx = Math.max.apply(null, r.map(function (q) { return q.area; })), mn = Math.min.apply(null, r.map(function (q) { return q.area; }));
    return Math.max(side * side * mx / (s * s), s * s / (side * side * mn));
  }
  function layout(r) {
    var s = r.reduce(function (a, b) { return a + b.area; }, 0);
    if (rect.w >= rect.h) {
      var rw = s / rect.h, cy = rect.y;
      r.forEach(function (n) { var nh = n.area / rw; out.push(Object.assign({}, n, { x: rect.x, y: cy, w: rw, h: nh })); cy += nh; });
      rect = { x: rect.x + rw, y: rect.y, w: rect.w - rw, h: rect.h };
    } else {
      var rh = s / rect.w, cx = rect.x;
      r.forEach(function (n) { var nw = n.area / rh; out.push(Object.assign({}, n, { x: cx, y: rect.y, w: nw, h: rh })); cx += nw; });
      rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh };
    }
  }
  nodes.forEach(function (n) {
    var side = Math.min(rect.w, rect.h);
    if (!row.length || worst(row.concat([n]), side) <= worst(row, side)) row.push(n);
    else { layout(row); row = [n]; }
  });
  if (row.length) layout(row);
  return out;
}
/* ---------- Treemap مشترك (هدايا + كريبتو) ---------- */
function tmColor(c) {
  c = +c || 0;
  var i = Math.min(Math.abs(c) / 8, 1);
  return c >= 0 ? 'hsl(142,96%,' + (34 - 4 * i) + '%)' : 'hsl(0,100%,' + (62 - 5 * i) + '%)';
}
// حجم المربع: مقياس لوغاريتمي، الأولوية للأعلى (سعر/قيمة سوقية)، وأصغر مربع لسه بيتّسع للصورة + الاسم + النسبة
function tmValue(raw, lo, hi) {
  var t0 = hi > lo ? (Math.log(Math.max(raw, lo)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) : 0;
  return 1 + 7 * Math.pow(Math.min(1, Math.max(0, t0)), 1.6);
}
function tmScale(arr, get, fl) { // مساحة متناسبة مع القيمة (زي المرجع) مع حد أدنى عشان أصغر مربع يفضل مقروء
  var v = arr.map(function (x) { return Math.max(1e-9, +get(x) || 0); });
  var hi = Math.max.apply(null, v) || 1;
  return v.map(function (x) { return Math.pow(Math.max(x, hi * (fl || 0.008)) / hi, 0.38) * 100; }); // جذر تربيعي: المربعات الكبيرة تصغر وكل الصور تبان
}
// items: {id, act, value, name, short, price(html), priceTxt, gem, change, gid, g, imgFn(), imgUrls()}
function tmTiles(items, W, H) {
  return squarify(items, 0, 0, W, H).map(function (n) {
    var w = n.w, h = n.h, c = +n.change || 0, avail = h - 3, gap = 1.2;
    var nm = (n.short && w / (n.name.length * 0.6) < 9) ? n.short : n.name;
    var fs = Math.max(5, Math.min(18, w / (Math.max(nm.length, 4) * 0.6), h / 4.4));
    var ptxt = (n.priceTxt || '0.00'), plen = ptxt.length + (n.gem ? 2 : 1);
    var pf = Math.max(4.4, Math.min(fs * 0.78, (w - 4) / (plen * 0.6)));
    var price = w >= 22 && h >= 20 && !!n.priceTxt, chg = w >= 22 && h >= 24 && n.change != null;
    // الأولوية: الاسم + السعر + النسبة. الصورة بتتحط بس لو فيه مساحة، وبتصغر قبل ما نصغّر الخط
    var textH = function () { return fs * 1.2 + (price ? pf * 1.2 + gap : 0) + (chg ? pf * 1.2 + gap : 0); };
    for (var it = 0; it < 40 && textH() > avail; it++) {
      if (fs > 5.1) { fs *= 0.93; pf = Math.max(4.4, pf * 0.93); }
      else if (pf > 4.5) pf = Math.max(4.4, pf * 0.93);
      else if (chg) chg = false;
      else break;
    }
    var room = avail - textH() - gap, iconS = Math.min(w * 0.62, room, 90);
    var showIcon = !!n.imgFn && iconS >= 10;
    n.c = c; n.nm = nm; n.fs = fs; n.pfs = pf; n.iconS = showIcon ? iconS : 0; n.showIcon = showIcon; n.showName = true; n.showChg = chg; n.showPrice = price;
    n.th = textH() + (showIcon ? iconS + gap : 0);
    return n;
  });
}
function tmMark(tiles) { // العلامة في أكبر مساحة فاضية أسفل مربع (حجم الخط يتكيّف مع المساحة)
  var best = null, bf = -1;
  tiles.forEach(function (n) { var free = (n.h - n.th * 1.2) / 2; if (n.w >= 60 && (free > bf + 6 || (Math.abs(free - bf) <= 6 && best && n.w * n.h > best.w * best.h))) { best = n; bf = free; } });
  if (!best) return null;
  var fs = Math.max(9, Math.min(14, bf - 2));
  // v163: العلامة أطول باللوجو (1.6× الخط) فمكانها يطلع لفوق بنفس
  // الفرق عشان ما تفيضش تحت المربع
  return { x: best.x + 5, y: best.y + best.h - fs * 1.6 - 3, fs: fs };
}
function treemapHtml(items, W, H) {
  return tmTiles(items, W, H).map(function (n) {
    var w = n.w, h = n.h, c = n.c, fs = n.fs;
    return '<div class="tile" data-act="' + n.act + '" data-v="' + esc(n.id) + '" style="left:' + n.x.toFixed(1) + 'px;top:' + n.y.toFixed(1) + 'px;width:' + w.toFixed(1) + 'px;height:' + h.toFixed(1) + 'px;background:' + tmColor(c) + '">' +
      (n.showIcon ? '<span class="tw" style="width:' + n.iconS.toFixed(0) + 'px;height:' + n.iconS.toFixed(0) + 'px">' + n.imgFn() + '</span>' : '') +
      '<b style="font-size:' + fs.toFixed(1) + 'px">' + esc(n.nm) + '</b>' +
      (n.showPrice ? '<i class="tp" style="font-size:' + n.pfs.toFixed(1) + 'px">' + n.price + '</i>' : '') +
      (n.showChg ? '<i style="font-size:' + n.pfs.toFixed(1) + 'px">' + (c > 0 ? '+' : '') + c.toFixed(2) + '%</i>' : '') + '</div>';
  }).join('');
}
var FOOT = 0; // @ARBTON بيتحط فوق أكبر مربع زي المرجع (من غير شريط منفصل)
function mapHeight(n) { return Math.max(440, Math.round(window.innerHeight - 190)); }
// أصغر ارتفاع بحيث كل مربع يتّسع للصورة + الاسم + النسبة. الخريطة بتتفرد بالارتفاع بدل ما تخبّي مربعات
function tmFit(items, W, H0) {
  var H = H0, cap = items.length <= 25 ? 760 : items.length <= 50 ? 1150 : 2000; // سقف الارتفاع: 50 مربع تقريباً شاشة ونص، و100 حوالي شاشتين
  for (var i = 0; i < 60; i++) {
    var ok = squarify(items, 0, 0, W, H).every(function (n) { return n.w >= 44 && n.h >= 58; });
    if (ok || H >= cap) break;
    H = Math.min(cap, Math.round(H * 1.04));
  }
  return H;
}
function fillTreemap(items, title, total) {
  var tm = $('#tm');
  if (!tm) return;
  if (!items.length) { tm.innerHTML = '<div class="empty">—</div>'; S.tmData = null; return; }
  items.sort(function (a, b) { return b.value - a.value; });
  var W = tm.clientWidth, H = tmFit(items, W, mapHeight());
  tm.style.height = (H + FOOT) + 'px';
  var mk = tmMark(tmTiles(items, W, H));
  tm.innerHTML = treemapHtml(items, W, H) + '<div class="tmwm" style="' + (mk ? 'left:' + mk.x.toFixed(0) + 'px;top:' + mk.y.toFixed(0) + 'px;font-size:' + mk.fs.toFixed(0) + 'px' : 'left:8px;bottom:4px') + '">' + LOGO + '@' + esc(CONFIG.BRAND) + '</div>';
  var cnt = $('#tmcount'); if (cnt) cnt.textContent = t('shown_count').replace('{n}', tm.querySelectorAll('.tile').length).replace('{m}', total);
  S.tmData = { items: items, W: W, H: H, title: title };
}
function mapCur() { return S.tab === 'crypto' && S.c.kind === 'stock' ? 'usd' : (S.mcur || (S.tab === 'crypto' ? 'usd' : S.cur)); }
function mapRow(metricHtml, topHtml) {
  var mc = mapCur();
  var seg = '<div class="seg"><button class="' + (mc === 'gem' ? 'on' : '') + '" data-act="mcur" data-v="gem">' + GEM + '</button><button class="' + (mc === 'usd' ? 'on' : '') + '" data-act="mcur" data-v="usd">$</button></div>';
  if ((S.tab === 'crypto' && S.c.kind === 'stock') || S.tab === 'stickers') seg = '';
  return '<div class="mrow">' + metricHtml + topHtml + seg + '<button class="ib" data-act="mshare">' + ICON.share + '</button><button class="ib" data-act="mdl">' + ICON.dl + '</button></div>';
}
function topSelect(id, top) {
  return '<select id="' + id + '"><option value="25" ' + (top === 25 ? 'selected' : '') + '>' + t('map_top') + ' 25</option><option value="50" ' + (top === 50 ? 'selected' : '') + '>' + t('map_top') + ' 50</option><option value="100" ' + (top === 100 ? 'selected' : '') + '>' + t('map_top') + ' 100</option></select>';
}
function paintMap(L, box) {
  var m = Gifts.hasSupply ? S.g.metric : 'floor', top = S.g.top || 50;
  var key = function (x) { return m === 'chg' ? (x.floor == null ? 0 : Math.abs(+x.change || 0)) : m === 'cap' ? (x.floor != null && x.supply ? x.floor * x.supply : 0) : (x.floor || 0); };
  var all = L.slice().sort(function (a, b) { return key(b) - key(a); }), pick = all.slice(0, top);
  var vals = tmScale(pick, key, m === 'chg' ? 0.03 : 0.008), mcur = mapCur();
  var items = pick.map(function (x, i) {
    return { id: x.id, act: 'gift', value: vals[i], name: x.name, short: x.name.split(' ')[0],
             price: x.floor == null ? t('no_listings_yet') : mcur === 'gem' ? GEM + nf(x.floor, 2) : '$' + nf(x.floor * Gifts.tonUsd, 2), priceTxt: x.floor == null ? t('no_listings_yet') : mcur === 'gem' ? nf(x.floor, 2) : '$' + nf(x.floor * Gifts.tonUsd, 2), gem: mcur === 'gem' && x.floor != null,
             change: x.floor == null ? null : x.change, gid: x.id, g: x, imgFn: function () { return gImg(x, null, 'tim'); } };
  });
  box.innerHTML = mapRow('<select id="metric">' +
    (Gifts.hasSupply ? '<option value="cap" ' + (m === 'cap' ? 'selected' : '') + '>' + t('market_cap') + '</option>' : '') +
    '<option value="floor" ' + (m === 'floor' ? 'selected' : '') + '>' + t('floor') + '</option>' +
    '<option value="chg" ' + (m === 'chg' ? 'selected' : '') + '>' + t('change') + '</option></select>', topSelect('gtop', top)) +
    '<div class="tm" id="tm"></div><div class="note" id="tmcount"></div><div class="note">' + t('size_note') + '</div>';
  fillTreemap(items, t('map_title_gifts') + ' · ' + t('map_top') + ' ' + top, all.length);
}
function paintCoinMap(L, box) {
  var m = S.c.metric, top = S.c.top || 50;
  var val = function (x) { return m === 'chg' ? Math.abs(+x.price_change_percentage_24h || 0) : Math.max(1, m === 'vol' ? x.total_volume : x.market_cap); };
  var all = L.slice().sort(function (a, b) { return val(b) - val(a); }), pick = all.slice(0, top);
  var vals = tmScale(pick, val, m === 'chg' ? 0.03 : 0.008), mcur = mapCur();
  var items = pick.map(function (x, i) {
    return { id: x.id, act: 'coin', value: vals[i], name: x.name, short: x.symbol.toUpperCase(),
             price: mcur === 'gem' && Gifts.tonUsd > 0 ? GEM + fmtPrice(x.current_price / Gifts.tonUsd) : '$' + fmtPrice(x.current_price),
             priceTxt: mcur === 'gem' && Gifts.tonUsd > 0 ? fmtPrice(x.current_price / Gifts.tonUsd) : '$' + fmtPrice(x.current_price), gem: mcur === 'gem' && Gifts.tonUsd > 0, change: x.price_change_percentage_24h,
             imgUrls: function () { return [Gifts.thumb(x.image, 128, 'png')]; },
             imgFn: function () { return '<img class="tim" src="' + esc(x.image) + '" alt="">'; } };
  });
  box.innerHTML = mapRow('<select id="cmetric"><option value="cap" ' + (m === 'cap' ? 'selected' : '') + '>' + t('market_cap') + '</option>' +
    '<option value="vol" ' + (m === 'vol' ? 'selected' : '') + '>' + t('volume') + '</option>' +
    '<option value="chg" ' + (m === 'chg' ? 'selected' : '') + '>' + t('change') + '</option></select>', topSelect('ctop', top)) +
    '<div class="tm" id="tm"></div><div class="note" id="tmcount"></div><div class="note">' + t('size_note') + '</div>';
  fillTreemap(items, t(S.c.kind === 'stock' ? 'map_title_stocks' : 'map_title_coins') + ' · ' + t('map_top') + ' ' + top, all.length);
}
function vModels(tok) {
  var gid = S.view.id;
  $('#view').innerHTML = loadingBox();
  Promise.all([getGifts(), Gifts.models(gid)]).then(function (r) {
    if (tok !== S.tok) return;
    var g = r[0].find(function (x) { return x.id === gid; }); if (!g) return back();
    S.ms = r[1]; S.mtab = S.mtab && S.mtab.gid === gid ? S.mtab : { gid: gid, v: 'all' };
    paintModels(g);
  });
}
var TIERN = { L: 'Legendary', E: 'Epic', R: 'Rare', U: 'Uncommon' };
function rarChip(m) {
  if (m.tier) return '<span class="rar t' + m.tier + '">' + TIERN[m.tier] + '</span>';
  if (m.rarity > 0) return '<span class="rar">' + (Math.round(m.rarity) / 10) + '%</span>';
  return '';
}
function paintModels(g) {
  var hasCh = S.ms.some(function (m) { return m.change != null; });
  var tabs = hasCh ? [['all', t('all')], ['gain', t('gainers')], ['loss', t('losers')], ['rare', t('rarest')]] : [['all', t('all')], ['rare', t('rarest')]];
  var L = S.ms.slice(), v = S.mtab.v;
  if (!hasCh && (v === 'gain' || v === 'loss')) v = S.mtab.v = 'all';
  if (v === 'gain') L = L.filter(function (x) { return x.change > 0; }).sort(function (a, b) { return b.change - a.change; });
  if (v === 'loss') L = L.filter(function (x) { return x.change < 0; }).sort(function (a, b) { return a.change - b.change; });
  if (v === 'rare') { var TR = { L: 0, E: 1, R: 2, U: 3 }, rk = function (m) { return m.tier ? TR[m.tier] - 10 : (m.rarity == null ? 1e9 : m.rarity); }; L.sort(function (a, b) { return rk(a) - rk(b); }); }
  // وقت فلور النماذج من المصدر (srcAt) لو موجود — مش «حي» من غير وقت
  var srcAt = 0;
  S.ms.forEach(function (m) { var ms = tsMs(m.srcAt); if (ms && ms > srcAt) srcAt = ms; });
  $('#view').innerHTML =
    '<div class="dhead"><button class="ib" data-act="back">' + ICON.back + '</button><div class="dn" style="flex:1;text-align:center;margin-inline-end:36px">' + esc(g.name) + '</div></div>' +
    '<div class="tabs">' + tabs.map(function (x) { return '<button class="' + (v === x[0] ? 'on' : '') + '" data-act="mtab" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
    (diagOn() && srcAt ? '<div class="note" style="text-align:center">' + esc(t('snap_at').replace('{t}', floorTimeTxt(srcAt)) + (volStaleAt(srcAt) ? ' · ' + t('snap_old') : '')) + '</div>' : '') +
    '<div class="grid">' + L.map(function (m) {
      return '<div class="cell" data-act="model" data-v="' + g.id + '" data-m="' + esc(m.name) + '">' + gImg(g, m.name, 'lg sq big') + '<b>' + esc(m.name) + '</b>' + rarChip(m) + '<span class="p">' + gv(m.floor) + '</span>' + pillN(m.change) + '</div>';
    }).join('') + '</div>' + (S.ms.length ? '' : '<div class="empty">' + t('no_models') + '</div>');
}
/* ---------- شارت الهدية الحي: مبيعات فعلية / فلور (لكل سوق) + تابات المبيعات والفوليوم ---------- */
function salesNote(r) {
  if (!diagOn()) return '';
  var s = t('sales_note').replace('{n}', r.all).replace('{d}', r.since ? fmtDate(r.since) : '—');
  // v159: وسم صدق المبيعات — حي من /api/sales (أو tape في
  // الـfallback) بوقت أحدث مشاهدة/آخر بول وتغطيته لو جزئية
  // (polled/total، صفحة مقصوصة، رجل مسجّلة واقعة)، أو
  // مسجّلة بس بوقت أحدث عملية في الملف
  if (r.tapeOk) {
    var at = r.tapeAsOf || r.tapeLastPollAt || r.tapeOldestPoll;
    if (at) s += ' · ' + t('tape_live_at').replace('{t}', fmtDate(at));
    if (r.tapePartial) {
      s += ' · ' + t('tape_partial');
      if (r.tapeTotal > 0) s += ' · ' + t('sales_cov')
        .replace('{a}', r.tapePolled).replace('{b}', r.tapeTotal);
    }
    if (r.truncated) {
      s += ' · ' + t('sales_truncated')
        .replace('{n}', (r.coverage && r.coverage.returned) || r.salesN || 200);
    }
    if (r.recordedOk === 0) s += ' · ' + t('sales_recorded_fail');
  } else if (r.fileNewest) {
    s += ' · ' + t('sales_snap_only').replace('{t}', fmtDate(r.fileNewest));
  }
  if (r.fileN >= 800) s += ' · ' + t('rec_partial');
  return s;
}
function shareHtml(rows, st, allRows) {
  var per = st.shp || 'all', now = Math.floor(Date.now() / 1000), W = { d1: 86400, d7: 604800, d30: 2592000 };
  var r = per === 'all' ? rows : rows.filter(function (x) { return x[0] >= now - W[per]; });
  var old0 = (allRows || rows).reduce(function (m, x) { return x[0] < m ? x[0] : m; }, now), span = Math.max(3600, per === 'all' ? now - old0 : Math.min(W[per], now - old0));
  var every = function (c) { var s = span / c; return s < 3600 ? Math.max(1, Math.round(s / 60)) + ' ' + t('u_min') : s < 86400 ? nf(s / 3600, 1) + ' ' + t('u_hr') : nf(s / 86400, 1) + ' ' + t('u_day'); };
  var by = {}, n = 0, vol = 0;
  r.forEach(function (x) { if (!(x[1] > 0)) return; var m = String(x[2] || '?').toLowerCase(); m = m === 'telegram' ? 'tg' : m; var b = by[m] || (by[m] = { n: 0, v: 0 }); b.n++; b.v += x[1]; n++; vol += x[1]; });
  var pills = [['d1', '24H'], ['d7', '7D'], ['d30', '30D'], ['all', t('w_all')]].map(function (p) { return '<button class="' + (per === p[0] ? 'on' : '') + '" data-act="shp" data-v="' + p[0] + '" style="flex:1">' + p[1] + '</button>'; }).join('');
  var keys = Object.keys(by).sort(function (x, y) { return by[y].n - by[x].n; });
  var body = !n ? '<div class="empty" style="padding:14px">' + t('no_sales') + '</div>' : keys.map(function (k, i) {
    var pn = by[k].n / n * 100, pv = by[k].v / vol * 100;
    return '<div class="vb"><div class="vbh"><span>' + (i === 0 ? '🔥 ' : '') + esc(mktName(k)) + '</span><b>' + nf(pn, 1) + '%</b><span>' + by[k].n + ' ' + t('sales_count') + '</span></div><div class="vbar"><i style="width:' + Math.max(3, pn).toFixed(0) + '%"></i></div>' +
      '<div class="vbh" style="margin-top:4px;font-size:12px;color:var(--muted)"><span>' + t('sh_by_vol') + '</span><b style="color:var(--text)">' + nf(pv, 1) + '%</b><span>' + gvBig(by[k].v) + '</span></div><div class="vbh" style="margin-top:2px;font-size:12px;color:var(--muted)"><span>⏱ ' + t('sh_every') + '</span><b style="color:var(--text)">' + every(by[k].n) + '</b></div></div>';
  }).join('');
  return '<div class="card" style="padding:12px"><div class="vt">' + t('sh_title') + '</div><div class="seg" style="display:flex;gap:6px;margin:8px 0">' + pills + '</div>' + body +
    (n && n < 20 ? '<small style="color:var(--muted)">' + t('sh_few').replace('{n}', n) + '</small>' : '') + '</div>';
}
function renderSalesTab(g, model) {
  return function (box, st, alive) {
    Gifts.salesRows(g, st.market, model).then(function (r) {
      if (!alive()) return;
      var snTxt = salesNote(r);
      if (!r.rows.length) {
        box.innerHTML = (snTxt ? '<div class="note">' + esc(snTxt) + '</div>' : '') +
          '<div class="empty">' + t('no_sales') + '</div>';
        return;
      }
      var n = st.sn || 40;
      box.innerHTML = (snTxt ? '<div class="note">' + esc(snTxt) + '</div>' : '') + (st.market === 'all' ? shareHtml(r.rows, st, r.rows) : '') + '<div class="stbl"><div class="srow ss sh"><span>' + t('date') + '</span><span>' + t('price') + '</span><span>' + t('market') + '</span><span>' + t('gift_no') + '</span></div>' +
        r.rows.slice(0, n).map(function (x) {
          var mdl = x[4] || model || '';
          return '<div class="srow ss" data-act="nft" data-v="' + esc(x[7]) + '"><span class="sd rel" title="' + esc(fmtDate(x[0])) + '">' + esc(relTimeTxt(x[0]) || fmtDate(x[0])) + '</span><b>' + gv(x[1]) + '</b><span>' + esc(mktName(x[2] === 'telegram' ? 'tg' : x[2])) + '</span><span class="sg">' + gsTile(g.name, mdl, x[5], 'sm') + '<span class="sn">' + (x[3] != null ? '#' + x[3] : '') + (mdl ? '<br>' + esc(mdl) : '') + (x[5] ? '<br><small>' + esc(x[5]) + '</small>' : '') + '</span></span></div>';
        }).join('') + '</div>' + (r.rows.length > n ? '<div class="empty" style="padding:12px"><button class="btn ghost" data-act="smore">' + t('show_more') + '</button></div>' : '');
      applyBd(); bdColors().then(applyBd);
    });
  };
}
/* ---------- كارت Supply (v134 + صف Crafted في v135 + كل الهدايا في v137) ----------
   Upgraded = issued (i)، Not upgraded = total − issued، Burned = t0 الفعّال − total،
   والنسب من العرض الأصلي (t0 الفعّال = max(t0 المصدر، بذرة SUPPLY_SEED في data.js)).
   من v137 الكارت لكل مجموعة هدية (مش صفحة موديل) بنفس التصميم: اللي ليهم بذرة
   (الستة بتوع الـcraft) ليهم صف Crafted، وغيرهم 3 صفوف بس من غير Crafted ومن غير
   جلب see/m. النداء الحي /api/supply لكل مجموعات الكارت. الكارت يظهر بس لو الأرقام أعداد صحيحة سليمة
   (t0 >= t >= i، وt موجب، وi مش سالب)؛ المحروق صفر بيبان بس لما مصدر صالح يثبت
   t0 = t، وغياب/فساد بيانات see = مفيش كارت وصفوف Overview المكررة تفضل،
   ومفيش أصفار مخترعة أبدًا. الأرقام بتتحدّث بجلب see.json طازج عند فتح الهدية
   (jsonFresh: من غير لقطة محلية ولا كاش جلسة، وكاش عام واحد للملف كله)، ووقت آخر
   توليد للمصدر (u) باين صغير في الكارت، وبتاريخه لو مش النهاردة بتوقيت القاهرة —
   دي صدق مستوى أ: صح حتى وقت آخر توليد (~3 ساعات إيقاع)، مش لحظي.
   Crafted (v135): قطع موجودة فعلًا موديلها موديل كرافت (فئة L/E/R/U)، مش أحداث حرق
   ومش مشتقة من المحروق أبدًا. المصدر see/m/<المجموعة>.json: حقل a لكل موديل هو
   actualPermille (حصة الموديل بالألف من القطع الـupgraded الموجودة، مجموعها ≈1000)،
   فالعدد = مجموع a لموديلات الفئات ÷ 1000 × issued، وده جزء من Upgraded فهو صف بس
   ومش مقطع في الشريط (الشريط يفضل up/not/burned ومجموعه الأصلي). الرقم يظهر بس لو
   التعداد كامل (مجموع a بين 990 و1010) وطازج (u من ≤72 ساعة، إيقاع النماذج يومي) —
   غير كده «—» بصدق: ملف غايب (Creamy لسه)، تعداد ناقص (Hoarse)، أو قديم (Resistance).
   ووقت الكارت هو وقت أرقام i/t المعروضة بس (الحي لما يطبّق)، مش الأقدم مع
   Crafted (v141): تقدير التعداد بيبان وقته صغير في صف Crafted نفسه مع ≈،
   فالكارت ما يبانش قديم (07:44) وأرقامه الحية أحدث من كده بكتير.
   عدد مباشر (v136): سكربت التوليد بيحط cr (عدد القطع المكرافتة الحية من see.tg
   مباشرة) وcru (وقت جلبه بالثواني) في صف المجموعة في see.json للستة، بإيقاع cols
   (~3 ساعات). الصف يفضّل cr لو سليم (عدد صحيح >= 0، وcr <= t المعروض، وcru موجود
   وطازج: عمره ≤24 ساعة ومش من المستقبل بأكتر من 120 ثانية) ووقته cru، والصفر
   المثبت بيبان 0 مش «—»؛ أي cr غايب/غير سليم أو cru قديم/مستقبلي = رجوع لتقدير
   التعداد فوق، وغياب الاتنين = «—». التحقق من cr بيحصل وقت العرض ضد t المعروض
   نفسه، فلو الحي طبّق t أصغر من cr الرقم بيترفض ويرجع للتعداد. ووقت الكارت
   وقت i/t المعروض بس (v141)، ووقت Crafted ما بيشدّوش لورا أبدًا.
   Crafted من GiftSniper (v142): نفس رد /api/supply بيضيف للستة
   {crafted (عدد|null), craftedAsOf (epoch بالمللي ثانية|null),
   craftedSource: "giftsniper"|null}. الرقم السليم (عدد صحيح >= 0 وما يعدّيش t
   المعروض، ومصدره giftsniper ووقته موجود ومش من المستقبل) هو الأولوية الأولى
   لصف Crafted: بيبان دقيق من غير ≈ ووقته صغير تحت اسم الصف، قبل cr المباشر
   وتقدير التعداد. غيابه/فساده (بما فيه سيرفر قديم ما بيبعتش الحقول أصلًا) =
   الرجوع لنفس سلسلة cr ثم التعداد ≈ زي ما هي من غير أي تغيير، وفساد حقول
   Crafted لوحدها ما بيرفضش أرقام الـsupply الحية ولا بيوقف النداء.
   حي (v136 للستة، وv137 لكل مجموعات الكارت): طبقة ثالثة فوق نفس البنية —
   POST /api/supply {collection} بيرجع
   {ok, i, t, t0, burned, asOf (ثواني), source: live|stale} وبيكتب فوق i/t بس لو
   سليم تمامًا وأحدث من وقت الأرقام المعروضة (g.supU، وغيابه بيرجع لـg.seeU).
   see.json يفضل الأساس والـfallback الصادق: أي فشل (flag مقفول disabled، مجموعة
   مش مدعومة not_supported، مهلة 6 ثواني من غير إعادة، أرقام برّه البوابات، asOf
   قديم/مستقبلي) = تجاهل صامت والكارت بأرقام see. disabled بيوقف النداء
   لباقي الجلسة كلها، وnot_supported بيوقف مجموعته بس لباقي الجلسة (المجموعات
   اللي ملهاش مصدر حي) وغيرها بيكمل ينادي عادي. الأحدث يكسب دايمًا: see واصل بعد live أحدث
   منه ما يرجّعش الأرقام لورا (بيحدّث t0/seeU بس)، وlive واصل قبل see بيتحفظ
   في كاشه وبيتطبق فوق see أول ما يوصل لو كان مستني t0 منه. */
function supNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
function supplyInt(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }
function supplyCalc(g, seed) {
  if (!g) return null;
  var i = g.issued, t = g.total;
  // البذرة: غيابها أو صفر = مجموعة عادية من غير Crafted، وأي قيمة تانية لازم
  // تبقى عددًا صحيحًا موجبًا (بذور الستة في data.js كده بالفعل)
  if (seed === undefined || seed === null) seed = 0;
  if (!supplyInt(seed) || seed < 0) return null;
  // t0 المصدر: غيابه مسموح بس لو البذرة بتثبت العرض الأصلي (الستة)، وفساده
  // (نص/كسر/سالب) = مفيش كارت لحد ما مصدر صالح يصلّحه — مفيش t0 مخترع من t
  var srcT0 = g.t0;
  if (srcT0 === undefined || srcT0 === null) srcT0 = 0;
  if (!supplyInt(srcT0) || srcT0 < 0) return null;
  var t0 = Math.max(srcT0, seed);
  if (!supplyInt(i) || !supplyInt(t)) return null;
  if (!(t0 > 0) || !(t > 0) || i < 0 || t > t0 || i > t) return null;
  // المحروق صفر سليم هنا بس لأن صفًا صالحًا أثبت t0 = t (أو البذرة = t)؛
  // غياب t0 من غير بذرة بيترفض فوق، فالصفر عمره ما بيخترع
  return { t0: t0, t: t, i: i, up: i, notUp: t - i, burned: t0 - t };
}
function supplyAsofTxt(u, nowMs) {
  if (!diagOn() || typeof u !== 'number' || !isFinite(u) || u <= 0) return '';
  try {
    // HH:MM بتوقيت القاهرة، ولو يوم المصدر مش النهاردة (قاهرة) يبان DD/MM قبلها عشان
    // وقت امبارح ميبانش كأنه النهاردة. hourCycle h23 عشان نص الليل يطلع 00 مش 24.
    var fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var parts = function (ms) {
      var o = {};
      fmt.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
      return o;
    };
    var a = parts(u * 1000), b = parts(typeof nowMs === 'number' ? nowMs : Date.now());
    var hm = a.hour + ':' + a.minute;
    var label = (a.day === b.day && a.month === b.month && a.year === b.year) ? hm : a.day + '/' + a.month + ' ' + hm;
    return t('supply_asof').replace('{t}', label);
  } catch (e) { return ''; }
}
function supplyCraftedCalc(sm, issued, nowMs) {
  // عدد الـCrafted من تعداد see/m، أو null لو مفيش رقم صادق (الصف يعرض «—»)
  if (!sm || !sm.m || typeof sm.m !== 'object') return null;
  if (typeof issued !== 'number' || !isFinite(issued) || issued <= 0) return null;
  var u = sm.u, now = typeof nowMs === 'number' ? nowMs : Date.now();
  if (typeof u !== 'number' || !isFinite(u) || u <= 0) return null;
  if (u * 1000 > now + 3600000) return null; // وقت من المستقبل = بيانات فاسدة
  if (now - u * 1000 > 72 * 3600000) return null; // تعداد قديم: الناس بتكرافت والرقم هيبقى غلط
  var sumA = 0, craftA = 0, tierN = 0, nullN = 0, keys = Object.keys(sm.m);
  for (var k = 0; k < keys.length; k++) {
    var x = sm.m[keys[k]];
    if (!x || typeof x !== 'object') return null;
    var isTier = x.t === 'L' || x.t === 'E' || x.t === 'R' || x.t === 'U';
    // a:null لموديل عادي بس (حصته أصغر من دقة المصدر، زي Creamy أول يوم) ما
    // يبوّظش التعداد كله: بنتجاهله، وبوابة مجموع الحصص الرقمية تحت هي إثبات
    // الاكتمال — لو الحصص الناقصة ليها وزن حقيقي المجموع هينزل عن 990 ويترفض.
    // a:null لموديل كرافت أو أي قيمة فاسدة تانية = رفض كامل زي ما كان
    if (x.a === null && !isTier) { nullN++; continue; }
    if (typeof x.a !== 'number' || !isFinite(x.a) || x.a < 0) return null;
    sumA += x.a;
    if (isTier) { craftA += x.a; tierN++; }
  }
  if (!tierN || !(craftA > 0)) return null; // مفيش موديلات كرافت في التعداد = مفيش رقم
  if (nullN > keys.length / 2) return null; // أغلب التعداد بلا حصص = مصدر مش مكتمل
  if (sumA < 990 || sumA > 1010) return null; // تعداد ناقص (صفحات المصدر خلصت قبل المجموعة)
  var n = Math.round(craftA / 1000 * issued);
  if (!(n >= 0) || n > issued) return null; // جزء من الـupgraded، عمره ما يعدّيه
  return { n: n, u: u };
}
function supplyCraftedDirect(g, t) {
  // cr المباشر من see.json (عدد مكرافت حي من see.tg) أو null لو مش سليم، وساعتها
  // الصف يرجع لتقدير التعداد. التحقق ضد t المعروض وقت العرض نفسه (مش t بتاع see
  // وقت الجلب): لو الحي طبّق t أصغر من cr الرقم بيترفض هنا. ومش ضد issued لأن
  // تعداد see ممكن يتأخر عن الجديد وcr يعدّي i بصدق، فالحد الصادق هو t.
  // الصفر المثبت رقم سليم وبيبان 0. cru لازم يبقى موجود (epoch بالثواني) عشان
  // الرقم يبان بوقته، وغيابه = مفيش رقم مباشر. وبوابة عمر: cru أقدم من 24 ساعة
  // (إيقاع cols ~3 ساعات، فده توقف توليد/حمل قديم carry-over) أو من المستقبل
  // بأكتر من 120 ثانية (سماح فرق ساعة بس) = رفض ورجوع لتقدير التعداد، عشان رقم
  // قديم ما يفضلش مفضّل للأبد على تعداد أحدث منه.
  if (!g) return null;
  var cr = g.craftCr, cru = g.craftCru;
  if (typeof cr !== 'number' || !isFinite(cr) || Math.floor(cr) !== cr || cr < 0) return null;
  if (typeof t !== 'number' || !isFinite(t) || cr > t) return null;
  if (typeof cru !== 'number' || !isFinite(cru) || Math.floor(cru) !== cru || cru <= 0) return null;
  var nowMs = Date.now();
  if (nowMs - cru * 1000 > 24 * 3600000) return null; // cru قديم: الرقم ما عادش حي
  if (cru * 1000 > nowMs + 120000) return null; // cru من المستقبل = بيانات فاسدة
  return { n: cr, u: cru };
}
function supplyCraftedApi(g, t) {
  // Crafted الدقيق من GiftSniper في رد /api/supply (v142) أو null لو مش سليم،
  // وساعتها الصف يرجع لسلسلة cr/التعداد زي ما هي. التحقق وقت العرض ضد t
  // المعروض نفسه زي cr بالظبط (الحد الصادق هو t، مش issued اللي ممكن يتأخر)،
  // والصفر المثبت رقم سليم وبيبان 0. الثلاثة لازم ييجوا مع بعض: crafted عدد
  // صحيح >= 0، وcraftedSource هو "giftsniper" بعينه، وcraftedAsOf epoch
  // بالمللي ثانية موجود عشان الرقم الدقيق يبان بوقته تحت اسم الصف — أي نقص
  // أو فساد فيهم = مفيش رقم API، مش رقم دقيق من غير مصدر/وقت. وقت من
  // المستقبل بأكتر من 120 ثانية (سماح فرق ساعة بس، زي cru) = بيانات فاسدة،
  // ووقت قبل 2021 بالمللي = ثواني متنكرة في صورة مللي (asOf في نفس الرد
  // بالثواني، فالخلط بين الوحدتين هو الخطر الحقيقي) = رفض برضه.
  // مفيش بوابة عمر قصوى هنا: السيرفر هو اللي بيقرر يبعت الرقم أو null، ووقته
  // باين في الصف بتاريخه لو مش النهاردة فقدمه مش مستخبي أبدًا.
  // بيرجع u بالثواني عشان supplyAsofTxt بياخد ثواني زي باقي أوقات الكارت.
  if (!g) return null;
  var n = g.craftedGs, ms = g.craftedGsAsOf;
  if (g.craftedGsSource !== 'giftsniper') return null;
  if (typeof n !== 'number' || !isFinite(n) || Math.floor(n) !== n || n < 0) return null;
  if (typeof t !== 'number' || !isFinite(t) || n > t) return null;
  if (typeof ms !== 'number' || !isFinite(ms) || Math.floor(ms) !== ms || ms <= 0) return null;
  if (ms < 1609459200000) return null; // قبل 2021-01-01 بالمللي: دي ثواني مش مللي
  if (ms > Date.now() + 120000) return null; // craftedAsOf من المستقبل = بيانات فاسدة
  return { n: n, u: ms / 1000 };
}
function supplyCardHtml(g, seed, asofU) {
  var c = supplyCalc(g, seed); if (!c) return '';
  var pct = function (n) { return nf(n / c.t0 * 100, 1) + '%'; };
  var seg = function (cls, n) { return n > 0 ? '<i class="' + cls + '" style="flex:' + n + ' 1 0"></i>' : ''; };
  var row = function (cls, label, n, extra, prefix) {
    return '<div class="sup-row"><span class="sup-dot ' + cls + '"></span><span class="sup-lb">' + label + (extra || '') + '</span>' +
      '<b class="sup-num">' + (prefix || '') + nf(n, 0) + '</b><span class="sup-pct sup-num">' + pct(n) + '</span></div>';
  };
  // صف Crafted للستة اللي ليهم بذرة بس (v137): غيرهم كارت 3 صفوف.
  // v157: الأحدث وقتًا بين الدقيق والمباشر والتعداد يكسب (مش
  // أولوية مصدر ثابتة تخبي الأحدث)، والتعادل api>direct>census.
  // التعداد دايمًا ≈ وبوقته، والدقيق/المباشر بوقتهما تحت الاسم،
  // ووقت الكارت فوق يفضل وقت i/t بس. مفيش رقم صادق = «—» أو
  // سكيليتون لحد ما جلب التعداد يخلص.
  var craftRow = '';
  if (seed > 0) {
    var pick = craftedFor(g, c.t, c.up);
    if (pick) {
      var craftAsof = supplyAsofTxt(pick.u);
      craftRow = row('sup-craft', t('crafted'), pick.n,
        craftAsof ? '<small class="sup-craft-asof">' + craftAsof + '</small>' : '',
        pick.kind === 'census' ? '≈ ' : '');
    }
    else if (g.crafted !== undefined) {
      craftRow = '<div class="sup-row"><span class="sup-dot sup-craft"></span><span class="sup-lb">' + t('crafted') + '</span>' +
        '<b class="sup-num">—</b><span class="sup-pct sup-num">—</span></div>';
    } else {
      craftRow = '<div class="sup-row"><span class="sup-dot sup-craft"></span><span class="sup-lb">' + t('crafted') + '</span>' +
        '<span class="sup-skel-line" style="min-width:64px"></span><span class="sup-pct"></span></div>';
    }
  }
  // وقت الكارت = وقت i/t المعروض بس (الحي لما يطبّق، وإلا see) — v141:
  // وقت Crafted (GiftSniper أو cru أو تعداد) ما بيشدّش وقت الكارت لورا، ووقته في صفه
  var effU = asofU;
  var asof = supplyAsofTxt(effU);
  // effU = -1 معناها الجلب خلص وفشل ومفيش وقت معروف: مفيش سكيليتون معلّق
  var asofHtml = asof ? '<span class="sup-asof">' + asof + '</span>' : (diagOn() && effU !== -1 ? '<span class="sup-asof sup-skel-line"></span>' : '');
  return '<div class="card sup" id="supcard" data-gid="' + esc(g.id || '') + '">' +
    '<div class="sup-t">' + t('hub_supply') + asofHtml + '</div>' +
    '<div class="sup-nums">' +
      '<div><small>' + t('current_supply') + '</small><b class="sup-num">' + nf(c.t, 0) + '</b></div>' +
      '<div><small>' + t('init_supply') + '</small><b class="sup-num">' + nf(c.t0, 0) + '</b></div>' +
    '</div>' +
    '<div class="sup-bar">' + seg('sup-up', c.up) + seg('sup-not', c.notUp) + seg('sup-burn', c.burned) + '</div>' +
    row('sup-up', t('ab_up'), c.up) + row('sup-not', t('not_upgraded'), c.notUp) + craftRow + row('sup-burn', t('burned'), c.burned) +
    '</div>';
}
function supplySkeletonHtml(g, seed) {
  // سكيليتون في نفس مكان الكارت بالظبط أثناء الجلب الطازج، من غير ما يعطّل الصفحة:
  // 4 صفوف للستة (مع Crafted) و3 لغيرهم، زي الكارت اللي هيحل محله بالظبط
  if (seed === undefined) seed = Gifts.supplySeed(g);
  var skelRow = '<div class="sup-row"><span class="sup-skel-line" style="flex:1"></span></div>';
  return '<div class="card sup" id="supcard" data-gid="' + esc(g.id || '') + '" aria-hidden="true">' +
    '<div class="sup-t">' + t('hub_supply') + (diagOn() ? '<span class="sup-asof sup-skel-line"></span>' : '') + '</div>' +
    '<div class="sup-nums"><div><small>' + t('current_supply') + '</small><span class="sup-skel-num"></span></div>' +
    '<div><small>' + t('init_supply') + '</small><span class="sup-skel-num"></span></div></div>' +
    '<div class="sup-bar sup-skel-bar"></div>' +
    skelRow + skelRow + skelRow + (seed > 0 ? skelRow : '') + '</div>';
}
function supplyFromSee(g, seed, sj) {
  if (!sj || !sj.cols || typeof sj.cols !== 'object') return null;
  var c = sj.cols[supNorm(g.official || g.name)];
  if (!c || typeof c !== 'object') return null;
  var calc = supplyCalc({ issued: c.i, total: c.t, t0: c.t0 }, seed);
  // cr/cru للستة بس بيعدّوا زي ما هما من غير تحقق هنا: التحقق وقت العرض ضد t
  // المعروض، وغيابهم/فسادهم معناه رجوع الصف لتقدير التعداد مش رفض أرقام see
  // كلها. لغير الستة ما بيتنقلوش أصلًا فمفيش cr يتخزّن أو يتعرض
  return calc ? { calc: calc, u: sj.u, cr: seed > 0 ? c.cr : undefined, cru: seed > 0 ? c.cru : undefined } : null;
}
var SUP_FRESH = null; // كاش عام واحد لملف see.json كله (مش لكل مجموعة): dedup + نجاح 60 ثانية + backoff فشل 30 ثانية
function supplyFresh(g, seed, apply) {
  var now = Date.now(), e = SUP_FRESH;
  // نجاح حديث: كل مجموعة تستخرج أرقامها من نفس نسخة الملف، من غير طلب جديد
  if (e && e.sj && now - e.at < 60000) { var d0 = supplyFromSee(g, seed, e.sj); apply(d0); return Promise.resolve(d0); }
  // فشل حديث: backoff 30 ثانية عشان تبديل التابات أثناء عطل ميعملش عاصفة طلبات، وآخر رقم يفضل
  if (e && e.fail && now - e.at < 30000) { apply(null); return Promise.resolve(null); }
  // طلب معلّق: الكل يشترك فيه وكل مجموعة تستخرج نصيبها لما يوصل
  if (e && e.p) return e.p.then(function (sj) { var d = supplyFromSee(g, seed, sj); apply(d); return d; });
  var p = Gifts.jsonFresh('see.json').then(function (sj) {
    if (sj && sj.cols && typeof sj.cols === 'object') { SUP_FRESH = { at: Date.now(), sj: sj }; return sj; }
    SUP_FRESH = { at: Date.now(), fail: true }; return null;
  }).catch(function () { SUP_FRESH = { at: Date.now(), fail: true }; return null; });
  SUP_FRESH = { at: now, p: p };
  return p.then(function (sj) { var d = supplyFromSee(g, seed, sj); apply(d); return d; });
}
function supplyCurU(g) { // وقت الأرقام المعروضة حاليًا أيًا كان مصدرها (حي أو see)، و0 لو مفيش وقت معروف
  if (g && typeof g.supU === 'number' && g.supU > 0) return g.supU;
  if (g && typeof g.seeU === 'number' && g.seeU > 0) return g.seeU;
  return 0;
}
function supplyApplyFresh(g, d) { // نحدّث أوبجكت المجموعة نفسه عشان كل الأسطح تشوف نفس الرقم
  if (!d || !d.calc) return;
  var curU = supplyCurU(g);
  // الأحدث يكسب: see أقدم من أرقام معروضة أحدث (live غالبًا) ما يرجّعش i/t لورا،
  // بيحدّث t0 (الأعلى المعروف) وseeU بس. see بنفس الوقت أو أحدث بيكتب عادي زي v135
  var applyNums = !(curU > 0) || (typeof d.u === 'number' && d.u > 0 && d.u >= curU);
  // t0 معروف فاسد (كسر/نص من لقطة) ما يبوّظش أرقام see الصالحة: بيتحسب بس لو
  // عدد صحيح موجب، وغير كده t0 الطازج هو اللي يمشي
  var knownT0 = (supplyInt(g.t0) && g.t0 > 0) ? g.t0 : 0;
  g.t0 = Math.max(knownT0, d.calc.t0);
  g.seeU = d.u;
  // cr/cru أحدث نسخة see دايمًا، حتى لو i/t بتوعها أقدم من الحي المعروض: مصدر
  // Crafted المباشر هو see.json لوحده، والتحقق منه وقت العرض ضد t الحي لو مطبّق.
  // نسخة see من غير cr (أو بـcr فاسد) بتمسح القديم وترجّع الصف للتعداد/«—»
  g.craftCr = d.cr; g.craftCru = d.cru;
  if (applyNums) {
    g.issued = d.calc.i; g.total = d.calc.t;
    if (typeof d.u === 'number' && d.u > 0) g.supU = d.u;
  } else if (!(typeof g.supU === 'number' && g.supU > 0)) {
    g.supU = curU; // نحفظ وقت الأرقام المعروضة قبل ما seeU يتكتب فوقه بوقت see الأقدم
  }
  // issued اتغيّر: نعيد حساب Crafted من نفس التعداد في كاش الجلب لو وصل قبل see.json
  // (التعداد الخام مش بيتحط على أوبجكت المجموعة عشان ميتسرّبش للقطة localStorage).
  // للستة بس: غيرهم مفيش تعداد أصلًا ولا حالة Crafted بتتلمس
  if (Gifts.supplySeed(g) > 0) {
    var ce = SUP_CRAFT_FRESH[supNorm(g.official || g.name)];
    if (ce && ce.sm) supplyApplyCrafted(g, ce.sm);
  }
  // live وصل قبل see وكان مستني t0 منه (أو see أقدم منه): نجرّب تطبيقه فوق أرقام see دلوقتي
  var le = (typeof SUP_LIVE_FRESH !== 'undefined') ? SUP_LIVE_FRESH[supNorm(g.official || g.name)] : null;
  if (le && le.r) supplyApplyLive(g, Gifts.supplySeed(g), le.r);
}
var SUP_CRAFT_FRESH = {}; // كاش لكل مجموعة لملف see/m بتاعها: dedup + نجاح 60 ثانية + backoff فشل 30 ثانية
function supplyCraftedFresh(g, apply) {
  // Crafted للستة اللي ليهم بذرة بس: غيرهم صفر جلب see/m، وapply ما بيتناداش
  // عشان حالة Crafted على الأوبجكت ما تتلمسش أصلًا
  if (!(Gifts.supplySeed(g) > 0)) return Promise.resolve(null);
  var key = supNorm(g.official || g.name), now = Date.now(), e = SUP_CRAFT_FRESH[key];
  if (e && e.sm && now - e.at < 60000) { apply(e.sm); return Promise.resolve(e.sm); }
  if (e && e.fail && now - e.at < 30000) { apply(null); return Promise.resolve(null); }
  if (e && e.p) return e.p.then(function (sm) { apply(sm); return sm; });
  var p = Gifts.jsonFresh('see/m/' + key + '.json').then(function (sm) {
    if (sm && sm.m && typeof sm.m === 'object') { SUP_CRAFT_FRESH[key] = { at: Date.now(), sm: sm }; return sm; }
    SUP_CRAFT_FRESH[key] = { at: Date.now(), fail: true }; return null;
  }).catch(function () { SUP_CRAFT_FRESH[key] = { at: Date.now(), fail: true }; return null; });
  SUP_CRAFT_FRESH[key] = { at: now, p: p };
  return p.then(function (sm) { apply(sm); return sm; });
}
function supplyApplyCrafted(g, sm) {
  if (!sm) { // الجلب فشل: آخر رقم معروف يفضل طول ما تعداده لسه في حد الطزاجة، غير كده «—»
    var keep = typeof g.crafted === 'number' && typeof g.craftedU === 'number' && Date.now() - g.craftedU * 1000 <= 72 * 3600000;
    if (!keep) { g.crafted = null; g.craftedU = null; }
    return;
  }
  var calc = supplyCraftedCalc(sm, g.issued);
  if (calc) { g.crafted = calc.n; g.craftedU = calc.u; }
  else { g.crafted = null; g.craftedU = null; } // تعداد غايب/ناقص/قديم = «—» بصدق
}
var SUP_LIVE_FRESH = {}; // كاش لكل مجموعة للرقم الحي: dedup + نجاح 60 ثانية + backoff فشل 30 ثانية (rate_limited 60)
var SUP_LIVE_OFF = false; // disabled من السيرفر: إيقاف النداء لباقي الجلسة كلها
var SUP_LIVE_UNSUP = {}; // not_supported لكل مجموعة لوحدها: هي بس اللي تقف لباقي الجلسة، وغيرها بيكمل
function supplyLiveInt(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }
function supplyLiveShape(g, r) {
  // شكل الرد السليم بس (من غير بوابات الوقت/t0): ده اللي بيقرر كاش نجاح ولا backoff فشل.
  // رد سليم الشكل بس مرفوض عند التطبيق (asOf أقدم من المعروض، t فوق t0 المعروف لسه)
  // بيتحفظ في الكاش وبيتعاد فحصه عند كل تطبيق — ممكن يبقى صالح لما see يوصل بـt0 أعلى
  if (!r || r.ok !== true) return false;
  if (!supplyLiveInt(r.i) || !supplyLiveInt(r.t) || !supplyLiveInt(r.t0) || !supplyLiveInt(r.burned) || !supplyLiveInt(r.asOf)) return false;
  if (r.t <= 0 || r.t0 < 0 || r.i < 0 || r.i > r.t || r.burned < 0) return false;
  if (r.asOf <= 0 || r.asOf > Date.now() / 1000 + 120) return false; // asOf ثواني، ومش من المستقبل بأكتر من دقيقتين
  if (r.source !== 'live' && r.source !== 'stale') return false;
  // رد مجموعة تانية بيترفض من اسم المجموعة نفسه؛ slug صيغته مش جزء من العقد فمش بوابة
  if (typeof r.collection === 'string' && r.collection && supNorm(r.collection) !== supNorm(g.official || g.name)) return false;
  return true;
}
function supplyLiveCheck(g, seed, r) {
  // تحقق صارم قبل أي تطبيق: أي فشل = null والـfallback على أرقام see شغال بصمت
  if (!supplyLiveShape(g, r)) return null;
  var curU = supplyCurU(g);
  if (curU > 0 && r.asOf <= curU) return null; // مش أحدث من الأرقام المعروضة: مفيش رجوع لورا
  // t0 الفعّال = أعلى t0 معروف (بذرة، see/لقطة، سيرفر) والمحروق = t0 − t؛ t فوقه = رفض.
  // t0 لقطة فاسد ما بيتحسبش، زي supplyApplyFresh بالظبط
  var knownT0 = (supplyInt(g.t0) && g.t0 > 0) ? g.t0 : 0;
  var t0 = Math.max(+seed || 0, knownT0, r.t0);
  if (r.t > t0) return null;
  var calc = supplyCalc({ issued: r.i, total: r.t, t0: t0 }, seed);
  if (!calc) return null;
  return { i: r.i, t: r.t, t0: t0, asOf: r.asOf, calc: calc };
}
function supplyApplyLive(g, seed, r) {
  var d = supplyLiveCheck(g, seed, r);
  if (!d) return false;
  g.issued = d.i; g.total = d.t; g.t0 = d.t0; g.supU = d.asOf; // seeU ما بيتلمسش: ده وقت see لوحده
  // Crafted بتاع GiftSniper (v142) للستة بس بيتنقل زي ما هو من الرد من غير
  // تحقق هنا: التحقق وقت العرض ضد t المعروض في supplyCraftedApi، وغيابه/فساده
  // (سيرفر قديم، أو null لما المصدر مش متاح) بيمسح أي رقم API قديم ويرجّع
  // الصف لسلسلة cr/التعداد، من غير ما يرفض أرقام الـsupply الحية نفسها.
  // لغير الستة ما بيتنقلش أصلًا فمفيش رقم Crafted يتخزّن أو يتعرض عندهم
  if (seed > 0) {
    g.craftedGs = r.crafted; g.craftedGsAsOf = r.craftedAsOf; g.craftedGsSource = r.craftedSource;
  }
  // cr المباشر ما بيتلمسش هنا: التحقق منه وقت العرض ضد t الحي ده، ولو عدّاه
  // الصف يرجع لتقدير التعداد المعاد حسابه تحت على issued الحي
  // issued اتغيّر: نعيد حساب Crafted من تعداد الكاش لو وصل قبل الحي (للستة بس)
  if (seed > 0) {
    var ce = SUP_CRAFT_FRESH[supNorm(g.official || g.name)];
    if (ce && ce.sm) supplyApplyCrafted(g, ce.sm);
  }
  return true;
}
function supplyLiveFresh(g, seed, apply) {
  // الحي لكل مجموعات الكارت (v137)، مش الستة بس: البذرة بتفرّق صف Crafted بس.
  // مجموعة ملهاش مصدر حي بترجع not_supported وبتقف لوحدها لباقي الجلسة تحت
  var key = supNorm(g.official || g.name), now = Date.now(), e = SUP_LIVE_FRESH[key];
  // برّه Telegram (مفيش initData) أو بعد إيقاف الجلسة أو لمجموعة مش مدعومة: مفيش نداء أصلًا والكارت بأرقام see
  if (SUP_LIVE_OFF || SUP_LIVE_UNSUP[key] || !apiOn()) { apply(null); return Promise.resolve(null); }
  if (e && e.r && now - e.at < 60000) { apply(e.r); return Promise.resolve(e.r); }
  if (e && e.fail && now - e.at < (e.backoff || 30000)) { apply(null); return Promise.resolve(null); }
  // حارس سباق 6 ثواني لحسم الرسم الأول. v157: نتيجة متأخرة بعد
  // الحسم ما بتتخزّنش بس — بتتطبّق وتترسم لو كارت نفس الهدية
  // لسه ظاهر (supplyPaint بيتحقق من gid)، وإلا بتفضل في الكاش.
  var race = function (p) {
    var settled = false;
    p.then(function (r) {
      if (settled && r) { apply(r); supplyPaint(g, seed); }
    });
    return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, 6000); })])
      .then(function (r) { settled = true; apply(r); return r; });
  };
  if (e && e.p) return race(e.p); // طلب معلّق: الكل يشترك فيه
  var p;
  try {
    p = apiPost('/api/supply', { collection: g.official || g.name }, false, { timeoutMs: 6000, noRetry: true });
  } catch (e) { // apiPost رمى قبل ما يرجع وعد: فشل صامت، الرسم ما يتكسرش أبدًا على الحي
    SUP_LIVE_FRESH[key] = { at: Date.now(), fail: true, backoff: 30000 };
    apply(null);
    return Promise.resolve(null);
  }
  p = p.then(function (r) {
    if (r && r.ok === false && r.error === 'disabled') {
      SUP_LIVE_OFF = true; // flag مقفول: صفر نداءات لباقي الجلسة كلها
      SUP_LIVE_FRESH[key] = { at: Date.now(), fail: true, backoff: 30000 };
      return null;
    }
    if (r && r.ok === false && r.error === 'not_supported') {
      SUP_LIVE_UNSUP[key] = true; // مجموعة ملهاش مصدر حي: هي بس اللي تقف لباقي الجلسة، وغيرها بيكمل ينادي
      SUP_LIVE_FRESH[key] = { at: Date.now(), fail: true, backoff: 30000 };
      return null;
    }
    if (supplyLiveShape(g, r)) { SUP_LIVE_FRESH[key] = { at: Date.now(), r: r }; return r; }
    SUP_LIVE_FRESH[key] = { at: Date.now(), fail: true, backoff: (r && r.error === 'rate_limited') ? 60000 : 30000 };
    return null;
  }).catch(function () { SUP_LIVE_FRESH[key] = { at: Date.now(), fail: true, backoff: 30000 }; return null; });
  SUP_LIVE_FRESH[key] = { at: now, p: p };
  return race(p);
}
function supplyScope(g) { // كل مجموعة هدية في نطاق الكارت (v137)؛ البذرة بتفرّق الستة بس
  return Gifts.supplySeed(g);
}
function supplyMountHtml(g) {
  var seed = Gifts.supplySeed(g);
  // أرقام لقطة صالحة بتترسم فورًا بوقتها أثناء انتظار الطازج — مفيش استبدال بسكيليتون
  if (supplyCalc(g, seed)) return supplyCardHtml(g, seed, supplyCurU(g) || g.seeU);
  // أرقام لسه مش معروفة/غير صالحة: سكيليتون في مكان الكارت لحد ما see الطازج
  // يحسم، وsupplyMount بيمسحه لو الحسم فشل ومفيش أرقام صالحة معروفة
  return supplySkeletonHtml(g, seed);
}
function supplyPaint(g, seed) {
  // رسم ذري في نفس #supcard وبنفس البنية: الأرقام والشريط والوقت بيتبدلوا من غير قفز layout.
  // وقت الكارت = وقت الأرقام المعروضة (supU/seeU) بس، ووقت Crafted في صفه لو تقدير (v141)
  var el = $('#supcard');
  if (!el || el.dataset.gid !== String(g.id || '')) return false; // المستخدم مشي أو بدّل تاب
  if (!supplyCalc(g, seed)) return false; // لسه سكيليتون: الأرقام متخزّنة وهتبان لما مصدر يحسم
  el.outerHTML = supplyCardHtml(g, seed, supplyCurU(g) || g.seeU);
  supplyDropDupRows();
  // صفحة إحصائيات v143: الجريد بيكرر أرقام supply، فيتحدّث مع الكارت
  // في نفس اللحظة عشان المحروق/الحالي ميبقوش رقمين مختلفين في صفحة واحدة
  if (typeof GST !== 'undefined' && GST.id === g.id && S.view && S.view.type === 'gstats') paintGstatsBody(g);
  return true;
}
function supplyDropDupRows() { // صفوف Overview المكررة (minted/init/burned) بتتشال لما الكارت يظهر
  var rows = document.querySelectorAll('#ovc [data-supdup]');
  for (var i = 0; i < rows.length; i++) rows[i].remove();
}
function supplyMount(g) {
  var seed = supplyScope(g); if (seed < 0) return;
  // صفوف Overview المكررة بتتشال بس لما الكارت يترسم فعلًا، مش مع السكيليتون
  if (supplyCalc(g, seed)) supplyDropDupRows();
  var seeDone = false, seeOk = false, liveDone = false;
  // الحسم النهائي بيستنى المصدرين (see والحي، وكلاهما لكل مجموعة): نجاح أي
  // واحد بيرسم فورًا، وفشل واحد
  // لوحده ما يمسحش السكيليتون ولا يختم الوقت طول ما التاني لسه شغال (الحي مهلته 6 ثواني)
  function settle() {
    var el = $('#supcard');
    if (!el || el.dataset.gid !== String(g.id || '')) return;
    if (supplyCalc(g, seed)) {
      // المصدرين خلصوا وsee فشل ومفيش وقت معروف: آخر رقم معروف يفضل من غير سكيليتون معلّق
      if (seeDone && liveDone && !seeOk && !supplyCurU(g) && !g.seeU) g.seeU = -1;
      supplyPaint(g, seed);
    } else if (seeDone && liveDone) {
      el.remove(); // see فشل/غايب ومفيش أرقام صالحة معروفة: مفيش كارت، وصفوف Overview المكررة تفضل زي ما هي
    }
  }
  supplyFresh(g, seed, function (d) {
    seeDone = true; seeOk = !!(d && d.calc);
    if (seeOk) supplyApplyFresh(g, d); // جواه إعادة فحص الحي المكاش فوق أرقام see
    settle();
  });
  // تعداد Crafted بييجي بالتوازي من see/m للستة بس (البوابة جوه supplyCraftedFresh)،
  // ووصوله بيرسم الكارت من جديد في نفس مكانه
  supplyCraftedFresh(g, function (sm) {
    supplyApplyCrafted(g, sm);
    supplyPaint(g, seed);
  });
  // الرقم الحي بالتوازي معاهم لكل مجموعة: نجاحه بيبدّل الأرقام والوقت ذريًا،
  // وفشله صامت تمامًا والكارت يفضل بأرقام see
  supplyLiveFresh(g, seed, function (r) {
    liveDone = true;
    if (r) supplyApplyLive(g, seed, r);
    settle();
  });
}
function renderAboutTab(g) {
  return function (box, st, alive) {
    Promise.all([loadHub(), Gifts.models(g.id).catch(function () { return []; }), Gifts.salesRows(g, 'all').catch(function () { return { rows: [] }; })]).then(function (r) {
      if (!alive()) return;
      var h = r[0], ms = r[1] || [], sr = r[2].rows || [], rows = [];
      if (g.issued) rows.push([t('minted'), nf(g.issued, 0) + ' / ' + nf(g.total, 0)]);
      // نسبة الترقية من العرض الأصلي (t0) زي كارت Supply لما فيه حرق، وإلا من الحالي زي ما هي
      if (g.issued && g.total) rows.push([t('ab_up'), nf(g.issued / (g.t0 && g.t0 > g.total ? g.t0 : g.total) * 100, 1) + '%']);
      if (g.floor != null && g.issued) rows.push([t('market_cap'), gvBig(g.floor * g.issued)]);
      // المحروق = العرض الأصلي (t0) − الحالي (t) من see.json؛ يظهر دايمًا للمدموجة: 0 لو المصدر أثبته، و— لو لسه مش في المصدر
      if (g.t0 && g.total && g.t0 >= g.total) rows.push([t('burned'), nf(g.t0 - g.total, 0) + (g.t0 > g.total ? ' (' + nf((g.t0 - g.total) / g.t0 * 100, 1) + '%)' : '')]);
      else if (g.merged) rows.push([t('burned'), '—']);
      var c = h && h.cols && h.cols[g.name];
      if (c) { var n = 0, v = 0; Object.keys(c).forEach(function (m) { var a = c[m].all || c[m].d30 || c[m].d7; if (a) { n += a[0]; v += a[1]; } }); if (n) rows.push([t('ab_rec'), nf(n, 0) + ' · ' + hubMoney(v)]); }
      if (g.floor != null && g.c7 != null) rows.push(['7d', pill(g.c7)]);
      if (g.floor != null && g.c30 != null) rows.push(['30d', pill(g.c30)]);
      var html = '<div class="card">' + rows.map(function (x) { return '<div class="kv"><span>' + x[0] + '</span><span>' + x[1] + '</span></div>'; }).join('') + '</div>';
      var ks = g.markets ? Object.keys(g.markets).filter(function (k) { var m = g.markets[k]; return m && typeof m === 'object' && m.p > 0; }).sort(function (x, y) { return g.markets[x].p - g.markets[y].p; }) : [];
      if (ks.length) {
        var bp = g.markets[ks[0]].p;
        html += '<div class="vt" style="margin:12px 4px 6px">' + t('ab_buy') + '</div><div class="card">' + ks.map(function (k, i) {
          var m = g.markets[k];
          return '<div class="kv"><span>' + mkTag(k, GS_MKN[k] || Gifts.marketLabel[k]) + (i === 0 ? ' ★' : '') + (diagOn() && m.stale ? ' <small style="opacity:.6">(' + t('floor_stale') + ')</small>' : '') + (m.n != null ? ' <small style="opacity:.6">' + nf(m.n, 0) + '</small>' : '') + '</span><span>' + gv(m.p) + (i && bp > 0 ? ' <small class="up-t">+' + ((m.p - bp) / bp * 100).toFixed(1) + '%</small>' : '') + '</span></div>';
        }).join('') + '</div>';
      } else if (g.floor == null) {
        html += '<div class="vt" style="margin:12px 4px 6px">' + t('ab_buy') + '</div><div class="card"><div class="kv"><span>' + t('by_market') + '</span><span>' + t('no_listings_yet') + '</span></div></div>';
      }
      if (diagOn() && h && h.since) html += '<div class="note">' + t('ab_note') + ' ' + esc(fmtDate(h.since)) + '</div>';
      // تجميع من المبيعات المسجلة: موديلات / خلفيات / رموز / أزواج
      var agg = { m: {}, b: {}, y: {}, p: {} };
      function put(o, k, x, extra) { if (!k) return; var a = o[k] || (o[k] = { n: 0, v: 0, lo: 1e18, last: 0, lp: null, x: extra }); a.n++; a.v += x[1]; if (x[1] < a.lo) a.lo = x[1]; if (x[0] > a.last) { a.last = x[0]; a.lp = x[1]; } }
      sr.forEach(function (x) { put(agg.m, x[4], x); put(agg.b, x[5], x); put(agg.y, x[6], x); if (x[4] && x[5]) put(agg.p, x[4] + ' · ' + x[5], x, x[5]); });
      var mf = {}; ms.forEach(function (m) { mf[m.name] = m; if (!agg.m[m.name]) agg.m[m.name] = { n: 0, v: 0, lo: 1e18, last: 0, lp: null }; });
      var tabs = [['m', 'models'], ['b', 'ab_bd'], ['y', 'ab_sy'], ['p', 'ab_pairs']];
      var T = { k: 'm', s: 'price' };
      html += '<div class="hubtabs" id="abt" style="margin-top:12px">' + tabs.map(function (x) { return '<button data-k="' + x[0] + '" class="' + (x[0] === 'm' ? 'on' : '') + '">' + t(x[1]) + '</button>'; }).join('') + '</div>' +
        '<div style="display:flex;gap:6px;margin:8px 0"><input id="abq" placeholder="' + t('search') + '" style="flex:1"><select id="abs"><option value="price">' + t('ab_s_price') + '</option><option value="n">' + t('ab_s_n') + '</option><option value="cap">' + t('ab_s_cap') + '</option><option value="rar">' + t('ab_s_rar') + '</option></select></div><div id="abl"></div><div class="note">' + t('ab_hint') + '</div>';
      box.innerHTML = html;
      function paint() {
        var s = ($('#abq').value || '').trim().toLowerCase(), o = agg[T.k], list = Object.keys(o).filter(function (k) { return !s || k.toLowerCase().indexOf(s) >= 0; }).map(function (k) {
          var a = o[k], m = T.k === 'm' ? mf[k] : null, fl = m && m.floor != null ? m.floor : (a.n ? a.lo : null);
          var rar = m ? (m.tier ? TIERN[m.tier] : m.rarity) : null, rn = typeof rar === 'number' ? rar : null;
          var sup = m && m.actual != null ? m.actual : null;
          return { k: k, a: a, fl: fl, m: m, rar: rar, rn: rn, cap: fl != null && sup != null && g.issued ? fl * sup / 1000 * g.issued : (fl != null ? fl * a.n : 0) };
        });
        var by = $('#abs').value;
        list.sort(function (x, y) {
          if (by === 'n') return y.a.n - x.a.n;
          if (by === 'cap') return y.cap - x.cap;
          if (by === 'rar') return (x.rn == null ? 1e9 : x.rn) - (y.rn == null ? 1e9 : y.rn);
          return (y.fl == null ? -1 : y.fl) - (x.fl == null ? -1 : x.fl);
        });
        $('#abl').innerHTML = list.slice(0, 80).map(function (z) {
          var sub = z.a.n ? z.a.n + ' ' + t('sales_count') + (diagOn() ? ' · ' + t('recorded') : '') + (z.rar != null ? ' · ' + (typeof z.rar === 'string' ? z.rar : (Math.round(z.rar) / 10) + '%') : '') : (z.rar != null ? (typeof z.rar === 'string' ? z.rar : (Math.round(z.rar) / 10) + '%') : '');
          var lead = T.k === 'b' ? '<span class="gst sm" data-bd="' + esc(z.k.toLowerCase()) + '" style="width:36px;height:36px;border-radius:50%;flex:none"></span>' : (T.k === 'p' ? '<span class="gst sm" data-bd="' + esc(String(z.a.x || '').toLowerCase()) + '" style="width:36px;height:36px;border-radius:50%;flex:none"></span>' : '');
          var right = '<span>' + (z.fl != null ? gv(z.fl) : (T.k === 'm' ? t('no_listings_yet') : '—')) + '</span>';
          var inner = lead + '<span class="nm"><b>' + esc(z.k) + '</b><br><small style="opacity:.6">' + sub + '</small></span>' + right;
          return T.k === 'm' ? giftRowHtml(g, z.k, '<span class="nm"><b>' + esc(z.k) + '</b><br><small style="opacity:.6">' + sub + '</small></span>', right, 'model') : '<div class="row">' + inner + '</div>';
        }).join('') || '<div class="empty">' + t('no_models') + '</div>';
        applyBd(); bdColors().then(applyBd);
      }
      $('#abq').oninput = paint; $('#abs').onchange = paint;
      $('#abt').onclick = function (ev) { var b = ev.target.closest('button'); if (!b) return; T.k = b.dataset.k; [].forEach.call($('#abt').children, function (c2) { c2.classList.toggle('on', c2 === b); }); paint(); };
      paint();
    });
  };
}
function renderVolTab(g, model) {
  return function (box, st, alive) {
    // v157: 24س/7أيام للمجموعة كل الأسواق من colstats (نفس
    // الإحصائيات)؛ المحلي 800 عملية بس فهو عيّنة موسومة، ولسوق
    // بعينه أو نموذج مفيش colstats أصلًا فكله موسوم مسجّل/جزئي
    Promise.all([Gifts.salesRows(g, st.market, model),
      (!model && st.market === 'all') ? loadColStats() : Promise.resolve(null)]).then(function (z) {
      var r = z[0];
      if (!alive()) return;
      var cs = (!model && st.market === 'all') ? colStatOf(g) : null;
      if (!r.rows.length && !cs) { box.innerHTML = '<div class="empty">' + t('no_sales') + '</div>'; return; }
      var v = Gifts.volume(r.rows);
      var winSec = { d1: 86400, d7: 604800, d30: 2592000, all: 0 };
      var cards = [['w24', 'd1'], ['w7', 'd7'], ['w30', 'd30'], ['w_all', 'all']].map(function (w) {
        var x = v[w[1]], vol = x.vol, n = x.n, avg = x.avg, label = '';
        if (cs && w[1] === 'd1' && cs.v1 != null && cs.c1 != null) {
          vol = +cs.v1; n = +cs.c1; avg = n ? vol / n : 0;
          label = CS.data && CS.data.at ? volAtTxt(CS.data.at) : '';
        } else if (cs && w[1] === 'd7' && cs.v7 != null && cs.c7 != null) {
          vol = +cs.v7; n = +cs.c7; avg = n ? vol / n : 0;
          label = CS.data && CS.data.at ? volAtTxt(CS.data.at) : '';
        } else {
          label = diagOn() ? (salesWindowPartial(r.rows, r.all, winSec[w[1]]) ? t('rec_partial') : t('recorded')) : '';
        }
        return '<div class="vc"><small>' + t(w[0]) + '</small><b>' + gvBig(vol) + '</b><span>' + nf(n, 0) + ' ' + t('sales_count') + '</span>' +
          (n ? '<span>' + t('avg_price') + ' ' + gv(avg) + '</span>' : '') +
          (label ? '<span>' + esc(label) + '</span>' : '') + '</div>';
      }).join('');
      var keys = Object.keys(v.by).sort(function (a, b) { return v.by[b].vol - v.by[a].vol; }), mx = keys.length ? v.by[keys[0]].vol : 1;
      var bars = keys.map(function (k) {
        return '<div class="vb"><div class="vbh"><span>' + esc(mktName(k)) + '</span><b>' + gvBig(v.by[k].vol) + '</b><span>' + v.by[k].n + '</span></div><div class="vbar"><i style="width:' + Math.max(3, v.by[k].vol / mx * 100).toFixed(0) + '%"></i></div></div>';
      }).join('');
      var snTxt = salesNote(r);
      box.innerHTML = (snTxt ? '<div class="note">' + esc(snTxt) + '</div>' : '') + '<div class="vgrid">' + cards + '</div>' +
        (keys.length ? '<div class="card" style="padding:10px 14px"><div class="vt">' + t('vol_by_market') + (diagOn() ? ' · ' + t('recorded') : '') + '</div>' + bars + '</div>' : '');
    });
  };
}
/* ---------- v165: وقت نسبي للمبيعات + أعلى/أدنى تاريخي ----------
   الوقت النسبي لصفوف تاب المبيعات وصف «آخر عملية بيع» بس:
   «30 minutes ago» / «منذ ٣٠ دقيقة» (أرقام عربية مشرقية في
   العربي، وصيغ جمع صحيحة ar/ru) / «30 минут назад»، دقائق/
   ساعات/أيام، وأقل من دقيقة «just now». التاريخ المضبوط
   بيضل في title. باقي fmtDate في التطبيق زي ما هي.
   الأعلى/الأدنى في Overview (هدية وموديل) زي المنافس:
   تسمية + سعر GEM أخضر/أحمر + تاريخ «27 Dec 2026»،
   والتسمية بتقول «منذ {تاريخ بداية البيانات}» لما البداية
   معروفة عشان «تاريخي» ما تبقاش ادعاء أقدم من تسجيلنا.
   الدمج من 3 أرجل، وكل رجل غايبة/فاسدة بتتسقط لوحدها:
   (أ) meta.extremes من /api/floorhist 6M كل الأسواق
   {high:{price,t},low:{price,t},since,n,basis:'exact'} —
   بتتستهلك دفاعيًا وممكن تكون غايبة خالص لحد ما الباك إند
   يضيفها؛ (ب) سلسلة Gifts.series 6M فلور كل الأسواق:
   meta.extHigh/extLow من data.js (إغلاقات بعد تخطي طبعات
   الاكتشاف القيادية بعدد chartBase skipped نفسه)، ولو
   الميتا دي غايبة بنحسب من إغلاقات الشموع بنفس chartBase؛
   meta.peak/trough الخام ممنوع يتقرأ هنا لأنه شايل طبعة
   الاكتشاف (Creamy ‏1100)؛ (ج) الفلور الحي الحالي، وده
   بيوسّع جانب تاريخي معروف بس: لو جانب القمة التاريخي
   غايب أو اتسقط كاكتشاف، الحي ما بيتحوّلش «أعلى تاريخي»
   من عنده (القمة الحقيقية مجهولة ساعتها، فالصف بيتحذف).
   حارس الاكتشاف لرجل الباك إند بس (رجل السلسلة مستقرّة
   أصلًا بـchartBase، والحي حالي): قمة باك إند أكبر من
   10× المرجع (الفلور الحي، وإلا قمة السلسلة المستقرّة)
   ووقتها في أول 48 ساعة من بداية تسجيل الباك إند نفسه
   (since بتاعه، وإلا بداية السلسلة) بتتسقط كطبعة اكتشاف،
   وبالمثل قاع أصغر من المرجع/10 في نفس النافذة. قمة
   حقيقية قديمة بعد انهيار (مش قيادية) بتفضل، وقمة قيادية
   مستدامة بترجع من رجل السلسلة لأن chartBase ما بيتخطاش
   مستوى مستدام. مفيش رجل تاريخ = مفيش صفوف (الحي لوحده
   هو الفلور نفسه، مش «تاريخي»)، وجانب من غير مرشح صالح
   بيتحذف، وقمة أصغر من قاع = بيانات متناقضة = مفيش صفوف.
   مفيش رقم مخترع أبدًا. */
function relDigits(n) {
  var s = String(n);
  if (S.lang !== 'ar') return s;
  return s.replace(/[0-9]/g, function (d) {
    return '٠١٢٣٤٥٦٧٨٩'[+d];
  });
}
function relFormKey(unit, n) {
  if (S.lang === 'ar') {
    if (n === 1) return 'rel_' + unit + '_one';
    if (n === 2) return 'rel_' + unit + '_two';
    if (n >= 3 && n <= 10) return 'rel_' + unit + '_few';
    if (unit === 'day' && n >= 100) return 'rel_day_big';
    return 'rel_' + unit;
  }
  if (S.lang === 'ru') {
    var d10 = n % 10, d100 = n % 100;
    if (d10 === 1 && d100 !== 11) return 'rel_' + unit + '_one';
    if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) {
      return 'rel_' + unit + '_few';
    }
    return 'rel_' + unit;
  }
  return n === 1 ? 'rel_' + unit + '_one' : 'rel_' + unit;
}
function relTimeTxt(ts, nowSec) {
  var t0 = +ts;
  if (!isFinite(t0) || t0 <= 0) return '';
  if (t0 > 1e12) t0 = Math.floor(t0 / 1000);
  var now = nowSec != null ? +nowSec : Math.floor(Date.now() / 1000);
  var sec = now - t0;
  // أقل من دقيقة، أو وقت مستقبلي بانحراف ساعة: «دلوقتي»
  if (!(sec >= 60)) return t('rel_now');
  var n, unit;
  if (sec < 3600) { n = Math.floor(sec / 60); unit = 'min'; }
  else if (sec < 86400) { n = Math.floor(sec / 3600); unit = 'hour'; }
  else { n = Math.floor(sec / 86400); unit = 'day'; }
  return t(relFormKey(unit, n)).replace('{n}', relDigits(n));
}
function extDateTxt(ts) {
  return new Date(ts * 1000).toLocaleDateString('en-GB', {
    timeZone: 'Africa/Cairo', day: 'numeric', month: 'short',
    year: 'numeric'
  });
}
function extTs(v, now) {
  var t0 = +v;
  if (!isFinite(t0) || t0 <= 0) return null;
  if (t0 > 1e12) t0 = Math.floor(t0 / 1000);
  t0 = Math.floor(t0);
  if (t0 > now + 120) return null;
  return t0;
}
function extCand(price, ts, now, src) {
  var p = +price, t0 = extTs(ts, now);
  if (!isFinite(p) || !(p > 0) || t0 == null) return null;
  return { price: p, t: t0, src: src };
}
function extBackendLeg(fh, now) {
  var meta = fh && fh.meta && typeof fh.meta === 'object' ? fh.meta : null;
  var ex = meta && meta.extremes && typeof meta.extremes === 'object'
    ? meta.extremes : null;
  if (!ex) return null;
  if (ex.n != null && !(+ex.n >= 1)) return null;
  var hi = ex.high && typeof ex.high === 'object'
    ? extCand(ex.high.price, ex.high.t, now, 'backend') : null;
  var lo = ex.low && typeof ex.low === 'object'
    ? extCand(ex.low.price, ex.low.t, now, 'backend') : null;
  if (!hi && !lo) return null;
  return { high: hi, low: lo, since: extTs(ex.since, now) };
}
function extSeriesLeg(ser, now) {
  if (!ser || typeof ser !== 'object') return null;
  var meta = ser.meta && typeof ser.meta === 'object' ? ser.meta : {};
  var since = extTs(meta.availableFrom, now);
  var hi = extCand(meta.extHigh, meta.extHighAt, now, 'series');
  var lo = extCand(meta.extLow, meta.extLowAt, now, 'series');
  if (hi || lo) {
    if (since == null) since = extTs(meta.extSince, now);
    return { high: hi, low: lo, since: since };
  }
  // احتياطي لو data.js أقدم من meta.ext*: إغلاقات الشموع بس
  // (high/low الشمعة ممكن يشيلوا طبعة اكتشاف جوه أول باكيت
  // مستقر) وبنفس عدد تخطي chartBase للقياديين
  var pts = [];
  (Array.isArray(ser) ? ser : []).forEach(function (x) {
    if (x && isFinite(x.time) && isFinite(x.close) && x.close > 0) {
      pts.push({ t: Math.floor(x.time), v: +x.close });
    }
  });
  if (!pts.length) return null;
  pts.sort(function (a, b) { return a.t - b.t; });
  var skipped = 0;
  var cb = Gifts && Gifts._t && Gifts._t.chartBase;
  if (cb) {
    var b = cb(pts);
    if (b && b.skipped > 0) skipped = Math.min(b.skipped, pts.length - 1);
  }
  pts.slice(skipped).forEach(function (p) {
    var c = extCand(p.v, p.t, now, 'series');
    if (!c) return;
    if (!hi || c.price > hi.price) hi = c;
    if (!lo || c.price < lo.price) lo = c;
  });
  if (!hi && !lo) return null;
  if (since == null) since = extTs(pts[0].t, now);
  return { high: hi, low: lo, since: since };
}
function extLiveCand(g, mdl) {
  if (mdl) {
    var lm = g && g._lmf && g._lmf[mdl];
    return lm && lm.floor > 0 && lm.at
      ? { price: lm.floor, t: Math.floor(lm.at / 1000) } : null;
  }
  return g && g.floorLive && g.floor > 0 && g.floorAt
    ? { price: g.floor, t: Math.floor(g.floorAt / 1000) } : null;
}
function extOvRows(fh, ser, live, nowSec) {
  var now = nowSec != null ? +nowSec : Math.floor(Date.now() / 1000);
  var back = extBackendLeg(fh, now);
  var sleg = extSeriesLeg(ser, now);
  if (!back && !sleg) return [];
  var since = null;
  [back, sleg].forEach(function (l) {
    if (l && l.since != null && (since == null || l.since < since)) {
      since = l.since;
    }
  });
  var liveC = live ? extCand(live.price, live.t, now, 'live') : null;
  var refHi = liveC ? liveC.price
    : (sleg && sleg.high ? sleg.high.price : null);
  var refLo = liveC ? liveC.price
    : (sleg && sleg.low ? sleg.low.price : null);
  var backHi = back ? back.high : null;
  var backLo = back ? back.low : null;
  var backSince = back && back.since != null ? back.since : since;
  var leading = function (c) {
    return !!(c && backSince != null && c.t >= backSince - 120 &&
      c.t - backSince <= 172800);
  };
  if (backHi && refHi && backHi.price > refHi * 10 && leading(backHi)) {
    backHi = null;
  }
  if (backLo && refLo && backLo.price * 10 < refLo && leading(backLo)) {
    backLo = null;
  }
  var pick = function (cands, isHigh) {
    var best = null;
    cands.forEach(function (c) {
      if (!c) return;
      if (!best || (isHigh ? c.price > best.price
        : c.price < best.price)) best = c;
    });
    return best;
  };
  var hiHist = pick([backHi, sleg && sleg.high], true);
  var loHist = pick([backLo, sleg && sleg.low], false);
  var hi = hiHist ? pick([hiHist, liveC], true) : null;
  var lo = loHist ? pick([loHist, liveC], false) : null;
  if (hi && lo && hi.price < lo.price) return [];
  var row = function (key, sinceKey, c, cls) {
    var label = since != null
      ? t(sinceKey).replace('{d}', extDateTxt(since)) : t(key);
    return [label, '<span class="extv"><span class="' + cls + '">' +
      GEM + nf(c.price, 2) + '</span> <small style="opacity:.6">' +
      esc(extDateTxt(c.t)) + '</small></span>'];
  };
  var rows = [];
  if (hi) rows.push(row('ath', 'ath_since', hi, 'up-t'));
  if (lo) rows.push(row('atl', 'atl_since', lo, 'down-t'));
  return rows;
}
/* v159: تاريخ فلور كثيف لكل الهدايا والموديلات من
   POST /api/floorhist لو متاح. التهدئة لكل مفتاح
   (مجموعة/موديل/سوق/مدى) لوحده (blocker 5) — فشل هدية أو
   موديل ما بيقفلش الكثيف على الباقيين: معطّل = 30 دقيقة
   للمفتاح ده، rate_limited = Retry-After اللي apiPost
   بيمرّره من الهيدر (سقف 15 دقيقة، وغيابه = دقيقتين)، أي
   فشل تاني = 5 دقايق للمفتاح ده. رد ok فاضي (points:[])
   مش فشل ومفيش تهدئة ولا كاش سلبي: النقطة ممكن تتسجل بعد
   طلب الـdemand على طول، فالفتح/التحديث الجاي بيطلب تاني.
   v162: رد شايل backfill معلّق (meta.backfill/pending،
   التطبيع في data.js backfillMeta) بيترجع زي ما هو حتى لو
   points فاضية — الحالة نفسها هي المعلومة — ومبيتحطش في
   كاش الـ30 ثانية أبدًا، وإلا إعادة الجلب الواحدة بعد
   المهلة كانت هتقرأ نفس الرد المعلّق من الكاش ومتشوفش
   التاريخ اللي اتملأ. وفي كل الحالات الشارت بيرجع
   للقطات + الحي من غير ما يقع. كاش نجاح 30 ثانية لكل
   مفتاح ودمج طلبات متزامنة. */
var FH = { cache: {}, cool: {} };
function floorHistFetch(g, model, market, tf) {
  if (!apiOn()) return Promise.resolve(null);
  var range = tf === '1D' ? '24H' : tf === '1W' ? '7D' : tf;
  if (['24H', '3D', '7D', '1M', '3M', '6M'].indexOf(range) < 0) return Promise.resolve(null);
  var col = g.official || g.name;
  var key = col + '|' + (model || '') + '|' + market + '|' + range;
  if (Date.now() < (FH.cool[key] || 0)) return Promise.resolve(null);
  var c = FH.cache[key];
  if (c && c.p) return c.p;
  if (c && c.data && Date.now() - c.at < 30000) return Promise.resolve(c.data);
  var body = { collection: col, market: market, range: range };
  if (model) body.model = model;
  var p = apiPost('/api/floorhist', body, false, { timeoutMs: 8000, noRetry: true })
    .then(function (r) {
      if (r && r.ok && Array.isArray(r.points)) {
        delete FH.cool[key];
        var bf = Gifts._t && Gifts._t.backfillMeta
          ? Gifts._t.backfillMeta(r) : null;
        if (bf && bf.pending) {
          // معلّق: يترجع حتى لو فاضي، ومن غير كاش 30 ثانية
          FH.cache[key] = { at: 0, data: null, p: null };
          return r;
        }
        var data = r.points.length ? r : null; // ok فاضي: لا تهدئة ولا كاش سلبي
        FH.cache[key] = { at: data ? Date.now() : 0, data: data, p: null };
        return data;
      }
      var err = String((r && r.error) || '');
      var coolMs;
      if (err.indexOf('disabled') >= 0 || err === 'not_enabled') coolMs = 1800000;
      else if (err === 'rate_limited') {
        var ra = +(r && (r.retry_after || r.retryAfter)) || 120;
        coolMs = Math.min(900, Math.max(1, ra)) * 1000;
      } else coolMs = 300000;
      FH.cool[key] = Date.now() + coolMs;
      FH.cache[key] = { at: 0, data: null, p: null }; // التهدئة هي الحارس، مش كاش 30ث
      return null;
    }).catch(function () {
      FH.cool[key] = Date.now() + 300000;
      FH.cache[key] = { at: 0, data: null, p: null };
      return null;
    });
  FH.cache[key] = { at: c ? c.at : 0, data: c ? c.data : null, p: p };
  return p;
}
function giftChartCfg(g, o) {
  var modes = ['floor', 'sales'].concat(!o.isModel && g.points && g.points.length > 1 ? ['frag'] : []);
  // v162: إعادة جلب واحدة بعد backfill معلّق، لكل سوق+مدى
  // في صفحة الموديل دي — المفتاح بيتحجز وقت الجدولة، فلو
  // الرد التاني لسه معلّق مفيش حلقة إعادة جلب، والتبديل
  // لمدى/سوق تاني له فرصته الواحدة بتاعته
  var backfillRefetched = {};
  return {
    imgHtml: '<span data-act="aniview" data-col="' + esc(g.name) + '" data-model="' + esc(o.isModel ? o.model : '') + '">' + gImg(g, o.isModel ? o.model : null, 'lg sq') + '</span>',
    // v162: هيدر صفحة الموديل اسم الموديل بس، مش الهدية+الموديل
    // (اسم الهدية لسه في Overview وفي نص المشاركة زي ما هو)
    title: o.isModel ? o.model : o.name,
    // الندرة بتتوصل للهيدر فعلًا (كانت بتتحسب في vGift وتضيع هنا)
    sub: o.isModel ? (o.rarity || '') : (g.supply ? fmtBig(g.supply) : ''),
    price: o.floor != null ? gv(o.floor) : t('no_listings_yet'), chg: o.floor != null ? o.chg : null,
    giftChart: true, isModel: !!o.isModel,
    // v164: مشاهدات الصفحة دي بالذات — هدية لوحدها، أو
    // هدية+موديل في صفحة الموديل (نفس تسمية الباك إند)
    viewsGift: g.official || g.name,
    viewsModel: o.isModel ? o.model : '',
    // v155: الافتراضي 24H زي المرجع، للهدية والموديل
    tfs: GTFS2, tf: '1D', curToggle: true, fname: g.name + (o.isModel ? '-' + o.model : ''), modes: modes, mode: modes[0], markets: true,
    ovAsync: o.ovAsync,
    priceTxt: o.floor != null ? (S.cur === 'gem' ? '💎 ' + nf(o.floor, 2) : '$' + nf(o.floor * Gifts.tonUsd, 2)) : '',
    imgUrls: function () { return Gifts.exportImgs(g, o.isModel ? o.model : null); },
    subTxt: function (st) { return t('mode_' + st.mode) + (st.mode !== 'frag' ? ' · ' + mktName(st.market) : ''); },
    fetch: function (tf, st) {
      // v155: كل المدى أصلي من data.js بما فيه 3D — الخطوة
      // التكيفية وmeta.chg/base بتوع النافذة المطلوبة نفسها،
      // مفيش طلب 1W وقصّ في الواجهة زي نسخة الـUI الأولى
      // v156: وضع الفلور بيستنى الفلور الحي بتاع لحظة الفتح قبل قراءة
      // السلسلة (هدية أو نموذج، كل الأسواق أو سوق بعينه — البحث الحي
      // بيجيب كل الأسواق مرة واحدة)، فآخر نقطة وحبة «من كام» بوقت
      // الفتح نفسه مش بوقت آخر لقطة تاريخ. سقف الانتظار 8 ثواني عشان
      // الشارت ما يعلّقش لو المصدر بطيء؛ ولو الحي وصل بعدها بيرسم
      // تاني مرة واحدة بنفس المدى والسوق والوضع.
      if (st.mode !== 'floor' || Gifts.mode !== 'live') {
        return Gifts.series(g, { mode: st.mode, market: st.market, model: o.model, tf: tf });
      }
      var drawnAt = liveFloorAtMs(g, o.model);
      var seriesStarted = false;
      // قيم بدائية + هوية الهدية/النموذج: st هو S.cpState نفسه وبيتعدّل
      // في مكانه، فالمقارنة بيه مقارنة الكائن بنفسه ومش حارس أصلًا
      var wantMode = st.mode, wantMarket = st.market;
      var wantFname = g.name + (o.isModel ? '-' + o.model : '');
      var startedAt = Date.now();
      var liveP = liveFloorNow(g, o.model);
      liveP.then(function (ok) {
        if (ok && o.ov && o.ov[0]) {
          var liveV = o.model ? (g._lmf && g._lmf[o.model] && g._lmf[o.model].floor) : g.floor;
          if (liveV > 0) o.ov[0][1] = gv(liveV);
        }
        // وصل قبل ما السلسلة تتقرأ = داخل فيها أصلًا، مفيش رسم تاني
        if (!seriesStarted || !ok || liveFloorAtMs(g, o.model) <= drawnAt) return;
        if (Date.now() - startedAt > 30000) return;
        if (!S.cp || !S.cp.giftChart || S.cp.gid !== g.id || S.cp.fname !== wantFname) return;
        if (!S.cpState || S.cpState.tab !== 'price') return;
        if (S.cpState.mode !== wantMode || S.cpState.market !== wantMarket || S.cpState.tf !== tf) return;
        if (!$('#chart')) return;
        drawCP();
      });
      var cap = new Promise(function (res) { setTimeout(res, 8000); });
      // v159: الكثيف بالتوازي مع الحي، بس انتظار الشارت له سقف
      // 3.5 ثانية — لو اتأخر بنرسم باللقطات والحي، ووصوله
      // المتأخر بيتحفظ في الكاش للرسم الجاي (تحديث الـ60 ثانية)
      var fhP = floorHistFetch(g, o.model, st.market, tf);
      var fhCap = new Promise(function (res) { setTimeout(function () { res(null); }, 3500); });
      return Promise.all([Promise.race([liveP, cap]), Promise.race([fhP, fhCap])])
        .then(function (z) {
          seriesStarted = true;
          return Gifts.series(g, { mode: st.mode, market: st.market, model: o.model, tf: tf, recorder: z[1] });
        })
        .then(function (data) {
          // v162: شارت موديل وmeta.backfill معلّق = السيرفر
          // بيملأ تاريخ الموديل في الخلفية. بنرسم اللي وصل
          // دلوقتي زي ما هو، وبعد مهلة الرد (retryAfterSec
          // محصورة 3–30 ثانية، وغيابها 8) بنعيد الجلب مرة
          // واحدة بس لنفس السوق+المدى لو المستخدم لسه على
          // نفس الصفحة والوضع والسوق والمدى — التاريخ
          // المملي يبان من غير ما يقفل ويفتح. الرد المعلّق
          // مش في كاش floorHistFetch، فإعادة الجلب شبكة فعلًا
          var bf = data && data.meta && data.meta.backfill;
          if (o.isModel && bf && bf.pending) {
            var bfKey = wantMarket + '|' + tf;
            if (!backfillRefetched[bfKey]) {
              backfillRefetched[bfKey] = 1;
              var waitSec = +bf.retryAfterSec;
              if (!isFinite(waitSec) || waitSec <= 0) waitSec = 8;
              waitSec = Math.min(30, Math.max(3, waitSec));
              setTimeout(function () {
                if (!S.cp || !S.cp.giftChart || S.cp.gid !== g.id || S.cp.fname !== wantFname) return;
                if (!S.cpState || S.cpState.tab !== 'price') return;
                if (S.cpState.mode !== wantMode || S.cpState.market !== wantMarket || S.cpState.tf !== tf) return;
                if (!$('#chart')) return;
                drawCP();
              }, waitSec * 1000);
            }
          }
          return data;
        });
    },
    emptyMsg: function (st) { return st.mode === 'floor' ? t(diagOn() ? 'no_floor_hist' : 'no_history') : st.mode === 'frag' ? t('no_history') : t('no_sales'); },
    note: function (st) { return st.mode === 'floor' ? (o.isModel ? t('model_floor_note') : t('floor_note')) : st.mode === 'frag' ? t('daily_note') : ''; },
    extra: (o.isModel ? [] : [{ id: 'about', label: t('tab_about'), render: renderAboutTab(g) }]).concat([{ id: 'sales', label: t('tab_sales'), render: renderSalesTab(g, o.model) }, { id: 'vol', label: t('tab_volume'), render: renderVolTab(g, o.model) }]),
    isFav: function () { return S.favG.indexOf(g.id) >= 0; }, toggleFav: function () { toggle(S.favG, g.id, 'favG'); },
    alertName: g.name, models: !o.isModel, gid: g.id, shareText: o.name + (o.floor != null ? ' — ' + '💎 ' + nf(o.floor, 2) : ''), overview: o.ov,
    supply: o.isModel ? null : g // كارت Supply للمجموعة بس، مش لصفحة موديل
  };
}
function vGift(tok) {
  $('#view').innerHTML = loadingBox();
  getGifts().then(function (list) {
    var g = list.find(function (x) { return x.id === S.view.id; }); if (!g) return back();
    // كارت Supply لكل مجموعة (مش موديل): جلب see.json طازج + نداء حي من لحظة
    // فتح التفاصيل (مش لما تاب Overview يتفتح)، وsee/m للستة بس من بوابته،
    // والفشل بيخلّي آخر أرقام معروفة زي ما هي — الصفحة عمرها ما بتتعلّق عليه
    if (!S.view.model && Gifts.mode === 'live') { var supSeed = supplyScope(g); if (supSeed >= 0) { supplyFresh(g, supSeed, function (d) { supplyApplyFresh(g, d); }); supplyCraftedFresh(g, function (sm) { supplyApplyCrafted(g, sm); }); if (apiOn()) supplyLiveFresh(g, supSeed, function (r) { if (r) supplyApplyLive(g, supSeed, r); }); } }
    // v156: الفلور الحي مسؤولية جلب الشارت نفسه (giftChartCfg.fetch
    // بيستناه قبل قراءة السلسلة وبيحدّث صف الفلور في Overview).
    // مفيش إعادة رسم صفحة كاملة من هنا: كانت بتخطف حالة الشارت
    // (مدى/وضع/سوق/تاب) وبترسم مرتين في الفتح العادي.
    var mp = S.view.model ? Gifts.models(g.id) : Promise.resolve(null), fb = null;
    if (S.view.model) mp = mp.then(function (ms) { // موديل من غير فلور: نستخدم آخر عملية بيع بدل "—"
      var m0 = ms && ms.find(function (x) { return x.name === S.view.model; });
      if (m0 && m0.floor != null) return ms;
      return Gifts.salesRows(g, 'all', S.view.model).then(function (r) { if (r.rows.length) fb = r.rows[0]; return ms; }).catch(function () { return ms; });
    });
    return mp.then(function (ms) {
      if (tok !== S.tok) return;
      var name = g.name, floor = g.floor, chg = g.change, rar = null, lst = null, isModel = false;
      if (ms) { var m = ms.find(function (x) { return x.name === S.view.model; }); if (m) { isModel = true; name = g.name + ' · ' + m.name; floor = m.floor; chg = m.change; rar = m.tier ? TIERN[m.tier] : m.rarity; lst = m.listings; if (floor == null && fb) { floor = fb[1]; }
        var lm = g._lmf && g._lmf[m.name];
        if (lm && Date.now() - lm.at < 120000) { floor = lm.floor; m.floor = lm.floor; m.mk = lm.mk; m.best = lm.best; m.live = true; m.src = 'live'; m.partial = lm.partial ? 1 : 0; m.liveAt = lm.at; }
      } }
      var mkKeys = !isModel && g.markets && Gifts.mode === 'live' ? Object.keys(g.markets).filter(function (k) { var m = g.markets[k]; return m && typeof m === 'object' && m.p > 0; }) : [];
      var hasMk = mkKeys.length > 0 && g.best && mkKeys.indexOf(g.best) >= 0;
      var ov = floor != null ? [[hasMk ? t('best_floor') + ' (' + (GS_MKN[g.best] || Gifts.marketLabel[g.best] || g.best) + ')' : t('floor') + (Gifts.mode === 'live' ? ' (' + t('market_src') + ')' : ''), gv(floor)]] : [[t('floor'), t('no_listings_yet')]];
      if (hasMk) {
        mkKeys.sort(function (a, b) { return g.markets[a].p - g.markets[b].p; }).forEach(function (k) {
          var m = g.markets[k];
          var bp = g.markets[g.best] ? g.markets[g.best].p : m.p;
          ov.push([mkTag(k, GS_MKN[k] || Gifts.marketLabel[k]) + (k === g.best ? ' ★' : '') + (diagOn() && m.stale ? ' <small style="opacity:.6">(' + t('floor_stale') + ')</small>' : ''), gv(m.p) + (k !== g.best && bp > 0 ? ' <small class="up-t">+' + ((m.p - bp) / bp * 100).toFixed(1) + '%</small>' : '') + (m.n != null ? ' <small style="opacity:.6">· ' + (m.n >= 50 ? '50+' : m.n) + '</small>' : ''), true]);
        });
        var ps = mkKeys.map(function (k) { return g.markets[k].p; }).filter(function (p) { return p > 0; });
        if (ps.length > 1) ov.push([t('spread'), pill((Math.max.apply(null, ps) - Math.min.apply(null, ps)) / Math.min.apply(null, ps) * 100)]);
        if (g.fragFloor != null) ov.push([t('mode_frag'), gv(g.fragFloor)]);
        if (floorAsOfTxt(g)) ov.push([t('upd'), floorAsOfTxt(g)]);
      }
      if (floor != null && chg != null) ov.push([t(Gifts.hasSupply ? 'change24' : 'daily_change'), pill(chg)]);
      var mObj = isModel ? ms.find(function (x) { return x.name === S.view.model; }) : null;
      if (isModel) {
        if (mObj && mObj.live) {
          ov = [[t('best_floor') + ' (' + (Gifts.marketLabel[mObj.best] || mObj.best) + ')', gv(mObj.floor)]];
          Object.keys(mObj.mk || {}).sort(function (a, b) { return mObj.mk[a] - mObj.mk[b]; }).forEach(function (k) {
            var bp2 = mObj.mk[mObj.best] || mObj.mk[k];
            ov.push([mkTag(k, Gifts.marketLabel[k]) + (k === mObj.best ? ' ★' : ''), gv(mObj.mk[k]) + (k !== mObj.best && bp2 > 0 ? ' <small class="up-t">+' + ((mObj.mk[k] - bp2) / bp2 * 100).toFixed(1) + '%</small>' : ''), true]);
          });
          var ps2 = Object.keys(mObj.mk || {}).map(function (k) { return mObj.mk[k]; }).filter(function (p) { return p > 0; });
          if (ps2.length > 1) ov.push([t('spread'), pill((Math.max.apply(null, ps2) - Math.min.apply(null, ps2)) / Math.min.apply(null, ps2) * 100)]);
          if (diagOn() && mObj.liveAt) ov.push([t('upd'), t(mObj.partial ? 'floor_partial_at' : 'floor_live_at').replace('{t}', floorTimeTxt(mObj.liveAt))]);
          else if (diagOn() && mObj.srcAt) ov.push([t('upd'), t('snap_at').replace('{t}', floorTimeTxt(tsMs(mObj.srcAt))) + (volStaleAt(tsMs(mObj.srcAt)) ? ' · ' + t('snap_old') : '')]);
          if (floor != null && chg != null) ov.push([t('change24'), pill(chg)]);
        }
        if (rar != null) ov.push([t('rarity'), typeof rar === 'string' ? rar : (Math.round(rar) / 10) + '%']);
        if (mObj && mObj.c7 != null) ov.push(['7d', pill(mObj.c7)]);
        if (mObj && mObj.c30 != null) ov.push(['30d', pill(mObj.c30)]);
        if (mObj && mObj.actual != null) ov.push([t('rarity') + ' (census)', nf(mObj.actual, 1) + '‰']);
        if (lst != null) ov.push([t('listings'), nf(lst, 0)]);
        ov.push([t('collection'), esc(g.name)]);
      } else {
        if (g.sales != null) ov.push([t('recent_sales'), nf(g.sales, 0)]);
        // العنصر الرابع 1 = صف مكرر مع كارت Supply، بيتمسح من Overview لما الكارت يظهر (About زي ما هو)
        if (g.issued) ov.push([t('minted'), nf(g.issued, 0) + ' / ' + nf(g.total, 0), false, 1]);
        if (g.issued && g.floor != null) ov.push([t('market_cap'), gvBig(g.floor * g.issued)]);
        if (g.t0 && g.total && g.t0 >= g.total) ov.push([t('init_supply'), nf(g.t0, 0), false, 1], [t('burned'), nf(g.t0 - g.total, 0) + (g.t0 > g.total ? ' (' + nf((g.t0 - g.total) / g.t0 * 100, 1) + '%)' : ''), false, 1]);
        else if (g.merged) ov.push([t('burned'), '—', false, 1]);
        if (g.floor != null && g.c7 != null) ov.push(['7d', pill(g.c7)]);
        if (g.floor != null && g.c30 != null) ov.push(['30d', pill(g.c30)]);
        if (Gifts.hasSupply) { if (g.supply != null) ov.push([t('minted'), nf(g.supply, 0)]); if (g.maxSupply != null) ov.push([t('max_supply'), nf(g.maxSupply, 0)]); if (g.floor != null && g.supply) ov.push([t('market_cap'), gvBig(g.floor * g.supply)]); }
      }
      var mdl = isModel ? S.view.model : '';
      var ovAsync = function () {
        // v157: حجم/مبيعات 24س و7أيام للمجموعة من colstats زي
        // الإحصائيات؛ المحلي (800 عملية) عيّنة موسومة بس، وللنموذج
        // مفيش colstats فالمحلي موسوم مسجّل/جزئي دايمًا
        // v165: الأعلى/الأدنى التاريخي من floorhist ‏6M كل
        // الأسواق (نفس floorHistFetch بديدوب/كاشه، فتبديل
        // الشارت لـ6M بيعيد استخدام نفس الرد) + سلسلة 6M
        // بالمسجّل جواها. سقف انتظار 4 ثواني عشان صفوف
        // المبيعات/الحجم ما تتعطّلش ورا رجل الأطراف؛ اللي
        // يوصل متأخر بيتحفظ في الكاش وبيبان في فتح Overview
        // الجاي، وغيابه المرة دي حذف بصراحة مش رقم غلط.
        var extP = floorHistFetch(g, mdl, 'all', '6M').then(function (fh) {
          return Gifts.series(g, { mode: 'floor', market: 'all',
            model: mdl, tf: '6M', recorder: fh })
            .then(function (ser) { return { fh: fh, ser: ser }; })
            .catch(function () { return { fh: fh, ser: null }; });
        }).catch(function () { return { fh: null, ser: null }; });
        var extCap = new Promise(function (res) {
          setTimeout(function () { res({ fh: null, ser: null }); }, 4000);
        });
        return Promise.all([Gifts.salesRows(g, 'all', mdl),
          mdl ? Promise.resolve(null) : loadColStats(),
          Promise.race([extP, extCap])]).then(function (z) {
          var r = z[0], cs = mdl ? null : colStatOf(g);
          var ext = extOvRows(z[2].fh, z[2].ser, extLiveCand(g, mdl));
          if (!r.rows.length && !cs && !ext.length) return [];
          var v = Gifts.volume(r.rows), out = [];
          if (r.rows.length) {
            var last = r.rows[0];
            out.push([t('last_sale'), gv(last[1]) +
              ' <small style="opacity:.6" title="' +
              esc(fmtDate(last[0])) + '">· ' +
              esc(relTimeTxt(last[0]) || fmtDate(last[0])) + '</small>']);
          }
          ext.forEach(function (row) { out.push(row); });
          if (r.rows.length || cs) {
            var volRow = function (labelKey, csVol, csN, local, winSec) {
              if (csVol != null && csN != null) {
                return [t(labelKey) + ' · ' + t('total_vol'),
                  gvBig(+csVol) + ' <small style="opacity:.6">· ' + nf(+csN, 0) +
                  (diagOn() && CS.data && CS.data.at ? ' · ' + esc(volAtTxt(CS.data.at)) : '') + '</small>'];
              }
              var lab = diagOn() ? (salesWindowPartial(r.rows, r.all, winSec) ? t('rec_partial') : t('recorded')) : '';
              return [t(labelKey) + ' · ' + t('total_vol'),
                gvBig(local.vol) + ' <small style="opacity:.6">· ' + local.n + (lab ? ' · ' + esc(lab) : '') + '</small>'];
            };
            out.push(volRow('w24', cs && cs.v1, cs && cs.c1, v.d1, 86400));
            out.push(volRow('w7', cs && cs.v7, cs && cs.c7, v.d7, 604800));
            if (v.d7.n) {
              var lab7 = diagOn() ? (salesWindowPartial(r.rows, r.all, 604800) ? t('rec_partial') : t('recorded')) : '';
              out.push([t('avg_price') + ' (' + t('w7') + ')', gv(v.d7.avg) + (lab7 ? ' <small style="opacity:.6">· ' + esc(lab7) + '</small>' : '')],
                [t('hi') + ' / ' + t('lo') + ' (' + t('w7') + ')', gv(v.d7.hi) + ' / ' + gv(v.d7.lo) + (lab7 ? ' <small style="opacity:.6">· ' + esc(lab7) + '</small>' : '')]);
            }
          }
          return out;
        });
      };
      var cardRows = [];
      var mks = isModel ? (mObj && mObj.mk) : (g.markets ? Object.keys(g.markets).reduce(function (o, k) { var m = g.markets[k]; if (m && typeof m === 'object' && m.p > 0) o[k] = m.p; return o; }, {}) : null);
      if (mks) Object.keys(mks).filter(function (k) { return mks[k] > 0; }).sort(function (x, y) { return mks[x] - mks[y]; }).slice(0, 5).forEach(function (k) { cardRows.push([Gifts.marketLabel[k] || k, '💎 ' + nf(mks[k], 2)]); });
      var cardInfo = { title: g.name, sub: isModel ? mdl : '', g: g, model: isModel ? mdl : null, price: floor, chg: floor != null ? chg : null, rows: cardRows };
      if (Gifts.mode === 'live') { var cfgG = giftChartCfg(g, { name: name, floor: floor, chg: chg, isModel: isModel, model: mdl, ov: ov, ovAsync: ovAsync, rarity: rar == null ? '' : (typeof rar === 'string' ? rar : (Math.round(rar) / 10) + '%') }); cfgG.card = cardInfo; return chartPage(cfgG); }
      chartPage({
        imgHtml: '<span data-act="aniview" data-col="' + esc(g.name) + '" data-model="' + esc(isModel ? S.view.model : '') + '">' + gImg(g, isModel ? S.view.model : null, 'lg sq') + '</span>', title: isModel ? mdl : name, price: floor != null ? gv(floor) : t('no_listings_yet'), chg: floor != null ? chg : null, tfs: GTFS, tf: '1d', fname: g.name,
        // وضع اللقطات (مش giftChart): priceTxt لهيدر التصدير زي giftChartCfg
        priceTxt: floor != null ? (S.cur === 'gem' ? '💎 ' + nf(floor, 2) : '$' + nf(floor * Gifts.tonUsd, 2)) : '',
        fetch: function (tf) { return Gifts.chart(g.id, S.view.model || '', tf, floor); },
        isFav: function () { return S.favG.indexOf(g.id) >= 0; }, toggleFav: function () { toggle(S.favG, g.id, 'favG'); },
        forceStyle: Gifts.mode === 'live' ? 'area' : null, // المصدر لقطات يومية: خط حقيقي أصدق من شموع مصطنعة
        note: Gifts.mode === 'live' && !isModel ? (hasMk ? t('gs_note') : t('daily_note')) : '',
        models: !S.view.model, gid: g.id, shareText: name + (floor != null ? ' — ' + '💎 ' + nf(floor, 2) : ''), overview: ov
      });
    });
  });
}

/* ---------- PROFILE ---------- */
function giftById(id) { return (S.cache.gifts || []).find(function (x) { return x.id === id; }); }
function itemValue(it) { var g = giftById(it.gid); return g && g.floor != null ? g.floor * it.qty : 0; }
function vProfile(tok) {
  getGifts().then(function () { if (S.tab === 'profile' && !S.view) paintProfile(); });
}
/* ---------- محفظة الكارت (بروفايل) ---------- */
var WC_TH = {
  gold: ['#8a7a45', '#b9a46a', '#d9c590'], blue: ['#1d56b8', '#3a8ae8', '#8fc2ff'], dark: ['#17171d', '#30303b', '#7d7d8c'],
  pink: ['#a8386f', '#e06aa4', '#ffb3d6'], green: ['#16694a', '#35ad78', '#9be3c1'], purple: ['#4b2a8f', '#8458e0', '#c9b3ff']
};
var WC_BLK = { 'black': ['#3a3b3d', '#0c0c0d'], 'onyx black': ['#2b2b2e', '#000000'] };
function wcMix(h, k) { var n = parseInt(h.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; return 'rgb(' + Math.round(r + (255 - r) * k) + ',' + Math.round(g + (255 - g) * k) + ',' + Math.round(b + (255 - b) * k) + ')'; }
function wcTotal(assets) { var w = WC(); return w.src === 'wallet' && w.addr && S.wcBal != null ? S.wcBal : assets; }
function wcFetchBal() {
  var w = WC(); if (w.src !== 'wallet' || !w.addr) return;
  if (S.wcBalT && Date.now() - S.wcBalT < 30000 && S.wcBalA === w.addr) return;
  S.wcBalT = Date.now(); S.wcBalA = w.addr;
  fetch('https://tonapi.io/v2/accounts/' + encodeURIComponent(w.addr)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
    S.wcBal = (+j.balance || 0) / 1e9; S.wcErr = false;
    var b = $('.wbal'), u = $('.wusd'); if (b) b.innerHTML = wcBalHtml(S.wcBal); if (u && Gifts.tonUsd > 0) u.textContent = '$' + nf(S.wcBal * Gifts.tonUsd, 2);
  }).catch(function () { S.wcErr = true; S.wcBalT = 0; });
}
function wcCols() { var w = WC(); return w.c ? w.c : WC_TH[w.theme]; } // [edge, center, light]
function wcBg(w) { var c = wcCols(); return w.c ? 'radial-gradient(circle at 38% 45%,' + c[1] + ',' + c[0] + ' 85%)' : 'linear-gradient(135deg,' + c[0] + ',' + c[1] + ' 55%,' + c[0] + ')'; }
function WC() { var w = S.wc || (S.wc = store.get('wc', { theme: 'gold', stk: [] })); if (!w.stk) w.stk = []; if (!WC_TH[w.theme]) w.theme = 'gold'; return w; }
function wcSave() { store.set('wc', WC()); }
function wcBalHtml(total) {
  var s = nf(total, 2), p = s.lastIndexOf('.'), hasDec = p >= 0 && /^\d+$/.test(s.slice(p + 1));
  return GEM + '<b>' + esc(hasDec ? s.slice(0, p) : s) + '</b>' + (hasDec ? '<small>.' + esc(s.slice(p + 1)) + '</small>' : '') + '<span>GRAM</span>';
}
function wcStickerHtml(w, edit) {
  return w.stk.map(function (st, i) {
    var g = giftById(st.gid); if (!g) return '';
    return '<div class="wst' + (edit ? ' ed' : '') + (edit && S.wcSel === i ? ' sel' : '') + '" data-i="' + i + '" style="left:' + st.x.toFixed(1) + '%;top:' + st.y.toFixed(1) + '%;width:' + st.s.toFixed(1) + '%">' + gImg(g, st.m || null, 'wsi') + '</div>';
  }).join('');
}
function wcardHtml(total, name, un) {
  var w = WC(), th = wcCols(), edit = !!S.wcEdit; total = wcTotal(total); var usd = total * (Gifts.tonUsd || 0);
  return '<div class="wcard" id="wcard" style="background:' + wcBg(w) + '"><div class="wpat"></div>' +
    '<div class="wbal">' + wcBalHtml(total) + '</div>' + (usd > 0 ? '<div class="wusd">$' + nf(usd, 2) + '</div>' : '') +
    '<div class="wname">' + esc((U.username ? U.username : name).toUpperCase()) + '</div>' +
    '<div class="wqr"><svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18z"/></svg></div>' +
    wcStickerHtml(w, edit) + '</div>' +
    '<div class="pacts wcb"><button data-act="wcadd">' + ICON.plus + t('wc_sticker') + '</button><button data-act="wctheme">🎨 ' + t('wc_color') + '</button><button class="' + (edit ? 'on' : '') + '" data-act="wcedit">' + ICON.edit + t('wc_move') + '</button><button data-act="wcsave">' + ICON.dl + t('wc_save') + '</button><button data-act="wcaddr">👛 ' + t('wc_wallet') + '</button></div>' +
    (edit && w.stk.length ? '<div class="pacts wcb"><button data-act="wcsmall">− ' + t('wc_size') + '</button><button data-act="wcbig">+ ' + t('wc_size') + '</button><button data-act="wcdel">🗑 ' + t('wc_remove') + '</button></div><div class="note">' + t('wc_hint') + '</div>' : '');
}
function wcBind() {
  var c = $('#wcard'); if (!c) return;
  c.addEventListener('pointerdown', function (e) {
    var el = e.target.closest('.wst'); if (!el || !S.wcEdit) return;
    e.preventDefault();
    var i = +el.getAttribute('data-i'), r = c.getBoundingClientRect(), st = WC().stk[i], sx = e.clientX, sy = e.clientY, ox = st.x, oy = st.y;
    S.wcSel = i; Array.prototype.forEach.call(c.querySelectorAll('.wst'), function (n) { n.classList.toggle('sel', n === el); });
    function mv(ev) { st.x = Math.max(0, Math.min(100, ox + (ev.clientX - sx) / r.width * 100)); st.y = Math.max(0, Math.min(100, oy + (ev.clientY - sy) / r.height * 100)); el.style.left = st.x + '%'; el.style.top = st.y + '%'; }
    function up() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); wcSave(); }
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  });
}
function wcExport() {
  var w = WC(), th = wcCols(), W = 1280, H = 737, total = 0;
  S.prof.items.forEach(function (it) { var g = giftById(it.gid); if (g && g.floor != null) total += g.floor * it.qty; });
  total = wcTotal(total);
  var jobs = w.stk.map(function (st) { var g = giftById(st.gid); return g ? loadImgTry(Gifts.exportImgs(g, st.m || null)) : Promise.resolve(null); });
  modal('<div class="loading">' + t('generating') + '</div>');
  Promise.all(jobs).then(function (imgs) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
    var gr; if (w.c) { gr = c.createRadialGradient(W * 0.38, H * 0.45, 20, W * 0.38, H * 0.45, W * 0.85); gr.addColorStop(0, th[1]); gr.addColorStop(1, th[0]); } else { gr = c.createLinearGradient(0, 0, W, H); gr.addColorStop(0, th[0]); gr.addColorStop(0.55, th[1]); gr.addColorStop(1, th[0]); }
    rr(c, 0, 0, W, H, 70); c.save(); c.clip(); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.07)'; for (var y = 40; y < H; y += 110) for (var x = ((y / 110) % 2) * 80 + 40; x < W; x += 160) { c.beginPath(); c.arc(x, y, 9, 0, 6.2832); c.fill(); }
    var sh = c.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.45, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = sh; c.fillRect(0, 0, W, H);
    c.textBaseline = 'middle'; c.textAlign = 'left';
    var s = nf(total, 2), p = s.lastIndexOf('.'), ip = p >= 0 ? s.slice(0, p) : s, dp = p >= 0 ? s.slice(p) : '', x0 = 110, yb = H * 0.42;
    if (GEMIMG.complete && GEMIMG.naturalWidth) { c.save(); c.beginPath(); c.arc(x0 + 38, yb, 38, 0, 6.2832); c.clip(); c.drawImage(GEMIMG, x0, yb - 38, 76, 76); c.restore(); }
    var tx = x0 + 100; c.fillStyle = '#fff'; c.font = '700 84px system-ui,sans-serif'; c.fillText(ip, tx, yb); tx += c.measureText(ip).width;
    c.font = '600 54px system-ui,sans-serif'; c.fillText(dp, tx, yb + 10); tx += c.measureText(dp).width + 18;
    c.fillStyle = 'rgba(255,255,255,.7)'; c.font = '700 70px system-ui,sans-serif'; c.fillText('GRAM', tx, yb);
    if (Gifts.tonUsd > 0) { c.font = '600 44px system-ui,sans-serif'; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText('$' + nf(total * Gifts.tonUsd, 2), x0, yb + 92); }
    c.fillStyle = '#fff'; c.font = '700 46px ui-monospace,monospace'; c.fillText((U.username ? U.username : (U.first_name || 'User')).toUpperCase(), x0, H - 100);
    rr(c, W - 360, H * 0.37, 150, 112, 22); c.fillStyle = 'rgba(255,255,255,.88)'; c.fill();
    c.strokeStyle = '#555'; c.lineWidth = 6; [[W - 330, H * 0.37 + 22], [W - 290, H * 0.37 + 22], [W - 330, H * 0.37 + 62]].forEach(function (q) { rr(c, q[0], q[1], 28, 28, 7); c.stroke(); });
    imgs.forEach(function (im, i) { if (!im) return; var st = w.stk[i], sz = st.s / 100 * W, cx = st.x / 100 * W, cy = st.y / 100 * H, k = Math.min(sz / im.width, sz / im.height); c.drawImage(im, cx - im.width * k / 2, cy - im.height * k / 2, im.width * k, im.height * k); });
    c.restore();
    c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.5)'; c.font = '700 30px system-ui,sans-serif'; c.fillText('@' + CONFIG.BRAND, W - 60, H - 40);
    closeModal(); showImage(cv, CONFIG.BRAND + '-wallet.png');
  });
}
/* ---------- NFT المحفظة (هدايا + استيكرات على عنوان TON): بنقراها من TonAPI (بيانات عامة) ونقيّمها بالفلور وفلور النموذج ---------- */
/* ---------- تاب Portfolio: كل الهدايا (محفظة TON + روابط) بسعر الفلور وفلور النموذج + شارت القيمة ---------- */
// v155: 3D أصلي من data.js هنا كمان (كان 1W + قصّ 3 أيام)
var PF_TF = { '24H': ['24H', 0], '3D': ['3D', 0], '7D': ['7D', 0], '1M': ['1M', 0] };
var PF_TFS = ['ALL', '1M', '7D', '3D', '24H'];
function pfKey(o) { return o.manual ? o.slug : (o.addr || (o.name + '#' + (o.num || ''))); }
function pfCosts() { return S.pfc || (S.pfc = store.get('pfc', {})); }
function pfExtra() { return S.pfw || (S.pfw = store.get('pfw', [])); }
function pfWallets() { var a = [(WC().addr || '').trim()].concat(pfExtra()).filter(Boolean); return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function pfPct(o) { var v = pfValue(o), c = pfCosts()[pfKey(o)]; if (c > 0 && v > 0) return (v - c) / c * 100; return o.k === 'g' && o.g && o.g.floor != null && o.g.change != null ? o.g.change : null; }
function pfSnap(total) {
  if (!(total > 0)) return;
  var h = store.get('pfh', []), d = Math.floor(Date.now() / 86400000), L = h[h.length - 1];
  if (L && L[0] === d) { if (Math.abs(L[1] - total) < 1e-9) return; L[1] = total; } else h.push([d, total]);
  if (h.length > 730) h = h.slice(-730);
  store.set('pfh', h);
}
function pfHistPts() { return store.get('pfh', []).map(function (r) { return [r[0] * 86400 + 43200, r[1]]; }); }
function pfAll() { return pfEntries(); }
function pfStats(items) {
  var s = { tf: 0, tm: 0, cost: 0, cval: 0, n: items.length }, C = pfCosts();
  items.forEach(function (o) {
    var v = pfValue(o); s.tm += v;
    if (o.k === 'g') s.tf += o.floor || 0; else s.tf += v;
    var c = C[pfKey(o)]; if (c > 0 && v > 0) { s.cost += c; s.cval += v; }
  });
  return s;
}
function pfAllocHtml(items) {
  var m = {}, tot = 0;
  items.forEach(function (o) { var v = pfValue(o); if (v > 0) { m[o.name] = (m[o.name] || 0) + v; tot += v; } });
  var L = Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (x, y) { return y[1] - x[1]; });
  if (L.length < 2 || !(tot > 0)) return '';
  var top = L.slice(0, 6), rest = L.slice(6).reduce(function (s, x) { return s + x[1]; }, 0); if (rest > 0) top.push([t('pf_rest'), rest]);
  var cols = ['#f5b301', '#3b8cff', '#c77dff', '#3fcf6b', '#ff6b6b', '#2dd4bf', '#94a3b8'], R = 38, C = 2 * Math.PI * R, off = 0;
  var arcs = top.map(function (x, i) { var len = x[1] / tot * C, s = '<circle r="' + R + '" cx="50" cy="50" fill="none" stroke="' + cols[i] + '" stroke-width="16" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 50 50)"/>'; off += len; return s; }).join('');
  var leg = top.map(function (x, i) { return '<div style="display:flex;gap:6px;align-items:center;margin:2px 0"><i style="width:10px;height:10px;border-radius:3px;background:' + cols[i] + ';flex:none"></i><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(x[0]) + '</span><b>' + nf(x[1] / tot * 100, 1) + '%</b></div>'; }).join('');
  return '<div class="card" style="padding:12px"><b>' + t('pf_alloc') + '</b><div style="display:flex;gap:14px;align-items:center;margin-top:8px"><svg viewBox="0 0 100 100" style="width:110px;height:110px;flex:none">' + arcs + '</svg><div style="flex:1;min-width:0;font-size:13px">' + leg + '</div></div></div>';
}
function pfBestWorst(items) {
  var L = items.map(function (o) { return [o, pfPct(o)]; }).filter(function (x) { return x[1] != null; }).sort(function (x, y) { return y[1] - x[1]; });
  if (!L.length) return '';
  var row = function (lab, x) { return '<div class="kv"><span>' + lab + ' · ' + esc(x[0].name + (x[0].num ? ' #' + x[0].num : '')) + '</span><b class="' + (x[1] >= 0 ? 'up-t' : 'down-t') + '">' + (x[1] > 0 ? '+' : '') + nf(x[1], 1) + '%</b></div>'; };
  return '<div class="card" style="padding:6px 12px">' + row('🏆 ' + t('pf_best'), L[0]) + (L.length > 1 ? row('📉 ' + t('pf_worst'), L[L.length - 1]) : '') + '</div>';
}
document.addEventListener('change', function (e) {
  var el = e.target; if (!el || !el.classList || !el.classList.contains('pfc')) return;
  var v = parseFloat(el.value), C = pfCosts(), k = el.getAttribute('data-k');
  if (v > 0) C[k] = v; else delete C[k];
  store.set('pfc', C); pfRefresh();
});
var PF_CF = { q: [], busy: 0, fl: {} };
function pfCfKey(o) { return [o.g.name, o.model, o.bd].join('|').toLowerCase(); }
function pfCfGet(o) {
  var c = S.pfcf || (S.pfcf = store.get('pfcf2', {})), k = pfCfKey(o), e = c[k];
  if (e && Date.now() - e[0] < 900000) return e[1];
  if (apiOn() && !PF_CF.fl[k]) { PF_CF.fl[k] = Date.now(); PF_CF.q.push({ k: k, o: o }); pfCfRun(); }
  else if (PF_CF.fl[k] && PF_CF.fl[k] !== 1 && Date.now() - PF_CF.fl[k] > 120000 && !PF_CF.q.some(function (x) { return x.k === k; })) { PF_CF.fl[k] = null; }
  return e ? e[1] : undefined;
}
function pfCfRun() {
  if (PF_CF.busy >= 2 || !PF_CF.q.length) return;
  var it = PF_CF.q.shift(); PF_CF.busy++;
  apiPost('/api/gs', { kind: 'search', collection: it.o.g.name, models: [it.o.model], backdrops: [it.o.bd], symbols: [], number: '' }).then(function (r) {
    var best = 0;
    if (r && r.ok && r.data) var wm = String(it.o.model || '').toLowerCase(), wb = String(it.o.bd || '').toLowerCase();
    if (r && r.ok && r.data) Object.keys(r.data).forEach(function (m) { (r.data[m] || []).forEach(function (x) { if (x[7]) return; if (String(x[3] || '').toLowerCase() !== wb || String(x[2] || '').toLowerCase() !== wm) return; var pr = +x[5]; if (pr > 0 && (!best || pr < best)) best = pr; }); });
    if (r && r.ok) { var c = S.pfcf || (S.pfcf = {}); c[it.k] = [Date.now(), best]; store.set('pfcf2', c); }
  }).catch(function () {}).then(function () { PF_CF.busy--; if (PF_CF.q.length) pfCfRun(); else pfRefresh(); });
  pfCfRun();
}
function pfEntries() {
  var out = [];
  ((S.pw && S.pw.items) || []).forEach(function (o) { out.push(o); });
  pwManualItems().forEach(function (o) { out.push(o); });
  out.slice(0, 40).forEach(function (o) { if (o.k === 'g' && o.model && o.bd) { var v = pfCfGet(o); o.cfloor = v > 0 ? v : null; o.cdone = v !== undefined || !apiOn(); } });
  return out;
}
function pfValue(o) {
  if (o.k === 'g') return o.cfloor || o.mfloor || o.floor || 0;
  var s = o.s, f = s && s.floor; if (f == null) return 0; return s.cur === 'ETH' ? f * (ethUsd() / (Gifts.tonUsd || 1)) : f;
}
function pfSeries(tf) {
  var P = S.pf || (S.pf = { tf: '24H', cache: {} }), c = P.cache[tf]; if (c && Date.now() - c.t < 120000) return Promise.resolve(c.d);
  var cfg = PF_TF[tf], items = pfEntries(), keys = {}, flat = 0;
  items.forEach(function (o) { if (o.k !== 'g') flat += pfValue(o); else { var k = o.g.id + '|' + (o.model || ''); (keys[k] = keys[k] || { g: o.g, model: o.model || '', n: 0 }).n++; } });
  var list = Object.keys(keys).map(function (k) { return keys[k]; });
  return Promise.all(list.map(function (x) {
    // v160: تاريخ قيمة المحفظة مش شارت هدية — من غير نقط مبيعات
    return Gifts.series(x.g, { mode: 'floor', market: 'all', model: x.model || undefined, tf: cfg[0] }).then(function (r) { return r && r.length ? r : (x.model ? Gifts.series(x.g, { mode: 'floor', market: 'all', tf: cfg[0] }) : []); }).catch(function () { return []; });
  })).then(function (all) {
    var from = cfg[1] ? Math.floor(Date.now() / 1000) - cfg[1] : 0, times = {};
    all = all.map(function (a2) { return (a2 || []).filter(function (p) { return p.time >= from; }); });
    all.forEach(function (arr) { arr.forEach(function (p) { times[p.time] = 1; }); });
    var ts = Object.keys(times).map(Number).sort(function (a, b) { return a - b; }), idx = all.map(function () { return 0; }), last = all.map(function () { return null; });
    var pts = ts.map(function (tm) {
      var v = flat;
      all.forEach(function (arr, k) {
        while (idx[k] < arr.length && arr[idx[k]].time <= tm) { last[k] = arr[idx[k]]; idx[k]++; }
        var p = last[k] || arr[0]; if (p) v += p.close * list[k].n;
      });
      return [tm, v];
    });
    P.cache[tf] = { t: Date.now(), d: pts }; return pts;
  });
}
function pfChartSvg(pts) {
  if (!pts || pts.length < 2) return '<div class="empty" style="padding:70px 0"><div style="font-size:40px;opacity:.5">📈</div><b>' + t('pf_nochart') + '</b><div style="color:var(--muted);font-size:13px">' + t('pf_nochart2') + '</div></div>';
  var W = 340, H = 170, vs = pts.map(function (p) { return p[1]; }), mn = Math.min.apply(null, vs), mx = Math.max.apply(null, vs), up = vs[vs.length - 1] >= vs[0], col = up ? '#22c55e' : '#ef4444';
  var x0 = pts[0][0], x1 = pts[pts.length - 1][0] || x0 + 1, xy = pts.map(function (p) { return [((p[0] - x0) / (x1 - x0 || 1) * W).toFixed(1), (H - 8 - (mx === mn ? 0.5 : (p[1] - mn) / (mx - mn)) * (H - 16)).toFixed(1)]; });
  var line = xy.map(function (a, i) { return (i ? 'L' : 'M') + a[0] + ' ' + a[1]; }).join(' ');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" style="width:100%;height:190px"><defs><linearGradient id="pfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".35"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs><path d="' + line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z" fill="url(#pfg)"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
}
function vPfTab(tok) {
  getGifts().then(function () { if (tok !== S.tok) return; pwLoad(); paintPf(); });
}
function pfRefresh() { if (S.tab === 'portfolio' && !S.view) paintPf(); }
function paintPf() {
  var P = S.pf || (S.pf = { tf: '24H', cache: {} }), name = U.first_name || 'User', un = U.username ? '@' + U.username : '';
  pwLoad();
  var av = U.photo_url ? '<img class="av" src="' + esc(U.photo_url) + '" style="width:54px;height:54px;border-radius:50%">' : '<div class="av" style="width:54px;height:54px;font-size:22px">' + esc(name.charAt(0).toUpperCase()) + '</div>';
  var items = pfAll(), st = pfStats(items), total = st.tm;
  if (!(S.pw && S.pw.loading) && !S.pwNeed) pfSnap(total);
  var pts = P.tf === 'ALL' ? pfHistPts() : (P.cache[P.tf] && P.cache[P.tf].d), chg = pts && pts.length > 1 && pts[0][1] > 0 ? (pts[pts.length - 1][1] / pts[0][1] - 1) * 100 : 0;
  var pills = PF_TFS.map(function (k) { return '<button class="' + (P.tf === k ? 'on' : '') + '" data-act="pftf" data-v="' + k + '" style="flex:1">' + (k === 'ALL' ? t('pf_all') : k) + '</button>'; }).join('');
  var pnl = st.cost > 0 ? st.cval - st.cost : null;
  var nfb = items.filter(function (o) { return o.k === 'g' && o.bd && !o.cfloor; }).length;
  var sum = items.length ? '<div class="card" style="padding:12px"><div class="val"><small>' + t('pw_total_model') + '</small><b style="font-size:20px">' + gv(st.tm) + '</b><small>' + items.length + ' NFT' + (nfb ? ' · ' + nfb + ' ' + t('pf_nocombo') : '') + '</small></div>' +
    (pnl != null ? '<div class="kv"><span>' + t('pf_invested') + '</span><b>' + gv(st.cost) + '</b></div><div class="kv"><span>' + t('pf_pnl') + '</span><b class="' + (pnl >= 0 ? 'up-t' : 'down-t') + '">' + (pnl >= 0 ? '+' : '') + gv(pnl) + ' (' + (pnl >= 0 ? '+' : '') + nf(pnl / st.cost * 100, 1) + '%)</b></div>' : '<small style="color:var(--muted)">' + t('pf_costhint') + '</small>') + '</div>' : '';
  $('#view').innerHTML =
    '<div style="display:flex;align-items:center;gap:12px;margin:4px 0 12px">' + av + '<div style="flex:1;min-width:0"><b style="font-size:19px">' + esc(name) + '</b><div style="color:var(--muted)">' + esc(un) + '</div></div>' +
    '<div style="text-align:right"><b style="font-size:22px">' + gv(total) + '</b><div class="' + (chg >= 0 ? 'up-t' : 'down-t') + '" style="font-size:13px">' + (chg >= 0 ? '↗ ' : '↘ ') + nf(Math.abs(chg), 2) + '%</div></div></div>' +
    '<div style="margin-bottom:10px"><button data-act="pfcur" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.08);font-weight:700;width:auto;height:auto">' + (S.cur === 'gem' ? GEM + ' GRAM' : '$ USD') + ' ⇄</button></div>' +
    '<div class="card" id="pfchart" style="padding:8px">' + (pts ? pfChartSvg(pts) : '<div class="empty" style="padding:70px 0">' + t('loading') + '</div>') + '</div>' +
    '<div class="seg" style="display:flex;gap:6px;margin:10px 0">' + pills + '</div>' + (P.tf === 'ALL' ? '<small style="color:var(--muted);display:block;margin:-4px 0 8px">' + t('pf_histnote') + '</small>' : '') +
    pwForms() + sum + pfAllocHtml(items) + pfBestWorst(items) + pwGrid(items) + pwFoot();
  applyBd(); bdColors().then(applyBd);
  if (!pts && P.tf !== 'ALL') { var tf = P.tf, tk = S.tok; pfSeries(tf).then(function () { if (tk === S.tok && P.tf === tf) pfRefresh(); }).catch(function () { P.cache[tf] = { t: Date.now(), d: [] }; pfRefresh(); }); }
}
function pwNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function pwLoad(force) {
  var addrs = pfWallets(); if (!addrs.length) return;
  var key = addrs.join(','), q = S.pw;
  if (!force && q && q.addr === key && (q.loading || q.err || (q.items && Date.now() - q.t < 120000))) return;
  S.pw = { addr: key, t: Date.now(), loading: true, items: null, err: null };
  var errs = [];
  var fetches = addrs.map(function (ad) {
    return fetch('https://tonapi.io/v2/accounts/' + encodeURIComponent(ad) + '/nfts?limit=1000&indirect_ownership=false').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) { return (j && j.nft_items) || []; }).catch(function (e) { errs.push(String(e && e.message || e)); return null; });
  });
  Promise.all([Promise.all(fetches), getGifts(), loadStickers().catch(function () { return []; })]).then(function (r) {
    if (r[0].every(function (x) { return x === null; })) throw new Error(errs[0] || 'error');
    var seen = {}, nfts = []; r[0].forEach(function (p) { (p || []).forEach(function (n) { if (!seen[n.address]) { seen[n.address] = 1; nfts.push(n); } }); });
    var gifts = S.cache.gifts || [], stk = r[2] || [], gmap = {}, smap = {};
    gifts.forEach(function (g) { gmap[pwNorm(g.official || g.name)] = g; gmap[pwNorm(g.name)] = g; });
    stk.forEach(function (s) { smap[pwNorm(s.name)] = s; });
    var out = [], other = 0, need = {};
    nfts.forEach(function (n) {
      var cn = pwNorm(n.collection && n.collection.name), md = n.metadata || {}, at = {};
      (md.attributes || []).forEach(function (a) { at[String(a.trait_type || '').toLowerCase()] = a.value; });
      var pv = (n.previews || []).slice().sort(function (a, b) { return (parseInt(a.resolution) || 0) - (parseInt(b.resolution) || 0); }), img = (pv[1] || pv[0] || {}).url || md.image;
      var num = (String(md.name || '').match(/#\s*(\d+)/) || [])[1];
      if (gmap[cn]) { var g = gmap[cn]; need[g.id] = g; out.push({ k: 'g', g: g, name: g.name, num: num, model: at.model, bd: at.backdrop, sym: at.symbol, img: img, addr: n.address }); }
      else if (smap[cn]) out.push({ k: 's', s: smap[cn], name: smap[cn].name, num: num, img: img, addr: n.address });
      else other++;
    });
    return Promise.all(Object.keys(need).map(function (id) { return Gifts.models(id).then(function (ms) { var m = {}; (ms || []).forEach(function (x) { if (x.floor > 0) m[x.name] = x.floor; }); need[id]._mf = m; }).catch(function () { need[id]._mf = {}; }); })).then(function () {
      out.forEach(function (o) { if (o.k === 'g') { o.floor = o.g.floor; o.mfloor = (o.g._mf || {})[o.model] || null; } });
      S.pw.items = out; S.pw.other = other; S.pw.loading = false; pfRefresh();
    });
  }).catch(function (e) { S.pw.loading = false; S.pw.err = String(e && e.message || e); pfRefresh(); });
}
function pwManual() { return S.pwm || (S.pwm = store.get('pwm', [])); }
function pwManualItems() {
  var gifts = S.cache.gifts || [], gm = {}; gifts.forEach(function (g) { gm[pwNorm(g.official || g.name)] = g; gm[pwNorm(g.name)] = g; });
  var items = [], need = [];
  pwManual().forEach(function (x) {
    var g = gm[pwNorm(x.c)] || gm[pwNorm(String(x.s).replace(/-\d+$/, ''))]; if (!g) return;
    if (!g._mf && need.indexOf(g) < 0) need.push(g);
    items.push({ k: 'g', g: g, name: g.name, num: (x.s.match(/-(\d+)$/) || [])[1], model: x.m, bd: x.b, sym: x.y, slug: x.s, manual: true, floor: g.floor, mfloor: (g._mf || {})[x.m] || null });
  });
  if (need.length && !S.pwNeed) { S.pwNeed = 1; Promise.all(need.map(function (g) { return Gifts.models(g.id).then(function (ms) { var m = {}; (ms || []).forEach(function (z) { if (z.floor > 0) m[z.name] = z.floor; }); g._mf = m; }).catch(function () { g._mf = {}; }); })).then(function () { S.pwNeed = 0; pfRefresh(); }); }
  return items;
}
function pwForms() {
  var addrs = pfWallets(), addr = (WC().addr || '').trim(), extra = pfExtra();
  var addForm = '<div class="card" style="padding:12px"><small style="color:var(--muted)">' + t('pw_links') + '</small><textarea id="pw_link" rows="2" placeholder="t.me/nft/PlushPepe-1234" style="width:100%;margin-top:6px;box-sizing:border-box"></textarea><div class="pacts" style="margin-top:6px"><button data-act="pwpaste" data-v="pw_link" class="chip">📋 ' + t('pw_paste') + '</button><button data-act="pwlink" class="chip on">' + ICON.plus + t('add') + '</button></div>' + (S.pwBusy ? '<small style="color:var(--muted)">' + t('loading') + '</small>' : '') + '</div>';
  var form = '<div class="card" style="padding:12px"><small style="color:var(--muted)">' + t('pw_addr') + '</small><div style="display:flex;gap:8px;margin-top:6px"><input id="pw_addr" value="' + esc(addr) + '" placeholder="UQ… / EQ…" style="flex:1;min-width:0"><button data-act="pwpaste" data-v="pw_addr" class="chip">📋</button><button data-act="pwsave" class="chip on">' + t('save') + '</button></div>' +
    extra.map(function (x, i) { return '<div class="kv"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:75%">👛 ' + esc(x) + '</span><button class="ib" data-act="pwdelw" data-v="' + i + '">×</button></div>'; }).join('') +
    '<small style="color:var(--muted);display:block;margin-top:10px">' + t('pf_addw') + '</small><div style="display:flex;gap:8px;margin-top:6px"><input id="pw_addr2" placeholder="UQ… / EQ…" style="flex:1;min-width:0"><button data-act="pwpaste" data-v="pw_addr2" class="chip">📋</button><button data-act="pwaddw" class="chip on">' + ICON.plus + '</button></div></div>';
  return addForm + form;
}
function pwGrid(allItems) {
  var addrs = pfWallets(), q = S.pw, items = allItems.slice(), status = '', C = pfCosts(), so = S.pfsort || 'val';
  if (addrs.length && (!q || q.loading)) status = '<div class="empty">' + t('loading') + '</div>'; else if (addrs.length && q && q.err) status = '<div class="empty">' + esc(q.err) + '</div>';
  items.sort(function (x, y) {
    if (so === 'name') return String(x.name).localeCompare(String(y.name));
    if (so === 'chg') { var a1 = pfPct(x), b1 = pfPct(y); return (b1 == null ? -1e9 : b1) - (a1 == null ? -1e9 : a1); }
    return pfValue(y) - pfValue(x);
  });
  var sortBar = items.length > 1 ? '<div class="seg" style="display:flex;gap:6px;margin:10px 0">' + [['val', 'pf_s_val'], ['chg', 'pf_s_chg'], ['name', 'pf_s_name']].map(function (x) { return '<button class="' + (so === x[0] ? 'on' : '') + '" data-act="pfsort" data-v="' + x[0] + '" style="flex:1">' + t(x[1]) + '</button>'; }).join('') + '</div>' : '';
  var cells = items.map(function (o) {
    var x = o.manual ? '<button class="x" data-act="pwdel" data-v="' + esc(o.slug) + '">×</button>' : '', key = pfKey(o), cost = C[key] || '', v = pfValue(o);
    var pl = cost > 0 && v > 0 ? '<small class="' + (v >= cost ? 'up-t' : 'down-t') + '">' + (v >= cost ? '+' : '') + gv(v - cost) + ' (' + (v >= cost ? '+' : '') + nf((v - cost) / cost * 100, 1) + '%)</small>' : '';
    var buy = '<div style="display:flex;gap:4px;align-items:center;width:100%;padding:0 4px;box-sizing:border-box"><input class="pfc" type="number" inputmode="decimal" step="any" min="0" data-k="' + esc(key) + '" value="' + esc(cost) + '" placeholder="' + t('pf_buy') + '" style="flex:1;min-width:0;font-size:12px;padding:4px">' + (o.k === 'g' ? '<button class="ib" data-act="pfalert" data-v="' + esc(o.name) + '" style="flex:none">🔔</button>' : '') + '</div>';
    if (o.k === 'g') {
      return '<div class="cell">' + x + (o.num ? '<span class="num">#' + esc(o.num) + '</span>' : '') + gsTile(o.g.name, o.model, o.bd, 'pf') + '<b>' + esc(o.name) + '</b><small style="color:var(--muted)">' + esc([o.model, o.bd].filter(Boolean).join(' · ')) + '</small>' +
        '<span class="p">' + t('pw_floor') + ' ' + (o.floor != null ? gv(o.floor) : t('no_listings_yet')) + '</span><span class="p">' + t('pw_model') + ' ' + (o.mfloor ? gv(o.mfloor) : '—') + '</span>' + (o.bd ? '<span class="p" style="color:var(--accent)">' + t('pw_combo') + ' ' + (o.cfloor ? gv(o.cfloor) : (o.cdone ? '—' : '…')) + '</span>' : '') + pl + buy + '</div>';
    }
    var s = o.s, f = s.floor;
    return '<div class="cell">' + (o.num ? '<span class="num">#' + esc(o.num) + '</span>' : '') + '<img class="lg sq big" src="' + esc(o.img || '') + '" loading="lazy" style="object-fit:cover;border-radius:14px"><b>' + esc(o.name) + '</b><small style="color:var(--muted)">' + t('sticker') + '</small><span class="p">' + t('pw_floor') + ' ' + stP(s, f) + '</span>' + pl + buy + '</div>';
  }).join('');
  return status + sortBar + (items.length ? '<div class="grid">' + cells + '</div>' : (addrs.length && q && !q.loading && !q.err ? '<div class="empty">' + t('pw_none') + '</div>' : (!addrs.length ? '<div class="empty">' + t('pw_empty') + '</div>' : '')));
}
function pwFoot() {
  var q = S.pw, addrs = pfWallets();
  return '<div class="demo">' + t('pw_note') + (q && q.other ? ' · ' + q.other + ' ' + t('pw_other') : '') + '</div>' + (addrs.length ? '<div class="pacts"><button data-act="pwreload">↻ ' + t('retry') + '</button></div>' : '') +
    '<div class="card" style="padding:12px"><b>' + t('pf_bk') + '</b><textarea id="pf_bk" rows="3" placeholder="{…}" style="width:100%;margin-top:6px;box-sizing:border-box"></textarea><div class="pacts" style="margin-top:6px"><button data-act="pfexp" class="chip">⬆ ' + t('pf_export') + '</button><button data-act="pwpaste" data-v="pf_bk" class="chip">📋</button><button data-act="pfimp" class="chip on">⬇ ' + t('pf_import') + '</button></div></div>';
}
function paintProfile() {
  var P = S.prof, p = S.p;
  var name = U.first_name || 'User', un = U.username ? '@' + U.username : '@username';
  var av = U.photo_url ? '<img class="av" src="' + esc(U.photo_url) + '">' : '<div class="av">' + esc(name.charAt(0).toUpperCase()) + '</div>';
  var total = 0, wch = 0, cost = 0;
  P.items.forEach(function (it) { var g = giftById(it.gid); if (g && g.floor != null) { var v = g.floor * it.qty; total += v; wch += v * g.change; if (it.cost > 0) cost += it.cost * it.qty; } });
  var pch = total ? wch / total : 0;
  var tabs = '<button class="' + (p.tab === 'assets' ? 'on' : '') + '" data-act="ptab" data-v="assets">' + t('assets') + '</button>' +
    '<button class="' + (p.tab === 'all' ? 'on' : '') + '" data-act="ptab" data-v="all">' + t('all_gifts') + '</button>' +
    P.cols.map(function (c) { return '<button class="' + (p.tab === c.id ? 'on' : '') + '" data-act="ptab" data-v="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') +
    '<button data-act="paddcol">+ ' + t('add_collection') + '</button>';
  var body;
  if (p.tab === 'all') {
    body = '<div class="grid">' + S.cache.gifts.map(function (g) {
      return '<div class="cell" data-act="pgiftadd" data-v="' + esc(g.id) + '"><span class="addb">+</span>' + gImg(g, null, 'lg sq big') + '<b>' + esc(g.name) + '</b><span class="p">' + gv(g.floor) + '</span></div>';
    }).join('') + '</div>';
  } else {
    var items = p.tab === 'assets' ? P.items : P.items.filter(function (i) { return i.col === p.tab; });
    body = items.length ? '<div class="grid">' + items.map(function (it) {
      var g = giftById(it.gid); if (!g) return '';
      return '<div class="cell" data-act="' + (p.edit ? 'noop' : 'pitem') + '" data-v="' + esc(it.uid) + '">' +
        (p.edit ? '<button class="x" data-act="pdel" data-v="' + esc(it.uid) + '">×</button>' : (it.num ? '<span class="num">#' + esc(it.num) + '</span>' : '')) +
        gImg(g, null, 'lg sq big') + '<b>' + esc(g.name) + (it.qty > 1 ? ' ×' + it.qty : '') + '</b><span class="p">' + (g.floor != null ? gv(g.floor * it.qty) : t('no_listings_yet')) + '</span>' +
        (it.cost > 0 && g.floor != null ? '<small class="' + (g.floor >= it.cost ? 'up-t' : 'down-t') + '">' + (g.floor >= it.cost ? '+' : '') + ((g.floor - it.cost) / it.cost * 100).toFixed(1) + '%</small>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="empty">' + t('empty_assets') + '</div>';
  }
  $('#view').innerHTML =
    '<div class="pf">' + av + '<h2>' + esc(name) + '</h2></div>' + wcardHtml(total, name, un) +
    '<div class="pacts"><button data-act="padd">' + ICON.plus + t('add') + '</button><button class="' + (p.edit ? 'on' : '') + '" data-act="pedit">' + ICON.edit + t('edit') + '</button><button data-act="pmore">' + ICON.more + t('more') + '</button></div>' +
    '<div class="pacts"><button data-act="myalerts">' + ICON.bellI + t('my_alerts') + '</button><button data-act="calc">' + ICON.calc + t('calc') + '</button><button data-act="pcard">' + ICON.imgI + t('card') + '</button></div>' +
    '<div class="card"><div class="kv" style="display:block;padding:12px 0"><b class="u" style="color:var(--accent)">' + esc(un) + '</b><br><small style="color:var(--muted)">' + t('username') + '</small></div>' +
    '<div class="val"><b style="font-size:18px">' + gv(total) + '</b> <span class="' + (pch >= 0 ? 'up-t' : 'down-t') + '">' + (pch > 0 ? '+' : '') + pch.toFixed(2) + '%</span><small>' + t('assets_value') + (cost > 0 ? ' · ' + t('pnl') + ' <span class="' + (total - cost >= 0 ? 'up-t' : 'down-t') + '">' + (total - cost >= 0 ? '+' : '') + gv(total - cost) + '</span>' : '') + '</small>' +
    '<button class="pulse" data-act="ppulse">' + ICON.pulse + '</button></div></div>' +
    '<div class="tabs">' + tabs + '</div>' + body;
  wcBind(); wcFetchBal();
}
/* دمج سلاسل المحفظة على محور زمني موحّد (آخر قيمة معروفة تتكرر لو
   ناقصة، وأول قيمة حقيقية بتملأ قبل بدايتها). حارس v154: نقاط
   الـwhitespace {time} بتاعة فجوات الشارت وشموع NaN/Infinity عمرها
   ما تدخل الجمع — لا بتكتب فوق آخر قيمة حقيقية ولا بتحوّل المجموع
   NaN. وحيازة بكمية موجبة من غير شمعة حقيقية واحدة (أو كمية غير
   صالحة) ما بتتسقطش بصمت: المجموع ساعتها ناقص وغلط، فالنتيجة
   فاضية بصراحة. كمية صفر بس هي اللي مساهمتها صفر فعلًا وبتتخطى. */
function pfMergeSeries(all, items) {
  var series = (all || []).map(function (arr) {
    return (arr || []).filter(function (c) { return c && isFinite(c.time); })
      .slice().sort(function (a, b) { return a.time - b.time; });
  });
  var firstReal = series.map(function (arr) {
    for (var i = 0; i < arr.length; i++) if (chartCandleOk(arr[i])) return arr[i];
    return null;
  });
  var qty = series.map(function (arr, k) { return items && items[k] ? +items[k].qty : NaN; });
  for (var k = 0; k < series.length; k++) {
    if (qty[k] === 0) continue;
    if (!isFinite(qty[k]) || qty[k] < 0 || !firstReal[k]) return [];
  }
  var times = {};
  series.forEach(function (arr, k) {
    if (qty[k] === 0) return;
    arr.forEach(function (c) { times[c.time] = 1; });
  });
  var ts = Object.keys(times).map(Number).sort(function (a, b) { return a - b; });
  var idx = series.map(function () { return 0; });
  var last = series.map(function () { return null; });
  var out = [];
  ts.forEach(function (tm) {
    var o = { time: tm, open: 0, high: 0, low: 0, close: 0 }, n = 0;
    series.forEach(function (arr, k) {
      if (qty[k] === 0) return;
      while (idx[k] < arr.length && arr[idx[k]].time <= tm) {
        if (chartCandleOk(arr[idx[k]])) last[k] = arr[idx[k]];
        idx[k]++;
      }
      var c = last[k] || firstReal[k];
      o.open += c.open * qty[k]; o.high += c.high * qty[k];
      o.low += c.low * qty[k]; o.close += c.close * qty[k]; n++;
    });
    if (n && chartCandleOk(o)) out.push(o);
  });
  return out;
}
function vPortfolio(tok) {
  getGifts().then(function () {
    if (tok !== S.tok) return;
    var items = S.prof.items;
    var total = items.reduce(function (a, it) { return a + itemValue(it); }, 0);
    chartPage({
      img: Gifts.img('Portfolio'), sq: true, title: t('portfolio_chart'), price: gv(total), chg: 0, tfs: GTFS, tf: '1d', fname: 'portfolio',
      // priceTxt لهيدر صورة التصدير (المسارين): من غيرها المحفظة
      // كانت بتتصدّر بسعر فاضي في exportChart
      priceTxt: S.cur === 'gem' ? '💎 ' + nf(total, 2) : '$' + nf(total * Gifts.tonUsd, 2),
      shareText: t('portfolio_chart') + ' — ' + '💎 ' + nf(total, 2),
      fetch: function (tf) {
        if (!items.length) return Promise.resolve([]);
        return Promise.all(items.map(function (it) { var g = giftById(it.gid); return Gifts.chart(it.gid, '', tf, g.floor); })).then(function (all) {
          return pfMergeSeries(all, items);
        });
      }
    });
  });
}
function itemForm(gid, col) {
  var gifts = S.cache.gifts, cols = S.prof.cols;
  modal('<h3>' + t('add') + '</h3>' +
    '<div class="frow"><label>' + t('select_gift') + '</label><select id="f_g">' + gifts.map(function (g) { return '<option value="' + g.id + '" ' + (g.id === gid ? 'selected' : '') + '>' + esc(g.name) + '</option>'; }).join('') + '</select></div>' +
    '<div class="frow"><label>' + t('number') + '</label><input id="f_n" inputmode="numeric" placeholder="#"></div>' +
    '<div class="frow"><label>' + t('qty') + '</label><input id="f_q" type="number" min="1" value="1"></div>' +
    '<div class="frow"><label>' + t('cost_ph') + ' (TON)</label><input id="f_cost" type="number" inputmode="decimal" min="0" step="any"></div>' +
    (cols.length ? '<div class="frow"><label>' + t('collection') + '</label><select id="f_c"><option value="">' + t('no_collection') + '</option>' + cols.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === col ? 'selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>' : '') +
    '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('cancel') + '</button><button class="btn" data-act="fsave">' + t('save') + '</button></div>');
}

/* ---------- SETTINGS ---------- */
function seg(act, opts, cur) {
  return '<div class="seg">' + opts.map(function (o) { return '<button class="' + (cur === o[0] ? 'on' : '') + '" data-act="' + act + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
}
function sw(key) { return '<button class="sw ' + (S.alerts[key] ? 'on' : '') + '" data-act="alert" data-v="' + key + '"><i></i></button>'; }
function vSettings() {
  if (apiOn() && !S.pumpSynced) { S.pumpSynced = 1; apiPost('/api/pumpalerts', { action: 'get' }).then(function (x) { var r = x && x.j ? x.j : x; if (r && r.ok && !!r.on !== !!S.alerts.pumps) { S.alerts.pumps = !!r.on; store.set('alerts', S.alerts); if (S.tab === 'settings') vSettings(); } }); }
  var csNames = { candles: t('candles'), line: t('line'), area: t('area') };
  $('#view').innerHTML =
    '<div class="card">' +
    '<div class="srow"><span class="si" style="background:#6d5dfc">' + ICON.moon + '</span><b>' + t('theme') + '</b>' + seg('theme', [['dark', ICON.moon], ['light', ICON.sun], ['gold', '<span style="color:#f5b301;font-weight:800">★</span>']], S.theme) + '</div>' +
    '<div class="srow"><span class="si" style="background:#2f80ed">' + ICON.globe + '</span><b>' + t('language') + '</b>' + seg('lang', [['ru', 'RU'], ['en', 'EN'], ['ar', 'AR']], S.lang) + '</div>' +
    '<div class="srow"><span class="si" style="background:#1fb5b0">' + ICON.dollar + '</span><b>' + t('currency') + '</b>' + seg('cur', [['gem', GEM], ['usd', '$']], S.cur) + '</div>' +
    '<div class="srow" data-act="csToggle" style="cursor:pointer"><span class="si" style="background:#5b5ff0">' + ICON.chartI + '</span><b>' + t('chart_style') + '</b><span style="color:var(--muted)">' + csNames[S.cs] + ' ' + (S.csOpen ? '⌃' : '⌄') + '</span></div>' +
    (S.csOpen ? '<div class="opts">' + ['candles', 'line', 'area'].map(function (k) { return '<button class="' + (S.cs === k ? 'on' : '') + '" data-act="cs" data-v="' + k + '">' + csNames[k] + '</button>'; }).join('') + '</div>' : '') +
    '</div>' +
    '<div class="lbl">' + t('alerts') + '</div>' +
    '<div class="card">' +
    '<div class="srow"><span class="si" style="background:#6d5dfc">' + ICON.brief + '</span><b>' + t('portfolio_summary') + '<small>' + t('portfolio_sub') + '</small></b>' + sw('portfolio') + '</div>' +
    '<div class="srow"><span class="si" style="background:#22c55e">' + ICON.bolt + '</span><b>' + t('pumps') + '<small>' + t('pumps_sub') + '</small></b>' + sw('pumps') + '</div></div>' +
    (apiOn() ? '' : '<div class="note">' + t('needs_server') + '</div>') +
    '<div class="promos">' +
    '<button class="promo" data-act="grp" style="background:linear-gradient(135deg,var(--card),#7c4a1b55)"><span class="si" style="background:#f97316">' + ICON.users + '</span><b>' + t('to_group') + '</b><small>' + t('to_group_sub') + '</small></button>' +
    '<button class="promo" data-act="chn" style="background:linear-gradient(135deg,var(--card),#1b3f7c55)"><span class="si" style="background:#3b82f6">' + ICON.mega + '</span><b>' + t('to_channel') + '</b><small>' + t('to_channel_sub') + '</small></button></div>' +
    (diagOn() ? '<div style="text-align:center;margin-top:10px"><button class="chip" data-act="diag">' + t('diagnostics') + '</button> <button class="chip" data-act="stat">📊 ' + t('st_title') + '</button></div>' : '') +
    '<div class="attr">' + t('data_credit') + ': TG Gifts (tggifts.com) · Baltic Assets (balticassets.eu) — CC BY 4.0<br>NFT: <a href="https://opensea.io" target="_blank" rel="noopener" style="color:var(--accent)">OpenSea</a><br>Powered by <a href="https://www.coingecko.com" target="_blank" rel="noopener" style="color:var(--accent)">CoinGecko</a><br>Charts: TradingView Lightweight Charts™<br>' + esc(CONFIG.BRAND) + ' v' + esc(CONFIG.VERSION) + '<br>Thanks to <a href="https://t.me/GiftChanges" target="_blank" rel="noopener" style="color:var(--accent)">@GiftChanges</a> for this API</div>';
}

/* ---------- actions ---------- */
function openTg(url) { try { if (tg && tg.openTelegramLink) return tg.openTelegramLink(url); } catch (e) {} window.open(url, '_blank'); }
var A = {
  noop: function () {},
  welcome_x: function () { store.set('welcome_seen', 1); var w = $('#welcome'); if (w) w.remove(); },
  tab: function (v) { setTab(v); },
  ptbuy: function (v) { ptOpenTrade(v, 'spot'); },
  ptpos: function (v) { ptPosModal(+v); },
  pttmode: function (v) { if (!PT.tr) return; PT.tr.mode = v; PT.tr.sell = false; PT.tr.coid = ptUuid(); ptTradeModal(); ptQuoteSoon(0); },
  pttside: function (v) { if (!PT.tr) return; PT.tr.sell = v === 'sell'; PT.tr.coid = ptUuid(); ptTradeModal(); ptQuoteSoon(0); },
  ptquick: function (v) { if (!PT.tr || !PT.me) return; var c = Math.floor(+PT.me.cash * (+v) / 100 * 100) / 100; PT.tr.amt = String(c); var i = $('#pt_amt'); if (i) i.value = PT.tr.amt; ptQuoteSoon(0); },
  ptgo: function () { ptConfirm(); },
  ptaddm: function () { var P = PT.pos; if (!P || P.busy) return; var v = ptAmt(($('#pt_addm') || {}).value); if (!v) return; P.busy = true; ptReq('POST', '/futures/add-margin', { client_order_id: P.coid, position_id: P.p.position_id, amount_gram: v }).then(function (j) { ptPosDone(j, t('tour_done')); }); },
  ptclose: function () { var P = PT.pos; if (!P || P.busy || !P.q || !P.q.ok || P.q.would_reject) return; P.busy = true; var go = $('#pt_go'); if (go) go.disabled = true; ptReq('POST', '/futures/close', { client_order_id: P.coid, position_id: P.p.position_id }).then(function (j) { ptPosDone(j, t('tour_done')); }); },
  tourtab: function (v) { PT.tab = v; PT.sig = ''; ptPaint(); if (v === 'rating') ptLoadLb(); },
  tourprz: function () { tourPrizes(); },
  tourhow: function () { ptHow(); },
  tourjoin: function () { PT.j.err = ''; PT.j.busy = false; ptJoinModal(); },
  tourgo: function () { ptJoin(); },
  tourchan: function () { if (PT.cfg && PT.cfg.channel_url) openTg(PT.cfg.channel_url); },
  tourrecheck: function () { ptReq('POST', '/join', { terms_accepted: true, terms_version: PT.cfg.terms_version, age_confirmed: true, display_mode: (PT.me && PT.me.display_mode) || 'player', display_consent_accepted: !!(PT.me && PT.me.display_consent_accepted), display_consent_version: PT.cfg.display_consent_version }).then(function (j) { if (j && j.ok) ptRefresh(); else toast(ptErr(j)); }); },
  tourterms: function () { if (PT.cfg && PT.cfg.terms_url) openExt(PT.cfg.terms_url); },
  tourretry: function () { PT.cfgErr = false; PT.sig = ''; ptPaint(); ptConfig(function () { ptPaint(); ptRefresh(); }, true); },
  back: function () { back(); },
  retry: function () { S.cache.ct = 0; render(); },
  retrychart: function () { drawCP(); },
  mclose: function () { closeModal(); },
  sheetpick: function (v) { var f = SHEET_FN[+v]; closeModal(); if (f) f(); },
  pkpick: function (v) {
    if (PICK.multi) { PICK.onPick(v); paintPicker($('#pq').value); } else { closeModal(); PICK.onPick(v); }
  },
  // crypto
  stk: function (v) { go({ type: 'sticker', id: v }); },
  sttab: function (v) { S.st.tab = v; paintStickers(); },
  stview: function (v) { S.st.map = v === 'map'; paintStickers(); },
  ckind: function (v) { S.c.kind = v; S.c.tab = 'all'; S.c.q = ''; vCrypto(S.tok); },
  nsrc: function (v) { S.c.nsrc = v; var b = $('#news_box'); if (b && S.cache.news) b.innerHTML = newsListHtml(S.cache.news); },
  nopen: function (v) { openExt(v); },
  ntr: function (v) { openExt('https://translate.google.com/translate?sl=auto&tl=ar&u=' + encodeURIComponent(v)); },
  ctab: function (v) { S.c.tab = v; paintCrypto(); },
  cview: function (v) { S.c.grid = v === 'grid'; S.c.map = v === 'map'; paintCrypto(); },
  mshare: function () {
    var link = 'https://t.me/' + CONFIG.BOT_USERNAME;
    openTg('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('@' + CONFIG.BRAND + ' — ' + t('map')));
  },
  csort: function () {
    var k = S.c.key, opts = [['cap', t('market_cap')], ['price', t('price')], ['chg', t('change24')], ['name', t('name')]];
    var rows = opts.map(function (o) { return { l: o[1], on: k === o[0], f: function () { S.c.key = o[0]; paintCryptoList(); } }; });
    rows.push({ l: S.c.asc ? t('desc') : t('asc'), f: function () { S.c.asc = !S.c.asc; paintCryptoList(); } });
    sheet(t('sort_by'), rows);
  },
  addcoins: function () {
    picker({ title: t('add_coins'), multi: true, isSel: function (id) { return S.favC.indexOf(id) >= 0; },
      items: S.cache.coins.map(function (c) { return { id: c.id, name: c.name, sub: c.symbol.toUpperCase(), img: c.image }; }),
      onPick: function (id) { toggle(S.favC, id, 'favC'); paintCryptoList(); } });
  },
  coin: function (v) { go({ type: 'coin', id: v }); },
  xcoin: function (v) {
    Crypto.byId(v).then(function (c) {
      if (!c) return;
      S.cache.extra = S.cache.extra || {}; S.cache.extra[c.id] = c;
      go({ type: 'coin', id: c.id });
    }).catch(function () {});
  },
  // chart page
  cptab: function (v) {
    S.cpState.tab = v;
    document.querySelectorAll('.tabs2 button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    paintCP();
  },
  tf: function (v) {
    S.cpState.tf = v;
    document.querySelectorAll('.tf').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    drawCP();
  },
  fav: function () {
    S.cp.toggleFav();
    var on = S.cp.isFav(), b = $('#favbtn');
    b.classList.toggle('on', on); b.innerHTML = on ? ICON.heartF : ICON.heart;
  },
  share: function () {
    var link = 'https://t.me/' + CONFIG.BOT_USERNAME;
    openTg('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(S.cp.shareText || CONFIG.BRAND));
  },
  dl: function () { if (S.cpState && S.cpState.tab === 'price') exportChart(); },
  mdl: function () { exportMap(); },
  expsave: function () {
    var a = document.createElement('a'); a.href = S.expUrl; a.download = S.expName || 'arbton.png';
    document.body.appendChild(a); a.click(); a.remove();
  },
  dfilter: function (v) { S.df = v; paintDeals($('#glist')); },
  gsort: function () {
    var gs = S.gs, opts = [['floor_d', 's_floor_d'], ['floor_a', 's_floor_a'], ['chg_d', 's_chg_d'], ['chg_a', 's_chg_a'], ['name', 's_name'], ['sales', 's_sales'], ['vol', 's_vol']];
    loadExtra();
    modal('<h3>' + t('sort_filter') + '</h3><div class="opts col">' + opts.map(function (o) { return '<button class="' + (gs.sort === o[0] ? 'on' : '') + '" data-act="gsortset" data-v="' + o[0] + '">' + t(o[1]) + '</button>'; }).join('') + '</div>' +
      '<div class="frow"><label>' + t('p_min') + '</label><input id="gs_min" type="number" inputmode="decimal" min="0" step="any" value="' + esc(gs.min) + '"></div>' +
      '<div class="frow"><label>' + t('p_max') + '</label><input id="gs_max" type="number" inputmode="decimal" min="0" step="any" value="' + esc(gs.max) + '"></div>' +
      '<div class="btns"><button class="btn ghost" data-act="gsreset">' + t('reset') + '</button><button class="btn" data-act="gsapply">' + t('apply') + '</button></div>');
  },
  gsortset: function (v) { S.gs.sort = v; var o = $('#modal .opts'); if (o) o.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); }); },
  gsapply: function () { S.gs.min = $('#gs_min').value.trim(); S.gs.max = $('#gs_max').value.trim(); store.set('gs', S.gs); closeModal(); paintGifts(); },
  gsreset: function () { S.gs = { sort: 'floor_d', min: '', max: '' }; store.set('gs', S.gs); closeModal(); paintGifts(); },
  expsend: function () {
    var b = S.expDoc || S.expBlob; if (!b) return;
    var rd = new FileReader(), asDoc = !!S.expDoc;
    rd.onload = function () {
      var body = { image: rd.result, caption: '@' + CONFIG.BRAND + (S.expName ? ' · ' + S.expName.replace(/\.png$/, '') : '') };
      if (asDoc) { body.doc = true; body.name = (S.expName || 'arbton.png').replace(/\.png$/, '.jpg'); }
      apiPost('/api/photo', body)
        .then(function (r) { toast(r && r.ok ? t('sent_ok') : (r && r.error === 'too_large') ? t('send_big') : t('send_fail') + (r && r.error ? ' [' + r.error + ']' : '')); });
    };
    rd.readAsDataURL(b);
  },
  pan: function () {
    var c = S.cp; if (!c || !c.analyze) return; S.an = S.an || { kind: 'analysis', tf: '4h' };
    var seg = function (act, cur, arr) { return '<div class="seg">' + arr.map(function (x) { return '<button data-act="' + act + '" data-v="' + x[0] + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    modal('<h3>' + t('an_title') + ' · ' + esc(c.analyze.symbol.toUpperCase()) + '</h3>' +
      '<div class="frow"><label>' + t('an_kind') + '</label>' + seg('ankind', S.an.kind, [['analysis', t('an_analysis')], ['signal', t('an_signal')]]) + '</div>' +
      '<div class="frow"><label>' + t('an_tf') + '</label>' + seg('antf', S.an.tf, [['15m', '15m'], ['1h', '1h'], ['4h', '4h'], ['1d', '1d']]) + '</div>' +
      '<p class="muted" style="font-size:12px;margin:8px 0">' + t('an_note') + '</p>' +
      '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn" id="an_go" data-act="ansend">' + t('an_send') + '</button></div>');
  },
  ankind: function (v) { S.an.kind = v; A.pan(); },
  antf: function (v) { S.an.tf = v; A.pan(); },
  ansend: function () {
    var c = S.cp; if (!c || !c.analyze || S.anBusy) return; S.anBusy = true;
    var b = $('#an_go'); if (b) { b.disabled = true; b.textContent = t('an_sending'); }
    apiPost('/api/analyze', { symbol: c.analyze.symbol, tf: S.an.tf, kind: S.an.kind, lang: S.lang }).then(function (r) {
      S.anBusy = false; closeModal();
      toast(r && r.ok ? t('an_ok') : t(r && r.error === 'nopair' ? 'an_nopair' : r && r.error === 'limit' ? 'an_limit' : 'an_fail') + (r && r.detail ? ' [' + r.detail + ']' : (r ? '' : ' [no response]')));
    }, function () { S.anBusy = false; closeModal(); toast(t('an_fail')); });
  },
  palert: function () {
    var c = S.cp, name = c && c.alertName; if (!name) return;
    var coin = !!c.alertCoin, types = coin ? [['below', 'a_below'], ['above', 'a_above'], ['rise', 'a_rise'], ['drop', 'a_drop']]
      : [['below', 'a_below'], ['above', 'a_above'], ['drop', 'a_drop'], ['rise', 'a_rise'], ['deal', 'a_deal'], ['vol', 'a_vol']];
    S.altype = 'below';
    modal('<h3>' + t('alert_title') + ' · ' + esc(name) + '</h3>' +
      '<div class="frow"><select id="al_op">' + types.map(function (x) { return '<option value="' + x[0] + '">' + t(x[1]) + '</option>'; }).join('') + '</select></div>' +
      (coin ? '' : '<div class="frow" id="al_mb"><select id="al_m"><option value="">' + t('al_anymodel') + '</option></select><select id="al_b"><option value="">' + t('al_anybd') + '</option></select></div>') +
      '<div class="frow"><label id="al_lbl">' + (coin ? t('alert_price_usd') : t('a_val_ton')) + '</label><input id="al_p" type="number" inputmode="decimal" min="0" step="any"></div>' +
      '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn" data-act="alertsave">' + t('alert_save') + '</button></div>');
    if (!coin) {
      var ag = giftByName(name), pm = c.alertModel || '';
      if (ag) Gifts.models(ag.id).then(function (ms) { var el = $('#al_m'); if (!el) return; (ms || []).map(function (m) { return m.name; }).sort().forEach(function (n) { el.insertAdjacentHTML('beforeend', '<option' + (n === pm ? ' selected' : '') + '>' + esc(n) + '</option>'); }); }).catch(function () {});
      bdColors().then(function () { var el = $('#al_b'); if (!el) return; Object.keys(BDN).sort().forEach(function (n) { el.insertAdjacentHTML('beforeend', '<option' + (n === c.alertBd ? ' selected' : '') + '>' + esc(n) + '</option>'); }); });
      if (c.alertP) { var pe = $('#al_p'); if (pe) pe.value = c.alertP; }
    }
    $('#al_op').addEventListener('change', function () {
      var v = this.value; var mb = $('#al_mb'); if (mb) mb.style.display = (v === 'below' || v === 'above') ? '' : 'none'; $('#al_lbl').textContent = coin ? ((v === 'rise' || v === 'drop') ? t('a_val_pct') : t('alert_price_usd')) : (v === 'drop' || v === 'rise' || v === 'deal') ? t('a_val_pct') : v === 'vol' ? t('a_val_n') : t('a_val_ton');
    });
  },
  alertsave: function () {
    var p = parseFloat($('#al_p').value), ty = $('#al_op').value;
    if (!(p > 0)) return;
    var body = S.cp.alertCoin ? { action: 'add', kind: 'coin', coinId: S.cp.alertCoin.id, name: S.cp.alertCoin.name, symbol: S.cp.alertCoin.symbol, price: p, op: ty === 'above' ? '>=' : '<=', type: (ty === 'rise' || ty === 'drop') ? ty : undefined }
      : { action: 'add', gift: S.cp.alertName, price: p, op: ty === 'above' ? '>=' : '<=', type: ['drop', 'rise', 'deal', 'vol'].indexOf(ty) >= 0 ? ty : undefined, model: ($('#al_m') || {}).value || undefined, backdrop: ($('#al_b') || {}).value || undefined };
    apiPost('/api/alerts', body).then(function (r) { closeModal(); toast(r && r.ok ? t('alert_ok') : t('alert_fail')); });
  },
  // صفحة تنبيهاتي (من الملف الشخصي)
  gcard: function () { if (S.cp && S.cp.card) exportCard(S.cp.card); },
  pcard: function () {
    var rows = S.prof.items.map(function (it) { var g = giftById(it.gid); return g && g.floor != null ? [g.name + (it.qty > 1 ? ' ×' + it.qty : ''), g.floor * it.qty] : null; }).filter(Boolean).sort(function (p, q) { return q[1] - p[1]; });
    var total = rows.reduce(function (s, r) { return s + r[1]; }, 0), wch = 0;
    S.prof.items.forEach(function (it) { var g = giftById(it.gid); if (g && g.floor != null) wch += g.floor * it.qty * g.change; });
    exportCard({ title: t('portfolio_chart'), sub: '', g: null, price: total, chg: total ? wch / total : 0, rows: rows.slice(0, 6).map(function (r) { return [r[0], '💎 ' + nf(r[1], 2)]; }) });
  },
  calc: function () {
    var r = Gifts.tonUsd || 0;
    modal('<h3>' + t('calc') + '</h3><div class="lbl" style="margin:4px 0">' + t('c_conv') + ' · ' + t('c_rate') + ' 1 TON = $' + nf(r, 3) + '</div>' +
      '<div class="frow" style="display:flex;gap:8px"><input id="cc_ton" type="number" inputmode="decimal" placeholder="TON" step="any"><input id="cc_usd" type="number" inputmode="decimal" placeholder="USD" step="any"></div>' +
      '<div class="lbl" style="margin:14px 0 0">' + t('c_pnl') + '</div>' +
      '<div class="frow" style="display:flex;gap:8px"><div style="flex:1"><label>' + t('c_buy') + '</label><input id="cc_buy" type="number" inputmode="decimal" step="any"></div><div style="flex:1"><label>' + t('c_sell') + '</label><input id="cc_sell" type="number" inputmode="decimal" step="any"></div></div>' +
      '<div class="frow" style="display:flex;gap:8px"><div style="flex:1"><label>' + t('c_qty') + '</label><input id="cc_qty" type="number" min="1" value="1"></div><div style="flex:1"><label>' + t('c_fee')+ '</label><input id="cc_fee" type="number" step="any" value="5"></div></div>' +
      '<div class="card" id="cc_out" style="margin:8px 0"><div class="kv"><span>' + t('c_net') + '</span><b>—</b></div><div class="kv"><span>' + t('c_roi') + '</span><b>—</b></div></div>' +
      '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
  },
  myalerts: function () {
    if (!apiOn()) return modal('<h3>' + t('my_alerts') + '</h3><div class="note">' + t('alerts_need_tg') + '</div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    modal('<h3>' + t('my_alerts') + '</h3><div id="al_list"><div class="loading">' + t('loading') + '</div></div><div id="sub_list"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    apiPost('/api/alerts', { action: 'list' }).then(paintAlertList);
    apiPost('/api/subs', { action: 'list' }).then(paintSubList);
  },
  wcedit: function () { S.wcEdit = !S.wcEdit; S.wcSel = S.wcEdit && WC().stk.length ? WC().stk.length - 1 : null; paintProfile(); },
  wctheme: function () {
    bdColors().then(function () {
      var w = WC(), sw = function (act, v, c1, c2, name, on) { return '<button class="wsw' + (on ? ' on' : '') + '" data-act="' + act + '" data-v="' + esc(v) + '"><i style="background:radial-gradient(circle at 38% 40%,' + c2 + ',' + c1 + ' 85%)"></i><small>' + esc(name) + '</small></button>'; };
      var cur = w.c ? (w.bd || '') : '', all = {}; Object.keys(WC_BLK).forEach(function (k) { all[k] = WC_BLK[k].slice().reverse(); }); Object.keys(BDMAP).forEach(function (k) { all[k] = [BDMAP[k][1], BDMAP[k][0]]; });
      var cap = function (s) { return s.replace(/\b\w/g, function (m) { return m.toUpperCase(); }); };
      var bds = Object.keys(all).sort().map(function (k) { return sw('wccolor', 'bd:' + k, all[k][0], all[k][1], cap(k), cur === k); }).join('');
      var ths = Object.keys(WC_TH).map(function (k) { return sw('wccolor', 'th:' + k, WC_TH[k][0], WC_TH[k][1], cap(k), !w.c && w.theme === k); }).join('');
      modal('<h3>' + t('wc_color') + '</h3><div class="wsws">' + ths + bds + '</div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    });
  },
  wccolor: function (v) {
    var w = WC(), p = String(v).split(':'), k = p.slice(1).join(':');
    if (p[0] === 'th') { w.theme = k; delete w.c; delete w.bd; }
    else { var pair = BDMAP[k] ? [BDMAP[k][1], BDMAP[k][0]] : WC_BLK[k] ? WC_BLK[k].slice().reverse() : null; if (!pair) return; w.c = [pair[0], pair[1], wcMix(pair[1], 0.4)]; w.bd = k; }
    wcSave(); closeModal(); paintProfile();
  },
  wcadd: function () {
    getGifts().then(function (list) {
      modal('<h3>' + t('wc_sticker') + '</h3><div class="search">' + ICON.search + '<input id="wc_q" placeholder="' + esc(t('search_gifts')) + '"></div><div class="grid wcg" id="wc_g"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
      var paint = function (q) { q = (q || '').toLowerCase(); $('#wc_g').innerHTML = list.filter(function (g) { return !q || g.name.toLowerCase().indexOf(q) >= 0; }).slice(0, 80).map(function (g) { return '<div class="cell" data-act="wcpick" data-v="' + g.id + '">' + gImg(g, null, 'lg sq big') + '<b>' + esc(g.name) + '</b></div>'; }).join(''); };
      paint(''); $('#wc_q').addEventListener('input', function () { paint(this.value); });
    });
  },
  wcpick: function (v) {
    var g = giftById(v); if (!g) return; S.wcG = v;
    modal('<div class="loading">' + t('loading') + '</div>');
    Gifts.models(v).then(function (ms) {
      S.wcMs = ms || [];
      modal('<h3>' + esc(g.name) + ' · ' + t('gs_models') + '</h3><div class="grid wcg"><div class="cell" data-act="wcmodel" data-v="-1">' + gImg(g, null, 'lg sq big') + '<b>' + t('wc_nomodel') + '</b></div>' +
        S.wcMs.slice(0, 120).map(function (m, i) { return '<div class="cell" data-act="wcmodel" data-v="' + i + '">' + gImg(g, m.name, 'lg sq big') + '<b>' + esc(m.name) + '</b></div>'; }).join('') +
        '</div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    }).catch(function () { A.wcmodel('-1'); });
  },
  wcmodel: function (v) {
    var w = WC(), i = +v, m = i >= 0 && S.wcMs && S.wcMs[i] ? S.wcMs[i].name : null, n = w.stk.length;
    w.stk.push({ gid: S.wcG, m: m, x: 76 - (n % 3) * 8, y: 66 - (n % 3) * 6, s: 26 }); S.wcSel = n; S.wcEdit = true; wcSave(); closeModal(); paintProfile();
  },
  wcaddr: function () {
    var w = WC();
    modal('<h3>' + t('wc_wallet') + '</h3><div class="seg"><button class="' + (w.src !== 'wallet' ? 'on' : '') + '" data-act="wcsrc" data-v="assets">' + t('wc_src_assets') + '</button><button class="' + (w.src === 'wallet' ? 'on' : '') + '" data-act="wcsrc" data-v="wallet">' + t('wc_src_wallet') + '</button></div>' +
      '<div class="frow"><label>' + t('wc_addr') + '</label><input id="wc_addr" value="' + esc(w.addr || '') + '" placeholder="UQ… / EQ…" autocomplete="off" spellcheck="false"></div>' +
      '<div class="note">' + t('wc_addr_note') + '</div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn" data-act="wcaddrsave">' + t('alert_save') + '</button></div>');
  },
  wcsrc: function (v) { var w = WC(); w.src = v; wcSave(); document.querySelectorAll('#modal .seg button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === v); }); },
  wcaddrsave: function () {
    var w = WC(), v = ($('#wc_addr').value || '').trim().replace(/\s+/g, '');
    if (v && !/^[A-Za-z0-9_\-:]{40,70}$/.test(v)) { toast(t('wc_addr_bad')); return; }
    w.addr = v; if (!v) w.src = 'assets'; S.wcBal = null; S.wcBalT = 0; wcSave(); closeModal(); paintProfile();
  },
  wcbig: function () { var w = WC(), st = w.stk[S.wcSel]; if (st) { st.s = Math.min(80, st.s + 5); wcSave(); paintProfile(); } },
  wcsmall: function () { var w = WC(), st = w.stk[S.wcSel]; if (st) { st.s = Math.max(8, st.s - 5); wcSave(); paintProfile(); } },
  wcdel: function () { var w = WC(); if (S.wcSel != null && w.stk[S.wcSel]) { w.stk.splice(S.wcSel, 1); S.wcSel = w.stk.length ? w.stk.length - 1 : null; wcSave(); paintProfile(); } },
  wcsave: function () { wcExport(); },
  subsave: function (v) { var el = $('#subp_' + v), p = el ? parseFloat(el.value) : NaN; if (!(p > 0)) return; apiPost('/api/subs', { action: 'edit', index: +v, price: p }).then(function (r) { paintSubList(r); }); },
  subdel: function (v) { apiPost('/api/subs', { action: 'del', index: +v }).then(paintSubList); },
  gssub: function () {
    var s = gsS(); if (!s.cols.length) { toast(t('gs_pick')); return; }
    var f = [s.m.length ? t('gs_models') + ': ' + s.m.join(', ') : '', s.bd.length ? t('gs_bds') + ': ' + s.bd.join(', ') : '', s.sym.length ? t('gs_syms') + ': ' + s.sym.join(', ') : ''].filter(Boolean).join(' · ');
    modal('<h3>' + t('sub_title') + ' · ' + esc(s.cols.length > 1 ? s.cols.length + ' ' + t('gs_gifts_n') : s.cols[0]) + '</h3>' + (f ? '<div class="note">' + esc(f) + '</div>' : '') +
      '<div class="frow"><label>' + t('sub_price') + '</label><input id="sub_p" type="number" inputmode="decimal" min="0" step="any"></div>' +
      '<div class="note">' + t('sub_note') + '</div>' +
      '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn" data-act="gssubsave">' + t('alert_save') + '</button></div>');
  },
  gssubsave: function () {
    var s = gsS(), p = parseFloat($('#sub_p').value); if (!(p > 0)) return;
    var list = s.cols.slice(), n = list.length, okc = 0, lim = false;
    function nxt() {
      var c = list.shift(); if (!c) return Promise.resolve();
      return apiPost('/api/subs', { action: 'add', collection: c, models: s.m, backdrops: s.bd, symbols: s.sym, price: p, quiet: n > 1 }).then(function (r) { if (r && r.ok) okc++; else if (r && r.error === 'limit') { lim = true; list = []; } return nxt(); });
    }
    nxt().then(function () { closeModal(); toast(okc ? t('sub_ok') + (n > 1 ? ' (' + okc + '/' + n + ')' : '') : t(lim ? 'sub_limit' : 'alert_fail')); });
  },
  gstrack: function () {
    modal('<h3>🎯 ' + t('tk_title') + '</h3><div class="note">' + t('tk_note') + '</div><div class="frow"><input id="tk_link" placeholder="t.me/nft/PlushPepe-1234" autocomplete="off" style="width:100%"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button><button class="btn" data-act="tkadd">' + t('tk_add') + '</button></div><div id="tk_list"></div>');
    apiPost('/api/track', { action: 'list' }).then(paintTkList);
  },
  tkadd: function () {
    var el = $('#tk_link'), v = el ? el.value.trim() : ''; if (!v) return;
    apiPost('/api/track', { action: 'add', link: v }).then(function (r) { if (r && r.ok) { el.value = ''; paintTkList(r); } else toast(t(r && r.error === 'limit' ? 'sub_limit' : r && r.error === 'dup' ? 'tk_dup' : 'tk_bad')); });
  },
  tkdel: function (v) { apiPost('/api/track', { action: 'del', index: +v }).then(paintTkList); },
  aldel: function (v) { apiPost('/api/alerts', { action: 'del', index: +v }).then(paintAlertList); },
  expshare: function () { try { navigator.share({ files: [S.expFile], title: CONFIG.BRAND }); } catch (e) {} },
  cpmode: function (v) { S.cpState.mode = v; S.cpState.userMode = true; S.cpState.metaMarkets = null; if (v === 'frag' || (S.cp && S.cp.isModel)) S.cpState.market = 'all'; paintCP(); },
  cpcur: function (v) { S.cpState.cur = v; paintCP(); },
  cpstyle: function (v) { S.cpState.style = v; paintCP(); },
  cpmkt: function (v) { S.cpState.market = v; S.cpState.sn = 40; paintCP(); },
  // v155: حبة السوق العائمة + شيت إعدادات الشارت (هدية/موديل بس)
  chmkt: function () { openGiftMarketSheet(); },
  chmktpick: function (v) { closeModal(); S.cpState.market = v; S.cpState.sn = 40; paintCP(); },
  chset: function () { openChartSettings(); },
  chviews: function () { openViewsSheet(); },
  chsettype: function (v) { if (!S.chDraft) S.chDraft = giftChartSettings(); S.chDraft.type = v; applyGiftChartSettings(); paintChartSettings(); },
  chsetma: function (v) { if (!S.chDraft) S.chDraft = giftChartSettings(); S.chDraft.ma = v; applyGiftChartSettings(); paintChartSettings(); },
  chsetdone: function () {
    applyGiftChartSettings();
    S.chDraft = null;
    closeModal();
  },
  shp: function (v) { if ($('#gsshare')) { gsS().shp = v; gsShare(); } else { S.cpState.shp = v; paintCP(); } },
  smore: function () { S.cpState.sn = (S.cpState.sn || 40) + 40; paintCP(); },
  nft: function (v) { if (v) openTg('https://t.me/nft/' + encodeURIComponent(v)); },
  cpmodels: function () { go({ type: 'models', id: S.cp.gid }); },
  // gifts
  diag: function () {
    if (!diagOn()) return;
    modal('<h3>' + t('diagnostics') + '</h3><div id="dg" class="loading">' + t('loading') + '</div>');
    Promise.all([Gifts.diagnose(), apiOn() ? apiPost('/api/gs', { kind: 'diag' }).catch(function () { return null; }) : Promise.resolve(null)]).then(function (z) {
      var rows = z[0], gd = z[1] && z[1].ok && z[1].data, el = $('#dg'); if (!el) return;
      if (gd) { var gl = { gs_collections: 'Gift Satellite (collections)', gs_search: 'Gift Satellite (search)', thermos: '≈' }; Object.keys(gl).forEach(function (k) { if (gd[k]) rows = rows.concat([[gl[k], gd[k].ok, 'HTTP ' + gd[k].s + (gd[k].b ? ' · ' + gd[k].b : '')]]); }); }
      var sc = document.querySelector('script[src^="app.js"]'), idata = !!(window.Telegram && Telegram.WebApp && Telegram.WebApp.initData);
      rows = rows.concat([['Backend URL (config.js)', !!CONFIG.API_URL, CONFIG.API_URL ? 'set' : 'empty'], ['Telegram initData', idata, idata ? 'ok' : 'missing — open from the bot menu button'], ['Files', true, sc ? sc.getAttribute('src') : '?']]);
      el.className = '';
      el.innerHTML = rows.map(function (r) {
        return '<div class="kv" style="padding:9px 0;gap:10px"><span style="flex:1">' + esc(r[0]) + '</span><b style="font-size:12px;text-align:end;color:var(--' + (r[1] ? 'up' : 'down') + ')">' + (r[1] ? '✓ ' : '✗ ') + esc(r[2]) + '</b></div>';
      }).join('') + '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>';
    });
  },
  gretry: function () { Gifts.reset(); S.cache.gifts = null; render(); },
  hubtab: function (v) { HUB.tab = v; HUB.n = 40; hubRefresh(); if (tapeViewVisible()) ensureTapePoll(); },
  hubwin: function (v) { HUB.win = v; hubRefresh(); },
  hubmk: function (v) { HUB.mk = v; HUB.n = 40; hubRefresh(); },
  hubrank: function (v) { HUB.rank = v; hubRefresh(); },
  hubpr: function (v) { HUB.pr = v; HUB.n = 40; hubRefresh(); },
  hubfs: function (v) { HUB.fs = v; hubRefresh(); },
  hubbelow: function () { HUB.below = !HUB.below; HUB.n = 40; hubRefresh(); },
  hubmore: function () { HUB.n += 40; hubRefresh(); },
  hubcur: function (v) { S.cur = v === 'usd' ? 'usd' : 'gem'; store.set('cur', S.cur); hubRefresh(); },
  gtab: function (v) { S.g.tab = v; paintGifts(); },
  ghero: function (v) { GHERO.sel = +v || 0; GHERO.id = null; paintHero(); },
  gopen: function (v) { go({ type: 'glist', id: v }); },
  gstats: function (v) { go({ type: 'gstats', id: v }); },
  glmk: function (v) { GL.mk = v; GL.n = 60; var g = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; }); if (g) vGlist(S.tok); },
  glmore: function () { GL.n += 60; var g = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; }); if (g) paintGlistBody(g); },
  glretry: function () { var g = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; }); if (g) glFetch(g); },
  gstmode: function (v) { GST.mode = v === 'cnt' ? 'cnt' : 'vol'; var g = (S.cache.gifts || []).find(function (x) { return x.id === GST.id; }); if (g) paintGstatsBody(g); },
  rankretry: function () { var b = $('#glist'); if (b) apiPost('/api/rank', { fresh: true }).then(function () { paintRank(b); }); },
  rankdiag: function () { var tx = JSON.stringify(S.rankErr || {}, null, 1).slice(0, 6000); try { navigator.clipboard.writeText(tx); } catch (e) {} modal('<h3>' + t('rank_diag') + '</h3><textarea style="width:100%;height:240px;direction:ltr" readonly>' + esc(tx) + '</textarea><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>'); },
  rankopen: function () { try { Telegram.WebApp.openLink('https://gramnews.org/numbers'); } catch (e) { window.open('https://gramnews.org/numbers', '_blank'); } },
  arb: function () { go({ type: 'arb' }); },
  gsrch: function (v) { gsS().mode = v === 'sales' ? 'sales' : 'list'; go({ type: 'gsearch' }); },
  gsmode: function (v) { gsS().mode = v; paintGsearch(); },
  gsgo: function () {
    var s = gsS(); if (!s.cols.length) { toast(t('gs_pick')); return; } if (!apiOn()) { toast(t('gs_need_backend')); return; }
    if (s.mode === 'sales') { if (s.cols.length !== 1) { toast(t('gs_one_sales')); return; } gsFetchSales(0); return; }
    s.busy = true; s.err = ''; paintGsRes();
    if (s.cols.length === 1) {
      s.multi = null;
      var cnt = function (r) { var n = 0; if (r && r.ok && r.data) Object.keys(r.data).forEach(function (k) { n += (r.data[k] || []).length; }); return n; };
      var one = function (att) { return apiPost('/api/gs', { kind: 'search', collection: s.cols[0], models: s.m, backdrops: s.bd, symbols: s.sym, number: s.num }).then(function (r) { var part = r && r.ok && Object.keys(r.errs || {}).length; if (part && att < 3) return new Promise(function (y) { setTimeout(y, 600 * att); }).then(function () { return one(att + 1); }).then(function (r2) { return cnt(r2) >= cnt(r) ? r2 : r; }); return r; }); };
      one(1).then(function (r) {
        s.busy = false; if (!r || !r.ok) { s.err = (r && r.error === 'busy') ? t('gs_busy') : t('gs_err') + (r && r.error ? ' (' + r.error + ')' : '') + (/50\d|429/.test(String(r && r.error || '')) ? ' — ' + t('gs_src_down') : ''); s.res = null; } else { s.res = r.data; s.at = Date.now(); s.errs = r.errs || {}; var ek = Object.keys(r.errs || {}); if (ek.length && ek.length === Object.keys(r.data).length) { s.err = t('gs_err') + ' (' + r.errs[ek[0]] + ')' + (/HTTP 5|net /.test(r.errs[ek[0]]) ? '\n' + t('gs_down') : ''); s.res = null; } else if (!s.m.length && !s.bd.length && !s.sym.length && !s.num) { var gg = giftByName(s.cols[0]); if (gg) liveFloorApply(gg, r.data, r.errs); } } paintGsRes();
      });
      return;
    }
    gsMulti(s.cols.slice(), true);
  },
  gsretry: function () { var s = gsS(), l = Object.keys(s.bad || {}); if (l.length && !s.busy) gsMulti(l, false); },
  gsexp: function (v) { var s = gsS(); s.exp = s.exp || {}; s.exp[v] = !s.exp[v]; paintGsRes(); },
  gsmore: function () { gsFetchSales(gsS().page); },
  gspick: function (v, el) {
    if (el.classList.contains('dis')) return;
    var ttl = { col: t('gs_gift'), m: t('gs_models'), bd: t('gs_bds'), sym: t('gs_syms') }[v];
    modal('<h3>' + esc(ttl) + '</h3><div class="search"><input id="gsq" placeholder="' + esc(t('adv_search')) + '" autocomplete="off"></div><div class="gspl">' + gsPickRows(v) + '</div><div class="btns"><button class="btn" data-act="gspdone">' + t('done') + '</button></div>');
    applyBd();
  },
  gspsel: function (v, el) {
    var s = gsS(), n = el.dataset.n || '';
    if (v === 'col') {
      var all = S.gscols && S.gscols.length ? S.gscols : (S.cache.gifts || []).map(function (x) { return x.name; }).sort();
      var before = s.cols.join('|');
      if (!n) s.cols = []; else if (n === '*all') s.cols = s.cols.length === all.length ? [] : all.slice(); else { var cx = s.cols.indexOf(n); if (cx >= 0) s.cols.splice(cx, 1); else s.cols.push(n); }
      s.col = s.cols.length === 1 ? s.cols[0] : '';
      if (s.cols.join('|') !== before) { s.m = []; s.bd = []; s.sym = []; s.attrs = null; s.res = null; s.multi = null; s.rows = []; s.page = 0; }
      var gl0 = document.querySelector('#modal .gspl'); if (gl0) { gl0.innerHTML = gsPickRows('col'); applyBd(); var q0 = $('#gsq'); if (q0 && q0.value) q0.dispatchEvent(new Event('input', { bubbles: true })); }
      paintGsearch(); if (s.col) gsLoadAttrs(); return;
    }
    // اختيار متعدد: بنفضل في المودال ونحدّث العلامات
    if (!n) s[v] = []; else { var ix = s[v].indexOf(n); if (ix >= 0) s[v].splice(ix, 1); else s[v].push(n); }
    var gl = document.querySelector('#modal .gspl'); if (gl) { gl.innerHTML = gsPickRows(v); applyBd(); var qi = $('#gsq'); if (qi && qi.value) qi.dispatchEvent(new Event('input', { bubbles: true })); }
    paintGsearch();
  },
  gspdone: function () { closeModal(); paintGsearch(); },
  gsact: function (v, el) {
    if (!v) return; var d = (el && el.dataset) || {}, mk = d.mk || '', col = d.col || '', model = d.model || '', bd = d.bdn || '', price = +d.price || 0, num = String(v).split('-').pop(), link = d.link || '';
    var hasNum = /^\d+$/.test(num) && String(v).indexOf('-') > 0, g = col && giftByName(col);
    var MB = { portals: 'https://t.me/portals/market', mrkt: 'https://t.me/mrkt/app' };
    // رابط الهدية نفسها بييجي من السيرفر في data-link بس، بصيغته المثبتة:
    // MRKT ‏startapp=<dashed UUID> وPortals ‏startapp=gift_<dashed UUID>.
    // slug المجموعة (creamy-bowl-<number>) فشل في تجربة مصطفى فاتشال خالص؛
    // من غير رابط سيرفر صالح بنفتح السوق العام بدل رابط مخترع.
    var UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', srv = '';
    if (mk === 'mrkt') srv = new RegExp('^https://t\\.me/mrkt/app\\?startapp=' + UUID + '$').test(link) ? link : '';
    else if (mk === 'portals') srv = new RegExp('^https://t\\.me/portals/market\\?startapp=gift_' + UUID + '$').test(link) ? link : '';
    else if (/^https:\/\//.test(link) && link.indexOf('t.me/nft/') < 0) srv = link;
    var murl = srv || MB[mk] || '';
    var nft = hasNum ? 'https://t.me/nft/' + v : '';
    S.gsAct = { v: v, col: col, model: model, bd: bd, price: price, murl: murl, nft: nft };
    modal('<h3>' + esc(col ? col + (hasNum ? ' #' + num : '') : v) + '</h3>' +
      '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' + gsTile(col, model, bd, 'pf', true) + '<div><div>' + esc([model, bd].filter(Boolean).join(' · ')) + '</div><div style="font-weight:800;font-size:18px;margin-top:4px">' + GEM + nf(price, 2) + '</div><small style="color:var(--muted)">' + (mk ? mkTag(mk, GS_MKN[mk] || mk) : '') + '</small></div></div>' +
      '<div class="btns" style="flex-direction:column;gap:8px">' +
      (murl ? '<button class="btn" data-act="gsmkt">🛒 ' + t('gs_open_in') + ' ' + esc(GS_MKN[mk] || mk || '') + '</button>' : '') +
      (nft ? '<button class="btn ghost" data-act="gsopen" data-v="' + esc(v) + '">🎁 ' + t('open_gift') + '</button>' : '') +
      (hasNum ? '<button class="btn ghost" data-act="tkrow" data-v="' + esc(v) + '">🎯 ' + t('tk_title') + '</button>' : '') +
      (g ? '<button class="btn ghost" data-act="gsremind">🔔 ' + t('gs_remind') + '</button>' : '') +
      (nft ? '<button class="btn ghost" data-act="gscopy">📋 ' + t('gs_copy') + '</button>' : '') +
      '<button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    applyBd(); bdColors().then(applyBd); aniScan();
  },
  aniview: function (v, el) {
    var col = el.dataset.col, model = el.dataset.model || '', g = giftByName(col); if (!g) return;
    modal('<h3>' + esc(col) + (model ? ' · ' + esc(model) : '') + '</h3><div style="max-width:320px;margin:0 auto">' + gsTile(col, model, '', 'pf', true) + '</div><div id="ani_note" class="note" style="text-align:center;margin:8px 0"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    aniScan().then(function (r) { var n = $('#ani_note'); if (n && !r[0]) n.textContent = t('ani_none'); });
  },
  gsmkt: function () { var a = S.gsAct; if (a && a.murl) { if (/^https:\/\/t\.me\//.test(a.murl)) openTg(a.murl); else openExt(a.murl); } },
  gsremind: function () { var a = S.gsAct; if (!a) return; S.cp = S.cp || {}; S.cp.alertName = a.col; S.cp.alertCoin = null; S.cp.alertModel = a.model; S.cp.alertBd = a.bd; S.cp.alertP = a.price > 0 ? Math.floor(a.price * 0.95 * 100) / 100 : ''; A.palert(); },
  gscopy: function () { var a = S.gsAct; if (!a || !a.nft) return; try { navigator.clipboard.writeText(a.nft).then(function () { toast(t('pf_copied')); }, function () { openTg(a.nft); }); } catch (e) { openTg(a.nft); } },
  tkrow: function (v) {
    apiPost('/api/track', { action: 'add', link: v }).then(function (r) { closeModal(); toast(r && r.ok ? '🎯 ✓' : t(r && r.error === 'limit' ? 'sub_limit' : r && r.error === 'dup' ? 'tk_dup' : 'tk_bad')); });
  },
  gsopen: function (v) { if (!v) return; var u = 'https://t.me/nft/' + encodeURIComponent(v); try { Telegram.WebApp.openTelegramLink(u); } catch (e) { window.open(u, '_blank'); } },
  gmap: function () { S.g.map = !S.g.map; paintGifts(); },
  bulletin: function () { bulletin(); },
  hask: function (v) { if (HUSH_CLOSED) return; hushAsk(v); },
  hsend: function () { if (HUSH_CLOSED) return; var q = $('#hq'); if (q) hushAsk(q.value); },
  hgift: function (v) { var g = giftByName(v); if (g) go({ type: 'gift', id: g.id }); },
  hclear: function () {
    if (HUSH_CLOSED) return;
    var h = hs(); h.msgs = []; h.cid = ''; h.busy = false; hushRefresh(false);
    apiPost('/api/hush', { action: 'clear' }).then(function () {});
    softToast(t('hush_cleared'));
  },
  hlink: function (v) { if (/^https:\/\//i.test(v || '')) openExt(v); },
  hconfirm: function (v) {
    if (HUSH_CLOSED) return;
    var h = hs(); if (h.busy) return; h.busy = true; h.t0 = Date.now(); hushStripChips(v); hushRefresh(true);
    apiPost('/api/hush', { action: 'confirm', action_id: v }).then(function (r) {
      h.busy = false;
      var ok = r && r.ok, d = ok && r.done;
      h.msgs.push({ role: 'hush', text: ok ? (typeof d === 'string' && d ? d : t('hush_done')) : t(r && r.error === 'action_unavailable' ? 'hush_expired' : 'hush_err'), err: !ok });
      hushRefresh(true);
    });
  },
  hcancel: function (v) {
    if (HUSH_CLOSED) return;
    var h = hs(); hushStripChips(v); h.msgs.push({ role: 'hush', text: t('hush_cancelled') }); hushRefresh(true);
    apiPost('/api/hush', { action: 'cancel', action_id: v }).then(function () {}, function () {});
  },
  hmem: function () {
    if (HUSH_CLOSED) return;
    if (!window.confirm(t('hush_mem_q'))) return;
    apiPost('/api/hush', { action: 'memory_clear' }).then(function (r) { softToast(r && r.ok ? t('hush_mem_done') : t('error')); });
  },
  stbulletin: function () { stBulletin(); },
  mcap: function () { mcLoad(false); },
  liq: function () { LQ.data = LQ.data; lqLoad(true); },
  lqw: function (v) { LQ.w = v; LQ.data = null; LQ.err = false; modal(lqHtml()); LQ.busy = false; lqLoad(false); },
  lqv: function (v) { LQ.view = v; modal(lqHtml()); },
  lqretry: function () { LQ.err = false; LQ.busy = false; modal(lqHtml()); lqLoad(false); },
  mcrange: function (v) { MCS.range = v; mcLoad(true); },
  mccur: function (v) { MCS.cur = v; mcLoad(true); },
  mcretry: function () { mcLoad(true); },
  mcdl: function () { mcDl(); },
  gift: function (v) { go({ type: 'gift', id: v }); },
  models: function (v) { go({ type: 'models', id: v }); },
  model: function (v, el) { go({ type: 'gift', id: v, model: el.dataset.m }); },
  mtab: function (v) { S.mtab.v = v; var g = giftById(S.mtab.gid); paintModels(g); },
  addgifts: function () {
    picker({ title: t('add_gifts'), multi: true, isSel: function (id) { return S.favG.indexOf(id) >= 0; },
      items: S.cache.gifts.map(function (g) { return { id: g.id, name: g.name, html: gImg(g, null, 'lg sq') }; }),
      onPick: function (id) { toggle(S.favG, id, 'favG'); paintGiftList(); } });
  },
  // profile
  ptab: function (v) { S.p.tab = v; paintProfile(); },
  pwsave: function () { var el = $('#pw_addr'), a = el ? el.value.trim() : ''; WC().addr = a; wcSave(); S.pw = null; pfRefresh(); },
  pfsort: function (v) { S.pfsort = v; paintPf(); },
  pfalert: function (v) { S.cp = S.cp || {}; S.cp.alertName = v; S.cp.alertCoin = null; A.palert(); },
  pwaddw: function () {
    var el = $('#pw_addr2'), x = el ? el.value.trim() : ''; if (x.length < 40) { toast(t('pf_badaddr')); return; }
    if (pfWallets().indexOf(x) >= 0) return; pfExtra().push(x); store.set('pfw', S.pfw); S.pw = null; pfRefresh();
  },
  pwdelw: function (v) { pfExtra().splice(+v, 1); store.set('pfw', S.pfw); S.pw = null; pfRefresh(); },
  pfexp: function () {
    var js = JSON.stringify({ v: 1, addr: (WC().addr || '').trim(), pfw: pfExtra(), pwm: pwManual(), pfc: pfCosts() }), el = $('#pf_bk'); if (el) { el.value = js; try { el.focus(); el.select(); } catch (e) {} }
    try { navigator.clipboard.writeText(js).then(function () { toast(t('pf_copied')); }, function () {}); } catch (e) {}
  },
  pfimp: function () {
    var el = $('#pf_bk'), d; try { d = JSON.parse(el ? el.value.trim() : ''); } catch (e) { d = null; }
    if (!d || typeof d !== 'object' || d.v !== 1) { toast(t('pf_bk_bad')); return; }
    S.pwm = Array.isArray(d.pwm) ? d.pwm.filter(function (x) { return x && x.s && x.c; }) : []; store.set('pwm', S.pwm);
    S.pfw = Array.isArray(d.pfw) ? d.pfw.filter(function (x) { return typeof x === 'string'; }) : []; store.set('pfw', S.pfw);
    S.pfc = d.pfc && typeof d.pfc === 'object' ? d.pfc : {}; store.set('pfc', S.pfc);
    if (typeof d.addr === 'string' && d.addr) { WC().addr = d.addr; wcSave(); }
    S.pw = null; S.pf = null; paintPf(); toast(t('pf_bk_ok'));
  },
  gems: function () { go({ type: 'gem' }); },
  stat: function () { if (diagOn()) go({ type: 'stat' }); },
  apr: function () { go({ type: 'apr' }); },
  gmscan: function () { var c = ($('#gm_c') || {}).value; if (c) { store.set('gm_last', c); if (c === '__all__') gmAllCols(false); else gmNext(c, false); } },
  gmstop: function () { GM.stop = 1; GM.rid++; GM.busy = false; GM.at = Date.now(); GM.last = null; if (S.view && S.view.type === 'gem') paintGem(); softToast(t('gm_stopped')); },
  gmpick: function () { GM.pk = !GM.pk; paintGem(); },
  gmsel: function (v) { store.set('gm_last', v); GM.pk = false; var h = $('#gm_c'); if (h) h.value = v; paintGem(); },
  gmall: function () { var c = ($('#gm_c') || {}).value; if (c) { store.set('gm_last', c); if (c === '__all__') gmAllCols(true); else gmNext(c, true); } },
  gmmore: function () { GM.lim += 60; paintGem(); },
  gmtop: function () {
    var ex = S.cache.extraData, cols = (CS.data && CS.data.cols) || (ex && ex.opps && ex.opps.cols) || {}, L = (S.cache.gifts || []).map(function (g) { var r = cols[g.name]; return [g.name, r ? r.c1 || 0 : 0]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8).map(function (x) { return x[0]; });
    if (L.length) gmRun(L);
  },
  gmf: function (v) { GM.f = v; paintGem(); },
  bkf: function (v) { BK.f = v; BK.lim = 20; var b = $('#bkbox'); if (b) b.innerHTML = bkHtml(); },
  bkmore: function () { BK.lim += 20; var b = $('#bkbox'); if (b) b.innerHTML = bkHtml(); },
  bkretry: function () { BK.err = false; bkLoad(true); var b = $('#bkbox'); if (b) b.innerHTML = bkHtml(); },
  bkopen: function (v, el) { var x = BK.items[+v]; if (x && x.link) openTg(x.link); },
  bkbuy: function (v, el) { var x = BK.items[+v]; if (x && x.buy) openTg(x.buy); },
  bkalert: function () {
    bkStyle(); bkAlertSheet();
    apiPost('/api/blackalerts', { action: 'get' }).then(function (r) {
      var d = r && (r.data || r); if (!r || r.ok === false || !d) return;
      BK.al = { on: !!d.on, mode: d.mode || 'all', maxPrice: d.maxPrice || '' };
      var m = $('#modal'); if (m && !m.classList.contains('hidden') && m.querySelector('#bkmax')) bkAlertSheet();
    });
  },
  bkon: function () { BK.al.on = !BK.al.on; BK.al.maxPrice = ($('#bkmax') || {}).value || BK.al.maxPrice; bkAlertSheet(); },
  bkmode: function (v) { BK.al.maxPrice = ($('#bkmax') || {}).value || ''; BK.al.mode = v; bkAlertSheet(); },
  bksave: function () {
    var mp = +(($('#bkmax') || {}).value || 0) || 0;
    apiPost('/api/blackalerts', { action: 'set', on: BK.al.on, mode: BK.al.mode, maxPrice: mp || null }).then(function (r) {
      if (r && r.ok) { var d = r.data || r; BK.al = { on: d.on != null ? !!d.on : BK.al.on, mode: d.mode || BK.al.mode, maxPrice: d.maxPrice || (mp || '') }; closeModal(); softToast(bkt('saved')); var b = $('#bkbox'); if (b) b.innerHTML = bkHtml(); }
      else softToast(bkt('afail'));
    });
  },
  aprgo: function () {
    var el = $('#ap_link'), m = String(el ? el.value : '').match(/([A-Za-z0-9_]+-\d+)/); if (!m) { AP.err = t('ap_bad'); AP.res = null; paintApr(); return; }
    aprRun(m[1]);
  },
  aprpf: function () { var r = AP.res; if (!r) return; var L = pwManual(); if (!L.some(function (x) { return x.s === r.slug; })) { L.push({ s: r.slug, c: r.g.name, m: r.model, b: r.bd, y: r.sym }); store.set('pwm', L); } toast(t('ap_added')); },
  pwreload: function () { pwLoad(true); pfRefresh(); },
  pftf: function (v) { (S.pf || (S.pf = { tf: '24H', cache: {} })).tf = v; paintPf(); },
  pfcur: function () { S.cur = S.cur === 'gem' ? 'usd' : 'gem'; store.set('cur', S.cur); paintPf(); },
  pwpaste: function (v) {
    var put = function (txt) { var el = document.getElementById(v); if (!el || !txt) { toast(t('pw_pasteerr')); return; } el.value = v === 'pw_link' && el.value ? el.value + '\n' + txt : txt; try { el.focus(); } catch (e) {} };
    try { if (tg && tg.readTextFromClipboard) { tg.readTextFromClipboard(function (txt) { if (txt) put(txt); else navigator.clipboard.readText().then(put).catch(function () { toast(t('pw_pasteerr')); }); }); return; } } catch (e) {}
    try { navigator.clipboard.readText().then(put).catch(function () { toast(t('pw_pasteerr')); }); } catch (e) { toast(t('pw_pasteerr')); }
  },
  pwdel: function (v) { S.pwm = pwManual().filter(function (x) { return x.s !== v; }); store.set('pwm', S.pwm); pfRefresh(); },
  pwlink: function () {
    var el = $('#pw_link'), txt = el ? el.value : '', slugs = (txt.match(/[A-Za-z0-9_]{2,60}-\d{1,9}/g) || []).filter(function (s, i, a2) { return a2.indexOf(s) === i; }).slice(0, 20);
    slugs = slugs.filter(function (s) { return !pwManual().some(function (x) { return x.s.toLowerCase() === s.toLowerCase(); }); });
    if (!slugs.length) { toast(t('pw_nolink')); return; }
    S.pwBusy = 1; pfRefresh(); var ok = 0;
    slugs.reduce(function (p, s) { return p.then(function () { return apiPost('/api/giftinfo', { slug: s }).then(function (r) { if (r && r.ok && r.collection) { pwManual().push({ s: s, c: r.collection, m: r.model || '', b: r.backdrop || '', y: r.symbol || '' }); ok++; } }); }); }, Promise.resolve()).then(function () {
      S.pwBusy = 0; store.set('pwm', pwManual()); pfRefresh(); toast(ok + '/' + slugs.length + ' ✓');
    }).catch(function () { S.pwBusy = 0; pfRefresh(); });
  },
  padd: function () {
    picker({ title: t('select_gift'), multi: false, items: S.cache.gifts.map(function (g) { return { id: g.id, name: g.name, html: gImg(g, null, 'lg sq') }; }),
      onPick: function (id) { itemForm(id, S.p.tab !== 'assets' && S.p.tab !== 'all' ? S.p.tab : ''); } });
  },
  pgiftadd: function (v) { itemForm(v, ''); },
  fsave: function () {
    var q = Math.max(1, parseInt($('#f_q').value, 10) || 1), n = $('#f_n').value.trim().replace(/^#/, '');
    var cEl = $('#f_c');
    S.prof.items.push({ uid: 'i' + Date.now() + Math.floor(Math.random() * 1000), gid: $('#f_g').value, num: n, qty: q, col: cEl ? cEl.value : '', cost: parseFloat($('#f_cost').value) || 0 });
    store.set('prof', S.prof); closeModal(); paintProfile();
  },
  pedit: function () { S.p.edit = !S.p.edit; paintProfile(); },
  pdel: function (v) { S.prof.items = S.prof.items.filter(function (i) { return i.uid !== v; }); store.set('prof', S.prof); paintProfile(); },
  pitem: function (v) {
    var rows = [];
    S.prof.cols.forEach(function (c) { rows.push({ l: t('move_to') + ': ' + c.name, f: function () { S.prof.items.forEach(function (i) { if (i.uid === v) i.col = c.id; }); store.set('prof', S.prof); paintProfile(); } }); });
    rows.push({ l: t('no_collection'), f: function () { S.prof.items.forEach(function (i) { if (i.uid === v) i.col = ''; }); store.set('prof', S.prof); paintProfile(); } });
    rows.push({ l: t('delete'), red: true, f: function () { A.pdel(v); } });
    sheet(t('edit'), rows);
  },
  paddcol: function () {
    modal('<h3>' + t('new_collection') + '</h3><div class="frow"><label>' + t('name') + '</label><input id="f_name"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('cancel') + '</button><button class="btn" data-act="colsave">' + t('save') + '</button></div>');
  },
  colsave: function () {
    var n = $('#f_name').value.trim(); if (!n) return;
    var id = 'c' + Date.now(); S.prof.cols.push({ id: id, name: n }); store.set('prof', S.prof); S.p.tab = id; closeModal(); paintProfile();
  },
  pmore: function () {
    var rows = [];
    var col = S.prof.cols.find(function (c) { return c.id === S.p.tab; });
    if (col) {
      rows.push({ l: t('rename'), f: function () {
        modal('<h3>' + t('rename') + '</h3><div class="frow"><input id="f_name" value="' + esc(col.name) + '"></div><div class="btns"><button class="btn ghost" data-act="mclose">' + t('cancel') + '</button><button class="btn" data-act="colren">' + t('save') + '</button></div>');
      } });
      rows.push({ l: t('delete_collection'), red: true, f: function () {
        S.prof.cols = S.prof.cols.filter(function (c) { return c.id !== col.id; });
        S.prof.items.forEach(function (i) { if (i.col === col.id) i.col = ''; });
        store.set('prof', S.prof); S.p.tab = 'assets'; paintProfile();
      } });
    }
    rows.push({ l: t('clear_all'), red: true, f: function () { S.prof.items = []; store.set('prof', S.prof); paintProfile(); } });
    sheet(t('more'), rows);
  },
  colren: function () {
    var n = $('#f_name').value.trim(); if (!n) return;
    S.prof.cols.forEach(function (c) { if (c.id === S.p.tab) c.name = n; });
    store.set('prof', S.prof); closeModal(); paintProfile();
  },
  ppulse: function () { go({ type: 'portfolio' }); },
  // settings
  theme: function (v) { S.theme = v; store.set('theme', v); applyTheme(); vSettings(); },
  lang: function (v) { if (['ar', 'en', 'ru'].indexOf(v) < 0) return; S.lang = v; store.set('lang', v); applyTheme(); renderNav(); vSettings(); },
  cur: function (v) { S.cur = v; store.set('cur', v); vSettings(); },
  mcur: function (v) { S.mcur = v; store.set('mcur', v); if (S.tab === 'crypto') paintCryptoList(); else paintGiftList(); },
  csToggle: function () { S.csOpen = !S.csOpen; vSettings(); },
  cs: function (v) { S.cs = v; store.set('cs', v); vSettings(); },
  alert: function (v) {
    if (v === 'pumps' && apiOn()) {
      if (S.pumpBusy) return; S.pumpBusy = 1; var want = !S.alerts.pumps;
      apiPost('/api/pumpalerts', { action: 'set', on: want }).then(function (x) {
        S.pumpBusy = 0; var r = x && x.j ? x.j : x;
        if (r && r.ok) { S.alerts.pumps = !!r.on; store.set('alerts', S.alerts); } else softToast(t('error'));
        if (S.tab === 'settings') vSettings();
      });
      return;
    }
    S.alerts[v] = !S.alerts[v]; store.set('alerts', S.alerts); vSettings();
  },
  grp: function () { openTg('https://t.me/' + CONFIG.BOT_USERNAME + '?startgroup=true'); },
  chn: function () { openTg('https://t.me/' + CONFIG.BOT_USERNAME + '?startchannel=true'); }
};

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) { if (e.target.id === 'modal') closeModal(); return; }
  var fn = A[el.dataset.act];
  if (fn) fn(el.dataset.v, el, e);
});
document.addEventListener('input', function (e) {
  if (e.target.id === 'q') {
    if (S.tab === 'crypto' && !S.view) { S.c.q = e.target.value; paintCryptoList(); }
    else if (S.tab === 'gifts' && !S.view) { S.g.q = e.target.value; paintGiftList(); }
    else if (S.tab === 'stickers' && !S.view) { S.st.q = e.target.value; paintStickerList(); }
  } else if (e.target.id === 'pq') paintPicker(e.target.value);
  else if (e.target.id === 'gm_q') { var gq = e.target.value.toLowerCase().trim(); document.querySelectorAll('.gmlist .gmo').forEach(function (b) { b.style.display = !gq || b.dataset.q.indexOf(gq) >= 0 ? '' : 'none'; }); }
  else if (e.target.id === 'gsq') { var q = e.target.value.toLowerCase().trim(); document.querySelectorAll('#modal .gspr[data-q]').forEach(function (b) { b.style.display = !q || b.dataset.q.indexOf(q) >= 0 ? '' : 'none'; }); }
  else if (e.target.id === 'arb_fee' || e.target.id === 'arb_min') { var as = arbS(); as.fee = $('#arb_fee').value; as.min = $('#arb_min').value; store.set('arb', as); var al = $('#arb_list'); if (al) al.innerHTML = arbListHtml(); }
  else if (e.target.id === 'gs_n') gsS().num = e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
  else if (e.target.id === 'gl_q') { GL.q = e.target.value; GL.n = 60; var gg = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; }); if (gg) paintGlistBody(gg); }
  else if (e.target.id && e.target.id.indexOf('cc_') === 0) calcUpdate(e.target.id);
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'metric') { S.g.metric = e.target.value; paintGiftList(); }
  else if (e.target.id === 'cmetric') { S.c.metric = e.target.value; paintCryptoList(); }
  else if (e.target.id === 'hubcol') { HUB.col = e.target.value; HUB.n = 40; hubRefresh(); }
  else if (e.target.id === 'gtop') { S.g.top = +e.target.value; paintGiftList(); }
  else if (e.target.id === 'stmetric') { S.st.metric = e.target.value; paintStickerList(); }
  else if (e.target.id === 'sttop') { S.st.top = +e.target.value; paintStickerList(); }
  else if (e.target.id === 'ctop') { S.c.top = +e.target.value; paintCryptoList(); }
  else if (e.target.id === 'gl_sort') { GL.sort = e.target.value; GL.n = 60; var gg2 = (S.cache.gifts || []).find(function (x) { return x.id === GL.id; }); if (gg2) paintGlistBody(gg2); }
});

/* ---------- تصدير صور عالية الجودة (خريطة / شارت) ---------- */
var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
function loadImgTry(urls, ms) {
  return new Promise(function (resolve) {
    var i = 0, done = false;
    var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms || 9000);
    (function next() {
      if (done) return;
      if (i >= urls.length) { done = true; clearTimeout(timer); return resolve(null); }
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () { if (!done) { done = true; clearTimeout(timer); resolve(im); } };
      im.onerror = function () { i++; next(); };
      im.src = urls[i];
    })();
  });
}
function iconFor(n) { // صورة المربع للتصدير: CORS-safe عبر wsrv، ولو مفيش Original نجرب أول نموذج
  var urls = n.imgUrls ? n.imgUrls() : (n.g ? Gifts.exportImgs(n.g) : []);
  return loadImgTry(urls).then(function (im) {
    if (im || !n.gid || !Gifts.firstModelImg) return im;
    return Gifts.firstModelImg(n.gid).then(function (u) { return u ? loadImgTry([Gifts.thumb(u.replace(/^https:\/\/wsrv\.nl\/\?url=([^&]+).*$/, function (m, e) { return decodeURIComponent(e); }), 320, 'png')]) : null; }).catch(function () { return null; });
  });
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function fitText(c, txt, maxW) { if (c.measureText(txt).width <= maxW) return txt; while (txt.length > 1 && c.measureText(txt + '…').width > maxW) txt = txt.slice(0, -1); return txt + '…'; }

// JPEG بأعلى جودة تدخل تحت حد السيرفر (2MB لـ /api/photo، والـ base64 بيزوّد ~33%)
var SEND_MAX_BYTES = 1400000;
function jpgFit(cv, cb) {
  var qs = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.6], i = 0;
  (function next() { cv.toBlob(function (b) { if (!b || b.size <= SEND_MAX_BYTES || i >= qs.length - 1) return cb(b); i++; next(); }, 'image/jpeg', qs[i]); })();
}
function showImage(canvas, fname, doc) {
  canvas.toBlob(function (b) {
    if (!b) return modal('<h3>' + t('error') + '</h3><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    var url = URL.createObjectURL(b), file = null;
    try { file = new File([b], fname, { type: 'image/png' }); } catch (e) {}
    S.expFile = file; S.expUrl = url; S.expName = fname; S.expBlob = b; S.expDoc = doc || null;
    modal('<img class="exp" src="' + url + '" alt=""><div class="note" style="text-align:center">' + t('long_press') + '</div>' +
      '<div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button>' +
      (file && navigator.canShare && navigator.canShare({ files: [file] }) ? '<button class="btn ghost" data-act="expshare">' + t('share_img') + '</button>' : '') +
      (apiOn() ? '<button class="btn ghost" data-act="expsend">' + t('send_chat') + '</button>' : '') +
      '<button class="btn" data-act="expsave">' + t('save_img') + '</button></div>');
  }, 'image/png');
}

/* ---------- النشرة اليومية: صورة جاهزة بأسعار حية (للنشر في قنوات المستخدمين) ---------- */
function bulPrices() {
  var nk = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var out = { g: {}, btc: null, eth: null, ton: null };
  var pg = (S.cache.gifts ? Promise.resolve(S.cache.gifts) : Gifts.list().then(function (l) { S.cache.gifts = l; return l; })).then(function (l) {
    (l || []).forEach(function (x) { out.g[nk(x.name)] = x.floor; });
  }).catch(function () {});
  var geck = fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,the-open-network&vs_currencies=usd&include_24hr_change=true')
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (j) { out.btc = j.bitcoin && j.bitcoin.usd; out.eth = j.ethereum && j.ethereum.usd; out.ton = j['the-open-network'] && j['the-open-network'].usd; out.ethc = j.ethereum && j.ethereum.usd_24h_change; out.tonc = j['the-open-network'] && j['the-open-network'].usd_24h_change; }).catch(function () {});
  return Promise.all([pg, geck]).then(function () {
    if (out.btc && out.eth) return;
    return fetch('https://data-api.binance.vision/api/v3/ticker/price?symbols=' + encodeURIComponent('["BTCUSDT","ETHUSDT"]'))
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (a) { a.forEach(function (x) { if (x.symbol === 'BTCUSDT' && !out.btc) out.btc = +x.price; if (x.symbol === 'ETHUSDT' && !out.eth) out.eth = +x.price; }); }).catch(function () {});
  }).then(function () {
    var cs = S.cache.coins || [], by = function (id) { var c = cs.filter(function (x) { return x.id === id; })[0]; return c && c.current_price; };
    if (!out.btc) out.btc = by('bitcoin'); if (!out.eth) out.eth = by('ethereum'); if (!out.ton) out.ton = (S.gram && S.gram.price) || by('the-open-network');
    return out;
  });
}
function bulletin() {
  modal('<div class="loading">' + t('generating') + '</div>');
  var img = new Image();
  var pi = new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = 'bulletin.jpg?v=116'; });
  Promise.all([pi, bulPrices()]).then(function (r) {
    var p = r[1], W = 1122, H = 1402, K = 2, cv = document.createElement('canvas'); cv.width = W * K; cv.height = H * K; // دقة مضاعفة 2244×2804
    var c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.scale(K, K); c.drawImage(img, 0, 0, W, H);
    var FONT = '"Inter","SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
    var fmtG = function (v) { return v == null ? '—' : v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10); };
    var fmtU = function (v, d) { return v == null ? '—' : '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
    var fit = function (txt, wt, size, maxW) { var s = size; for (; s > 20; s -= 2) { c.font = wt + ' ' + s + 'px ' + FONT; if (c.measureText(txt).width <= maxW) break; } c.font = wt + ' ' + s + 'px ' + FONT; };
    c.textBaseline = 'alphabetic'; c.textAlign = 'center'; c.fillStyle = '#ffffff';
    [['plushpepe', 569], ['durovscap', 738], ['heartlocket', 901], ['resistancedog', 1051]].forEach(function (g) { var s = fmtG(p.g[g[0]]); fit(s, 600, 46, 150); c.fillText(s, 965, g[1]); });
    c.textAlign = 'left';
    [[208, '#fb8a0c', fmtU(p.btc, 0), 168], [559, '#2a5fe6', fmtU(p.eth, 0), 150], [908, '#0aa4ee', fmtU(p.ton, 2), 150]].forEach(function (x) { c.fillStyle = x[1]; fit(x[2], 700, 42, x[3]); c.fillText(x[2], x[0], 1258); });
    var fn = 'arbton-daily-' + new Date().toISOString().slice(0, 10) + '.png';
    jpgFit(cv, function (jb) { showImage(cv, fn, jb); }); // نسخة JPEG عالية الجودة بتتبعت كملف (من غير ضغط تيليجرام)
  }).catch(function () { modal('<h3>' + t('error') + '</h3><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>'); });
}
/* ---------- نشرة الاستيكرات اليومية (أعلى 4 على Ethereum + أعلى 4 على TON + سعر Gram و ETH) ---------- */
function drawStBulletin(c, W, H, d) {
  var FONT = '"Inter","SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  var rr = function (x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  var fit = function (txt, wt, size, maxW) { var s = size; for (; s > 22; s -= 1) { c.font = wt + ' ' + s + 'px ' + FONT; if (c.measureText(txt).width <= maxW) break; } c.font = wt + ' ' + s + 'px ' + FONT; return s; };
  var ell = function (txt, maxW) { if (c.measureText(txt).width <= maxW) return txt; while (txt.length > 1 && c.measureText(txt + '…').width > maxW) txt = txt.slice(0, -1); return txt + '…'; };
  // خلفية
  var bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#081a3a'); bg.addColorStop(.45, '#0a1d40'); bg.addColorStop(1, '#040b1c'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  var glow = function (x, y, r, col) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); };
  glow(W * .5, 60, 520, 'rgba(245,194,90,.16)'); glow(120, 760, 520, 'rgba(124,140,255,.12)'); glow(W - 80, 1040, 520, 'rgba(42,165,255,.14)');
  c.fillStyle = 'rgba(255,255,255,.05)'; for (var gx = 30; gx < W; gx += 42) for (var gy = 30; gy < H; gy += 42) c.fillRect(gx, gy, 2, 2);
  // العنوان
  var gold = c.createLinearGradient(0, 40, 0, 130); gold.addColorStop(0, '#ffe6a3'); gold.addColorStop(.5, '#f5b840'); gold.addColorStop(1, '#b97a14');
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '800 98px ' + FONT; c.save(); c.shadowColor = 'rgba(245,184,64,.45)'; c.shadowBlur = 28; c.fillStyle = gold; c.fillText('ARBTON', W / 2, 122); c.restore();
  c.fillStyle = 'rgba(255,255,255,.72)'; c.font = '600 26px ' + FONT; c.fillText('DAILY STICKERS REPORT  ·  ' + d.date, W / 2, 166);
  var ethGlyph = function (cx, cy, s, col) { c.fillStyle = col; c.beginPath(); c.moveTo(cx, cy - s); c.lineTo(cx + s * .62, cy + s * .08); c.lineTo(cx, cy + s * .38); c.lineTo(cx - s * .62, cy + s * .08); c.closePath(); c.fill(); c.globalAlpha = .75; c.beginPath(); c.moveTo(cx, cy + s * .55); c.lineTo(cx + s * .62, cy + s * .2); c.lineTo(cx, cy + s); c.lineTo(cx - s * .62, cy + s * .2); c.closePath(); c.fill(); c.globalAlpha = 1; };
  var tonGlyph = function (cx, cy, s) { var g = c.createLinearGradient(cx, cy - s, cx, cy + s); g.addColorStop(0, '#4cc3ff'); g.addColorStop(1, '#1c72e0'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, s, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = s * .13; c.lineJoin = 'round'; c.beginPath(); c.moveTo(cx - s * .5, cy - s * .36); c.lineTo(cx + s * .5, cy - s * .36); c.lineTo(cx, cy + s * .56); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(cx, cy - s * .36); c.lineTo(cx, cy + s * .56); c.stroke(); };
  var glass = function (x, y, w, h, acc) { rr(x, y, w, h, 28); var g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(1, 'rgba(255,255,255,.03)'); c.fillStyle = g; c.fill(); c.lineWidth = 2; var sg = c.createLinearGradient(x, y, x + w, y + h); sg.addColorStop(0, acc); sg.addColorStop(1, 'rgba(255,255,255,.08)'); c.strokeStyle = sg; c.stroke(); };
  var pct = function (v) { return v == null || isNaN(v) ? '' : (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(2) + '%'; };
  var pcol = function (v) { return v >= 0 ? '#34d399' : '#fb7185'; };
  var section = function (label, y, acc, glyph) {
    c.textAlign = 'left'; glyph(70, y + 22, 18); c.fillStyle = '#fff'; c.font = '800 38px ' + FONT; c.fillText(label, 104, y + 36);
    var lg = c.createLinearGradient(330, 0, W - 40, 0); lg.addColorStop(0, acc); lg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = lg; c.fillRect(300, y + 22, W - 340, 2);
  };
  var cards = function (list, y0, acc, ethChain) {
    for (var i = 0; i < 4; i++) {
      var x = 40 + (i % 2) * 500, y = y0 + Math.floor(i / 2) * 252, w = 500 - 20, h = 232, it = list[i];
      glass(x, y, w, h, acc); if (!it) continue;
      // صورة
      c.save(); rr(x + 20, y + 32, 168, 168, 26); c.clip(); c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(x + 20, y + 32, 168, 168);
      if (it.im) { var ar = it.im.width / it.im.height, dw = 168, dh = 168; if (ar > 1) dh = 168 / ar; else dw = 168 * ar; c.drawImage(it.im, x + 20 + (168 - dw) / 2, y + 32 + (168 - dh) / 2, dw, dh); }
      else { c.fillStyle = acc; c.font = '800 70px ' + FONT; c.textAlign = 'center'; c.fillText((it.name || '?').charAt(0).toUpperCase(), x + 104, y + 130); }
      c.restore();
      // ترتيب
      rr(x + 8, y + 12, 50, 34, 12); c.fillStyle = '#f5b840'; c.fill(); c.fillStyle = '#1a1204'; c.font = '800 21px ' + FONT; c.textAlign = 'center'; c.fillText('#' + (i + 1), x + 33, y + 36);
      var tx = x + 206, tw = w - 206 - 18; c.textAlign = 'left';
      c.fillStyle = '#fff'; fit(it.name, 700, 29, tw); c.fillText(ell(it.name, tw), tx, y + 62);
      c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '500 21px ' + FONT; c.fillText(it.sub, tx, y + 92);
      c.fillStyle = it.pcol || '#fff'; fit(it.price, 800, 40, tw); c.fillText(it.price, tx, y + 150);
      c.fillStyle = '#f5c25a'; c.font = '600 24px ' + FONT; c.fillText(it.usd, tx, y + 184);
      if (it.ch) { c.fillStyle = pcol(it.chv); c.font = '700 21px ' + FONT; c.fillText(it.ch, tx, y + 214); }
    }
  };
  section('Ethereum', 200, 'rgba(124,140,255,.9)', function (x, y, s) { ethGlyph(x, y, s, '#aab4ff'); });
  cards(d.eth, 246, 'rgba(124,140,255,.75)', true);
  section('TON', 770, 'rgba(42,165,255,.9)', function (x, y, s) { tonGlyph(x, y, s); });
  cards(d.ton, 816, 'rgba(42,165,255,.75)', false);
  // أسعار Gram و ETH
  var foot = function (x, label, price, chv, acc, glyph) {
    var y = 1348, w = 480, h = 150; glass(x, y, w, h, acc); glyph(x + 80, y + 75, 40);
    c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.8)'; c.font = '600 28px ' + FONT; c.fillText(label, x + 150, y + 54);
    c.fillStyle = '#fff'; fit(price, 800, 52, w - 170); c.fillText(price, x + 150, y + 108);
    if (chv != null && !isNaN(chv)) { c.fillStyle = pcol(chv); c.font = '700 22px ' + FONT; c.textAlign = 'right'; c.fillText(pct(chv), x + w - 22, y + 54); }
  };
  foot(40, 'Gram', d.gram.p, d.gram.chv, 'rgba(42,165,255,.8)', function (x, y, s) { tonGlyph(x, y, s); });
  foot(540, 'Ethereum', d.ethp.p, d.ethp.chv, 'rgba(124,140,255,.8)', function (x, y, s) { var g = c.createLinearGradient(x, y - s, x, y + s); g.addColorStop(0, '#8a96ff'); g.addColorStop(1, '#4a55d8'); c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); ethGlyph(x, y - s * .12, s * .48, '#fff'); });
  c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '600 24px ' + FONT; c.fillText('@ARBTONGIFTS_BOT', W / 2, 1536);
}

function stBulletin() {
  modal('<div class="loading">' + t('generating') + '</div>');
  var pr = bulPrices(), pl = loadStickers();
  Promise.all([pr, pl]).then(function (r) {
    var p = r[0], L = r[1] || [];
    var top = function (chain) {
      return L.filter(function (x) { return x.chain === chain && x.floor != null; })
        .sort(function (a, b) { return (stCap(b) || b.floor * stRate(b)) - (stCap(a) || a.floor * stRate(a)); }).slice(0, 4);
    };
    var te = top('eth'), tt = top('ton');
    var all = te.concat(tt);
    return Promise.all(all.map(function (x) { return x.img ? loadImgTry([Gifts.thumb(x.img, 256, 'png')]) : Promise.resolve(null); })).then(function (ims) {
      var mk = function (x, i) {
        var isE = x.chain === 'eth', usd = stUsd(x, x.floor);
        return { name: x.name, im: ims[i], sub: stSub(x), price: isE ? 'Ξ ' + fmtPrice(x.floor) : nf(x.floor, 2) + ' TON', usd: usd, ch: x.c1 == null ? '' : (x.c1 >= 0 ? '▲ ' : '▼ ') + Math.abs(x.c1).toFixed(2) + '%', chv: x.c1 };
      };
      var K = 2, W = 1080, H = 1560, cv = document.createElement('canvas'); cv.width = W * K; cv.height = H * K;
      var c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.scale(K, K);
      drawStBulletin(c, W, H, {
        date: new Date().toISOString().slice(0, 10),
        eth: te.map(function (x, i) { return mk(x, i); }), ton: tt.map(function (x, i) { return mk(x, te.length + i); }),
        gram: { p: p.ton ? '$' + nf(p.ton, 2) : '—', chv: p.tonc }, ethp: { p: p.eth ? '$' + nf(p.eth, 0) : '—', chv: p.ethc }
      });
      var fn = 'arbton-stickers-' + new Date().toISOString().slice(0, 10) + '.png';
      jpgFit(cv, function (jb) { showImage(cv, fn, jb); });
    });
  }).catch(function () { modal('<h3>' + t('error') + '</h3><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>'); });
}

/* ---------- HUSH AI: مساعدة ذكية (شات + كروت من بيانات حقيقية) ---------- */
function hs() { return S.hush || (S.hush = { msgs: [], cid: '', busy: false, st: null, stT: 0, loaded: false }); }
function hMd(s) {
  var out = '', inl = false;
  String(s || '').split('\n').forEach(function (l) {
    var e = esc(l), m = /^\s*[-•*]\s+(.*)$/.exec(e);
    if (m) { if (!inl) { out += '<ul>'; inl = true; } out += '<li>' + m[1] + '</li>'; }
    else { if (inl) { out += '</ul>'; inl = false; } if (e.trim()) out += '<p>' + e + '</p>'; }
  });
  if (inl) out += '</ul>';
  return out.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}
function hSpark(c) {
  var p = (c.pts || []).filter(function (x) { return typeof x === 'number' && isFinite(x); });
  if (p.length < 2) return '';
  var mn = Math.min.apply(null, p), mx = Math.max.apply(null, p), W = 260, H = 54, rg = (mx - mn) || 1;
  var d = p.map(function (v, k) { return (k ? 'L' : 'M') + (k / (p.length - 1) * W).toFixed(1) + ' ' + (H - 4 - (v - mn) / rg * (H - 8)).toFixed(1); }).join('');
  var up = p[p.length - 1] >= p[0], col = up ? 'var(--up)' : 'var(--down)';
  return '<div class="hc"><div class="hc1"><b>' + esc(c.title || '') + '</b></div><svg viewBox="0 0 ' + W + ' ' + H + '" class="hsp" preserveAspectRatio="none"><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg></div>';
}
function hCard(c) {
  if (!c || !c.t) return '';
  if (c.t === 'gift') {
    var st = [c.listings != null ? t('listings') + ' ' + esc(c.listings) : '', c.sales24 != null ? t('hush_sales24') + ' ' + esc(c.sales24) : ''].filter(Boolean).join(' · ');
    return '<div class="hc tap" data-act="hgift" data-v="' + esc(c.name) + '"><div class="hc1"><b>' + esc(c.name) + '</b>' + pillN(c.ch24) + '</div><div class="hc2"><span class="hp">' + (c.floor != null ? gv(c.floor) : '—') + '</span><span class="hsub">' + st + '</span></div></div>';
  }
  if (c.t === 'coin') {
    return '<div class="hc"><div class="hc1"><b>' + esc(c.name || c.sym) + ' <small>' + esc(String(c.sym || '').toUpperCase()) + '</small></b>' + pillN(c.ch24) + '</div><div class="hc2"><span class="hp">' + (c.price != null ? '$' + fmtPrice(c.price) : '—') + '</span><span class="hsub">' + (c.mcap ? '$' + fmtBig(c.mcap) : '') + '</span></div></div>';
  }
  if (c.t === 'compare') {
    return '<div class="hc">' + (c.rows || []).map(function (r) {
      return '<div class="hrow"><b>' + esc(r.name) + '</b><span>' + (r.floor != null ? gv(r.floor) : '—') + '</span>' + pillN(r.ch24) + '</div>';
    }).join('') + '</div>';
  }
  if (c.t === 'spark') return hSpark(c);
  if (c.t === 'search' || c.t === 'sales') return hList(c);
  return '';
}
function hList(c) {
  var f = c.filters || {}, flt = [f.model, f.backdrop, f.symbol, f.number ? '#' + f.number : ''].filter(Boolean).join(' · ');
  var rows = (c.rows || []).slice(0, 8).map(function (r) {
    var sub = [r.model, r.backdrop, r.symbol].filter(Boolean).join(' · '), lk = /^https:\/\//i.test(r.link || '') ? r.link : '';
    return '<div class="hrow2' + (lk ? ' tap' : '') + '"' + (lk ? ' data-act="hlink" data-v="' + esc(lk) + '"' : '') + '><div class="hl"><b>' + mkIc(r.market) + esc(mkName(r.market)) + (r.number != null ? ' · #' + esc(r.number) : '') + '</b><small>' + esc(sub) + (r.ts ? (sub ? ' · ' : '') + esc(agoTxt(r.ts * 1000)) : '') + '</small></div><span class="hp">' + (r.price != null ? gv(r.price) : '—') + '</span></div>';
  }).join('');
  return '<div class="hc"><div class="hc1"><b>' + esc(c.collection || '') + '</b><small>' + (c.t === 'sales' ? t('hush_c_sales') : t('hush_c_found')) + ' ' + esc(c.count != null ? c.count : (c.rows || []).length) + '</small></div>' + (flt ? '<div class="hflt">' + esc(flt) + '</div>' : '') + (rows || '<div class="hflt">' + t('no_sales') + '</div>') + '</div>';
}
function hChips(m, last) {
  var ch = m.chips || [], now = Date.now() / 1000, out = '';
  var qs = ch.filter(function (q) { return typeof q === 'string'; }), cf = ch.filter(function (q) { return q && q.t === 'confirm' && (!q.expires_at || q.expires_at > now); });
  cf.forEach(function (q) {
    var cn = ch.filter(function (x) { return x && x.t === 'cancel' && x.action_id === q.action_id; })[0];
    out += '<div class="hconf"><div class="hcs">' + esc(q.summary || '') + '</div><div class="hcb"><button class="chip ok" data-act="hconfirm" data-v="' + esc(q.action_id) + '">✔ ' + esc(q.label || t('hush_confirm')) + '</button><button class="chip" data-act="hcancel" data-v="' + esc(q.action_id) + '">✖ ' + esc(cn && cn.label || t('hush_cancel')) + '</button></div></div>';
  });
  if (last && qs.length) out += '<div class="hchips">' + qs.slice(0, 4).map(function (q) { return '<button class="chip" data-act="hask" data-v="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div>';
  return out;
}
function hVerdict(v) {
  if (!v || !v.v) return '';
  var k = { buy: 'hush_v_buy', wait: 'hush_v_wait', avoid: 'hush_v_avoid', neutral: 'hush_v_neutral' }[v.v] || 'hush_v_neutral', li = function (a) { return (a || []).slice(0, 5).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); };
  return '<div class="hv hv-' + esc(v.v) + '"><div class="hvh">' + t(k) + '</div>' +
    (v.reasons && v.reasons.length ? '<div class="hvl">' + t('hush_why') + '</div><ul>' + li(v.reasons) + '</ul>' : '') +
    (v.risks && v.risks.length ? '<div class="hvl">⚠ ' + t('hush_risk') + '</div><ul>' + li(v.risks) + '</ul>' : '') + '</div>';
}
function hAsOf(ts) {
  if (!diagOn() || !ts) return '';
  var d = new Date(typeof ts === 'number' ? (ts < 1e12 ? ts * 1000 : ts) : ts);
  if (isNaN(d)) return '';
  return '<div class="hasof">' + t('hush_asof') + ' ' + d.toLocaleTimeString(S.lang === 'ar' ? 'ar-EG' : S.lang === 'ru' ? 'ru-RU' : 'en-US', { hour: '2-digit', minute: '2-digit' }) + '</div>';
}
function hSrc(a) {
  a = (a || []).filter(function (x) { return x && /^https:\/\//.test(x.url || ''); }).slice(0, 3);
  if (!a.length) return '';
  return '<div class="hsrc"><b>' + esc(t('hush_src')) + '</b>' + a.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc((x.title || x.url).slice(0, 60)) + '</a>'; }).join('') + '</div>';
}
function hMsgHtml(m, last) {
  if (m.role === 'user') return '<div class="hm u"><div class="hb">' + hMd(m.text) + '</div></div>';
  return '<div class="hm h"><span class="hav"><i></i></span><div class="hcol"><div class="hb' + (m.err ? ' herr' : '') + '">' + hMd(m.text) + '</div>' +
    (m.verdict ? hVerdict(m.verdict) : '') + (m.cards || []).map(hCard).join('') + hSrc(m.sources) + hAsOf(m.asOf) +
    hChips(m, last) + '</div></div>';
}
function hWait() { var h = hs(), s = h.t0 ? (Date.now() - h.t0) / 1000 : 0; return t(s > 18 ? 'hush_w3' : s > 6 ? 'hush_w2' : 'hush_w1'); }
function hushBody() {
  var h = hs(), L = h.msgs, html = '';
  if (!L.length) {
    html = '<div class="hwel"><span class="hav big"><i></i></span><p>' + esc(t('hush_hello')) + '</p><div class="hchips">' +
      [1, 2, 3, 4, 5, 6].map(function (n) { var q = t('hush_s' + n); return '<button class="chip" data-act="hask" data-v="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div></div>';
  } else {
    html = L.map(function (m, k) { return hMsgHtml(m, k === L.length - 1 && !h.busy); }).join('');
  }
  if (h.busy) html += '<div class="hm h"><span class="hav"><i></i></span><div class="hb typing"><i></i><i></i><i></i><em id="hwait">' + esc(hWait()) + '</em></div></div>';
  return html;
}
function hushRefresh(scroll) {
  var box = $('#hmsgs'); if (!box) return;
  box.innerHTML = hushBody();
  var h = hs(), lf = $('#hleft'); if (lf) lf.textContent = h.st && h.st.left != null ? t('hush_left').replace('{n}', h.st.left) : '';
  var sb = $('#hsend'); if (sb) sb.disabled = !!h.busy;
  if (scroll) { try { window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, document.body.scrollHeight); } }
}
function paintHush() {
  var h = hs(), el = $('#view');
  if (HUSH_CLOSED || !h.st || !h.st.enabled) {
    el.innerHTML = '<div class="hush soonpage"><div class="hwel soon"><span class="hsoonimg"><img src="hush-soon.webp?v=173" alt="" width="766" height="1024" decoding="async" onerror="this.remove()"></span><h2>' + (S.lang === 'ar' ? 'HUSH — قريبًا' : 'HUSH — SOON') + '</h2><p>YOUR AI getting ready fren</p></div></div>';
    return;
  }
  el.innerHTML = '<div class="hush"><div class="hh"><span class="hav"><i></i></span><div class="ht"><b>HUSH AI <em>BETA</em></b><small>' + esc(t('hush_sub')) + '</small></div>' +
    '<button class="ib" data-act="hmem" aria-label="' + esc(t('hush_mem')) + '">' + '🧠' + '</button>' +
    '<button class="ib" data-act="hclear" aria-label="' + esc(t('hush_clear')) + '">' + (ICON.trash || '✕') + '</button></div>' +
    '<div class="hmsgs" id="hmsgs"></div></div>' +
    '<div class="hin"><div class="hbar"><input id="hq" maxlength="500" autocomplete="off" placeholder="' + esc(t('hush_ph')) + '"><button class="hsend" id="hsend" data-act="hsend" aria-label="send">' + ICON.send + '</button></div>' +
    '<div class="hfoot"><span>' + esc(t('hush_disc')) + '</span><span id="hleft"></span></div></div>';
  var q = $('#hq'); if (q) q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); hushAsk(q.value); } });
  hushRefresh(false);
}
function vHush(tok) {
  if (HUSH_CLOSED) return paintHush();
  var h = hs(), el = $('#view');
  if (h.st && Date.now() - h.stT < 60000 && (h.loaded || !h.st.enabled)) return paintHush();
  el.innerHTML = loadingBox();
  apiPost('/api/hush', { action: 'status' }).then(function (r) {
    if (tok !== S.tok) return;
    h.stT = Date.now(); h.st = r && r.ok && r.enabled ? { enabled: true, limit: r.limit, left: r.left } : { enabled: false };
    if (!h.st.enabled || h.loaded) return paintHush();
    return apiPost('/api/hush', { action: 'history' }).then(function (g) {
      if (tok !== S.tok) return;
      if (g && g.ok && g.items) h.msgs = g.items.map(function (m) { return { role: m.role === 'user' ? 'user' : 'hush', text: m.text || '', cards: m.cards, verdict: m.verdict, sources: m.sources, asOf: m.asOf || m.ts }; });
      h.loaded = true; paintHush(); hushRefresh(true);
    });
  });
}
function hushStripChips(id) { hs().msgs.forEach(function (m) { if (m.chips) m.chips = m.chips.filter(function (q) { return !(q && q.action_id === id); }); }); }
function hushAsk(text) {
  if (HUSH_CLOSED) return;
  var h = hs(); text = String(text || '').trim(); if (!text || h.busy) return;
  text = text.slice(0, 500);
  var q = $('#hq'); if (q) q.value = '';
  h.msgs.push({ role: 'user', text: text }); h.busy = true; h.t0 = Date.now(); hushRefresh(true);
  clearInterval(h.tm); h.tm = setInterval(function () { var w = $('#hwait'); if (!h.busy) { clearInterval(h.tm); return; } if (w) w.textContent = hWait(); }, 2000);
  apiPost('/api/hush', { action: 'ask', text: text, lang: S.lang, cid: h.cid || undefined }).then(function (r) {
    h.busy = false; clearInterval(h.tm);
    if (r && r.ok && r.reply) {
      h.cid = r.cid || h.cid;
      var p = r.reply; h.msgs.push({ role: 'hush', text: p.text || '', cards: p.cards, verdict: p.verdict, chips: p.chips, sources: p.sources, asOf: p.asOf });
      if (r.usage && h.st) { h.st.left = r.usage.left; h.st.limit = r.usage.limit; }
    } else {
      var e = r && r.error, k = e === 'limit' ? 'hush_limit' : e === 'busy' ? 'hush_busy' : e === 'too_long' ? 'hush_long' : e === 'rate' ? 'hush_rate' : 'hush_err';
      if (e === 'limit' && h.st) h.st.left = 0;
      if (e === 'disabled') { h.st = { enabled: false }; return paintHush(); }
      var lt = t(k);
      if (e === 'limit' && r && typeof r.message === 'string' && r.message) lt = r.message + (Array.isArray(r.steps) && r.steps.length ? '\n' + r.steps.map(function (s) { return '• ' + s; }).join('\n') : '');
      h.msgs.push({ role: 'hush', text: lt, err: true });
    }
    hushRefresh(true);
  });
}
function exportCard(info) { // كارت مشاركة 1080×1350
  modal('<div class="loading">' + t('generating') + '</div>');
  var urls = info.g ? Gifts.exportImgs(info.g, info.model || null) : [];
  loadImgTry(urls).then(function (im) {
    var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), th = S.theme, light = th === 'light';
    var gr = c.createLinearGradient(0, 0, 0, H);
    if (th === 'gold') { gr.addColorStop(0, '#1d1404'); gr.addColorStop(1, '#4a3208'); } else if (light) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#e9edf5'); } else { gr.addColorStop(0, '#0b0b0d'); gr.addColorStop(1, '#1a1f2e'); }
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    var fg = light ? '#111' : '#fff', mu = light ? '#666' : (th === 'gold' ? '#c9a95a' : '#9aa0aa'), acc = th === 'gold' ? '#f5b301' : '#3b82f6';
    c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = acc; c.font = '800 46px ' + FONT; drawBrand(c, 56, 70, 46);
    c.textAlign = 'right'; c.fillStyle = mu; c.font = '600 28px ' + FONT; c.fillText(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), W - 56, 70);
    var y = 130;
    if (im) { c.save(); rr(c, W / 2 - 210, y, 420, 420, 70); c.clip(); c.drawImage(im, W / 2 - 210, y, 420, 420); c.restore(); }
    y += 420 + 60; c.textAlign = 'center'; c.fillStyle = fg; c.font = '800 64px ' + FONT; c.fillText(fitText(c, info.title, W - 120), W / 2, y);
    if (info.sub) { y += 58; c.fillStyle = mu; c.font = '600 40px ' + FONT; c.fillText(fitText(c, info.sub, W - 120), W / 2, y); }
    if (info.price != null) {
      y += 90; c.fillStyle = fg; c.font = '800 84px ' + FONT; c.fillText('💎 ' + nf(info.price, 2), W / 2, y);
      y += 62; c.fillStyle = mu; c.font = '600 36px ' + FONT; c.fillText('$' + nf(info.price * Gifts.tonUsd, 2), W / 2, y);
    }
    if (info.chg != null) {
      y += 70; var up = info.chg >= 0, txt = (up ? '+' : '') + info.chg.toFixed(2) + '%';
      c.font = '800 36px ' + FONT; var tw = c.measureText(txt).width + 50; c.fillStyle = up ? '#22c55e' : '#ef4444'; rr(c, W / 2 - tw / 2, y - 30, tw, 60, 30); c.fill();
      c.fillStyle = '#fff'; c.fillText(txt, W / 2, y + 2);
    }
    y += 70;
    (info.rows || []).slice(0, 6).forEach(function (r) {
      c.fillStyle = light ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.07)'; rr(c, 80, y - 28, W - 160, 56, 16); c.fill();
      c.textAlign = 'left'; c.fillStyle = mu; c.font = '600 30px ' + FONT; c.fillText(r[0], 104, y + 1);
      c.textAlign = 'right'; c.fillStyle = fg; c.font = '700 30px ' + FONT; c.fillText(r[1], W - 104, y + 1); y += 66;
    });
    c.textAlign = 'center'; c.fillStyle = mu; c.font = '600 28px ' + FONT; c.fillText('t.me/' + CONFIG.BOT_USERNAME, W / 2, H - 50);
    showImage(cv, CONFIG.BRAND + '-card.png');
  });
}
function exportMap() {
  var d = S.tmData; if (!d) return;
  modal('<div class="loading">' + t('generating') + '</div>');
  var tiles = tmTiles(d.items, d.W, d.H);
  var k = Math.min(1600 / d.W, 7600 / d.H), head = Math.round(50 * k * 0.9), gap = Math.max(1.5, k * 0.8), foot = 0;
  var W = Math.round(d.W * k), H = Math.round(d.H * k) + head + foot;
  Promise.all(tiles.map(function (n) { return n.showIcon ? iconFor(n) : Promise.resolve(null); })).then(function (imgs) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), dark = S.theme !== 'light';
    c.fillStyle = dark ? '#0b0b0d' : '#f2f2f7'; c.fillRect(0, 0, W, H);
    c.fillStyle = dark ? '#fff' : '#111'; c.font = '800 ' + Math.round(head * 0.42) + 'px ' + FONT; c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillText(d.title, k * 8, head / 2);
    c.fillStyle = dark ? '#8e8e93' : '#666'; c.font = '600 ' + Math.round(head * 0.3) + 'px ' + FONT; c.textAlign = 'right';
    c.fillText(new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), W - k * 8, head / 2);
    c.textAlign = 'center';
    tiles.forEach(function (n, idx) {
      var x = n.x * k + gap / 2, y = head + n.y * k + gap / 2, w = n.w * k - gap, h = n.h * k - gap;
      c.fillStyle = tmColor(n.c); rr(c, x, y, w, h, 3 * k * 0.5); c.fill();
      var parts = [];
      if (n.showIcon) parts.push({ t: 'i', h: n.iconS * k });
      if (n.showName) parts.push({ t: 'n', h: n.fs * 1.2 * k });
      if (n.showPrice) parts.push({ t: 'p', h: n.pfs * 1.2 * k });
      if (n.showChg) parts.push({ t: 'c', h: n.pfs * 1.2 * k });
      var g2 = 1.5 * k, tot = parts.reduce(function (a, q) { return a + q.h; }, 0) + g2 * Math.max(0, parts.length - 1), cy = y + (h - tot) / 2, cx = x + w / 2;
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      parts.forEach(function (q) {
        if (q.t === 'i') {
          var sz = q.h, im = imgs[idx];
          if (im) { c.save(); rr(c, cx - sz / 2, cy, sz, sz, sz * 0.18); c.clip(); c.drawImage(im, cx - sz / 2, cy, sz, sz); c.restore(); }
          else { c.fillStyle = 'rgba(255,255,255,.22)'; rr(c, cx - sz / 2, cy, sz, sz, sz * 0.2); c.fill(); c.fillStyle = '#fff'; c.font = '700 ' + sz * 0.5 + 'px ' + FONT; c.textBaseline = 'middle'; c.fillText((n.name || '?').charAt(0).toUpperCase(), cx, cy + sz / 2); }
        } else {
          var fs = (q.t === 'n' ? n.fs : n.pfs) * k;
          c.font = (q.t === 'n' ? '700 ' : '600 ') + fs + 'px ' + FONT; c.textBaseline = 'middle';
          c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = k; c.fillStyle = '#fff';
          var txt = q.t === 'n' ? n.nm : q.t === 'p' ? (n.priceTxt || '') : ((n.c > 0 ? '+' : '') + n.c.toFixed(2) + '%');
          if (q.t === 'p' && n.gem) { var ds = fs * 0.8, tw = c.measureText(txt).width, sx = cx - (tw + ds * 1.2) / 2; if (GEMIMG.complete && GEMIMG.naturalWidth) { c.save(); c.beginPath(); c.arc(sx + ds / 2, cy + q.h / 2, ds / 2, 0, 6.2832); c.clip(); c.drawImage(GEMIMG, sx, cy + q.h / 2 - ds / 2, ds, ds); c.restore(); } else { c.beginPath(); c.moveTo(sx + ds / 2, cy + q.h / 2 - ds / 2); c.lineTo(sx + ds, cy + q.h / 2 - ds * 0.1); c.lineTo(sx + ds / 2, cy + q.h / 2 + ds / 2); c.lineTo(sx, cy + q.h / 2 - ds * 0.1); c.closePath(); c.fill(); } c.textAlign = 'left'; c.fillText(txt, sx + ds * 1.2, cy + q.h / 2); c.textAlign = 'center'; }
          else c.fillText(fitText(c, txt, w * 0.94), cx, cy + q.h / 2);
          c.shadowBlur = 0;
        }
        cy += q.h + g2;
      });
      c.restore();
    });
    var mk = tmMark(tiles), mx = mk ? mk.x * k : 8 * k, my = mk ? head + (mk.y + mk.fs * 0.85) * k : H - 12 * k;
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '800 ' + Math.round((mk ? mk.fs : 14) * k) + 'px ' + FONT;
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 4 * k; c.fillStyle = 'rgba(255,255,255,.92)';
    drawBrand(c, mx, my, Math.round((mk ? mk.fs : 14) * k)); c.shadowBlur = 0;
    showImage(cv, CONFIG.BRAND + '-map.png');
  });
}
/* تصدير من غير مكتبة الشارت (CDN واقع): نفس هيدر exportChart
   بالظبط — الهدية سعرها ونسبتها من السلسلة المعروضة (GRAM/USD
   حسب st.cur)، وغير الهدية cfg.priceTxt وcfg.chg بتوع صفحتها
   (عملة/سهم $، ستيكر ETH بـETH) — مش 💎 على الكل. والرسم SVG
   المحلي بيتحوّل صورة على الكانفس */
function exportChartFallback() {
  var data = S.lastData, cfg = S.cp, st = S.cpState, stats = chartStats(data);
  if (!stats || !cfg) return;
  modal('<div class="loading">' + t('generating') + '</div>');
  var W = 1280, H = 760, head = 150;
  var svg = svgChartHtml(data, W, H, S.lastForced, S.lastChartOpts).replace('class="svgchart"', 'xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"');
  var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  var im = new Image();
  im.onload = function () {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H + head;
    var c = cv.getContext('2d');
    c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H + head);
    c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = '800 40px ' + FONT;
    c.fillText(fitText(c, cfg.title + (cfg.sub ? ' · ' + cfg.sub : ''), W - 380), 28, 70);
    var priceTxt = cfg.giftChart && stats ? (st.cur === 'usd' ? '$' + nf(stats.last, 2) : '💎 ' + nf(stats.last, 2)) : (cfg.priceTxt || '');
    // v155: نسبة الصورة من meta.chg زي الهيدر بالظبط
    var chgTxt = cfg.giftChart ? chartChg(data) : cfg.chg;
    c.font = '700 34px ' + FONT; c.fillText(priceTxt, 28, 114);
    if (chgTxt != null) {
      c.fillStyle = chgTxt >= 0 ? '#22c55e' : '#ef4444'; c.font = '700 28px ' + FONT;
      c.fillText((chgTxt > 0 ? '+' : '') + Number(chgTxt).toFixed(2) + '%', 28 + c.measureText(priceTxt).width + 18, 114);
    }
    c.textAlign = 'right'; c.fillStyle = '#8e8e93'; c.font = '600 26px ' + FONT;
    c.fillText(((cfg.subTxt ? cfg.subTxt(st) : '') + ' · ' + (TF_LABEL[st.tf] || st.tf || '')), W - 28, 70);
    c.drawImage(im, 0, head, W, H);
    // نفس علامة التصدير الرئيسي: اللوجو + @ARBTON (v163، كانت اسم بس)
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.35)'; c.font = '800 26px ' + FONT;
    drawBrand(c, 28, head + H - 26, 26, 0.4); c.restore();
    URL.revokeObjectURL(url);
    showImage(cv, CONFIG.BRAND + '-' + (cfg.fname || 'chart') + '.png');
  };
  im.onerror = function () { URL.revokeObjectURL(url); modal('<h3>' + t('error') + '</h3><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>'); };
  im.src = url;
}
function exportChart() {
  if (!window.LightweightCharts) { loadLWC().then(function (ok) { if (ok) exportChart(); else exportChartFallback(); }); return; }
  var data = S.lastData, cfg = S.cp, st = S.cpState;
  if (!data || !chartStats(data) || !cfg) return;
  modal('<div class="loading">' + t('generating') + '</div>');
  var W = 1280, H = 760, dark = cfg.giftChart || S.theme !== 'light';
  var div = document.createElement('div'); div.style.cssText = 'position:fixed;left:-99999px;top:0;width:' + W + 'px;height:' + H + 'px';
  document.body.appendChild(div);
  var chart = LightweightCharts.createChart(div, {
    width: W, height: H,
    layout: { background: { color: dark ? '#0b0b0d' : '#ffffff' }, textColor: dark ? '#d0d3d8' : '#333', fontSize: 24 },
    grid: { vertLines: { color: dark ? '#26262b' : '#e2e2ea' }, horzLines: { color: dark ? '#26262b' : '#e2e2ea' } },
    rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true },
    watermark: { visible: false }
  });
  addSeries(chart, data, S.lastForced, S.lastChartOpts); chart.timeScale().fitContent();
  var imgP = loadImgTry(cfg.imgUrls ? cfg.imgUrls() : []);
  requestAnimationFrame(function () {
    var shot; try { shot = chart.takeScreenshot(); } catch (e) { shot = null; }
    try { chart.remove(); } catch (e) {} div.remove();
    if (!shot) return modal('<h3>' + t('error') + '</h3><div class="btns"><button class="btn ghost" data-act="mclose">' + t('done') + '</button></div>');
    imgP.then(function (im) {
      var sc = shot.width / W, head = 150 * sc, cv = document.createElement('canvas');
      cv.width = shot.width; cv.height = Math.round(shot.height + head);
      var c = cv.getContext('2d'); c.fillStyle = dark ? '#0b0b0d' : '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
      var x0 = 28 * sc;
      if (im) { c.save(); rr(c, x0, 28 * sc, 94 * sc, 94 * sc, 20 * sc); c.clip(); c.drawImage(im, x0, 28 * sc, 94 * sc, 94 * sc); c.restore(); x0 += 114 * sc; }
      c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = dark ? '#fff' : '#111'; c.font = '800 ' + 40 * sc + 'px ' + FONT;
      c.fillText(fitText(c, cfg.title + (cfg.giftChart && cfg.sub ? ' · ' + cfg.sub : ''), cv.width - x0 - 330 * sc), x0, 70 * sc);
      // شارت الهدية: سعر الصورة ونسبتها من السلسلة المعروضة زي الهيدر
      var stats = chartStats(data);
      var priceTxt = cfg.giftChart && stats ? (st.cur === 'usd' ? '$' + nf(stats.last, 2) : '💎 ' + nf(stats.last, 2)) : (cfg.priceTxt || '');
      // v155: نسبة الصورة من meta.chg زي الهيدر بالظبط
      var chgTxt = cfg.giftChart ? chartChg(data) : cfg.chg;
      c.font = '700 ' + 34 * sc + 'px ' + FONT; c.fillText(priceTxt, x0, 114 * sc);
      var pw = c.measureText(priceTxt).width;
      if (chgTxt != null) { c.fillStyle = chgTxt >= 0 ? '#22c55e' : '#ef4444'; c.font = '700 ' + 28 * sc + 'px ' + FONT; c.fillText((chgTxt > 0 ? '+' : '') + Number(chgTxt).toFixed(2) + '%', x0 + pw + 18 * sc, 114 * sc); }
      c.textAlign = 'right'; c.fillStyle = dark ? '#8e8e93' : '#666'; c.font = '600 ' + 26 * sc + 'px ' + FONT;
      var sub = (cfg.subTxt ? cfg.subTxt(st) : '') + (st.tf ? ' · ' + (TF_LABEL[st.tf] || st.tf) : '');
      c.fillText(fitText(c, sub, 300 * sc), cv.width - 28 * sc, 70 * sc);
      c.fillText(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), cv.width - 28 * sc, 112 * sc);
      c.drawImage(shot, 0, head);
      // قصّ المحور معلن في الصورة المصدّرة زي الشارت الحي بالظبط (v141)
      var clipTxt = chartClipNoteTxt(chartRobustRange(data));
      if (clipTxt) {
        c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '600 ' + 24 * sc + 'px ' + FONT;
        var cw = c.measureText(clipTxt).width;
        c.fillStyle = dark ? 'rgba(11,11,13,.72)' : 'rgba(255,255,255,.78)';
        c.fillRect(18 * sc, head + 14 * sc, cw + 24 * sc, 40 * sc);
        c.fillStyle = dark ? '#c4c7cc' : '#333';
        c.fillText(clipTxt, 30 * sc, head + 35 * sc);
        c.restore();
      }
      c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.3)'; c.font = '800 ' + 26 * sc + 'px ' + FONT;
      drawBrand(c, 28 * sc, head + shot.height - 26 * sc, 26 * sc, 0.4); c.restore();
      showImage(cv, CONFIG.BRAND + '-' + (cfg.fname || 'chart') + '.png');
    });
  });
}

/* ---------- اختيار اللغة أول مرة (v149، طلب مصطفى): عربي/English قبل
   الانترو. بيظهر بس لو مفيش اختيار صريح محفوظ في arbton_lang (التخمين
   من لغة تيليجرام مش اختيار)، والانترو بيستنى لحد ما يختار. الاختيار
   بيتحفظ بنفس مفتاح الإعدادات وبيتطبق فورًا (اتجاه + ناف + الشاشة
   الحالية)، والتغيير بعد كده من الإعدادات زي ما هو. لو localStorage
   واقع خالص منعدّي من غير ما نحجب التطبيق. ---------- */
function langChosen() {
  var v;
  try { v = localStorage.getItem('arbton_lang'); } catch (e) { return true; }
  if (!v) return false;
  try { return ['ar', 'en', 'ru'].indexOf(JSON.parse(v)) >= 0; } catch (e) { return false; }
}
function langPick(done) {
  if (langChosen()) { done(); return; }
  var box = document.createElement('div');
  box.id = 'langpick';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Choose your language / اختر لغتك');
  box.innerHTML =
    '<div class="lp-card">' +
    '<div class="lp-brand">ARBTON</div>' +
    '<div class="lp-t" lang="ar" dir="rtl">اختر لغتك</div>' +
    '<div class="lp-t2" lang="en" dir="ltr">Choose your language</div>' +
    '<button type="button" class="lp-btn" data-lp="ar" lang="ar" dir="rtl">العربية</button>' +
    '<button type="button" class="lp-btn" data-lp="en" lang="en" dir="ltr">English</button>' +
    '</div>';
  var picked = false;
  box.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-lp]') : null;
    if (!b || picked) return;
    var v = b.dataset.lp;
    if (v !== 'ar' && v !== 'en') return;
    picked = true;
    S.lang = v;
    store.set('lang', v);
    applyTheme();
    renderNav();
    render();
    box.classList.add('out');
    setTimeout(function () { box.remove(); }, 300);
    done();
  });
  document.body.appendChild(box);
}

/* ---------- فيديو افتتاحي (v148): مرة واحدة بس في localStorage، من غير
   زرار تخطي (طلب مصطفى)، وfallback سريع: لو ما بدأش تشغيل في 2.5 ثانية
   (نت ضعيف/ملف واقع) بيقع وبيتسجل إنه اتشاف عشان ما يحجبش كل فتحة،
   وسقف العرض 6.5 ثانية (الفيديو نفسه 5 ثواني). غطا index.html بيقع
   لوحده بعد 4 ثواني لو app.js نفسه اتأخر. ---------- */
function introCover() { var c = document.getElementById('intro0'); if (c) { c.style.opacity = '0'; setTimeout(function () { c.remove(); }, 400); } }
function introSeen() {
  if (store.get('intro_seen', 0)) return true;
  try { if (sessionStorage.getItem('intro_seen')) { store.set('intro_seen', 1); return true; } } catch (e) {}
  return false;
}
function intro() {
  var src = CONFIG.INTRO; if (!src || introSeen()) { introCover(); return; }
  var box = document.createElement('div'); box.id = 'intro';
  box.innerHTML = '<video muted playsinline webkit-playsinline autoplay preload="auto"></video>';
  var v = box.querySelector('video'), done = false;
  function mark() { store.set('intro_seen', 1); try { sessionStorage.setItem('intro_seen', '1'); } catch (e) {} }
  function drop() { if (done) return; done = true; mark(); try { v.pause(); } catch (e) {} box.remove(); introCover(); }
  function close() { if (done) return; done = true; mark(); box.classList.add('out'); introCover(); setTimeout(function () { box.remove(); }, 350); }
  v.addEventListener('error', drop);
  v.addEventListener('ended', close);
  v.addEventListener('playing', function () { box.classList.add('on'); setTimeout(function () { var c = document.getElementById('intro0'); if (c) c.remove(); }, 450); });
  setTimeout(function () { if (!box.classList.contains('on')) drop(); }, 2500); // ما بدأش: نتجاهله
  setTimeout(close, 6500);
  v.src = src; document.body.appendChild(box);
  var p = v.play(); if (p && p.catch) p.catch(drop);
}

/* ---------- boot ---------- */
applyTheme();
try { if (tg) { tg.ready(); tg.expand(); tg.BackButton.onClick(back); } } catch (e) {}
/* v169: start_param بيتقرأ ويتفسّر قبل أول رسم. قبل كده البوت كان
   بيرسم التاب الافتراضي ويشغّل الانترو وبعدين يوجّه، ففتحة زرار
   «افتح في التطبيق» (n_<slug>) كانت بترسم قائمة الهدايا وفيديو
   الانترو فوق صفحة التقييم وهي مستنية getGifts من غير مهلة —
   تعليق/كراش في تيليجرام. دلوقتي الرابط العميق بيضبط الشاشة
   الأولى نفسها: n_ ← تقييم مباشرة بالـslug في الخانة، c_ ← عملة
   مباشرة، g_ ← تاب الهدايا مرة واحدة لحد ما الهدية تتفتح.
   منتقي اللغة أول مرة بيظهر زي ما هو، بس من غير فيديو انترو على
   رابط عميق (وما بيتسجلش إنه اتشاف، فالفتحة العادية الجاية
   بتشوفه). */
var bootRoute = null;
try {
  var sp = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || '';
  // رابط من إشعار الجروب: startapp=g_<اسم الهدية>
  if (/^g_/.test(sp)) { var gn = decodeURIComponent(sp.slice(2)); if (gn) bootRoute = { kind: 'g', name: gn }; }
  // زرار "افتح في التطبيق" في كارت البوت: startapp=n_<slug> (مثال n_PlushPepe-1234) ← تسعير الهدية دي مباشرة
  else if (/^n_/.test(sp)) {
    var nm = decodeURIComponent(sp.slice(2)).match(/^([A-Za-z0-9_]+-\d+)$/);
    if (nm) bootRoute = { kind: 'n', slug: nm[1] };
  }
  // زرار "افتح العملة" في تنبيه pump العملات: startapp=c_<coingecko id> (مثال c_the-open-network)
  else if (/^c_/.test(sp)) {
    var cid = decodeURIComponent(sp.slice(2)).match(/^([a-z0-9][a-z0-9._-]{0,80})$/i);
    if (cid) bootRoute = { kind: 'c', id: cid[1].toLowerCase() };
  }
} catch (e) { bootRoute = null; }
if (bootRoute) {
  if (bootRoute.kind === 'n') { S.tab = 'gifts'; S.view = { type: 'apr' }; AP.slug = bootRoute.slug; AP.busy = true; }
  else if (bootRoute.kind === 'g') { S.tab = 'gifts'; }
  else { S.tab = 'crypto'; S.view = { type: 'coin', id: bootRoute.id }; }
}
render();
langPick(bootRoute ? function () { introCover(); } : intro);
if (bootRoute && bootRoute.kind === 'n') {
  // aprRun بيجيب قائمة الهدايا بالتوازي مع giftinfo وبمهلة شاملة؛
  // فشل القائمة بيطلع خطأ + إعادة محاولة بدل تعليق «جارٍ التحميل»
  aprRun(bootRoute.slug);
} else if (bootRoute && bootRoute.kind === 'g') {
  getGifts().then(function () { openGiftByName(bootRoute.name); }).catch(function () {});
}
// تحديث تلقائي لقائمة العملات كل دقيقة
setInterval(function () {
  if (document.hidden || S.tab !== 'crypto' || S.view || !$('#list')) return;
  Crypto.markets().then(function (c) { S.cache.coins = c; S.cache.ct = Date.now(); setTon(); if (S.tab === 'crypto' && !S.view && $('#list')) paintCryptoList(); }).catch(function () {});
}, 60000);
// أسعار العملات اللحظية كل 5 ثواني (Binance سبوت من المتصفح). لو مش متاح بنكمّل على تحديث الدقيقة
var liveBusy = false, liveFails = 0;
setInterval(function () {
  if (document.hidden || liveBusy || liveFails > 4 || S.tab !== 'crypto' || S.c.kind === 'stock') return;
  var coins = S.cache.coins; if (!coins || !coins.length) return;
  var cp = S.cp && S.cp.analyze ? S.cp.analyze.symbol.toUpperCase() : null;
  if (S.view && !cp) return; if (!S.view && !$('#list')) return;
  var syms = coins.slice(0, 100).map(function (x) { return x.symbol.toUpperCase() + 'USDT'; });
  if (cp && syms.indexOf(cp + 'USDT') < 0) syms.push(cp + 'USDT');
  liveBusy = true;
  fetch('https://data-api.binance.vision/api/v3/ticker/24hr?symbols=' + encodeURIComponent(JSON.stringify(syms)) + '&type=MINI')
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (arr) {
      liveFails = 0; var by = {}; arr.forEach(function (x) { by[x.symbol] = x; });
      coins.forEach(function (c) { var b = by[c.symbol.toUpperCase() + 'USDT']; if (b && +b.lastPrice > 0) { c.current_price = +b.lastPrice; var o = +b.openPrice; if (o > 0) c.price_change_percentage_24h = (c.current_price - o) / o * 100; } });
      if (S.view) {
        var b = by[cp + 'USDT']; if (!b) return; var p = +b.lastPrice, el = document.querySelector('.dhead .dp'); if (el && p > 0) el.textContent = '$' + fmtPrice(p);
        var d = S.lastData, s = S.series; if (d && d.length && s && p > 0) { var l = d[d.length - 1]; try { if (l.open != null) { l.close = p; l.high = Math.max(l.high, p); l.low = Math.min(l.low, p); s.update({ time: l.time, open: l.open, high: l.high, low: l.low, close: p }); } else s.update({ time: l.time, value: p }); } catch (e) {} }
      } else if (!S.c.map) paintLivePrices();
    }).catch(function () { liveFails++; }).then(function () { liveBusy = false; });
}, 5000);
// v169: على رابط عميق بنأجل بدء بول الأرقام 10 ثواني عشان أول
// شاشة (تقييم/عملة/هدية) ما تتنافسش معاه؛ الفتحة العادية زي ما هي
setTimeout(ensureNumbersPoll, bootRoute ? 10000 : 0);
// خطافات تحقق v145 (نفس فكرة Gifts._t): دوال نقية للهارنس من غير أسرار/حالة مستخدم
window.ARBTON_LIVE_TAPE = { mergeTapeSales: mergeTapeSales, colstatsTotalsFrom: colstatsTotalsFrom, colstatsExpired: colstatsExpired, colstatsCovTxt: colstatsCovTxt, tapePollShouldRun: tapeViewVisible, applyTapeFloorsTo: applyTapeFloorsTo, tapeFloorEntries: tapeFloorEntries, tapeOffersNorm: tapeOffersNorm, tapeLastUpdate: tapeLastUpdate, tapePartialTxt: tapePartialTxt, tapeOldestPollAt: tapeOldestPollAt, tapeFreshEnough: tapeFreshEnough, floorsLabelTxt: floorsLabelTxt, liveFloorApply: liveFloorApply, volStaleAt: volStaleAt, rerenderForData: rerenderForData, craftedPick: craftedPick, salesWindowPartial: salesWindowPartial, numbersTickShouldRun: numbersTickShouldRun, diagOn: diagOn, floorAsOfTxt: floorAsOfTxt, volAtTxt: volAtTxt, salesNote: salesNote, supplyAsofTxt: supplyAsofTxt };
})();
