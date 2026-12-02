// Turning a phone mid-scroll: place in the story and an open card (Audit F §3). Production build.
//   node scripts/gratitude-check/interface/rotate.mjs --url http://localhost:3005/gratitude [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, where, rect, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "rotate");
const browser = await launch();
const res = {};
const P = { width: 393, height: 659 }, L = { width: 734, height: 343 };
const { ctx, page } = await open(browser, VIEWPORTS["phone-portrait"], o.url);
await ready(page);
await page.click(".cookie-banner__btn--accept").catch(() => {});
for (const [ch, p] of [["raise", 0.5], ["explore", 0.5]]) {
  await goTo(page, ch, p, 4000);
  if (ch === "explore") {
    await page.fill(".gr-field", "Karma");
    await page.waitForTimeout(500);
    await page.locator(".gr-results button").first().click();
    await page.waitForTimeout(2000);
  }
  const r = (res[`${ch}-${p}`] = { portrait: await where(page) });
  await page.screenshot({ path: join(out, `rot-${ch}-portrait.jpg`), type: "jpeg", quality: 75, scale: "css" });
  await page.setViewportSize(L);
  await page.waitForTimeout(3000);
  r.landscape = await where(page);
  r.cardLandscape = await rect(page, ".gr-card");
  r.copyLandscape = await rect(page, ".gr-ch--explore .gr-copy");
  r.canvasLandscape = await page.evaluate(() => { const c = document.querySelector(".gr-stage"); return [c.width, c.height]; });
  await page.screenshot({ path: join(out, `rot-${ch}-landscape.jpg`), type: "jpeg", quality: 75, scale: "css" });
  await page.setViewportSize(P);
  await page.waitForTimeout(3000);
  r.back = await where(page);
  await page.screenshot({ path: join(out, `rot-${ch}-back.jpg`), type: "jpeg", quality: 75, scale: "css" });
  console.log(ch, JSON.stringify(r));
}
await ctx.close();
await browser.close();
writeFileSync(join(out, "rotate.json"), JSON.stringify(res, null, 1));
