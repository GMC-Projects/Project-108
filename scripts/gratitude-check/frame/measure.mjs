// Frame time, draw calls, triangles, points, bytes and first scene frame at Audit A's
// 12 points. Works on dev and production alike: counts draws by wrapping WebGL2's draw
// functions and times frames by wrapping requestAnimationFrame (no __gr* hooks needed).
// Use the production build for timings.
//
//   node scripts/gratitude-check/frame/measure.mjs --url http://localhost:3005/gratitude [--device "iPhone 15"] [--out DIR]
//
// Options: --tag (default "desktop" or the device), --settle 3000 and --sample 3000 (ms at
// each point), --points open:0.5,... (default the 12), --label. Writes <tag>.json and
// <tag>-<chapter>-<p>.jpg. Method as Audit A §6: cold cache, points in order (the quality
// governor carries over), small mouse moves so the page's rest mode never starts.
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, pointList, GPU, slug, needMainsPower, arrived, waveMarks } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const power = needMainsPower(opts);
const tag = opts.tag ?? (opts.device ? slug(opts.device) : "desktop");
const out = outDir(opts, "measure");
const SETTLE = Number(opts.settle ?? 3000);
const SAMPLE = Number(opts.sample ?? 3000);
const POINTS = pointList(opts.points);

const browser = await chromium.launch({ args: GPU });
const ctxOpts = opts.device
  ? { ...devices[opts.device] }
  : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete ctxOpts.defaultBrowserType;
const context = await browser.newContext(ctxOpts);
const page = await context.newPage();

const consoleMsgs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") consoleMsgs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => consoleMsgs.push(`[pageerror] ${e.message}`));

// Bytes over the wire, by type.
const cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
const reqs = new Map();
const bytes = { total: 0, byType: {}, files: [] };
cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, type: e.type, mime: e.response.mimeType }));
cdp.on("Network.loadingFinished", (e) => {
  const r = reqs.get(e.requestId);
  if (!r) return;
  bytes.total += e.encodedDataLength;
  bytes.byType[r.type] = (bytes.byType[r.type] ?? 0) + e.encodedDataLength;
  bytes.files.push({ url: r.url.replace(/^https?:\/\/[^/]+/, ""), type: r.type, bytes: e.encodedDataLength, t: performance.now() });
});

await page.addInitScript(() => {
  const st = { calls: 0, tris: 0, points: 0, frames: [], firstDrawAt: -1, firstFrameAt: -1 };
  window.__audit = st;
  const P = WebGL2RenderingContext.prototype;
  const prim = (mode, count, inst = 1) => {
    st.calls++;
    if (st.firstDrawAt < 0) st.firstDrawAt = performance.now();
    if (mode === 4) st.tris += (count / 3) * inst;
    else if (mode === 5 || mode === 6) st.tris += Math.max(0, count - 2) * inst;
    else if (mode === 0) st.points += count * inst;
  };
  const wrap = (name, fn) => { const o = P[name]; P[name] = function (...a) { fn(a); return o.apply(this, a); }; };
  wrap("drawArrays", (a) => prim(a[0], a[2]));
  wrap("drawElements", (a) => prim(a[0], a[1]));
  wrap("drawRangeElements", (a) => prim(a[0], a[3]));
  wrap("drawArraysInstanced", (a) => prim(a[0], a[2], a[3]));
  wrap("drawElementsInstanced", (a) => prim(a[0], a[1], a[4]));
  // Group rAF callbacks by frame timestamp; per frame: interval, JS time, calls, tris.
  const raf = window.requestAnimationFrame.bind(window);
  let curTs = -1, js = 0, c0 = 0, t0 = 0, p0 = 0, lastTs = -1;
  const close = () => {
    if (curTs < 0) return;
    const calls = st.calls - c0;
    st.frames.push({ ts: curTs, dt: lastTs < 0 ? 0 : curTs - lastTs, js, calls, tris: st.tris - t0, points: st.points - p0 });
    if (calls > 0 && st.firstFrameAt < 0) st.firstFrameAt = performance.now();
    lastTs = curTs;
  };
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (ts !== curTs) { close(); curTs = ts; js = 0; c0 = st.calls; t0 = st.tris; p0 = st.points; }
    const s = performance.now();
    try { cb(ts); } finally { js += performance.now() - s; }
  });
});

const tStart = Date.now();
await page.goto(url, { waitUntil: "load" });
// Wait for the first frame that draws.
await page.waitForFunction(() => window.__audit.firstFrameAt > 0, null, { timeout: 180000 });
const startup = await page.evaluate(() => ({
  firstDrawMs: Math.round(window.__audit.firstDrawAt),
  firstSceneFrameMs: Math.round(window.__audit.firstFrameAt),
  fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1),
  dpr: devicePixelRatio, w: innerWidth, h: innerHeight,
}));
const bytesAtFirstFrame = bytes.total;
await arrived(page); // (step 5a-2: the 12 points are measured once every wave is in)
await page.waitForTimeout(4000);
const waves = await waveMarks(page);
// (Bytes per wave, by the files each names; the rest came before the first frame, but for
// what the page itself fetches later.)
const waveBytes = Object.fromEntries(Object.entries(waves).filter(([, w]) => w?.list).map(([id, w]) => [id, bytes.files.filter((f) => new Set(w.list).size && w.list.some((n) => f.url.split("?")[0].endsWith(`/${n.replace("../assets/", "")}`))).reduce((a, f) => a + f.bytes, 0)]));

const stats = (arr) => {
  if (!arr.length) return { avg: null, p95: null };
  const s = [...arr].sort((a, b) => a - b);
  return { avg: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2), p95: +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(2) };
};

const results = [];
for (const [ch, at] of POINTS) {
  const y = await page.evaluate(([c, p]) => {
    const el = document.querySelector(`[data-ch="${c}"]`);
    return Math.round(el.offsetTop + (el.offsetHeight - innerHeight) * p);
  }, [ch, at]);
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  await page.mouse.move(5, 5); // keep the page out of its resting rate
  await page.waitForTimeout(SETTLE);
  const from = await page.evaluate(() => window.__audit.frames.length);
  // Small mouse moves during sampling so the rest mode never kicks in.
  for (let t = 0; t < SAMPLE; t += 500) { await page.mouse.move(5 + (t % 7), 5); await page.waitForTimeout(500); }
  const r = await page.evaluate((f) => {
    const fr = window.__audit.frames.slice(f).filter((x) => x.dt > 0 && x.calls > 0);
    const cv = document.querySelector("canvas.gr-stage");
    return {
      frames: fr,
      canvasW: cv?.width, cssW: innerWidth,
      grQuality: window.__grQuality ?? (typeof window.__grFrame === "function" ? 1 : null),
      grInfo: window.__grInfo ?? null,
      scrollY: Math.round(scrollY),
    };
  }, from);
  const fr = r.frames;
  const row = {
    point: `${ch}:${at}`, y, scrollY: r.scrollY, n: fr.length,
    frame: stats(fr.map((x) => x.dt)), js: stats(fr.map((x) => x.js)),
    calls: Math.round(stats(fr.map((x) => x.calls)).avg ?? 0),
    tris: Math.round(stats(fr.map((x) => x.tris)).avg ?? 0),
    points: Math.round(stats(fr.map((x) => x.points)).avg ?? 0),
    pixelRatio: r.canvasW && r.cssW ? +(r.canvasW / r.cssW).toFixed(3) : null,
    canvas: r.canvasW,
    grQuality: r.grQuality, grInfo: r.grInfo,
  };
  results.push(row);
  await page.screenshot({ path: join(out, `${tag}-${ch}-${at}.jpg`), type: "jpeg", quality: 70 });
  console.log(JSON.stringify({ point: row.point, n: row.n, frame: row.frame, js: row.js, calls: row.calls, tris: row.tris, pr: row.pixelRatio, q: row.grQuality }));
}

const summary = {
  tag, url, when: new Date().toISOString(), power, device: opts.device ?? "desktop 1440x900 @2",
  startup: { ...startup, bytesAtFirstFrame }, waves, waveBytes,
  bytes: { total: bytes.total, byType: bytes.byType, files: bytes.files.sort((a, b) => b.bytes - a.bytes) },
  results, console: consoleMsgs, wallSeconds: Math.round((Date.now() - tStart) / 1000),
};
writeFileSync(join(out, `${tag}.json`), JSON.stringify(summary, null, 2));
console.log(`first scene frame after ${(bytesAtFirstFrame / 1e6).toFixed(2)} of ${(bytes.total / 1e6).toFixed(2)} MB (${((100 * bytesAtFirstFrame) / bytes.total).toFixed(2)}%); waves ${JSON.stringify(waveBytes)}`);
console.log("startup", JSON.stringify(startup), "bytes", bytes.total, JSON.stringify(bytes.byType));
console.log("console", consoleMsgs.length, "wrote", join(out, `${tag}.json`));
await browser.close();
