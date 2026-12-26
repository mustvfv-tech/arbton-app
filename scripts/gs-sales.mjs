// يسحب سجل المبيعات الحقيقية لكل كوليكشن من Gift Satellite (POST /history/:collection)
// ويحفظه في data/sales/<name>.json (بيتراكم مع الوقت لحد 800 عملية لكل كوليكشن).
//
// إصلاح التجميد (2026-12-26): كل طلب له مهلة، والمهلة محكومة بـ deadline عام
// للتشغيل كله — مفيش كوليكشن واحد (مهما علّق أو اتعاد) يقدر يعدّي الـ deadline
// ويخلي الـ workflow يتلغي. فشل صفحة بعد صفحات ناجحة بيحفظ اللي اتجمع،
// ورد فاضي ما بيمسحش بيانات قديمة ولا بيحدّث وقتها.
import fs from "node:fs";

const BASE = (process.env.GS_BASE || "https://gift-satellite.dev/api").replace(/\/$/, "");
const TOKEN = process.env.GS_TOKEN;
const OUT = process.env.OUT_DIR || "data";
const FAST = !!process.env.GS_FAST;
const MAX_PAGES = 10;      // 10 صفحات × 20 = آخر 200 عملية في كل تشغيل
const KEEP = 800;          // أقصى عدد عمليات محفوظة لكل كوليكشن
// مهلة الطلب الواحد: 20 ثانية سخية لصفحة history، وأقصر من الـ 30 القديمة
// عشان الـ retries ما تاكلش ميزانية التشغيل. قابلة للضبط للاختبار فقط.
// قيم البيئة محصورة في حدود آمنة: قيمة غلط ما تلغيش الحماية ولا توقّع التشغيل
const clampMs = (v, dflt, lo, hi) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, lo), hi) : dflt;
};
const REQ_TIMEOUT = clampMs(process.env.GS_REQ_TIMEOUT_MS, 20000, 100, 60000);
// deadline عام 28 دقيقة: خطوة الـ Fetch في الـ workflow مهلتها 34 دقيقة
// والـ job كله 40، فبنسيب 6 دقائق للـ summary والنشر بعد ما نوقف.
const DEADLINE = Date.now() + clampMs(process.env.GS_DEADLINE_MS, 28 * 60000, 5000, 32 * 60000);
if (!TOKEN) { console.error("GS_TOKEN غير موجود"); process.exit(1); }
// FAST بيقصّر نوم الإيقاع بين الصفحات للاختبار بس؛ انتظار الـ retry حقيقي دايمًا
const sleep = (ms, real = false) => new Promise(r => setTimeout(r, FAST && !real ? 2 : ms));
const norm = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const toSec = v => {
  if (v == null) return null;
  if (typeof v === "number") return Math.floor(v > 1e12 ? v / 1000 : v);
  const n = Number(v); if (Number.isFinite(n) && n > 1e8) return Math.floor(n > 1e12 ? n / 1000 : n);
  const d = Date.parse(v); return Number.isFinite(d) ? Math.floor(d / 1000) : null;
};
const deadlineError = () => { const e = new Error("deadline"); e.deadline = true; return e; };

async function call(path, opt = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    const remaining = DEADLINE - Date.now();
    if (remaining <= 0) throw deadlineError();
    try {
      const r = await fetch(BASE + path, {
        ...opt,
        headers: { Authorization: "Token " + TOKEN, accept: "application/json", "content-type": "application/json" },
        // المهلة الفعلية: الأصغر من مهلة الطلب والوقت الباقي للتشغيل كله
        signal: AbortSignal.timeout(Math.min(REQ_TIMEOUT, remaining)),
      });
      if (r.status === 401 || r.status === 403) { const e = new Error("AUTH " + r.status); e.fatal = true; throw e; }
      if (r.status === 429) {
        // احترام Retry-After (بالثواني) بسقف 60 ثانية، ومن غير ما نعدّي الـ deadline
        const ra = Number(r.headers.get("retry-after"));
        const wait = Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 5000, 60000);
        const e = new Error("HTTP 429"); e.retryAfterMs = wait; throw e;
      }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (e.fatal || e.deadline) throw e;
      last = e;
      if (i === tries - 1) break;
      const wait = e.retryAfterMs || 2000 * (i + 1);
      if (Date.now() + wait >= DEADLINE) throw deadlineError();
      await sleep(wait, true);
    }
  }
  throw last;
}

let cols;
try { cols = await call("/gift/collections"); }
catch (e) { console.error(e.fatal ? "المفتاح GS_TOKEN مرفوض — راجع الـ Secret" : "فشل جلب الكوليكشنز: " + e.message); process.exit(1); }
const names = (Array.isArray(cols) ? cols : []).map(c => c && c.name).filter(Boolean);
// مجموعات إضافية يدوية (extra-collections.json) لو لسه مش في قائمة Gift Satellite — بتتضاف لو مش موجودة
try { const extra = JSON.parse(fs.readFileSync("extra-collections.json", "utf8")), have = new Set(names.map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, ""))); for (const x of extra) { const k = String(x).toLowerCase().replace(/[^a-z0-9]/g, ""); if (x && !have.has(k)) { names.push(String(x)); have.add(k); console.log("extra collection:", x); } } } catch {}
if (names.length < 20) { console.error("قائمة غير متوقعة:", names.length); process.exit(1); }
fs.mkdirSync(OUT + "/sales", { recursive: true });
const now = Math.floor(Date.now() / 1000);
let ok = 0, fail = 0, newSales = 0, shapeLogged = false;

let idx = 0, stopped = false;
for (const name of names) {
  idx++;
  if (Date.now() > DEADLINE) { stopped = true; console.log("deadline reached at", idx - 1, "/", names.length, "— saving what we have"); break; }
  const started = Date.now();
  const got = [];
  let pages = 0, partial = false;
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      if (Date.now() > DEADLINE) { partial = got.length > 0; break; }
      const j = await call("/history/" + encodeURIComponent(name), { method: "POST", body: JSON.stringify({ sortBy: "date", page, pageSize: 20 }) });
      const arr = Array.isArray(j) ? j : (j && (j.content || j.items || j.data)) || [];
      if (!shapeLogged) { shapeLogged = true; console.log("sample:", JSON.stringify(arr[0] || j).slice(0, 300)); }
      got.push(...arr);
      pages++;
      const totalPages = j && j.page && j.page.totalPages;
      if (!arr.length || (totalPages != null && page + 1 >= totalPages)) break;
      await sleep(600);
    }
  } catch (e) {
    if (e.fatal) { console.error("توقف:", e.message); process.exit(1); }
    if (e.deadline) stopped = true;
    // صفحة فشلت بعد صفحات ناجحة: نحفظ اللي اتجمع بدل ما نرمي الكوليكشن كله
    if (got.length) { partial = true; console.log("partial", name, e.message, "— saving", got.length, "rows"); }
    else {
      fail++;
      console.log(`[${idx}/${names.length}] skip`, name, e.message, `${Date.now() - started}ms`);
      if (stopped) break;
      continue;
    }
  }
  // الحفظ جوه try: صف تالف أو ملف قديم بشكل غلط أو فشل كتابة = skip
  // للمجموعة دي بس، مش وقوع التشغيل كله (زي سلوك الأصلي).
  try {
    const f = OUT + "/sales/" + norm(name) + ".json";
    const old = readJSON(f, { s: [] });
    if (!Array.isArray(old.s)) old.s = [];
    // رد فاضي مع وجود بيانات قديمة: ما نكتبش — لا نمسح ولا نحدّث وقت التحديث
    // كأن البيانات اتجددت وهي ما اتجددتش. وبيتحسب fail عشان لو شكل الـ API
    // اتغير وكل الردود فضيت، حارس الـ 30% يوقّع التشغيل بدل الأخضر الصامت.
    if (!got.length && old.s.length) {
      fail++;
      console.log(`[${idx}/${names.length}]`, name, "empty response — kept", old.s.length, "old rows", `${Date.now() - started}ms`);
    } else {
      const seen = new Set(old.s.map(x => x[7] + "|" + x[0]));
      const fresh = [];
      for (const x of got) {
        if (!x || typeof x !== "object") continue;
        const ts = toSec(x.soldAt), price = Number(x.normalizedPrice);
        if (!ts || !(price > 0)) continue;
        const key = (x.slug || "") + "|" + ts;
        if (seen.has(key)) continue; seen.add(key);
        fresh.push([ts, Math.round(price * 1000) / 1000, x.market || "", x.number == null ? null : x.number, x.modelName || "", x.backdropName || "", x.symbolName || "", x.slug || ""]);
      }
      const all = fresh.concat(old.s).sort((a, b) => b[0] - a[0]).slice(0, KEEP);
      fs.writeFileSync(f, JSON.stringify({ n: name, u: now, s: all }));
      newSales += fresh.length; ok++;
      console.log(`[${idx}/${names.length}]`, name, "ok new=" + fresh.length, "pages=" + pages + (partial ? " partial" : ""), `${Date.now() - started}ms`);
    }
  } catch (e) {
    fail++;
    console.log(`[${idx}/${names.length}] skip`, name, "save:", e.message, `${Date.now() - started}ms`);
  }
  if (stopped) break;
}
console.log(`done: ok=${ok} fail=${fail} new=${newSales}${stopped ? " (partial)" : ""}`);
if (!stopped && fail > names.length * 0.3) process.exit(1);
