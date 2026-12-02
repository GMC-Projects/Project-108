// What the visitor sees while the page loads (Audit F §2). Production build.
// A still every 500 ms until the first scene frame and 3 s after it; the largest-paint
// element; frame gaps over 50 ms after the first frame.
//
//   node scripts/gratitude-check/load/strip.mjs --url http://localhost:3005/gratitude [--device phone-portrait] [--net fast4g] [--cpu 4] [--consent 1] [--out DIR]
//
// --device: a size from interface/lib.mjs (laptop by default). --consent 1 hides the
// cookie notice. --tag names the files (default <device>-<net>-cpu<cpu>).
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, INIT, VIEWPORTS } from "../interface/lib.mjs";
import { parseArgs, needUrl, outDir, needMainsPower } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const power = needMainsPower(o);
const device = o.device ?? "laptop";
const tag = o.tag ?? `${device}-${o.net ?? "nonet"}-cpu${o.cpu ?? 1}${o.consent ? "-consent" : ""}`;
const out = outDir(o, "strip");
const dir = join(out, `strip-${tag}`);
mkdirSync(dir, { recursive: true });
const browser = await launch();
const ctx = await browser.newContext(VIEWPORTS[device]);
const page = await ctx.newPage();
await page.addInitScript(INIT);
if (o.consent) await page.addInitScript(() => { try { localStorage.setItem("p108_cookie_consent", "granted"); } catch {} });
await page.addInitScript(() => {
  window.__lcp = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), size: e.size, el: e.element ? `${e.element.tagName.toLowerCase()}.${e.element.className}`.slice(0, 60) : null, text: e.element?.innerText?.slice(0, 50) ?? null }); }).observe({ type: "largest-contentful-paint", buffered: true });
});
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
if (o.net === "fast4g") await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9e6 / 8), uploadThroughput: (1.5e6 / 8) });
if (o.cpu) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(o.cpu) });
let bytes = 0;
cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
const t0 = Date.now();
page.goto(url, { waitUntil: "commit", timeout: 180000 }).catch(() => {});
const strip = [];
let first = -1;
for (let i = 0; i < 200; i++) {
  const t = Date.now() - t0;
  try {
    const st = await page.evaluate(() => ({ draws: window.__f?.draws ?? 0 }));
    if (st.draws > 0 && first < 0) first = t;
    const f = join(dir, `t${String(t).padStart(6, "0")}.jpg`);
    await page.screenshot({ path: f, type: "jpeg", quality: 70, scale: "css" });
    strip.push({ t, mb: +(bytes / 1e6).toFixed(2), draws: st.draws, f });
  } catch { /* page not there yet */ }
  if (first >= 0 && t - first > 3000) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1000);
const r = await page.evaluate(() => ({ lcp: window.__lcp, firstDrawAt: Math.round(window.__f.firstDrawAt), gaps: window.__f.gaps }));
const after = r.gaps.filter((g) => g[0] >= r.firstDrawAt - 50 && g[0] <= r.firstDrawAt + 6000);
const res = { tag, url, when: new Date().toISOString(), power, device, net: o.net ?? "none", cpu: o.cpu ?? 1, consentGiven: !!o.consent, firstSceneFrameWallMs: first, firstDrawPerfMs: r.firstDrawAt, mb: +(bytes / 1e6).toFixed(2), lcp: r.lcp, longFramesAfterFirst: after.filter((g) => g[1] > 50).map((g) => ({ at: g[0] - r.firstDrawAt, ms: g[1] })), strip };
writeFileSync(join(out, `strip-${tag}.json`), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ ...res, strip: strip.length }, null, 1));
await browser.close();
