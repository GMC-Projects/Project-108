/* The land: its textures, the bank maps read back, and the valley model's material
   (TERRAIN_*, river included). Moved verbatim from chortenScene.ts. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TERRAIN_VERT, TERRAIN_FRAG } from "../shaders/terrain";
import { refineBanks } from "./river";
import type { ChShadow, CrowdMap, Night, RipU, Shared, U } from "./types";

export function buildTerrain({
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
}: {
  gltf: GLTF;
  renderer: THREE.WebGLRenderer;
  small: boolean;
  detailTex: THREE.Texture;
  grain0: THREE.Texture;
  grain1: THREE.Texture;
  nor0: THREE.Texture;
  nor1: THREE.Texture;
  nor2: THREE.Texture;
  gravelCol: THREE.Texture;
  bankGrain: THREE.Texture;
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
  const textures = [
    detailTex,
    grain0,
    grain1,
    nor0,
    nor1,
    nor2,
    gravelCol,
    bankGrain,
    waterNor,
  ];
  for (const t of textures) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace; // written straight out, as their own sRGB
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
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
        uNor0: { value: nor0 },
        uNor1: { value: nor1 },
        uNor2: { value: nor2 },
        uGravelCol: { value: gravelCol },
        uBankGrain: { value: bankGrain },
        uWaterNor: { value: waterNor },
        ...ripU,
        uDetail: { value: detailTex },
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
  return { textures, bankPx, bankSink };
}
