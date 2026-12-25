// The waves that stream in after the opening (step 5a-2; the table: components/gratitude/core/waves.ts).
// Production build. One question a run:
//
//   node scripts/gratitude-check/load/waves.mjs --url http://localhost:3005/gratitude --mode walk|fade|fail|loss|return|workers [--out DIR]
//
// walk:    iPhone 15, Fast 4G, 4x CPU, cold cache. From the first scene frame the page is scrolled
//          at --pace screens a second (default 0.6, a reader's; 3 is a fast one; "jump" goes
//          straight to the last chapter). For each wave: when it was asked for, had its files, was
//          in, and when the reader reached its first chapter. Stops once every wave is in (the
//          chapters after that are worked out from the pace).
// fade:    --at chapter:p --hold a,b: the files whose names hold those words are kept back until
//          the page stands there, then let go; a frame about every 60 ms while the part comes in
//          (fade-*/, and strip.jpg of eight). Desktop, or --device.
// fail:    --hold a,b: those files fail (aborted). Walks the 12 points; says what was left out,
//          any words on the page about it, the console, and takes a still at each.
// loss:    Fast 4G. The context lost and restored while the waves are coming (at --after ms from
//          the first frame, default 1200), then: is every part in, and was any file fetched twice?
// return:  leaves by the Home link and comes back: what the return visit asked the network for,
//          how many bytes of files came, and how many the server only confirmed unchanged (304s,
//          counted as they came over the wire: step 5c). --walk 1 reads the 12 points through
//          first. --fresh 1: not Back, but the browser closed and the page opened anew in the same
//          profile. --touch FILE[,FILE]: a byte added to each between the visits, as a deploy
//          would change them (a scratch clone's files only: refused inside this repo).
// workers: what each decoder worker holds while it lives (its WebAssembly memory and JS heap).
import { chromium, devices } from "playwright";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, sep } from "node:path";
import sharp from "sharp";
import { ROOT, parseArgs, needUrl, outDir, needMainsPower, GPU, POINTS, slug, wait, arrived, waveMarks } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const mode = o.mode ?? "walk";
const out = outDir(o, `waves-${mode}`);
const phone = mode === "walk" || !!o.device;
const dev = o.device ?? "iPhone 15";
const held = (o.hold ?? "").split(",").filter(Boolean);
const touch = (o.touch ?? "").split(",").filter(Boolean).map((f) => realpathSync(f));
if (touch.some((f) => f.startsWith(realpathSync(ROOT) + sep))) { console.error("--touch changes the file: pass one in a scratch clone, not in this repo."); process.exit(2); }
const CHAPTERS = ["open", "timeline", "close", "raise", "noon", "lights", "explore", "many"];

const ctxOpts = phone ? { ...devices[dev] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete ctxOpts.defaultBrowserType;
// (return: a profile on disk, as a visitor's: a private window's cache is small, and in memory.)
const profile = mode === "return" ? mkdtempSync(join(tmpdir(), "waves-")) : null;
const browser = profile ? null : await chromium.launch({ args: GPU });
let context = profile ? await chromium.launchPersistentContext(profile, { args: GPU, ...ctxOpts }) : await browser.newContext(ctxOpts);
let page = await context.newPage();
const msgs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") msgs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => msgs.push(`[pageerror] ${e.message}`));
const got = new Map();
page.on("request", (r) => { const n = new URL(r.url()).pathname; if (n.includes("/gratitude/") || n.endsWith("Mandala.webp")) got.set(n, (got.get(n) ?? 0) + 1); });
const INIT = () => {
  try { localStorage.setItem("p108_cookie_consent", "denied"); } catch {}
  // The first scene frame: the first frame with more than three draws into WebGL.
  window.__first = 0;
  let n = 0;
  const P = WebGL2RenderingContext.prototype;
  for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) { const f = P[k]; P[k] = function (...a) { if (++n === 40 && !window.__first) window.__first = performance.now(); return f.apply(this, a); }; }
};
await page.addInitScript(INIT);
if (mode === "workers")
  await page.addInitScript(() => {
    const W = window.Worker;
    const before = `(() => { const mems = new Set(); const see = (r) => { for (const v of Object.values((r.instance ?? r).exports)) if (v instanceof WebAssembly.Memory) mems.add(v); return r; };
      const i = WebAssembly.instantiate; WebAssembly.instantiate = (...a) => { for (const m of Object.values(a[1] ?? {})) for (const v of Object.values(m)) if (v instanceof WebAssembly.Memory) mems.add(v); return i(...a).then(see); };
      if (WebAssembly.instantiateStreaming) { const s = WebAssembly.instantiateStreaming; WebAssembly.instantiateStreaming = (...a) => s(...a).then(see); }
      self.__wasmBytes = () => [...mems].reduce((a, m) => a + m.buffer.byteLength, 0); })();\n`;
    window.Worker = class extends W {
      constructor(u, op) {
        const x = new XMLHttpRequest(); x.open("GET", u, false); x.send();
        super(URL.createObjectURL(new Blob([before, x.responseText], { type: "text/javascript" })), op);
      }
    };
  });
let cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
/** (return) Every scene file's answer from now on, as it came over the wire: Chrome shows the
    page a 304 as the kept file's own 200, so the status is taken from the raw headers. */
function listen() {
  const files = new Map(), raw = new Map();
  const v = { pageBytes: 0 };
  cdp.on("Network.responseReceivedExtraInfo", (e) => raw.set(e.requestId, e.statusCode));
  cdp.on("Network.responseReceived", (e) => { if (/\/gratitude\/|Mandala/.test(e.response.url)) files.set(e.requestId, { name: new URL(e.response.url).pathname, cache: e.response.fromDiskCache || e.response.fromPrefetchCache, length: Number(e.response.headers["Content-Length"] ?? e.response.headers["content-length"] ?? 0) }); });
  cdp.on("Network.loadingFinished", (e) => { const f = files.get(e.requestId); if (f) f.wire = e.encodedDataLength; else v.pageBytes += e.encodedDataLength; });
  v.sum = () => {
    const all = [...files].map(([id, f]) => ({ ...f, status: raw.get(id) ?? "no request", wire: f.wire ?? 0 }));
    const fetched = all.filter((f) => f.status === 200 && f.wire > 0);
    const how = {};
    for (const f of all) how[f.status] = (how[f.status] ?? 0) + 1;
    return { files: all.length, fetchedBytes: fetched.reduce((a, f) => a + f.wire, 0), confirmed304: how[304] ?? 0, wire304Bytes: all.filter((f) => f.status === 304).reduce((a, f) => a + f.wire, 0), pageBytes: v.pageBytes, how, fetched: fetched.map((f) => ({ name: f.name, wire: f.wire, length: f.length })) };
  };
  return v;
}
const visit1 = mode === "return" ? listen() : null;
if (mode === "walk" || mode === "loss") {
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
}
if (mode === "walk") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
let letGo = () => {};
if (held.length) {
  const gate = new Promise((r) => (letGo = r));
  await page.route((u) => held.some((h) => u.pathname.includes(h)), async (r) => { if (mode === "fail") return r.abort(); await gate; await r.continue(); });
}
const place = (c, p) => page.evaluate(([c, p]) => { const e = document.querySelector(`[data-ch="${c}"]`); return Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * p); }, [c, p]);
const go = async (c, p) => page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await place(c, p));
const res = { url, mode, when: new Date().toISOString(), device: phone ? dev : "desktop" };

await page.goto(url, { waitUntil: "commit" });
await page.waitForFunction(() => window.__first > 0, null, { timeout: 180000, polling: 50 });

if (mode === "walk") {
  res.power = needMainsPower(o);
  res.pace = o.pace ?? "0.6";
  const jump = res.pace === "jump";
  const t = await page.evaluate(([CH, pace]) => {
    const y = CH.map((c) => document.querySelector(`[data-ch="${c}"]`).offsetTop);
    const t0 = performance.now();
    const end = document.querySelector(`[data-ch="many"]`);
    if (pace === "jump") scrollTo({ top: end.offsetTop + (end.offsetHeight - innerHeight) * 0.9, behavior: "instant" });
    else {
      const step = () => { scrollTo({ top: Math.min(end.offsetTop + end.offsetHeight - innerHeight, ((performance.now() - t0) / 1000) * pace * innerHeight), behavior: "instant" }); requestAnimationFrame(step); };
      step();
    }
    return { first: window.__first, t0, h: innerHeight, y };
  }, [CHAPTERS, jump ? "jump" : Number(res.pace)]);
  await arrived(page);
  const w = await waveMarks(page);
  const reached = (c) => (jump ? t.t0 : t.t0 + (t.y[CHAPTERS.indexOf(c)] / t.h / Number(res.pace)) * 1000);
  const at = { people: "timeline", ground: "timeline", mandala: "raise", chortens: "many" };
  res.firstSceneFrameMs = Math.round(t.first);
  res.waves = Object.entries(at).map(([id, c]) => ({ wave: id, chapter: c, askedMs: w[id].start, filesMs: w[id].files, inMs: w[id].in, reachedMs: Math.round(reached(c)), aheadMs: Math.round(reached(c) - w[id].in) }));
  console.log(`pace ${res.pace}, first scene frame ${res.firstSceneFrameMs} ms, all in ${w.all} ms`);
  for (const x of res.waves) console.log(`${x.wave.padEnd(9)} asked ${x.askedMs}  files ${x.filesMs}  in ${x.inMs}  ${x.chapter} reached ${x.reachedMs}: ${x.aheadMs >= 0 ? `${x.aheadMs} ms before` : `${-x.aheadMs} ms AFTER`}`);
}

if (mode === "fade") {
  const [c, p] = (o.at ?? "many:0.7").split(":");
  await go(c, Number(p));
  await wait(3500);
  const dir = join(out, `fade-${slug(`${c}-${p}`)}`);
  mkdirSync(dir, { recursive: true });
  const shots = [];
  cdp.on("Page.screencastFrame", (f) => { shots.push({ t: f.metadata.timestamp, d: f.data }); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 900, maxHeight: 900 });
  await wait(500);
  letGo();
  await arrived(page);
  await cdp.send("Page.stopScreencast");
  // The part comes in where the picture changes most: eight frames across that second.
  const raw = await Promise.all(shots.map((s) => sharp(Buffer.from(s.d, "base64")).resize(160).greyscale().raw().toBuffer()));
  const last = raw.at(-1);
  const off = raw.map((r) => { let a = 0; for (let i = 0; i < r.length; i++) a += Math.abs(r[i] - last[i]); return a / r.length; });
  const from = off[0];
  const a = Math.max(0, off.findIndex((v) => v < from * 0.93) - 2);
  const b = Math.min(shots.length - 1, off.findIndex((v) => v < from * 0.12) + 2);
  const pick = [...new Set(Array.from({ length: 8 }, (_, i) => Math.round(a + ((b - a) * i) / 7)))];
  const tiles = await Promise.all(pick.map((i) => sharp(Buffer.from(shots[i].d, "base64")).resize({ width: phone ? 240 : 480 }).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true })));
  const { width: tw, height: th } = tiles[0].info;
  const cols = phone ? 8 : 4;
  await sharp({ create: { width: tw * cols, height: th * Math.ceil(tiles.length / cols), channels: 3, background: "#000" } }).composite(tiles.map((t, i) => ({ input: t.data, left: (i % cols) * tw, top: Math.floor(i / cols) * th }))).jpeg({ quality: 88 }).toFile(join(dir, "strip.jpg"));
  res.strip = pick.map((i) => Math.round((shots[i].t - shots[a].t) * 1000));
  console.log("strip (ms):", res.strip.join(" "), join(dir, "strip.jpg"));
}

if (mode === "fail") {
  await arrived(page);
  res.without = (await waveMarks(page)).without ?? [];
  const words = () => page.evaluate(() => document.body.innerText);
  res.words = (await words()).match(/.*\b(error|failed|could not|unavailable|went wrong)\b.*/gi) ?? [];
  for (const [c, p] of POINTS) { await go(c, p); await wait(900); await page.screenshot({ path: join(out, `${slug(held.join("-"))}-${c}-${p}.jpg`), type: "jpeg", quality: 75 }); }
  console.log(`held ${held}: left out ${JSON.stringify(res.without)}, words about it ${res.words.length}, console ${JSON.stringify(msgs)}`);
}

if (mode === "loss") {
  await wait(Number(o.after ?? 1200));
  const before = await waveMarks(page);
  await page.evaluate(() => { const g = document.querySelector("canvas.gr-stage").getContext("webgl2"); (window.__x = g.getExtension("WEBGL_lose_context")).loseContext(); });
  await wait(1500);
  await page.evaluate(() => window.__x.restoreContext());
  await arrived(page);
  const w = await waveMarks(page);
  const ids = ["ground", "people", "mandala", "chortens"];
  res.inAtLoss = ids.filter((id) => before[id]?.in);
  res.inAfter = ids.filter((id) => w[id]?.in);
  res.without = w.without ?? [];
  res.twice = [...got].filter(([, n]) => n > 1);
  for (const [c, p] of POINTS) { await go(c, p); await wait(900); await page.screenshot({ path: join(out, `loss-${c}-${p}.jpg`), type: "jpeg", quality: 75 }); }
  console.log(`in at the loss: ${res.inAtLoss.join(" ") || "none"}; in after: ${res.inAfter.join(" ")}; left out: ${res.without.length}; fetched twice: ${JSON.stringify(res.twice)}; console ${JSON.stringify([...new Set(msgs)])}`);
}

if (mode === "return") {
  await wait(15000); // (every wave in; the same wait whatever the build)
  // (--walk 1: the 12 points read through first, as a visitor would.)
  if (o.walk === "1") for (const [c, p] of POINTS) { await go(c, p); await wait(1500); }
  const first = { ...visit1.sum(), firstSceneFrameMs: Math.round(await page.evaluate(() => window.__first)) };
  if (o.fresh === "1") {
    await context.close(); // (everything kept is written to the profile as it closes)
    context = await chromium.launchPersistentContext(profile, { args: GPU, ...ctxOpts });
    page = await context.newPage();
    await page.addInitScript(INIT);
    cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
  } else {
    await (await page.$("a.home-link, a[href='/']")).click();
    await page.waitForURL((u) => !u.pathname.includes("gratitude"));
    await wait(Number(o.away ?? 2000));
    // (--gc 1: memory cleared up while away, as a browser may at any time.)
    if (o.gc === "1") await cdp.send("HeapProfiler.collectGarbage");
    await page.evaluate(() => { performance.clearMarks(); window.__first = 0; });
  }
  for (const f of touch) appendFileSync(f, "\0");
  const visit2 = listen();
  if (o.fresh === "1") await page.goto(url, { waitUntil: "commit" });
  else await page.goBack();
  await wait(12000);
  const again = { ...visit2.sum(), firstSceneFrameMs: Math.round(await page.evaluate(() => window.__first)), allIn: !!(await waveMarks(page)).all };
  Object.assign(res, { fresh: o.fresh === "1", walked: o.walk === "1", touched: touch.map((f) => ({ file: basename(f), bytesNow: statSync(f).size })), first, again });
  console.log(`first visit: ${first.files} scene files, ${first.fetchedBytes} bytes, first scene frame ${first.firstSceneFrameMs} ms`);
  console.log(`${res.fresh ? "fresh" : "return"} visit: ${again.files} scene files asked for, ${again.fetchedBytes} bytes fetched again, ${again.confirmed304} answered 304 (${again.wire304Bytes} bytes of headers); answers ${JSON.stringify(again.how)}; the page itself ${again.pageBytes} bytes; all in again: ${again.allIn}`);
  for (const f of again.fetched) console.log(`  fetched ${f.name} ${f.wire} (length ${f.length})`);
  if (touch.length) console.log(`touched: ${JSON.stringify(res.touched)}`);
}

if (mode === "workers") {
  await arrived(page);
  res.workers = await Promise.all(page.workers().map(async (w) => ({ wasmMB: +((await w.evaluate(() => self.__wasmBytes?.() ?? -1)) / 1048576).toFixed(1), kind: await w.evaluate(() => (typeof DracoDecoderModule !== "undefined" ? "draco" : "ktx2")) })));
  console.log(JSON.stringify(res.workers), "together", res.workers.reduce((a, w) => a + w.wasmMB, 0).toFixed(1), "MB");
}
res.console = msgs;
writeFileSync(join(out, `waves-${mode}${o.pace ? `-${o.pace}` : ""}.json`), JSON.stringify(res, null, 1));
await (browser ?? context).close();
if (profile) rmSync(profile, { recursive: true, force: true });
