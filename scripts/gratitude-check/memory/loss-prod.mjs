// WebGL context loss on a production build (real clock): does the frame loop pause while the context is
// lost, does the page still scroll, what shows, and does the scene come back where it was.
// rAF callbacks and draws counted over 2 s windows.
//   node scripts/gratitude-check/memory/loss-prod.mjs --url http://localhost:3005/gratitude [--out DIR] [--reduce 1]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const out = outDir(opts, "loss-prod");
const reduce = opts.reduce === "1";
const tag = reduce ? "reduced" : "motion";
const browser = await chromium.launch({ args: GPU });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: reduce ? "reduce" : "no-preference" });
const page = await context.newPage();
const logs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.addInitScript(() => {
  try { localStorage.setItem("p108_cookie_consent", "denied"); } catch {}
  window.__n = { draws: 0, rafs: 0, lost: 0, restored: 0 };
  const P = WebGL2RenderingContext.prototype;
  for (const n of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    const o = P[n];
    P[n] = function (...a) { window.__n.draws++; return o.apply(this, a); };
  }
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__n.rafs++; cb(t); });
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) {
    const c = gc.apply(this, a);
    if (c && a[0] === "webgl2" && this.classList.contains("gr-stage") && !window.__gl) {
      window.__gl = c;
      this.addEventListener("webglcontextlost", () => window.__n.lost++);
      this.addEventListener("webglcontextrestored", () => window.__n.restored++);
    }
    return c;
  };
});
await page.goto(url);
await page.waitForFunction(() => window.__n.draws > 2000, null, { timeout: 180000, polling: 200 });
await page.waitForTimeout(3000);
const yOf = (c, at) => page.evaluate(([c, at]) => { const e = document.querySelector(`[data-ch="${c}"]`); return Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * at); }, [c, at]);
const go = async (c, at) => { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(c, at)); };
const count = async (ms) => {
  const a = await page.evaluate(() => ({ ...window.__n }));
  await page.waitForTimeout(ms);
  const b = await page.evaluate(() => ({ ...window.__n }));
  return { rafs: b.rafs - a.rafs, draws: b.draws - a.draws };
};
const R = { url, reduce, points: [] };
for (const [ch, p] of [["raise", 0.5], ["explore", 0.5]]) {
  await go(ch, p);
  await page.mouse.move(700, 450);
  await page.waitForTimeout(4000);
  const y0 = await page.evaluate(() => Math.round(scrollY));
  const base = `${tag}-${ch}-${p}`;
  await page.screenshot({ path: join(out, `${base}-0-before.jpg`), quality: 85 });
  const running = await count(2000);
  await page.evaluate(() => (window.__ext = window.__gl.getExtension("WEBGL_lose_context")).loseContext());
  await page.waitForTimeout(1500);
  const lostIdle = await count(2000);
  await page.screenshot({ path: join(out, `${base}-1-lost.jpg`), quality: 85 });
  // A turn of the wheel while lost: does the page still scroll? (Lenis on desktop.)
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(1500);
  const yWheel = await page.evaluate(() => Math.round(scrollY));
  const lostClass = await page.evaluate(() => document.querySelector(".gr-story").classList.contains("gr-lost"));
  await page.waitForTimeout(1500);
  const lostAfterWheel = await count(2000);
  // Back to the place, then restored.
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y0);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__ext.restoreContext());
  await page.waitForTimeout(3000);
  const back = await count(2000);
  const yBack = await page.evaluate(() => Math.round(scrollY));
  await page.screenshot({ path: join(out, `${base}-2-restored.jpg`), quality: 85 });
  const state = await page.evaluate(() => ({ lost: window.__gl.isContextLost(), lostClass: document.querySelector(".gr-story").classList.contains("gr-lost"), events: { lost: window.__n.lost, restored: window.__n.restored } }));
  R.points.push({ point: `${ch}:${p}`, y0, running, lostIdle, yWheel, scrolledWhileLost: yWheel !== y0, lostClass, lostAfterWheel, back, yBack, ...state });
  console.log(JSON.stringify(R.points.at(-1)));
}
R.console = logs;
writeFileSync(join(out, `loss-prod-${tag}.json`), JSON.stringify(R, null, 1));
console.log("console:", JSON.stringify(logs));
await browser.close();
