// Keyboard path, focus, what a screen reader gets, reduced motion (Audit F §4). Production build.
//   node scripts/gratitude-check/interface/a11y.mjs --url http://localhost:3005/gratitude [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, where, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "a11y");
const browser = await launch();
const res = {};

const active = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return { el: "body", y: scrollY };
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    let op = 1;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); op *= +s.opacity; if (s.visibility === "hidden") op = 0; }
    return { el: `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`, text: (e.innerText || e.value || e.placeholder || "").slice(0, 40), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), onScreen: r.bottom > 0 && r.top < innerHeight, op: +op.toFixed(2), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, scrollY: Math.round(scrollY) };
  });
const crop = async (page, name, pad = 24) => {
  const r = await page.evaluate(() => { const e = document.activeElement.getBoundingClientRect(); return [e.x, e.y, e.width, e.height]; });
  const vp = page.viewportSize();
  const x = Math.max(0, r[0] - pad), y = Math.max(0, r[1] - pad);
  const w = Math.min(vp.width - x, r[2] + 2 * pad), h = Math.min(vp.height - y, r[3] + 2 * pad);
  if (w > 4 && h > 4) await page.screenshot({ path: join(out, `a11y-focus-${name}.png`), clip: { x, y, width: w, height: h } });
};

// 1. Keyboard from the top of the page.
{
  const { ctx, page } = await open(browser, VIEWPORTS.laptop, o.url);
  await ready(page);
  const path = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(700);
    const a = await active(page);
    a.at = await where(page);
    path.push(a);
    if (i === 0) await crop(page, "home");
  }
  res.tabFromTop = path;
  // 2. At the search: the reader scrolls there, then tabs.
  await page.click(".cookie-banner__btn--accept").catch(() => {});
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  await page.waitForTimeout(800);
  await goTo(page, "explore", 0.5, 4000);
  // Focus starts at the top of the document again after a scroll; Tab from there.
  const fromExplore = [];
  for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(500); fromExplore.push(await active(page)); }
  res.tabAfterScrollingToExplore = fromExplore;
  await page.focus(".gr-field");
  await crop(page, "search");
  await page.keyboard.type("Sonam", { delay: 60 });
  await page.waitForTimeout(600);
  const tabs = [];
  for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(300); tabs.push(await active(page)); }
  await crop(page, "result");
  res.tabThroughResults = tabs;
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  res.afterEnter = { active: await active(page), card: await page.locator(".gr-card").isVisible(), hash: await page.evaluate(() => location.hash) };
  // Tab on to the card's button: how many stops through the remaining results?
  let stops = 0, a;
  do { await page.keyboard.press("Tab"); await page.waitForTimeout(150); a = await active(page); stops++; } while (!/gr-card|gr-btn/.test(a.el + (a.text || "")) && stops < 40 && !/Copy link/i.test(a.text));
  res.stopsToCopyButton = { stops, active: a };
  await crop(page, "copy");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  res.escapeClosesCard = !(await page.locator(".gr-card").isVisible());
  // Tab onwards off the end of the explore chapter: does focus go to an element that is hidden?
  const after = [];
  for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(600); const x = await active(page); x.at = await where(page); after.push(x); }
  res.tabPastCard = after;
  // 3. What a screen reader gets.
  const snap = await page.locator("body").ariaSnapshot();
  writeFileSync(join(out, "aria.txt"), snap);
  res.aria = {
    lines: snap.split("\n").length,
    headings: snap.split("\n").filter((l) => /- heading/.test(l)).map((l) => l.trim()),
    landmarks: snap.split("\n").filter((l) => /- (main|contentinfo|banner|navigation|dialog|region|search)\b/.test(l)).map((l) => l.trim().slice(0, 80)),
    img: snap.split("\n").filter((l) => /- img/.test(l)).length,
  };
  res.dom = await page.evaluate(() => ({
    h1: document.querySelectorAll("h1").length,
    lang: document.documentElement.lang,
    canvasHidden: document.querySelector(".gr-stage").getAttribute("aria-hidden"),
    skipLink: !!document.querySelector('a[href^="#"]:not([href="#"])'),
    names: document.querySelectorAll("#gr-inscription > span").length,
    liveRegions: [...document.querySelectorAll("[aria-live]")].map((e) => e.className),
  }));
  await ctx.close();
}

// 4. Reduced motion: does the chorten turn for a chosen light, and for a drag?
const turnTest = async (reduce) => {
  const { ctx, page } = await open(browser, { ...VIEWPORTS.laptop, reducedMotion: reduce ? "reduce" : "no-preference" }, o.url);
  await ready(page);
  await page.click(".cookie-banner__btn--accept").catch(() => {});
  await goTo(page, "explore", 0.5, 5000);
  const vp = page.viewportSize();
  const clip = { x: vp.width * 0.5, y: 0, width: vp.width * 0.5, height: vp.height };
  const diff = async () => {
    const a = await page.screenshot({ clip });
    await page.waitForTimeout(1000);
    return a;
  };
  const shot0 = await diff();
  // drag across the chorten (mouse), the way the hint says
  await page.mouse.move(vp.width * 0.68, vp.height * 0.5);
  await page.mouse.down();
  for (let i = 0; i < 20; i++) { await page.mouse.move(vp.width * 0.68 + i * 15, vp.height * 0.5); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const shot1 = await diff();
  await page.fill(".gr-field", "Kezang");
  await page.waitForTimeout(400);
  await page.locator(".gr-results button").first().click();
  await page.waitForTimeout(2500);
  const shot2 = await diff();
  await page.screenshot({ path: join(out, `a11y-${reduce ? "reduce" : "normal"}-explore.jpg`), type: "jpeg", quality: 75, scale: "css" });
  // Two stills 2 s apart at the opening: does anything move?
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(3000);
  const t0 = await page.screenshot({ type: "png" }); await page.waitForTimeout(2000); const t1 = await page.screenshot({ type: "png" });
  const lenis = await page.evaluate(() => document.documentElement.className);
  await ctx.close();
  return { shot0, shot1, shot2, t0, t1, lenis };
};
const rN = await turnTest(false), rR = await turnTest(true);
for (const [k, r] of [["normal", rN], ["reduce", rR]]) {
  writeFileSync(join(out, `a11y-${k}-0.png`), r.shot0); writeFileSync(join(out, `a11y-${k}-drag.png`), r.shot1); writeFileSync(join(out, `a11y-${k}-select.png`), r.shot2);
  writeFileSync(join(out, `a11y-${k}-open-a.png`), r.t0); writeFileSync(join(out, `a11y-${k}-open-b.png`), r.t1);
  res[`htmlClass-${k}`] = r.lenis;
}
await browser.close();
writeFileSync(join(out, "a11y.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1).slice(0, 6000));
