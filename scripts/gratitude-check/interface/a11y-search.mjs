// The keyboard inside the search and the card, starting with a click in the field (Audit F §4). Production build.
//   node scripts/gratitude-check/interface/a11y-search.mjs --url http://localhost:3005/gratitude [--device phone-portrait] [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, where, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "a11y");
const vp = o.device ?? "laptop";
const browser = await launch();
const res = {};
const active = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return { el: "body", scrollY: Math.round(scrollY) };
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return { el: `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`, text: (e.innerText || e.value || "").replace(/\s+/g, " ").slice(0, 40), y: Math.round(r.y), h: Math.round(r.height), onScreen: r.bottom > 0 && r.top < innerHeight, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}`, scrollY: Math.round(scrollY) };
  });
const crop = async (page, name, pad = 20) => {
  const r = await page.evaluate(() => { const e = document.activeElement.getBoundingClientRect(); return [e.x, e.y, e.width, e.height]; });
  const v = page.viewportSize();
  const x = Math.max(0, r[0] - pad), y = Math.max(0, r[1] - pad);
  const w = Math.min(v.width - x, r[2] + 2 * pad), h = Math.min(v.height - y, r[3] + 2 * pad);
  if (w > 4 && h > 4) await page.screenshot({ path: join(out, `a11y-focus-${vp}-${name}.png`), clip: { x, y, width: w, height: h } });
};
const { ctx, page } = await open(browser, VIEWPORTS[vp], o.url);
await ready(page);
await page.click(".cookie-banner__btn--accept").catch(() => {});
await goTo(page, "explore", 0.5, 4500);
await page.click(".gr-field");
await page.keyboard.type("Sonam", { delay: 50 });
await page.waitForTimeout(600);
await crop(page, "search");
res.results = await page.locator(".gr-results li").count();
res.hint = await page.locator(".gr-hint").innerText();
await page.keyboard.press("ArrowDown");
await page.waitForTimeout(200);
res.arrowDownMovesToResults = (await active(page)).el;
await page.keyboard.press("Tab");
await page.waitForTimeout(300);
res.firstTab = await active(page);
await crop(page, "result");
await page.keyboard.press("Enter");
await page.waitForTimeout(2000);
res.afterEnter = { active: await active(page), card: await page.locator(".gr-card").isVisible(), hash: await page.evaluate(() => location.hash), at: await where(page) };
let stops = 0, a;
do { await page.keyboard.press("Tab"); await page.waitForTimeout(120); a = await active(page); stops++; } while (!/Copy link/i.test(a.text) && stops < 40);
res.stopsFromChosenResultToCopy = stops;
res.copyButton = a;
await crop(page, "copy");
await page.keyboard.press("Escape");
await page.waitForTimeout(500);
res.escapeClosesCard = !(await page.locator(".gr-card").isVisible());
res.escapeClearsSearch = (await page.inputValue(".gr-field")) === "";
const after = [];
for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(700); const x = await active(page); x.at = await where(page); after.push(x); }
res.tabPastCard = after;
// Space in the search field types a space; PageDown from the card's button scrolls the story away?
await page.focus(".gr-field").catch(() => {});
res.searchFocusableAfterLeaving = (await active(page)).el;
await ctx.close();
await browser.close();
writeFileSync(join(out, `a11y-search-${vp}.json`), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
