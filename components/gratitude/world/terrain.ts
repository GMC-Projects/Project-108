/* The land: its textures, the bank maps read back, and the valley model's material
   (TERRAIN_*, river included). Moved verbatim from chortenScene.ts. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TERRAIN_VERT, TERRAIN_FRAG } from "../shaders/terrain";
import { refineBanks } from "./river";
import type { ChShadow, CrowdMap, Night, RipU, Shared, U } from "./types";

/* Four of the ground's maps come after the opening (core/waves.ts), and change nothing that
   shows in it: till each is in, one pixel of its own mean (sRGB as stored, 0..255:
   scripts/gratitude-check/load/critical.mjs prints them), which is what it is seen as from
   far off. If one never comes, the ground is only plainer close by. */
const FLAT = {
  uNor0: [132, 132, 127, 124],
  uNor1: [121, 122, 129, 127],
  uBankGrain: [125, 125, 124, 63],
  uDetail: [127, 127, 127, 255],
} as const;
export type FineMap = keyof typeof FLAT;

export function buildTerrain({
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
}: {
  gltf: GLTF;
  renderer: THREE.WebGLRenderer;
  small: boolean;
  grain0: THREE.Texture;
  grain1: THREE.Texture;
  nor2: THREE.Texture;
  gravelCol: THREE.Texture;
  waterNor: THREE.Texture;
  groundShade: THREE.Texture;
  plantCover: THREE.Texture;
  riverTex: THREE.Texture;
  bankTex: THREE.Texture;
  bankShadeTex: THREE.Texture;
  night: Night;
  ripU: RipU;
  moonDir: THREE.Vector3;
  chShadowU: ChShadow;
  crowdMap: CrowdMap;
  dayU: U<number>;
  shared: Shared;
  windU: U<number>;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── The valley model: the terrain, painted in the shader ── */
  const textures: THREE.Texture[] = [
    grain0,
    grain1,
    nor2,
    gravelCol,
    waterNor,
  ];
  const tiling = (t: THREE.Texture) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace; // written straight out, as their own sRGB
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  };
  textures.forEach(tiling);
  const fineMaps = Object.fromEntries(
    Object.entries(FLAT).map(([k, mean]) => {
      const t = new THREE.DataTexture(new Uint8Array(mean), 1, 1, THREE.RGBAFormat);
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      return [k, { value: t as THREE.Texture }];
    }),
  ) as { [k in FineMap]: U<THREE.Texture> };
  for (const k in fineMaps) textures.push(fineMaps[k as FineMap].value);
  /* The real maps, once in: from their smallest mipmap, the same one pixel, to the whole of
     them (the GPU's own least level of detail, TEXTURE_MIN_LOD), so the grain comes up out
     of the flat with no step. */
  const refine = (maps: [FineMap, THREE.Texture][], redraw: () => void) => {
    for (const [, t] of maps) {
      tiling(t);
      textures.push(t);
    }
    const least = (t: THREE.Texture, level: number) => {
      const gl = renderer.getContext();
      const id = (renderer.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
      if (!id) return; // (not on the GPU, a context having gone: it goes up again whole)
      renderer.state.bindTexture(gl.TEXTURE_2D, id);
      gl.texParameterf(gl.TEXTURE_2D, (gl as WebGL2RenderingContext).TEXTURE_MIN_LOD, level);
      renderer.state.unbindTexture();
    };
    return {
      textures: maps.map(([, t]) => t),
      add() {
        for (const [k, t] of maps) {
          const flat = fineMaps[k].value;
          fineMaps[k].value = t;
          textures.splice(textures.indexOf(flat), 1);
          flat.dispose();
        }
      },
      fade(k: number) {
        for (const [, t] of maps) least(t, k < 1 ? 10 * (1 - k) : -1000);
        // (The grass's pictures of the ground, taken again with it whole.)
        if (k === 1) redraw();
      },
    };
  };
  /* The plants' cover packed into the land's shade map's blue (it uses only
     red and green; both lie over the same box), freeing one of the land
     shader's sixteen textures for the pointer's ripples: past sixteen, one
     goes unbound and the GPU warns every frame. */
  const shadeCover = (() => {
    const si = groundShade.image as HTMLImageElement;
    const ci = plantCover.image as HTMLImageElement;
    const cv = document.createElement("canvas");
    cv.width = si.width;
    cv.height = si.height;
    const cx = cv.getContext("2d", { willReadFrequently: true })!;
    cx.drawImage(ci, 0, 0, si.width, si.height);
    const cover = cx.getImageData(0, 0, si.width, si.height).data;
    cx.clearRect(0, 0, si.width, si.height);
    cx.drawImage(si, 0, 0);
    const out = cx.getImageData(0, 0, si.width, si.height);
    for (let i = 0; i < out.data.length; i += 4) {
      out.data[i + 2] = cover[i];
      out.data[i + 3] = 255;
    }
    cx.putImageData(out, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    groundShade.dispose();
    plantCover.dispose();
    return t;
  })();
  for (const t of [shadeCover, riverTex, bankTex, bankShadeTex]) {
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures.push(t);
  }
  // The banks' map read back (bake_bank.py), for the mesh made finer along
  // them and to keep the grass off ground the cut lowers.
  const bankPx = (() => {
    const bc = document.createElement("canvas");
    const bimg = bankTex.image as HTMLImageElement;
    bc.width = bimg.width;
    bc.height = bimg.height;
    const bx = bc.getContext("2d", { willReadFrequently: true })!;
    bx.drawImage(bimg, 0, 0);
    return bx.getImageData(0, 0, bc.width, bc.height);
  })();
  // ...and the bank's baked shape (bake_bank_shade.py, its red), so what
  // stands on the bank stands on it, not on the level ground above it.
  const shadePx = (() => {
    const bc = document.createElement("canvas");
    const bimg = bankShadeTex.image as HTMLImageElement;
    bc.width = bimg.width;
    bc.height = bimg.height;
    const bx = bc.getContext("2d", { willReadFrequently: true })!;
    bx.drawImage(bimg, 0, 0);
    return bx.getImageData(0, 0, bc.width, bc.height);
  })();
  /** How far the bank has fallen below the meadow at (x, z), units. */
  const bankSink = (x: number, z: number) => {
    const i = Math.floor(((x + 130) / 1010) * shadePx.width),
      j = Math.floor(((z + 180) / 255) * shadePx.height);
    if (i < 0 || i >= shadePx.width || j < 0 || j >= shadePx.height) return 0;
    return (shadePx.data[(j * shadePx.width + i) * 4] / 255) * 2;
  };
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let g = mesh.geometry as THREE.BufferGeometry;
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    // (Finer along the banks: a quarter of a unit, half on a phone, so the
    // cut stands as steep as it is baked.)
    const fine = refineBanks(g, bankPx, small ? 4 : 8);
    g.dispose();
    g = mesh.geometry = fine;
    geometries.push(g);
    (mesh.material as THREE.Material).dispose();
    mesh.material = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERT,
      fragmentShader: TERRAIN_FRAG,
      uniforms: {
        ...night,
        uGrain0: { value: grain0 },
        uGrain1: { value: grain1 },
        ...fineMaps,
        uNor2: { value: nor2 },
        uGravelCol: { value: gravelCol },
        uWaterNor: { value: waterNor },
        ...ripU,
        uGroundShade: { value: shadeCover },
        uRiver: { value: riverTex },
        uBank: { value: bankTex },
        uBankShade: { value: bankShadeTex },
        // (scripts/valley/bake_river.py's RIVER: x0, z0, x1, z1.)
        uRiverBox: { value: new THREE.Vector4(-130, -180, 880, 75) },
        uMoonSky: { value: moonDir },
        uRiverOn: { value: 1 },
        // The area the bake covers, x0, z0, x1, z1 (public/gratitude/ground-bake.json).
        uBakeBox: { value: new THREE.Vector4(-692, -569, 878, 553) },
        ...chShadowU,
        ...crowdMap,
        uDay: dayU,
        uTime: shared.uTime,
        uWind: windU,
      },
    });
    materials.push(mesh.material as THREE.Material);
  });
  scene.add(gltf.scene);
  return { textures, bankPx, bankSink, refine };
}
