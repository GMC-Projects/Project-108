// GPU ms (or frame time) per part of the scene, per point (Audit C §1–3). Production build.
// Each config hides some parts' draws; the saving against "full" is that part's cost.
// Quality governor frozen at 1 (pixel ratio 1.75 on a DPR 2 desktop, as today's code).
//
//   node scripts/gratitude-check/parts/parts.mjs --url http://localhost:3005/gratitude [--mode gpu|frame] [--out DIR]
//
// --mode gpu (default): passes synced one by one, GPU ms per frame.
// --mode frame: normal pipelined frames, rAF interval (vsync steps).
// Options: --scale 2 (device scale; Audit C §3 used 1, 1.25, 1.5, 2), --device "iPhone 15",
// --points open:0.5,... (default the 12), --configs full,terrain,... (default all), --tag, --label.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, goTo, sample, setHide, wait } from "./common.mjs";
import { parseArgs, needUrl, outDir, pointList, needMainsPower } from "../lib.mjs";

const { opts: o } = parseArgs();
const url = needUrl(o);
const power = needMainsPower(o);
const out = outDir(o, "parts");
const mode = o.mode ?? "gpu";
const CONFIGS = {
  full: [],
  terrain: ["terrain"],
  grass: ["grass"],
  trees: ["trees", "treeShadows"],
  people: ["people"],
  lights: ["lights"],
  sky: ["sky"],
  mountains: ["mountains"],
  mist: ["mist"],
  chortens: ["chortens"],
  sites: ["sites"],
  shadows: ["shadows"],
  snapshot: ["snapshot"],
  bloom: ["bloom"],
  lens: ["lens"],
  grade: ["grade", "copy"],
  post: ["bloom", "lens", "grade", "copy"],
  nothing: ["terrain", "grass", "trees", "treeShadows", "people", "lights", "sky", "mountains", "mist", "chortens", "sites", "shadows", "snapshot", "misc", "bloom", "lens", "grade", "copy", "ripple"],
  heroOnly: ["terrain", "grass", "trees", "treeShadows", "people", "sky", "mountains", "mist", "chortens", "sites", "shadows", "snapshot", "misc"],
};
const points = pointList(o.points);
const configs = o.configs ? o.configs.split(",") : Object.keys(CONFIGS);
const { browser, page, errors } = await openPage({ url, scale: +(o.scale ?? 2), finish: mode === "gpu", device: o.device });
const res = { mode, scale: +(o.scale ?? 2), device: o.device ?? null, url, when: new Date().toISOString(), power, points: {} };
for (const [c, p] of points) {
  await setHide(page, []);
  await goTo(page, c, p);
  await wait(4000);
  const r = {};
  for (const k of configs) {
    await setHide(page, CONFIGS[k]);
    await wait(500);
    r[k] = await sample(page, mode === "gpu" ? 2000 : 2500);
  }
  await setHide(page, []);
  res.points[`${c}:${p}`] = r;
  const f = r.full;
  console.log(`${c}:${p}`, "pr", f.pr, "gpu", f.gpu.avg, "frame", f.frame.avg, configs.filter((k) => k !== "full").map((k) => `${k}:${mode === "gpu" ? (f.gpu.avg - r[k].gpu.avg).toFixed(1) : (f.frame.avg - r[k].frame.avg).toFixed(1)}`).join(" "));
}
res.unknownPrograms = await page.evaluate(() => (window.__c.unknown || []).length);
if (res.unknownPrograms) console.warn(`${res.unknownPrograms} shader programs matched no rule in rules.json: their cost is under "?unknown".`);
res.errors = errors;
const tag = o.tag ?? `parts-${mode}${o.scale ? `-x${o.scale}` : ""}`;
writeFileSync(join(out, `${tag}.json`), JSON.stringify(res));
console.log("wrote", join(out, `${tag}.json`));
await browser.close();
