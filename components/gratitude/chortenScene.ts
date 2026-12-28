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
import { STUPA_ASPECT } from "./valley/chorten-profile";
import { ATTRIBUTION, FEET, groundAt } from "./valley/site";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createLoaders, loadFiles, loadOpeningModels, loadValley } from "./core/assets";
import { createRenderer } from "./core/renderer";
import { createPost } from "./core/post";
import { ADAPT, createQuality } from "./core/quality";
import { createResize } from "./core/resize";
import { createStream, type Ahead, type Built } from "./core/stream";
import { createWarm } from "./core/warm";
import { createSky } from "./world/sky";
import { buildTerrain } from "./world/terrain";
import { buildMountains } from "./world/mountains";
import { buildChortens } from "./world/chortens";
import { buildFoundations, buildLamps } from "./world/sites";
import { buildPlants, buildMeadow, buildTreeShade, meadowDraws } from "./world/vegetation";
import { buildMist } from "./world/mist";
import { createShadows } from "./world/shadows";
import { lightBuffers, buildLights, buildTrails } from "./lights/lights";
import { seatCrowd } from "./crowd/seats";
import { buildPeople } from "./crowd/people";
import { createRig } from "./camera/rig";
import { canvasFits, largeHeight } from "./stage/viewport";
import { buildFireflies, createPointerFx } from "./fx/pointer";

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
  cut?: boolean; // the page jumped (a link, a refresh, the scrollbar): the camera goes straight there
  time: number; // seconds, frozen under reduced motion
  dt: number;
  hold: boolean; // stop turning, e.g. while a chosen light faces the reader
  ahead: Ahead; // screens from here to a chapter: what is wanted next (core/stream.ts)
  resting?: boolean; // drawn at a slower rate, nothing having been touched for a while
};

export type ChortenScene = {
  /** Resolves once the scene can be seen: its first frame drawn, and warmed (step 5b). */
  opening: Promise<void>;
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

/* How many scenes draw on each canvas. A canvas has one WebGL context
   whatever asks for it, so in development, where React mounts the page twice
   on the same canvas, two scenes share it for a moment: the context is let
   go only by the last to leave. */
const onCanvas = new WeakMap<HTMLCanvasElement, number>();

export async function createChortenScene(
  canvas: HTMLCanvasElement,
  contributorCount: number,
  valleyUrl: string,
): Promise<ChortenScene> {
  // (One Draco and one KTX2 loader for every file: core/assets.ts. Let go when the
  // page is left, in dispose(), or here if the loading fails.)
  const loaders = createLoaders(valleyUrl);
  const freeing = <T,>(p: Promise<T>) =>
    p.catch((e) => {
      loaders.dispose();
      throw e;
    });
  const {
    gltf,
    groundShade,
    grain0,
    grain1,
    nor2,
    gravelCol,
    waterNor,
    plantGrain,
    plantNormal,
    plantCover,
    riverTex,
    bankTex,
    bankShadeTex,
    plantsBin,
  } = await freeing(loadValley(valleyUrl, loaders));

  const { small, renderer, sharpness, pr } = createRenderer(canvas, NIGHT);
  onCanvas.set(canvas, (onCanvas.get(canvas) ?? 0) + 1);
  loaders.setRenderer(renderer);

  const { peaksGltf, spotGltf, plinthGltf } = await freeing(loadOpeningModels(valleyUrl, loaders, small));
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

  const { composer, bokeh, bokehHalf, bokehMix, bloom, grade, lens } = createPost({
    renderer,
    scene,
    camera,
    getNearOnly: () => nearOnly,
    hex,
    NIGHT,
  });

  // (uProj: the field of view's part in a point's size, for the lights; see
  // CROWD_VERT.)
  const shared = { uTime: { value: 0 }, uScale: { value: 800 }, uProj: { value: 1 } };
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

  const { textures, bankPx, bankSink, refine } = buildTerrain({
    gltf,
    renderer,
    small,
    grain0,
    grain1,
    nor2,
    gravelCol,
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

  const { m4, keyLight, fillLight, env, stones } = buildChortens({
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

  const { shadowMaps, shadeRow, castBy, snaps, groundTargets, groundSnap, redraw, resnap, ownDraws } = createShadows({
    foot,
    footHalf,
    night,
    feet,
    small,
    chShadowU,
    renderer,
    camera,
    dayU,
    crowdMap,
    gltf,
    contact,
    geometries,
    materials,
  });

  const { prof, N, TOTAL, tgt, sct, rand, ord, ids } = lightBuffers({
    small,
    contributorCount,
    R0,
  });
  const { PERSON, orbLocal, seats, tmpV, handAt, hero, g0, one, oneOrb } = seatCrowd({
    rnd,
    foot,
    N,
    crowdMap,
    plantAt,
    plantSize,
    up,
  });

  const { flies } = buildFireflies({
    srnd,
    pr,
    hex,
    layer,
    one,
    small,
    SITES,
  });

  /* The meadow's close-range parts (its blades, tussocks and dandelions),
     each drawn only while the camera is near enough that any of it can
     show: they sink into the ground with distance (uFade), and sunk, all of
     them were still drawn, millions of triangles in every frame of the
     story, the opening's far above them too. */
  const nearOnly: { mesh: THREE.Object3D; c: THREE.Vector3; reach: number }[] = [];

  const draws = meadowDraws();

  buildMist({
    night,
    dayU,
    shared,
    solo,
    scene,
    geometries,
    materials,
  });

  const { lookUp, mandC, ribbon, firstJ, crowd, crowdMat, mandala } = buildLights({
    g0,
    one,
    up,
    N,
    rnd,
    TOTAL,
    prof,
    tgt,
    ord,
    sct,
    rand,
    ids,
    handAt,
    seats,
    tmpV,
    foot,
    layer,
    pr,
    hex,
    HS,
    WALK,
  });
  // (The largest a light is drawn, in CSS pixels: 420, but never past what
  // the GPU will draw at the starting sharpness, or 1.75 if less. A point is
  // cut at the GPU's own size in buffer pixels, 511 on a Mac, and so a held
  // orb's glow, which asks for more, grew on screen as the sharpness fell:
  // 292 CSS px at 1.75, 409 at 1.25. A light larger than this keeps its
  // glow's true size all the same: CROWD_FRAG's vSpan.)
  {
    const gl = renderer.getContext();
    const most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
    crowdMat.uniforms.uMaxPx.value = Math.min(420, most / Math.max(1.75, pr)) * pr;
  }
  const { seatedMat, figMat, peopleMeshes, PEOPLE_FROM, figures } = buildPeople({
    shared,
    night,
    pr,
    hex,
    crowd,
    orbLocal,
    small,
    one,
    PERSON,
    seats,
    hero,
    up,
    m4,
    tmpV,
    ord,
    nightLight,
    crowdMap,
    scene,
    geometries,
    materials,
  });
  const { trails } = buildTrails({
    crowdMat,
    small,
    crowd,
    scene,
    materials,
  });

  const { closeEye, closeAt, wantEye, orbitEye, orbitAt, wantAt, onBody, closeLook, NIGHT_WIDE, nightAt, firstAt, firstUp, headAlong, D_OUT, onRibbon, headAt, headBack, headAhead, RIDE, endEye, endAt, endAtNarrow, shotEye, shotAt, shot } = createRig({
    foot,
    one,
    PERSON,
    up,
    C0,
    T0,
    oneOrb,
    rand,
    firstJ,
    mandC,
    ribbon,
    lookUp,
    allFeet,
    noonSun,
    CHORTEN_H,
    CHORTEN_SITE,
  });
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
  // (On trial: fireflies in the ending's night too, over the meadow a few
  // units before its eye, until the day comes.)
  const endFly = (() => {
    const c = endAt.clone().sub(endEye).setY(0).setLength(5).add(endEye);
    return flies.extra(c.x, c.z, 6, small ? 50 : 100, 5531, null);
  })();
  const at = new THREE.Vector3();
  let first = true;
  let wide = true;

  // QUALITY (core/quality.ts) and the renderer's part of resize() (core/resize.ts).
  // Drawn coarser while frames run slow, but never under one device pixel to a
  // CSS pixel, 108bt's own limit on a desktop. `?quality=0.8` pins the share
  // (1 the full sharpness) and turns the adapting off, for comparing.
  const pinned = Number(new URLSearchParams(window.location.search).get("quality"));
  const governor = createQuality({
    ...ADAPT,
    min: Math.min(1, Math.max(ADAPT.min, 1 / pr)),
    fixed: pinned > 0 && pinned <= 1 ? pinned : null,
  });
  let drawnAt = performance.now();
  const sizing = createResize({ renderer, composer, sharpness, pr, materials });

  // The canvas's size in CSS px, as last set. A window's resize sizes it
  // afresh only when it no longer fits (stage/viewport.ts canvasFits): a
  // phone's bars sliding leave it, and the picture, as they are. Its height
  // is the large viewport's (108bt's 100lvh), so it reaches under the bars.
  let cw = 0;
  let ch = 0;
  function resize() {
    if (!canvasFits(cw, ch)) sized(true);
  }
  // The governor's steps keep the size and change only the sharpness.
  function sized(measure = false) {
    if (measure || !cw) {
      cw = window.innerWidth;
      ch = Math.max(window.innerHeight, largeHeight());
      canvas.style.height = `${ch}px`;
    }
    const w = cw;
    const h = ch;
    sizing.size(w, h, governor.quality);
    if (process.env.NODE_ENV !== "production") (window as unknown as { __grQuality?: number }).__grQuality = governor.quality;
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 56 : 40;
    wide = w >= 1024 && camera.aspect > 1.2;
    closeEye.set(
      foot.x - 1.2,
      foot.y + 3.2,
      foot.z + (camera.aspect < 1 ? 15 : 11) * 0.55,
    );
    shared.uScale.value = renderer.getContext().drawingBufferHeight;
    // (A point's true size is size * height / (2 tan(fov / 2) * depth); the
    // lights were tuned at the landscape 40 degrees, so that is 1.)
    shared.uProj.value = Math.tan((20 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360);
  }
  resize();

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
  const { stepRipples, stepLeaves, stepPollen, ripScene } = createPointerFx({
    shadowMaps,
    renderer,
    ripU,
    small,
    shared,
    pr,
    camera,
    pointerGround,
    rayTo,
    pointerNdc,
    bankSink,
    still,
    solo,
    windU,
    scene,
    geometries,
    materials,
  });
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
  let rotY = 0;
  let rotTarget = 0;
  let dragging = false;
  const tmp = new THREE.Vector3();
  const ease = (t: number) => t * t * (3 - 2 * t);

  /* Let go of every GPU object the scene has: when the page is left, and
     when the context is lost. */
  const release = () => {
    /* Everything the scene made or loaded, found where it is used as well
       as in the lists it was built into: every mesh's geometry and
       material in the scene and in the loaded models, and every texture
       those materials hold, three's own uniforms included (the 16 x 16
       lighting table three.js 0.186 makes once for all renderers, whose
       listener would otherwise keep this renderer, and its context, alive). */
    const geos = new Set(geometries);
    const mats = new Set(materials);
    const texs = new Set(textures);
    const instanced = new Set<THREE.InstancedMesh>();
    const gather = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        // (Their per-instance buffers are their own, not the geometry's.)
        if ((o as THREE.InstancedMesh).isInstancedMesh) instanced.add(o as THREE.InstancedMesh);
        for (const mm of ([] as THREE.Material[]).concat(m.material ?? [])) mats.add(mm);
      });
    gather(scene);
    for (const g of [gltf, peaksGltf, spotGltf, plinthGltf, ...streamed]) gather(g.scene);
    const isTex = (v: unknown): v is THREE.Texture => !!(v as THREE.Texture | null)?.isTexture;
    for (const m of mats) {
      for (const v of Object.values(m)) if (isTex(v)) texs.add(v);
      const used: Record<string, THREE.IUniform> = {
        ...(m as THREE.ShaderMaterial).uniforms,
        ...(renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms,
      };
      for (const u of Object.values(used))
        for (const v of ([] as unknown[]).concat(u?.value)) if (isTex(v)) texs.add(v);
    }
    for (const t of texs) t.dispose();
    for (const g of geos) g.dispose();
    for (const m of instanced) m.dispose();
    for (const m of mats) m.dispose();
    for (const rt of groundTargets) rt.dispose();
    for (const rt of shadowMaps) rt.dispose();
    env.dispose();
    bloom.dispose();
    bokeh.dispose();
    bokehHalf.dispose();
    bokehMix.dispose();
    (bokehMix.material as THREE.ShaderMaterial).dispose();
    grade.dispose();
    composer.dispose();
  };

  /* The GPU taken away (a phone under memory pressure, a driver reset).
     Everything is let go as the context goes: its GL objects belong to that
     context, and freed later, once it is back, three.js would delete them
     from the new one ("object does not belong to this context"). three.js
     keeps every geometry's and texture's data and uploads them again as they
     are next drawn; what was only ever drawn on the GPU (the chortens' env
     map, the shadows and the ground's pictures) is drawn again here. The
     page stops calling frame() meanwhile (GratitudeStory.tsx). */
  /* The warm-up (core/warm.ts): every shader the page will draw, and every texture,
     made ready after the first frame, in idle moments, before any is first needed.
     Stopped as the context goes, and run again after the first frame once it is back
     (a lost context takes them all). */
  const warm = createWarm({
    renderer,
    scene,
    camera,
    target: () => composer.readBuffer,
    roots: () => [...ownDraws, ripScene, ...lens.quads],
    depth: lens.depth,
    notInDepth: () => nearOnly.map((n) => n.mesh),
  });
  /* What comes after the opening (core/waves.ts says what and when, core/stream.ts brings
     it in): how each part is built from its files. Each is laid in a group of its own,
     put in the scene once it is warmed, and faded in; at the fade's end each is exactly
     what it would be had it been there from the start. */
  const streamed: GLTF[] = [];
  type Stones = ReturnType<typeof stones> extends Generator<void, infer R> ? R : never;
  let stoneUp: Stones | null = null; // the chortens, once in the scene
  const inGroup = (group: THREE.Object3D, fade: (k: number) => void): Built => ({
    roots: [group],
    add: () => scene.add(group),
    fade,
  });
  const stream = createStream({
    renderer,
    small,
    async load(files) {
      const got = await loadFiles(valleyUrl, loaders, files);
      for (const g of got) if ("scene" in g) streamed.push(g);
      return got;
    },
    warm,
    parts: {
      *fineGround(files) {
        const [a, b, c] = files as THREE.Texture[];
        return refine([["uNor0", a], ["uNor1", b], ["uBankGrain", c]], resnap);
      },
      *closeGround(files) {
        return refine([["uDetail", files[0] as THREE.Texture]], resnap);
      },
      *figures(files) {
        const group = new THREE.Group();
        yield* figures(files as GLTF[], group);
        return inGroup(group, (k) => (figMat.uniforms.uIn.value = k));
      },
      *meadow([grassGltf]) {
        const group = new THREE.Group();
        const grow = yield* buildMeadow({
          draws,
          grassGltf: grassGltf as GLTF,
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
          scene: group,
          geometries,
          materials,
        });
        return inGroup(group, grow);
      },
      // (Its lights go from an even disc to the picture's lines: lights/lights.ts.)
      *mandala([t]) {
        return { add() {}, fade: mandala((t as THREE.Texture).image as HTMLImageElement) };
      },
      *chortens(files) {
        const group = new THREE.Group();
        const made = yield* stones(files as GLTF[], group);
        const own = castBy(made);
        return {
          ...inGroup(group, (k) => {
            made.uIn.value = k;
            resnap();
          }),
          own,
          add() {
            stoneUp = made;
            scene.add(group);
          },
        };
      },
    },
  });

  let warmed = false;
  /* The hand-off from the loader (step 5b): the scene can be seen once its first frame is
     drawn and the warm-up after it done, all under the loader, so none of that work falls in
     the fade; or OPEN_MS after that frame, if the warm-up is still going. With it, one frame
     drawn through the lens, which draws nothing until the close shot: compiling its shaders
     leaves the GPU's driver its draw state to make at its first use (about 50 ms). It
     changes no picture: the next frame is drawn over it before the loader goes. */
  const OPEN_MS = 1500;
  let seen = false;
  let open = () => {};
  const opening = new Promise<void>((go) => {
    open = () => {
      seen = true;
      go();
    };
  });
  const primeLens = () => {
    if (seen || bokeh.enabled) return;
    bokeh.enabled = true;
    composer.render(0);
    bokeh.enabled = false;
  };
  // (Development, for the stills check, whose held clock never gives the page an idle
  // moment: the warm-up, and every wave in, each at once; the second resolves when all are.)
  const hooks = {
    __grWarm() {
      warmed = true;
      warm.now();
    },
    __grAll: () => stream.all(),
  };
  // (React mounts the page twice there: the scene dropped at once may come second, and
  // gives the other's back as it goes.)
  const { __grWarm, __grAll } = window as unknown as Partial<typeof hooks>;
  const hooksBefore = { __grWarm, __grAll };
  if (process.env.NODE_ENV !== "production") Object.assign(window, hooks);

  const onLost = () => {
    warm.stop();
    release();
  };
  const onRestored = () => {
    env.remake();
    redraw();
    warmed = false;
    stream.restored();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  return {
    opening,
    resize,
    frame(s) {
      if (renderer.getContext().isContextLost()) return;
      // (Only frames drawn at the page's own pace, not filmed ones.)
      // (Not while resting: its frames are spaced on purpose.)
      const drawn = performance.now();
      if (s.dt > 0 && !s.resting && governor.sample(drawn - drawnAt, drawn)) sized();
      drawnAt = drawn;
      // The lights are a pure function of the scroll: the same place on the
      // page always gives the same lights, however it was reached (a jump,
      // a refresh, a hash link). The camera's follow, below, is the one
      // easing after the scroll's own.
      stream.fades();
      const gather = s.gather;
      const descend = s.descend;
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
      if (stoneUp) {
        for (const r of stoneUp.rows) r.mesh.visible = rise > 0;
        stoneUp.nearMat.userData.build.value = rise;
        stoneUp.stupaMat.userData.build.value = rise;
      }
      // (How far the chortens have come in: 1 but while they fade in, or till they come.)
      const stood = stoneUp ? stoneUp.uIn.value : 0;
      // 108.bt draws its chortens 1.45 times larger at the valley view; so do
      // these and the crowd's, so the one keeps its place among the others.
      const grow = 1 + 0.45 * s.many;
      stoneUp?.placeRow(CHORTEN_H * grow);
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
        night.uShow.value * THREE.MathUtils.lerp(0.4, 0.62, noonK) * stood;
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
      if (stoneUp)
        stoneUp.stupaMat.envMapIntensity =
          stoneUp.nearMat.envMapIntensity =
          stoneUp.heroMat.envMapIntensity =
            0.5 + 0.3 * s.daylight;
      // The beams go out as the lights begin to wind into the chorten (the
      // first reaching the foundation), and stay out: the lamps themselves
      // still burn, but the light is the chorten's now.
      const beamsOn = 1 - THREE.MathUtils.smoothstep(descend, 0.4, 0.5);
      beamMat.uniforms.uAlpha.value = lamps * beamsOn * (1 + 0.6 * swell);
      // (CHORTEN's own lights, for its chorten as it rises: only once the
      // beams are out, so till then its site is lit as the other 107 are.)
      // (Softly: right at its foot and on white stone, at 2.5 they burnt its
      // base out to a white blaze under the bloom once it stood there at
      // night.)
      for (const l of siteLamps)
        l.intensity = 1.1 * lamps * (1 + 0.6 * swell) * (1 - beamsOn);
      // (The bloom is drawn at a fixed size in CSS pixels, core/post.ts, so
      // the governor's steps no longer spread it.)
      bloom.strength = (0.55 + 0.3 * swell) * (1 - 0.65 * noonK);
      // (By day only the brightest bloom: sunlit white stone stays stone.)
      bloom.threshold = 0.84 + 0.12 * noonK;
      // (The lights' faint haze and their shoulder, by night: core/post.ts,
      // shaders/post.ts.)
      (bloom.highPassUniforms as Record<string, THREE.IUniform>).uWarm.value = 1 - noonK;
      grade.uniforms.uShoulder.value = 1 - noonK;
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
      // The lights go as the 108 stand: each chorten is stone now. (Not before the stone
      // has come: till then they stand for it.)
      crowdMat.uniforms.uAlpha.value =
        a * (1 - THREE.MathUtils.smoothstep(s.stone, 0.3, 1) * stood);
      seatedMat.uniforms.uAlpha.value = crowdMat.uniforms.uAlpha.value;
      // The fireflies only while the gathering waits in the dark.
      flies.fly.uniforms.uAlpha.value =
        a *
        (1 - THREE.MathUtils.smoothstep(gather, 0.05, 0.3)) *
        (1 - THREE.MathUtils.smoothstep(s.daylight, 0.0, 0.3));
      flies.more.uniforms.uAlpha.value = flies.fly.uniforms.uAlpha.value;
      endFly.uniforms.uAlpha.value =
        a *
        THREE.MathUtils.smoothstep(s.settle, 0, 0.15) *
        (1 - THREE.MathUtils.smoothstep(s.daylight, 0.0, 0.3)) *
        (1 - solo.uSolo.value);
      crowdMat.uniforms.uGather.value = gather;
      crowdMat.uniforms.uDescend.value = descend;
      figMat.uniforms.uGather.value = gather;
      figMat.uniforms.uFirstOff.value
        .copy(firstUp(gather, firstAt))
        .sub(oneOrb);
      for (const m of peopleMeshes)
        m.visible =
          camera.position.distanceTo(tmpV.set(one.x, one.y, one.z)) <
          PEOPLE_FROM;
      crowdMap.uGatherT.value = gather;
      // The mandala turns slowly, and a little more as it fills.
      crowdMat.uniforms.uSpin.value = s.time * 0.04 + gather * 0.6;
      // The trails are drawn only while lights are in the air.
      for (const t of trails)
        t.visible =
          (gather > 0.001 && descend < 0.001) ||
          (descend > 0.001 && descend < 0.999);
      crowdMat.uniforms.uReveal.value = s.reveal;
      crowdMat.uniforms.uPulse.value = s.pulse;

      if (!dragging && !s.hold) rotTarget += s.dt * 0.12 * near;
      rotY += (rotTarget - rotY) * Math.min(1, s.dt * 4);
      crowdMat.uniforms.uRot.value = rotY;
      // CHORTEN's stone: rising as its lights settle (they settle from 0.75 of
      // uDescend, the base first, to the spire at 1), turning with them.
      // Lights only through the raising and while they are found; the stone
      // stands only for the 108, the lights going as it does.
      const stone = s.stone;
      if (stoneUp) {
        stoneUp.hero1.visible = stone > 0;
        if (stoneUp.hero1.visible) {
          stoneUp.heroMat.userData.build.value = 0.35 * stone;
          stoneUp.hero1.setMatrixAt(
            0,
            stoneUp.chortenAt(foot, CHORTEN_H * grow * 0.96, rotY, m4),
          );
          stoneUp.hero1.instanceMatrix.needsUpdate = true;
        }
      }

      // Eased toward where the story wants it; cut there under reduced motion.
      // Through the night the camera follows its path; pulling back out at
      // the end, it returns to the opening's wide view.
      if (s.many > 0) {
        shotEye.copy(endEye);
        shotAt.copy(camera.aspect < 1 ? endAtNarrow : endAt);
      } else {
        shot(nightU, approach, s.release, gather, descend);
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
      const down = descend > 0 && s.many === 0;
      if (down) {
        // (Easing to a stop over the last of the way as the head reaches the
        // foundation, for the camera: stopped dead there, it jolted the
        // picture. Only the last: eased all along, the point ran ahead of
        // the braid and the camera looked at where it was not yet.)
        const kh = headAlong(descend);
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
          descend,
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
              THREE.MathUtils.smoothstep(descend, 0.4, 0.66),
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
      const rate = 3.2 + 4.8 * followMix;
      // (A jump cuts: eased across it, the camera flew the whole story.)
      const k = first || s.dt === 0 || s.cut ? 1 : 1 - Math.exp(-s.dt * rate);
      first = false;
      // eye is the eased camera; the bob and the sway are drawn on top of it
      // each frame and never fed back, or the easing chases them and shakes.
      // Riding with the first orb, the camera is fixed to it, both worked out
      // from the same value this frame: eased after it, the camera fell
      // behind by a different amount as each burst of scroll came in, and
      // the light shook in the picture. (Taking hold gradually as the light
      // begins to rise, and letting go as gradually once it is past RIDE and
      // the camera draws back: never a cut.) Only for the ride, until the
      // rise is rebuilt on one path table (step 12), when the camera and the
      // light come from it together.
      const rigid =
        s.many === 0 && s.release > 0
          ? THREE.MathUtils.smoothstep(gather, 0, 0.03) *
            (1 - THREE.MathUtils.smoothstep(gather, RIDE, RIDE + 0.08))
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
      // (Cut with the camera on a jump, so the place it lands on is the same.)
      swayK = s.dt > 0 && !s.cut ? swayK + (swayWant - swayK) * (1 - Math.exp(-s.dt * 3)) : swayWant;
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
            (1 - THREE.MathUtils.smoothstep(gather, 0.05, 0.3)) *
            pull;
      // (By the shot alone, not the quality: switched off at the lowest, the
      // people behind the one snapped into focus mid-shot. At half size its
      // cost falls with the canvas's pixels, as everything's does.)
      bokeh.enabled = lens > 0.01;
      if (bokeh.enabled) {
        const u = bokeh.uniforms as Record<string, THREE.IUniform>;
        u.focus.value = camera.position.distanceTo(firstUp(gather, firstAt));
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
        stepRipples(s, pointerOn, pointerMoved);
        pointerMoved = false;
        stepLeaves(s, pointerOn);
        stepPollen(s, pointerOn, gather);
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
      if (!warmed) {
        warmed = true;
        warm.start(() => {
          primeLens();
          open();
        });
        if (!seen) setTimeout(open, OPEN_MS);
      }
      stream.frame(s.ahead);
      if (measure) {
        const r = renderer.info.render;
        (window as unknown as { __grScene?: object }).__grScene = { scene, camera, THREE, composer, renderer };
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
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onPointerOut);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      warm.stop();
      // (The decoders once the files still on their way are in: let go sooner, the next
      // file to come would start them again.)
      void stream.stop().then(() => loaders.dispose());
      release();
      renderer.dispose();
      // The context itself, now, not whenever it is collected: a return to
      // the page makes one new context, not one more.
      const left = (onCanvas.get(canvas) ?? 1) - 1;
      onCanvas.set(canvas, left);
      if (left === 0 && !renderer.getContext().isContextLost()) renderer.forceContextLoss();
      if (process.env.NODE_ENV !== "production") {
        delete (window as unknown as { __grScene?: object }).__grScene;
        const w = window as unknown as Partial<typeof hooks>;
        if (w.__grAll === hooks.__grAll) Object.assign(w, hooksBefore);
      }
    },
  };
}
