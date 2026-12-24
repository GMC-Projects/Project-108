// After a lost context comes back, are the shaders warmed again (step 5a-1)? Production, real
// clock, desktop. Loads the page, waits for the warm-up, then loses and restores the WebGL
// context (WEBGL_lose_context) and counts the programs linked:
//   - in the first frame back (what that frame draws, as on a first load),
//   - after it, before any scrolling (the warm-up, in idle time),
//   - while walking on to the shots whose shaders are first drawn late (timeline, the close
//     shot's lens, the chortens and their shadows at many 0.25, the leaves at many 0.75): 0 if
//     everything was warmed again, as many as on a first visit if not.
// Also the longest frame on that walk, and the console (the kit's own GPU timer queries warn
// about 250 times across the loss, on any build: "object does not belong to this context").
//
//   node scripts/gratitude-check/load/rewarm.mjs --url http://localhost:3005/gratitude [--out DIR]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, wait } from "../parts/common.mjs";
import { parseArgs, needUrl, outDir, arrived } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const out = outDir(o, "rewarm");
const { browser, page, errors } = await openPage({ url: null, scale: 2, freeze: false });
const msgs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") msgs.push(`[${m.type()}] ${m.text()}`); });
await page.goto(url);
await page.waitForFunction(() => window.__c && window.__c.frames.some((f) => Object.keys(f.parts).length > 3), null, { timeout: 240000 });
const links = () => page.evaluate(() => window.__c.compiles.filter((x) => x.kind === "link").length);
const frames = () => page.evaluate(() => window.__c.frames.length);
await arrived(page); // (the waves, step 5a-2: every shader there is to warm)
await goTo(page, "open", 0.3);
await wait(5000);
const loaded = await links();

// Lost and back, at the opening.
const gl = await page.evaluateHandle(() => document.querySelector("canvas.gr-stage").getContext("webgl2"));
const ext = await page.evaluateHandle((g) => g.getExtension("WEBGL_lose_context"), gl);
await page.evaluate((e) => e.loseContext(), ext);
await wait(1000);
const f0 = await frames();
const l0 = await links();
await page.evaluate((e) => e.restoreContext(), ext);
await page.waitForFunction((f0) => window.__c.frames.slice(f0).some((f) => Object.keys(f.parts).length > 3), f0, { timeout: 60000 });
// (The links in the first frame back, by the frames' own counts; the rest are the warm-up's.)
const firstBack = await page.evaluate((f0) => {
  const fr = window.__c.frames;
  const k = fr.findIndex((f, i) => i >= f0 && Object.keys(f.parts).length > 3);
  return window.__c.compiles.slice(fr[k].c0, fr[k + 1] ? fr[k + 1].c0 : undefined).filter((x) => x.kind === "link").length;
}, f0);
await wait(5000);
const idleBack = (await links()) - l0 - firstBack;

// The walk on.
const walk = [];
for (const [c, p] of [["timeline", 0.25], ["timeline", 0.5], ["timeline", 0.75], ["close", 0], ["close", 0.5], ["raise", 0.5], ["many", 0], ["many", 0.25], ["many", 0.5], ["many", 0.75], ["many", 1]]) {
  const fa = await frames();
  const la = await links();
  await goTo(page, c, p);
  await wait(1200);
  const longest = await page.evaluate((fa) => {
    const fr = window.__c.frames;
    let m = 0;
    for (let i = fa + 1; i < fr.length; i++) m = Math.max(m, fr[i].ts - fr[i - 1].ts);
    return Math.round(m);
  }, fa);
  walk.push({ at: `${c}:${p}`, links: (await links()) - la, longestMs: longest });
}
const res = { url, when: new Date().toISOString(), linksBeforeLoss: loaded, firstFrameBack: firstBack, idleAfterBack: idleBack, walk, walkLinks: walk.reduce((a, w) => a + w.links, 0), console: msgs, errors };
writeFileSync(join(out, "rewarm.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ linksBeforeLoss: loaded, firstFrameBack: firstBack, idleAfterBack: idleBack, walkLinks: res.walkLinks, console: msgs.length, errors: errors.length }));
for (const w of walk) console.log(`${w.at.padEnd(14)} links ${w.links}  longest ${w.longestMs} ms`);
await browser.close();
