// Which of the scene's maps the opening's pictures need (step 5a-2). Dev server only.
// At each place on the page, a map is swapped for one pixel of its own mean (its smallest
// mipmap) and the frame drawn again at the same instant; the pixels that change are what
// that map gives there. A map that changes nothing that shows can come after the first frame.
//
//   node scripts/gratitude-check/load/critical.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--points open:0,open:0.5] [--out DIR]
//
// Per map and place: the largest change (levels of 255), the mean over the picture, and the
// share of pixels changed by more than 2 and more than 8 levels. "all" swaps every map in
// --together (a comma list) at once. Clock held as in stills/fixed.mjs.
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { parseArgs, needUrl, outDir, pointList, GPU, slug, noLoader } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const out = outDir(opts, "critical");
const tag = opts.device ? slug(opts.device) : "desktop";
const points = pointList(opts.points ?? "open:0,open:0.5,open:1,timeline:0.25,timeline:0.5");
const together = (opts.together ?? "uNor0,uNor1,uNor2,uBankGrain,uDetail").split(",");
const browser = await chromium.launch({ args: GPU });
const ctx = opts.device ? { ...devices[opts.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete ctx.defaultBrowserType;
const page = await (await browser.newContext(ctx)).newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.addInitScript(() => { try { localStorage.setItem("p108_cookie_consent", "denied"); } catch {} });
await page.clock.install({ time: new Date("2026-11-01T03:00:00Z") });
await page.clock.pauseAt(new Date("2026-11-01T03:00:01Z"));
await page.goto(url);
await noLoader(page);
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 60000, polling: 200 });
await page.waitForTimeout(Number(opts.wait ?? 12000));
await page.evaluate(() => window.__grAll?.()); // (every streamed part in, step 5a-2)

const raw = async (f) => (await sharp(f).removeAlpha().raw().toBuffer());
const res = { url, device: opts.device ?? "desktop", means: {}, rows: [] };
for (const [ch, p] of points) {
  const y = await page.evaluate(([c, at]) => { const e = document.querySelector(`[data-ch="${c}"]`); return e.offsetTop + (e.offsetHeight - innerHeight) * at; }, [ch, p]);
  const names = await page.evaluate((y) => {
    for (let i = 0; i < 90; i++) window.__grFrame(y, 1 / 24);
    const { scene, THREE } = window.__grScene;
    const maps = (window.__maps ??= {});
    scene.traverse((o) => {
      const u = o.material?.uniforms;
      if (!u) return;
      for (const k of ["uGrain0", "uGrain1", "uNor0", "uNor1", "uNor2", "uGravelCol", "uBankGrain", "uWaterNor", "uDetail", "uGrainMap", "uNormalMap"]) {
        const t = u[k]?.value;
        if (!t?.image || maps[k]) continue;
        const c = document.createElement("canvas");
        c.width = t.image.width; c.height = t.image.height;
        const x = c.getContext("2d", { willReadFrequently: true });
        x.drawImage(t.image, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        const s = [0, 0, 0, 0];
        for (let i = 0; i < d.length; i++) s[i & 3] += d[i];
        const mean = s.map((v) => Math.round((v * 4) / d.length));
        const flat = new THREE.DataTexture(new Uint8Array(mean), 1, 1, THREE.RGBAFormat);
        flat.colorSpace = t.colorSpace; flat.needsUpdate = true;
        maps[k] = { u: u[k], real: t, flat, mean, size: [c.width, c.height] };
      }
    });
    return Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, { mean: m.mean, size: m.size }]));
  }, y);
  res.means = names;
  const shot = async (swap) => {
    await page.evaluate(([y, swap]) => {
      for (const k of swap) window.__maps[k].u.value = window.__maps[k].flat;
      window.__grFrame(y, 0);
      for (const k of swap) window.__maps[k].u.value = window.__maps[k].real;
    }, [y, swap]);
    return raw(await page.screenshot({ type: "png" }));
  };
  await shot([]);
  const base = await shot([]);
  for (const [name, swap] of [["(none)", []], ...Object.keys(names).map((k) => [k, [k]]), ["together", together]]) {
    const a = await shot(swap);
    let max = 0, sum = 0, o2 = 0, o8 = 0;
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.max(Math.abs(a[i] - base[i]), Math.abs(a[i + 1] - base[i + 1]), Math.abs(a[i + 2] - base[i + 2]));
      max = Math.max(max, d); sum += d; if (d > 2) o2++; if (d > 8) o8++;
    }
    const n = a.length / 3;
    const row = { at: `${ch}:${p}`, map: name, max, mean: +(sum / n).toFixed(3), over2: +((100 * o2) / n).toFixed(2), over8: +((100 * o8) / n).toFixed(2) };
    res.rows.push(row);
    console.log(`${row.at.padEnd(14)}${name.padEnd(12)} largest ${String(max).padStart(3)}  mean ${row.mean.toFixed(3)}  over 2: ${row.over2}%  over 8: ${row.over8}%`);
    if (name === "together") { await page.evaluate(([y, swap]) => { for (const k of swap) window.__maps[k].u.value = window.__maps[k].flat; window.__grFrame(y, 0); }, [y, swap]); await page.screenshot({ path: join(out, `${tag}-${ch}-${p}-without.png`) }); await page.evaluate((swap) => { for (const k of swap) window.__maps[k].u.value = window.__maps[k].real; }, swap); await shot([]); await page.screenshot({ path: join(out, `${tag}-${ch}-${p}-with.png`) }); }
  }
}
console.log(JSON.stringify(res.means));
writeFileSync(join(out, `critical-${tag}.json`), JSON.stringify(res, null, 1));
await browser.close();
