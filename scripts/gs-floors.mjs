// يسحب أقل سعر لكل كوليكشن في كل سوق من Gift Satellite ويحفظه في data/floors.json
// + يخزّن تاريخ الفلور لكل كوليكشن ولكل سوق في data/h/<name>.json (للشارت وتغيّر 24 ساعة).
import fs from "node:fs";

const BASE = (process.env.GS_BASE || "https://gift-satellite.dev/api").replace(/\/$/, "");
const TOKEN = process.env.GS_TOKEN;
const OUT = process.env.OUT_DIR || "data";
const FAST = !!process.env.GS_FAST; // للاختبار المحلي فقط
// تاريخ الفلور بيتضغط تلقائياً (شوف قسم ضغط التاريخ تحت)
const norm = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
if (!TOKEN) { console.error("GS_TOKEN غير موجود"); process.exit(1); }

// الفاصل بين الطلبات (ms) حسب حد كل سوق في التوثيق (tg: طلب كل 1.5 ث، الباقي 2/ث)
// Tonnel مستبعد: السيرفر بتاعه ميت، والكود القديم كان بيحتفظ بآخر سعر له للأبد فيطلع أرخص "فلور" وهمي (4.89 مثلاً)
const GAP = { portals: 600, mrkt: 600, getgems: 600, tg: 1700 };
const sleep = ms => new Promise(r => setTimeout(r, FAST ? 2 : ms));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };

async function get(path, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { Authorization: "Token " + TOKEN, accept: "application/json" } });
      if (r.status === 401 || r.status === 403) { const e = new Error("AUTH " + r.status); e.fatal = true; throw e; }
      if (r.status === 429 || r.status >= 500) throw new Error("HTTP " + r.status);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (e.fatal) throw e;
      last = e; await sleep(2000 * (i + 1));
    }
  }
  throw last;
}
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

const prev = readJSON(OUT + "/floors.json", { collections: {} });
let cols;
try { cols = await get("/gift/collections"); }
catch (e) { console.error(e.fatal ? "المفتاح GS_TOKEN مرفوض (401/403) — راجع الـ Secret" : "فشل جلب الكوليكشنز: " + e.message); process.exit(1); }
const names = (Array.isArray(cols) ? cols : []).map(c => c && c.name).filter(Boolean);
// مجموعات إضافية يدوية (extra-collections.json) لو لسه مش في قائمة Gift Satellite — بتتضاف لو مش موجودة
try { const extra = JSON.parse(fs.readFileSync("extra-collections.json", "utf8")), have = new Set(names.map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, ""))); for (const x of extra) { const k = String(x).toLowerCase().replace(/[^a-z0-9]/g, ""); if (x && !have.has(k)) { names.push(String(x)); have.add(k); console.log("extra collection:", x); } } } catch {}
if (names.length < 20) { console.error("قائمة الكوليكشنز غير متوقعة:", names.length); process.exit(1); }
console.log("collections:", names.length);

const found = {};   // found[name][market] = {p,n,s} | null
const mfound = {};  // mfound[name][model][market] = أقل سعر ظاهر للموديل في العروض اللي رجعت
let calls = 0, errors = 0, skipped = 0;
const DEADLINE = Date.now() + (+process.env.GS_BUDGET_MIN || 14) * 60000; // حد زمني: بعده نكمّل بآخر قيم محفوظة بدل ما التشغيل يعلّق ويتفشل
async function runMarket(m) {
  for (const name of names) {
    if (Date.now() > DEADLINE) { skipped++; const old = prev.collections[name] && prev.collections[name].markets && prev.collections[name].markets[m]; (found[name] ||= {})[m] = old === undefined ? null : old; continue; }
    const t0 = Date.now(); calls++;
    try {
      const a = await get(`/search/${m}/${encodeURIComponent(name)}`, 3);
      const arr = (Array.isArray(a) ? a : []).filter(x => x && num(x.normalizedPrice) > 0);
      let best = null;
      for (const x of arr) {
        if (!best || x.normalizedPrice < best.normalizedPrice) best = x;
        if (x.modelName) {
          const mm = ((mfound[name] ||= {})[x.modelName] ||= {});
          if (mm[m] == null || x.normalizedPrice < mm[m]) mm[m] = Math.round(x.normalizedPrice * 1000) / 1000;
        }
      }
      (found[name] ||= {})[m] = best
        ? { p: Math.round(best.normalizedPrice * 1000) / 1000, n: arr.length, s: best.slug || null }
        : null;
    } catch (e) {
      if (e.fatal) throw e;
      errors++;
      const old = prev.collections[name] && prev.collections[name].markets && prev.collections[name].markets[m];
      (found[name] ||= {})[m] = old === undefined ? null : old; // نحتفظ بآخر قيمة لو فشل الطلب
    }
    await sleep(Math.max(0, GAP[m] - (Date.now() - t0)));
  }
}
try { await Promise.all(Object.keys(GAP).map(runMarket)); }
catch (e) { console.error("توقف:", e.message); process.exit(1); }

// مجموعات مش موجودة في Gift Satellite (extra-collections.json): نجيب العروض من كتالوج Thermos (فلور المجموعة + فلور كل موديل لكل سوق)
{
  let extra = []; try { extra = JSON.parse(fs.readFileSync("extra-collections.json", "utf8")); } catch {}
  const TM = { MRKT: "mrkt", PORTALS: "portals", GETGEMS: "getgems" };
  const tpost = async body => { const r = await fetch("https://proxy.thermos.gifts/api/v1/gifts", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error("thermos HTTP " + r.status); return r.json(); };
  for (const name of extra) {
    if (!names.includes(name)) continue;
    const has = found[name] && Object.values(found[name]).some(v => v); if (has) continue; // GS عنده بيانات للمجموعة دي
    let per = 100, got = 0;
    for (const [TMK, m] of Object.entries(TM)) {
      let best = null, cnt = 0;
      for (let page = 1; page <= 15; page++) {
        let j; try { j = await tpost({ ordering: "PRICE_ASC", page, per_page: per, collections: [name], markets: [TMK] }); } catch (e) { if (per > 20 && page === 1) { per = 20; page--; continue; } console.log("thermos", name, TMK, e.message); break; }
        const it = ((j && j.items) || []).filter(x => x && x.collection === name && +x.price > 0); cnt = +j.count || cnt;
        for (const x of it) {
          const pr = Math.round(+x.price / 1e6) / 1000, mn = x.model && x.model.name;
          if (!best || pr < best.p) best = { p: pr, n: 0, s: null, ext: x.number != null ? name.replace(/[^A-Za-z0-9]/g, "") + "-" + x.number : null };
          if (mn) { const mm = ((mfound[name] ||= {})[mn] ||= {}); if (mm[m] == null || pr < mm[m]) mm[m] = pr; }
        }
        if (page >= (+j.pages || 1) || !it.length) break; await sleep(600);
      }
      (found[name] ||= {})[m] = best ? { p: best.p, n: cnt, s: best.ext } : null; if (best) got++; await sleep(600);
    }
    console.log("thermos fill:", name, "markets with listings:", got, "models:", Object.keys(mfound[name] || {}).length);
  }
}
console.log(`calls=${calls} errors=${errors} skipped=${skipped}`);
if (errors > calls * 0.3) { console.error("أخطاء كتير، مش هستبدل الملف القديم"); process.exit(1); }

const now = Math.floor(Date.now() / 1000);
fs.mkdirSync(OUT + "/h", { recursive: true });
const MK = Object.keys(GAP);
const collections = {};
for (const name of names) {
  const mk = {}; let floor = null, market = null;
  for (const m of MK) {
    const v = found[name] && found[name][m];
    if (v) { mk[m] = v; if (floor == null || v.p < floor) { floor = v.p; market = m; } }
  }
  // فلور كل موديل (أقل عرض ظاهر عبر كل الأسواق) + سعره في كل سوق
  const models = {};
  for (const [mn, byM] of Object.entries(mfound[name] || {})) {
    let p = null, mkt = null;
    for (const [k, v] of Object.entries(byM)) if (p == null || v < p) { p = v; mkt = k; }
    if (p != null) models[mn] = { p, m: mkt, mk: byM };
  }
  // تاريخ الفلور (أعمدة): t = الوقت، l = الأقل، وبعدها كل سوق، و md = تاريخ فلور كل موديل
  const hf = OUT + "/h/" + norm(name) + ".json";
  const h = readJSON(hf, { t: [], l: [] });
  delete h.tonnel; // شيل عمود Tonnel القديم (بيانات متجمدة)، وإلا أطوال الأعمدة هتتلخبط
  if (h.md) for (const mn of Object.keys(h.md)) if (h.md[mn].length !== h.t.length) delete h.md[mn];
  MK.forEach(m => { if (!h[m]) h[m] = new Array(h.t.length).fill(null); });
  h.md = h.md || {};
  h.t.push(now); h.l.push(floor);
  MK.forEach(m => h[m].push(mk[m] ? mk[m].p : null));
  for (const mn of new Set([...Object.keys(h.md), ...Object.keys(models)])) {
    const arr = h.md[mn] || (h.md[mn] = new Array(h.t.length - 1).fill(null));
    arr.push(models[mn] ? models[mn].p : null);
  }
  { // ضغط التاريخ: آخر يومين كامل، 30 يوم بنقطة كل ساعة، وبعدها نقطة كل 6 ساعات لحد ~13 شهر
    const keep = [], seen = new Set();
    for (let i = 0; i < h.t.length; i++) {
      const age = now - h.t[i]; if (age > 400 * 86400) continue;
      const b = age <= 2 * 86400 ? "f" + i : age <= 30 * 86400 ? "h" + Math.floor(h.t[i] / 3600) : "s" + Math.floor(h.t[i] / 21600);
      if (!seen.has(b)) { seen.add(b); keep.push(i); }
    }
    if (keep.length !== h.t.length) {
      const pick = a => keep.map(i => a[i]);
      for (const key of Object.keys(h)) if (key !== "md") h[key] = pick(h[key]);
      for (const mn of Object.keys(h.md)) h.md[mn] = pick(h.md[mn]);
    }
  }
  for (const mn of Object.keys(h.md)) if (h.md[mn].every(v => v == null)) delete h.md[mn];
  fs.writeFileSync(hf, JSON.stringify(h));
  // سعر قبل ~24 ساعة (لحساب التغيّر)
  // نقاط التاريخ قبل CLEAN_FROM كانت فيها Tonnel (أرخص بـ ~40%) فبتطلع نسبة تغيّر وهمية؛ بنتجاهلها لحد ما يتجمع 23 ساعة نضيفة
  const CLEAN_FROM = +process.env.FLOOR_CLEAN_FROM || 1796985600; // 2026-12-11 10:40 UTC = أول جري بدون Tonnel
  let p24 = null;
  for (let i = h.t.length - 1; i >= 0; i--) { if (h.t[i] <= now - 23 * 3600 && h.l[i] > 0) { if (h.t[i] >= now - 36 * 3600 && h.t[i] >= CLEAN_FROM) p24 = h.l[i]; break; } }
  collections[name] = { floor, market, markets: mk, p24, models };
}
fs.writeFileSync(OUT + "/floors.json", JSON.stringify({ updated: now, source: "Gift Satellite", count: names.length, collections }));
const withFloor = Object.values(collections).filter(c => c.floor != null).length;
console.log(`done: ${withFloor}/${names.length} collections have a floor`);
