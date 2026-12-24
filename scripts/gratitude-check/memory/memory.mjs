// GPU memory inventory and leak check (Audit C §5). Production build.
//
//   node scripts/gratitude-check/memory/memory.mjs --url http://localhost:3005/gratitude [--visits 3] [--walk 1] [--out DIR]
//
// Loads /gratitude, visits Audit A's 12 points (so every lazy thing is made), lists every
// live texture, buffer and renderbuffer, then leaves to the home page and comes back
// --visits times (default 3; client-side, through the page's own link and history),
// measuring JS heap after garbage collection, live GL objects and WebGL contexts each time.
// "contexts" counts the contexts that ever drew (as Audit C); "liveContexts" those not lost.
// The kit keeps a reference to every GL object it counts, so a context that is let go but
// not lost (no forceContextLoss) stays live here, as it may in a browser until collected.
// "tex", "bufs", "rbs" count every object not deleted (as Audit C); "texLive", "bufsLive",
// "rbsLive" only those whose context is not lost (a lost context frees all of its own).
// --walk 1 visits the 12 points again after each return, so each visit ends as the first did.
// Heap is measured after the kit's own logs (frames, uploads, compiles) are emptied.
// "workers": the page's live web workers (the Draco and KTX2 decoders' since step 5a-1, which
// keeps them for the visit and lets them go on leaving: 0 while away).
// Pass: after any number of visits, live textures back to the first visit's and 1 live context.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, wait, POINTS } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir, arrived } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const out = outDir(o, "memory");
const VISITS = Number(o.visits ?? 3);
const WALK = o.walk === "1";
const { browser, context, page, errors } = await openPage({ url, scale: 2, freeze: false });
const msgs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") msgs.push(`[${m.type()}] ${m.text()}`); });
const cdp = await context.newCDPSession(page);
await cdp.send("HeapProfiler.enable");
const heap = async () => {
  await page.evaluate(() => { const c = window.__c; c.frames.length = 0; c.uploads.length = 0; c.compiles.length = 0; });
  await cdp.send("HeapProfiler.collectGarbage");
  await wait(500);
  const u = await cdp.send("Runtime.getHeapUsage");
  return +(u.usedSize / 1048576).toFixed(1);
};
await arrived(page);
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
const live = async () => ({ ...(await page.evaluate(() => ({ texLive: window.__c.live(window.__c.tex).length, bufsLive: window.__c.live(window.__c.bufs).length, rbsLive: window.__c.live(window.__c.rbs).length, texMBLive: +(window.__c.live(window.__c.tex).reduce((a, t) => a + window.__c.tex.get(t).bytes, 0) / 1048576).toFixed(1), tex: window.__c.tex.size, bufs: window.__c.bufs.size, texMB: +([...window.__c.tex.values()].reduce((a, t) => a + t.bytes, 0) / 1048576).toFixed(1), bufMB: +([...window.__c.bufs.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1), contexts: window.__c.contexts, liveContexts: window.__c.liveContexts(), rbs: window.__c.rbs.size, canvases: document.querySelectorAll("canvas").length }))), workers: page.workers().length });
rounds.push({ round: 0, heapMB: await heap(), ...(await live()) });
const home = new URL(url);
home.pathname = home.pathname.replace(/\/gratitude\/?$/, "/");
for (let i = 1; i <= VISITS; i++) {
  // Leave through the page's own home link (client-side), then come back with history.
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await wait(500);
  const link = await page.$("a.home-link, a[href='/']");
  // (The handle let go after the click: held, it keeps the old page's DOM, and with it the
  // old canvas and WebGL context, alive.)
  if (link) { await link.click(); await link.dispose(); } else await page.goto(home.href);
  await page.waitForURL((u) => !u.pathname.includes("gratitude"), { timeout: 30000 });
  await wait(3000);
  const away = { heapMB: await heap(), ...(await live()) };
  await page.goBack();
  await page.waitForURL((u) => u.pathname.includes("gratitude"), { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("canvas.gr-stage"), null, { timeout: 60000 });
  await wait(12000);
  if (WALK) for (const [c, p] of POINTS) { await goTo(page, c, p); await wait(2500); }
  rounds.push({ round: i, away, back: { heapMB: await heap(), ...(await live()) }, fullReload: await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type) });
  console.log(JSON.stringify(rounds.at(-1)));
}
const consoleMsgs = msgs;
const res = { url, when: new Date().toISOString(), visits: VISITS, totals, inv, rounds, errors, console: consoleMsgs };
writeFileSync(join(out, "memory.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(totals), JSON.stringify(rounds));
console.log("wrote", join(out, "memory.json"));
await browser.close();
