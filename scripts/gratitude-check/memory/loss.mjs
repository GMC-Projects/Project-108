// WebGL context loss and restore (dev, deterministic as stills/fixed.mjs): at each point, a still; then the
// context lost (WEBGL_lose_context), frames asked for while lost (draws counted), a still of
// the lost state; then restored, one frame at the same place and time, and a still to compare
// with the first. Frames are drawn with __grFrame; the first still's last frame and every
// frame after it use dt 0, so the page's time is the same in both stills.
//   node scripts/gratitude-check/memory/loss.mjs --url http://localhost:3006/gratitude [--out DIR] [--reduce 1] [--device "iPhone 15"]
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU, slug, noLoader } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const out = outDir(opts, "loss");
const reduce = opts.reduce === "1";
const tag = (opts.device ? slug(opts.device) : "desktop") + (reduce ? "-reduced" : "") + (opts.tag ? `-${opts.tag}` : "");
const browser = await chromium.launch({ args: GPU });
const ctxOpts = opts.device ? { ...devices[opts.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete ctxOpts.defaultBrowserType;
const context = await browser.newContext({ ...ctxOpts, reducedMotion: reduce ? "reduce" : "no-preference" });
const page = await context.newPage();
const logs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.addInitScript(() => {
  let s = 0x9e3779b9;
  Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  try { localStorage.setItem("p108_cookie_consent", "denied"); } catch {}
  window.__draws = 0;
  window.__ev = { lost: 0, restored: 0 };
  const P = WebGL2RenderingContext.prototype;
  for (const n of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    const o = P[n];
    P[n] = function (...a) { window.__draws++; return o.apply(this, a); };
  }
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) {
    const c = gc.apply(this, a);
    if (c && a[0] === "webgl2" && this.classList.contains("gr-stage") && !window.__gl) {
      window.__gl = c;
      this.addEventListener("webglcontextlost", () => window.__ev.lost++);
      this.addEventListener("webglcontextrestored", () => window.__ev.restored++);
    }
    return c;
  };
});
await page.clock.install({ time: new Date("2026-11-01T03:00:00Z") });
await page.clock.pauseAt(new Date("2026-11-01T03:00:01Z"));
await page.goto(url);
await noLoader(page);
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 60000, polling: 200 });
await page.waitForTimeout(12000);
await page.evaluate(() => window.__grAll?.()); // (every streamed part in, step 5a-2)
const frames = (y, n, dt) => page.evaluate(([y, n, dt]) => {
  const hide = () => {
    if (window.__grLeavesHidden) return;
    const sc = window.__grScene?.scene;
    if (!sc) return;
    sc.traverse((o) => { if (o.isInstancedMesh && o.geometry?.type === "ShapeGeometry") o.material.visible = false; });
    window.__grLeavesHidden = true;
  };
  for (let i = 0; i < n; i++) { window.__grFrame(y, dt); hide(); }
}, [y, n, dt]);
const R = { url, reduce, device: opts.device ?? "desktop", points: [] };
// (--points raise:0.5,explore:0.5 by default. Two points in one page: the second loss comes
// within 30 s of the first restore, so it tests the page's give-up rule, not a restore.)
const PTS = (opts.points ?? "raise:0.5,explore:0.5").split(",").map((x) => { const [c, v] = x.split(":"); return [c, +v]; });
for (const [ch, p] of PTS) {
  const y = await page.evaluate(([c, at]) => { const e = document.querySelector(`[data-ch="${c}"]`); return e.offsetTop + (e.offsetHeight - innerHeight) * at; }, [ch, p]);
  await frames(y, 90, 1 / 24);
  await frames(y, 1, 0);
  const base = `${tag}-${ch}-${p}`;
  await page.screenshot({ path: join(out, `${base}-0-before.png`) });
  const d0 = await page.evaluate(() => window.__draws);
  logs.push(`-- ${ch} lose`);
  await page.evaluate(() => (window.__ext = window.__gl.getExtension("WEBGL_lose_context")).loseContext());
  await page.waitForFunction((n) => window.__ev.lost > n, R.points.length, { polling: 50, timeout: 10000 });
  await page.waitForTimeout(300);
  await frames(y, 10, 0);
  const lostState = await page.evaluate(() => ({
    draws: window.__draws, lostClass: document.querySelector(".gr-story").classList.contains("gr-lost"),
    canvasVisibility: getComputedStyle(document.querySelector("canvas.gr-stage")).visibility,
  }));
  await page.screenshot({ path: join(out, `${base}-1-lost.png`) });
  logs.push(`-- ${ch} restore`);
  await page.evaluate(() => window.__ext.restoreContext());
  await page.waitForFunction((n) => window.__ev.restored > n, R.points.length, { polling: 50, timeout: 10000 });
  await page.waitForTimeout(500);
  const d1 = await page.evaluate(() => window.__draws);
  logs.push(`-- ${ch} first frame back`);
  await frames(y, 1, 0);
  const after = await page.evaluate(() => ({ draws: window.__draws, lostClass: document.querySelector(".gr-story").classList.contains("gr-lost"), lost: window.__gl.isContextLost() }));
  await page.screenshot({ path: join(out, `${base}-2-restored.png`) });
  R.points.push({ point: `${ch}:${p}`, drawsWhileLost: lostState.draws - d0, lostClass: lostState.lostClass, canvasVisibility: lostState.canvasVisibility, drawsFirstFrameBack: after.draws - d1, lostClassAfter: after.lostClass, lostAfter: after.lost });
  console.log(JSON.stringify(R.points.at(-1)));
}
R.console = logs;
writeFileSync(join(out, `loss-${tag}.json`), JSON.stringify(R, null, 1));
console.log("console:", JSON.stringify(logs));
await browser.close();
