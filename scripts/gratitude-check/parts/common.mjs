// Parts counter, shared: open the page with inject.js (and the token rules in rules.json),
// scroll to a point, sample frames. Production-safe: works at the WebGL level only.
// Used by parts.mjs, memory/memory.mjs and load/load.mjs.
import { chromium, devices } from "playwright";
import { readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GPU, wait } from "../lib.mjs";

export { POINTS, wait } from "../lib.mjs";
const here = dirname(fileURLToPath(import.meta.url));
const inject = readFileSync(join(here, "inject.js"), "utf8");
const rules = readFileSync(join(here, "rules.json"), "utf8");

/** A browser that compiles every shader cold, as on a visitor's first visit (step 5a-1).
    macOS keeps compiled GPU shaders between runs (the Metal shader cache), so in a later run
    a shader compiled before costs almost nothing. The headless shell Playwright uses by
    default writes to the Mac-wide cache, shared with other programs, which this never
    touches: it runs Playwright's full Chrome for Testing instead (channel "chromium", new
    headless), whose cache is its own, and empties only that first
    (com.google.chrome.for.testing{,.helper}/com.apple.metal in the user's cache folder). */
export async function coldBrowser() {
  const cache = execFileSync("getconf", ["DARWIN_USER_CACHE_DIR"], { encoding: "utf8" }).trim();
  for (const app of ["com.google.chrome.for.testing", "com.google.chrome.for.testing.helper"]) rmSync(join(cache, app, "com.apple.metal"), { recursive: true, force: true });
  return chromium.launch({ channel: "chromium", args: GPU });
}

// freeze: hold the quality governor at 1 (as Audit C §1). finish: time each pass with
// gl.finish() (GPU ms per part; frames are then not pipelined, so use frame mode for fps).
export async function openPage({ url, scale = 2, device, freeze = true, finish = false, browser, ctx = {} }) {
  const b = browser || (await chromium.launch({ args: GPU }));
  const o = device ? { ...devices[device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale };
  delete o.defaultBrowserType;
  const context = await b.newContext({ ...o, ...ctx });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(`window.__cRules = ${rules}; window.__cFreezeGovernor = ${freeze}; window.__cFinish = ${finish};\n${inject}`);
  if (url) {
    await page.goto(url);
    await page.waitForFunction(() => window.__c && window.__c.frames.length > 30 && Object.keys(window.__c.frames.at(-1).parts).length > 3, null, { timeout: 240000 });
    await wait(1500);
  }
  return { browser: b, context, page, errors };
}

export const yOf = (page, ch, p) => page.evaluate(([c, p]) => { const e = document.querySelector(`[data-ch="${c}"]`); return Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * p); }, [ch, p]);
export const goTo = async (page, ch, p) => page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), await yOf(page, ch, p));
export const setHide = (page, list) => page.evaluate((l) => { window.__cHide = new Set(l); }, list);

// Sample frames for ms; return stats.
export async function sample(page, ms) {
  const from = await page.evaluate(() => window.__c.frames.length);
  await wait(ms + 250); // timer results arrive a few frames late
  return page.evaluate((from) => {
    const fr = window.__c.frames.slice(from, -6);
    const dts = [];
    for (let i = 1; i < fr.length; i++) dts.push(fr[i].ts - fr[i - 1].ts);
    const gpu = fr.filter((f) => f.passes.length).map((f) => f.passes.reduce((a, p) => a + p.ms, 0));
    const parts = {};
    for (const f of fr) for (const [k, v] of Object.entries(f.parts)) { const e = (parts[k] ||= { calls: 0, tris: 0, points: 0 }); e.calls += v.calls; e.tris += v.tris; e.points += v.points; }
    for (const e of Object.values(parts)) { e.calls = +(e.calls / fr.length).toFixed(1); e.tris = Math.round(e.tris / fr.length); e.points = Math.round(e.points / fr.length); }
    // passes: average ms by (fb, first part, order)
    const passes = {};
    let nf = 0;
    for (const f of fr) {
      if (!f.passes.length) continue;
      nf++;
      for (const p of f.passes) { const k = `${p.fb}|${p.first}`; const e = (passes[k] ||= { ms: 0, n: 0, calls: 0, idx: p.idx }); e.ms += p.ms; e.n++; e.calls += p.calls; }
    }
    for (const e of Object.values(passes)) { e.ms = +(e.ms / nf).toFixed(3); e.calls = +(e.calls / nf).toFixed(1); e.perFrame = +(e.n / nf).toFixed(2); }
    const st = (a) => { if (!a.length) return { avg: null, p95: null }; const s = [...a].sort((x, y) => x - y); return { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2) }; };
    const cv = document.querySelector("canvas.gr-stage");
    return { n: fr.length, frame: st(dts), gpu: st(gpu), js: st(fr.map((f) => f.js)), parts, passes, pr: cv ? +(cv.width / innerWidth).toFixed(3) : null, unknown: (window.__c.unknown || []).length };
  }, from);
}
