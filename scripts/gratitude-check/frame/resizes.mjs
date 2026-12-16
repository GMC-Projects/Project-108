// Desktop window resizes at raise 0.5, --runs fresh pages [dev]: the canvas's size after each, the
// longest frame gap, and every console message, with the stack of whoever calls loseContext and
// each context lost. (Chrome words any lost context "loseContext: context lost", asked for or not.)
//   node scripts/gratitude-check/frame/resizes.mjs --url http://localhost:3006/gratitude [--runs 10]
import { chromium } from "playwright";
import { parseArgs, needUrl, GPU } from "../lib.mjs";
const { opts } = parseArgs();
const url = needUrl(opts), n = opts.runs ?? "10";
const b = await chromium.launch({ args: GPU });
for (let i = 0; i < +n; i++) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const log = [];
  page.on("console", (m) => { if (["error", "warning", "log"].includes(m.type())) log.push(m.text().slice(0, 900)); });
  page.on("framenavigated", (f) => log.push("nav " + f.url()));
  await page.addInitScript(() => { localStorage.setItem("p108_cookie_consent", "denied"); window.__gap = 0; let t = 0; const k = (n) => { if (t) window.__gap = Math.max(window.__gap, n - t); t = n; requestAnimationFrame(k); }; requestAnimationFrame(k); addEventListener("webglcontextlost", () => console.log("LOST event"), true);
    const g = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (k) { const e = g.call(this, k); if (k === "WEBGL_lose_context" && e && !e.__w) { e.__w = 1; const l = e.loseContext.bind(e); e.loseContext = () => { console.log("LOSE " + new Error().stack); l(); }; } return e; }; });
  await page.goto(url); await page.waitForFunction(() => !!window.__grScene, null, { timeout: 180000 }); await page.waitForTimeout(4000);
  await page.evaluate(() => { const e = document.querySelector('[data-ch="raise"]'); scrollTo({ top: Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * 0.5), behavior: "instant" }); }); await page.waitForTimeout(3000);
  const r = [];
  await page.evaluate(() => { window.__gap = 0; }); for (const [w, h] of [[1000, 700], [1440, 900], [1440, 860]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(3000); r.push(await page.evaluate(() => { const c = document.querySelector("canvas.gr-stage"); return `${c.width}x${c.height}`; })); } r.push("gap " + Math.round(await page.evaluate(() => window.__gap)) + " ms");
  console.log(i, r.join(" "), JSON.stringify(log)); await ctx.close();
}
await b.close();
