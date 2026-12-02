// Stills of the lights alone (page text hidden, quality held at 1) for glow.py, with a
// sharpness lever: window.devicePixelRatio made to read --dpr, so the page's sharpness() returns
// it (Audit E). Dev server only (drives window.__grFrame).
//   node scripts/gratitude-check/lights/shoot.mjs --url http://localhost:3006/gratitude --tag px175 [--dpr 1.25] [--device "iPhone 15"] [--out DIR] \
//        close:0.8@as=orb-held raise:0.1@as=orb-rise explore:0.5@cam=x,y,z,x,y,z explore:0.5@hash=1039 explore:0.5@search=Wangmo
// Writes <as or chapter-p>-<tag>.png (PNG, for exact pixel maths).
import { chromium, devices } from "playwright";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU } from "../lib.mjs";
const { opts: o, rest: shots } = parseArgs();
needUrl(o);
const out = outDir(o, "glow");
if (!o.tag) o.tag = o.dpr ? `px${String(o.dpr).replace(".", "")}` : o.device ? "phone" : "native";
const browser = await chromium.launch({ args: GPU });
const dev = o.device ? { ...devices[o.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete dev.defaultBrowserType;
const ctx = await browser.newContext(dev);
if (o.dpr) await ctx.addInitScript((d) => Object.defineProperty(window, "devicePixelRatio", { get: () => d, configurable: true }), Number(o.dpr));
const page = await ctx.newPage();
await page.goto(o.url);
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 120000 });
await page.waitForTimeout(5000);
await page.addStyleTag({ content: "body * { visibility: hidden !important; } canvas { visibility: visible !important; }" });
for (const spec of shots) {
  const [where, ...tags] = spec.split("@");
  const tag = (k) => tags.find((t) => t.startsWith(k + "="))?.slice(k.length + 1);
  const cam = tag("cam");
  await page.evaluate((c) => { window.__grCam = c ? { eye: c.slice(0, 3), at: c.slice(3, 6) } : undefined; }, cam ? cam.split(",").map(Number) : null);
  if (tag("hash")) await page.evaluate((n) => { location.hash = `#light-${n}`; }, tag("hash"));
  if (tag("search") !== undefined) await page.evaluate((q) => {
    const el = document.getElementById("gr-search");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, q);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, tag("search"));
  const [ch, p] = where.split(":");
  const y = await page.evaluate(([ch, p]) => { const c = document.querySelector(`[data-ch="${ch}"]`); return c.offsetTop + (c.offsetHeight - innerHeight) * p; }, [ch, Number(p)]);
  await page.evaluate(([y, n]) => { window.__grSetQuality?.(1); for (let i = 0; i < n; i++) window.__grFrame(y, 1 / 24); }, [y, Number(o.settle ?? 120)]);
  const ratio = await page.evaluate(() => document.querySelector("canvas").width / innerWidth);
  const name = `${tag("as") ?? `${ch}-${p}`}-${o.tag}.png`;
  await page.screenshot({ path: join(out, name) });
  console.log(join(out, name), "canvas ratio", ratio.toFixed(3));
}
await browser.close();
