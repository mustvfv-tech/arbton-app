// see.tg /v1/floors → _out/see.json (المجموعات) و _out/see/m/<اسم>.json (النماذج)
// MODE=cols (طلب واحد) | MODE=models (حتى 14 صفحة). بيوقف لما الطلبات المجانية تخلص (مفيش صرف فلوس).
import fs from "node:fs";
const T = process.env.SEE_TOKEN, OUT = process.env.OUT_DIR || "_out", MODE = process.env.MODE || "cols";
if (!T) { console.log("SEE_TOKEN missing"); process.exit(0); }
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = n => n == null ? null : Math.round(n * 100) / 100;
let free = 99;
async function get(q) {
  if (free <= 0) { console.log("free quota used up — stop"); return null; }
  const r = await fetch("https://kartoshka.free/v1/floors?" + q, { headers: { Authorization: "Bearer " + T } });
  const f = r.headers.get("x-free-remaining"); if (f != null) free = +f;
  console.log("GET", q, r.status, "free-left", f, "cost", r.headers.get("x-request-cost"));
  if (!r.ok) return null;
  const j = await r.json(); await sleep(1200);
  return j && j.ok ? j.result : null;
}
const mkOf = (x, price) => Object.fromEntries((x.markets || []).map(m => [m.market, price ? m.floorTon : [m.floorTon, m.listings]]));
fs.mkdirSync(OUT + "/see/m", { recursive: true });
if (MODE === "cols") {
  const res = await get("by=collection&limit=500");
  if (!res) process.exit(0);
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
  fs.writeFileSync(OUT + "/see.json", JSON.stringify({ u: Math.floor(Date.now() / 1000), cols }));
  console.log("collections:", Object.keys(cols).length);
} else {
  const by = {}; let off = 0, total = 1, pages = 0, got = 0;
  const ingest = items => { for (const x of items) {
    (by[norm(x.title)] ||= {})[x.key] = { p: r1(x.floorTon), m: x.floorMarket, r: x.rarityPermille ?? null, t: ({ uncommon: "U", rare: "R", epic: "E", legendary: "L" })[String(x.rarityTier || "").toLowerCase()] || null, a: r1(x.actualPermille), c1: r1(x.change24h), c7: r1(x.change7d), c30: r1(x.change30d), mk: mkOf(x, true) };
    got++;
  } };
  while (off < total && pages < 14) {
    const res = await get("by=model&limit=500&offset=" + off); if (!res) break;
    total = res.totalCount || 0; pages++;
    const items = res.items || []; if (!items.length) break;
    ingest(items);
    off += items.length;
  }
  // مجموعات ملهاش ملف نماذج (الصفحات الـ14 بتخلص قبل ما توصل لها — غالبًا الغالية): نجيبها بفلتر المجموعة، وبس لو ملفها مش موجود (فبعد أول نجاح مفيش طلبات زيادة)
  try {
    const cols = JSON.parse(fs.readFileSync(OUT + "/see.json", "utf8")).cols || {}, seen = new Set(Object.keys(by));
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
  for (const [k, m] of Object.entries(by)) {
    const file = OUT + "/see/m/" + k + ".json";
    let old = {}; try { old = JSON.parse(fs.readFileSync(file, "utf8")).m || {}; } catch {}
    fs.writeFileSync(file, JSON.stringify({ u, m: { ...old, ...m } }));
  }
  console.log("models:", got, "of", total, "collections:", Object.keys(by).length);
}
