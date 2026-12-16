// The quality controller on the real page: slow the frames on purpose (a busy wait in each
// animation frame), then let them go, and log every change of the canvas's pixel ratio. [prod]
// Also counts window resize events and changes of the canvas's CSS size (a step must be neither),
// and the place in the story. --url with ?quality= pinned must log no change at all.
//   node scripts/gratitude-check/frame/steps.mjs --url http://localhost:3005/gratitude [--device "iPhone 15"] [--slow 35] [--down 25] [--up 110] [--out DIR]
// --slow: ms of busy wait per frame; --down, --up: seconds slowed, then free.
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU, slug, wait, needMainsPower } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const power = needMainsPower(opts);
const out = outDir(opts, "steps");
const tag = opts.tag ?? (opts.device ? slug(opts.device) : "desktop");
const browser = await chromium.launch({ args: GPU });
const o = opts.device ? { ...devices[opts.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete o.defaultBrowserType;
const page = await (await browser.newContext(o)).newPage();
await page.goto(url);
await page.waitForFunction(() => document.querySelector("canvas.gr-stage")?.width > 300, null, { timeout: 120000 });
await wait(8000);
await page.evaluate(() => {
  const e = document.querySelector('[data-ch="raise"]');
  scrollTo({ top: e.offsetTop + (e.offsetHeight - innerHeight) * 0.5, behavior: "instant" });
});
await wait(3000);
await page.evaluate(() => {
  const c = document.querySelector("canvas.gr-stage");
  const st = (window.__steps = { slow: 0, log: [], resizes: 0, css: 0, y: scrollY });
  addEventListener("resize", () => st.resizes++);
  let w = 0, cw = c.clientWidth, ch = c.clientHeight;
  const t0 = performance.now();
  const tick = () => {
    const now = performance.now();
    if (st.slow) while (performance.now() - now < st.slow);
    if (c.width !== w) { w = c.width; st.log.push({ s: +((now - t0) / 1000).toFixed(1), ratio: +(w / c.clientWidth).toFixed(3) }); }
    if (c.clientWidth !== cw || c.clientHeight !== ch) { cw = c.clientWidth; ch = c.clientHeight; st.css++; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const hold = async (secs) => { for (let i = 0; i < secs; i++) { await (opts.device ? page.evaluate(() => dispatchEvent(new Event("pointermove"))) : page.mouse.move(5 + (i % 7), 5)); await wait(1000); } };
await page.evaluate((ms) => { window.__steps.slow = ms; }, Number(opts.slow ?? 35));
await hold(Number(opts.down ?? 25));
await page.evaluate(() => { window.__steps.slow = 0; });
await hold(Number(opts.up ?? 110));
const r = await page.evaluate(() => ({ ...window.__steps, moved: scrollY - window.__steps.y }));
writeFileSync(join(out, `steps-${tag}.json`), JSON.stringify({ url, power, ...r }, null, 1));
console.log(tag, r.log.map((l) => `${l.s}s ${l.ratio}`).join(" -> "), `| resize events ${r.resizes}, CSS size changes ${r.css}, page moved ${r.moved} px`);
await browser.close();
