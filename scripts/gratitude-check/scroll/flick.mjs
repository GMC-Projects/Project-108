// Flicks on a production build [prod], each run in a fresh page: wheel event times as the page sees
// them, long tasks, frame gaps over 50 ms, and where the page comes to rest. Moved here from
// docs/gratitude-audit/runs/2026-12-08-step2c/flick-prod.mjs (step 2d).
//   --mode fade (default): a trackpad flick shaped like 108bt-web's own (tests/visual/scroll-stages.spec.ts
//     `flick`): a quick rise to 140 px, then a long fading coast, 60 events 16 ms apart. Three flicks per
//     run: down from open 0.2, down from 50 px past the 1st resting place, up from 40 px before the 2nd.
//     Each should stop at the next resting place (1.10 / 2.20 / 1.10 screens, desktop, today's places).
//   --mode steady: the kit's flick (checks.mjs: open 0.2, 10 x 400 px wheel, 8 ms apart), which the
//     settling reads as a mouse wheel kept turning, so it rests two places on (README, scroll/checks.mjs).
//   node scripts/gratitude-check/scroll/flick.mjs --url http://localhost:3005/gratitude [--mode fade|steady] [--runs 3] [--out DIR]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { GPU, parseArgs, needUrl, outDir } from "../lib.mjs";
const { opts } = parseArgs();
const url = needUrl(opts);
const mode = opts.mode ?? "fade";
const n = +(opts.runs ?? 3);
const out = join(outDir(opts, "flick"), `flick-${mode}.json`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: GPU });
const runs = [];
for (let i = 0; i < n; i++) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
  await p.addInitScript(() => {
    window.__w = []; window.__lt = []; window.__gaps = [];
    addEventListener("wheel", (e) => window.__w.push([Math.round(performance.now()), e.deltaY]), { capture: true, passive: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
    let last = 0; const f = (t) => { if (last && t - last > 50) window.__gaps.push([Math.round(last), Math.round(t - last)]); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  });
  await p.goto(url, { waitUntil: "networkidle" });
  await wait(8000);
  await p.mouse.move(720, 450);
  const y0 = await p.evaluate(() => { const e = document.querySelector('[data-ch="open"]'); return Math.round(e.offsetTop + (e.offsetHeight - innerHeight) * 0.2); });
  await p.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y0);
  await wait(3000);
  if (mode === "fade") {
    const flick = async (peak, dir = 1, m = 60) => {
      for (let i = 0; i < m; i++) {
        const t = i / m;
        const d = t < 0.12 ? peak * (t / 0.12) : peak * Math.pow(1 - (t - 0.12) / 0.88, 2.2);
        await p.mouse.wheel(0, dir * Math.max(1, d)); await wait(16);
      }
    };
    const vh = 900, place = (s) => Math.round(s * vh);
    const cases = [["down from open 0.2", y0, 1], ["down from 1st place + 50 px", place(1.1) + 50, 1], ["up from 2nd place - 40 px", place(2.2) - 40, -1]];
    const r = { flicks: [] };
    for (const [name, from, dir] of cases) {
      await p.evaluate((y) => { window.__lenis?.scrollTo(y, { immediate: true, force: true }); scrollTo({ top: y, behavior: "instant" }); }, from);
      await wait(2500);
      const start = await p.evaluate(() => Math.round(scrollY));
      await p.evaluate(() => { window.__lt.length = 0; window.__gaps.length = 0; });
      await flick(140, dir);
      await wait(4000);
      const f = await p.evaluate(() => ({ y: Math.round(scrollY), longTasks: window.__lt.slice(), frameGapsOver50ms: window.__gaps.slice() }));
      r.flicks.push({ name, start, rest: f.y, restScreens: +(f.y / vh).toFixed(2), longTasks: f.longTasks, frameGapsOver50ms: f.frameGapsOver50ms });
      console.log(`run ${i + 1}: ${name}: ${(start / vh).toFixed(2)} -> rests ${(f.y / vh).toFixed(2)} screens; long tasks ${f.longTasks.length}; frame gaps ${f.frameGapsOver50ms.length}`);
    }
    r.errors = errors; runs.push(r);
    await p.context().close();
    continue;
  }
  const t0 = await p.evaluate(() => { window.__w.length = 0; window.__lt.length = 0; window.__gaps.length = 0; return performance.now(); });
  for (let k = 0; k < 10; k++) { await p.mouse.wheel(0, 400); await wait(8); }
  await wait(5000);
  const r = await p.evaluate((t0) => ({ wheel: window.__w.map(([t, d]) => [t - Math.round(t0), d]), longTasks: window.__lt.map(([t, d]) => [t - Math.round(t0), d]), frameGapsOver50ms: window.__gaps.map(([t, d]) => [t - Math.round(t0), d]), y: Math.round(scrollY) }), t0);
  const ts = r.wheel.map((x) => x[0]);
  r.biggestGapMs = Math.max(0, ...ts.slice(1).map((t, j) => t - ts[j]));
  r.y0 = y0; r.errors = errors;
  runs.push(r);
  console.log(`run ${i + 1}: wheel events at ${ts.join(",")} ms; biggest gap ${r.biggestGapMs} ms; long tasks ${JSON.stringify(r.longTasks)}; frame gaps ${JSON.stringify(r.frameGapsOver50ms)}; rest ${(r.y / 900).toFixed(2)} screens`);
  await p.context().close();
}
writeFileSync(out, JSON.stringify(runs, null, 1));
console.log(`wrote ${out}`);
await b.close();
