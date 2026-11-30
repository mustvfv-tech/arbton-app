// يحسب اللون السائد لصورة كل نموذج (من cdn.changes.tg) ولون كل باجراوند → data/mcolor.json
// الغرض: تنبيه "تناسق الألوان" (مثلاً نموذج أزرق + خلفية Midnight Blue). بيكمّل من حيث وقف (كل تشغيل بحد زمني).
import fs from "node:fs";
import sharp from "sharp";
const OUT = process.env.OUT_DIR || "_out", BUDGET = (+process.env.BUDGET_MIN || 15) * 60000, T0 = Date.now();
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const FAM = [["red", 345, 15], ["orange", 15, 45], ["yellow", 45, 70], ["green", 70, 165], ["cyan", 165, 200], ["blue", 200, 260], ["purple", 260, 300], ["pink", 300, 345]];
const famOf = h => { for (const [n, a, b] of FAM) { if (a > b ? (h >= a || h < b) : (h >= a && h < b)) return n; } return "red"; };
function hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
const hexRgb = v => typeof v === "number" ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : (typeof v === "string" ? [1, 3, 5].map(i => parseInt(v.replace("#", "").slice(i - 1, i + 1), 16)) : null);
const old = rd(OUT + "/mcolor.json", { b: {}, m: {} }); const res = { u: Math.floor(Date.now() / 1000), b: old.b || {}, m: old.m || {}, bh: old.bh || {}, mh: old.mh || {} };
// الباجراوند: لون المركز → عائلة لونية (أو dark/light/gray لو مش ملوّن)
try {
  const a = await (await fetch("https://api.changes.tg/backdrops")).json();
  for (const x of (Array.isArray(a) ? a : [])) { const c = hexRgb(x.centerColor) || hexRgb(x.edgeColor); if (!x.name || !c || c.some(Number.isNaN)) continue; const [h, s, v] = hsv(...c); res.b[String(x.name).toLowerCase()] = s >= 0.22 && v >= 0.18 ? famOf(h) : (v < 0.25 ? "dark" : v > 0.8 ? "light" : "gray"); if (s >= 0.22 && v >= 0.18) res.bh[String(x.name).toLowerCase()] = [Math.round(h), +s.toFixed(2)]; }
  console.log("backdrops:", Object.keys(res.b).length);
} catch (e) { console.log("backdrops failed", e.message); }
// النماذج
const see = rd(OUT + "/see.json", { cols: {} }).cols || {}, todo = [];
for (const [k, c] of Object.entries(see)) { const ms = Object.keys((rd(OUT + "/see/m/" + k + ".json", {}).m) || {}); for (const m of ms) if (!(res.mh[k] && res.mh[k][m] !== undefined)) todo.push([k, c.n || k, m]); }
const extra = rd("extra-collections.json", []); for (const n of extra) { const k = norm(n); const ms = Object.keys((rd(OUT + "/see/m/" + k + ".json", {}).m) || {}); for (const m of ms) if (!(res.mh[k] && res.mh[k][m] !== undefined) && !todo.some(t => t[0] === k && t[2] === m)) todo.push([k, n, m]); }
console.log("models to process:", todo.length);
async function one([k, col, model]) {
  try {
    const r = await fetch(`https://cdn.changes.tg/gifts/models/${encodeURIComponent(col)}/png/${encodeURIComponent(model)}.png`); if (!r.ok) throw new Error("HTTP " + r.status);
    const { data, info } = await sharp(Buffer.from(await r.arrayBuffer())).resize(32, 32, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const cnt = {}, sx = {}, sy = {}; let tot = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; const [h, s, v] = hsv(data[i], data[i + 1], data[i + 2]); if (s < 0.35 || v < 0.25) continue; const f = famOf(h); cnt[f] = (cnt[f] || 0) + s * v; tot += s * v; sx[f] = (sx[f] || 0) + s * v * Math.cos(h * Math.PI / 180); sy[f] = (sy[f] || 0) + s * v * Math.sin(h * Math.PI / 180); }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    (res.m[k] ||= {})[model] = top && top[1] / tot >= 0.45 ? top[0] : ""; // "" = مفيش لون سائد واضح
    (res.mh[k] ||= {})[model] = top ? [Math.round(((Math.atan2(sy[top[0]], sx[top[0]]) * 180 / Math.PI) + 360) % 360), +(top[1] / tot).toFixed(2)] : []; // [درجة اللون السائد, نسبته]
  } catch (e) { if (!/HTTP 404/.test(String(e.message))) return; (res.m[k] ||= {})[model] = ""; (res.mh[k] ||= {})[model] = []; }
}
let i = 0, done = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (i < todo.length && Date.now() - T0 < BUDGET) { const t = todo[i++]; await one(t); done++; if (done % 200 === 0) console.log("done", done); } }));
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(OUT + "/mcolor.json", JSON.stringify(res));
console.log("saved. processed", done, "of", todo.length);
