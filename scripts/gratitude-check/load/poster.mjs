// The loader's poster (step 5b): a still of the opening frame, for a visit whose scene is late or
// cannot be drawn. Production build. PLACEHOLDER: shoot it again whenever the opening changes (its
// camera, the night's grade, the sky), or the fade from it to the scene will show the difference.
//
//   node scripts/gratitude-check/load/poster.mjs --url http://localhost:3005/gratitude --out public/gratitude
//
// Writes poster-desktop.webp (any screen wider than tall) and poster-phone.webp (taller than wide).
// Each is shot wider than such screens are: the camera sees the same from top to bottom whatever
// the width (its field of view is fixed: chortenScene.ts resize), so the poster, filling the
// screen's height and cut off at the sides (object-fit: cover), lies on the scene line for line.
import { chromium } from "playwright";
import { join } from "node:path";
import sharp from "sharp";
import { parseArgs, needUrl, outDir, GPU, arrived } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const out = outDir(o, "poster");
const browser = await chromium.launch({ args: GPU });
for (const [name, width, height, scale, touch, q] of [["desktop", 1890, 900, 1.2, false, 60], ["phone", 600, 940, 1.7, true, 60]]) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch })).newPage();
  await page.addInitScript(() => localStorage.setItem("p108_cookie_consent", "denied")); // (no notice)
  await page.goto(`${url}?quality=1`);
  await page.waitForFunction(() => performance.getEntriesByName("gr:in").length > 0, null, { timeout: 120000, polling: 250 });
  await arrived(page);
  // The canvas alone.
  await page.addStyleTag({ content: "body *{visibility:hidden!important}.gr-stage{visibility:visible!important}" });
  await page.waitForTimeout(300);
  const file = join(out, `poster-${name}.webp`);
  const info = await sharp(await page.screenshot({ type: "png" })).webp({ quality: q, effort: 6, smartSubsample: true }).toFile(file);
  console.log(`${file}  ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)} KB`);
}
await browser.close();
