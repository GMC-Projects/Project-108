// Scroll behaviour checks on /gratitude (Audit B checks a–j; dev server, reads __grScene).
//   node --experimental-strip-types scripts/gratitude-check/scroll/checks.mjs --url http://localhost:3006/gratitude [--only name,name] [--out DIR]
// Checks: flick, reverse, scrollbar, keyboard, link, refresh, resize, reduced, touch, webkit.
// For each check: the camera trace, the biggest single-frame view change,
// where the page came to rest, and whether the camera there matches the
// camera reached by scrolling to the same place calmly ("landing error").
import { chromium, webkit, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLER, motion, angle } from "./lib.mjs";
import { groundAt } from "../../../components/gratitude/valley/site.ts";
import { parseArgs, needUrl, outDir, GPU as GPU_ARGS } from "../lib.mjs";

const { opts: o } = parseArgs();
const URL_ = needUrl(o);
const here = outDir(o, "scroll");
const only = o.only ? o.only.split(",") : null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const GPU = { args: GPU_ARGS };

async function open(kind = "desktop", extra = {}) {
  const bt = kind === "webkit" ? webkit : chromium;
  const browser = await bt.launch(kind === "webkit" ? {} : GPU);
  const ctxOpts = kind === "iphone" ? { ...devices["iPhone 15"] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
  delete ctxOpts.defaultBrowserType;
  const context = await browser.newContext({ ...ctxOpts, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
  await page.addInitScript(SAMPLER);
  return { browser, context, page, errors };
}
async function ready(page, url = URL_) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__grScene, null, { timeout: 180000 });
  await wait(3000);
}
const yOf = (page, ch, p) => page.evaluate(([c, p]) => { const e = document.querySelector(`[data-ch="${c}"]`); return Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * p); }, [ch, p]);
const clear = (page) => page.evaluate(() => { window.__bLog.length = 0; window.__bInputs.length = 0; });
const grab = (page) => page.evaluate(() => window.__bLog.slice());
const cam = async (page) => (await page.evaluate(() => window.__bLog[window.__bLog.length - 1]));
const where = (page) => page.evaluate(() => {
  const y = scrollY;
  let at = "";
  for (const e of document.querySelectorAll("[data-ch]")) if (y >= e.offsetTop) at = `${e.dataset.ch}:${((y - e.offsetTop) / Math.max(1, e.offsetHeight - innerHeight)).toFixed(3)}`;
  return { y: Math.round(y), at };
});
// View difference between two camera samples, degrees (apparent-speed measure).
function viewDiff(a, b) {
  const p0 = a.slice(2, 5), p1 = b.slice(2, 5), f0 = a.slice(5), f1 = b.slice(5);
  const h = Math.max(0.3, p1[1] - groundAt(p1[0], p1[2]));
  const move = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / (3 * h);
  return +(((move + angle(f0, f1)) * 180) / Math.PI).toFixed(2);
}
// Calm reference: away and back again, slowly, then the camera.
async function landing(page) {
  await wait(4000);
  const a = await cam(page);
  const y = await page.evaluate(() => scrollY);
  await page.evaluate((y) => scrollTo({ top: y - 200, behavior: "instant" }), y);
  await wait(2500);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
  await wait(4500);
  const b = await cam(page);
  return viewDiff(a, b);
}
const summarise = (log) => {
  const m = motion(log);
  const big = m.filter((f) => f.deg > 4);
  const maxF = m.reduce((a, f) => (f.deg > a.deg ? f : a), { deg: 0 });
  const dts = m.map((f) => f.dt * 1000).sort((a, b) => a - b);
  return { frames: m.length, maxDegPerFrame: +maxF.deg.toFixed(2), maxAtY: maxF.y, framesOver4deg: big.length, longestFrameMs: +(dts[dts.length - 1] ?? 0).toFixed(0) };
};

const results = {};
const run = async (name, fn) => {
  if (only && !only.includes(name)) return;
  try {
    results[name] = await fn();
  } catch (e) {
    results[name] = { error: String(e).slice(0, 400) };
  }
  console.log(name, JSON.stringify(results[name]));
};

await run("flick", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  await page.mouse.move(720, 450);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, "open", 0.2));
  await wait(3000);
  await clear(page);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 400); await wait(8); }
  await wait(5000);
  const log = await grab(page);
  const r = { ...summarise(log), rest: await where(page), scrollPx: Math.round(log[log.length - 1][1] - log[0][1]), landingErrDeg: await landing(page), errors };
  await page.screenshot({ path: join(here, "check-flick.jpg"), type: "jpeg", quality: 70 });
  await browser.close();
  return r;
});

await run("reverse", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  await page.mouse.move(720, 450);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, "raise", 0.3));
  await wait(3000);
  await clear(page);
  for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 100); await wait(100); }
  for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, -100); await wait(100); }
  await wait(4000);
  const log = await grab(page);
  const inputs = await page.evaluate(() => window.__bInputs.slice());
  // Turn-round: from the first up-notch to the scroll's peak, and to the camera's slowest moment there.
  const tUp = inputs.find((x) => x.d < 0)?.t;
  const peak = log.reduce((a, x) => (x[1] > a[1] ? x : a), log[0]);
  const m = motion(log).filter((f) => f.t > tUp - 200 && f.t < tUp + 1500);
  const slow = m.reduce((a, f) => (f.speed < a.speed ? f : a), { speed: Infinity, t: tUp });
  const r = { ...summarise(log), startY: log[0][1], peakY: peak[1], endY: log[log.length - 1][1], scrollTurnsAfterMs: Math.round(peak[0] - tUp), cameraTurnsAfterMs: Math.round(slow.t - tUp), landingErrDeg: await landing(page), errors };
  await browser.close();
  return r;
});

await run("scrollbar", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  const sb = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, "timeline", 0.2));
  await wait(3000);
  await clear(page);
  const y0 = await page.evaluate(() => scrollY);
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  let real = false;
  if (sb > 0) {
    // the thumb: its centre at y0/H of the track
    const ty = Math.round(900 * (y0 + 450) / H);
    await page.mouse.move(1440 - sb / 2, ty);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(1440 - sb / 2, ty + i * 6); await wait(25); }
    await page.mouse.up();
    real = (await page.evaluate(() => scrollY)) !== y0;
  }
  if (!real) {
    // No draggable scrollbar headless: a drag's scroll stream instead, 0.25 screen a frame for 20 frames.
    for (let i = 1; i <= 20; i++) { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y0 + i * 225); await wait(16); }
  }
  await wait(4000);
  const log = await grab(page);
  const r = { realScrollbar: real, scrollbarPx: sb, ...summarise(log), movedPx: Math.round(log[log.length - 1][1] - y0), rest: await where(page), landingErrDeg: await landing(page), errors };
  // A jump of more than 1.5 screens in one go (taken at once by DAMP_S's rule)
  await clear(page);
  const y1 = await page.evaluate(() => scrollY);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y1 + 1800);
  await wait(4000);
  r.bigJump = summarise(await grab(page));
  await browser.close();
  return r;
});

await run("keyboard", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, "timeline", 0.1));
  await wait(3000);
  await page.mouse.click(720, 450); // focus the page (canvas, outside explore: no pick)
  const out = {};
  for (const [key, n, gap] of [["Space", 3, 700], ["PageDown", 2, 700], ["ArrowDown", 12, 80], ["Shift+Space", 2, 700], ["PageUp", 2, 700]]) {
    await clear(page);
    const y0 = await page.evaluate(() => scrollY);
    for (let i = 0; i < n; i++) { await page.keyboard.press(key); await wait(gap); }
    await wait(2500);
    const log = await grab(page);
    out[key] = { pressed: n, movedPx: Math.round((await page.evaluate(() => scrollY)) - y0), ...summarise(log) };
  }
  out.landingErrDeg = await landing(page);
  out.errors = errors;
  await browser.close();
  return out;
});

await run("link", async () => {
  const { browser, page, errors } = await open();
  await ready(page, `${URL_}#light-12`);
  await wait(3000);
  const r = { rest: await where(page) };
  r.expectedY = await yOf(page, "explore", 0.3);
  r.cardShown = await page.evaluate(() => document.querySelector(".gr-card")?.textContent ?? null);
  r.copyOpacity = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ch="explore"] .gr-copy')).getPropertyValue("--o"));
  await page.screenshot({ path: join(here, "check-link-load.jpg"), type: "jpeg", quality: 70 });
  // In page: from the top, change the hash.
  await page.evaluate(() => { history.replaceState(null, "", location.pathname); scrollTo({ top: 0, behavior: "instant" }); });
  await wait(4000);
  await clear(page);
  await page.evaluate(() => { location.hash = "#light-40"; });
  await wait(4000);
  r.hashchange = { rest: await where(page), ...summarise(await grab(page)) };
  await page.screenshot({ path: join(here, "check-link-hash.jpg"), type: "jpeg", quality: 70 });
  r.errors = errors;
  await browser.close();
  return r;
});

await run("refresh", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  const y = await yOf(page, "raise", 0.5);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
  await wait(4000);
  const before = await cam(page);
  await page.reload();
  await page.waitForFunction(() => window.__bLog && window.__bLog.length > 2, null, { timeout: 180000 });
  await page.screenshot({ path: join(here, "check-refresh-first.jpg"), type: "jpeg", quality: 70 });
  await wait(6000);
  const log = await grab(page);
  const r = { ...summarise(log), restoredY: Math.round(log[log.length - 1][1]), wantedY: y, firstSampleY: log[0][1] };
  r.firstFrameVsBeforeDeg = viewDiff(log[0], before);
  r.finalVsBeforeDeg = viewDiff(log[log.length - 1], before);
  // how long until the camera is within 1 deg of where it ends
  const last = log[log.length - 1];
  const idx = log.findIndex((x, i) => log.slice(i).every((z) => viewDiff(z, last) < 1));
  r.settledAfterMs = Math.round(log[idx][0] - log[0][0]);
  await page.screenshot({ path: join(here, "check-refresh-settled.jpg"), type: "jpeg", quality: 70 });
  r.errors = errors;
  await browser.close();
  return r;
});

await run("resize", async () => {
  const { browser, page, errors } = await open();
  await ready(page);
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, "raise", 0.5));
  await wait(4000);
  const before = await where(page);
  await clear(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await wait(4000);
  const after = await where(page);
  const log = await grab(page);
  await page.screenshot({ path: join(here, "check-resize.jpg"), type: "jpeg", quality: 70 });
  const r = { before, after, ...summarise(log), landingErrDeg: await landing(page), errors };
  await browser.close();
  return r;
});

await run("reduced", async () => {
  const { browser, page, errors } = await open("desktop", { reducedMotion: "reduce" });
  await ready(page);
  await page.mouse.move(720, 450);
  const r = { lenis: await page.evaluate(() => !!window.__lenis) };
  for (const [ch, p] of [["open", 0.3], ["raise", 0.3]]) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, ch, p));
    await wait(3000);
    await clear(page);
    for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 100); await wait(100); }
    await wait(2000);
    r[`${ch}:${p}`] = summarise(await grab(page));
  }
  r.landingErrDeg = await landing(page);
  r.errors = errors;
  await browser.close();
  return r;
});

await run("touch", async () => {
  const { browser, page, context, errors } = await open("iphone");
  await ready(page);
  const cdp = await context.newCDPSession(page);
  const r = { lenis: await page.evaluate(() => !!window.__lenis) };
  for (const [ch, p, speed, dist] of [["timeline", 0.2, 800, 500], ["raise", 0.3, 800, 500], ["raise", 0.3, 5000, 1500]]) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, ch, p));
    await wait(3000);
    await clear(page);
    for (let i = 0; i < 3; i++) await cdp.send("Input.synthesizeScrollGesture", { x: 196, y: 500, yDistance: -dist, speed, gestureSourceType: "touch", repeatCount: 1 });
    await wait(4000);
    const log = await grab(page);
    r[`${ch}:${p}@${speed}`] = { movedPx: Math.round(log[log.length - 1][1] - log[0][1]), ...summarise(log) };
  }
  r.landingErrDeg = await landing(page);
  await page.screenshot({ path: join(here, "check-touch.jpg"), type: "jpeg", quality: 70 });
  r.errors = errors;
  await browser.close();
  return r;
});

await run("webkit", async () => {
  const { browser, page, errors } = await open("webkit");
  await ready(page);
  await page.mouse.move(720, 450);
  const r = { lenis: await page.evaluate(() => !!window.__lenis) };
  for (const [ch, p] of [["timeline", 0.2], ["raise", 0.3]]) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, ch, p));
    await wait(3000);
    await clear(page);
    for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 100); await wait(100); }
    await wait(3000);
    const log = await grab(page);
    r[`${ch}:${p}`] = { movedPx: Math.round(log[log.length - 1][1] - log[0][1]), ...summarise(log) };
  }
  // a flick
  await clear(page);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 400); await wait(8); }
  await wait(4000);
  r.flick = { ...summarise(await grab(page)), rest: await where(page) };
  r.landingErrDeg = await landing(page);
  await page.screenshot({ path: join(here, "check-webkit.jpg"), type: "jpeg", quality: 70 });
  r.errors = errors;
  await browser.close();
  return r;
});

const file = join(here, `checks${only ? "-" + only.join("_") : ""}.json`);
writeFileSync(file, JSON.stringify(results, null, 2));
console.log("wrote", file);
