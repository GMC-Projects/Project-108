// The chorten of light's dots (Audit E; chortenScene.ts 5443-5493), from the positions read
// off the dev page (dump.mjs). Classifies each dot (surface, interior, axis rod), density by
// height per unit of surface, and writes the dots for dots.py to draw a side and top view.
//   node --experimental-strip-types scripts/gratitude-check/lights/dots.mjs DIR/lights-desktop.json [OUT.json]
//   python3 -I scripts/gratitude-check/lights/dots.py DIR/dots-desktop.json
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
const input = process.argv[2];
if (!input) { console.error("Pass a lights JSON from dump.mjs, e.g. DIR/lights-desktop.json"); process.exit(2); }
const output = process.argv[3] ?? join(dirname(input), basename(input).replace(/^lights/, "dots"));

import { PROFILE } from "../../../components/gratitude/valley/chorten-profile.ts";
const d = JSON.parse(readFileSync(input, "utf8"));
const P = d.attrs.position, ids = d.attrs.aId, N = d.N;
const WALK = 1.5, R0 = 0.55, HS = R0 * 2 * 1.6895, TALL = HS * WALK;
const prof = (t) => { const f = Math.min(Math.max(t, 0), 1) * (PROFILE.length - 1), i = Math.floor(f), a = PROFILE[i], b = PROFILE[Math.min(i + 1, PROFILE.length - 1)]; return (a + (b - a) * (f - i)) * R0 * WALK; };
const cls = { surface: [0, 0], nearSurface: [0, 0], interior: [0, 0], axisRod: [0, 0] }; // [contributors, others]
const bands = Array.from({ length: 10 }, () => ({ all: 0, contrib: 0, surfaceArea: 0 }));
const dots = [];
for (let j = 0; j < N; j++) {
  const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], t = y / TALL, r = Math.hypot(x, z), pr = prof(t), q = r / pr;
  const c = ids[j] > 0.5 ? 0 : 1;
  const k = q > 0.97 && q < 1.03 ? "surface" : q > 0.9 && q < 1.1 ? "nearSurface" : q < 0.15 ? "axisRod" : "interior";
  cls[k][c]++;
  const b = Math.min(9, Math.floor(t * 10)); bands[b].all++; if (!c) bands[b].contrib++;
  dots.push([+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), c ? 0 : 1, k[0]]);
}
// surface area of each tenth of height (lateral, a frustum per profile step)
for (let i = 0; i < 400; i++) { const t0 = i / 400, t1 = (i + 1) / 400, r0 = prof(t0), r1 = prof(t1), h = TALL / 400; bands[Math.min(9, Math.floor(t0 * 10))].surfaceArea += Math.PI * (r0 + r1) * Math.hypot(h, r1 - r0); }
const total = (k) => cls[k][0] + cls[k][1];
const out = {
  N, contributors: ids.filter((v) => v > 0.5).length, tall: TALL,
  classes: Object.fromEntries(Object.entries(cls).map(([k, [a, b]]) => [k, { contributors: a, others: b, shareOfAll: +((a + b) / N).toFixed(3) }])),
  byHeight: bands.map((b, i) => ({ height: `${i * 10}-${i * 10 + 10}%`, dots: b.all, contributors: b.contrib, dotsPerUnitArea: +(b.all / b.surfaceArea).toFixed(0), contributorsPerUnitArea: +(b.contrib / b.surfaceArea).toFixed(0) })),
};
writeFileSync(output, JSON.stringify({ ...out, dots }));
console.error("wrote", output);
console.log(JSON.stringify(out, null, 1));
