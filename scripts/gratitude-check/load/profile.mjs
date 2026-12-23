// Where a long frame's JS time goes (step 5a-1). Walks the chapters as `load.mjs --mode stalls`
// does (fresh load, every chapter at quarter steps, 1.2 s apart) and records a CPU profile
// around the moves named in --at, then lists, for each, the frames over 50 ms and the
// functions with the most time in that window: self time, and total time with its stack.
// Best on the dev server (3006), where names are not minified; the stalls' sizes are then
// dev's, not production's.
//
// --cold 1: shaders compiled cold (parts/common.mjs coldBrowser).
//
//   node scripts/gratitude-check/load/profile.mjs --url http://localhost:3006/gratitude --at open:1,many:0 [--device "iPhone 15"] [--cold 1] [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, wait, coldBrowser } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir, slug } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const out = outDir(o, "profile");
const at = new Set(String(o.at ?? "open:1,many:0").split(","));
const tag = o.device ? slug(o.device) : "desktop";

const own = o.cold === "1" ? await coldBrowser() : undefined;
const { browser, page, errors } = await openPage({ url: null, scale: 2, device: o.device, freeze: false, browser: own });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
await page.goto(url);
await page.waitForFunction(() => window.__c && window.__c.frames.some((f) => Object.keys(f.parts).length > 3), null, { timeout: 240000 });
await wait(1500);

const short = (u) => (u || "").replace(/^.*\/(_next|node_modules)\//, "$1/").replace(/\?.*$/, "");
const results = [];
for (const c of ["open", "timeline", "close", "raise", "noon", "lights", "explore", "many"]) {
  for (const p of [0, 0.25, 0.5, 0.75, 1]) {
    const mark = `${c}:${p}`;
    const on = at.has(mark);
    const f0 = await page.evaluate(() => window.__c.frames.length);
    if (on) await cdp.send("Profiler.start");
    await goTo(page, c, p);
    await wait(1200);
    if (!on) continue;
    const { profile } = await cdp.send("Profiler.stop");
    const frames = await page.evaluate((f0) => {
      const fr = window.__c.frames;
      const long = [];
      for (let i = f0 + 1; i < fr.length; i++) {
        const dt = fr[i].ts - fr[i - 1].ts;
        if (dt >= 50) long.push({ gapMs: Math.round(dt), jsMs: Math.round(fr[i - 1].js), firstUse: fr[i - 1].firstUse });
      }
      return long;
    }, f0);
    // Self and total time per function over the whole window.
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const parent = new Map();
    for (const n of profile.nodes) for (const k of n.children ?? []) parent.set(k, n.id);
    const self = new Map();
    const total = new Map();
    const stackOf = new Map();
    const name = (n) => `${n.callFrame.functionName || "(anonymous)"} ${short(n.callFrame.url)}:${n.callFrame.lineNumber + 1}`;
    for (let i = 0; i < profile.samples.length; i++) {
      const dt = (profile.timeDeltas[i + 1] ?? 0) / 1000;
      const n = byId.get(profile.samples[i]);
      if (!n || ["(idle)", "(program)", "(garbage collector)"].includes(n.callFrame.functionName)) {
        if (n?.callFrame.functionName === "(garbage collector)") self.set("(garbage collector)", (self.get("(garbage collector)") ?? 0) + dt);
        continue;
      }
      self.set(name(n), (self.get(name(n)) ?? 0) + dt);
      const seen = new Set();
      const chain = [];
      for (let id = n.id; id != null; id = parent.get(id)) {
        const m = byId.get(id);
        if (m.callFrame.functionName === "(root)") break;
        const k = name(m);
        chain.push(k);
        if (seen.has(k)) continue;
        seen.add(k);
        total.set(k, (total.get(k) ?? 0) + dt);
        if (!stackOf.has(k)) stackOf.set(k, chain.slice().reverse());
      }
    }
    const top = (m, k = 20) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([f, ms]) => ({ f, ms: +ms.toFixed(1) }));
    const r = { mark, longFrames: frames, self: top(self), total: top(total, 30) };
    results.push(r);
    writeFileSync(join(out, `profile-${tag}-${mark.replace(":", "-")}.cpuprofile`), JSON.stringify(profile));
    console.log(`\n== ${mark}: frames over 50 ms ${JSON.stringify(frames)}`);
    console.log("self:", r.self.slice(0, 12).map((x) => `${x.ms} ${x.f}`).join("\n      "));
    console.log("total:", r.total.slice(0, 20).map((x) => `${x.ms} ${x.f}`).join("\n       "));
  }
}
writeFileSync(join(out, `profile-${tag}.json`), JSON.stringify({ url, when: new Date().toISOString(), results, errors }, null, 1));
console.log("wrote", join(out, `profile-${tag}.json`));
await browser.close();
