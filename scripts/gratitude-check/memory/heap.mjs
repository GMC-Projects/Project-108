// JS heap over visits with nothing of the kit's in the page (no GL counter,
// which holds every GL object and so every old context and canvas). After each return and
// garbage collection: heap used, and how many canvases, WebGL2 contexts and three.js
// WebGLRenderers are still alive (CDP Runtime.queryObjects).
//   node scripts/gratitude-check/memory/heap.mjs --url http://localhost:3005/gratitude [--visits 10] [--out DIR]
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU, wait } from "../lib.mjs";

const { opts } = parseArgs();
const url = needUrl(opts);
const out = outDir(opts, "heap");
const VISITS = Number(opts.visits ?? 10);
const browser = await chromium.launch({ args: GPU });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const logs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.addInitScript(() => { try { localStorage.setItem("p108_cookie_consent", "denied"); } catch {} });
const cdp = await context.newCDPSession(page);
await cdp.send("HeapProfiler.enable");
const count = async (expr) => {
  // (All in one object group, released after: the results would otherwise hold every
  // object found, as the first version of this check did.)
  const g = "heapcheck";
  const { result: proto } = await cdp.send("Runtime.evaluate", { expression: expr, objectGroup: g });
  if (!proto.objectId) return null;
  const { objects } = await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto.objectId, objectGroup: g });
  const { result } = await cdp.send("Runtime.callFunctionOn", { objectId: objects.objectId, functionDeclaration: "function () { return this.length; }", returnByValue: true, objectGroup: g });
  await cdp.send("Runtime.releaseObjectGroup", { objectGroup: g });
  return result.value;
};
const measure = async () => {
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(300); }
  const u = await cdp.send("Runtime.getHeapUsage");
  return {
    heapMB: +(u.usedSize / 1048576).toFixed(2),
    canvases: await count("HTMLCanvasElement.prototype"),
    gl2: await count("WebGL2RenderingContext.prototype"),
  };
};
await page.goto(url);
await page.waitForFunction(() => document.querySelector("canvas.gr-stage")?.width > 300, null, { timeout: 120000 });
await wait(15000);
const rounds = [{ round: 0, ...(await measure()) }];
console.log(JSON.stringify(rounds[0]));
const home = new URL(url); home.pathname = "/";
for (let i = 1; i <= VISITS; i++) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await wait(500);
  const link = await page.$("a.home-link, a[href='/']");
  // (The handle let go after the click: held, it keeps the old page's DOM, and with it the
  // old canvas and WebGL context, alive.)
  if (link) { await link.click(); await link.dispose(); } else await page.goto(home.href);
  await page.waitForURL((u) => !u.pathname.includes("gratitude"), { timeout: 30000 });
  await wait(3000);
  const away = await measure();
  await page.goBack();
  await page.waitForURL((u) => u.pathname.includes("gratitude"), { timeout: 30000 });
  await wait(15000);
  rounds.push({ round: i, away, back: await measure(), nav: await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type) });
  console.log(JSON.stringify(rounds.at(-1)));
}
if (opts.snapshot) {
  const chunks = [];
  cdp.on("HeapProfiler.addHeapSnapshotChunk", (e) => chunks.push(e.chunk));
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
  writeFileSync(join(out, "final.heapsnapshot"), chunks.join(""));
}
writeFileSync(join(out, "heap.json"), JSON.stringify({ url, visits: VISITS, rounds, console: logs }, null, 1));
console.log("console:", JSON.stringify(logs));
await browser.close();
