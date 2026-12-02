// The lights' paths as CROWD_VERT computes them (Audit E; chortenScene.ts 2047-2121),
// replayed in JS from the uniforms and attributes e-dump.mjs read from the dev page.
// The scroll -> gather/descend chain is GratitudeStory.tsx 47-90, 229, 286-287, pure
// (no easing), so this is the path as a function of scroll, as the plan wants it.
// The constants below (GATHER, RETIME, SCREENS, JOINF, FL, PAN, the CROWD_VERT maths) are copied
// from today's code: keep them in step with it until step 12 shares one path table.
//   node --experimental-strip-types scripts/gratitude-check/lights/paths.mjs DIR/lights-desktop.json [OUT.json]
//   -> DIR/paths-desktop.json: stops and jumps at each hand-off, mandala forming, coil direction.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
const input = process.argv[2];
if (!input) { console.error("Pass a lights JSON from dump.mjs, e.g. DIR/lights-desktop.json"); process.exit(2); }
const output = process.argv[3] ?? join(dirname(input), basename(input).replace(/^lights/, "paths"));

import { groundAt, bedEdge } from "../../../components/gratitude/valley/site.ts";
const d = JSON.parse(readFileSync(input, "utf8"));
const U = d.uniforms, A = d.attrs, N = d.N;
const v = (a) => ({ x: a[0], y: a[1], z: a[2] });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const len = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const step = (e, x) => (x < e ? 0 : 1);
const mod = (x, y) => x - y * Math.floor(x / y);
// GratitudeStory.tsx
const GATHER = [[0, 0], [0.1, 0.3], [0.3, 0.56], [0.54, 1]];
const RETIME = [[0, 0], [0.16, 0.1], [0.337, 0.3], [0.543, 0.54], [0.552, 0.56], [0.855, 0.758], [1, 1]];
const along = (x, k) => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * ((x - k[i - 1][0]) / (k[i][0] - k[i - 1][0])); return k[k.length - 1][1]; };
const alongSmooth = (x, keys) => {
  const n = keys.length; if (x <= keys[0][0]) return keys[0][1]; if (x >= keys[n - 1][0]) return keys[n - 1][1];
  const slope = (i) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  const tan = (i) => { if (i === 0) return slope(0); if (i === n - 1) return slope(n - 2); const a = slope(i - 1), b = slope(i); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  let i = 0; while (x > keys[i + 1][0]) i++;
  const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tan(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * tan(i + 1);
};
const SCREENS = 16; // raise is 1700vh: 16 screens of scroll
const stateAt = (raw) => { const r = alongSmooth(raw, RETIME); return { gather: along(r, GATHER), descend: clamp((r - 0.56) / 0.44) }; };
const JOINF = 0.18, FL = 0.7, PAN = 0.07;
const MC = v(U.uMandC), MU = v(U.uMandU), MV = v(U.uMandV), MR = U.uMandR, S0 = v(U.uS0), S1 = v(U.uS1), S2 = v(U.uS2), S3 = v(U.uS3), FOOT = v(U.uFoot);
const bez = (k) => { const m = 1 - k; return add(add(mul(S0, m * m * m), mul(S1, 3 * m * m * k)), add(mul(S2, 3 * m * k * k), mul(S3, k * k * k))); };
// one light's place, as CROWD_VERT (time-driven wobble and uSpin's time term left out; rot 0, grow 1)
function place(j, gather, descend, spin = gather * 0.6) {
  const aOrder = A.aOrder[j], aRand = A.aRand[j];
  const aMand = { x: A.aMand[j * 2], y: A.aMand[j * 2 + 1] };
  const pos = { x: A.position[j * 3], y: A.position[j * 3 + 1], z: A.position[j * 3 + 2] };
  const from = { x: A.aScatter[j * 3], y: A.aScatter[j * 3 + 1], z: A.aScatter[j * 3 + 2] };
  const first = 1 - step(0.00001, aOrder);
  const g = gather;
  const st = PAN + 0.06 * (1 - first) + aOrder * 0.3;
  let up = ss(st, st + 0.4, g); up = up + (Math.pow(up, 1.6) - up) * first;
  const rr = clamp(Math.hypot(aMand.x, aMand.y) / 0.9);
  const join = Math.max(first, ss(0.55 + rr * 0.33, 0.67 + rr * 0.33, g));
  const e = ss(aOrder * 0.25, aOrder * 0.25 + 0.75, descend);
  const cs = Math.cos(spin), sn = Math.sin(spin);
  const m2 = { x: cs * aMand.x - sn * aMand.y, y: sn * aMand.x + cs * aMand.y };
  const lm = Math.hypot(m2.x, m2.y);
  const dir2 = lm > 0.0001 ? { x: m2.x / lm, y: m2.y / lm } : { x: 1, y: 0 };
  const wait = 1 - join, ha = -2.4 * wait;
  const hd = { x: Math.cos(ha) * dir2.x - Math.sin(ha) * dir2.y, y: Math.sin(ha) * dir2.x + Math.cos(ha) * dir2.y };
  const hl = lm + (1 + 0.25 * aRand - lm) * wait;
  const H = add(MC, mul(add(mul(MU, hd.x * hl), mul(MV, hd.y * hl)), MR));
  const t = add(pos, FOOT);
  const rt = { x: t.x - FOOT.x, y: t.z - FOOT.z };
  const r3 = { x: S3.x - FOOT.x, y: S3.z - FOOT.z };
  const th0 = Math.atan2(r3.y, r3.x) + (aRand - 0.5) * 1.0, r0 = Math.hypot(r3.x, r3.y), h0 = S3.y;
  const th1 = Math.atan2(rt.y, rt.x);
  const dth = -(mod(th0 - th1, 6.2831853) + 6.2831853 * Math.floor(aRand * 1.999));
  let p, part;
  if (e <= 0) {
    part = up <= 0 ? "held" : up < 1 ? "rise" : join < 1 ? "halo" : "mandala";
    const m = 1 - up;
    const a1 = add(from, { x: 0, y: 6 + aRand * 4, z: 0 });
    const a2 = sub(sub(H, mul(sub(H, MC), 0.3)), { x: 0, y: 3, z: 0 });
    p = add(add(mul(from, m * m * m), mul(a1, 3 * m * m * up)), add(mul(a2, 3 * m * up * up), mul(H, up * up * up)));
  } else if (e < JOINF) {
    part = "drawn-in";
    const q = ss(0, 1, e / JOINF), a = 2.4 * q;
    const d2 = { x: (Math.cos(a) * m2.x - Math.sin(a) * m2.y) * (1 - q), y: (Math.sin(a) * m2.x + Math.cos(a) * m2.y) * (1 - q) };
    p = add(MC, mul(add(mul(MU, d2.x), mul(MV, d2.y)), MR));
  } else if (e < FL) {
    part = "river";
    const k = (e - JOINF) / (FL - JOINF), m = 1 - k;
    const c = bez(k);
    const T = norm(add(add(mul(sub(S1, S0), 3 * m * m), mul(sub(S2, S1), 6 * m * k)), mul(sub(S3, S2), 3 * k * k)));
    const Nn = norm(add(cross(T, { x: 0, y: 1, z: 0 }), { x: 1e-4, y: 1e-4, z: 1e-4 }));
    const B = cross(Nn, T);
    const strand = step(0.5, (aRand * 5.3) % 1);
    const phi = k * 18 + strand * Math.PI + (((aRand * 11.1) % 1) - 0.5) * 0.7;
    const rad = (1.8 + (0.6 - 1.8) * k) * (0.8 + 0.4 * ((aRand * 17.3) % 1)) * (1 - ss(0.85, 1, k)) * ss(0, 0.08, k);
    p = add(c, add(mul(Nn, Math.cos(phi) * rad), mul(B, Math.sin(phi) * rad)));
  } else {
    part = e >= 1 ? "placed" : "coil";
    const k = (e - FL) / (1 - FL), f = 1 - (1 - k) * (1 - k);
    const th = th0 + dth * f;
    const rr2 = r0 + (Math.hypot(rt.x, rt.y) - r0) * ss(0, 0.35, f);
    p = { x: FOOT.x + Math.cos(th) * rr2, y: h0 + (t.y - h0) * f, z: FOOT.z + Math.sin(th) * rr2 };
  }
  return { p, part, e, up, join };
}
// Sample every light along the whole raise at fine steps of scroll.
const STEPS = 3200; // 0.005 screens each
const dS = SCREENS / STEPS;
const parts = ["held", "rise", "halo", "mandala", "drawn-in", "river", "coil", "placed"];
const stats = { stopsAtHandoff: {}, jumps: {}, speedAtHandoff: {} };
const handoff = (a, b) => `${a}>${b}`;
let firstTrack = [], sampleTracks = {};
const samples = [A.aOrder.indexOf(0)];
const byOrder = [...Array(N).keys()].sort((a, b) => A.aOrder[a] - A.aOrder[b]);
for (const q of [0.25, 0.5, 0.75, 0.999]) samples.push(byOrder[Math.floor(q * (N - 1))]);
const perLight = [];
const landAt = new Float32Array(N), leaveAt = new Float32Array(N), coilDir = [];
for (let j = 0; j < N; j++) {
  let prev = null, prevPart = null, track = [], speeds = [];
  let landed = -1, left = -1, dthSum = 0, prevTh = null;
  const segs = [];
  for (let i = 0; i <= STEPS; i++) {
    const s = stateAt(i / STEPS);
    const r = place(j, s.gather, s.descend);
    if (prev) {
      const sp = len(sub(r.p, prev.p)) / dS; // units per screen
      speeds.push(sp);
      if (r.part !== prevPart) segs.push({ i, from: prevPart, to: r.part, speedBefore: speeds[speeds.length - 2] ?? sp, speedAfter: sp, jump: len(sub(r.p, prev.p)) });
    }
    if (landed < 0 && r.part === "mandala") landed = i * dS;
    if (left < 0 && r.e > 0) left = i * dS;
    if (r.part === "coil") { const th = Math.atan2(r.p.z - FOOT.z, r.p.x - FOOT.x); if (prevTh !== null) { let dd = th - prevTh; dd = mod(dd + Math.PI, 2 * Math.PI) - Math.PI; dthSum += dd; } prevTh = th; }
    if (samples.includes(j) && i % 4 === 0) track.push({ S: +(i * dS).toFixed(3), part: r.part, x: +r.p.x.toFixed(3), y: +r.p.y.toFixed(3), z: +r.p.z.toFixed(3), speed: speeds.length ? +speeds[speeds.length - 1].toFixed(3) : 0 });
    prev = r; prevPart = r.part;
  }
  landAt[j] = landed; leaveAt[j] = left; coilDir.push(dthSum);
  // hand-off speed: median speed in the 0.1 screen either side of each change of part
  for (const sg of segs) {
    const w = Math.round(0.1 / dS);
    const before = speeds.slice(Math.max(0, sg.i - 1 - w), sg.i - 1), after = speeds.slice(sg.i, sg.i + w);
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
    const minNear = Math.min(...speeds.slice(Math.max(0, sg.i - 1 - w), sg.i + w));
    const key = handoff(sg.from, sg.to);
    (stats.speedAtHandoff[key] ??= []).push({ before: med(before), after: med(after), minNear, jump: sg.jump });
  }
  if (samples.includes(j)) sampleTracks[j] = track;
}
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(p * (b.length - 1))]; };
const summary = {};
for (const [k, list] of Object.entries(stats.speedAtHandoff)) {
  summary[k] = {
    lights: list.length,
    medianSpeedBefore: +q(list.map((x) => x.before), 0.5).toFixed(3),
    medianSpeedAfter: +q(list.map((x) => x.after), 0.5).toFixed(3),
    medianMinSpeedNear: +q(list.map((x) => x.minNear), 0.5).toFixed(4),
    medianJumpAtStep: +q(list.map((x) => x.jump), 0.5).toFixed(4),
    p95JumpAtStep: +q(list.map((x) => x.jump), 0.95).toFixed(4),
  };
}
// mandala forming: when each light lands (screens into raise) by its radius in the mandala
const rad = (j) => Math.hypot(A.aMand[j * 2], A.aMand[j * 2 + 1]);
const bands = [[0, 0.105, "centre wheel"], [0.105, 0.315, "inner circles"], [0.315, 0.665, "palace and gates"], [0.665, 1.01, "outer ring"]];
const forming = bands.map(([lo, hi, name]) => { const js = [...Array(N).keys()].filter((j) => rad(j) >= lo && rad(j) < hi && landAt[j] >= 0); const la = js.map((j) => landAt[j]); const lv = js.map((j) => leaveAt[j]); return { band: name, lights: js.length, firstLands: +q(la, 0).toFixed(2), halfLanded: +q(la, 0.5).toFixed(2), allLanded: +q(la, 1).toFixed(2), firstLeaves: +q(lv, 0).toFixed(2), allLeft: +q(lv, 1).toFixed(2) }; });
const first = samples[0];
// ribbon over the river: height of the stream's centre above the ground beneath it
const ribbon = []; for (let i = 0; i <= 20; i++) { const k = i / 20, c = bez(k); ribbon.push({ k, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), ground: +groundAt(c.x, c.z).toFixed(2), overBed: c.z < bedEdge(c.x, "west") && c.z > bedEdge(c.x, "east"), width: +(2 * (1.8 + (0.6 - 1.8) * k) * (1 - ss(0.85, 1, k)) * ss(0, 0.08, k)).toFixed(2) }); }
// screens at which the beats happen (pure, no easing)
const beats = []; let lastG = -1;
for (const [name, test] of [["gather leaves 0", (s) => s.gather > 0.07], ["gather 0.5", (s) => s.gather >= 0.5], ["gather 1", (s) => s.gather >= 0.999], ["descend leaves 0", (s) => s.descend > 0], ["descend 0.25", (s) => s.descend >= 0.25], ["descend 0.5", (s) => s.descend >= 0.5], ["descend 0.75", (s) => s.descend >= 0.75], ["descend 1", (s) => s.descend >= 0.999]]) {
  for (let i = 0; i <= STEPS; i++) if (test(stateAt(i / STEPS))) { beats.push({ beat: name, screen: +(i * dS).toFixed(2) }); break; }
}
const cw = coilDir.filter((x) => x > 0).length, acw = coilDir.filter((x) => x < 0).length;
const out = { N, firstJ: first, firstPlaced: { y: A.position[first * 3 + 1], tall: U.uTall, heightShare: +(A.position[first * 3 + 1] / U.uTall).toFixed(3) }, beats, handoffs: summary, forming, coil: { clockwiseFromAbove: cw, anticlockwiseFromAbove: acw, medianTurns: +(q(coilDir.map(Math.abs), 0.5) / (2 * Math.PI)).toFixed(2) }, ribbon, sampleTracks };
writeFileSync(output, JSON.stringify(out, null, 1));
console.error("wrote", output);
console.log(JSON.stringify({ ...out, sampleTracks: undefined, ribbon: ribbon.filter((_, i) => i % 4 === 0) }, null, 1));
