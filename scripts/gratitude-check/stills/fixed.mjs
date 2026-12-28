// Deterministic stills of /gratitude: the same picture, pixel for pixel, every run.
// Dev server only (drives window.__grFrame, as shoot.mjs does). Page code is untouched:
//  - Playwright's fake clock is installed and paused before the page loads, so
//    performance.now, requestAnimationFrame and timers never move on their own. The page's
//    `time` (grain, wind, sky, the mandala's turn) is then exactly settle × 1/24 s per shot,
//    and the quality governor never sees a frame time, so it never changes the sharpness.
//  - Math.random is seeded (leaves, pollen, ripples).
//  - The cookie choice is set in localStorage before load ("denied"), so the notice never
//    shows and analytics never load: Chrome composited its soft shadow over the canvas a
//    level brighter or darker from run to run.
//  - The falling leaves are hidden (their material's visible off, through the dev hook
//    window.__grScene, from the first frame drawn, before any shot): they draw from the
//    page-wide Math.random, which the dev runtime also draws from a varying number of
//    times, so they fell in different places run to run. Everything else is still drawn.
//  - PNG output, so nothing is lost to JPEG.
// Assets still load on real time (fetch, workers, decoding) during --wait.
//
//   node scripts/gratitude-check/stills/fixed.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--points open:0.5,raise:0.1] [--out DIR]
//
// With no points, takes Audit A's 12. Points also work as plain arguments (open:0.5 raise:0.1).
// Options: --width 1440 --height 900 --scale 2 (desktop 1440x900 @2, as Audit A),
// --device (a Playwright device name, replaces width/height/scale), --settle 90 (frames
// drawn at each point), --wait 12000 (ms for assets to load), --tag (file-name prefix;
// default "desktop" or the device), --label (output folder label).
// Compare two runs' folders with a pixel diff: identical code gives identical files, as long
// as both runs take the same points in the same order. The page's `time` adds up over every
// shot, so a still depends on the shots before it (raise:0.5 alone is not raise:0.5 fifth).
// --returns N: after the shots, leave to the home page and come back N times (the page's own
// home link, then history Back, client-side as memory.mjs does), then take the same shots
// again, named return<N>-<tag>-...: a return visit must look the same as the first. The
// page's `time` and the scene start again with each visit; Math.random is seeded again
// before the last Back, so the new scene draws the same numbers the first one did.
// On production the dev hooks are missing: run it against a build with them on (step 3's
// report: the guards `process.env.NODE_ENV !== "production"` in components/gratitude set to
// true in a scratch clone, nothing else changed).
// --hide lights: the lights too (every Points whose material has uGather: the crowd's lights
// and their trails), for stills/diff.py --lights, which then tells the pixels the lights
// touch from the rest (step 4a).
// Every streamed part is brought in first (step 5a-2); --all 0 leaves them out.
// --warm 1: after the first frame of the first shot (and of each return visit), the page's
// whole warm-up at once (window.__grWarm, step 5a-1: every shader compiled and texture
// uploaded ahead), which the held clock otherwise never gives an idle moment to run; then
// every shot is drawn warmed, to show warming changes no pixel. A page without the hook
// (before step 5a-1) is shot as it is, so the same command runs on both.
import { chromium, devices } from "playwright";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, pointList, GPU, slug, noLoader } from "../lib.mjs";

const { opts, rest } = parseArgs();
const url = needUrl(opts);
const tag = opts.tag ?? (opts.device ? slug(opts.device) : "desktop");
const out = outDir(opts, "stills-fixed");
const settle = Number(opts.settle ?? 90);
const points = pointList(opts.points ?? rest.join(","));

const browser = await chromium.launch({ args: GPU });
const ctxOpts = opts.device
  ? { ...devices[opts.device] }
  : { viewport: { width: Number(opts.width ?? 1440), height: Number(opts.height ?? 900) }, deviceScaleFactor: Number(opts.scale ?? 2) };
delete ctxOpts.defaultBrowserType;
const context = await browser.newContext(ctxOpts);
const page = await context.newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));
const seed = () => {
  let s = 0x9e3779b9;
  Math.random = () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
};
await page.addInitScript(() => {
  let s = 0x9e3779b9;
  Math.random = () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  // The cookie notice's key and its "denied" value (components/ui/CookieConsent.tsx).
  try {
    localStorage.setItem("p108_cookie_consent", "denied");
  } catch {}
});
await page.clock.install({ time: new Date("2026-11-01T03:00:00Z") });
await page.clock.pauseAt(new Date("2026-11-01T03:00:01Z"));
await page.goto(url);
await noLoader(page);
// (Polled on an interval: the default polls on requestAnimationFrame, which the paused clock holds.)
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 60000, polling: 200 });
await page.waitForTimeout(Number(opts.wait ?? 12000));

/* Every streamed part in and shown (window.__grAll, step 5a-2), so the pictures are of the
   whole scene: the held clock gives the page no idle moment to bring them in itself. A page
   without the hook (before 5a-2) has everything from the start. */
const all = async () => {
  const said = await page.evaluate(() => (window.__grAll ? window.__grAll().then((left) => (left.length ? `in, but for ${left.join(", ")}` : "all in")) : "no hook, nothing streamed"));
  console.log(`streamed parts (__grAll): ${said}`);
};
if (opts.all !== "0") await all();

let warmSaid = false;
const shoot = async (prefix) => {
for (const [chapter, p] of points) {
  const y = await page.evaluate(([ch, at]) => {
    const c = document.querySelector(`[data-ch="${ch}"]`);
    return c.offsetTop + (c.offsetHeight - innerHeight) * at;
  }, [chapter, p]);
  const hid = await page.evaluate(([top, n, lights, warm]) => {
    // The leaves: the scene's one instanced ShapeGeometry. __grScene is set by the first
    // frame drawn, so they are hidden after this point's first frame, long before its shot.
    const hide = () => {
      if (window.__grLeavesHidden) return true;
      const sc = window.__grScene?.scene;
      if (!sc) return false;
      const found = [];
      sc.traverse((o) => { if (o.isInstancedMesh && o.geometry?.type === "ShapeGeometry") found.push(o); });
      if (found.length !== 1) throw new Error(`expected one leaves mesh, found ${found.length}`);
      found[0].material.visible = false;
      if (lights) {
        const pts = [];
        sc.traverse((o) => { if (o.isPoints && o.material?.uniforms?.uGather) pts.push(o); });
        if (!pts.length) throw new Error("--hide lights: no lights found");
        for (const o of pts) o.material.visible = false;
      }
      window.__grLeavesHidden = true;
      return true;
    };
    for (let i = 0; i < n; i++) {
      window.__grFrame(top, 1 / 24);
      hide();
      if (warm && !window.__grWarmed) {
        window.__grWarmed = typeof window.__grWarm === "function" ? "run" : "none";
        window.__grWarm?.();
      }
    }
    return hide();
  }, [y, settle, String(opts.hide ?? "").split(",").includes("lights"), opts.warm === "1"]);
  if (!hid) throw new Error("window.__grScene not set: is this the dev server?");
  if (opts.warm === "1" && !warmSaid) {
    warmSaid = true;
    console.log(`warm-up (__grWarm): ${await page.evaluate(() => window.__grWarmed)}`);
  }
  const name = `${prefix}${tag}-${chapter}-${p}.png`;
  await page.screenshot({ path: join(out, name), type: "png" });
  console.log(join(out, name));
}
};
await shoot("");

const returns = Number(opts.returns ?? 0);
for (let r = 1; r <= returns; r++) {
  // (The old scene's hooks would otherwise still answer until the new one sets its own.)
  await page.evaluate(() => { delete window.__grFrame; delete window.__grAll; delete window.__grLeavesHidden; delete window.__grWarmed; });
  warmSaid = false;
  const link = await page.$("a.home-link, a[href='/']");
  if (!link) throw new Error("no home link");
  await link.click();
  await link.dispose();
  await page.waitForFunction(() => !location.pathname.endsWith("/gratitude"), null, { polling: 200 });
  await page.waitForTimeout(3000);
  if (r === returns) await page.evaluate(`(${seed})()`);
  await page.goBack();
  await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 60000, polling: 200 });
  console.log(`return ${r}: back at ${await page.evaluate(() => location.pathname)}`);
  await page.waitForTimeout(Number(opts.wait ?? 12000));
  if (opts.all !== "0") await all();
}
if (returns) await shoot(`return${returns}-`);
await browser.close();
