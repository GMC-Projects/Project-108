// GPU memory inventory and leak check (Audit C §5). Production build.
//
//   node scripts/gratitude-check/memory/memory.mjs --url http://localhost:3005/gratitude [--out DIR]
//
// Loads /gratitude, visits Audit A's 12 points (so every lazy thing is made), lists every
// live texture, buffer and renderbuffer, then leaves to the home page and comes back three
// times (client-side, through the page's own link and history), measuring JS heap after
// garbage collection, live GL objects and WebGL contexts each time.
// Pass: after 3 visits, live textures back to the first visit's and 1 context.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, wait, POINTS } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const out = outDir(o, "memory");
const { browser, context, page, errors } = await openPage({ url, scale: 2, freeze: false });
const cdp = await context.newCDPSession(page);
await cdp.send("HeapProfiler.enable");
const heap = async () => {
  await cdp.send("HeapProfiler.collectGarbage");
  await wait(500);
  const u = await cdp.send("Runtime.getHeapUsage");
  return +(u.usedSize / 1048576).toFixed(1);
};
for (const [c, p] of POINTS) { await goTo(page, c, p); await wait(2500); }
const FMT = { 0x8058: "RGBA8", 0x8C43: "SRGB8_A8", 0x881A: "RGBA16F", 0x8814: "RGBA32F", 0x1908: "RGBA", 0x1907: "RGB", 0x822F: "RG16F", 0x8D62: "RGB565", 0x81A6: "DEPTH24", 0x88F0: "DEPTH24_S8", 0x8CAC: "DEPTH32F", 0x1902: "DEPTH", 0x84F9: "DEPTH_STENCIL" };
const inv = await page.evaluate((FMT) => {
  const c = window.__c;
  const tex = [...c.tex.values()].map((t) => ({ w: t.w, h: t.h, fmt: FMT[t.fmt] ?? `0x${(t.fmt || 0).toString(16)}`, levels: t.levels, mips: !!t.mips, kind: t.kind, mb: +(t.bytes / 1048576).toFixed(2) }));
  const buf = [...c.bufs.values()];
  const rb = [...c.rbs.values()];
  return { tex, bufMB: +(buf.reduce((a, b) => a + b, 0) / 1048576).toFixed(1), bufCount: buf.length, rbMB: +(rb.reduce((a, b) => a + b, 0) / 1048576).toFixed(1), rbCount: rb.length, contexts: c.contexts, canvas: [document.querySelector("canvas.gr-stage").width, document.querySelector("canvas.gr-stage").height] };
}, FMT);
const totals = { textureMB: +inv.tex.reduce((a, t) => a + t.mb, 0).toFixed(1), textures: inv.tex.length, bufferMB: inv.bufMB, buffers: inv.bufCount, renderbufferMB: inv.rbMB };
const rounds = [];
const live = () => page.evaluate(() => ({ tex: window.__c.tex.size, bufs: window.__c.bufs.size, texMB: +([...window.__c.tex.values()].reduce((a, t) => a + t.bytes, 0) / 1048576).toFixed(1), bufMB: +([...window.__c.bufs.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1), contexts: window.__c.contexts, canvases: document.querySelectorAll("canvas").length }));
rounds.push({ round: 0, heapMB: await heap(), ...(await live()) });
const home = new URL(url);
home.pathname = home.pathname.replace(/\/gratitude\/?$/, "/");
for (let i = 1; i <= 3; i++) {
  // Leave through the page's own home link (client-side), then come back with history.
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await wait(500);
  const link = await page.$("a.home-link, a[href='/']");
  if (link) await link.click(); else await page.goto(home.href);
  await page.waitForURL((u) => !u.pathname.includes("gratitude"), { timeout: 30000 });
  await wait(3000);
  const away = { heapMB: await heap(), ...(await live()) };
  await page.goBack();
  await page.waitForURL((u) => u.pathname.includes("gratitude"), { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("canvas.gr-stage"), null, { timeout: 60000 });
  await wait(12000);
  rounds.push({ round: i, away, back: { heapMB: await heap(), ...(await live()) }, fullReload: await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type) });
}
const res = { url, when: new Date().toISOString(), totals, inv, rounds, errors };
writeFileSync(join(out, "memory.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(totals), JSON.stringify(rounds));
console.log("wrote", join(out, "memory.json"));
await browser.close();
