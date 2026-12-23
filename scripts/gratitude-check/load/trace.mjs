// A Chrome trace, the GPU process included, around chosen steps of the stall walk
// (load.mjs --mode stalls), cold (parts/common.mjs coldBrowser). For a long frame with no JS,
// no link and no upload in it: step 5a-1 found two such, both Chrome's own raster of the page's
// HTML and CSS (RendererRasterWorker, Skia on Dawn compiling a Metal pipeline), not WebGL.
// Open the JSON in chrome://tracing or ui.perfetto.dev.
//
//   node scripts/gratitude-check/load/trace.mjs --url http://localhost:3005/gratitude --at many:1 --out DIR/desktop [--device "iPhone 15"]
//   (writes DIR/desktop-many-1.json)
import { writeFileSync } from "node:fs";
import { openPage, goTo, wait, coldBrowser } from "../parts/common.mjs";
import { parseArgs } from "../lib.mjs";
const { opts: o } = parseArgs();
const at = new Set(o.at.split(","));
const own = await coldBrowser();
const { browser, page } = await openPage({ url: null, scale: 2, device: o.device, freeze: false, browser: own });
await page.goto(o.url);
await page.waitForFunction(() => window.__c && window.__c.frames.some((f) => Object.keys(f.parts).length > 3), null, { timeout: 240000 });
for (const c of ["open", "timeline", "close", "raise", "noon", "lights", "explore", "many"]) for (const p of [0, 0.25, 0.5, 0.75, 1]) {
  const m = `${c}:${p}`;
  if (at.has(m)) await browser.startTracing(page, { categories: ["gpu", "gpu.angle", "disabled-by-default-gpu.service", "viz", "toplevel", "devtools.timeline", "disabled-by-default-devtools.timeline", "blink", "cc"] });
  await goTo(page, c, p);
  await wait(1200);
  if (at.has(m)) writeFileSync(`${o.out}-${m.replace(":", "-")}.json`, await browser.stopTracing());
}
await browser.close();
