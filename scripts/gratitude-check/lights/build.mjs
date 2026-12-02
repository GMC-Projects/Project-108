// When each light is placed on the chorten (screens into raise) against its height, and how
// many lights are in each part of the path at each screen (Audit E). Uses paths.mjs's maths.
//   node scripts/gratitude-check/lights/build.mjs DIR/lights-desktop.json [OUT.json]
//   -> DIR/build-desktop.json: spearmanTimeVsHeight (1.00 = built from the steps up), first light's place.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
const input = process.argv[2];
if (!input) { console.error("Pass a lights JSON from dump.mjs, e.g. DIR/lights-desktop.json"); process.exit(2); }
const output = process.argv[3] ?? join(dirname(input), basename(input).replace(/^lights/, "build"));

const d = JSON.parse(readFileSync(input, "utf8"));
const A = d.attrs, N = d.N, tall = d.uniforms.uTall;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RETIME = [[0, 0], [0.16, 0.1], [0.337, 0.3], [0.543, 0.54], [0.552, 0.56], [0.855, 0.758], [1, 1]];
const alongSmooth = (x, keys) => { const n = keys.length; if (x <= keys[0][0]) return keys[0][1]; if (x >= keys[n - 1][0]) return keys[n - 1][1]; const slope = (i) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]); const tan = (i) => { if (i === 0) return slope(0); if (i === n - 1) return slope(n - 2); const a = slope(i - 1), b = slope(i); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }; let i = 0; while (x > keys[i + 1][0]) i++; const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tan(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * tan(i + 1); };
const descendAt = (raw) => clamp((alongSmooth(raw, RETIME) - 0.56) / 0.44);
const S = 16, STEPS = 3200;
const placed = new Float32Array(N).fill(-1), onCoil = new Float32Array(N).fill(-1);
const counts = [];
for (let i = 0; i <= STEPS; i++) {
  const ds = descendAt(i / STEPS);
  let drawn = 0, river = 0, coil = 0, done = 0;
  for (let j = 0; j < N; j++) {
    const e = ss(A.aOrder[j] * 0.25, A.aOrder[j] * 0.25 + 0.75, ds);
    if (e > 0 && e < 0.18) drawn++; else if (e >= 0.18 && e < 0.7) river++; else if (e >= 0.7 && e < 1) coil++; else if (e >= 1) done++;
    if (e >= 0.7 && onCoil[j] < 0) onCoil[j] = (i / STEPS) * S;
    if (e >= 1 && placed[j] < 0) placed[j] = (i / STEPS) * S;
  }
  if (i % 40 === 0) counts.push({ screen: +((i / STEPS) * S).toFixed(2), drawnIn: drawn, river, coil, placed: done });
}
// rank correlation of placement time with height
const h = Array.from({ length: N }, (_, j) => A.position[j * 3 + 1] / tall);
const rank = (a) => { const idx = [...a.keys()].sort((x, y) => a[x] - a[y]); const r = new Float32Array(a.length); idx.forEach((k, i) => (r[k] = i)); return r; };
const rp = rank(Array.from(placed)), rh = rank(h);
const n = N, mean = (n - 1) / 2; let num = 0, da = 0, db = 0;
for (let j = 0; j < n; j++) { num += (rp[j] - mean) * (rh[j] - mean); da += (rp[j] - mean) ** 2; db += (rh[j] - mean) ** 2; }
const spearman = num / Math.sqrt(da * db);
// heights placed in each tenth of the build
const t0 = Math.min(...placed), t1 = Math.max(...placed);
const tenths = Array.from({ length: 10 }, (_, k) => { const js = [...Array(N).keys()].filter((j) => placed[j] >= t0 + (k * (t1 - t0)) / 10 && placed[j] < t0 + ((k + 1) * (t1 - t0)) / 10 + (k === 9 ? 1 : 0)); const hs = js.map((j) => h[j]).sort((a, b) => a - b); return { from: +(t0 + (k * (t1 - t0)) / 10).toFixed(2), lights: js.length, heightMin: +(hs[0] ?? 0).toFixed(2), heightMedian: +(hs[hs.length >> 1] ?? 0).toFixed(2), heightMax: +(hs[hs.length - 1] ?? 0).toFixed(2) }; });
const first = A.aOrder.indexOf(0);
const out = { firstOnCoil: Math.min(...Array.from(onCoil).filter((x) => x >= 0)), firstPlaced: t0, lastPlaced: t1, firstLightPlacedAt: placed[first], firstLightHeightShare: h[first], spearmanTimeVsHeight: +spearman.toFixed(3), tenths, counts };
writeFileSync(output, JSON.stringify(out, null, 1));
console.error("wrote", output);
console.log(JSON.stringify({ ...out, counts: out.counts.filter((c) => c.screen >= 8.5 && c.screen % 0.5 < 0.06) }, null, 1));
