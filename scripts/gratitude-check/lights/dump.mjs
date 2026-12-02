// Dump the crowd lights' data from the dev page (Audit E). Dev server only.
//   node scripts/gratitude-check/lights/dump.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--out DIR]
//   -> DIR/lights-<desktop|device>.json, the input for paths.mjs, build.mjs and dots.mjs.
// Reads window.__grScene (dev hook): finds the crowd Points by its uMandC uniform,
// writes its attributes and uniforms, the points drawn per frame at key scroll points,
// and times a copy of pickAt's loop.
import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, needUrl, outDir, GPU, slug } from "../lib.mjs";
const { opts: o } = parseArgs();
needUrl(o);
const file = join(outDir(o, "lights"), `lights-${o.device ? slug(o.device) : "desktop"}.json`);
const browser = await chromium.launch({ args: GPU });
const dev = o.device ? { ...devices[o.device] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
delete dev.defaultBrowserType;
const ctx = await browser.newContext(dev);
const page = await ctx.newPage();
await page.goto(o.url);
await page.waitForFunction(() => typeof window.__grFrame === "function", null, { timeout: 120000 });
await page.waitForTimeout(5000);
const yAt = (ch, p) => page.evaluate(([ch, p]) => { const c = document.querySelector(`[data-ch="${ch}"]`); return c.offsetTop + (c.offsetHeight - innerHeight) * p; }, [ch, p]);
const go = async (ch, p, n = 60) => { const y = await yAt(ch, p); await page.evaluate(([y, n]) => { for (let i = 0; i < n; i++) window.__grFrame(y, 1 / 24); }, [y, n]); };
// points drawn per frame at key points
const pts = {};
for (const [ch, p] of [["close", 0.8], ["raise", 0.1], ["raise", 0.3], ["raise", 0.5], ["raise", 0.65], ["raise", 0.8], ["raise", 0.95], ["explore", 0.5]]) {
  await go(ch, p, 90);
  pts[`${ch}:${p}`] = await page.evaluate(() => ({ ...window.__grInfo, pr: window.__grScene.camera && document.querySelector("canvas").width / innerWidth }));
}
await go("explore", 0.5, 90);
const data = await page.evaluate(() => {
  const { scene, camera, THREE } = window.__grScene;
  let crowd = null, trails = 0, crowdLike = [];
  scene.traverse((o) => { if (o.isPoints && o.material.uniforms?.uMandC) { crowdLike.push(o); } });
  crowd = crowdLike.find((o) => !(o.material.uniforms.uLag?.value > 0));
  trails = crowdLike.length - 1;
  const g = crowd.geometry, u = crowd.material.uniforms;
  const arr = (k) => Array.from(g.getAttribute(k).array, (v) => Math.round(v * 1e5) / 1e5);
  const v3 = (x) => [x.x, x.y, x.z];
  const uni = {};
  for (const [k, un] of Object.entries(u)) {
    const v = un.value;
    if (typeof v === "number") uni[k] = v;
    else if (v && v.isVector3) uni[k] = v3(v);
    else if (v && v.isColor) uni[k] = [v.r, v.g, v.b];
  }
  // pickAt's loop, copied (chortenScene.ts 7426-7451), timed over the contributors' lights
  const pos = g.getAttribute("position").array, ids = g.getAttribute("aId").array;
  const total = Array.from(ids).filter((v) => v > 0.5).length;
  const foot = new THREE.Vector3(...v3(u.uFoot.value)), tmp = new THREE.Vector3();
  const c = Math.cos(u.uRot.value), sn = Math.sin(u.uRot.value), gr = u.uGrow.value;
  const t0 = performance.now();
  let best = 0;
  for (let rep = 0; rep < 200; rep++) {
    let bestZ = Infinity;
    for (let j = 0; j < total; j++) {
      const lx = pos[j * 3] * gr, lz = pos[j * 3 + 2] * gr;
      tmp.set(c * lx + sn * lz, pos[j * 3 + 1] * gr, -sn * lx + c * lz).add(foot);
      const depth = tmp.distanceTo(camera.position);
      tmp.project(camera);
      const dx = ((tmp.x + 1) / 2) * innerWidth - innerWidth / 2, dy = ((1 - tmp.y) / 2) * innerHeight - innerHeight / 2;
      if (dx * dx + dy * dy < 324 && depth < bestZ) { bestZ = depth; best = j + 1; }
    }
  }
  const pickMs = (performance.now() - t0) / 200;
  return {
    N: g.getAttribute("position").count, total, trails, pickMs,
    camera: { pos: v3(camera.position), fov: camera.fov, aspect: camera.aspect, matrixWorldInverse: Array.from(camera.matrixWorldInverse.elements), projection: Array.from(camera.projectionMatrix.elements) },
    uniforms: uni,
    attrs: { position: arr("position"), aScatter: arr("aScatter"), aOrder: arr("aOrder"), aMand: arr("aMand"), aRand: arr("aRand"), aId: arr("aId") },
    canvas: { w: document.querySelector("canvas").width, h: document.querySelector("canvas").height, cssW: innerWidth, cssH: innerHeight },
  };
});
data.pointsPerFrame = pts;
writeFileSync(file, JSON.stringify(data));
console.log("wrote", file);
const first = data.attrs.aOrder.indexOf(0);
console.log(JSON.stringify({ N: data.N, total: data.total, trails: data.trails, pickMs: data.pickMs, firstJ: first, firstIsContributor: data.attrs.aId[first] > 0.5, firstOrb: data.attrs.aScatter.slice(first * 3, first * 3 + 3), pts }, null, 1));
await browser.close();
