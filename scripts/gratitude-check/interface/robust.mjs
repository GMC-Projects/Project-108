// Three browsers, WebGL context loss and restore, no WebGL, deep links,
// refresh with a card open, a hidden tab, and what Back does (Audit F §6). Production build.
//   node scripts/gratitude-check/interface/robust.mjs --url http://localhost:3005/gratitude [--only browsers|loss|nogl|links|hidden] [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open, ready, goTo, where, rect, VIEWPORTS } from "./lib.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const out = outDir(o, "robust");
const res = {};
const run = (k) => !o.only || o.only === k;
const shot = (page, name) => page.screenshot({ path: join(out, `rob-${name}.jpg`), type: "jpeg", quality: 75, scale: "css" });
const draws = (page) => page.evaluate(() => window.__f.draws);

// A. Three engines.
if (run("browsers")) {
  res.browsers = {};
  for (const kind of ["chromium", "webkit", "firefox"]) {
    const logs = [];
    const browser = await launch(kind);
    const t0 = Date.now();
    const R = (res.browsers[kind] = { logs, version: browser.version() });
    try {
      const { ctx, page } = await open(browser, { viewport: { width: 1440, height: 900 } }, o.url, { console: logs });
      await ready(page, 3000, 240000);
      R.firstDrawMs = await page.evaluate(() => Math.round(window.__f.firstDrawAt));
      R.wallToReadyS = (Date.now() - t0) / 1000;
      R.renderer = await page.evaluate(() => { const gl = window.__f.gl; if (!gl) return null; const e = gl.getExtension("WEBGL_debug_renderer_info"); return { v: gl.getParameter(gl.VERSION), r: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) }; });
      R.lenis = await page.evaluate(() => document.documentElement.classList.contains("lenis"));
      await shot(page, `${kind}-open`);
      const g0 = await page.evaluate(() => window.__f.gaps.length);
      await page.waitForTimeout(3000);
      R.frameGapsOpen = await page.evaluate((g0) => { const g = window.__f.gaps.slice(g0).map((x) => x[1]).sort((a, b) => a - b); return { n: g.length, median: g[g.length >> 1], p95: g[Math.floor(g.length * 0.95)] }; }, g0);
      await page.click(".cookie-banner__btn--accept").catch(() => {});
      await goTo(page, "explore", 0.5, 6000);
      await page.fill(".gr-field", "Dorji");
      await page.waitForTimeout(600);
      await page.locator(".gr-results button").first().click();
      await page.waitForTimeout(3000);
      R.card = await page.locator(".gr-card").isVisible();
      await shot(page, `${kind}-explore`);
      R.noGlMessage = await page.locator(".gr-nogl").count();
      await ctx.close();
    } catch (e) { R.error = String(e).slice(0, 300); }
    await browser.close();
    console.log(kind, JSON.stringify(R).slice(0, 600));
  }
}

// B. Context loss and restore, Chromium.
if (run("loss")) {
  const browser = await launch();
  const logs = [];
  const { ctx, page } = await open(browser, VIEWPORTS.laptop, o.url, { console: logs });
  await ready(page);
  await page.click(".cookie-banner__btn--accept").catch(() => {});
  const R = (res.contextLoss = { logs });
  for (const [ch, p] of [["timeline", 0.3]]) {
    await goTo(page, ch, p, 3000);
    await shot(page, `loss-0-before`);
    const d0 = await draws(page);
    R.lost = await page.evaluate(() => { const ext = window.__f.gl.getExtension("WEBGL_lose_context"); window.__f.ext = ext; ext.loseContext(); return window.__f.gl.isContextLost(); });
    await page.waitForTimeout(2500);
    R.drawCallsWhileLost = (await draws(page)) - d0;
    R.lostEvents = await page.evaluate(() => window.__f.lost);
    await shot(page, `loss-1-lost`);
    // Scroll while lost: does the page still scroll and the copy still show?
    await goTo(page, "explore", 0.5, 2500);
    R.searchVisibleWhileLost = await page.locator(".gr-field").isVisible();
    await shot(page, `loss-2-lost-explore`);
    await goTo(page, ch, p, 1500);
    const d1 = await draws(page);
    await page.evaluate(() => window.__f.ext.restoreContext());
    await page.waitForTimeout(5000);
    R.restoredEvents = await page.evaluate(() => window.__f.restored);
    R.drawCallsAfterRestore5s = (await draws(page)) - d1;
    R.contextLostNow = await page.evaluate(() => window.__f.gl.isContextLost());
    await shot(page, `loss-3-restored`);
    await goTo(page, "explore", 0.5, 4000);
    await shot(page, `loss-4-restored-explore`);
    await goTo(page, "many", 1, 4000);
    await shot(page, `loss-5-restored-many`);
    R.noGlMessage = await page.locator(".gr-nogl").count();
  }
  console.log("loss", JSON.stringify(R));
  await ctx.close();
  await browser.close();
}

// C. No WebGL at all.
if (run("nogl")) {
  const browser = await launch("chromium", ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"]);
  for (const vp of ["laptop", "phone-portrait"]) {
    const logs = [];
    const { ctx, page } = await open(browser, VIEWPORTS[vp], o.url, { console: logs });
    const t0 = Date.now();
    await page.waitForSelector(".gr-nogl", { timeout: 60000 }).catch(() => {});
    const R = (res[`noGl-${vp}`] = { logs, messageAfterMs: Date.now() - t0 });
    R.message = await rect(page, ".gr-nogl");
    R.messageText = await page.locator(".gr-nogl").innerText().catch(() => null);
    await shot(page, `nogl-${vp}-top`);
    await goTo(page, "raise", 0.5, 1500);
    await shot(page, `nogl-${vp}-raise`);
    await page.click(".cookie-banner__btn--accept").catch(() => {});
    await goTo(page, "explore", 0.5, 1500);
    await page.fill(".gr-field", "Tenzin");
    await page.waitForTimeout(400);
    await page.locator(".gr-results button").first().click();
    await page.waitForTimeout(800);
    R.cardWorks = await page.locator(".gr-card").isVisible();
    R.hint = await page.locator(".gr-hint").innerText();
    await shot(page, `nogl-${vp}-explore`);
    R.blankScreensBeforeNames = await page.evaluate(() => +(document.getElementById("gr-record").offsetTop / innerHeight).toFixed(1));
    console.log("nogl", vp, JSON.stringify(R));
    await ctx.close();
  }
  await browser.close();
}

// D. Deep links, refresh with a card open, Back.
if (run("links")) {
  const browser = await launch();
  res.links = {};
  for (const vp of ["laptop", "phone-portrait"]) {
    for (const h of ["#light-12", "#light-0", "#light-99999", "#light-abc", "#light-1265"]) {
      const logs = [];
      const { ctx, page } = await open(browser, VIEWPORTS[vp], o.url + h, { console: logs });
      await ready(page, 5000);
      const R = (res.links[`${vp} ${h}`] = { logs });
      R.at = await where(page);
      R.card = await page.locator(".gr-card").isVisible();
      R.cardNo = R.card ? await page.locator(".gr-card__num").innerText() : null;
      R.hashAfter = await page.evaluate(() => location.hash);
      if (h === "#light-12") {
        await page.click(".cookie-banner__btn--accept").catch(() => {});
        await page.waitForTimeout(500);
        await shot(page, `link-${vp}-12`);
        // Refresh with the card open
        await page.reload({ waitUntil: "load" });
        await ready(page, 5000);
        R.afterReload = { at: await where(page), card: await page.locator(".gr-card").isVisible() };
        // Choose another light, then press Back
        R.historyBefore = await page.evaluate(() => history.length);
        await page.fill(".gr-field", "Lhamo");
        await page.waitForTimeout(400);
        await page.locator(".gr-results button").nth(1).click();
        await page.waitForTimeout(1000);
        R.historyAfterChoosing = await page.evaluate(() => history.length);
        R.hashAfterChoosing = await page.evaluate(() => location.hash);
      }
      console.log("link", vp, h, JSON.stringify(R));
      await ctx.close();
    }
  }
  // Back from a chosen light, arriving from another page.
  {
    const { ctx, page } = await open(browser, VIEWPORTS.laptop, o.url.replace(/\/gratitude.*/, "/privacy"));
    await page.goto(o.url, { waitUntil: "load" });
    await ready(page, 2000);
    await page.click(".cookie-banner__btn--accept").catch(() => {});
    await goTo(page, "explore", 0.5, 4000);
    await page.fill(".gr-field", "Lhamo");
    await page.waitForTimeout(400);
    await page.locator(".gr-results button").first().click();
    await page.waitForTimeout(1000);
    await page.goBack({ waitUntil: "load" }).catch(() => {});
    await page.waitForTimeout(1500);
    res.links.backWithCardOpen = { url: page.url() };
    console.log("back", page.url());
    await ctx.close();
  }
  await browser.close();
}

// E. A hidden tab. Headless Chromium never marks a background page hidden, so two stand-ins:
// (1) document.hidden forced true for 6 s (the page's own skip, GratitudeStory.tsx:280);
// (2) the page frozen for 6 s through CDP (what a phone does to a background tab), then woken.
if (run("hidden")) {
  const browser = await launch();
  const { ctx, page } = await open(browser, VIEWPORTS.laptop, o.url);
  await ready(page);
  await goTo(page, "raise", 0.3, 4000);
  const R = (res.hidden = {});
  const d0 = await draws(page);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(6000);
  R.drawCallsWhileHidden6s = (await draws(page)) - d0;
  await page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
  const cdp = await ctx.newCDPSession(page);
  await shot(page, "hidden-0-before-freeze");
  const g0 = await page.evaluate(() => window.__f.gaps.length);
  await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
  await new Promise((r) => setTimeout(r, 6000));
  await cdp.send("Page.setWebLifecycleState", { state: "active" });
  await page.waitForTimeout(1500);
  R.afterFreeze = await page.evaluate((g0) => window.__f.gaps.slice(g0, g0 + 6).map((x) => x[1]), g0);
  await shot(page, "hidden-1-after-freeze");
  console.log("hidden", JSON.stringify(R));
  await ctx.close();
  await browser.close();
}

writeFileSync(join(out, `robust${o.only ? "-" + o.only : ""}.json`), JSON.stringify(res, null, 1));
