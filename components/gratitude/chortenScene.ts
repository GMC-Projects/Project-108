/**
 * The scene behind /gratitude: the real Mau Chhu valley at Gelephu, with the
 * night's lights on it.
 *
 *  - valley.glb (scripts/valley): the terrain from the Copernicus 30 m
 *    elevation model, painted here from Poly Haven textures by height, slope
 *    and the Mau Chhu's gravel bed. site.ts, baked alongside, holds where the
 *    108 and the crowd stand.
 *  - the 108 foundations along the Mau Chhu's east bank, each with four
 *    spotlights set in the ground at its corners, shining up into the space
 *    where its chorten will stand
 *  - the crowd: gold lights held by the attendees, in eight gatherings on the
 *    west bank. At 3:00 AM they leave the bank and form one chorten, CHORTEN;
 *    the first 1,265 of them are the contributors' lights, which can be
 *    searched, picked and shared.
 *  - the other 107: solid chortens, turned from 108.bt's chorten outline,
 *    which rise out of their sites as the camera pulls back at the end.
 *
 * A sky dome and the light move with the clock: a clear moonlit night with
 * 108.bt's clouds (indigo, a few stars, clouds lit round the moon), an
 * orange dawn while the chortens are raised, and a clear noon when the
 * camera pulls back to all 108. The pointer swings the camera a little, as
 * on 108.bt's hero.
 *
 * The camera moves between the valley view (from downstream and above,
 * looking back up the valley, as 108.bt opens its own) and a close shot of
 * CHORTEN from across the water. The page owns scroll and time and calls
 * frame() with the story's state.
 */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  mergeGeometries,
} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PROFILE, STUPA_ASPECT } from "./valley/chorten-profile";
import { ATTRIBUTION, FEET, bedEdge, groundAt } from "./valley/site";
import { stoneWest } from "./valley/river";
import { POLLEN_VERT, POLLEN_FRAG, RIP_FRAG, RIP_N } from "./shaders/pointer";
import { CSHADOW_VERT, CSHADOW_FRAG, BLUR_FRAG } from "./shaders/chortens";
import { FLECK_VERT, FLECK_FRAG, FIG_VERT, FIG_FRAG, CROWD_VERT, CROWD_FRAG, SEATED_VERT, SEATED_FRAG } from "./shaders/crowd";
import { loadValley, loadModels } from "./core/assets";
import { createRenderer } from "./core/renderer";
import { createPost } from "./core/post";
import { createQuality } from "./core/quality";
import { createResize } from "./core/resize";
import { createSky } from "./world/sky";
import { buildTerrain } from "./world/terrain";
import { buildMountains } from "./world/mountains";
import { buildChortens } from "./world/chortens";
import { buildFoundations, buildLamps } from "./world/sites";
import { buildPlants, buildMeadow, buildTreeShade } from "./world/vegetation";
import { buildMist } from "./world/mist";

export { ATTRIBUTION };

export type SceneState = {
  gather: number; // 0 the lights in the hands → 1 all in the mandala in the sky
  descend: number; // 0 in the mandala → 1 the chorten complete
  reveal: number; // contributor lights coming on
  valley: number; // the valley: 1 as it is, 0 graded to the page's maroon and gold
  toValley: number; // camera: 1 the valley view, 0 CHORTEN's close shot
  night: number; // the page's top to the close shot settled, 0..1, straight from the scroll: the camera's one way down the valley and in among the people to one of them
  release: number; // the raising's first part, 0..1: back from the orb, wide to the side
  breath: number; // the chorten complete, 0..1: one slow breath of light up through it
  pulse: number; // a slow wave through the waiting crowd, 0..1
  orbit: number; // the chorten complete, 0..1: the camera comes slowly round it and in (noon, lights)
  stone: number; // CHORTEN's stone rising through its lights, 0..1, the lights going into it
  many: number; // the camera pulls back out and the other 107 rise
  settle: number; // the ending's first part, 0..1: the camera on round the chorten while the night comes back and the stone rises
  daylight: number; // 0 night, through the blue hour, to 1 first light
  fade: number; // 1 visible → 0 hidden, as the record scrolls over
  time: number; // seconds, frozen under reduced motion
  dt: number;
  hold: boolean; // stop turning, e.g. while a chosen light faces the reader
  resting?: boolean; // drawn at a slower rate, nothing having been touched for a while
};

export type ChortenScene = {
  frame(s: SceneState): void;
  resize(): void;
  select(n: number): void;
  setHits(hits: Set<number>): void;
  pickAt(clientX: number, clientY: number): number;
  drag(dx: number): void;
  setDragging(on: boolean): void;
  dispose(): void;
};

/** The chorten the crowd forms: near the middle of the row, the 41st of the
    108 sites (FEET). */
const CHORTEN_SITE = 40;
/* The row as drawn: every ROW_STEP-th site, CHORTEN's own among them. The
   real 108 stood 108 m apart, six chortens' height and more; at the valley's
   scale all 108 crowd the bank, so a third of them, some 54 m apart, give
   the row its breadth. (The camera's way is still set along all 108, FEET.) */
const ROW_STEP = 3;
const SITES = FEET.filter((_, i) => (i - CHORTEN_SITE) % ROW_STEP === 0);
/** CHORTEN's place in SITES. */
const CHORTEN = Math.floor(CHORTEN_SITE / ROW_STEP);
/* A chorten's outline is R0 wide at its base and HS tall; on the row it is
   drawn at WALK times that, as 108.bt draws its own. */
const R0 = 0.55;
const HS = R0 * 2 * STUPA_ASPECT;
const WALK = 1.5;
const CHORTEN_H = HS * WALK;

const NIGHT = 0x0d0408; // the page's maroon-night

export async function createChortenScene(
  canvas: HTMLCanvasElement,
  contributorCount: number,
  valleyUrl: string,
): Promise<ChortenScene> {
  const {
    gltf,
    figGltf,
    figFarGltf,
    figDistantGltf,
    mandalaImg,
    detailTex,
    groundShade,
    grain0,
    grain1,
    nor0,
    nor1,
    nor2,
    gravelCol,
    bankGrain,
    waterNor,
    plantGrain,
    plantNormal,
    plantCover,
    riverTex,
    bankTex,
    bankShadeTex,
    plantsBin,
  } = await loadValley(valleyUrl);

  const { small, renderer, sharpness, pr } = createRenderer(canvas, NIGHT);

  const {
    heroGltf,
    nearGltf,
    rowGltf,
    peaksGltf,
    spotGltf,
    plinthGltf,
    grassGltf,
  } = await loadModels(valleyUrl, renderer, small);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 4000);

  let seed = 1265;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Raw brand hex: the shaders write these straight out, so skip three's
  // sRGB-to-linear conversion, which would turn the gold orange.
  const hex = (h: number) =>
    new THREE.Color().setHex(h, THREE.LinearSRGBColorSpace);

  const { composer, bokeh, bokehHalf, bokehMix, bloom, grade } = createPost({
    renderer,
    scene,
    camera,
    small,
    getNearOnly: () => nearOnly,
    hex,
    NIGHT,
  });

  const shared = { uTime: { value: 0 }, uScale: { value: 800 } };
  // The breeze's strength (WIND): none under reduced motion.
  const windU = { value: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1 };
  // Where the pointer meets the ground, and how hard it parts the grass there.
  // The pointer's ripples, TERRAIN_FRAG's uRipple (set below).
  const ripU = {
    uRipple: { value: null as THREE.Texture | null },
    uRipBox: { value: new THREE.Vector4(0, 0, 1, 0) },
  };
  let pointerMoved = false;
  const pushU = { uPointer: { value: new THREE.Vector3(0, -1e3, 0) }, uPush: { value: 0 }, uPushR: { value: 0.15 } };
  // While the chorten forms, only its own site is shown: the other
  // foundations sink away and their lamps go out (uSolo 1).
  const solo = {
    uSolo: { value: 0 },
    uDim: { value: 0 },
    uSoloAt: { value: new THREE.Vector3() },
  };
  // One set of light and fog for the valley, the river and the chortens.
  const night = {
    uMoon: { value: new THREE.Vector3(0.35, 0.8, 0.5).normalize() },
    // Set each frame from KEYS: the moon's or the sun's light, and the sky's.
    uMoonCol: { value: new THREE.Vector3(0.32, 0.4, 0.58) },
    uAmbient: { value: new THREE.Vector3(0.035, 0.045, 0.075) },
    uNight: { value: hex(NIGHT) },
    uHaze: { value: hex(NIGHT) },
    uFogNear: { value: 700 },
    uFogFar: { value: 2600 },
    uShow: { value: 1 },
  };
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  // The valley view's eye and target (the camera section below explains them).
  const rowXs = FEET.map((f) => f[0]);
  const rowZs = FEET.map((f) => f[2]);
  const rowCx = (Math.min(...rowXs) + Math.max(...rowXs)) / 2;
  const rowCz = (Math.min(...rowZs) + Math.max(...rowZs)) / 2;
  const T0 = new THREE.Vector3(rowCx, groundAt(rowCx, rowCz) + 10, rowCz);
  // 108.bt's direction, brought in closer, so the valley floor and the row fill the frame.
  const C0 = T0.clone().add(
    new THREE.Vector3(525, 135, 190).multiplyScalar(0.5),
  );

  // The valley model's bundles, shared by the sky, the land, the chortens and the crowd
  // (made before the sky, which sets dayU; the land is built in world/terrain.ts).
  // (The gathering's own marks on the ground, filled in once the people are placed.)
  const crowdMap = {
    uCrowd: { value: null as THREE.Texture | null },
    uCrowdBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uCrowdOn: { value: 0 },
    uGatherT: { value: 0 },
    uOrbWarm: { value: hex(0xffc070) },
    uGroups: {
      value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 1)),
    },
    uGroupTurn: { value: new Array(8).fill(0) as number[] },
  };
  const dayU = { value: 0 };
  // (Filled in once the chortens are placed: their soft shadows, CSHADOW_*.)
  const chShadowU = {
    uChShadow: { value: null as THREE.Texture | null },
    uChBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uChAmt: { value: 0 },
  };
  const { skyMat, sky, daylight, moonDir, nightLight, noonSun } = createSky({
    hex,
    NIGHT,
    night,
    shared,
    dayU,
    T0,
    C0,
    scene,
    geometries,
    materials,
  });

  const { textures, bankPx, bankSink } = buildTerrain({
    gltf,
    renderer,
    small,
    detailTex,
    grain0,
    grain1,
    nor0,
    nor1,
    nor2,
    gravelCol,
    bankGrain,
    waterNor,
    groundShade,
    plantCover,
    riverTex,
    bankTex,
    bankShadeTex,
    night,
    ripU,
    moonDir,
    chShadowU,
    crowdMap,
    dayU,
    shared,
    windU,
    scene,
    geometries,
    materials,
  });

  // The scenery's own dice, so adding to it never moves the people's seats.
  let sseed = 108;
  const srnd = () => {
    sseed = (sseed * 16807) % 2147483647;
    return (sseed - 1) / 2147483646;
  };
  buildMountains({
    peaksGltf,
    grain0,
    srnd,
    night,
    dayU,
    scene,
    geometries,
    materials,
  });

  function layer(
    attrs: Record<string, [Float32Array, number]>,
    vert: string,
    frag: string,
    uniforms: Record<string, THREE.IUniform>,
  ) {
    const g = new THREE.BufferGeometry();
    for (const [name, [arr, size]] of Object.entries(attrs))
      g.setAttribute(name, new THREE.BufferAttribute(arr, size));
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...shared, uAlpha: { value: 1 }, ...uniforms },
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false; // the crowd moves in the shader
    pts.renderOrder = 2;
    scene.add(pts);
    geometries.push(g);
    materials.push(m);
    return { g, m };
  }
  const feet = SITES.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const allFeet = FEET.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const foot = feet[CHORTEN];
  solo.uSoloAt.value.copy(foot);

  const { m4, rows, hero1, heroMat, BASE_M, TALL_M, nearMat, stupaMat, placeRow, keyLight, fillLight, chortenAt } = buildChortens({
    heroGltf,
    nearGltf,
    rowGltf,
    renderer,
    small,
    textures,
    hex,
    night,
    dayU,
    feet,
    CHORTEN,
    CHORTEN_H,
    scene,
    geometries,
    materials,
  });

  const { BASE, yaw, up, foundGeo, foundMat } = buildFoundations({
    plinthGltf,
    grain0,
    feet,
    m4,
    hex,
    night,
    solo,
    R0,
    WALK,
    scene,
    geometries,
    materials,
  });

  const { plantAt, plantSize, plantKind } = buildPlants({
    plantsBin,
    plantGrain,
    plantNormal,
    renderer,
    small,
    textures,
    night,
    solo,
    dayU,
    shared,
    windU,
    scene,
    geometries,
    materials,
  });

  const { footHalf, contact, fixtures, lightsMat, beamMat, siteLamps, beams, fixtureParts, lensMat, lensCol } = buildLamps({
    spotGltf,
    foundGeo,
    feet,
    foot,
    yaw,
    up,
    m4,
    BASE,
    rnd,
    layer,
    pr,
    hex,
    night,
    solo,
    shared,
    CHORTEN,
    CHORTEN_H,
    scene,
    geometries,
    materials,
  });

  /* The chortens' shadows (CSHADOW_*): each chorten's shape flattened along
     the light, drawn from above into a map of the row (the brightest where
     several fall), softened, and laid on the land by TERRAIN_FRAG (uChShadow),
     so they follow the ground and the grass grows in them; one for each of
     the chortens' meshes, sharing its places, drawn when it is shown. */
  const shadowPairs: [THREE.InstancedMesh, THREE.InstancedMesh][] = [];
  const shadowMaps: THREE.WebGLRenderTarget[] = [];
  let shadeRow: () => void = () => {};
  // (Counts each time the shadows are drawn again: the grass's pictures of
  // the ground are taken again after them.)
  let shadeCount = 0;
  {
    const drop = Math.max(
      0,
      foot.y - groundAt(foot.x + footHalf + 0.4, foot.z),
    );
    for (const [src, build] of [
      ...rows.map(
        (r) => [r.mesh, r.mesh.material as THREE.MeshStandardMaterial] as const,
      ),
      [hero1, heroMat] as const,
    ].map(
      ([m, mat]) => [m, mat.userData.build as { value: number }] as const,
    )) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CSHADOW_VERT,
        fragmentShader: CSHADOW_FRAG,
        uniforms: {
          uMoon: night.uMoon,
          uRise: build,
          uBaseM: { value: BASE_M },
          uTallM: { value: TALL_M },
          uFootHalf: { value: footHalf },
          uDrop: { value: drop },
        },
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      });
      materials.push(mat);
      const sh = new THREE.InstancedMesh(src.geometry, mat, src.count);
      sh.instanceMatrix = src.instanceMatrix;
      sh.frustumCulled = false;
      shadowPairs.push([src, sh]);
    }
    // The map: over the row and some way round it, from straight above.
    const xs = feet.map((f) => f.x),
      zs = feet.map((f) => f.z);
    const M = 20;
    const x0 = Math.min(...xs) - M,
      x1 = Math.max(...xs) + M,
      z0 = Math.min(...zs) - M,
      z1 = Math.max(...zs) + M;
    const N = small ? 1024 : 2048;
    const opts = { depthBuffer: false } as const;
    const mapA = new THREE.WebGLRenderTarget(N, N, opts),
      mapB = new THREE.WebGLRenderTarget(N, N, opts);
    shadowMaps.push(mapA, mapB);
    const cam = new THREE.OrthographicCamera(
      (x0 - x1) / 2,
      (x1 - x0) / 2,
      (z1 - z0) / 2,
      (z0 - z1) / 2,
      -500,
      500,
    );
    cam.up.set(0, 0, -1);
    cam.position.set((x0 + x1) / 2, 100, (z0 + z1) / 2);
    cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    cam.updateMatrixWorld();
    const blurMat = new THREE.ShaderMaterial({
      vertexShader:
        "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: BLUR_FRAG,
      uniforms: {
        uMap: { value: null as THREE.Texture | null },
        uStep: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    });
    materials.push(blurMat);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
    quad.frustumCulled = false;
    geometries.push(quad.geometry);
    const blurCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    chShadowU.uChShadow.value = mapA.texture;
    chShadowU.uChBox.value.set(x0, z0, x1, z1);
    // (Under a metre of softening: the edge soft, the chorten's shape kept.)
    const SOFT = 0.12 / ((x1 - x0) / N);
    let key = "";
    shadeRow = () => {
      const shown = shadowPairs.filter(([src]) => src.visible);
      const m = night.uMoon.value as THREE.Vector3;
      const now =
        [
          m.x,
          m.y,
          m.z,
          ...shown.map(
            ([src, sh]) =>
              Number(
                (sh.material as THREE.ShaderMaterial).uniforms.uRise.value,
              ) +
              src.instanceMatrix.version * 7,
          ),
        ]
          .map((v) => v.toFixed(3))
          .join() + shown.length;
      if (now === key) return;
      key = now;
      shadeCount++;
      const was = renderer.getRenderTarget();
      const clear = renderer.getClearColor(new THREE.Color()),
        alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.setRenderTarget(mapA);
      renderer.clear();
      // (Each drawn over the last: not cleared between.)
      const clearing = renderer.autoClear;
      renderer.autoClear = false;
      for (const [, sh] of shown) renderer.render(sh, cam);
      renderer.autoClear = clearing;
      for (let pass = 0; pass < 2; pass++) {
        blurMat.uniforms.uMap.value = mapA.texture;
        blurMat.uniforms.uStep.value.set(SOFT / N, 0);
        renderer.setRenderTarget(mapB);
        renderer.render(quad, blurCam);
        blurMat.uniforms.uMap.value = mapB.texture;
        blurMat.uniforms.uStep.value.set(0, SOFT / N);
        renderer.setRenderTarget(mapA);
        renderer.render(quad, blurCam);
      }
      renderer.setClearColor(clear, alpha);
      renderer.setRenderTarget(was);
    };
  }

  /* ── The crowd, and the chorten it becomes ──
     Targets follow 108.bt's own chorten figure at the row's scale: a 26-turn
     helix round the outline, a shell, an inner haze and a bright core. */
  const prof = (t: number) => {
    const f = Math.min(Math.max(t, 0), 1) * (PROFILE.length - 1);
    const i = Math.floor(f);
    const a = PROFILE[i];
    const b = PROFILE[Math.min(i + 1, PROFILE.length - 1)];
    return (a + (b - a) * (f - i)) * R0;
  };
  const N = small ? 4500 : 9000;
  const TOTAL = Math.min(contributorCount, N);
  const tgt = new Float32Array(N * 3),
    sct = new Float32Array(N * 3);
  const rand = new Float32Array(N),
    ord = new Float32Array(N),
    ids = new Float32Array(N);
  /* The eight gatherings of the day, along the left bank across from the row,
     each a different size and set back a different distance from the water.
     Each is people seated in rows facing the river, as on the night, every
     one holding an orb: the crowd's lights, one to a person. People are drawn
     at the chortens' scale (PERSON units to the metre: a 15 m chorten is about
     three units), not the valley's. */
  const PERSON = 0.2;
  const SEAT = 1.6 * PERSON; // along a row
  const ROW = 2.0 * PERSON; // between rows
  // Along the stretch of west bank the valley view shows (measured on screen:
  // x 180 to 440), at uneven gaps: some close together, some far apart, so
  // they read as gatherings that formed, not stepping stones.
  const gaps = Array.from({ length: 7 }, () => 0.45 + rnd() * 1.1);
  const xAt = (k: number) =>
    180 +
    (gaps.slice(0, k).reduce((t, v) => t + v, 0) /
      gaps.reduce((t, v) => t + v, 0)) *
      260;
  const nearest = () =>
    [0, 1, 2, 3, 4, 5, 6, 7].reduce(
      (best, k) =>
        Math.abs(xAt(k) - foot.x) < Math.abs(xAt(best) - foot.x) ? k : best,
      0,
    );
  // How steep the ground is at x, z.
  const steep = (x: number, z: number) =>
    Math.hypot(
      groundAt(x + 3, z) - groundAt(x - 3, z),
      groundAt(x, z + 3) - groundAt(x, z - 3),
    ) / 6;
  const GROUPS = Array.from({ length: 8 }, (_, k) => {
    const rz = 4 + rnd() * 2;
    // In one line along the bank, each about as far from the water, with a
    // little give: set further back by turns, or further still, one stood in
    // front of another from above.
    const back = [5, 7, 6, 8, 6, 7, 5, 6][k];
    // (Back from the river's stone by a bank's width of rough grass; where the
    // river swings away across its bed, they follow it.)
    const zAt = (x: number) =>
      Math.min(bedEdge(x, "west"), stoneWest(x)) + 11 + back + rz;
    const x = xAt(k);
    // (One on a hillside kept small and close: spread over the slope, seen
    // from down the valley, its lights are drawn into a bright streak at the
    // crest.)
    const hill = steep(x, zAt(x)) > 0.08;
    return {
      x,
      back,
      z: zAt(x),
      // (The one the camera comes down among kept to a middling size: its
      // people are drawn in full, and many more would weigh on the scroll.)
      // (Each its own size, from the far end: one clearly large, one large,
      // one small, the rest between; the dice still thrown, so nothing after
      // moves.)
      size: Math.min(
        (rnd(), [0.9, 1.0, 0.4, 1.0, 2.6, 0.7, 1.6, 1.0][k]),
        k === nearest() ? 0.75 : hill ? 0.45 : 3,
      ),
      // Each its own outline: longer or rounder, turned a little to the bank,
      // and uneven round its edge (lobes at a phase of its own).
      aspect: 1.1 + rnd() * 0.7,
      // (Turned well enough that, seen down the valley, no row lines up with
      // the eye: one that does stacks its lights into a bright streak.)
      turn: (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.3),
      lobes: [rnd() * 6.28, rnd() * 6.28, 0.18 + rnd() * 0.22],
    };
  });
  // The figure: its parts merged into one geometry, each marked by part.
  const PART: Record<string, number> = {
    robe: 0,
    skin: 1,
    cuff: 2,
    hair: 3,
    grey: 4,
    sock: 5,
    kera: 6,
    orb: 7,
    fold: 8,
  };
  const figureGeo = (src: GLTF) => {
    const figParts: THREE.BufferGeometry[] = [];
    src.scene.updateMatrixWorld(true);
    src.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      const n = g.getAttribute("position").count;
      // How much of the skin is hair (painted on the scalp, in the red of the
      // second colour set: Blender's exporter writes a blank one first).
      const colour = g.getAttribute("color_1") ?? g.getAttribute("color");
      const hair = new Float32Array(n);
      // ...and in its green, the cloth's own shade: the crease under the
      // pouch, the line along the front's overlap.
      const fold = new Float32Array(n);
      if (colour)
        for (let i = 0; i < n; i++) {
          hair[i] = colour.getX(i);
          fold[i] = colour.getY(i);
        }
      for (const k of Object.keys(g.attributes))
        if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      g.setAttribute("aHair", new THREE.BufferAttribute(hair, 1));
      g.setAttribute("aFold", new THREE.BufferAttribute(fold, 1));
      const part = PART[(m.material as THREE.Material).name] ?? 0;
      g.setAttribute(
        "aPart",
        new THREE.BufferAttribute(new Float32Array(n).fill(part), 1),
      );
      figParts.push(g.index ? g.toNonIndexed() : g);
    });
    const merged = mergeGeometries(figParts)!;
    for (const g of figParts) g.dispose();
    geometries.push(merged);
    return merged;
  };
  // One person, in full and simplified; each seat their own colours and
  // turn, and some grey-haired.
  const figGeo = figureGeo(figGltf);
  const figGeoFar = figureGeo(figFarGltf);
  const figGeoDistant = figureGeo(figDistantGltf);
  const orbLocal = figGltf.scene
    .getObjectByName("orb")!
    .getWorldPosition(new THREE.Vector3());

  // The seats: in each gathering, rows across the bank, bowed a little toward
  // the river, with an aisle about every ninth seat, rounded off at the ends.
  type Seat = { x: number; y: number; z: number; yaw: number; group: number };
  const seats: Seat[] = [];
  const weight = GROUPS.reduce((t, g) => t + g.size, 0);
  // Some not in any gathering: in small knots by a gathering's edge, come
  // late, and out between them.
  // (More out in four of the gaps, counting from the far end: between the
  // 1st and 2nd, 2nd and 3rd, 3rd and 4th, and 7th and 8th.)
  const GAPS = [0, 1, 2, 6];
  const STRAY_GAP = Math.round(N * 0.0125);
  const STRAY = Math.round(N * 0.06) + GAPS.length * STRAY_GAP;
  GROUPS.forEach((g, k) => {
    const n =
      k === GROUPS.length - 1
        ? N - STRAY - seats.length
        : Math.round(((N - STRAY) * g.size) / weight);
    const b = Math.sqrt((n * SEAT * ROW) / Math.PI / g.aspect) * 1.08; // depth half-width
    const a = b * g.aspect; // along the river
    crowdMap.uGroups.value[k].set(g.x, g.z, a * 2, b * 2);
    crowdMap.uGroupTurn.value[k] = -g.turn;
    const cand: { x: number; z: number; m: number }[] = [];
    for (let i = -Math.ceil(a / SEAT) - 2; i <= Math.ceil(a / SEAT) + 2; i++) {
      for (let r = -Math.ceil(b / ROW) - 2; r <= Math.ceil(b / ROW) + 2; r++) {
        // (The aisles wander a little from row to row: walked, not ruled.)
        if ((i + Math.round(Math.sin(r * 0.45 + k * 2.1) * 1.4)) % 9 === 0)
          continue;
        // (Every other row shifted half a place, as people settle between
        // those in front, not square behind them.)
        const dx = i * SEAT + (r & 1 ? SEAT * 0.5 : 0);
        const dz = r * ROW + dx * dx * 0.025;
        // (Never on the stones or in the water.)
        if (g.z + dz < stoneWest(g.x + dx) + 3) continue;
        // Uneven round the edge, and thinning toward it: full in the middle,
        // sparser out to the edge, a few sitting apart beyond it.
        const th = Math.atan2(dz / b, dx / a);
        const [p1, p2, amp] = g.lobes;
        const edge =
          1 + amp * Math.sin(2 * th + p1) + amp * 0.6 * Math.sin(3 * th + p2);
        const rr = ((dx / a) ** 2 + (dz / b) ** 2) / (edge * edge);
        cand.push({ x: dx, z: dz, m: rr + rnd() * (0.3 + 1.2 * rr) });
      }
    }
    cand.sort((p, q) => p.m - q.m);
    for (const c of cand.slice(0, n)) {
      // Where each actually sat: near their place, not on it; the whole
      // gathering turned a little to the bank.
      const ct = Math.cos(g.turn),
        stn = Math.sin(g.turn);
      // (Enough that from afar no pattern of rows shows through. In the far
      // gatherings, where only the lights are ever seen, anywhere in their own
      // place: a row there seen end on stacks its lights into a bright streak.)
      const loose = k === nearest() ? 0.7 : 1;
      const x = g.x + c.x * ct - c.z * stn + (rnd() - 0.5) * SEAT * loose;
      const z =
        g.z +
        c.x * stn +
        c.z * ct +
        (rnd() - 0.5) * ROW * loose * (k === nearest() ? 1 : 1.4);
      // Facing the river (figure's +Z to the world's -z), a little turned
      // each, and now and then one turned well round, to a neighbour.
      const turned = rnd() < 0.12 ? (rnd() - 0.5) * 1.8 : 0;
      seats.push({
        x,
        y: groundAt(x, z),
        z,
        yaw: Math.PI + (rnd() - 0.5) * 0.5 + turned,
        group: k,
      });
    }
  });
  for (let i = 0; i < STRAY; ) {
    // Most just outside a gathering's edge; the rest out between two of
    // them, off the line between. Alone, in twos and threes, or a larger
    // knot of up to eight, a row or two deep. (The last of them all out in
    // GAPS, a quarter to each.)
    const inGap = i >= STRAY - GAPS.length * STRAY_GAP;
    const k = inGap
      ? GAPS[
          Math.min(
            GAPS.length - 1,
            Math.floor((i - (STRAY - GAPS.length * STRAY_GAP)) / STRAY_GAP),
          )
        ]
      : Math.floor(rnd() * (GROUPS.length - 1));
    let cx: number, cz: number, group: number;
    if (!inGap && rnd() < 0.6) {
      group = k + (rnd() < 0.5 ? 0 : 1);
      const gv = crowdMap.uGroups.value[group];
      const th = rnd() * Math.PI * 2;
      const out = 0.55 + rnd() * 0.35; // of uGroups' half-size (twice the gathering's)
      cx = GROUPS[group].x + Math.cos(th) * gv.z * out;
      cz = GROUPS[group].z + Math.sin(th) * gv.w * out;
    } else {
      const t = 0.2 + rnd() * 0.6;
      group = t < 0.5 ? k : k + 1;
      cx =
        THREE.MathUtils.lerp(GROUPS[k].x, GROUPS[k + 1].x, t) +
        (rnd() - 0.5) * 8;
      cz =
        THREE.MathUtils.lerp(GROUPS[k].z, GROUPS[k + 1].z, t) +
        (rnd() - 0.5) * 12;
    }
    // (None near the gathering the camera comes down among: its people are
    // drawn in full, these only as lights, and there they would float.)
    const hg = crowdMap.uGroups.value[nearest()];
    if (Math.hypot(cx - hg.x, cz - hg.y) < Math.max(hg.z, hg.w) * 1.1) continue;
    const roll = rnd();
    const together =
      roll < 0.35
        ? 1
        : roll < 0.75
          ? 2 + Math.floor(rnd() * 2)
          : 4 + Math.floor(rnd() * 5);
    for (let j = 0; j < together && i < STRAY; j++, i++) {
      const x = cx + (j % 3) * SEAT * (0.9 + rnd() * 0.3);
      const z = cz + Math.floor(j / 3) * ROW + (rnd() - 0.5) * ROW * 0.5;
      // (Never on the stones or in the water.)
      if (z < stoneWest(x) + 3) continue;
      seats.push({
        x,
        y: groundAt(x, z),
        z,
        yaw: Math.PI + (rnd() - 0.5) * 0.9,
        group,
      });
    }
  }
  // Shuffled, so the contributors' lights are spread through every gathering.
  for (let i = seats.length - 1; i > 0; i--) {
    const k = Math.floor(rnd() * (i + 1));
    [seats[i], seats[k]] = [seats[k], seats[i]];
  }
  // No tree or bush among the gatherings or out in the grass between them,
  // where the people sit: none within a few units of anyone, nor in the band
  // along the bank joining one gathering to the next. (Laid out from the
  // river's edge, the gatherings moved back with it when it widened, in
  // among a few bushes and under trees.)
  if (plantAt && plantSize) {
    const band = (x: number, z: number) => {
      let d = Infinity;
      for (let k = 0; k + 1 < GROUPS.length; k++) {
        const a = GROUPS[k],
          b = GROUPS[k + 1];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.min(
          Math.max(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0),
          1,
        );
        d = Math.min(d, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
      }
      return d;
    };
    const near = new Map<string, Seat[]>();
    const cell = (x: number, z: number) =>
      `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    for (const st of seats) {
      const c = cell(st.x, st.z);
      if (!near.has(c)) near.set(c, []);
      near.get(c)!.push(st);
    }
    const bySeat = (x: number, z: number) => {
      const i = Math.floor(x / 8),
        j = Math.floor(z / 8);
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++)
          for (const st of near.get(`${a},${b}`) ?? [])
            if (Math.hypot(st.x - x, st.z - z) < 6) return true;
      return false;
    };
    const sz = plantSize.array as Float32Array;
    for (let i = 0; i < sz.length; i++) {
      const x = plantAt[i * 3],
        z = plantAt[i * 3 + 2];
      if (x < GROUPS[0].x - 30 || x > GROUPS[GROUPS.length - 1].x + 30)
        continue;
      if (band(x, z) < 14 || bySeat(x, z)) sz[i] = 0;
    }
    plantSize.needsUpdate = true;
  }
  const tmpV = new THREE.Vector3();
  const handAt = (st: Seat, out: THREE.Vector3) =>
    out
      .copy(orbLocal)
      .multiplyScalar(PERSON)
      .applyAxisAngle(up, st.yaw)
      .add(new THREE.Vector3(st.x, st.y, st.z));

  /* The gathering straight across the river from CHORTEN's site, and in it
     the one person the camera comes to: in the front row, near the middle. */
  const hero = GROUPS.reduce(
    (best, g, k) =>
      Math.abs(g.x - foot.x) < Math.abs(GROUPS[best].x - foot.x) ? k : best,
    0,
  );
  const heroSeats = seats.filter((st) => st.group === hero);
  const g0 = GROUPS[hero];
  const front = heroSeats.filter((st) => Math.abs(st.x - g0.x) < 1.5);
  const one = (front.length ? front : heroSeats).reduce((a2, b2) =>
    b2.z < a2.z ? b2 : a2,
  );
  // (The one the camera comes to faces the river: the close shot is framed
  // on that.)
  one.yaw = Math.PI + THREE.MathUtils.clamp(one.yaw - Math.PI, -0.2, 0.2);
  const oneOrb = handAt(one, new THREE.Vector3());

  /* ── Close by: the fireflies ── (FLECK_*) */
  const flies = (() => {
    const onLand = (x: number, z: number, bank: "west" | "east") =>
      bank === "west"
        ? z > bedEdge(x, "west") + 0.6
        : z < bedEdge(x, "east") - 0.6;
    const clearOfFeet = (x: number, z: number) =>
      SITES.every(
        ([fx, , fz]) => Math.abs(x - fx) > 1.25 || Math.abs(z - fz) > 1.25,
      );
    const where = (
      cx: number,
      cz: number,
      radius: number,
      bank: "west" | "east",
    ) => {
      for (let tries = 0; tries < 40; tries++) {
        // Thicker toward the middle, thinning out at the edge.
        const r = radius * Math.sqrt(srnd()) * (0.4 + 0.6 * srnd());
        const a = srnd() * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (onLand(x, z, bank) && clearOfFeet(x, z)) return { x, z, r };
      }
      return null;
    };
    const flecks = (
      cx: number,
      cz: number,
      radius: number,
      count: number,
      bank: "west" | "east",
      lift: number,
    ) => {
      const pos: number[] = [];
      const sd: number[] = [];
      for (let i = 0; i < count; i++) {
        const w = where(cx, cz, radius, bank);
        if (!w) continue;
        pos.push(w.x, groundAt(w.x, w.z) + 0.02 + lift * srnd(), w.z);
        sd.push(srnd());
      }
      return {
        position: [new Float32Array(pos), 3] as [Float32Array, number],
        aSeed: [new Float32Array(sd), 1] as [Float32Array, number],
      };
    };
    // (108.bt's grass clumps read as shards and boards here, not grass: the
    // grass round the person the camera comes to is made below, BLADE_*.)
    // The fireflies: a few over the crowd's grass.
    const softU = { value: 1 };
    const flyU = () => ({
      uSize: { value: 0.04 },
      uMaxPx: { value: 9 * pr },
      uFly: { value: 1 },
      uCol: { value: hex(0xc8e66a) },
      uSoft: softU,
    });
    const fly = layer(
      flecks(one.x, one.z, 5, small ? 40 : 80, "west", 0.5),
      FLECK_VERT,
      FLECK_FRAG,
      flyU(),
    ).m;
    // (On trial: more of them, on their own dice, so the scene's other
    // dice fall as they did. `bank` null: either side of the river.)
    const extra = (
      cx: number,
      cz: number,
      radius: number,
      count: number,
      seed: number,
      bank: "west" | "east" | null,
    ) => {
      let sd = seed;
      const rnd = () => {
        sd = (sd * 16807) % 2147483647;
        return (sd - 1) / 2147483646;
      };
      const pos: number[] = [];
      const sds: number[] = [];
      for (let tries = 0; sds.length < count && tries < count * 20; tries++) {
        const r = radius * Math.sqrt(rnd());
        const a = rnd() * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (bank ? !onLand(x, z, bank) : !onLand(x, z, "west") && !onLand(x, z, "east")) continue;
        pos.push(x, groundAt(x, z) + 0.02 + 0.5 * rnd(), z);
        sds.push(rnd());
      }
      return layer(
        {
          position: [new Float32Array(pos), 3],
          aSeed: [new Float32Array(sds), 1],
        },
        FLECK_VERT,
        FLECK_FRAG,
        flyU(),
      ).m;
    };
    const more = extra(one.x, one.z, 5, small ? 25 : 50, 4409, "west");
    return { fly, more, extra };
  })();

  /* The ground as the land draws it (TERRAIN_FRAG: its light, patches, wear
     and the people's shadows), seen from straight above over a box (x0, z0,
     x1, z1) from `over` above it, so with the land's detail as from that
     far: for grass to grow out of in its colour (BLADE_FRAG's uGround).
     Taken before a frame is drawn whenever the light on it has changed,
     while the camera is within `near` of it. */
  const snaps: (() => void)[] = [];
  const groundTargets: THREE.WebGLRenderTarget[] = [];
  const groundSnap = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    over: number,
    near: number,
  ) => {
    const rt = new THREE.WebGLRenderTarget(
      small ? 512 : 1024,
      small ? 512 : 1024,
      { type: THREE.HalfFloatType },
    );
    groundTargets.push(rt);
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    let top = -Infinity;
    for (let i = 0; i <= 12; i++)
      for (let j = 0; j <= 12; j++)
        top = Math.max(
          top,
          groundAt(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * j) / 12),
        );
    const cam = new THREE.OrthographicCamera(
      (x0 - x1) / 2,
      (x1 - x0) / 2,
      (z1 - z0) / 2,
      (z0 - z1) / 2,
      0.01,
      over + 50,
    );
    // (Looking down, the picture's right along x, its top toward -z.)
    cam.up.set(0, 0, -1);
    cam.position.set(cx, top + over, cz);
    cam.lookAt(cx, top - 10, cz);
    cam.updateMatrixWorld();
    let key = "";
    snaps.push(() => {
      const p = camera.position;
      if (
        Math.hypot(
          Math.max(x0 - p.x, 0, p.x - x1),
          Math.max(z0 - p.z, 0, p.z - z1),
        ) > near
      )
        return;
      const m = night.uMoon.value as THREE.Vector3;
      const now = [
        m.x,
        m.y,
        m.z,
        dayU.value,
        night.uShow.value,
        crowdMap.uGatherT.value,
        crowdMap.uCrowdOn.value,
        shadeCount,
      ]
        .map((v) => Number(v).toFixed(3))
        .join();
      if (now === key) return;
      key = now;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(gltf.scene, cam);
      const clearing = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(contact, cam);
      renderer.autoClear = clearing;
      renderer.setRenderTarget(was);
    });
    return {
      uGround: { value: rt.texture },
      uGroundBox: { value: new THREE.Vector4(x0, z0, x1, z1) },
    };
  };
  /* The meadow's close-range parts (its blades, tussocks and dandelions),
     each drawn only while the camera is near enough that any of it can
     show: they sink into the ground with distance (uFade), and sunk, all of
     them were still drawn, millions of triangles in every frame of the
     story, the opening's far above them too. */
  const nearOnly: { mesh: THREE.Object3D; c: THREE.Vector3; reach: number }[] = [];

  buildMeadow({
    grassGltf,
    renderer,
    small,
    riverTex,
    seats,
    hero,
    one,
    bankSink,
    bankPx,
    m4,
    nearOnly,
    groundSnap,
    allFeet,
    foot,
    feet,
    yaw,
    footHalf,
    fixtures,
    night,
    shared,
    windU,
    pushU,
    crowdMap,
    dayU,
    solo,
    SITES,
    CHORTEN_SITE,
    scene,
    geometries,
    materials,
  });

  buildMist({
    night,
    dayU,
    shared,
    solo,
    scene,
    geometries,
    materials,
  });

  /* The mandala the lights make in the sky: above the gathering, a little
     behind its front row, so the first light rises straight up out of the
     hands to its centre. Seen from the camera's place below it, out at the
     water's edge (lookUp), and turned to face it. */
  const lookUp = new THREE.Vector3(g0.x - 14, 0, one.z - 48);
  lookUp.y = groundAt(lookUp.x, lookUp.z) + 0.8;
  const mandC = new THREE.Vector3(g0.x, one.y + 18, one.z + 5);
  const mandN = lookUp.clone().sub(mandC).normalize();
  const mandU = new THREE.Vector3().crossVectors(up, mandN).normalize();
  const mandV = new THREE.Vector3().crossVectors(mandN, mandU);
  const MAND_R = 9;
  // Its places: points along the image's gold lines, as many as there are lights.
  const mandPts = (() => {
    const S = 300;
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const cx = cv.getContext("2d", { willReadFrequently: true })!;
    cx.drawImage(mandalaImg, 0, 0, S, S);
    const px = cx.getImageData(0, 0, S, S).data;
    const ink: number[] = [];
    const wt: number[] = [];
    let total = 0;
    for (let i = 0; i < S * S; i++) {
      const w = (px[i * 4 + 3] / 255) * ((px[i * 4] + px[i * 4 + 1]) / 510);
      if (w < 0.25) continue;
      total += w;
      ink.push(i);
      wt.push(total);
    }
    const out: [number, number][] = [];
    for (let j = 0; j < N; j++) {
      const r = rnd() * total;
      let lo = 0;
      let hi = wt.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (wt[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      const i = ink[lo];
      out.push([
        (((i % S) + rnd()) / S) * 2 - 1,
        1 - ((Math.floor(i / S) + rnd()) / S) * 2,
      ]);
    }
    // Filled from the centre out, the first light at its very middle.
    out.sort((a2, b2) => Math.hypot(...a2) - Math.hypot(...b2));
    out[0] = [0, 0];
    return out;
  })();

  for (let j = 0; j < N; j++) {
    // Contributors only on the helix and shell, where they read as points of light.
    const u = j < TOTAL ? rnd() * 0.75 : rnd();
    let x: number, y: number, z: number;
    if (u < 0.34) {
      const t = rnd();
      const ha = t * 26 * Math.PI * 2;
      const r = prof(t) * 1.004;
      x = Math.cos(ha) * r;
      z = Math.sin(ha) * r;
      y = t * HS;
    } else {
      const v = (u - 0.34) / 0.66;
      const t = v < 0.78 ? rnd() : Math.pow(rnd(), 0.8);
      const a = rnd() * Math.PI * 2;
      const r =
        v < 0.6
          ? prof(t) * (1 + (rnd() - 0.5) * 0.045)
          : v < 0.78
            ? prof(t) * Math.pow(rnd(), 0.7)
            : prof(t) * Math.pow(rnd(), 4) * 0.5;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = t * HS;
    }
    tgt.set([x * WALK, y * WALK, z * WALK], j * 3);
    ord[j] = y / HS;
    // In the hands of the person in seat j.
    handAt(seats[j], tmpV);
    sct.set([tmpV.x, tmpV.y, tmpV.z], j * 3);
    rand[j] = rnd();
    ids[j] = j < TOTAL ? j + 1 : 0;
  }
  /* The order they leave in: by distance from that one orb (aOrder, 0..1).
     The places in the chorten are dealt out by the same order, lowest first,
     among the contributors and among the rest apart (the contributors keep
     the helix and shell, where they can be found). */
  const far = seats.map((st) => Math.hypot(st.x - one.x, st.z - one.z));
  const dealt = new Float32Array(N * 3);
  const deal = (js: number[]) => {
    // Nearest first: they come down first, from the mandala's centre.
    const byFar = [...js].sort((a2, b2) => far[a2] - far[b2]);
    const byLow = [...js].sort((a2, b2) => tgt[a2 * 3 + 1] - tgt[b2 * 3 + 1]);
    byFar.forEach((j, r) =>
      dealt.set(tgt.subarray(byLow[r] * 3, byLow[r] * 3 + 3), j * 3),
    );
  };
  const all = Array.from({ length: N }, (_, j) => j);
  deal(all.slice(0, TOTAL));
  deal(all.slice(TOTAL));
  tgt.set(dealt);
  /* The river of light: from the mandala's centre, out and down over the
     water, to the edge of the foundation, at its top. */
  const toSite = foot.clone().sub(mandC).setY(0).normalize();
  const ribbon = [
    mandC.clone(),
    mandC
      .clone()
      .addScaledVector(toSite, 10)
      .add(new THREE.Vector3(0, -6, 0)),
    foot
      .clone()
      .addScaledVector(toSite, -8)
      .add(new THREE.Vector3(0, 3.5, 0)),
    foot
      .clone()
      .addScaledVector(toSite, -1.25)
      .add(new THREE.Vector3(0, 0.3, 0)),
  ];
  const mand = new Float32Array(N * 2);
  let firstJ = 0;
  [...all]
    .sort((a2, b2) => far[a2] - far[b2])
    .forEach((j, r) => {
      ord[j] = r / (N - 1);
      mand.set(mandPts[r], j * 2);
      if (r === 0) firstJ = j;
    });
  const crowd = layer(
    {
      position: [tgt, 3],
      aScatter: [sct, 3],
      aRand: [rand, 1],
      aOrder: [ord, 1],
      aMand: [mand, 2],
      aId: [ids, 1],
      aHit: [new Float32Array(N), 1],
    },
    CROWD_VERT,
    CROWD_FRAG,
    {
      uSize: { value: 0.11 }, // an orb about 17 cm across, in its glow, at the people's scale
      uDotSize: { value: 0.016 * Math.pow(WALK, 0.85) * 1.2 },
      uMaxPx: { value: 420 * pr }, // an orb held close to the camera is large
      uMinPx: { value: 3 * pr },
      uReveal: { value: 0 },
      uSel: { value: 0 },
      uRot: { value: 0 },
      uPulse: { value: 0 },
      uGrow: { value: 1 },
      uFoot: { value: foot.clone() },
      uS0: { value: ribbon[0] },
      uS1: { value: ribbon[1] },
      uS2: { value: ribbon[2] },
      uS3: { value: ribbon[3] },
      uBreath: { value: 0 },
      uTall: { value: HS * WALK },
      uMandC: { value: mandC },
      uMandU: { value: mandU },
      uMandV: { value: mandV },
      uMandR: { value: MAND_R },
      uSpin: { value: 0 },
      uGather: { value: 0 },
      uDescend: { value: 0 },
      // Gold through and through: over the lit town a white core washed out.
      uCol: { value: hex(0xb8903f) },
      uCore: { value: hex(0xe2c788) },
      uHotCol: { value: hex(0xfff2d6) },
    },
  );
  const crowdMat = crowd.m;
  // (Under them, from afar, the people themselves: SEATED_*.)
  const seatedMat = new THREE.ShaderMaterial({
    vertexShader: SEATED_VERT,
    fragmentShader: SEATED_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...shared,
      uShow: night.uShow,
      uAlpha: { value: 1 },
      uMaxPx: { value: 40 * pr },
      uSize: { value: 0 },
      uCol: { value: hex(0x120c0a) },
    },
  });
  materials.push(seatedMat);
  const seated = new THREE.Points(crowd.g, seatedMat);
  seated.frustumCulled = false;
  seated.renderOrder = 1;
  scene.add(seated);

  /* The people themselves, in the gathering straight across the river from
     CHORTEN's site, where the camera will come down among them. Elsewhere on
     the bank a seated figure is under two pixels tall in every shot, so only
     the orbs are drawn there. */
  const ROBES = [
    0x5a2030, 0x6e4a2a, 0x2c3550, 0x34452f, 0x4a3a44, 0x7a2a2a, 0x3d3a36,
  ].map(hex);
  const figMat = new THREE.ShaderMaterial({
    vertexShader: FIG_VERT,
    fragmentShader: FIG_FRAG,
    uniforms: {
      ...night,
      uOrbAt: { value: orbLocal.clone() },
      uOrbCol: { value: hex(0xffd9a0) },
      uOrbOn: { value: 1 },
      uGather: { value: 0 },
      uFirstOff: { value: new THREE.Vector3() },
    },
  });
  materials.push(figMat);
  // In full within a few seats of the one the camera comes to, simplified
  // beyond, where a face is a few pixels, and simpler again past MID_FIG,
  // where a whole person is a few dozen: there the 5,000 triangles each of
  // eight hundred people cost more than the rest of the close shots.
  const NEAR_FIG = small ? 0.9 : 1.4;
  const MID_FIG = 4;
  const figDist = (st: Seat) => Math.hypot(st.x - one.x, st.z - one.z);
  const isNear = (st: Seat) => figDist(st) < NEAR_FIG;
  const turnQ = new THREE.Quaternion();
  const personScale = new THREE.Vector3(PERSON, PERSON, PERSON);
  const seatOf = new Map(seats.map((st, j) => [st, j]));
  // (Each person's robe drawn in seat order, whichever mesh they are in.)
  // (Those come late sit apart from it: see STRAY.)
  const peopleSeats = seats.filter((st) => st.group === hero);
  // Who sits where: by their own dice, so the seats and robes stay as they were.
  let pseed = 1265;
  const prnd = () => {
    pseed = (pseed * 16807) % 2147483647;
    return (pseed - 1) / 2147483646;
  };
  // (Robes by their own dice too, dealt along the bank, so moving the other
  // gatherings never changes what this one wears.)
  let rseed = 4021;
  const rrnd = () => {
    rseed = (rseed * 16807) % 2147483647;
    return (rseed - 1) / 2147483646;
  };
  const robeOf = new Map(
    [...peopleSeats]
      .sort((p, q) => p.x - q.x || p.z - q.z)
      .map((st) => [st, ROBES[Math.floor(rrnd() * ROBES.length)]]),
  );
  // (Not the one the camera comes to.)
  const greyOf = new Map(
    peopleSeats.map((st) => [st, st !== one && prnd() < 0.22 ? 1 : 0]),
  );
  const groupsOf: [THREE.BufferGeometry, Seat[]][] = [
    [figGeo, peopleSeats.filter(isNear)],
    [figGeoFar, peopleSeats.filter((st) => !isNear(st) && figDist(st) < MID_FIG)],
    [figGeoDistant, peopleSeats.filter((st) => figDist(st) >= MID_FIG)],
  ];
  // (From far off, as from the valley's opening, the people are only a few
  // pixels: there their robes dull this gathering among the others, which
  // show only their lights, so they are drawn only from near enough to read
  // as people: PEOPLE_FROM.)
  const peopleMeshes: THREE.InstancedMesh[] = [];
  const PEOPLE_FROM = 60;
  for (const [geo, list] of groupsOf) {
    const people = new THREE.InstancedMesh(geo, figMat, list.length);
    peopleMeshes.push(people);
    const tint = new Float32Array(list.length * 3);
    list.forEach((st, i) => {
      turnQ.setFromAxisAngle(up, st.yaw);
      people.setMatrixAt(
        i,
        m4.compose(tmpV.set(st.x, st.y, st.z), turnQ, personScale),
      );
      robeOf.get(st)!.toArray(tint, i * 3);
    });
    geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
    geo.setAttribute(
      "aLeave",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(list, (st) => ord[seatOf.get(st)!]),
        1,
      ),
    );
    geo.setAttribute(
      "aGrey",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(list, (st) => greyOf.get(st)!),
        1,
      ),
    );
    people.frustumCulled = false;
    scene.add(people);
  }
  /* The gathering's marks on the ground, painted once into a texture the
     terrain reads: under each person a soft shadow where they rest on it,
     and before them their orb's light (blue: when it leaves). Only for the
     gathering the camera comes down among; elsewhere they are too far off. */
  {
    const xs = peopleSeats.map((st) => st.x);
    const zs = peopleSeats.map((st) => st.z);
    const pad = 1;
    const x0 = Math.min(...xs) - pad;
    const z0 = Math.min(...zs) - pad;
    const w = Math.max(...xs) + pad - x0;
    const d = Math.max(...zs) + pad - z0;
    const SIZE = 2048;
    const px = SIZE / Math.max(w, d);
    const layer = () => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = SIZE;
      const cx = cv.getContext("2d")!;
      cx.fillStyle = "#000";
      cx.fillRect(0, 0, SIZE, SIZE);
      return { cv, cx };
    };
    const shadow = layer();
    const light = layer();
    const leave = layer();
    const orbFlat = new THREE.Vector3(orbLocal.x, 0, orbLocal.z).multiplyScalar(
      PERSON,
    );
    const blob = (
      cx: CanvasRenderingContext2D,
      x: number,
      z: number,
      r: number,
      a: number,
    ) => {
      const g = cx.createRadialGradient(
        (x - x0) * px,
        (z - z0) * px,
        0,
        (x - x0) * px,
        (z - z0) * px,
        r * px,
      );
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      cx.fillStyle = g;
      cx.fillRect((x - x0 - r) * px, (z - z0 - r) * px, 2 * r * px, 2 * r * px);
    };
    const seatIndex = new Map(seats.map((st, j) => [st, j]));
    // The moon's way across the ground (from it), for each person's shadow.
    const away = new THREE.Vector2(-nightLight.x, -nightLight.z).normalize();
    for (const st of peopleSeats) {
      // (Out past the gho's hem, darkest under it, and a soft shadow trailing
      // away from the moon.)
      blob(shadow.cx, st.x, st.z - 0.05 * PERSON, 0.95 * PERSON, 0.9);
      for (let k = 1; k <= 4; k++)
        blob(
          shadow.cx,
          st.x + away.x * k * 0.28 * PERSON,
          st.z + away.y * k * 0.28 * PERSON,
          (0.75 - k * 0.06) * PERSON,
          0.32 - k * 0.05,
        );
      const o = orbFlat
        .clone()
        .applyAxisAngle(up, st.yaw)
        .add(tmpV.set(st.x, 0, st.z));
      blob(light.cx, o.x, o.z, 1.0 * PERSON, 0.9);
      const v = Math.round(ord[seatIndex.get(st)!] * 255);
      leave.cx.fillStyle = `rgb(${v},${v},${v})`;
      leave.cx.beginPath();
      leave.cx.arc(
        (o.x - x0) * px,
        (o.z - z0) * px,
        1.3 * PERSON * px,
        0,
        Math.PI * 2,
      );
      leave.cx.fill();
    }
    const read = (cv: HTMLCanvasElement) =>
      cv.getContext("2d")!.getImageData(0, 0, SIZE, SIZE).data;
    const [a, b, e] = [read(shadow.cv), read(light.cv), read(leave.cv)];
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) {
      data[i * 4] = a[i * 4];
      data[i * 4 + 1] = b[i * 4];
      data[i * 4 + 2] = e[i * 4];
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    crowdMap.uCrowd.value = tex;
    crowdMap.uCrowdBox.value.set(x0, z0, SIZE / px, SIZE / px);
    crowdMap.uCrowdOn.value = 1;
  }
  crowdMat.uniforms.uLag = { value: 0 };
  crowdMat.uniforms.uGhost = { value: 1 };
  // The trails: the crowd drawn again, each a step further behind and
  // fainter, sharing the lights' own uniforms.
  const TRAIL = small
    ? [
        [0.004, 0.45],
        [0.008, 0.2],
      ]
    : [
        [0.003, 0.5],
        [0.006, 0.34],
        [0.009, 0.2],
        [0.012, 0.1],
      ];
  const trails: THREE.Points[] = [];
  for (const [lag, ghost] of TRAIL) {
    const m = new THREE.ShaderMaterial({
      vertexShader: CROWD_VERT,
      fragmentShader: CROWD_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...crowdMat.uniforms,
        uLag: { value: lag },
        uGhost: { value: ghost },
      },
    });
    const trail = new THREE.Points(crowd.g, m);
    trail.frustumCulled = false;
    trail.renderOrder = 2;
    trails.push(trail);
    scene.add(trail);
    materials.push(m);
  }

  /* ── Camera ──
     The valley view: from downstream and above, looking back up the valley at
     the middle of the row. The close shot: across the water from CHORTEN. */
  const closeEye = new THREE.Vector3();
  const closeAt = new THREE.Vector3(
    foot.x + 0.5,
    foot.y + CHORTEN_H * 0.28,
    foot.z - 2,
  );
  const wantEye = new THREE.Vector3();
  const orbitEye = new THREE.Vector3();
  const orbitAt = new THREE.Vector3();
  const wantAt = new THREE.Vector3();

  /* Then down among them (approach), to one person in the front row near the
     middle: from in front and a little to one side, at the height of their
     eyes, a metre or so away, as the photographs of the night were taken. */
  const onePos = new THREE.Vector3(one.x, one.y, one.z);
  // A point on that person, from their own metres (+z the way they face).
  const onBody = (x: number, y: number, z: number) =>
    new THREE.Vector3(x, y, z)
      .multiplyScalar(PERSON)
      .applyAxisAngle(up, one.yaw)
      .add(onePos);

  // The close shot is on the orb and the face bowed over it: a little above
  // the orb, to one side, aimed between the two.
  // In profile, as the photographs of the night have them: the face bowed
  // to the orb in the hands, both lit by it.
  const CLOSE = onBody(-1.0, 0.72, 1.05);
  const closeLook = onBody(0, 0.57, 0.28);
  /* The whole night as one way, from the opening's view down the valley and
     in to the one person's orb: the camera's a single curve, and its aim one
     move from the row to the person, each turning one way only. The last of
     it is a push in along the close shot's own line of sight, so the shot
     arrives without a turn; the way down the valley bends onto that line in
     one arc. (Threaded through the old beats, a look across at the site, a
     stop in front of the gathering, a point before the person, then their
     side, the view swung left and back right four times, nearly two hundred
     degrees for fifty.) NIGHT_WIDE: where the way leaves the valley's glide
     and comes down onto the line. */
  /* The way in: a spiral onto the person (a logarithmic one, a bird's as it
     comes in to land on a branch), from the opening's place to the close
     shot's: round them at one even rate while the distance falls by the
     same share at every step, so the picture turns at one rate and moves at
     one pace the whole way, each turning one way only. Looking at them
     throughout, after a short blend out of the opening's view. (A circle's
     arc turned evenly by distance, so the turning all came high up at the
     start and almost none in the long last stretch near the ground; a
     straight push in after a turn had the same fault; threaded through
     waypoints, the view snaked.) NIGHT_WIDE: from here on, in among the
     people. */
  const NIGHT_WIDE = 0.6;
  const spiral = (() => {
    const r0 = Math.hypot(C0.x - closeLook.x, C0.z - closeLook.z);
    const r1 = Math.hypot(CLOSE.x - closeLook.x, CLOSE.z - closeLook.z);
    const th0 = Math.atan2(C0.z - closeLook.z, C0.x - closeLook.x);
    let th1 = Math.atan2(CLOSE.z - closeLook.z, CLOSE.x - closeLook.x);
    // (The shorter way round.)
    while (th1 - th0 > Math.PI) th1 -= 2 * Math.PI;
    while (th1 - th0 < -Math.PI) th1 += 2 * Math.PI;
    const e0 = Math.atan2(C0.y - closeLook.y, r0);
    const e1 = Math.atan2(CLOSE.y - closeLook.y, r1);
    return { r0, r1, th0, th1, e0, e1 };
  })();
  const nightEye = {
    getPoint: (u: number, out: THREE.Vector3) => {
      const r = spiral.r0 * Math.pow(spiral.r1 / spiral.r0, u);
      const th = spiral.th0 + (spiral.th1 - spiral.th0) * u;
      const e = spiral.e0 + (spiral.e1 - spiral.e0) * u;
      return out.set(
        closeLook.x + Math.cos(th) * r,
        closeLook.y + Math.tan(e) * r,
        closeLook.z + Math.sin(th) * r,
      );
    },
  };
  // (From the opening's aim, at the row, onto the person over the first
  // NIGHT_ONTO of the way, turning the same way as the spiral then does.)
  const NIGHT_ONTO = 0.65;
  const aimOpen = T0.clone().sub(C0).normalize();
  const aimEye = new THREE.Vector3();
  const aimTo = new THREE.Vector3();
  const nightAim = {
    getPoint: (u: number, out: THREE.Vector3) => {
      nightEye.getPoint(u, aimEye);
      aimTo.subVectors(closeLook, aimEye);
      const d = Math.max(aimTo.length(), CLOSE.distanceTo(closeLook));
      aimTo
        .normalize()
        .lerp(aimOpen, 1 - THREE.MathUtils.smoothstep(u, 0, NIGHT_ONTO))
        .normalize();
      return out.copy(aimEye).addScaledVector(aimTo, d);
    },
  };
  /* Paced by how fast it looks, not by how far it goes: the same distance
     sweeps the ground past ten times faster four metres up than seventy, so
     taken evenly by distance it crept along the valley and then plunged in.
     Along the way, how far the picture turns for each step: the camera's
     move over the distance to what it sees (the aim, or the ground under it,
     whichever is nearer) and the aim's own turn. The scroll is spent evenly
     on that (nightAt), eased in and out over the first and last NIGHT_EASE. */
  const NIGHT_EASE = 0.16;
  const nightPace = (() => {
    const N = 2400;
    const cum = new Float32Array(N + 1);
    const p = new THREE.Vector3(),
      a = new THREE.Vector3(),
      pp = new THREE.Vector3(),
      dir = new THREE.Vector3(),
      pdir = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      nightEye.getPoint(i / N, p);
      nightAim.getPoint(i / N, a);
      dir.subVectors(a, p);
      const d = dir.length();
      dir.divideScalar(d);
      if (i > 0) {
        const h = Math.max(0.3, p.y - groundAt(p.x, p.z));
        cum[i] =
          cum[i - 1] +
          p.distanceTo(pp) / Math.min(d, 3 * h) +
          dir.angleTo(pdir);
      }
      pp.copy(p);
      pdir.copy(dir);
    }
    for (let i = 0; i <= N; i++) cum[i] /= cum[N];
    return cum;
  })();
  // The scroll's share eased at the two ends: its pace rising and falling
  // smoothly over NIGHT_EASE, even between.
  const nightEase = (() => {
    const N = 512;
    const cum = new Float32Array(N + 1);
    for (let i = 1; i <= N; i++) {
      const x = (i - 0.5) / N;
      cum[i] =
        cum[i - 1] +
        THREE.MathUtils.smoothstep(x, 0, NIGHT_EASE) *
          (1 - THREE.MathUtils.smoothstep(x, 1 - NIGHT_EASE, 1));
    }
    for (let i = 0; i <= N; i++) cum[i] /= cum[N];
    return cum;
  })();
  // A table's value at x (0..1), and the x at which a rising table reaches v.
  const tableAt = (t: Float32Array, x: number) => {
    const f = THREE.MathUtils.clamp(x, 0, 1) * (t.length - 1);
    const i = Math.min(t.length - 2, Math.floor(f));
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };
  const tableFind = (t: Float32Array, v: number) => {
    let lo = 0,
      hi = t.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (t[mid] < v) lo = mid;
      else hi = mid;
    }
    return (lo + (v - t[lo]) / Math.max(1e-9, t[hi] - t[lo])) / (t.length - 1);
  };
  const nightAt = (night: number) =>
    tableFind(nightPace, tableAt(nightEase, night));
  /* The first light's own way, as CROWD_VERT moves it (first = 1), so the
     camera can follow it: up out of the hands to the mandala's centre, and
     later down from there to the foundation. */
  const cubic = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    k: number,
    out: THREE.Vector3,
  ) => {
    const m = 1 - k;
    return out
      .copy(a)
      .multiplyScalar(m * m * m)
      .addScaledVector(b, 3 * m * m * k)
      .addScaledVector(c, 3 * m * k * k)
      .addScaledVector(d, k * k * k);
  };
  const firstLift = oneOrb
    .clone()
    .add(new THREE.Vector3(0, 6 + rand[firstJ] * 4, 0));
  const firstUnder = mandC.clone().add(new THREE.Vector3(0, -3, 0));
  const PAN = 0.07; // as CROWD_VERT's
  const firstUp = (g: number, out: THREE.Vector3) =>
    cubic(
      oneOrb,
      firstLift,
      firstUnder,
      mandC,
      Math.pow(THREE.MathUtils.smoothstep(g, PAN, PAN + 0.4), 1.6),
      out,
    );
  // How far along the ribbon its head is (the first light down, aOrder 1,
  // as CROWD_VERT has it: JOINF and FL), and where.
  const JOINF = 0.18;
  const FL = 0.7;
  const headAlong = (d: number) =>
    THREE.MathUtils.clamp(
      (THREE.MathUtils.smoothstep(d, 0, 0.75) - JOINF) / (FL - JOINF),
      0,
      1,
    );
  // When the head leaves the centre (smoothstep(d, 0, 0.75) reaching JOINF).
  const D_OUT = 0.75 * 0.3;
  const onRibbon = (k: number, out: THREE.Vector3) =>
    cubic(ribbon[0], ribbon[1], ribbon[2], ribbon[3], k, out);
  const headAt = new THREE.Vector3();
  const headBack = new THREE.Vector3();
  const headAhead = new THREE.Vector3();
  const firstAt = new THREE.Vector3();
  // Where the camera rides relative to it: from the close shot's place, out to
  // a little below and behind.
  const closeOff = CLOSE.clone().sub(oneOrb);
  // Round to the right of the close shot's view, level, a couple of metres off.
  const view0 = closeOff.clone().negate().setY(0).normalize();
  const right0 = new THREE.Vector3().crossVectors(view0, up).normalize();
  // (A side view of them: round to the right, square on to their side.)
  const sideOff = view0
    .clone()
    .multiplyScalar(-0.05)
    .addScaledVector(right0, 0.75);
  const followOff = new THREE.Vector3();
  // How far up (in uGather) the camera rides with it before drawing back.
  const RIDE = 0.3;
  // How far round under the mandala the camera goes while it fills.
  const MANDALA_DRIFT = THREE.MathUtils.degToRad(10);

  /* The release (the raising's first part): from the orb the camera drops
     back low, looking up after the first light as it climbs, and keeps
     drawing back along the ground to the water's edge (lookUp), the people in
     the foreground, their lights rising past it into the mandala overhead. */
  // Where the camera draws back to: toward the water's edge (lookUp), low,
  // near enough the mandala that it fills the upper part of the picture.
  const pullEnd = lookUp
    .clone()
    .lerp(mandC.clone().add(new THREE.Vector3(0, -7, 0)), 0.38);
  /* The ending: low, at about the height of its spire, just behind the
     chorten the lights have made and out on the bank toward the water,
     looking down the valley along the row: it stands large in the foreground
     on the left, the others lining up beyond it, the river on the right, and
     first light ahead (the closing copy sits right, over the river and sky). */
  const downRow = allFeet[Math.min(allFeet.length - 1, CHORTEN_SITE + 10)]
    .clone()
    .sub(foot)
    .setY(0)
    .normalize();
  const landward = new THREE.Vector3(downRow.z, 0, -downRow.x); // to the camera's left, away from the water
  // Far enough behind it that it stands in the left third, the one before it
  // just out of the picture.
  const endEye = foot
    .clone()
    .addScaledVector(downRow, -7.5)
    .addScaledVector(landward, -3.6);
  // (Some sixty metres over the meadow, a little lower than at first.)
  endEye.y = groundAt(endEye.x, endEye.z) + 3.3;

  const endAt = allFeet[Math.min(allFeet.length - 1, CHORTEN_SITE + 22)]
    .clone()
    .addScaledVector(landward, -1.8)
    .add(new THREE.Vector3(0, 0.3, 0));
  // The noon sun: in the upper right of the end's picture, as the moon is in
  // the opening's, so the chortens' shadows fall toward the eye and left.
  {
    const fwd = endAt.clone().sub(endEye).setY(0).normalize();
    const rightOf = new THREE.Vector3(-fwd.z, 0, fwd.x);
    noonSun
      .copy(fwd)
      .addScaledVector(rightOf, 0.5)
      .normalize()
      .multiplyScalar(Math.cos(0.3))
      .setY(Math.sin(0.3));
  }
  const { treeShadowMat, treeShadows, treeNightMat, treeNightShadows, contactMat, treeContact } = buildTreeShade({
    plantAt,
    plantSize,
    plantKind,
    noonSun,
    nightLight,
    scene,
    geometries,
    materials,
  });
  // On a tall, narrow screen, aimed nearer it, so it stays in the picture.
  const endAtNarrow = foot
    .clone()
    .addScaledVector(downRow, 6)
    .addScaledVector(landward, 0.8)
    .add(new THREE.Vector3(0, 1.6, 0));
  // (On trial: fireflies in the ending's night too, over the meadow a few
  // units before its eye, until the day comes.)
  const endFly = (() => {
    const c = endAt.clone().sub(endEye).setY(0).setLength(5).add(endEye);
    return flies.extra(c.x, c.z, 6, small ? 50 : 100, 5531, null);
  })();
  const shotEye = new THREE.Vector3();
  const shotAt = new THREE.Vector3();
  function shot(d: number, approach: number, release: number) {
    // (d: where on the night's way, nightAt's; approach: how far in from the
    // gathering's view.)
    if (release > 0) {
      /* The subject is the first light. The camera pans right, round to its
         side, and rises with it, level with it, so it climbs through the
         picture against the hills and the sky; once it is a few metres up the
         camera stops, then draws back and down along the ground, tilting up to
         the mandala as that fills. */
      /* By the storyboard's beats, all keyed on uGather like the lights:
         the first light (to RIDE): the camera pans to its side, rides with it;
         then one unbroken move (to 0.56): it draws back, down and away toward
           the water, tilting up after the first light as it climbs to the
           mandala's centre, the others rising up through the picture;
         the mandala (to 1): it holds below it as it fills from the centre. */
      const g = gatherNow;
      // (Round to the side unhurried, as the light lifts: not a swing.)
      followOff.lerpVectors(
        closeOff,
        sideOff,
        THREE.MathUtils.smoothstep(g, 0, RIDE),
      );
      // (Easing to a stop past RIDE, not stopping there: stopped dead, the
      // light under a metre off climbed away from it so fast that the camera,
      // looking after it, tipped fifty degrees in four frames, a cut.)
      const gRide =
        g <= RIDE ? g : RIDE + 0.12 * (1 - Math.exp(-(g - RIDE) / 0.12));
      shotEye.copy(firstUp(gRide, firstAt)).add(followOff);
      shotEye.lerp(pullEnd, THREE.MathUtils.smoothstep(g, RIDE + 0.02, 0.56));
      // Looking after the first light all the way, aimed a little below it
      // more and more, so it climbs the picture and the valley stays along the
      // foot of it: it ends at the mandala's centre, upper middle.
      firstUp(g, firstAt);
      // (Kept on the light itself while it climbs into the sky, the camera
      // tilting up after it; lowered toward the mandala's place in the
      // picture only as it reaches the centre.)
      shotAt.copy(firstAt).y -= 6.5 * THREE.MathUtils.smoothstep(g, 0.42, 0.6);
      // (From where the close shot was looking, between the face and the orb,
      // eased onto the light as it begins to rise: never a cut.)
      shotAt.lerp(closeLook, 1 - THREE.MathUtils.smoothstep(g, 0, PAN));
      // While the mandala fills, round under it slowly, MANDALA_DRIFT, the
      // ground and the hills passing beneath it, its centre held: still, the
      // picture stood for screens on end. (From just before the drawing back
      // settles, so the one move runs into the other.)
      // (On into the first of the way down, until the camera turns after the
      // lights: stopped when the mandala was whole, it stood still again
      // until they set off.)
      shotEye
        .sub(mandC)
        .applyAxisAngle(
          up,
          MANDALA_DRIFT *
            THREE.MathUtils.smoothstep(g + 2 * descendNow, 0.5, 1.35),
        )
        .add(mandC);
      return;
    }
    // The night's one way, at the place nightAt found for the scroll.
    nightEye.getPoint(d, shotEye);
    nightAim.getPoint(d, shotAt);
    // Under the path's holds (each line held still while it is read), a slow
    // drift in and to the side with the scroll, rising and settling across
    // the whole night, so the picture is never quite still; gone again
    // where the way down among the people begins.
    // Never into the ground. (The spiral comes down in step with its
    // closing in; held higher, the camera hovered over the person looking
    // steeply down, then dropped the last of the way at once.)
    shotEye.y = Math.max(shotEye.y, groundAt(shotEye.x, shotEye.z) + 0.12);
  }
  const at = new THREE.Vector3();
  let first = true;
  let wide = true;

  // QUALITY (core/quality.ts) and the renderer's part of resize() (core/resize.ts).
  const governor = createQuality(camera, resize);
  const sizing = createResize({ renderer, composer, sharpness, pr, materials });

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    sizing.size(w, h, governor.quality);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 56 : 40;
    wide = w >= 1024 && camera.aspect > 1.2;
    closeEye.set(
      foot.x - 1.2,
      foot.y + 3.2,
      foot.z + (camera.aspect < 1 ? 15 : 11) * 0.55,
    );
    shared.uScale.value = renderer.getContext().drawingBufferHeight;
  }
  resize();
  if (process.env.NODE_ENV !== "production") (window as unknown as { __grSetQuality?: (q: number) => void }).__grSetQuality = (q) => governor.setQuality(q);

  /* Pointer sway, as 108.bt's hero has it: the camera swings up to SWAY
     degrees either way as the pointer crosses the window, left and right
     only, eased; on a touch screen, a finger dragged across (not down: a
     scroll is left alone) does the same. None under reduced motion. It
     swings round what it looks at when that is near (the one the close shot
     is on), and when it looks far, round a point a few units ahead of the
     eye, so the view turns and the eye moves only a little (swung round a
     point far off, as at first, six degrees threw the eye tens of units). */
  const SWAY = 3;
  const SWAY_PIVOT = 10;
  let sway = 0;
  let swayTarget = 0;
  let swayK = 1;
  const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pointerNdc = new THREE.Vector2();
  let pointerOn = false;
  const onPointer = (e: PointerEvent) => {
    if (still.matches || !hover.matches || e.pointerType !== "mouse") return;
    swayTarget = (e.clientX / window.innerWidth - 0.5) * 2;
    pointerNdc.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    pointerOn = true;
    pointerMoved = true;
  };
  const onPointerOut = () => (pointerOn = false);
  document.documentElement.addEventListener("pointerleave", onPointerOut);
  // Where the pointer's ray meets the ground: stepped out from the eye,
  // longer steps further off, then halved back to the crossing. (null when
  // it meets none within reach.)
  const rayTo = new THREE.Vector3();
  const rayAt = new THREE.Vector3();
  const pointerGround = (out: THREE.Vector3, reach = 60) => {
    // (The camera as placed this frame: its matrix is otherwise brought up
    // to date only as it draws.)
    camera.updateMatrixWorld();
    rayTo.set(pointerNdc.x, pointerNdc.y, 0.5).unproject(camera).sub(camera.position).normalize();
    let t0 = 0;
    for (let t = 0.05; t < reach; t += 0.02 + t * 0.04) {
      rayAt.copy(camera.position).addScaledVector(rayTo, t);
      if (rayAt.y < groundAt(rayAt.x, rayAt.z)) {
        let a = t0, b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          rayAt.copy(camera.position).addScaledVector(rayTo, m);
          if (rayAt.y < groundAt(rayAt.x, rayAt.z)) b = m;
          else a = m;
        }
        return out.copy(camera.position).addScaledVector(rayTo, b);
      }
      t0 = t;
    }
    return null;
  };
  const pushHit = new THREE.Vector3();
  const ripHit = new THREE.Vector3();
  /* The ripples' patch (RIP_FRAG): two targets, each step read from one
     and written to the other. Laid where the pointer first touches the
     water, its size by how far off that is (a little over the square root,
     so ripples are larger in the world far off, where at a finger's size
     they would be lost, yet smaller on screen than close by); kept while it
     moves, shifted under the water to keep the pointer near its middle;
     carried downstream with the current; laid afresh once all is still. */
  const ripOpts = {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    anisotropy: 8,
  } as const;
  let ripRead = new THREE.WebGLRenderTarget(RIP_N, RIP_N, ripOpts);
  let ripWrite = new THREE.WebGLRenderTarget(RIP_N, RIP_N, ripOpts);
  shadowMaps.push(ripRead, ripWrite);
  const ripMat = new THREE.ShaderMaterial({
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: RIP_FRAG,
    uniforms: {
      uPrev: { value: null as THREE.Texture | null },
      uShift: { value: new THREE.Vector2() },
      uA: { value: new THREE.Vector4() },
      uB: { value: new THREE.Vector4() },
      uDamp: { value: 0.985 },
    },
    depthTest: false,
    depthWrite: false,
  });
  materials.push(ripMat);
  const ripScene = new THREE.Scene();
  const ripQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ripMat);
  ripQuad.frustumCulled = false;
  ripScene.add(ripQuad);
  geometries.push(ripQuad.geometry);
  const ripCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let ripOn = false;
  let ripStill = 0; // seconds since the pointer last touched it
  let ripRest = 0; // seconds since its last touch while resting
  let ripNext = 1.5; // and until the next
  let ripSteps = 0;
  const ripLast = new THREE.Vector2(); // the pointer's last touch, in the patch
  let ripHad = false;
  const ripStep = (n: number, stamp: boolean, damp = 0.985) => {
    const u = ripMat.uniforms;
    u.uDamp.value = damp;
    const prev = renderer.getRenderTarget();
    for (let i = 0; i < n; i++) {
      u.uPrev.value = ripRead.texture;
      if (!stamp || i > 0) u.uA.value.w = 0;
      renderer.setRenderTarget(ripWrite);
      renderer.render(ripScene, ripCam);
      [ripRead, ripWrite] = [ripWrite, ripRead];
      u.uShift.value.set(0, 0);
    }
    renderer.setRenderTarget(prev);
    ripU.uRipple.value = ripRead.texture;
  };
  const RIP_LOW = 24; // the camera's height over the ground below which they are whole
  const RIP_HIGH = 32; // and above which there are none
  const RIP_FADE = 120; // units from the camera the touches begin to fade
  const RIP_FAR = 170; // and beyond which there are none
  const RIP_RATE = 40; // steps a second

  /* Leaves on the breeze, by day, as 108.bt's: a few dozen carried past
     the camera, in the air a few units before it (by day it stands some way
     up over the meadow, the ground before it out of the picture), on the
     same gusts the
     grass bends to (WIND's windOff), turning slowly, lifted a little by each
     gust and skimming the grass between; one gone out of the box starts
     again on its upwind side. The pointer blows them aside. A little larger
     than a real leaf: the valley is drawn so large that one true to size is
     under a pixel from any of its shots. */
  const LEAF_N = small ? 8 : 18;
  const LEAF_SIZE = 0.022;
  const LEAF_SPAN = 1.6; // the box's half-width, units
  const LEAF_AHEAD = 2.6; // its centre, units along the view
  const leafDir = new THREE.Vector2(0.2, 1).normalize(); // (WIND's)
  const leafSide = new THREE.Vector2(-leafDir.y, leafDir.x);
  const leafGust = (x: number, z: number, t: number) => {
    const g = 0.5 + 0.5 * Math.sin((x * leafDir.x + z * leafDir.y) * 2.8 - t * 1.3);
    return g * g;
  };
  const leafGeo = (() => {
    // A pointed leaf, cupped a little along its length, so it catches the
    // light as it turns rather than reading as a flat card.
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.5);
    shape.bezierCurveTo(0.32, -0.3, 0.3, 0.2, 0, 0.5);
    shape.bezierCurveTo(-0.3, 0.2, -0.32, -0.3, 0, -0.5);
    const g = new THREE.ShapeGeometry(shape, 6);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -0.35 * pos.getX(i) * pos.getX(i));
    g.computeVertexNormals();
    g.scale(LEAF_SIZE, LEAF_SIZE, LEAF_SIZE);
    return g;
  })();
  geometries.push(leafGeo);
  // (Coloured outright, by day: lit, they took none of the scene's light
  // and drifted through as black specks, read as flies.)
  const leafMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  materials.push(leafMat);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_N);
  leaves.frustumCulled = false;
  leaves.visible = false;
  scene.add(leaves);
  const leafCols = ["#6F8A34", "#8FA23F", "#B4A74A", "#C8A24A", "#8C6A3C"].map((c) => new THREE.Color(c));
  const leafState = Array.from({ length: LEAF_N }, (_, i) => {
    leaves.setColorAt(i, leafCols[i % leafCols.length].clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.08));
    return {
      pos: new THREE.Vector3(),
      push: new THREE.Vector3(),
      speed: 0,
      phase: 0,
      spin: new THREE.Vector3(0, 1, 0),
      rate: 0,
      scale: 1,
      placed: false,
    };
  });
  leaves.instanceColor!.needsUpdate = true;
  const leafAt = new THREE.Vector3();
  const leafFwd = new THREE.Vector3();
  const leafSpawn = (leaf: (typeof leafState)[number], anywhere: boolean) => {
    // On the box's upwind side, anywhere across it; or anywhere in it.
    const along = anywhere ? (Math.random() * 2 - 1) * LEAF_SPAN : -LEAF_SPAN;
    const across = (Math.random() * 2 - 1) * LEAF_SPAN;
    const x = leafAt.x + leafDir.x * along + leafSide.x * across;
    const z = leafAt.z + leafDir.y * along + leafSide.y * across;
    leaf.pos.set(x, Math.max(groundAt(x, z) + 0.02, leafAt.y + (Math.random() - 0.5) * 1.4), z);
    leaf.push.set(0, 0, 0);
    leaf.speed = 0.55 + Math.random() * 0.7;
    leaf.phase = Math.random() * Math.PI * 2;
    // (Turning mostly about the upright: about any axis, some flipped edge
    // on, over and over, and read as wings.)
    leaf.spin.set((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3).normalize();
    leaf.rate = 0.16 + Math.random() * 0.22;
    leaf.scale = 0.7 + Math.random() * 0.6;
    leaf.placed = true;
  };
  let leafShow = 0;
  const leafQ = new THREE.Quaternion();
  const leafScale = new THREE.Vector3();
  const leafM = new THREE.Matrix4();
  const leafRay = new THREE.Vector3();
  const leafTo = new THREE.Vector3();

  // The pointer's trail over the meadow (POLLEN_*): a ring of specks, the
  // oldest given again as new ones are kicked up.
  const POLLEN_N = small ? 200 : 400;
  const POLLEN_NEAR = 14; // units: the trail's reach by night, the camera down by the gathering
  const POLLEN_END = 55; // and once the stone stands, the camera higher
  const pollenPos = new Float32Array(POLLEN_N * 3);
  const pollenVel = new Float32Array(POLLEN_N * 3);
  const pollenBirth = new Float32Array(POLLEN_N).fill(-100);
  const pollenSize = new Float32Array(POLLEN_N);
  const pollenCol = new Float32Array(POLLEN_N * 3);
  const pollenGeo = new THREE.BufferGeometry();
  const pollenAttr = {
    position: new THREE.BufferAttribute(pollenPos, 3).setUsage(THREE.DynamicDrawUsage),
    aVel: new THREE.BufferAttribute(pollenVel, 3).setUsage(THREE.DynamicDrawUsage),
    aBirth: new THREE.BufferAttribute(pollenBirth, 1).setUsage(THREE.DynamicDrawUsage),
    aSize: new THREE.BufferAttribute(pollenSize, 1).setUsage(THREE.DynamicDrawUsage),
    aCol: new THREE.BufferAttribute(pollenCol, 3).setUsage(THREE.DynamicDrawUsage),
  };
  for (const [name, a] of Object.entries(pollenAttr)) pollenGeo.setAttribute(name, a);
  geometries.push(pollenGeo);
  const pollenMat = new THREE.ShaderMaterial({
    vertexShader: POLLEN_VERT,
    fragmentShader: POLLEN_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // (As 108.bt's, no more than four points across: larger, near the lens,
    // they read as blobs and drew the eye.)
    uniforms: { uTime: shared.uTime, uScale: shared.uScale, uShow: { value: 0 }, uPx: { value: 3 * pr } },
  });
  materials.push(pollenMat);
  const pollen = new THREE.Points(pollenGeo, pollenMat);
  pollen.frustumCulled = false;
  pollen.visible = false;
  scene.add(pollen);
  let pollenNext = 0;
  let pollenHad = false;
  const pollenLast = new THREE.Vector3();
  const pollenHit = new THREE.Vector3();
  const RIP_FLOW = 0.5; // units a second downstream (+x)
  window.addEventListener("pointermove", onPointer, { passive: true });
  let touchX = 0,
    touchY = 0,
    touchFrom = 0,
    touchAcross: boolean | null = null;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchX = t.clientX;
    touchY = t.clientY;
    touchFrom = swayTarget;
    touchAcross = null;
  };
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t || still.matches) return;
    const dx = t.clientX - touchX,
      dy = t.clientY - touchY;
    if (touchAcross === null && Math.hypot(dx, dy) > 12)
      touchAcross = Math.abs(dx) > Math.abs(dy) * 1.5;
    if (touchAcross)
      swayTarget = Math.max(
        -1,
        Math.min(1, touchFrom + (2 * dx) / window.innerWidth),
      );
  };
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchmove", onTouchMove, { passive: true });
  const swayAxis = new THREE.Vector3(0, 1, 0);
  const offset = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const swayAt = new THREE.Vector3();
  const eye = new THREE.Vector3();

  const lastWant = new THREE.Vector3();
  let followMix = 0;
  let trackMix = 0;
  let gatherNow = 0;
  let descendNow = 0;
  let revealNow = 0;
  let rotY = 0;
  let rotTarget = 0;
  let dragging = false;
  const tmp = new THREE.Vector3();
  const ease = (t: number) => t * t * (3 - 2 * t);

  return {
    resize,
    frame(s) {
      // (Only frames drawn at the page's own pace, not filmed ones.)
      // (Not while resting: its frames are spaced on purpose.)
      if (s.dt > 0 && !s.resting) governor.watchFrames();
      else governor.lastNow = performance.now();
      shared.uTime.value = s.time;
      const a = s.fade;
      // Where on the night's way, and from it how far down the valley to the
      // gathering (drift) and in from there to the one person (approach).
      const nightU = nightAt(s.night);
      const drift = THREE.MathUtils.clamp(nightU / NIGHT_WIDE, 0, 1);
      const approach = THREE.MathUtils.clamp(
        (nightU - NIGHT_WIDE) / (1 - NIGHT_WIDE),
        0,
        1,
      );
      const pull = ease(Math.max(s.toValley, s.many));
      const near = (1 - s.toValley) * (1 - s.many);

      // Once the chorten is complete the picture takes the page's maroon and
      // gold, the valley still there under it; it returns to its own colour
      // as the camera pulls back, when the other 107 rise out of their sites.
      night.uShow.value = a;
      grade.uniforms.uTint.value = 1 - s.valley;
      solo.uSolo.value = THREE.MathUtils.smoothstep(1 - s.valley, 0.3, 0.9);
      solo.uDim.value =
        s.many > 0 ? 0 : 0.7 * THREE.MathUtils.smoothstep(drift, 0.05, 0.6);
      grade.uniforms.uTime.value = s.time;
      skyMat.uniforms.uShow.value = night.uShow.value;
      daylight(s.daylight);
      night.uFogNear.value = THREE.MathUtils.lerp(60, 700, pull);
      night.uFogFar.value = THREE.MathUtils.lerp(300, 2600, pull);
      // (Once the camera is up and away from the next sites: rising as it
      // leaves, the nearest build up right by the lens.)
      const rise = THREE.MathUtils.smoothstep(s.many, 0.25, 0.75);
      for (const r of rows) r.mesh.visible = rise > 0;
      nearMat.userData.build.value = rise;
      stupaMat.userData.build.value = rise;
      // 108.bt draws its chortens 1.45 times larger at the valley view; so do
      // these and the crowd's, so the one keeps its place among the others.
      const grow = 1 + 0.45 * s.many;
      placeRow(CHORTEN_H * grow);
      crowdMat.uniforms.uGrow.value = grow;
      // The lamps burn through the night and the raising, dimming at first light.
      const lamps = a * (1 - THREE.MathUtils.smoothstep(s.daylight, 0.3, 0.9));
      // With the breath, the lamps and the glow swell once and settle.
      const swell = Math.sin(Math.PI * s.breath);
      lightsMat.uniforms.uAlpha.value = lamps * (1 + 0.8 * swell);
      // The chortens' light, from the scene's: the key from the moon (then the
      // low sun), the sky's fill, reflections that grow with the dawn, and the
      // site's lamps. (The scene's colours are as written to the screen; the
      // lights work in linear, so they are taken from sRGB.)
      const kc = night.uMoonCol.value as THREE.Vector3;
      const fc = night.uAmbient.value as THREE.Vector3;
      keyLight.color.setRGB(kc.x, kc.y, kc.z, THREE.SRGBColorSpace);
      // (At noon less of it: the sun on white stone, as the day's, would burn
      // it out and set it glowing.)
      const noonK = THREE.MathUtils.smoothstep(s.daylight, 0.55, 1);
      // (The trees' shadows with the sun.)
      treeShadowMat.uniforms.uAmt.value = 0.38 * THREE.MathUtils.smoothstep(s.daylight, 0.45, 0.9) * (1 - solo.uSolo.value);
      if (treeShadows) treeShadows.visible = treeShadowMat.uniforms.uAmt.value > 0.004;
      treeNightMat.uniforms.uAmt.value = 0.2 * (1 - THREE.MathUtils.smoothstep(s.daylight, 0.15, 0.5)) * (1 - solo.uSolo.value) * (night.uShow.value as number);
      if (treeNightShadows) treeNightShadows.visible = treeNightMat.uniforms.uAmt.value > 0.004;
      contactMat.uniforms.uAmt.value = THREE.MathUtils.lerp(0.45, 0.5, s.daylight) * (1 - solo.uSolo.value) * (night.uShow.value as number);
      if (treeContact) treeContact.visible = contactMat.uniforms.uAmt.value > 0.004;
      keyLight.intensity = (1.4 + 1.4 * s.daylight) * (1 - 0.45 * noonK);
      // (The chortens' shadows: soft by the moon, firmer in the noon sun.)
      chShadowU.uChAmt.value =
        night.uShow.value * THREE.MathUtils.lerp(0.4, 0.62, noonK);
      keyLight.target.position.copy(eye);
      keyLight.position
        .copy(eye)
        .addScaledVector(night.uMoon.value as THREE.Vector3, 100);
      fillLight.color.setRGB(
        fc.x * 2.2,
        fc.y * 2.2,
        fc.z * 2.2,
        THREE.SRGBColorSpace,
      );
      // (Less of the sky's fill by day: the sides away from the sun in shade,
      // as the shadows say they are.)
      fillLight.intensity = 0.8 * (1 - 0.4 * noonK);
      stupaMat.envMapIntensity =
        nearMat.envMapIntensity =
        heroMat.envMapIntensity =
          0.5 + 0.3 * s.daylight;
      // The beams go out as the lights begin to wind into the chorten (the
      // first reaching the foundation), and stay out: the lamps themselves
      // still burn, but the light is the chorten's now.
      const beamsOn = 1 - THREE.MathUtils.smoothstep(descendNow, 0.4, 0.5);
      beamMat.uniforms.uAlpha.value = lamps * beamsOn * (1 + 0.6 * swell);
      // (CHORTEN's own lights, for its chorten as it rises: only once the
      // beams are out, so till then its site is lit as the other 107 are.)
      // (Softly: right at its foot and on white stone, at 2.5 they burnt its
      // base out to a white blaze under the bloom once it stood there at
      // night.)
      for (const l of siteLamps)
        l.intensity = 1.1 * lamps * (1 + 0.6 * swell) * (1 - beamsOn);
      // (Scaled by the render scale: at the governor's coarser steps the same
      // glow covers more of the frame, and the mandala's lights ran together.)
      bloom.strength = (0.55 + 0.3 * swell) * (1 - 0.65 * noonK) * (0.4 + 0.6 * Math.min(1, sizing.drawn));
      // (By day only the brightest bloom: sunlit white stone stays stone.)
      bloom.threshold = 0.84 + 0.12 * noonK;
      crowdMat.uniforms.uBreath.value = s.breath;
      beams.visible = lamps * beamsOn > 0.01;
      // (The other sites' lit slabs go dark as the camera leaves: passing
      // over them, close, they glare.)
      foundMat.uniforms.uGlow.value =
        lamps * (1 - THREE.MathUtils.smoothstep(s.stone, 0, 0.3));
      // The fixtures: CHORTEN's alone while the others are hidden (uSolo); the
      // lens as lit as the lamps.
      for (const m of fixtureParts)
        m.count = solo.uSolo.value > 0.5 ? 4 : fixtures.length;
      // (By day, the lamps out, only CHORTEN's own four: the others' a pixel
      // or two each down the row, dark against the white stone, flicker as
      // the camera drifts.)
      if (s.daylight > 0.6) for (const m of fixtureParts) m.count = 4;
      lensMat.color.copy(lensCol).multiplyScalar(0.15 + 0.85 * lamps);
      lightsMat.uniforms.uPulse.value = s.pulse * 0.5;
      // The lights go as the 108 stand: each chorten is stone now.
      crowdMat.uniforms.uAlpha.value =
        a * (1 - THREE.MathUtils.smoothstep(s.stone, 0.3, 1));
      seatedMat.uniforms.uAlpha.value = crowdMat.uniforms.uAlpha.value;
      // The fireflies only while the gathering waits in the dark.
      flies.fly.uniforms.uAlpha.value =
        a *
        (1 - THREE.MathUtils.smoothstep(gatherNow, 0.05, 0.3)) *
        (1 - THREE.MathUtils.smoothstep(s.daylight, 0.0, 0.3));
      flies.more.uniforms.uAlpha.value = flies.fly.uniforms.uAlpha.value;
      endFly.uniforms.uAlpha.value =
        a *
        THREE.MathUtils.smoothstep(s.settle, 0, 0.15) *
        (1 - THREE.MathUtils.smoothstep(s.daylight, 0.0, 0.3)) *
        (1 - solo.uSolo.value);
      // The lights follow the scroll eased, not step for step, so they glide
      // into place even where the scroll itself arrives in jumps (touch,
      // keys, the scrollbar). Cut straight there under reduced motion.
      const follow = s.dt > 0 ? 1 - Math.exp(-s.dt * 3) : 1;
      gatherNow += (s.gather - gatherNow) * follow;
      descendNow += (s.descend - descendNow) * follow;
      revealNow += (s.reveal - revealNow) * follow;
      crowdMat.uniforms.uGather.value = gatherNow;
      crowdMat.uniforms.uDescend.value = descendNow;
      figMat.uniforms.uGather.value = gatherNow;
      figMat.uniforms.uFirstOff.value
        .copy(firstUp(gatherNow, firstAt))
        .sub(oneOrb);
      for (const m of peopleMeshes)
        m.visible =
          camera.position.distanceTo(tmpV.set(one.x, one.y, one.z)) <
          PEOPLE_FROM;
      crowdMap.uGatherT.value = gatherNow;
      // The mandala turns slowly, and a little more as it fills.
      crowdMat.uniforms.uSpin.value = s.time * 0.04 + gatherNow * 0.6;
      // The trails are drawn only while lights are in the air.
      for (const t of trails)
        t.visible =
          (gatherNow > 0.001 && descendNow < 0.001) ||
          (descendNow > 0.001 && descendNow < 0.999);
      crowdMat.uniforms.uReveal.value = revealNow;
      crowdMat.uniforms.uPulse.value = s.pulse;

      if (!dragging && !s.hold) rotTarget += s.dt * 0.12 * near;
      rotY += (rotTarget - rotY) * Math.min(1, s.dt * 4);
      crowdMat.uniforms.uRot.value = rotY;
      // CHORTEN's stone: rising as its lights settle (they settle from 0.75 of
      // uDescend, the base first, to the spire at 1), turning with them.
      // Lights only through the raising and while they are found; the stone
      // stands only for the 108, the lights going as it does.
      const stone = s.stone;
      hero1.visible = stone > 0;
      if (hero1.visible) {
        heroMat.userData.build.value = 0.35 * stone;
        hero1.setMatrixAt(
          0,
          chortenAt(foot, CHORTEN_H * grow * 0.96, rotY, m4),
        );
        hero1.instanceMatrix.needsUpdate = true;
      }

      // Eased toward where the story wants it; cut there under reduced motion.
      // Through the night the camera follows its path; pulling back out at
      // the end, it returns to the opening's wide view.
      if (s.many > 0) {
        shotEye.copy(endEye);
        shotAt.copy(camera.aspect < 1 ? endAtNarrow : endAt);
      } else {
        shot(nightU, approach, s.release);
      }
      /* The river of light: the camera pans alongside the ribbon's head, out
         to one side and a little behind it, as it crosses; as the head
         reaches the foundation it settles in front of it, for the coil. */
      // (Round it slowly while it stands complete, rising a little, so the
      // chapters held on it are not a still; settled before the reader
      // explores it.)
      // (And on a little further, slowly, while the night comes back and the
      // stone rises through the lights, before the camera pulls out.)
      const orbitTurn =
        THREE.MathUtils.degToRad(-80) * s.orbit +
        THREE.MathUtils.degToRad(-12) * s.settle;
      orbitEye
        .subVectors(closeEye, foot)
        .applyAxisAngle(up, orbitTurn)
        // (Drawing in a little too: round a chorten alone, little changes.)
        .multiplyScalar(1 - 0.1 * s.orbit)
        .add(foot);
      orbitEye.y += CHORTEN_H * 0.15 * Math.sin(Math.PI * s.orbit);
      // (Where it looks turns with it, or the chorten drifts out of frame.)
      orbitAt.subVectors(closeAt, foot).applyAxisAngle(up, orbitTurn).add(foot);
      const down = descendNow > 0 && s.many === 0;
      if (down) {
        // (Easing to a stop over the last of the way as the head reaches the
        // foundation, for the camera: stopped dead there, it jolted the
        // picture. Only the last: eased all along, the point ran ahead of
        // the braid and the camera looked at where it was not yet.)
        const kh = headAlong(descendNow);
        const EASE_FROM = 0.85;
        const k =
          kh < EASE_FROM
            ? kh
            : EASE_FROM +
              (kh - EASE_FROM) -
              (kh - EASE_FROM) ** 2 / (2 * (1 - EASE_FROM));
        onRibbon(k, headAt);
        // (Its heading from a stretch of the way that never runs past the
        // end: measured to a point just ahead, at the end the two met and
        // the heading, and the camera's side with it, swung at random.)
        const kd = Math.min(k, 0.96);
        onRibbon(kd + 0.03, headAhead);
        const along = headAhead.sub(onRibbon(kd, headBack)).setY(0).normalize();
        const side = new THREE.Vector3(-along.z, 0, along.x);
        if (side.dot(closeEye.clone().sub(foot)) < 0) side.negate();
        // (Further out to the side and up than it was, the braid crossing the
        // picture rather than racing past the lens: alongside it, close, the
        // river swept by three times faster than anything else on the page;
        // much further, the braid shrank to a thread at the picture's edge.)
        const follow = headAt
          .clone()
          .addScaledVector(side, 14)
          .addScaledVector(along, -8)
          .add(new THREE.Vector3(0, 4.5, 0));
        // Looking a little behind the head, so the braid fills the frame.
        onRibbon(Math.max(0, k - 0.08), headBack);
        // (Holding below the mandala while it drains, then after the head.)
        // (Onto the head quickly, so the braid stays in the picture all the
        // way across: blended over longer, the aim hung between it and the
        // mandala and the braid slipped out of the frame.)
        const into = THREE.MathUtils.smoothstep(
          descendNow,
          D_OUT - 0.04,
          D_OUT + 0.1,
        );
        wantEye.lerpVectors(shotEye, follow, into);
        wantAt.lerpVectors(shotAt, headBack.lerp(headAt, 0.6), into);
        // (Closing the same share of the distance left at each step, as the
        // way down to the people does: evenly, it came down onto the chorten
        // fastest at the last.)
        // (Only once the braid is nearly at the foundation, or the camera
        // turned away from it while it was still crossing the river; then
        // closing the same share of the distance left at each step, over a
        // longer stretch, settling while the lights wind up the chorten:
        // taken evenly and short, it came down onto the chorten in a rush.)
        const ARRIVE_NEAR = 0.2;
        const arrive =
          (1 -
            Math.pow(
              ARRIVE_NEAR,
              THREE.MathUtils.smoothstep(descendNow, 0.4, 0.66),
            )) /
          (1 - ARRIVE_NEAR);
        wantEye.lerp(orbitEye, arrive);
        wantAt.lerp(orbitAt, arrive);
      } else {
        wantEye.lerpVectors(orbitEye, shotEye, pull);
        wantAt.lerpVectors(orbitAt, shotAt, pull);
        // Out to the ending over the site, not across it: a straight line
        // runs low past the next foundations, their lit slabs and half-risen
        // stone sweeping by the lens.
        // (Only a little over: higher, it rose and fell back in a hop.)
        if (s.many > 0) wantEye.y += CHORTEN_H * 0.4 * Math.sin(Math.PI * pull);
      }
      // Never below the ground (the close shots are low).
      wantEye.y = Math.max(wantEye.y, groundAt(wantEye.x, wantEye.z) + 0.12);
      // 108bt-web's follow (config.js follow.pose, scroll.follow): a soft
      // 3.2/s at rest, blended up to 8/s while the scroll is moving the
      // camera, so the eased scroll and this ease don't add up to lag.
      const moving =
        wantEye.distanceTo(lastWant) > 0.002 * (1 + wantEye.distanceTo(wantAt))
          ? 1
          : 0;
      lastWant.copy(wantEye);
      // (Slowly: the scroll arrives in bursts, moving one frame and not the
      // next, and followed quickly the rate flickered with them, a shake.)
      followMix += (moving - followMix) * (1 - Math.exp(-s.dt * 2));
      // While it follows a light (riding up beside the first, or after it on
      // the way down), the camera keeps pace with it rather than easing
      // behind: the light's own motion is eased already.
      // (Taken up with the light's own rise, not switched on: switched, the
      // camera would make up the distance it had fallen behind in a lurch.)
      const tracking =
        s.many > 0
          ? 0
          : s.release > 0
            ? THREE.MathUtils.smoothstep(gatherNow, 0, PAN + 0.08) *
              (1 - THREE.MathUtils.smoothstep(gatherNow, RIDE, RIDE + 0.08))
            : // (Taken up and let go gradually: switched off as the lights
              // landed, the camera's pace changed at once.)
              THREE.MathUtils.smoothstep(descendNow, D_OUT, D_OUT + 0.05) *
              (1 - THREE.MathUtils.smoothstep(descendNow, 0.4, 0.55));
      trackMix += (tracking - trackMix) * (1 - Math.exp(-s.dt * 8));
      const rate = THREE.MathUtils.lerp(3.2 + 4.8 * followMix, 20, trackMix);
      const k = first || s.dt === 0 ? 1 : 1 - Math.exp(-s.dt * rate);
      first = false;
      // eye is the eased camera; the bob and the sway are drawn on top of it
      // each frame and never fed back, or the easing chases them and shakes.
      // Riding with the first orb, the camera is fixed to it, both worked out
      // from the same eased value this frame: easing one after the other
      // lets them drift against each other from frame to frame, a shake.
      // (Taking hold gradually as the light begins to rise: the close shot's
      // camera may still be settling then, and taking hold at once would
      // close the last of that distance in a single frame.)
      // (Fully held from the release on, before the light moves (it lifts
      // from PAN): held only partly while it rose, the rest of the way eased
      // at a rate that changed from frame to frame with the frame's length
      // and the scroll's bursts, the camera fell behind it by a different
      // amount each frame and the light shook in the picture.)
      // (And on through the drawing back and the mandala, until the way down
      // begins: the path is eased already, by gatherNow, and eased again
      // here the camera fell behind by a different amount as each burst of
      // scroll came in, and the light jumped in the picture.)
      // (So too pulling back out at the end: that path is the scroll's own,
      // damped already.)
      const rigid =
        s.many > 0
          ? THREE.MathUtils.smoothstep(s.many, 0, 0.03)
          : s.release > 0
            ? THREE.MathUtils.smoothstep(gatherNow, 0, 0.03) *
              (1 - THREE.MathUtils.smoothstep(descendNow, 0, 0.08))
            : 0;
      eye.lerp(wantEye, Math.max(k, rigid));
      at.lerp(wantAt, Math.max(k, rigid));
      if (k === 1) {
        eye.copy(wantEye);
        at.copy(wantAt);
      }
      if (s.dt > 0) sway += (swayTarget - sway) * (1 - Math.exp(-s.dt * 2.5));
      /* Only where the picture holds still to be looked at: the opening
         view over the valley, the close shot on the one person, and the
         ending once the maroon lifts and the chorten stands real. Not on
         the way between (the dive, the light's rise, the mandala, the river
         of light), where the camera travels already and the sway on top
         read as drift; eased in and out, never switched. */
      const swayOpen = 1 - THREE.MathUtils.smoothstep(drift, 0.04, 0.25);
      const swayClose = THREE.MathUtils.smoothstep(approach, 0.9, 1) * (1 - THREE.MathUtils.smoothstep(s.release, 0, 1));
      const swayEnd = THREE.MathUtils.smoothstep(s.settle, 0, 0.05) * (1 - solo.uSolo.value);
      const swayWant = Math.max(swayOpen, swayClose, swayEnd);
      swayK = s.dt > 0 ? swayK + (swayWant - swayK) * (1 - Math.exp(-s.dt * 3)) : swayWant;
      // (The pointer to the right takes the camera round to the right, as
      // 108.bt's does: the subject turning against the pointer.)
      const swayA = THREE.MathUtils.degToRad(SWAY * sway * swayK);
      const reach = eye.distanceTo(at);
      pivot.copy(eye).lerp(at, Math.min(1, SWAY_PIVOT / Math.max(reach, 1e-3)));
      offset.subVectors(eye, pivot).applyAxisAngle(swayAxis, swayA);
      camera.position.copy(pivot).add(offset);
      camera.position.y += Math.sin(s.time * 0.31) * 0.05 * (1 - pull);
      swayAt.subVectors(at, pivot).applyAxisAngle(swayAxis, swayA).add(pivot);
      camera.lookAt(swayAt);
      // (Development only: window.__grOrbit = { a, r, h } circles the person
      // the close shot is on, in their own metres, for looking the figure over.)
      const orbit =
        process.env.NODE_ENV !== "production"
          ? (
              window as unknown as {
                __grOrbit?: { a: number; r: number; h: number };
              }
            ).__grOrbit
          : undefined;
      if (orbit) {
        camera.position.copy(
          onBody(
            Math.sin(orbit.a) * orbit.r,
            orbit.h,
            Math.cos(orbit.a) * orbit.r,
          ),
        );
        camera.lookAt(onBody(0, 0.4, 0.12));
      }
      // (Development only: window.__grCam = { eye, at } looks from any point
      // at any other, scene units, for going over the land from every side;
      // scripts/shoot.mjs's @cam.)
      const devCam =
        process.env.NODE_ENV !== "production"
          ? (window as unknown as { __grCam?: { eye: number[]; at: number[] } })
              .__grCam
          : undefined;
      if (devCam) {
        camera.position.set(devCam.eye[0], devCam.eye[1], devCam.eye[2]);
        camera.lookAt(devCam.at[0], devCam.at[1], devCam.at[2]);
      }
      sky.position.copy(camera.position);

      // Set the picture as 108.bt does: a little low on a wide screen, lifted
      // into the upper part on a phone; close in, the chorten moves right of
      // the copy and up, so its base stays on screen.
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Through the night the site comes up to the middle of the picture,
      // spread across the whole move down the valley (drift), never sideways:
      // only the close shot sets it right of the copy.
      // (At the end too, the picture is centred: the chorten stands whole.)
      const focus = s.many > 0 ? s.many : drift;
      const y = wide
        ? THREE.MathUtils.lerp(-0.17 * (1 - focus), 0.07, near)
        : 0.24;
      // (Not shifted across as the camera comes in among the people: there is
      // no copy beside it now, and the shift panned the picture on top of the
      // camera's own turn.)
      const among = 0;
      camera.setViewOffset(
        w,
        h,
        w > 900 ? -w * 0.18 * Math.max(near, among) : 0,
        h * y,
        w,
        h,
      );
      if (devCam) camera.clearViewOffset();
      camera.updateProjectionMatrix();

      // The lens: focused on the person, the gathering behind them soft,
      // opening as the camera comes in and closing as it leaves for the site.
      // Held on the first light as it rises, the others soft behind it.
      // (By how near the person the camera is, the last few metres only: by
      // the approach's share of the way, it blurred half the move.)
      const lens =
        s.many > 0
          ? 0
          : (1 -
              THREE.MathUtils.smoothstep(
                camera.position.distanceTo(closeLook),
                0.3,
                0.9,
              )) *
            (1 - THREE.MathUtils.smoothstep(gatherNow, 0.05, 0.3)) *
            pull;
      bokeh.enabled = lens > 0.01 && governor.quality > 0.65;
      if (bokeh.enabled) {
        const u = bokeh.uniforms as Record<string, THREE.IUniform>;
        u.focus.value = camera.position.distanceTo(firstUp(gatherNow, firstAt));
        u.aperture.value = 0.006 * lens;
      }
      shadeRow();
      for (const snap of snaps) snap();
      for (const n of nearOnly) n.mesh.visible = camera.position.distanceTo(n.c) < n.reach;
      // The pointer's push on the grass: following the pointer a little
      // behind, easing in, and away when it leaves; its reach a share of the
      // way to the ground it points at, so it parts a like patch on screen.
      {
        const hit = pointerOn && nearOnly.some((n) => n.mesh.visible) ? pointerGround(pushHit) : null;
        // Over the river, moving, it touches the water: a ring at a time as
        // it goes, sized to how far off it is, so they read alike near and
        // far. (groundAt is the meadow's level over the bed; the water lies
        // its BED_DROP lower, so the ray is followed on down to it.)
        {
          const dt = s.dt > 0 ? s.dt : 1 / 60;
          let g: THREE.Vector3 | null = pointerOn ? pointerGround(ripHit, 3000) : null;
          if (g && !(g.z > bedEdge(g.x, "east") && g.z < bedEdge(g.x, "west") && bankSink(g.x, g.z) > 1.3)) g = null;
          if (g) {
            // (groundAt is the meadow's level over the bed; the water lies
            // its BED_DROP lower, so the ray is followed on down to it.)
            for (let k = 0; k < 2; k++) {
              const lift = (g.y - (groundAt(g.x, g.z) - 1.8)) / Math.max(-rayTo.y, 0.05);
              g.addScaledVector(rayTo, lift);
            }
          }
          // (Only once the camera is down by the river, a few metres over
          // the meadow, from the night's low pass along it on: none from
          // high over the valley. Then over all the water in view, but for
          // its farthest reach. By the water's distance alone, the near
          // strip of the low pass rippled and the rest of it, further up the
          // same river, did not.)
          const camUp = camera.position.y - groundAt(camera.position.x, camera.position.z);
          // (Once the night's way down is done the camera stays by the
          // river to the end, though it lifts some metres to follow the
          // lights along it: from there on, on throughout.)
          const ripDown = s.night >= 1 ? 1 : 1 - THREE.MathUtils.smoothstep(camUp, RIP_LOW, RIP_HIGH);
          const ripNear = g
            ? ripDown *
              (1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(g), RIP_FADE, RIP_FAR))
            : 0;
          if (ripNear <= 0) g = null;
          const box = ripU.uRipBox.value;
          ripStill += dt;
          if (g && (!ripOn || ripStill > 5)) {
            box.z = THREE.MathUtils.clamp(5 * Math.pow(camera.position.distanceTo(g), 0.55), 10, 130);
            box.x = g.x - box.z / 2;
            box.y = g.z - box.z / 2;
            ripMat.uniforms.uA.value.w = 0;
            ripStep(2, false, 0);
            ripOn = true;
            ripHad = false;
          }
          const u = ripMat.uniforms;
          let stamp = false;
          if (ripOn) {
            box.x += RIP_FLOW * dt;
            if (g) {
              // Kept near the pointer: moved under the water a whole
              // number of texels when it strays from the middle.
              const tx = Math.round(((g.x - box.x) / box.z - 0.5) * RIP_N);
              const tz = Math.round(((g.z - box.y) / box.z - 0.5) * RIP_N);
              if (Math.abs(tx) > RIP_N * 0.12 || Math.abs(tz) > RIP_N * 0.12) {
                u.uShift.value.set(tx, tz);
                box.x += (tx / RIP_N) * box.z;
                box.y += (tz / RIP_N) * box.z;
                ripLast.x -= tx / RIP_N;
                ripLast.y -= tz / RIP_N;
              }
              const at = new THREE.Vector2((g.x - box.x) / box.z, (g.z - box.y) / box.z);
              const r = 2.5 / RIP_N;
              if (pointerMoved && !ripHad) {
                // (Coming onto the water moving: no touch of its own, which
                // began each wake with a ring stronger than the wake.)
                ripStill = 0;
                ripRest = 0;
              } else if (pointerMoved) {
                // Moving: pressed along its way since the last frame,
                // harder the faster it goes, so it draws a wake.
                const speed = at.distanceTo(ripLast) / dt;
                u.uA.value.set(ripLast.x, ripLast.y, r * 2.2, THREE.MathUtils.clamp(speed * 0.2, 0.012, 0.055) * ripNear);
                u.uB.value.set(at.x, at.y, 0, 0);
                stamp = true;
                ripStill = 0;
                ripRest = 0;
              } else {
                // Resting on the water: a light, broad touch now and then,
                // each a little aside of the last, at no set beat and no
                // set strength, as a drip falls.
                ripRest += dt;
                if (ripRest > (ripHad ? ripNext : 0.4)) {
                  ripNext = 1.3 + Math.random() * 0.9;
                  const jx = at.x + ((Math.random() - 0.5) * 3) / RIP_N;
                  const jz = at.y + ((Math.random() - 0.5) * 3) / RIP_N;
                  u.uA.value.set(jx, jz, r * 2.4, 0.35 * (0.7 + 0.3 * Math.random()) * ripNear);
                  u.uB.value.set(jx, jz, 0, 0);
                  stamp = true;
                  ripStill = 0;
                  ripRest = 0;
                }
              }
              ripLast.copy(at);
              ripHad = true;
            } else ripHad = false;
            ripSteps += dt * RIP_RATE;
            const n = Math.min(4, Math.floor(ripSteps));
            ripSteps -= n;
            if (n > 0 || stamp || u.uShift.value.lengthSq() > 0) ripStep(Math.max(n, 1), stamp);
            if (ripStill > 6) ripOn = false;
          }
          box.w = ripOn ? 1 : 0;
        }
        pointerMoved = false;
        // The leaves: by day only, out of the maroon, the camera down in
        // the meadow, faded in and out.
        {
          const dt = s.dt > 0 ? s.dt : 1 / 60;
          const camUp = camera.position.y - groundAt(camera.position.x, camera.position.z);
          const want =
            still.matches
              ? 0
              : THREE.MathUtils.smoothstep(s.daylight, 0.5, 0.8) *
                (1 - solo.uSolo.value) *
                (1 - THREE.MathUtils.smoothstep(camUp, 8, 12));
          leafShow += (want - leafShow) * (1 - Math.exp(-dt * 1.5));
          leaves.visible = leafShow > 0.01;
          if (leaves.visible) {
            camera.getWorldDirection(leafFwd);
            leafAt.copy(camera.position).addScaledVector(leafFwd, LEAF_AHEAD);
            const t = s.time;
            const w = windU.value;
            // (The pointer's ray, to blow aside the leaves near it.)
            const pointing = pointerOn;
            if (pointing) leafRay.set(pointerNdc.x, pointerNdc.y, 0.5).unproject(camera).sub(camera.position).normalize();
            leafState.forEach((leaf, i) => {
              if (!leaf.placed) leafSpawn(leaf, true);
              const gust = leafGust(leaf.pos.x, leaf.pos.z, t);
              const drift = (0.16 + 0.55 * gust) * leaf.speed * w;
              leaf.pos.x += (leafDir.x * drift + leafSide.x * Math.sin(t * 0.5 + leaf.phase) * 0.05) * dt;
              leaf.pos.z += (leafDir.y * drift + leafSide.y * Math.sin(t * 0.5 + leaf.phase) * 0.05) * dt;
              // Bobbing on the air, lifted by the gusts, settling between.
              leaf.pos.y += (Math.sin(t * 1.1 + leaf.phase) * 0.06 + (gust - 0.35) * 0.1) * w * dt;
              if (pointing) {
                leafTo.subVectors(leaf.pos, camera.position);
                const along = leafTo.dot(leafRay);
                leafTo.addScaledVector(leafRay, -along);
                const d = leafTo.length();
                const reach = 0.12 + along * 0.02;
                if (along > 0 && d < reach) leaf.push.addScaledVector(leafTo.normalize(), ((reach - d) / reach) * 0.9 * dt);
              }
              leaf.pos.addScaledVector(leaf.push, dt);
              leaf.push.multiplyScalar(Math.exp(-dt * 2.5));
              const floor = groundAt(leaf.pos.x, leaf.pos.z) + 0.006;
              // (On the ground a leaf skims rather than sinks.)
              if (leaf.pos.y < floor) leaf.pos.y = floor;
              if (leaf.pos.y > leafAt.y + 0.8) leaf.pos.y -= 0.03 * dt;
              // Out of the box: again on its upwind side.
              const rx = leaf.pos.x - leafAt.x, rz = leaf.pos.z - leafAt.z;
              const a = rx * leafDir.x + rz * leafDir.y, c = rx * leafSide.x + rz * leafSide.y;
              const off = a < -LEAF_SPAN * 1.3 || Math.abs(c) > LEAF_SPAN * 1.2 || Math.abs(leaf.pos.y - leafAt.y) > 1.4;
              if (a > LEAF_SPAN || off) leafSpawn(leaf, off);
              leafQ.setFromAxisAngle(leaf.spin, t * leaf.rate * (0.6 + gust) + leaf.phase);
              leafScale.setScalar(leaf.scale * leafShow);
              leafM.compose(leaf.pos, leafQ, leafScale);
              leaves.setMatrixAt(i, leafM);
            });
            leaves.instanceMatrix.needsUpdate = true;
          }
        }
        // The pointer's trail over the meadow, only on the ground near the
        // eye, as 108.bt's: by night once the camera is down by the
        // gathering, out to POLLEN_NEAR, until the lights rise; again once
        // CHORTEN's stone stands, out to POLLEN_END, the camera higher. Specks
        // spaced by how far it moved, so the trail is even at any speed, and
        // a jump (a scroll, the page crossed) starts anew.
        {
          const down = THREE.MathUtils.smoothstep(s.night, 0.55, 0.6) * (1 - THREE.MathUtils.smoothstep(gatherNow, 0, 0.03));
          const built = THREE.MathUtils.smoothstep(s.stone, 0.9, 1);
          const reach = built > 0 ? POLLEN_END : POLLEN_NEAR;
          const show = still.matches ? 0 : Math.max(down, built) * (1 - solo.uSolo.value);
          // (By day a little stronger: faint gold on sunlit grass was lost.)
          pollenMat.uniforms.uShow.value = show * THREE.MathUtils.lerp(1, 1.7, s.daylight);
          pollen.visible = show > 0.01;
          let g: THREE.Vector3 | null = show > 0.1 && pointerOn ? pointerGround(pollenHit, 3000) : null;
          // (Off only where the ground falls to the river: the bed's outer
          // edges take in meadow by it, and there the trail never showed.)
          if (g && bankSink(g.x, g.z) > 0.3) g = null;
          const gFar = g ? camera.position.distanceTo(g) : 0;
          if (g && gFar > reach) g = null;
          if (g) {
            const far = gFar;
            // (Fading out toward the reach, not stopping at a line.)
            const fade = 1 - THREE.MathUtils.smoothstep(far, reach * 0.7, reach);
            const k = THREE.MathUtils.clamp(far / 10, 0.1, 4);
            const gap = Math.max(0.004, far * 0.0045);
            const moved = pollenHad ? pollenLast.distanceTo(g) : 0;
            if (pollenHad && moved < far * 0.25) {
              const n = Math.min(24, Math.floor(moved / gap));
              const now = shared.uTime.value as number;
              for (let m = 1; m <= n; m++) {
                const f = m / n;
                const i = pollenNext++ % POLLEN_N;
                const j = i * 3;
                pollenPos[j] = THREE.MathUtils.lerp(pollenLast.x, g.x, f) + (Math.random() - 0.5) * 0.06 * k;
                pollenPos[j + 1] = THREE.MathUtils.lerp(pollenLast.y, g.y, f) + (0.04 + Math.random() * 0.12) * k;
                pollenPos[j + 2] = THREE.MathUtils.lerp(pollenLast.z, g.z, f) + (Math.random() - 0.5) * 0.06 * k;
                pollenVel[j] = (Math.random() - 0.5) * 0.14 * k;
                pollenVel[j + 1] = (0.08 + Math.random() * 0.19) * k;
                pollenVel[j + 2] = (Math.random() - 0.5) * 0.14 * k;
                pollenBirth[i] = now;
                // A size in the world, so they are larger close by and finer
                // further off; larger after the stone stands, the camera
                // higher. (Faded toward the reach by size.)
                pollenSize[i] = (built > 0 ? THREE.MathUtils.lerp(0.024, 0.04, s.daylight) : 0.01) * (0.7 + Math.random() * 0.6) * (0.4 + 0.6 * fade);
                pollenCol[j] = 0.68 + Math.random() * 0.22;
                pollenCol[j + 1] = 0.64 + Math.random() * 0.24;
                pollenCol[j + 2] = 0.29 + Math.random() * 0.22;
              }
              if (n) for (const a of Object.values(pollenAttr)) a.needsUpdate = true;
              if (n || !pollenHad) pollenLast.copy(g);
            } else pollenLast.copy(g);
            pollenHad = true;
          } else pollenHad = false;
        }
        const pu = pushU.uPointer.value;
        const dt = s.dt > 0 ? s.dt : 1 / 60;
        if (hit) {
          if (pushU.uPush.value < 0.01) pu.copy(hit);
          else pu.lerp(hit, 1 - Math.exp(-dt * 9));
          pushU.uPushR.value = THREE.MathUtils.clamp(camera.position.distanceTo(hit) * 0.15, 0.08, 0.8);
        }
        pushU.uPush.value += ((hit ? 1 : 0) - pushU.uPush.value) * (1 - Math.exp(-dt * 4));
      }
      // (Development only: window.__grInfo, the frame's draw calls and
      // triangles over all its passes, for measuring what each part costs.)
      const measure = process.env.NODE_ENV !== "production";
      if (measure) {
        renderer.info.autoReset = false;
        renderer.info.reset();
      }
      composer.render(s.dt);
      if (measure) {
        const r = renderer.info.render;
        (window as unknown as { __grScene?: object }).__grScene = { scene, camera, THREE };
        (window as unknown as { __grInfo?: object }).__grInfo = { calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries };
      }
    },
    select(n) {
      crowdMat.uniforms.uSel.value = n;
      if (!n) return;
      // Turn the chorten so this light faces the camera.
      const k = n - 1;
      let want =
        Math.atan2(camera.position.x - foot.x, camera.position.z - foot.z) -
        Math.atan2(tgt[k * 3], tgt[k * 3 + 2]);
      while (want - rotTarget > Math.PI) want -= Math.PI * 2;
      while (want - rotTarget < -Math.PI) want += Math.PI * 2;
      rotTarget = want;
    },
    setHits(hits) {
      const attr = crowd.g.getAttribute("aHit") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let j = 0; j < TOTAL; j++) arr[j] = hits.has(j + 1) ? 1 : 0;
      attr.needsUpdate = true;
    },
    pickAt(cx, cy) {
      // Nearest light on screen within 18px; among overlaps, the one in front.
      const rect = canvas.getBoundingClientRect();
      const c = Math.cos(rotY);
      const sn = Math.sin(rotY);
      const g = crowdMat.uniforms.uGrow.value as number;
      let best = 0;
      let bestZ = Infinity;
      for (let j = 0; j < TOTAL; j++) {
        const lx = tgt[j * 3] * g;
        const lz = tgt[j * 3 + 2] * g;
        // Same turn as CROWD_VERT applies.
        tmp
          .set(c * lx + sn * lz, tgt[j * 3 + 1] * g, -sn * lx + c * lz)
          .add(foot);
        const depth = tmp.distanceTo(camera.position);
        tmp.project(camera);
        const dx = ((tmp.x + 1) / 2) * rect.width - (cx - rect.left);
        const dy = ((1 - tmp.y) / 2) * rect.height - (cy - rect.top);
        if (dx * dx + dy * dy < 18 * 18 && depth < bestZ) {
          bestZ = depth;
          best = j + 1;
        }
      }
      return best;
    },
    drag(dx) {
      rotTarget += dx * 0.008;
    },
    setDragging(on) {
      dragging = on;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      for (const rt of groundTargets) rt.dispose();
      for (const rt of shadowMaps) rt.dispose();
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onPointerOut);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      bloom.dispose();
      bokeh.dispose();
      bokehHalf.dispose();
      bokehMix.dispose();
      (bokehMix.material as THREE.ShaderMaterial).dispose();
      grade.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
