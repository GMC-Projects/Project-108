// Contrast (Audit F §4): contrast of every piece of text against what is actually behind it.
// Takes the screen with the text made transparent, reads the background inside each
// text box (median and the brightest 5%), blends the text colour over it, and gives
// the WCAG contrast ratio (contrast.py does the pixel maths). Production build.
//   node scripts/gratitude-check/interface/contrast.mjs --url http://localhost:3005/gratitude [--out DIR]
//   python3 -I scripts/gratitude-check/interface/contrast.py DIR
// SEL lists today's text elements; update it as the page's classes change.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "contrast");
const browser = await launch();
const SEL = [
  ".home-link", ".cookie-banner__text", ".cookie-banner__btn",
  ".gr-ch--explore .gr-kicker", ".gr-field", ".gr-results button > span:first-child", ".gr-no", ".gr-hint",
  ".gr-card__lbl", ".gr-card__num", ".gr-card__name", ".gr-card__ded", ".gr-card .gr-btn", ".gr-tip",
  ".gr-record .gr-kicker", ".gr-h2", ".gr-record .gr-lede", ".gr-inscription > span:nth-child(3) > span:first-child", ".gr-anon", ".gr-more", ".gr-closing p", ".gr-foot", ".gr-credit", ".gr-nogl",
];
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const blend = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a));
async function measure(page, label) {
  const items = await page.evaluate((SEL) => SEL.map((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) return null;
    let op = 1;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const st = getComputedStyle(n); op *= +st.opacity; if (st.visibility === "hidden") op = 0; }
    if (op < 0.5) return null;
    const cs = getComputedStyle(e);
    const isField = e.tagName === "INPUT";
    const col = isField && !e.value ? getComputedStyle(e, "::placeholder").color : cs.color;
    const m = col.match(/[\d.]+/g).map(Number);
    return { s, x: r.x, y: r.y, w: r.width, h: r.height, rgb: m.slice(0, 3), a: (m[3] ?? 1) * op, size: cs.fontSize, weight: cs.fontWeight };
  }), SEL);
  const style = await page.addStyleTag({ content: "*, *::placeholder { color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } .gr-sep{opacity:0}" });
  await page.waitForTimeout(120);
  const buf = await page.screenshot({ type: "png", scale: "css" });
  await style.evaluate((n) => n.remove());
  const file = `con-${label.replace(/[^a-z0-9]+/gi, "-")}.png`;
  writeFileSync(join(out, file), buf);
  return items.filter(Boolean).map((it) => ({ ...it, where: label, file }));
}

const all = [];
for (const vp of ["laptop", "phone-portrait"]) {
  const { ctx, page } = await open(browser, VIEWPORTS[vp], o.url);
  await ready(page);
  all.push(...(await measure(page, `${vp} top`)));
  await page.click(".cookie-banner__btn--accept").catch(() => {});
  await goTo(page, "explore", 0.5, 4500);
  all.push(...(await measure(page, `${vp} explore`)));
  await page.fill(".gr-field", "Pema");
  await page.waitForTimeout(500);
  await page.locator(".gr-results button").first().click();
  await page.waitForTimeout(2500);
  all.push(...(await measure(page, `${vp} explore+card`)));
  if (vp === "laptop") {
    // hover a light for the tooltip
    const v = page.viewportSize();
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(v.width * (0.62 + (i % 10) * 0.02), v.height * (0.3 + Math.floor(i / 10) * 0.07));
      await page.waitForTimeout(60);
      if (await page.evaluate(() => document.querySelector(".gr-tip").classList.contains("on"))) break;
    }
    all.push(...(await measure(page, `${vp} tooltip`)).filter((r) => r.el === ".gr-tip"));
  }
  await page.evaluate(() => document.getElementById("gr-record").scrollIntoView({ behavior: "instant" }));
  await page.waitForTimeout(1500);
  all.push(...(await measure(page, `${vp} record`)));
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await page.waitForTimeout(1200);
  all.push(...(await measure(page, `${vp} foot`)));
  await ctx.close();
}
await browser.close();
// keep one row per element per place
writeFileSync(join(out, "contrast.json"), JSON.stringify(all, null, 1));
console.log("items", all.length, `(ratios: python3 -I scripts/gratitude-check/interface/contrast.py ${out})`);
