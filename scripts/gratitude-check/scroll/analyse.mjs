// Pace analysis (Audit B): apparent speed by screen, dead stretches, rushes, kinks,
// lag; writes an SVG chart and a JSON summary beside the input.
//   node --experimental-strip-types scripts/gratitude-check/scroll/analyse.mjs DIR/pace-wheel.json
//   -> DIR/pace-wheel-summary.json, DIR/pace-wheel-speed.svg (wheel or pad runs);
//      DIR/pace-step-summary.json (step runs: scroll and camera 10/50/90/99% times)
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { motion, angle } from "./lib.mjs";

const input = process.argv[2];
if (!input) { console.error("Pass the pace JSON, e.g. DIR/pace-wheel.json"); process.exit(2); }
const here = dirname(input);
const tag = basename(input, ".json");
const data = JSON.parse(readFileSync(input, "utf8"));
const { geo } = data;
const vh = geo.vh;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const chOf = (y) => { let n = geo.chapters[0][0]; for (const [c, top] of geo.chapters) if (y >= top) n = c; return n; };

const out = { tag };
if (data.runs.full) {
  const r = data.runs.full;
  const m = motion(r.log);
  // Speeds over ~100 ms windows: the sampler and the scene's own frame can drift a frame
  // apart, which doubles one frame's step and zeroes the next (an artefact, not motion).
  const win = (i, n = 6) => { const w = m.slice(Math.max(0, i - n + 1), i + 1); return w.reduce((a, x) => a + x.deg, 0) / w.reduce((a, x) => a + x.dt, 0); };
  m.forEach((f, i) => (f.wspeed = win(i)));
  // Time from first input
  const tIn0 = r.inputs[0]?.t ?? m[0].t;
  const tInEnd = r.inputs[r.inputs.length - 1]?.t ?? m[m.length - 1].t;
  // Bin by screen (scrollY / vh), halves of a screen.
  const BIN = 0.5;
  const bins = new Map();
  for (const f of m) {
    if (f.t > tInEnd) continue;
    const b = Math.floor(f.y / vh / BIN) * BIN;
    if (!bins.has(b)) bins.set(b, { deg: 0, sec: 0, scroll: 0, maxSpeed: 0, frames: 0 });
    const e = bins.get(b);
    e.deg += f.deg; e.sec += f.dt; e.frames++;
    e.maxSpeed = Math.max(e.maxSpeed, f.wspeed);
  }
  // scroll pace per bin
  const rows = [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([b, e]) => ({
    screen: b, chapter: chOf(b * vh), degPerSec: +(e.deg / e.sec).toFixed(1), degPerScreen: +(e.deg / BIN).toFixed(1), seconds: +e.sec.toFixed(2), maxSpeed: +e.maxSpeed.toFixed(0),
  }));
  const med = median(rows.map((r) => r.degPerScreen));
  for (const row of rows) row.flag = row.degPerScreen < med * 0.25 ? "dead" : row.degPerScreen > med * 2.5 ? "rush" : "";
  out.medianDegPerScreen = +med.toFixed(1);
  out.rows = rows;
  // Kinks: within 3 frames the view's speed changes by more than half and by > 15 deg/s,
  // or the camera's direction of travel turns by > 25 deg while moving.
  const kinks = [];
  const sm = m.map((f) => f.wspeed);
  for (let i = 12; i < m.length; i++) {
    if (m[i].t > tInEnd + 3000) break;
    const a = sm[i - 6], b = sm[i];
    const dv = Math.abs(b - a);
    if (dv > 15 && dv > 0.5 * Math.max(a, b)) kinks.push({ screen: +(m[i].y / vh).toFixed(2), chapter: chOf(m[i].y), kind: "speed", from: +a.toFixed(0), to: +b.toFixed(0) });
    const v0 = m[i - 6].vel, v1 = m[i].vel;
    const s0 = Math.hypot(...v0), s1 = Math.hypot(...v1);
    if (s0 > 1e-3 && s1 > 1e-3 && m[i].wspeed > 5 && m[i - 6].wspeed > 5) {
      const turn = (angle(v0, v1) * 180) / Math.PI;
      if (turn > 25) kinks.push({ screen: +(m[i].y / vh).toFixed(2), chapter: chOf(m[i].y), kind: "direction", deg: +turn.toFixed(0) });
    }
    // Single-frame view jumps
    if (m[i].deg > 4 && m[i].deg > 3 * (m[i - 1].deg + m[i + 1]?.deg || 0)) kinks.push({ screen: +(m[i].y / vh).toFixed(2), chapter: chOf(m[i].y), kind: "jump", degInFrame: +m[i].deg.toFixed(1) });
  }
  // Merge kinks within 0.15 screen of each other of the same kind
  const merged = [];
  for (const k of kinks) {
    const last = merged.findLast?.((x) => x.kind === k.kind);
    if (last && Math.abs(last.screen - k.screen) < 0.15) { last.count = (last.count ?? 1) + 1; continue; }
    merged.push(k);
  }
  out.kinks = merged;
  // Lag at the end of the input: how long the camera keeps moving after the last wheel,
  // and the scroll's own run-on (Lenis).
  const after = m.filter((f) => f.t > tInEnd);
  const yEnd = r.log.find((x) => x[0] >= tInEnd)?.[1];
  const yFinal = r.log[r.log.length - 1][1];
  const moving = after.filter((f) => f.wspeed > 1);
  out.end = {
    scrollRunOnPx: yEnd != null ? +(yFinal - yEnd).toFixed(0) : null,
    cameraMovesForMs: moving.length ? +(moving[moving.length - 1].t - tInEnd).toFixed(0) : 0,
  };
  // frame stats
  const dts = m.filter((f) => f.t < tInEnd).map((f) => f.dt * 1000);
  out.frames = { n: dts.length, medianMs: +median(dts).toFixed(1) };
  out.seconds = +((tInEnd - tIn0) / 1000).toFixed(1);
  out.pxPerSec = +((r.log.find((x) => x[0] >= tInEnd)?.[1] - r.log[0][1]) / ((tInEnd - tIn0) / 1000)).toFixed(0);
  // first half vs second half of the story, by screens
  const total = rows.reduce((a, r) => a + r.degPerScreen * BIN, 0);
  const half = rows[rows.length - 1].screen / 2;
  const first = rows.filter((r) => r.screen < half).reduce((a, r) => a + r.degPerScreen * BIN, 0);
  out.halves = { screens: +(half * 2).toFixed(1), firstHalfDeg: +first.toFixed(0), secondHalfDeg: +(total - first).toFixed(0) };
  // per chapter
  const perCh = {};
  for (const row of rows) { const c = (perCh[row.chapter] ??= { screens: 0, deg: 0 }); c.screens += BIN; c.deg += row.degPerScreen * BIN; }
  for (const c of Object.values(perCh)) c.degPerScreen = +(c.deg / c.screens).toFixed(1);
  out.perChapter = perCh;
  // SVG chart
  const W = 1100, H = 360, L = 50, B = 60, T = 20, R = 20;
  const maxS = rows[rows.length - 1].screen + BIN;
  const maxV = Math.max(...rows.map((r) => r.degPerScreen)) * 1.05;
  const x = (s) => L + ((W - L - R) * s) / maxS;
  const yv = (v) => H - B - ((H - B - T) * v) / maxV;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Helvetica,Arial" font-size="11"><rect width="${W}" height="${H}" fill="#FAF6ED"/>`;
  for (const [c, top, h] of geo.chapters) {
    svg += `<line x1="${x(top / vh)}" y1="${T}" x2="${x(top / vh)}" y2="${H - B}" stroke="#2D1419" stroke-opacity="0.25"/><text x="${x(top / vh) + 3}" y="${H - B + 28}" fill="#2D1419">${c}</text>`;
  }
  for (const row of rows) {
    const col = row.flag === "dead" ? "#9AA0A6" : row.flag === "rush" ? "#4A1A2C" : "#C8A663";
    svg += `<rect x="${x(row.screen) + 0.5}" y="${yv(row.degPerScreen)}" width="${x(BIN) - x(0) - 1}" height="${H - B - yv(row.degPerScreen)}" fill="${col}"/>`;
  }
  for (let s = 0; s <= maxS; s += 5) svg += `<text x="${x(s)}" y="${H - B + 14}" text-anchor="middle" fill="#2D1419">${s}</text>`;
  for (let v = 0; v <= maxV; v += Math.ceil(maxV / 6 / 10) * 10) svg += `<text x="${L - 6}" y="${yv(v) + 4}" text-anchor="end" fill="#2D1419">${v}</text><line x1="${L}" x2="${W - R}" y1="${yv(v)}" y2="${yv(v)}" stroke="#2D1419" stroke-opacity="0.08"/>`;
  svg += `<text x="${L}" y="${H - 8}" fill="#2D1419">Scroll position (screens). Bar: view change per screen of scroll (degrees). Gold normal, grey dead (&lt; 1/4 median), maroon rush (&gt; 2.5x median). ${tag}</text></svg>`;
  writeFileSync(join(here, `${tag}-speed.svg`), svg);
}

if (data.mode === "step") {
  out.steps = {};
  for (const [k, r] of Object.entries(data.runs)) {
    const m = motion(r.log);
    const t0 = r.inputs[0]?.t;
    const tEnd = r.inputs[r.inputs.length - 1]?.t;
    const y0 = r.log[0][1], y1 = r.log[r.log.length - 1][1];
    const at = (frac) => r.log.find((x) => Math.abs(x[1] - y0) >= frac * Math.abs(y1 - y0))?.[0];
    let cum = 0;
    const cums = m.map((f) => (cum += f.deg));
    const total = cum;
    const camAt = (frac) => m[cums.findIndex((c) => c >= frac * total)]?.t;
    // Overshoot: distance from the final eye, does it pass it and come back?
    const last = r.log[r.log.length - 1];
    const first = r.log[0];
    const dir = [last[2] - first[2], last[3] - first[3], last[4] - first[4]];
    const L2 = dir[0] ** 2 + dir[1] ** 2 + dir[2] ** 2;
    let maxProj = 0;
    for (const x of r.log) maxProj = Math.max(maxProj, ((x[2] - first[2]) * dir[0] + (x[3] - first[3]) * dir[1] + (x[4] - first[4]) * dir[2]) / (L2 || 1));
    const rel = (t) => (t != null && t0 != null ? Math.round(t - t0) : null);
    out.steps[k] = {
      scrollPx: Math.round(y1 - y0), viewDeg: +total.toFixed(1),
      scroll50: rel(at(0.5)), scroll90: rel(at(0.9)), scroll99: rel(at(0.99)),
      cam10: rel(camAt(0.1)), cam50: rel(camAt(0.5)), cam90: rel(camAt(0.9)), cam99: rel(camAt(0.99)),
      inputLastMs: rel(tEnd), overshootPct: +(Math.max(0, maxProj - 1) * 100).toFixed(1),
    };
  }
}
writeFileSync(join(here, `${tag}-summary.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1).slice(0, 6000));
