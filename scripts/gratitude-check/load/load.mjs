// Loading (Audit C §4, §7.2, §8). Production build.
//
//   node scripts/gratitude-check/load/load.mjs --url http://localhost:3005/gratitude --mode phone|vitals|stalls [--out DIR]
//
// phone:  iPhone 15 on Fast 4G (9 Mbit/s down, 60 ms) with 4x CPU slowdown, cold cache.
//         A still every ~2 s until the first scene frame, then each second for 4 s
//         (film-phone/), then interactions for INP. Reports first scene frame (s), MB,
//         FCP, LCP, CLS, TBT, longest task, INP.
// vitals: the same on desktop (no throttling) and then the phone run.
// stalls: fresh load, then the chapters in order at a steady pace; every frame over 50 ms
//         with its shader compiles and texture uploads, and for each step (chapter at a
//         quarter) its longest frame and the compiles and uploads while it showed
//         (`steps`; the first, "load", runs to the first scene frame and 1.5 s past it).
//         --device "iPhone 15" for a phone (default desktop 1440x900 @2).
//         --cold 1: every shader compiled cold, as on a visitor's first visit (without it,
//         a shader compiled in any earlier run costs almost nothing: parts/common.mjs
//         coldBrowser). Use it for step 5a's stall checks.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, wait, coldBrowser } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir, needMainsPower, waveMarks } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const power = needMainsPower(o);
const mode = o.mode ?? "phone";
const out = outDir(o, `load-${mode}`);
const VITALS = () => {
  window.__v = { lcp: [], cls: 0, shifts: [], long: [], events: [], fcp: null };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp.push({ t: e.startTime, size: e.size, el: e.element?.tagName + "." + (e.element?.className || "") }); }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__v.cls += e.value; window.__v.shifts.push({ t: e.startTime, v: e.value }); } }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.long.push({ t: e.startTime, d: e.duration }); }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__v.events.push({ name: e.name, d: e.duration, t: e.startTime }); }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__v.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
};

if (mode === "stalls") {
  // Fresh load, then walk the chapters in order at a steady pace; list long frames and their causes.
  const own = o.cold === "1" ? await coldBrowser() : undefined;
  const { browser, page, errors } = await openPage({ url: null, scale: 2, device: o.device, freeze: false, browser: own });
  await page.goto(url);
  await page.waitForFunction(() => window.__c && window.__c.frames.some((f) => Object.keys(f.parts).length > 3), null, { timeout: 240000 });
  const t0 = await page.evaluate(() => window.__c.frames.length);
  const marks = [];
  for (const c of ["open", "timeline", "close", "raise", "noon", "lights", "explore", "many"]) {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      marks.push({ at: `${c}:${p}`, frame: await page.evaluate(() => window.__c.frames.length) });
      await goTo(page, c, p);
      await wait(1200);
    }
  }
  const r = await page.evaluate(([t0, marks]) => {
    const c = window.__c;
    const fr = c.frames;
    const long = [];
    for (let i = Math.max(1, t0 - 400); i < fr.length; i++) {
      const dt = fr[i].ts - fr[i - 1].ts;
      if (dt < 50) continue;
      const f = fr[i - 1]; // the frame that ran long is the one before the gap
      const ups = c.uploads.slice(f.up0, fr[i].up0);
      const comp = c.compiles.slice(f.c0, fr[i].c0);
      let at = "load";
      for (const m of marks) if (i - 1 >= m.frame) at = m.at;
      long.push({ i, at, gapMs: Math.round(dt), jsMs: Math.round(f.js), firstUse: f.firstUse, compiles: comp.length, compileMs: Math.round(comp.reduce((a, x) => a + x.ms, 0)), links: comp.filter((x) => x.kind === "link").map((x) => x.part), uploads: ups.length, uploadMB: +(ups.reduce((a, x) => a + x.bytes, 0) / 1048576).toFixed(1), uploadMs: Math.round(ups.reduce((a, x) => a + x.ms, 0)) });
    }
    const allUps = c.uploads.map((u) => ({ ...u, mb: +(u.bytes / 1048576).toFixed(2) }));
    const firstScene = fr.findIndex((f) => Object.keys(f.parts).length > 3);
    // Per step: from its mark to the next (the first, "load", from just after the first
    // scene frame). A frame's work shows as the gap after it (as in long, above).
    const bounds = [{ at: "load", frame: firstScene + 1 }, ...marks, { at: "end", frame: fr.length - 1 }];
    const steps = [];
    for (let k = 0; k < bounds.length - 1; k++) {
      const a = bounds[k].frame, b = bounds[k + 1].frame;
      let maxGap = 0, over33 = 0;
      for (let i = a + 1; i <= b; i++) {
        const dt = fr[i].ts - fr[i - 1].ts;
        maxGap = Math.max(maxGap, dt);
        if (dt > 33.4) over33++;
      }
      const comp = c.compiles.slice(fr[a].c0, fr[b].c0);
      const ups = c.uploads.slice(fr[a].up0, fr[b].up0);
      steps.push({ at: bounds[k].at, maxGapMs: Math.round(maxGap), framesOver33: over33, links: comp.filter((x) => x.kind === "link").length, linked: comp.filter((x) => x.kind === "link").map((x) => x.part), uploads: ups.length, uploadMB: +(ups.reduce((s, x) => s + x.bytes, 0) / 1048576).toFixed(1) });
    }
    // The first scene frame: its time (the gap after it), JS, and the compiles and uploads in it.
    const f0 = fr[firstScene], f1 = fr[firstScene + 1];
    const first = f0 && f1 ? { gapMs: Math.round(f1.ts - f0.ts), jsMs: Math.round(f0.js), links: c.compiles.slice(f0.c0, f1.c0).filter((x) => x.kind === "link").length, compiles: f1.c0 - f0.c0, uploads: f1.up0 - f0.up0, uploadMB: +(c.uploads.slice(f0.up0, f1.up0).reduce((s, x) => s + x.bytes, 0) / 1048576).toFixed(1) } : null;
    return { long, steps, first, uploadsTotal: allUps.length, uploadMsTotal: Math.round(allUps.reduce((a, u) => a + u.ms, 0)), biggestUploads: allUps.sort((a, b) => b.ms - a.ms).slice(0, 15), compilesTotal: c.compiles.length, compileMsTotal: Math.round(c.compiles.reduce((a, x) => a + x.ms, 0)), firstSceneFrameAt: fr[firstScene]?.ts };
  }, [t0, marks]);
  const waves = await waveMarks(page);
  console.log("waves (ms):", JSON.stringify(Object.fromEntries(Object.entries(waves).map(([k, w]) => [k, w.list ? [w.start, w.files, w.in] : w]))));
  writeFileSync(join(out, "stalls.json"), JSON.stringify({ url, when: new Date().toISOString(), power, device: o.device ?? "desktop", cold: o.cold === "1", ...r, waves, errors }, null, 1));
  console.log(JSON.stringify({ first: r.first, long: r.long.length, uploadsTotal: r.uploadsTotal, uploadMsTotal: r.uploadMsTotal, compilesTotal: r.compilesTotal, compileMsTotal: r.compileMsTotal }));
  for (const l of r.long) console.log(JSON.stringify(l));
  for (const x of r.steps) console.log(`${x.at.padEnd(14)} longest ${String(x.maxGapMs).padStart(4)} ms  over 33: ${x.framesOver33}  links ${x.links}  uploads ${x.uploads} (${x.uploadMB} MB)`);
  console.log("wrote", join(out, "stalls.json"));
  await browser.close();
}

if (mode === "phone" || mode === "vitals") {
  const runs = mode === "phone" ? [["phone", "iPhone 15", 4, true]] : [["desktop", null, 1, false], ["phone", "iPhone 15", 4, true]];
  const res = { url, when: new Date().toISOString(), power, network: "Fast 4G: 9 Mbit/s down, 1.5 up, 60 ms", runs: {} };
  for (const [tag, device, cpu, throttle] of runs) {
    const { browser, context, page, errors } = await openPage({ url: null, scale: 2, device: device ?? undefined, freeze: false });
    await page.addInitScript(VITALS);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (throttle) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9 * 1e6) / 8, uploadThroughput: (1.5 * 1e6) / 8 });
    if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    let bytes = 0;
    cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
    const dir = join(out, `film-${tag}`);
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: "commit" });
    const film = [];
    let firstFrame = null;
    for (let k = 0; k < 90; k++) {
      const s = (Date.now() - t0) / 1000;
      const st = await page.evaluate(() => ({ drawn: !!(window.__c && window.__c.frames.some((f) => Object.keys(f.parts).length > 3)), canvas: !!document.querySelector("canvas.gr-stage") })).catch(() => ({}));
      if (st.drawn && firstFrame == null) firstFrame = s;
      if (k % 2 === 0 || (st.drawn && film.length < 40)) {
        const f = join(dir, `t${s.toFixed(1).padStart(5, "0")}.jpg`);
        await page.screenshot({ path: f, type: "jpeg", quality: 60 }).catch(() => {});
        film.push({ s: +s.toFixed(1), drawn: !!st.drawn, mb: +(bytes / 1e6).toFixed(2) });
      }
      if (firstFrame != null && s > firstFrame + 4) break;
      await wait(1000);
    }
    // Interactions for INP: type in the search (it must be on screen), a click on the canvas, a key.
    await goTo(page, "explore", 0.3);
    await wait(2500);
    await page.click("#gr-search").catch(() => {});
    await page.keyboard.type("Pema", { delay: 120 });
    await wait(800);
    await page.mouse.click(device ? 196 : 900, device ? 300 : 450);
    await wait(800);
    await page.keyboard.press("PageDown");
    await wait(1500);
    const v = await page.evaluate(() => {
      const v = window.__v;
      const fcp = v.fcp ?? 0;
      const tbt = v.long.filter((l) => l.t >= fcp).reduce((a, l) => a + Math.max(0, l.d - 50), 0);
      const inp = v.events.reduce((a, e) => Math.max(a, e.d), 0);
      return { fcp: Math.round(fcp), lcp: v.lcp.at(-1), cls: +v.cls.toFixed(4), shifts: v.shifts.length, tbtMs: Math.round(tbt), longTasks: v.long.length, longest: Math.round(Math.max(0, ...v.long.map((l) => l.d))), inpMs: Math.round(inp), events: v.events.slice(-12) };
    });
    res.runs[tag] = { device: device ?? "desktop 1440x900 @2", cpuSlowdown: cpu, throttled: throttle, firstSceneFrameS: firstFrame, mb: +(bytes / 1e6).toFixed(2), film, vitals: v, errors };
    console.log(tag, JSON.stringify({ firstSceneFrameS: firstFrame, mb: res.runs[tag].mb, ...v, events: undefined }));
    await browser.close();
  }
  writeFileSync(join(out, `load-${mode}.json`), JSON.stringify(res, null, 1));
  console.log("wrote", join(out, `load-${mode}.json`));
}
