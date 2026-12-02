// Scroll the whole of /gratitude at a steady pace with real wheel events
// (Playwright mouse.wheel, so Lenis and everything after it run as for a person)
// and log the camera every frame (Audit B). Dev server only (__grScene).
//
//   node --experimental-strip-types scripts/gratitude-check/scroll/pace.mjs --url http://localhost:3006/gratitude --mode wheel|pad|step [--browser webkit] [--out DIR]
//   then: node --experimental-strip-types scripts/gratitude-check/scroll/analyse.mjs DIR/pace-wheel.json
//
// wheel: 100 px notches every 100 ms (1,000 px/s of input).
// pad:   16 px every 16 ms (the same 1,000 px/s, as a trackpad's stream).
// step:  input-to-camera lag: from rest, 5 notches over 0.4 s, then 4 s still, at several places.
import { chromium, webkit } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLER } from "./lib.mjs";
import { parseArgs, needUrl, outDir, GPU } from "../lib.mjs";

const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "scroll");
const mode = o.mode ?? "wheel";
const bt = o.browser === "webkit" ? webkit : chromium;
const browser = await bt.launch(o.browser === "webkit" ? {} : { args: GPU });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
page.on("pageerror", (e) => console.error("pageerror", e.message));
await page.addInitScript(SAMPLER);
await page.goto(o.url);
await page.waitForFunction(() => !!window.__grScene, null, { timeout: 180000 });
await page.mouse.move(720, 450);
await page.waitForTimeout(3000);
const geo = await page.evaluate(() => ({
  vh: innerHeight,
  lenis: !!window.__lenis,
  chapters: [...document.querySelectorAll("[data-ch]")].map((e) => [e.dataset.ch, e.offsetTop, e.offsetHeight]),
  end: document.querySelector('[data-ch="many"]').offsetTop + document.querySelector('[data-ch="many"]').offsetHeight - innerHeight,
}));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const yOf = (ch, p) => {
  const c = geo.chapters.find((x) => x[0] === ch);
  return Math.round(c[1] + (c[2] - geo.vh) * p);
};

const clear = () => page.evaluate(() => { window.__bLog.length = 0; window.__bInputs.length = 0; });
const grab = () => page.evaluate(() => ({ log: window.__bLog.slice(), inputs: window.__bInputs.slice() }));

const runs = {};
if (mode === "wheel" || mode === "pad") {
  const [delta, every] = mode === "wheel" ? [100, 100] : [16, 16];
  await clear();
  const t0 = Date.now();
  let sent = 0;
  // Steady pace by the clock: send what is due, so the rate holds even if a send is slow.
  while (true) {
    const y = await page.evaluate(() => scrollY);
    if (y >= geo.end) break;
    const due = Math.floor((Date.now() - t0) / every);
    while (sent < due) { await page.mouse.wheel(0, delta); sent++; }
    await wait(4);
    if (Date.now() - t0 > 240000) break;
  }
  await wait(4000); // and after the input stops
  runs.full = await grab();
  runs.full.sentPx = sent * delta;
  runs.full.seconds = (Date.now() - t0) / 1000;
}
if (mode === "step") {
  for (const [ch, p] of [["open", 0.4], ["timeline", 0.5], ["raise", 0.25], ["raise", 0.7], ["many", 0.6]]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), yOf(ch, p));
    await wait(4000);
    await clear();
    await wait(300);
    for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 100); await wait(100); }
    await wait(4000);
    runs[`${ch}:${p}`] = await grab();
  }
}
const tag = `pace-${mode}${o.browser === "webkit" ? "-webkit" : ""}`;
writeFileSync(join(out, `${tag}.json`), JSON.stringify({ mode, url: o.url, when: new Date().toISOString(), geo, runs }));
console.log("wrote", join(out, `${tag}.json`), JSON.stringify(geo.chapters), "lenis", geo.lenis, Object.keys(runs).map((k) => `${k}:${runs[k].log.length}`).join(" "));
await browser.close();
