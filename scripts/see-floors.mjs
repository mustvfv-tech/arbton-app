// see.tg /v1/floors → _out/see.json (المجموعات) و _out/see/m/<اسم>.json (النماذج)
// MODE=cols (طلب مجموعات + 6 طلبات عدد كرافت مباشر /v1/gifts) | MODE=models (6 بفلتر صريح + حتى 14 صفحة).
// بيوقف لما الطلبات المجانية تخلص (مفيش صرف فلوس).
// الفشل الكلي (quota/auth/توكن مفقود) عمره ما يعدي ساكت: تشغيل يدوي = ::error:: وخروج 1،
// ومجدول = ::warning:: وخروج 0 (من غير صرف ومن غير إزعاج أحمر كل 3 ساعات).
import fs from "node:fs";
const T = process.env.SEE_TOKEN, OUT = process.env.OUT_DIR || "_out", MODE = process.env.MODE || "cols";
const MANUAL = process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || process.env.TRIGGER === "workflow_dispatch";
let free = 99, freeKnown = false, reqs = 0, dead = ""; // dead = سبب وقف الطلبات (quota/auth/صرف) — بعدها مفيش أي طلب تاني
const freeStr = () => freeKnown ? String(free) : "unknown (est " + free + ")";
function failVisible(msg) {
  console.log((MANUAL ? "::error::" : "::warning::") + msg + " [free-remaining=" + freeStr() + ", requests=" + reqs + (dead ? ", cause=" + dead : "") + "]");
  process.exit(MANUAL ? 1 : 0);
}
if (!T) failVisible("SEE_TOKEN missing — nothing fetched, data NOT updated");
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = n => n == null ? null : Math.round(n * 100) / 100;
// مجموعات الكرافت الستة: عددها المباشر في cols، وتعداد نماذجها بفلتر صريح في models
const CRAFT = ["Myth Mask", "Resistance Dog", "Hoarse Horse", "Creamy Bowl", "Desk Calendar", "Jingle Bells"];
const slugOf = name => String(name).replace(/[^A-Za-z0-9]/g, "");
// reqs = عدد طلبات kartoshka في التشغيل ده (للحصة المجانية 100/يوم)
function noteResponse(r) {
  const f = r.headers.get("x-free-remaining");
  if (f != null && Number.isFinite(+f)) { free = +f; freeKnown = true; } else free--; // مفيش هيدر = تقدير محلي بينقص، مش 99 ثابتة
  const cost = r.headers.get("x-request-cost");
  if (cost != null && +cost > 0) { console.log("::warning::paid request seen, cost", cost, "— stopping all further requests"); dead = "paid-spend"; }
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) dead = "auth HTTP " + r.status;
    else if (r.status === 402 || r.status === 429) dead = "quota HTTP " + r.status;
  }
}
async function get(q) {
  if (dead) { console.log("skip request (stopped:", dead + ")", q); return null; }
  if (freeKnown && free <= 0) { dead = "quota (free-remaining=0)"; console.log("free quota used up — stop"); return null; }
  reqs++;
  let r;
  try {
    r = await fetch("https://kartoshka.free/v1/floors?" + q, { headers: { Authorization: "Bearer " + T } });
  } catch (e) { console.log("GET", q, "fetch failed:", e && e.message); await sleep(1200); return null; }
  noteResponse(r);
  console.log("GET", q, r.status, "free-left", freeStr(), "cost", r.headers.get("x-request-cost"));
  if (!r.ok) { await sleep(1200); return null; }
  let j = null;
  try { j = await r.json(); } catch { console.log("GET", q, "unparseable json"); await sleep(1200); return null; }
  await sleep(1200);
  if (!j || !j.ok) { console.log("GET", q, "ok:false / bad shape"); return null; }
  return j.result;
}
// شكل رد /v1/gifts مش متجرب حي: نقبل بس الأشكال الموثقة ({ok,result:{total|totalCount,items}} أو total على السطح)
// وأي شكل تاني = فشل (القيمة القديمة تفضل)، وبنطبع مفاتيح الشكل بس — التوكن عمره ما بيطبع
function giftsTotal(j) {
  const keys = j && typeof j === "object" ? Object.keys(j) : [];
  const res = j && typeof j === "object" && j.result && typeof j.result === "object" && !Array.isArray(j.result) ? j.result : null;
  const allKeys = res ? keys.concat(Object.keys(res).map(k => "result." + k)) : keys;
  if (!j || typeof j !== "object" || Array.isArray(j) || j.ok === false) return { ok: false, keys: allKeys };
  const items = res && "items" in res ? res.items : ("items" in j ? j.items : null);
  if (items != null && !Array.isArray(items)) return { ok: false, keys: allKeys };
  const cands = [];
  for (const src of [j, res]) {
    if (!src) continue;
    if ("total" in src) cands.push(src.total);
    if ("totalCount" in src) cands.push(src.totalCount);
  }
  if (!cands.length) return { ok: false, keys: allKeys };
  const vals = cands.map(v => typeof v === "string" && /^\d+$/.test(v.trim()) ? +v : v);
  if (!vals.every(v => Number.isInteger(v) && v >= 0)) return { ok: false, keys: allKeys };
  if (!vals.every(v => v === vals[0])) return { ok: false, keys: allKeys }; // إجماليات متعارضة = شكل مش مفهوم
  return { ok: true, total: vals[0] };
}
async function getCrafted(name) {
  if (dead) { console.log("skip crafted (stopped:", dead + ")", name); return null; }
  if (freeKnown && free <= 0) { dead = "quota (free-remaining=0)"; console.log("free quota used up — stop"); return null; }
  const q = "collection=" + slugOf(name) + "&crafted=true&burned=false&limit=1";
  reqs++;
  let r;
  try {
    r = await fetch("https://kartoshka.free/v1/gifts?" + q, { headers: { Authorization: "Bearer " + T } });
  } catch (e) { console.log("GET gifts", q, "fetch failed:", e && e.message); await sleep(1200); return null; }
  noteResponse(r);
  console.log("GET gifts", q, r.status, "free-left", freeStr(), "cost", r.headers.get("x-request-cost"));
  if (!r.ok) { await sleep(1200); return null; }
  let j = null;
  try { j = await r.json(); } catch { console.log("gifts bad shape", name, "keys: (unparseable json)"); await sleep(1200); return null; }
  await sleep(1200);
  const parsed = giftsTotal(j);
  if (!parsed.ok) { console.log("gifts bad shape", name, "keys:", parsed.keys.join(",") || "(none)"); return null; }
  return parsed.total;
}
const mkOf = (x, price) => Object.fromEntries((x.markets || []).map(m => [m.market, price ? m.floorTon : [m.floorTon, m.listings]]));
fs.mkdirSync(OUT + "/see/m", { recursive: true });
if (MODE === "cols") {
  const res = await get("by=collection&limit=500");
  if (!res || !(res.items || []).length) failVisible("cols fetch failed — see.json NOT updated");
  const cols = {};
  // العرض الأصلي (initial supply) = أكبر إجمالي اتسجّل قبل كده (أو قيمة يدوية من extra-supply.json) → المحروق = الأصلي − الحالي
  let prevCols = {}; try { prevCols = JSON.parse(fs.readFileSync(OUT + "/see.json", "utf8")).cols || {}; } catch {}
  let seed = {}; try { seed = JSON.parse(fs.readFileSync("extra-supply.json", "utf8")); } catch {}
  const seedN = Object.fromEntries(Object.entries(seed).map(([k, v]) => [norm(k), +v]));
  for (const x of res.items || []) cols[norm(x.title)] = { t0: Math.max(+x.total || 0, (prevCols[norm(x.title)] || {}).t0 || 0, seedN[norm(x.title)] || 0) || null, n: x.title, i: x.issued, t: x.total, f: r1(x.floorTon), m: x.floorMarket, c1: r1(x.change24h), c7: r1(x.change7d), c30: r1(x.change30d), mk: mkOf(x) };
  // العرض الحالي الحقيقي للهدايا اللي ليها حرق (seed): نقراه مباشرة من صفحة t.me/nft ("X of Y issued") لأن see.tg بيتأخر عن الحرق
  console.log("supply check for", Object.keys(seed).length, "collections");
  for (const [name] of Object.entries(seed)) {
    const k = norm(name), c = cols[k]; if (!c) { console.log("not in see.tg list:", name); continue; }
    for (const n of [1, 2, 3, 7]) {
      try {
        const r = await fetch("https://t.me/nft/" + name.replace(/[^A-Za-z0-9]/g, "") + "-" + n, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" } });
        if (!r.ok) { console.log("supply fetch", name, n, "HTTP", r.status); continue; }
        const txt = (await r.text()).replace(/<[^>]+>/g, " ").replace(/&nbsp;|\s+/g, " "), m = txt.match(/Quantity\s*(\d[\d\s,. ]*?)\s*(?:\/|of)\s*(\d[\d\s,. ]*?)\s+issued/i);
        if (!m) console.log("supply fetch", name, n, "no match; has Quantity:", /Quantity/i.test(txt), "snippet:", (txt.match(/.{0,40}issued.{0,20}/i) || [""])[0]);
        if (m) { const iss = +m[1].replace(/\D/g, ""), tot = +m[2].replace(/\D/g, ""); if (tot > 0 && iss <= tot) { console.log("live supply", name, iss, "/", tot, "(see:", c.i, "/", c.t, ")"); c.i = iss; c.t = tot; break; } }
      } catch {}
      await sleep(600);
    }
  }
  // عدد الكرافت المباشر للستة (cr + وقت جلبه cru): فشل/شكل وحش/قيمة مرفوضة = القديم يفضل زي ما هو، عمره ما يتصفر
  // التحقق cr <= t (مش <= i لأن i بتاع see.tg بيتأخر في الجديد وعدد الكرافت ممكن يعديه بصدق)
  // الستة بيشتغلوا بس لو المجاني المتبقي يكفيهم كلهم: أقل من كده = تخطي هادي ونشر cols بالقديم،
  // بدل حرق اللي فاضل على تحديث جزئي وترك التشغيلات الجاية من غير حصة
  // حماية الحصة (100 مجاني/يوم، بتتصفر 00:00 UTC): عدد الكرافت بيتجاب بس لو آخر جلب
  // عدى عليه 5 ساعات أو مفيش قيمة أصلًا — كده أقصى استهلاك مجدول ~52/يوم بدل 76،
  // والتشغيلات اليدوية المتكررة مش هتحرق الحصة ولا تسيب اليوم من غير تحديث
  const nowS = Math.floor(Date.now() / 1000);
  const craftedDue = CRAFT.filter(name => {
    const prev = prevCols[norm(name)] || {};
    return cols[norm(name)] && !(Number.isInteger(prev.cr) && Number.isInteger(prev.cru) && nowS - prev.cru < 5 * 3600);
  });
  const craftedNeeded = craftedDue.length;
  const craftedSkipped = !dead && free < craftedNeeded;
  if (craftedSkipped) console.log("::warning::crafted skipped: free-remaining=" + freeStr() + " < needed=" + craftedNeeded + " — publishing cols with carry-over cr/cru");
  if (!craftedNeeded) console.log("crafted fresh (<5h) for all six — no quota spent");
  for (const name of CRAFT) {
    const k = norm(name), c = cols[k], prev = prevCols[k] || {};
    if (!c) { console.log("crafted: not in see.tg list:", name); continue; }
    const total = (craftedSkipped || !craftedDue.includes(name)) ? null : await getCrafted(name);
    if (total != null && Number.isInteger(total) && total >= 0 && typeof c.t === "number" && total <= c.t) {
      c.cr = total; c.cru = Math.floor(Date.now() / 1000);
      console.log("crafted", name, total);
    } else {
      if (total != null) console.log("crafted rejected", name, total, "t:", c.t);
      if (Number.isInteger(prev.cr) && prev.cr >= 0 && Number.isInteger(prev.cru) && prev.cru > 0) {
        c.cr = prev.cr; c.cru = prev.cru;
        console.log("crafted carry-over", name, prev.cr, "cru", prev.cru);
      }
    }
  }
  fs.writeFileSync(OUT + "/see.json", JSON.stringify({ u: Math.floor(Date.now() / 1000), cols }));
  console.log("collections:", Object.keys(cols).length, "kartoshka requests:", reqs, "free-remaining:", freeStr());
  if (dead) console.log("::warning::cols published but crafted incomplete (" + dead + ") — cr/cru carried over [free-remaining=" + freeStr() + ", requests=" + reqs + "]");
} else {
  const by = {}, craftBy = {}; let off = 0, total = 1, pages = 0, got = 0;
  const ingest = (items, target = by) => { for (const x of items) {
    (target[norm(x.title)] ||= {})[x.key] = { p: r1(x.floorTon), m: x.floorMarket, r: x.rarityPermille ?? null, t: ({ uncommon: "U", rare: "R", epic: "E", legendary: "L" })[String(x.rarityTier || "").toLowerCase()] || null, a: r1(x.actualPermille), c1: r1(x.change24h), c7: r1(x.change7d), c30: r1(x.change30d), mk: mkOf(x, true) };
    got++;
  } };
  const sumA = m => Object.values(m || {}).reduce((s, x) => s + (typeof x.a === "number" ? x.a : 0), 0);
  const complete = m => { const s = sumA(m); return Object.keys(m || {}).length > 0 && s >= 990 && s <= 1010; };
  // الستة الكرافت بفلتر مجموعة صريح قبل الصفحات العامة: الصفحات مرتبة بالفلور وبتقف عند 14،
  // فالغالية منهم بتتقطع جزئيًا أو بتغيب خالص ومسار الملء كان بيعدي اللي ملفها موجود
  for (const name of CRAFT) {
    const k = norm(name);
    try {
      for (const nm of [slugOf(name), name]) {
        let o2 = 0, t2 = 1, pg = 0, answered = false;
        while (o2 < t2 && pg < 3) {
          const res = await get("by=model&collection=" + encodeURIComponent(nm) + "&limit=500&offset=" + o2);
          if (!res) break;
          answered = true;
          t2 = res.totalCount || 0; pg++;
          const its = (res.items || []).filter(x => norm(x.title) === k);
          if (its.length) ingest(its, craftBy);
          o2 += (res.items || []).length;
          if (!(res.items || []).length) break;
        }
        // الاسم بمسافات احتياطي بس لو slug رد فاضي (مش لو الطلب فشل — مفيش طلبات زيادة على الفشل)
        if (craftBy[k] || !answered) break;
      }
    } catch (e) { console.log("crafted models failed:", name, e && e.message); }
    const m = craftBy[k] || {};
    console.log("crafted models", name, Object.keys(m).length, "sum-a", Math.round(sumA(m) * 100) / 100, complete(m) ? "complete" : "incomplete");
  }
  while (off < total && pages < 14) {
    const res = await get("by=model&limit=500&offset=" + off); if (!res) break;
    total = res.totalCount || 0; pages++;
    const items = res.items || []; if (!items.length) break;
    ingest(items);
    off += items.length;
  }
  // مجموعات ملهاش ملف نماذج (الصفحات الـ14 بتخلص قبل ما توصل لها — غالبًا الغالية): نجيبها بفلتر المجموعة، وبس لو ملفها مش موجود (فبعد أول نجاح مفيش طلبات زيادة)
  try {
    const cols = JSON.parse(fs.readFileSync(OUT + "/see.json", "utf8")).cols || {}, seen = new Set([...Object.keys(by), ...Object.keys(craftBy), ...CRAFT.map(norm)]);
    const miss = Object.entries(cols).filter(([k]) => !seen.has(k) && !fs.existsSync(OUT + "/see/m/" + k + ".json")).slice(0, 12);
    for (const [k, c] of miss) {
      const names = [...new Set([String(c.n || "").replace(/[^A-Za-z0-9]/g, ""), c.n])].filter(Boolean); // من غير مسافات الأول (ده اللي بينجح مع see.tg)
      for (const nm of names) {
        const before = got; let o2 = 0, t2 = 1, pg = 0;
        while (o2 < t2 && pg < 3) {
          const res = await get("by=model&collection=" + encodeURIComponent(nm) + "&limit=500&offset=" + o2); if (!res) break;
          t2 = res.totalCount || 0; pg++; const its = (res.items || []).filter(x => norm(x.title) === k); if (!its.length) break;
          ingest(its); o2 += (res.items || []).length;
        }
        if (got > before) { console.log("filled missing collection", k, "via", nm, "models", got - before); break; }
      }
      if (!by[k]) console.log("still missing:", k);
    }
  } catch (e) { console.log("missing-collections pass failed:", e && e.message); }
  const u = Math.floor(Date.now() / 1000);
  for (const k of new Set([...Object.keys(by), ...Object.keys(craftBy)])) {
    const file = OUT + "/see/m/" + k + ".json";
    let old = {}, oldU = 0;
    try { const prev = JSON.parse(fs.readFileSync(file, "utf8")); old = prev.m || {}; oldU = Number.isInteger(prev.u) ? prev.u : 0; } catch {}
    // تعداد صريح كامل للكرافت بيستبدل الملف بدل الدمج الأعمى؛ غير كده الدمج القديم زي ما هو
    const m = complete(craftBy[k]) ? craftBy[k] : { ...old, ...(by[k] || {}), ...(craftBy[k] || {}) };
    const contributed = !!(by[k] && Object.keys(by[k]).length) || !!(craftBy[k] && Object.keys(craftBy[k]).length);
    // u طازج بس لو تعداد الملف كامل (مجموع a حوالين 1000) والتشغيل ده جاب بيانات فعلًا؛
    // الناقص يفضل بوقته القديم (أو 0 لو مفيش ملف) — مفيش «طازج وهو ناقص»
    const stamp = contributed && complete(m) ? u : oldU;
    if (stamp !== u) console.log("models incomplete, keep old u:", k, "sum-a", Math.round(sumA(m) * 100) / 100, "u", stamp);
    fs.writeFileSync(file, JSON.stringify({ u: stamp, m }));
  }
  console.log("models:", got, "of", total, "collections:", Object.keys(by).length, "kartoshka requests:", reqs, "free-remaining:", freeStr());
  if (!got) failVisible("models fetch got nothing — model files NOT updated");
  if (dead) console.log("::warning::models published partial (" + dead + ") [free-remaining=" + freeStr() + ", requests=" + reqs + "]");
}
