// Stills of the lights alone (page text hidden, quality held at 1) for glow.py, with a
// sharpness lever: window.devicePixelRatio made to read --dpr, so the page's sharpness() returns
// it, up to its own top (Audit E; since step 4b a desktop's top is 1.25: for 1.5 and 1.75, run a
// scratch clone with the 1.25 in core/renderer.ts set to 1.75). Quality is pinned with ?quality=1.
// Dev server only (drives window.__grFrame).
//   node scripts/gratitude-check/lights/shoot.mjs --url http://localhost:3006/gratitude --tag px175 [--dpr 1.25] [--device "iPhone 15"] [--out DIR] \
//        close:0.8@as=orb-held raise:0.1@as=orb-rise explore:0.5@cam=x,y,z,x,y,z explore:0.5@hash=1039 explore:0.5@search=Wangmo
// Writes <as or chapter-p>-<tag>.png (PNG, for exact pixel maths), and beside it <...>.json: the
// first light's centre on screen and CSS px per world unit there (read by glow.py).
import { chromium, devices } from "playwright";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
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
const pinned = new URL(o.url);
if (!pinned.searchParams.has("quality")) pinned.searchParams.set("quality", "1");
await page.goto(pinned.href);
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
  await page.evaluate(([y, n]) => { window.__grSetQuality?.(1); /* builds before step 4b */ for (let i = 0; i < n; i++) window.__grFrame(y, 1 / 24); }, [y, Number(o.settle ?? 120)]);
  const ratio = await page.evaluate(() => document.querySelector("canvas").width / innerWidth);
  const name = `${tag("as") ?? `${ch}-${p}`}-${o.tag}.png`;
  await page.screenshot({ path: join(out, name) });
  // Where the first light is (its centre on screen, in CSS px) and how many CSS px a world unit
  // is there, so glow.py can measure on the light itself and in world units (step 4a: a phone and
  // a desktop compared). Its place is CROWD_VERT's, before the descent: out of the hands along
  // one cubic to its place in the mandala. Development only (window.__grScene).
  const orb = await page.evaluate(([PAN]) => {
    const { scene, camera, THREE } = window.__grScene;
    let pts = null;
    scene.traverse((o) => { const u = o.material?.uniforms; if (o.isPoints && u?.uGather && u.uLag?.value === 0 && o.geometry.attributes.aOrder) pts = o; });
    if (!pts) return null;
    const u = pts.material.uniforms, A = pts.geometry.attributes;
    let j = 0;
    for (let i = 0; i < A.aOrder.count; i++) if (A.aOrder.getX(i) === 0) { j = i; break; }
    const from = new THREE.Vector3().fromBufferAttribute(A.aScatter, j);
    const rnd = A.aRand.getX(j), mx = A.aMand.getX(j), my = A.aMand.getY(j);
    const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    let up = Math.pow(ss(PAN, PAN + 0.4, u.uGather.value), 1.6);
    const cs = Math.cos(u.uSpin.value), sn = Math.sin(u.uSpin.value);
    const H = u.uMandC.value.clone().addScaledVector(u.uMandU.value, (cs * mx - sn * my) * u.uMandR.value).addScaledVector(u.uMandV.value, (sn * mx + cs * my) * u.uMandR.value);
    const a1 = from.clone().add(new THREE.Vector3(0, 6 + rnd * 4, 0));
    const a2 = H.clone().sub(H.clone().sub(u.uMandC.value).multiplyScalar(0.3)).sub(new THREE.Vector3(0, 3, 0));
    const m = 1 - up;
    const p = from.clone().multiplyScalar(m * m * m).addScaledVector(a1, 3 * m * m * up).addScaledVector(a2, 3 * m * up * up).addScaledVector(H, up * up * up).applyMatrix4(pts.matrixWorld);
    camera.updateMatrixWorld();
    const depth = -p.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const r = document.querySelector("canvas").getBoundingClientRect();
    const ndc = p.clone().project(camera);
    // The orb's own radius in the world, as held: the figure's orb part (aPart 7) about uOrbAt,
    // times the people's instance scale.
    let orbR = null;
    scene.traverse((o) => {
      const fu = o.material?.uniforms;
      if (orbR !== null || !o.isInstancedMesh || !fu?.uOrbAt || !o.geometry.attributes.aPart) return;
      const P = o.geometry.attributes.position, part = o.geometry.attributes.aPart, c = fu.uOrbAt.value;
      let rr = 0;
      for (let i = 0; i < P.count; i++) if (Math.abs(part.getX(i) - 7) < 0.5) rr = Math.max(rr, Math.hypot(P.getX(i) - c.x, P.getY(i) - c.y, P.getZ(i) - c.z));
      const M = new THREE.Matrix4(); o.getMatrixAt(0, M);
      const sc = new THREE.Vector3(); M.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc);
      orbR = rr * sc.x * o.matrixWorld.getMaxScaleOnAxis();
    });
    return { descend: u.uDescend.value, orbRadiusWorld: orbR, gather: u.uGather.value, depth, fov: camera.fov,
      centre_css: [r.left + (ndc.x + 1) / 2 * r.width, r.top + (1 - ndc.y) / 2 * r.height],
      cssPerWorld: r.height / (2 * Math.tan((camera.fov * Math.PI) / 360) * depth) };
  }, [0.07]);
  if (orb) writeFileSync(join(out, name.replace(/\.png$/, ".json")), JSON.stringify({ ratio, ...orb }, null, 1));
  console.log(join(out, name), "canvas ratio", ratio.toFixed(3), orb ? `orb at ${orb.centre_css.map((v) => v.toFixed(1))}, ${orb.cssPerWorld.toFixed(1)} css px per unit${orb.descend > 0 ? " (descending: place not computed for that)" : ""}` : "");
}
await browser.close();
