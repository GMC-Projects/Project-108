/* The valley's plants: the trees and bushes (plants.bin), the meadow close by (blades,
   tussocks, dandelions, specks), and the trees' shade on the ground. Moved verbatim
   from chortenScene.ts. Three builders, called where their code stood: the trees
   before the lamps, the meadow after the crowd (it grows round the people), the shade
   with the camera's shots. The meadow draws only its own dice (brnd, rrnd). */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundAt } from "../valley/site";
import { stoneWest } from "../valley/river";
import { PLANT_VERT, PLANT_FRAG, BLADE_VERT, BLADE_FRAG, FLOWER_VERT, FLOWER_FRAG, SPECK_VERT, SPECK_FRAG } from "../shaders/vegetation";
import type { CrowdMap, GroundSnap, NearOnly, Night, PushU, Seat, Shared, Solo, U } from "./types";

export function buildPlants({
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
}: {
  plantsBin: ArrayBuffer;
  plantGrain: THREE.Texture;
  plantNormal: THREE.Texture;
  renderer: THREE.WebGLRenderer;
  small: boolean;
  textures: THREE.Texture[];
  night: Night;
  solo: Solo;
  dayU: U<number>;
  shared: Shared;
  windU: U<number>;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── The trees and bushes ── (plants.bin's format: scripts/valley/bake_plants.py) */
  // (Kept, to clear those among the gatherings once they are laid out.)
  let plantAt: Float32Array | null = null;
  let plantSize: THREE.InstancedBufferAttribute | null = null;
  let plantKind: Float32Array | null = null;
  {
    for (const t of [plantGrain, plantNormal]) {
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    const view = new DataView(plantsBin);
    const all = view.getUint32(0, true);
    // (Half of them on a small screen, each a little larger.)
    const keep = small ? 2 : 1;
    const count = Math.ceil(all / keep);
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const kind = new Float32Array(count);
    const turn = new Float32Array(count);
    const shadeA = new Float32Array(count);
    const ridge = new Float32Array(count);
    for (let i = 0, j = 0; i < all; i += keep, j++) {
      const o = 4 + i * 12;
      pos.set(
        [
          view.getInt16(o, true) / 20,
          view.getInt16(o + 2, true) / 20,
          view.getInt16(o + 4, true) / 20,
        ],
        j * 3,
      );
      size[j] = (view.getUint8(o + 6) / 20) * (small ? 1.2 : 1);
      kind[j] = view.getUint8(o + 7);
      turn[j] = view.getUint8(o + 8) / 255;
      shadeA[j] = view.getUint8(o + 9) / 255;
      ridge[j] = view.getInt8(o + 10) / 127;
    }
    const quad = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("uv", quad.getAttribute("uv"));
    g.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 3));
    plantAt = pos;
    plantSize = new THREE.InstancedBufferAttribute(size, 1);
    g.setAttribute("aSize", plantSize);
    g.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1));
    plantKind = kind;
    g.setAttribute("aTurn", new THREE.InstancedBufferAttribute(turn, 1));
    g.setAttribute("aShade", new THREE.InstancedBufferAttribute(shadeA, 1));
    g.setAttribute("aRidge", new THREE.InstancedBufferAttribute(ridge, 1));
    g.instanceCount = count;
    quad.dispose();
    const plantMat = new THREE.ShaderMaterial({
      vertexShader: PLANT_VERT,
      fragmentShader: PLANT_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        ...night,
        ...solo,
        uDay: dayU,
        uGrainMap: { value: plantGrain },
        uNormalMap: { value: plantNormal },
        uTime: shared.uTime,
        uWind: windU,
        // Each plant's height over its width, and the sheet's layout (plants.json).
        uAspect: { value: new THREE.Vector4(1.044, 0.81, 1.062, 0.64) },
        uViews: { value: 8 },
        uRows: { value: 4 },
      },
    });
    const plants = new THREE.Mesh(g, plantMat);
    plants.frustumCulled = false;
    scene.add(plants);
    geometries.push(g);
    materials.push(plantMat);
    textures.push(plantGrain, plantNormal);
  }
  return { plantAt, plantSize, plantKind };
}

/** The meadow's materials, and its specks, made with the scene and filled in when it is built.
    three draws in the order they were made, and where two things meet at one depth the later
    wins: made late, blades would cut the ground, and each other, a pixel differently. */
export const meadowDraws = () => ({
  blade: new THREE.ShaderMaterial(),
  flowers: [new THREE.ShaderMaterial(), new THREE.ShaderMaterial()],
  tussock: new THREE.ShaderMaterial(),
  speck: new THREE.ShaderMaterial(),
  specks: new THREE.Points(),
});

/* (In steps, for the idle moments it is built in, core/stream.ts: laying tens of thousands
   of blades is seconds of a phone's time. Laid in `scene`, the part's own group.) */
export function* buildMeadow({
  draws,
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
}: {
  draws: ReturnType<typeof meadowDraws>;
  grassGltf: GLTF;
  renderer: THREE.WebGLRenderer;
  small: boolean;
  riverTex: THREE.Texture;
  seats: Seat[];
  hero: number;
  one: Seat;
  bankSink: (x: number, z: number) => number;
  bankPx: ImageData;
  m4: THREE.Matrix4;
  nearOnly: NearOnly;
  groundSnap: GroundSnap;
  allFeet: THREE.Vector3[];
  foot: THREE.Vector3;
  feet: THREE.Vector3[];
  yaw: number[];
  footHalf: number;
  fixtures: { at: THREE.Vector3; dir: THREE.Vector3 }[];
  night: Night;
  shared: Shared;
  windU: U<number>;
  pushU: PushU;
  crowdMap: CrowdMap;
  dayU: U<number>;
  solo: Solo;
  SITES: [number, number, number][];
  CHORTEN_SITE: number;
  scene: THREE.Object3D;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}): Generator<void, (k: number) => void> {
  /* ── The meadow close by: blades, and 108.bt's dandelions ── (BLADE_*, FLOWER_*) */
  {
    // (Their own dice, so laying them moves nothing else.)
    let bseed = 9173;
    const brnd = () => {
      bseed = (bseed * 16807) % 2147483647;
      return (bseed - 1) / 2147483646;
    };
    // A tuft, a unit tall: blades from a small footprint, each tapering,
    // leaning out and curving over as it rises, of uneven heights.
    const tuft = (blades: number, broad = 1) => {
      const pos: number[] = [],
        h: number[] = [],
        tone: number[] = [],
        idx: number[] = [];
      for (let b = 0; b < blades; b++) {
        const a = brnd() * Math.PI * 2;
        const r0 = Math.sqrt(brnd()) * 0.6;
        const bx = Math.cos(a) * r0,
          bz = Math.sin(a) * r0;
        const lean = 0.15 + brnd() * 0.85;
        const la = a + (brnd() - 0.5) * 1.4;
        const tall = 0.3 + brnd() * brnd() * 0.7;
        const wide = (0.02 + brnd() * 0.016) * broad;
        // (Its flat face turned square to its lean, a little twisted.)
        const fa = la + Math.PI / 2 + (brnd() - 0.5) * 0.8;
        const fx = Math.cos(fa),
          fz = Math.sin(fa);
        const tn = brnd();
        const base = pos.length / 3;
        [0, 0.5, 1].forEach((t, i) => {
          const cx = bx + Math.cos(la) * lean * t * t * tall;
          const cz = bz + Math.sin(la) * lean * t * t * tall;
          const cy = tall * (t - 0.3 * lean * t * t);
          const w = wide * (1 - t * 0.6);
          if (i < 2) {
            pos.push(
              cx - fx * w,
              cy,
              cz - fz * w,
              cx + fx * w,
              cy,
              cz + fz * w,
            );
            h.push(t, t);
            tone.push(tn, tn);
          } else {
            pos.push(cx, cy, cz);
            h.push(1);
            tone.push(tn);
          }
        });
        idx.push(
          base,
          base + 1,
          base + 2,
          base + 1,
          base + 3,
          base + 2,
          base + 2,
          base + 3,
          base + 4,
        );
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aH", new THREE.Float32BufferAttribute(h, 1));
      g.setAttribute("aTone", new THREE.Float32BufferAttribute(tone, 1));
      g.setIndex(idx);
      geometries.push(g);
      return g;
    };
    // 108.bt's dandelions: the yellow heads in their grass clumps
    // (grass-patches.glb), without the grass. The clump's picture is read
    // back (it comes compressed), and only the triangles drawing yellow are
    // kept: the heads, stood where they stood in the clump, its root at y 0.
    const dandelions = function* (name: string, height: number) {
      let src: THREE.Mesh | null = null;
      grassGltf.scene.getObjectByName(name)?.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !src) src = o as THREE.Mesh;
      });
      if (!src) return null;
      const from = (src as THREE.Mesh).geometry as THREE.BufferGeometry;
      const map = ((src as THREE.Mesh).material as THREE.MeshStandardMaterial)
        .map;
      if (!map) return null;
      const N = 256;
      const rt = new THREE.WebGLRenderTarget(N, N);
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          uniforms: { uMap: { value: map } },
          vertexShader:
            "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
          fragmentShader:
            "uniform sampler2D uMap; varying vec2 vUv; void main() { gl_FragColor = texture2D(uMap, vUv); }",
        }),
      );
      const px = new Uint8Array(N * N * 4);
      // (Again, if the GPU was taken away as it was read.)
      for (;;) {
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(rt);
        renderer.render(card, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
        renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
        renderer.setRenderTarget(was);
        if (!renderer.getContext().isContextLost()) break;
        yield;
      }
      yield;
      rt.dispose();
      card.geometry.dispose();
      (card.material as THREE.Material).dispose();
      const yellow = (u: number, v: number) => {
        const k =
          (Math.min(N - 1, Math.max(0, Math.floor(v * N))) * N +
            Math.min(N - 1, Math.max(0, Math.floor(u * N)))) *
          4;
        const [r, g, b, a] = [px[k], px[k + 1], px[k + 2], px[k + 3]];
        return a > 100 && r > 40 && r > b * 2 && g > r * 0.35;
      };
      const P = from.getAttribute("position"),
        U = from.getAttribute("uv");
      let lo = Infinity,
        hi = -Infinity;
      for (let i = 0; i < P.count; i++) {
        lo = Math.min(lo, P.getY(i));
        hi = Math.max(hi, P.getY(i));
      }
      const pos: number[] = [],
        uv: number[] = [];
      const ix = from.index;
      const tris = (ix ? ix.count : P.count) / 3;
      for (let t = 0; t < tris; t++) {
        if (t % 500 === 499) yield;
        const v = [0, 1, 2].map((c) => (ix ? ix.getX(t * 3 + c) : t * 3 + c));
        const cu = v.reduce((a, i) => a + U.getX(i), 0) / 3,
          cv = v.reduce((a, i) => a + U.getY(i), 0) / 3;
        if (!yellow(cu, cv) && !v.some((i) => yellow(U.getX(i), U.getY(i))))
          continue;
        for (const i of v) {
          pos.push(P.getX(i), P.getY(i) - lo, P.getZ(i));
          uv.push(U.getX(i), U.getY(i));
        }
      }
      if (!pos.length) return null;
      // A stalk under each head: its triangles gathered by where they stand
      // (a cell a fifth of the clump's height across), and from the
      // ground up to the lowest of them, two thin crossed strips.
      const stem: number[] = new Array(pos.length / 3).fill(0);
      const cell = (hi - lo) / 5;
      const heads = new Map<
        string,
        { x: number; z: number; y: number; n: number }
      >();
      for (let i = 0; i < pos.length; i += 9) {
        const x = (pos[i] + pos[i + 3] + pos[i + 6]) / 3,
          z = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3;
        const key = `${Math.round(x / cell)},${Math.round(z / cell)}`;
        const hd = heads.get(key) ?? { x: 0, z: 0, y: Infinity, n: 0 };
        hd.x += x;
        hd.z += z;
        hd.n++;
        hd.y = Math.min(hd.y, pos[i + 1], pos[i + 4], pos[i + 7]);
        heads.set(key, hd);
      }
      const sw = (hi - lo) * 0.004;
      heads.forEach((hd) => {
        const x = hd.x / hd.n,
          z = hd.z / hd.n,
          y = hd.y + sw;
        for (const [dx, dz] of [
          [sw, 0],
          [0, sw],
        ]) {
          pos.push(
            x - dx,
            0,
            z - dz,
            x + dx,
            0,
            z + dz,
            x + dx * 0.6,
            y,
            z + dz * 0.6,
          );
          pos.push(
            x - dx,
            0,
            z - dz,
            x + dx * 0.6,
            y,
            z + dz * 0.6,
            x - dx * 0.6,
            y,
            z - dz * 0.6,
          );
          for (let k = 0; k < 6; k++) {
            uv.push(0, 0);
            stem.push(1);
          }
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute("aStem", new THREE.Float32BufferAttribute(stem, 1));
      geometries.push(geo);
      return { geo, map, top: hi - lo, scale: height / (hi - lo) };
    };
    // Round the one the camera comes to, thickest there and through the
    // gathering behind, thinning out; not under anyone sitting, nor on the
    // river's stone.
    const sitting = seats.filter((st) => st.group === hero);
    const R = 4.5;
    const free = (x: number, z: number, clear: number) =>
      z > stoneWest(x) + 1.5 &&
      sitting.every(
        (st) => Math.abs(st.x - x) > clear || Math.abs(st.z - z) > clear,
      );
    const place = function* (n: number, clear: number, rnd = brnd) {
      const out: [number, number][] = [];
      for (let tries = 0; out.length < n && tries < n * 4; tries++) {
        if (tries % 200 === 199) yield;
        const r = R * Math.pow(rnd(), 0.75);
        const a = rnd() * Math.PI * 2;
        const x = one.x + Math.cos(a) * r,
          z = one.z + Math.sin(a) * r * 1.3 + 1.2;
        if (free(x, z, clear)) out.push([x, z]);
      }
      return out;
    };
    const fade = new THREE.Vector2(small ? 2.5 : 3, small ? 4 : 5);
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3();
    const sc = new THREE.Vector3();
    /* Each kind stood in patches, one mesh to a patch, each with its own
       bounds: the camera's view takes in only some of them (the carpet lies
       all round the close shot's eye, half of it behind), and those outside
       it are not drawn at all. As one mesh, all of it was, always. (So 108.bt
       draws its grass cards, in culled chunks.) Three by three over each
       stand's spread: smaller, the site's broad tussocks came to thousands
       of meshes, and the drawing of each cost more than culling saved. */
    const CHUNKS = 3;
    // (Shared corners: drawn from a list of separate triangles, every corner
    // was worked out once for each triangle it belongs to.)
    const indexed = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    const stand = function* (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      spots: [number, number][],
      size: (x: number, z: number) => number,
      rnd = brnd,
    ) {
      if (!indexed.has(geo)) {
        const g = geo.index ? geo : mergeVertices(geo);
        if (g !== geo) geometries.push(g);
        indexed.set(geo, g);
      }
      const shape = indexed.get(geo)!;
      // (Every spot placed first, in order, so the dice fall as they did.)
      const placed: THREE.Matrix4[] = [];
      for (const [x, z] of spots) {
        if (placed.length % 200 === 199) yield;
        const s = size(x, z);
        at.set(x, groundAt(x, z) - bankSink(x, z) - 0.002, z);
        q.setFromAxisAngle(yAxis, rnd() * Math.PI * 2);
        sc.set(s, s * (0.8 + 0.4 * rnd()), s);
        placed.push(m4.compose(at, q, sc).clone());
      }
      yield;
      const patches = new Map<string, number[]>();
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of spots) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const cw = (x1 - x0) / CHUNKS + 1e-6, cd = (z1 - z0) / CHUNKS + 1e-6;
      spots.forEach(([x, z], k) => {
        const key = `${Math.min(CHUNKS - 1, Math.floor((x - x0) / cw))},${Math.min(CHUNKS - 1, Math.floor((z - z0) / cd))}`;
        const list = patches.get(key);
        if (list) list.push(k);
        else patches.set(key, [k]);
      });
      const fadeAt = (mat as THREE.ShaderMaterial).uniforms?.uFade?.value as THREE.Vector2 | undefined;
      for (const list of patches.values()) {
        yield;
        const mesh = new THREE.InstancedMesh(shape, mat, list.length);
        list.forEach((k, n) => mesh.setMatrixAt(n, placed[k]));
        mesh.computeBoundingSphere();
        // (A little over, for the breeze's sway and the pointer's push.)
        mesh.boundingSphere!.radius += 0.5;
        scene.add(mesh);
        // (Its middle and spread; drawn while the camera is within its spread
        // and the distance it sinks by.)
        if (fadeAt) {
          const c = new THREE.Vector3();
          for (const k of list) {
            c.x += spots[k][0] / list.length;
            c.z += spots[k][1] / list.length;
          }
          let r = 0;
          for (const k of list) r = Math.max(r, Math.hypot(spots[k][0] - c.x, spots[k][1] - c.z));
          c.y = groundAt(c.x, c.z);
          nearOnly.push({ mesh, c, reach: r + fadeAt.y + 2 });
        }
      }
    };
    // (The ground under it, seen from a little over it, as the close shot
    // sees it.)
    const closeGround = groundSnap(
      one.x - 6.5,
      one.z - 5.3,
      one.x + 6.5,
      one.z + 7.7,
      1.5,
      8,
    );
    // The close grass: blades made here (BLADE_*), thick with fine blades,
    // so it reads as turf.
    const bladeMat = draws.blade;
    bladeMat.setValues({
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        ...night,
        uTime: shared.uTime,
        uWind: windU,
        ...pushU,
        uSway: { value: 0.009 },
        uFade: { value: fade },
        uRootTip: { value: new THREE.Vector4(0.85, 1.55, 0.85, 1.55) },
        uRootFar: { value: new THREE.Vector2(10, 20) },
        ...closeGround,
      },
    });
    materials.push(bladeMat);
    // (Several tufts, so no two neighbours are the same shape.)
    const TUFTS = 4;
    const before = bseed;
    const tufts = Array.from({ length: TUFTS }, () =>
      tuft(small ? 11 : 16, 0.7),
    );
    // In patches, as turf grows: thick, longer clumps, and between them
    // thinner, shorter, trodden stretches (a lumpy field, under a metre).
    const lush = (x: number, z: number) =>
      THREE.MathUtils.smoothstep(
        0.5 +
          0.28 * Math.sin(x * 3.1 + Math.sin(z * 2.3) * 1.7) +
          0.22 * Math.sin(z * 4.7 - x * 1.9 + 1.3) * Math.sin(x * 6.3 + 0.7),
        0.25,
        0.8,
      );
    const spots = (yield* place(small ? 14000 : 42000, 0.07)).filter(
      ([x, z]) => brnd() < 0.3 + 0.7 * lush(x, z),
    );
    for (const [t, g] of tufts.entries())
      yield* stand(
        g,
        bladeMat,
        spots.filter((_, k) => k % TUFTS === t),
        (x, z) => (0.024 + brnd() * 0.014) * (0.7 + 0.6 * lush(x, z)),
      );
    // (The flowers' dice as they were before the turf grew thick and in
    // patches, so they stand where they stood: as many throws as the even
    // lawn took, nine to each of its tufts' blades and three to each spot.)
    bseed = before;
    for (let k = TUFTS * (small ? 7 : 10) * 9; k > 0; k--) brnd();
    for (let k = (yield* place(small ? 10000 : 30000, 0.07)).length * 3; k > 0; k--)
      brnd();
    // The dandelions, in drifts, as 108.bt's: thickest before the camera,
    // which comes to rest just in front of the one it comes to, looking past
    // them. (Each a whole clump's worth, a few heads together.)
    const drift = (x: number, z: number) =>
      0.5 +
      0.3 * Math.sin(x * 1.7 + Math.sin(z * 1.3) * 1.5) +
      0.2 * Math.sin(z * 2.9 - x * 0.8);
    const blooms: [number, number][] = [];
    const eye = { x: one.x + 0.25, z: one.z - 0.45 };
    /* The dandelions round the one the camera comes to: an even carpet all
       round, as thick a few units off as at the camera's feet, thinning
       softly to none by seven and a half, wider than the close shot sees, so
       no edge of it stands in the frame. (Heaped in a wedge before the
       camera, then evened out over a wider wedge, they stood from a step
       back as one dense patch, then were too thin to see: a unit is some
       eighteen metres, and the close shot looks at a few square units.)
       (Their own dice; the old ones still thrown, so all after stand where
       they stood.) */
    for (let k = (small ? 900 : 2800) * 3; k > 0; k--) brnd();
    let rseed = 6151;
    const rrnd = () => {
      rseed = (rseed * 16807) % 2147483647;
      return (rseed - 1) / 2147483646;
    };
    // (Fewer on a phone: each is some 580 triangles.)
    for (let n = small ? 12000 : 60000; n > 0; n--) {
      if (n % 200 === 0) yield;
      const d = 7.5 * Math.sqrt(rrnd());
      const a = rrnd() * Math.PI * 2;
      const x = eye.x + Math.cos(a) * d,
        z = eye.z + Math.sin(a) * d;
      // (A little uneven over it, never bare: no patches within the carpet.)
      const keep =
        (1 - THREE.MathUtils.smoothstep(d, 3.5, 7.5)) *
        (0.65 + 0.35 * drift(x, z));
      if (rrnd() < keep && free(x, z, 0.08)) blooms.push([x, z]);
    }
    // (At the heights the clumps stood at on 108.bt's meadow.)
    const KINDS = [
      yield* dandelions("grass_near", 0.022),
      yield* dandelions("grass2_near", 0.032),
    ];
    // (Sinking into the grass from ten units off, past the carpet's edge.)
    const sets: [[number, number][], THREE.Vector2, () => number][] = [
      [blooms, new THREE.Vector2(10, 14), rrnd],
    ];
    for (const [spots, fadeAt, dice] of sets)
      for (const [i, f] of KINDS.entries()) {
        if (!f) continue;
        const mat = draws.flowers[i];
        mat.setValues({
          vertexShader: FLOWER_VERT,
          fragmentShader: FLOWER_FRAG,
          side: THREE.DoubleSide,
          uniforms: {
            ...night,
            ...crowdMap,
            uDay: dayU,
            uTime: shared.uTime,
            uWind: windU,
            ...pushU,
            uMap: { value: f.map },
            uTop: { value: f.top },
            uSway: { value: 0.007 },
            uFade: { value: fadeAt },
            uGain: { value: 0.8 },
            uCut: { value: 0.5 },
            uTint: { value: new THREE.Color(0.8, 0.92, 1.0) },
          },
        });
        materials.push(mat);
        yield* stand(
          f.geo,
          mat,
          spots.filter((_, j) => j % KINDS.length === i),
          () => f.scale * (0.7 + 0.6 * dice()),
          dice,
        );
      }

    /* Round CHORTEN's site, where the lights come down and the 108 stand at
       dawn. The camera is higher there, ten metres and more, so the grass
       is the meadow's coarser tussocks and the dandelions' drifts, which
       read from that far; none on a foundation, nor on the river's stone. */
    // (The stone read from river.webp itself, its gravel and water (TERRAIN_FRAG's
    // uRiverBox): rows from z -180 at the top, half a unit to a pixel.)
    const RW = 2020,
      RH = 510;
    yield;
    const rcv = document.createElement("canvas");
    rcv.width = RW;
    rcv.height = RH;
    const rcx = rcv.getContext("2d", { willReadFrequently: true })!;
    rcx.drawImage(riverTex.image as CanvasImageSource, 0, 0, RW, RH);
    const rpx = rcx.getImageData(0, 0, RW, RH).data;
    yield;
    const onStone = (x: number, z: number) => {
      const i = Math.floor(((x + 130) / 1010) * RW),
        j = Math.floor(((z + 180) / 255) * RH);
      if (i < 0 || i >= RW || j < 0 || j >= RH) return false;
      const k = (j * RW + i) * 4;
      if (rpx[k] + rpx[k + 1] > 60) return true;
      // (Or where the bank's cut has begun to lower the ground, a little way
      // out into the grass, past a tenth of a unit, at the lip: there the tussocks
      // would stand in the air.)
      const bi = Math.floor(((x + 130) / 1010) * bankPx.width),
        bj = Math.floor(((z + 180) / 255) * bankPx.height);
      const bk = (bj * bankPx.width + bi) * 4;
      return bankPx.data[bk] >= 1;
    };
    const siteFree = (x: number, z: number) =>
      !onStone(x, z) &&
      !onStone(x, z + 1.2) &&
      SITES.every(
        ([fx, , fz]) => Math.abs(x - fx) > 1.55 || Math.abs(z - fz) > 1.55,
      );
    const along = allFeet[Math.min(allFeet.length - 1, CHORTEN_SITE + 10)]
      .clone()
      .sub(foot)
      .setY(0)
      .normalize();
    const across = new THREE.Vector3(along.z, 0, -along.x);
    // (From BACK upstream of the site to reach down the row; out across the
    // meadow on the land side, and to the river's stone on the other.)
    const BACK = 40;
    // (The grass right up to the foundations' stone and round their lamps;
    // and over the bank's lip, thinning out down its first fall, fewer and
    // fewer tufts on the sand (by a hash of the spot, so the dice stay as
    // they were), as the painted turf does (TERRAIN_FRAG's edgeT).)
    const grassFree = (x: number, z: number) => {
      const sk = bankSink(x, z);
      if (sk > 0.22) return false;
      if (sk > 0.01) {
        const h = Math.abs(Math.sin(x * 127.1 + z * 311.7) * 43758.5453) % 1;
        if (h < THREE.MathUtils.smoothstep(sk, 0.01, 0.22) * 1.05) return false;
      }
      for (let i = 0; i < feet.length; i++) {
        const dx = x - feet[i].x,
          dz = z - feet[i].z;
        if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue;
        const c = Math.cos(yaw[i]),
          sn = Math.sin(yaw[i]);
        if (
          Math.abs(c * dx - sn * dz) < footHalf + 0.03 &&
          Math.abs(sn * dx + c * dz) < footHalf + 0.03
        )
          return false;
        return fixtures.every(
          ({ at }) => Math.hypot(at.x - x, at.z - z) > 0.07,
        );
      }
      return true;
    };
    const sitePlace = function* (
      n: number,
      reach: number,
      wide: number,
      rnd = brnd,
      free = siteFree,
    ) {
      const out: [number, number][] = [];
      for (let tries = 0; out.length < n && tries < n * 3; tries++) {
        if (tries % 200 === 199) yield;
        const s = -BACK + (reach + BACK) * rnd(),
          t = -wide * 1.8 + wide * 5 * rnd();
        const x = foot.x + along.x * s + across.x * t,
          z = foot.z + along.z * s + across.z * t;
        // (Thinning out toward its edges, so it ends in no line; the river's
        // side ends at the stone.)
        const edge =
          THREE.MathUtils.smoothstep(wide * 3.2 - t, 0, wide * 1.2) *
          THREE.MathUtils.smoothstep(reach - s, 0, reach * 0.3) *
          THREE.MathUtils.smoothstep(s + BACK, 0, 10);
        if (rnd() < edge && free(x, z)) out.push([x, z]);
      }
      return out;
    };
    const endX = foot.x - along.x * 7.5 - across.x * 3.6,
      endZ = foot.z - along.z * 7.5 - across.z * 3.6;
    // The grass there: tussocks of broad blades (from that far a fine one is
    // under a pixel), grown out of the ground in its colour, as the close
    // shot's are, from a picture of the site's ground taken from about the
    // camera's height there; on their own dice.
    {
      const corners = [-BACK, 34].flatMap((sAt) =>
        [-21.6, 38.4].map((tAt) => [
          foot.x + along.x * sAt + across.x * tAt,
          foot.z + along.z * sAt + across.z * tAt,
        ]),
      );
      const xs = corners.map(([x]) => x),
        zs = corners.map(([, z]) => z);
      const siteGround = groundSnap(
        Math.min(...xs),
        Math.min(...zs),
        Math.max(...xs),
        Math.max(...zs),
        15,
        40,
      );
      let tseed = 2207;
      const trnd = () => {
        tseed = (tseed * 16807) % 2147483647;
        return (tseed - 1) / 2147483646;
      };
      const tussockMat = draws.tussock;
      tussockMat.setValues({
        vertexShader: BLADE_VERT,
        fragmentShader: BLADE_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          ...night,
          uTime: shared.uTime,
          uWind: windU,
          ...pushU,
          uSway: { value: 0.028 },
          uFade: { value: new THREE.Vector2(35, 55) },
          uRootTip: { value: new THREE.Vector4(0.88, 1.45, 0.7, 2.0) },
          uRootFar: { value: new THREE.Vector2(8, 30) },
          ...siteGround,
        },
      });
      materials.push(tussockMat);
      const keep = bseed;
      bseed = 7741;
      const tussocks = Array.from({ length: TUFTS }, () =>
        tuft(small ? 8 : 12, 2.2),
      );
      bseed = keep;
      const tSpots = yield* sitePlace(small ? 10000 : 30000, 34, 12, trnd, grassFree);
      for (const [t, g] of tussocks.entries())
        yield* stand(
          g,
          tussockMat,
          tSpots.filter((_, k) => k % TUFTS === t),
          () => 0.08 + trnd() * 0.06,
          trnd,
        );
      // Thick where the camera looks down on them: round the site, where the
      // lights come down, and before the end's eye down the row (endX, endZ),
      // thinning with distance from them; an unmown meadow, taller.
      const lush: [number, number][] = [];
      for (
        let tries = 0;
        lush.length < (small ? 12000 : 40000) && tries < 400000;
        tries++
      ) {
        if (tries % 200 === 199) yield;
        const [cx, cz] =
          trnd() < 0.5
            ? [foot.x, foot.z]
            : [endX + along.x * 14, endZ + along.z * 14];
        const r = 22 * Math.pow(trnd(), 0.7),
          a = trnd() * Math.PI * 2;
        const x = cx + Math.cos(a) * r,
          z = cz + Math.sin(a) * r;
        if (grassFree(x, z)) lush.push([x, z]);
      }
      bseed = 9931;
      const tall = Array.from({ length: TUFTS }, () => tuft(8, 2.2));
      bseed = keep;
      for (const [t, g] of tall.entries())
        yield* stand(
          g,
          tussockMat,
          lush.filter((_, k) => k % TUFTS === t),
          () => 0.11 + trnd() * 0.08,
          trnd,
        );
    }
    // (The dandelions' dice as they were when the site's tussocks drew on
    // them: their spots first, then nine to each of their tufts' blades and
    // three to each spot.)
    const was = (yield* sitePlace(small ? 6000 : 16000, 34, 12)).length;
    for (let k = TUFTS * (small ? 8 : 12) * 9 + was * 3; k > 0; k--) brnd();
    // The dandelions there: from that far a head is a pixel or two, so
    // each is drawn as a dot of its yellow (SPECK_*), in clusters, gathered
    // in broad drifts with bare meadow between, as they grow.
    const specks: number[] = [];
    const shade: number[] = [];
    const drifts = (yield* sitePlace(small ? 4500 : 12000, 130, 14))
      // (Fewer far off down the row from where the camera stands at the end,
      // endEye: 7.5 back along the row from CHORTEN, 3.6 out toward the water.)
      .filter(([x, z]) => {
        // (And fewer up the slope, far out from the row on the land side.)
        const out = (x - foot.x) * across.x + (z - foot.z) * across.z;
        // (The end looks down the row: far, there, is downstream.)
        const far = THREE.MathUtils.smoothstep(
          (x - endX) * along.x + (z - endZ) * along.z,
          14,
          55,
        );
        const inDrift = THREE.MathUtils.smoothstep(
          drift(x * 0.35, z * 0.35),
          0.52,
          0.78,
        );
        return (
          brnd() <
          (0.04 + 0.96 * inDrift) *
            (1 - 0.7 * far) *
            (1 - 0.65 * THREE.MathUtils.smoothstep(out, 12, 35))
        );
      });
    for (const [n, [cx, cz]] of drifts.entries()) {
      if (n % 100 === 99) yield;
      for (let i = 2 + Math.floor(brnd() * 5); i > 0; i--) {
        const x = cx + (brnd() - 0.5) * 0.6,
          z = cz + (brnd() - 0.5) * 0.6;
        if (!siteFree(x, z)) continue;
        // (Held up on their stalks over the tussocks, as dandelions are.)
        specks.push(x, groundAt(x, z) + 0.12 + brnd() * 0.05, z);
        shade.push(brnd());
      }
    }
    const speckGeo = new THREE.BufferGeometry();
    speckGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(specks, 3),
    );
    speckGeo.setAttribute("aSeed", new THREE.Float32BufferAttribute(shade, 1));
    geometries.push(speckGeo);
    const speckMat = draws.speck;
    speckMat.setValues({
      vertexShader: SPECK_VERT,
      fragmentShader: SPECK_FRAG,
      transparent: true,
      uniforms: {
        ...night,
        uDay: dayU,
        uScale: shared.uScale,
        uFade: { value: new THREE.Vector2(70, 110) },
        uSolo: solo.uSolo,
      },
    });
    materials.push(speckMat);
    const speckPts = draws.specks;
    speckPts.geometry.dispose();
    speckPts.geometry = speckGeo;
    speckPts.material = speckMat;
    speckPts.frustumCulled = false;
    scene.add(speckPts);
  }
  /* Coming in (core/stream.ts), k 0..1: the distance each kind sinks into the ground by
     (uFade) drawn out from the eye to its own, so it grows up from the reader's feet
     outward. (By uFade, as a word more in the shaders made the GPU round a blade's height
     another way, and where two blades meet the other one showed.) */
  const sinks = [draws.blade, ...draws.flowers, draws.tussock, draws.speck].flatMap((m) => {
    const at = m.uniforms.uFade?.value as THREE.Vector2 | undefined;
    return at ? [[at, at.clone()] as const] : [];
  });
  return (k) => {
    for (const [at, full] of new Map(sinks)) at.copy(full).multiplyScalar(Math.max(k, 1e-3));
  };
}

export function buildTreeShade({
  plantAt,
  plantSize,
  plantKind,
  noonSun,
  nightLight,
  scene,
  geometries,
  materials,
}: {
  plantAt: Float32Array | null;
  plantSize: THREE.InstancedBufferAttribute | null;
  plantKind: Float32Array | null;
  noonSun: THREE.Vector3;
  nightLight: THREE.Vector3;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* The trees' and bushes' shadows by day: each a soft, tapering shape on
     the ground cast away from the noon sun (noonSun), as long as its height
     and the sun's low angle make it, laid over the ground's own slope (its
     corners set on the land) so it neither floats nor sinks on a hillside.
     (The trees are pictures turned to the eye, and cast none of their own;
     at noon they stood on the meadow unanchored.) Made once; two triangles
     each; faded in with the day. Those cleared from among the gatherings
     (size 0) cast none. */
  const treeShadowMat = new THREE.ShaderMaterial({
    vertexShader: "attribute vec2 aUv; attribute float aW; varying vec2 vUv; varying float vW; void main() { vUv = aUv; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform float uAmt;
      varying vec2 vUv;
      varying float vW;
      void main() {
        // (Across: -1..1; along: 0 at the foot, 1 at the crown's far end.)
        float along = vUv.y;
        // The crown's shadow, rounder and darker toward the far end, the
        // trunk's a thin line from the foot.
        float crown = 1.0 - smoothstep(0.55, 1.0, length(vec2(vUv.x, (along - 0.62) / 0.42)));
        float trunk = (1.0 - smoothstep(0.06, 0.14, abs(vUv.x))) * smoothstep(0.0, 0.05, along) * (1.0 - smoothstep(0.3, 0.45, along));
        float a = max(crown, trunk * 0.7) * uAmt * vW;
        if (a < 0.004) discard;
        gl_FragColor = vec4(0.0, 0.02, 0.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uAmt: { value: 0 } },
  });
  materials.push(treeShadowMat);
  // (By night as well, fainter and softer, cast from the moonlight the
  // land is shaded by (nightLight), so they agree with the hills' own shade.)
  const treeNightMat = treeShadowMat.clone();
  materials.push(treeNightMat);
  const buildTreeShadows = (light: THREE.Vector3, mat: THREE.ShaderMaterial) => {
    if (!plantAt || !plantSize || !plantKind) return null;
    const aspect = [1.044, 0.81, 1.062, 0.64];
    const sun = light.clone();
    const dir = new THREE.Vector2(-sun.x, -sun.z).normalize();
    const side = new THREE.Vector2(-dir.y, dir.x);
    const slope = sun.y / Math.hypot(sun.x, sun.z); // rise over run
    const pos: number[] = [], uv: number[] = [], w: number[] = [], idx: number[] = [];
    const sizes = plantSize.array as Float32Array;
    for (let i = 0, n = 0; i < sizes.length; i++) {
      const sz = sizes[i];
      if (sz <= 0) continue;
      const x = plantAt[i * 3], z = plantAt[i * 3 + 2];
      const h = sz * aspect[Math.round(plantKind[i])] ;
      const len = Math.min(h / slope, h * 2.6);
      const half = sz * 0.42;
      // (In short lengths, each set on the land, so over a rounded hill it
      // bends with the ground: one flat piece cut straight across it.)
      const SEG = 6;
      const b = n * (SEG + 1) * 2;
      for (let k = 0; k <= SEG; k++) {
        const v = k / SEG;
        const wAt = half * (0.35 + 0.65 * Math.min(1, v / 0.6));
        for (const sgn of [-1, 1]) {
          const cx = x + side.x * sgn * wAt + dir.x * len * v,
            cz = z + side.y * sgn * wAt + dir.y * len * v;
          pos.push(cx, groundAt(cx, cz) + 0.006, cz);
          uv.push(sgn, v);
          w.push(Math.round(plantKind[i]) === 3 ? 0.6 : 1);
        }
        if (k < SEG) {
          const a = b + k * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      n++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aUv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("aW", new THREE.Float32BufferAttribute(w, 1));
    geo.setIndex(idx);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  };
  /* And where each meets the ground, by day and night alike, a small soft
     dark ring round its foot: the earth under a tree's spread, out of the
     sky's light. (The long shadows above fall away from it; without this
     the foot still stood on a lit hill.) */
  const contactMat = new THREE.ShaderMaterial({
    vertexShader: "attribute float aR; varying float vR; void main() { vR = aR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uAmt; varying float vR; void main() { float a = (1.0 - smoothstep(0.1, 1.0, vR)) * uAmt; if (a < 0.004) discard; gl_FragColor = vec4(0.0, 0.02, 0.0, a); }",
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uAmt: { value: 0 } },
  });
  materials.push(contactMat);
  const treeContact = (() => {
    if (!plantAt || !plantSize || !plantKind) return null;
    const pos: number[] = [], rr: number[] = [], idx: number[] = [];
    const sizes = plantSize.array as Float32Array;
    const RIM = 10;
    for (let i = 0, n = 0; i < sizes.length; i++) {
      const sz = sizes[i];
      if (sz <= 0) continue;
      const x = plantAt[i * 3], z = plantAt[i * 3 + 2];
      const rad = sz * (Math.round(plantKind[i]) === 3 ? 0.55 : 0.5);
      const b = n * (RIM + 1);
      pos.push(x, groundAt(x, z) + 0.006, z);
      rr.push(0);
      for (let k = 0; k < RIM; k++) {
        const a = (k / RIM) * Math.PI * 2;
        const cx = x + Math.cos(a) * rad, cz = z + Math.sin(a) * rad;
        pos.push(cx, groundAt(cx, cz) + 0.006, cz);
        rr.push(1);
        idx.push(b, b + 1 + k, b + 1 + ((k + 1) % RIM));
      }
      n++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aR", new THREE.Float32BufferAttribute(rr, 1));
    geo.setIndex(idx);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, contactMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  })();
  const treeShadows = buildTreeShadows(noonSun, treeShadowMat);
  const treeNightShadows = buildTreeShadows(nightLight, treeNightMat);
  return { treeShadowMat, treeShadows, treeNightMat, treeNightShadows, contactMat, treeContact };
}
