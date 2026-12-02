// Stills of /gratitude at chosen points, settled with the page's own frame hook.
// Dev server only: drives window.__grFrame (GratitudeStory.tsx), so each still is the
// page settled at that point, eased as at full speed. Same method as scripts/shoot.mjs.
//
//   node scripts/gratitude-check/stills/shoot.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--out DIR] [shots...]
//
// With no shots, takes Audit A's 12 points. A shot is chapter:progress, optionally
// @crop=w,h,x,y (CSS px) and @cam=ex,ey,ez,ax,ay,az (look from eye to at, scene units).
// Options: --width 1440 --height 900 --scale 2 (desktop 1440x900 @2, as Audit A),
// --device (a Playwright device name, replaces width/height/scale), --settle 90 (frames
// drawn at each point), --gpu 0 (software rendering), --bare 1 (hide the page's text),
// --tag (file-name prefix; default "desktop" or the device), --label (output folder label).
import { chromium, devices } from "playwright";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, POINTS, GPU, slug } from "../lib.mjs";

const { opts, rest } = parseArgs();
const url = needUrl(opts);
const tag = opts.tag ?? (opts.device ? slug(opts.device) : "desktop");
const out = outDir(opts, "stills");
const settle = Number(opts.settle ?? 90);
const shots = rest.length ? rest : POINTS.map(([c, p]) => `${c}:${p}`);

const browser = await chromium.launch({
  args: opts.gpu === "0" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : GPU,
});
const ctxOpts = opts.device
  ? { ...devices[opts.device] }
  : { viewport: { width: Number(opts.width ?? 1440), height: Number(opts.height ?? 900) }, deviceScaleFactor: Number(opts.scale ?? 2) };
delete ctxOpts.defaultBrowserType;
const context = await browser.newContext(ctxOpts);
const page = await context.newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.goto(url);
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 60000 });
await page.waitForTimeout(4000);
if (opts.bare === "1") await page.addStyleTag({ content: "body * { visibility: hidden !important; } canvas { visibility: visible !important; }" });

for (const spec of shots) {
  const [where, ...tags] = spec.split("@");
  const crop = tags.find((t) => t.startsWith("crop="))?.slice(5);
  const cam = tags.find((t) => t.startsWith("cam="))?.slice(4);
  await page.evaluate((c) => {
    window.__grCam = c ? { eye: c.slice(0, 3), at: c.slice(3, 6) } : undefined;
  }, cam ? cam.split(",").map(Number) : null);
  const [chapter, p] = where.split(":");
  const y = await page.evaluate(
    ([ch, at]) => {
      const c = document.querySelector(`[data-ch="${ch}"]`);
      return c.offsetTop + (c.offsetHeight - innerHeight) * at;
    },
    [chapter, Number(p)],
  );
  await page.evaluate(([top, n]) => {
    for (let i = 0; i < n; i++) window.__grFrame(top, 1 / 24);
  }, [y, settle]);
  const name = `${tag}-${chapter}-${p}${crop ? "-crop" : ""}${cam ? `-cam${cam.replaceAll(",", "_")}` : ""}.jpg`;
  const clip = crop ? (([w, h, x, cy]) => ({ width: w, height: h, x, y: cy }))(crop.split(",").map(Number)) : undefined;
  await page.screenshot({ path: join(out, name), type: "jpeg", quality: 80, clip });
  console.log(join(out, name));
}
await browser.close();
