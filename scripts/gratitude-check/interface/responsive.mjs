// The interface at six screen sizes (Audit F §3). Production build.
//   node scripts/gratitude-check/interface/responsive.mjs --url http://localhost:3005/gratitude [--only laptop] [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, rect, where, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "responsive");
const browser = await launch();
const res = {};
const SELS = { home: ".home-link", banner: ".cookie-banner", copy: ".gr-explore-copy", field: ".gr-field", results: ".gr-results", hint: ".gr-hint", card: ".gr-card", tip: ".gr-tip" };
const shot = (page, name) => page.screenshot({ path: join(out, `rsp-${name}.jpg`), type: "jpeg", quality: 78, scale: "css" });
const rects = async (page) => {
  const r = { at: await where(page), hScroll: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) };
  for (const [k, s] of Object.entries(SELS)) r[k] = await rect(page, s === ".gr-explore-copy" ? ".gr-ch--explore .gr-copy" : s);
  const vh = r.at.vh;
  r.clipped = Object.entries(r).filter(([k, v]) => v && v.h && v.vis !== "hidden" && +v.op > 0.05 && (v.y < 0 || v.bottom > vh)).map(([k, v]) => `${k} ${v.y}..${v.bottom} of ${vh}`);
  if (r.banner && r.copy && r.copy.vis !== "hidden") {
    const a = r.banner, b = r.copy;
    const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
    const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
    r.bannerOverCopy = ox * oy;
  }
  return r;
};
for (const [name, vp] of Object.entries(VIEWPORTS)) {
  if (o.only && o.only !== name) continue;
  const logs = [];
  const { ctx, page } = await open(browser, vp, o.url, { console: logs });
  await ready(page);
  const R = (res[name] = { logs });
  await shot(page, `${name}-top`);
  R.top = await rects(page);
  await goTo(page, "explore", 0.5, 4500);
  R.exploreBanner = await rects(page);
  await shot(page, `${name}-explore-banner`);
  await page.click(".cookie-banner__btn--accept").catch(() => {});
  await page.fill(".gr-field", "Pema");
  await page.waitForTimeout(800);
  R.results = await rects(page);
  R.resultCount = await page.locator(".gr-results li").count();
  await shot(page, `${name}-explore-results`);
  await page.locator(".gr-results button").first().click();
  await page.waitForTimeout(2500);
  R.card = await rects(page);
  await shot(page, `${name}-explore-card`);
  await goTo(page, "timeline", 0.5, 3000);
  await shot(page, `${name}-timeline`);
  await goTo(page, "many", 1, 3500);
  await shot(page, `${name}-many`);
  await page.evaluate(() => document.getElementById("gr-record").scrollIntoView({ behavior: "instant" }));
  await page.waitForTimeout(1500);
  await shot(page, `${name}-record`);
  R.record = await rects(page);
  await page.click(".gr-more");
  await page.waitForTimeout(500);
  R.inscriptionOpenHeight = await page.evaluate(() => document.getElementById("gr-inscription").offsetHeight);
  R.pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await page.waitForTimeout(1200);
  await shot(page, `${name}-foot`);
  R.foot = await rect(page, ".gr-foot");
  R.canvas = await page.evaluate(() => { const c = document.querySelector(".gr-stage"); return { w: c.width, h: c.height, css: [innerWidth, innerHeight], dpr: devicePixelRatio }; });
  console.log(name, JSON.stringify({ clippedCard: R.card.clipped, bannerOverCopy: R.exploreBanner.bannerOverCopy, canvas: R.canvas, hScroll: R.top.hScroll }));
  await ctx.close();
}
await browser.close();
writeFileSync(join(out, `responsive${o.only ? "-" + o.only : ""}.json`), JSON.stringify(res, null, 1));
