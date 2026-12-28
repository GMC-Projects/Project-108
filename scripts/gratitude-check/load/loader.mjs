// The loader (step 5b; components/gratitude/Loader.tsx and gate.ts). Production build.
//
//   node scripts/gratitude-check/load/loader.mjs --url http://localhost:3005/gratitude --mode first|return|cap|watchdog|nogl [--device "iPhone 15"] [--net 9] [--cpu 4] [--reduce 1] [--out DIR]
//
// first:    a first visit. When something first moves, the line all the way (does it ever go back,
//           or reach its end early?), Tab, the wheel and the keys meanwhile, the status line, the
//           focus after, every frame from the hand-off to 2 s past it, and whether the files the
//           line counts (page.tsx CRITICAL) are the ones fetched before the first scene frame.
// return:   a first visit, the browser closed, and the page opened again in the same profile: were
//           the words or line ever shown? --clear 1: the cache emptied between, the rest kept.
// cap:      as first, with --net slow enough to pass 10 s (default 3): the poster, then the scene.
//           --scroll 1: scrolled a screen down while the poster stands.
// watchdog: the critical files held back for good: the poster, the page readable, no error words.
//           --abort 1: they fail instead. --late 1: they come after all, 16 s in: the scene then
//           takes the poster's place. --hung 1: nothing is held, but the scene never says it can
//           be seen: only then is it the watchdog, not the cap, that opens the page.
// nogl:     no WebGL: the poster, and the page as it was.
//
// --cold 1 (first): every shader compiled cold, as on a visitor's first visit (parts/common.mjs).
// --consent 1: no cookie notice (it comes in with the night).
// --net: Mbit/s down (60 ms; 9 is the kit's Fast 4G; 0 for no limit). --cpu: slowdown. Writes
// loader-<mode>.json, stills, and for a hand-off its frames (handoff/, handoff-strip.jpg).
import { chromium, devices } from "playwright";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { coldBrowser } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir, needMainsPower, GPU, wait } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const mode = o.mode ?? "first";
const out = outDir(o, `loader-${mode}`);
const power = needMainsPower(o);
const net = Number(o.net ?? (mode === "cap" ? 3 : 9)), cpu = Number(o.cpu ?? 1);
const opts = o.device ? { ...devices[o.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete opts.defaultBrowserType;
if (o.reduce) opts.reducedMotion = "reduce";
const args = mode === "nogl" ? ["--disable-gpu", "--disable-3d-apis"] : GPU;
const profile = mkdtempSync(join(tmpdir(), "loader-"));
const res = { url, mode, when: new Date().toISOString(), power, device: o.device ?? "desktop", net, cpu, reduce: !!o.reduce };
const said = [];

const INIT = () => {
  const L = (window.__l = { first: 0, opening: 0, leaving: 0, posterOn: 0, line: [], gaps: [], status: [], shown: false, before: [] });
  let n = 0;
  const P = WebGL2RenderingContext.prototype;
  for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) { const f = P[k]; P[k] = function (...a) { if (++n === 40 && !L.first) { L.first = performance.now(); L.before = performance.getEntriesByType("resource").filter((e) => e.name.includes("/gratitude/")).map((e) => e.name.split("/gratitude/")[1]); } return f.apply(this, a); }; }
  addEventListener("gr:opening", () => (L.opening = performance.now()));
  let last = 0;
  const tick = (t) => {
    if (last) L.gaps.push([Math.round(performance.now()), Math.round(t - last)]);
    last = t;
    const el = document.querySelector(".gr-loader");
    if (el) {
      const fill = el.querySelector("[data-line=fill]"), words = el.querySelector(".gr-loader__words");
      const x = fill && getComputedStyle(fill).transform;
      if (!el.hidden) L.line.push([Math.round(performance.now()), x && x !== "none" ? +x.slice(7).split(",")[0] : 0]);
      if (words && getComputedStyle(words).display !== "none" && !el.hidden) L.shown = true;
      if (!L.leaving && el.classList.contains("is-leaving")) L.leaving = performance.now();
      if (!L.posterOn && document.querySelector(".gr-poster.is-on")) L.posterOn = performance.now();
      const s = document.querySelector(".gr-status")?.textContent;
      if (s !== L.status.at(-1)?.[1]) L.status.push([Math.round(performance.now()), s]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
async function visit() {
  const context = o.cold ? await (await coldBrowser()).newContext(opts) : await chromium.launchPersistentContext(profile, { args, ...opts });
  const page = await context.newPage();
  if (o.hung) await page.addInitScript(() => addEventListener("gr:opening", (e) => e.stopImmediatePropagation(), true));
  if (o.consent) await page.addInitScript(() => localStorage.setItem("p108_cookie_consent", "granted"));
  await page.addInitScript(INIT);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") said.push(`[${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => said.push(`[pageerror] ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  if (net) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (net * 1e6) / 8, uploadThroughput: 1.5e6 / 8 });
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  return { context, page, cdp };
}
/** Every frame the screen showed, as a film, from now on. */
async function film(cdp) {
  const shots = [];
  cdp.on("Page.screencastFrame", (f) => { shots.push({ t: f.metadata.timestamp * 1000, d: f.data }); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 900, maxHeight: 900 });
  return shots;
}
/** Its frames from a to b (ms on the page's clock): the mean light of each, the largest step, a strip. */
async function strip(shots, origin, a, b, name, every = 150) {
  const some = shots.map((s) => ({ ...s, at: s.t - origin })).filter((s) => s.at >= a && s.at <= b);
  if (some.length < 2) return null;
  const small = await Promise.all(some.map((s) => sharp(Buffer.from(s.d, "base64")).resize(64).removeAlpha().raw().toBuffer()));
  const mean = small.map((r) => r.reduce((x, y) => x + y, 0) / r.length);
  let step = 0;
  for (let i = 1; i < small.length; i++) { let d = 0; for (let k = 0; k < small[i].length; k++) d += Math.abs(small[i][k] - small[i - 1][k]); step = Math.max(step, d / small[i].length); }
  const pick = [];
  for (let t = a; t <= b; t += every) { const s = some.filter((x) => x.at <= t).at(-1) ?? some[0]; pick.push([t, s]); }
  const phone = !!o.device, w = phone ? 150 : 300, cols = phone ? 12 : 6;
  const tiles = await Promise.all(pick.map(([, s]) => sharp(Buffer.from(s.d, "base64")).resize({ width: w }).toBuffer({ resolveWithObject: true })));
  const h = tiles[0].info.height, H = h + 20;
  const label = (t) => Buffer.from(`<svg width="${w}" height="20"><text x="4" y="14" font-family="Helvetica" font-size="12" fill="#F2E9D8">${t}</text></svg>`);
  await sharp({ create: { width: w * cols, height: H * Math.ceil(tiles.length / cols), channels: 3, background: "#2D1419" } })
    .composite(tiles.flatMap((t, i) => [{ input: label(`${Math.round(pick[i][0] - a)} ms`), left: (i % cols) * w, top: Math.floor(i / cols) * H }, { input: t.data, left: (i % cols) * w, top: Math.floor(i / cols) * H + 20 }]))
    .jpeg({ quality: 90 }).toFile(join(out, `${name}-strip.jpg`));
  mkdirSync(join(out, name), { recursive: true });
  some.forEach((s) => writeFileSync(join(out, name, `${String(Math.round(s.at)).padStart(6, "0")}.jpg`), Buffer.from(s.d, "base64")));
  return { frames: some.length, meanFrom: +mean[0].toFixed(1), meanTo: +mean.at(-1).toFixed(1), brightest: +Math.max(...mean).toFixed(1), darkest: +Math.min(...mean).toFixed(1), largestStep: +step.toFixed(1) };
}
const focus = (page) => page.evaluate(() => { const e = document.activeElement; return `${e.tagName.toLowerCase()}${e.className ? "." + String(e.className).split(" ")[0] : ""}`; });
const state = (page) => page.evaluate(() => ({ loader: !!document.querySelector(".gr-loader:not([hidden])"), inert: document.querySelector(".gr-behind")?.inert, overflow: getComputedStyle(document.body).overflowY, y: scrollY, posterUp: !!document.querySelector(".gr-poster.is-on:not([hidden])"), notice: (() => { const n = document.querySelector(".cookie-banner"); return n ? (n.inert ? "inert" : "in use") : "none"; })() }));
const errorWords = (page) => page.evaluate(() => document.body.innerText.match(/.*\b(error|failed|could not|unavailable|went wrong|sorry)\b.*/gi) ?? []);

let { context, page, cdp } = await visit();
if (mode === "return") {
  await page.goto(url, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__l?.leaving && performance.getEntriesByName("gr:in").length, null, { timeout: 180000, polling: 250 });
  res.first = await page.evaluate(() => ({ firstFrame: Math.round(__l.first), leaving: Math.round(__l.leaving), shown: __l.shown }));
  if (o.clear) await cdp.send("Network.clearBrowserCache");
  await wait(1000);
  await context.close();
  ({ context, page, cdp } = await visit());
}
let letGo = false;
if (mode === "watchdog" && !o.hung) await page.route((u) => /\/gratitude\/.+\.(glb|bin|webp|wasm)$/.test(u.pathname) && !/poster/.test(u.pathname), (r) => (o.abort ? r.abort() : new Promise((go) => { const t = setInterval(() => { if (letGo) { clearInterval(t); go((o.late ? r.continue() : r.abort()).catch(() => {})); } }, 200); })));
const shots = await film(cdp);
await page.goto(url, { waitUntil: "commit" });
const origin = await page.evaluate(() => performance.timeOrigin);

// While it loads: Tab, the keys and the wheel.
if (mode === "first" || mode === "cap") {
  await page.waitForSelector(".gr-loader");
  await wait(net ? 1800 : 150);
  const got = [];
  for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); got.push(await focus(page)); }
  await page.keyboard.press("PageDown"); await page.keyboard.press("End");
  if (!o.device) { await page.mouse.move(600, 400); await page.mouse.wheel(0, 900); }
  await wait(200);
  res.during = { tab: got, ...(await state(page)) };
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const ax = nodes.filter((n) => !n.ignored);
  res.during.axStatus = ax.some((n) => n.role?.value === "status");
  res.during.axNames = ax.filter((n) => ["link", "button", "searchbox", "heading", "textbox"].includes(n.role?.value)).map((n) => `${n.role.value}: ${n.name?.value}`);
  await page.screenshot({ path: join(out, "loader.png") });
}
if (o.scroll) { await page.waitForFunction(() => window.__l.posterOn, null, { timeout: 60000, polling: 100 }); await wait(1500); await page.mouse.wheel(0, 1300); await wait(1500); await page.screenshot({ path: join(out, "scrolled.png") }); }
const ends = mode === "watchdog" || mode === "nogl" ? () => window.__l.leaving : () => window.__l.opening;
await page.waitForFunction(ends, null, { timeout: 240000, polling: 100 });

if (o.late) { await wait(6000); letGo = true; await page.waitForFunction(() => window.__l.opening, null, { timeout: 60000, polling: 100 }); }
await wait(4200);
const l = await page.evaluate(() => window.__l);
const line = l.line.filter(([t]) => !l.opening || t <= l.opening);
res.words = l.shown;
res.firstSceneFrameMs = Math.round(l.first);
res.openingMs = Math.round(l.opening);
res.loaderLeavesMs = Math.round(l.leaving);
res.posterMs = Math.round(l.posterOn);
res.lineWentBack = l.line.some(([, v], i) => i && v < l.line[i - 1][1] - 0.001);
res.lineBeforeOpening = Math.max(0, ...line.map((x) => x[1]));
res.line = l.line.filter((_, i) => i % 12 === 0);
res.status = l.status;
const T = l.leaving, seen = l.opening && l.posterOn ? l.opening : T;
res.longestFrameAfter = Math.max(0, ...l.gaps.filter(([t]) => t > seen && t < seen + 1200 + 2000).map((g) => g[1]));
res.framesOver50After = l.gaps.filter(([t, g]) => g > 50 && t > seen && t < seen + 3200).map(([t, g]) => [Math.round(t - seen), g]);
// (Under the loader: from the first scene frame to the hand-off.)
res.framesOver50Under = l.gaps.filter(([t, g]) => g > 50 && t > l.first && t <= seen).map(([t, g]) => [Math.round(t - seen), g]);
// The first movement: the first frame the screen showed that differs from the one before it.
const early = shots.filter((s) => s.t - origin < 3000);
const px = await Promise.all(early.map((s) => sharp(Buffer.from(s.d, "base64")).removeAlpha().raw().toBuffer()));
const moves = early.map((s, i) => (i && px[i].length === px[i - 1].length && !px[i].equals(px[i - 1]) ? Math.round(s.t - origin) : 0)).filter((t) => t > 0);
res.firstShown = early.length ? Math.round(early[0].t - origin) : null;
res.movesAt = moves.slice(0, 6);
res.after = { focus: await focus(page), ...(await state(page)), errorWords: await errorWords(page) };
await page.keyboard.press("Tab");
res.after.nextTab = await focus(page);
if (l.opening) res.handoff = await strip(shots, origin, seen - 200, seen + 1700, "handoff");
if (l.posterOn && l.opening) res.toPoster = await strip(shots, origin, T - 200, T + 1500, "poster");
if (mode === "first") {
  const want = await page.evaluate(() => [...document.scripts].map((s) => s.textContent).find((t) => t.includes("only-if-cached") && t.startsWith("document.")));
  const list = JSON.parse(want.slice(want.lastIndexOf("([{") + 1, want.lastIndexOf(",0)")));
  const small = await page.evaluate(() => Math.min(innerWidth, innerHeight) < 700);
  const names = list.filter((f) => !f.on || (f.on === "phone") === small).map((f) => f.file);
  const got = [...new Set(l.before)].filter((n) => !n.startsWith("poster"));
  res.critical = { listed: names.length, fetched: got.length, listedNotFetched: names.filter((n) => !got.includes(n)), fetchedNotListed: got.filter((n) => !names.includes(n)) };
}
await page.screenshot({ path: join(out, "after.png") });
if (mode === "watchdog" || mode === "nogl") {
  // Readable: the names, by the scroll.
  await page.evaluate(() => document.querySelector("#gr-record").scrollIntoView());
  await wait(600);
  await page.screenshot({ path: join(out, "names.png") });
}
res.console = said;
writeFileSync(join(out, `loader-${mode}.json`), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ ...res, url: undefined, power: undefined, line: undefined, when: undefined }, null, 1));
letGo = true;
await (o.cold ? context.browser() : context).close();
rmSync(profile, { recursive: true, force: true });
