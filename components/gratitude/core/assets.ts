/* What the scene fetches. The critical set, which the first frame waits for and nothing
   else (step 5a-2): what the opening's picture is made of, the valley, the ground's and
   plants' maps and plants.bin (loadValley), then, once the renderer exists, the ranges
   and the sites' fixtures (loadOpeningModels; KTX2, so they need it). Everything later
   comes after that frame, by the table in core/waves.ts, through loadFiles.
   All come through one set of decoders (createLoaders), as 108bt-web's loader.js:
   each wave had its own Draco loader, which started its own workers and compiled
   the decoder again. */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** The page's one Draco loader and one KTX2 loader, made once a visit and shared by
    every file. Their workers are let go by dispose(), when the page is left (or the
    loading fails), not as each wave ends: the streamed waves use them too.
    Two workers each, as 108bt-web's: three's own four each held twice the memory.
    The KTX2 loader can read nothing until it knows the GPU (setRenderer). */
export function createLoaders(valleyUrl: string) {
  const dir = valleyUrl.replace(/valley\.glb$/, "");
  const draco = new DRACOLoader().setDecoderPath(`${dir}draco/`).setWorkerLimit(2);
  const ktx2 = new KTX2Loader().setTranscoderPath(`${dir}basis/`).setWorkerLimit(2);
  return {
    /** A glTF loader on the shared decoders (the KTX2 one once setRenderer has run). */
    gltf(withKtx2 = false) {
      const l = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
      return withKtx2 ? l.setKTX2Loader(ktx2) : l;
    },
    setRenderer(renderer: THREE.WebGLRenderer) {
      ktx2.detectSupport(renderer);
    },
    dispose() {
      draco.dispose();
      // (Only once it has started, on its first file: three counts the KTX2 loaders
      // started, and one let go unstarted would count as one fewer.)
      if (ktx2.transcoderPending) ktx2.dispose();
    },
  };
}
export type Loaders = ReturnType<typeof createLoaders>;

/** The opening's, first: everything the renderer is not needed for. */
export async function loadValley(valleyUrl: string, loaders: Loaders) {
  // Where the trees and bushes grow (scripts/valley/bake_plants.py).
  const plantsBinP = fetch(
    valleyUrl.replace(/valley\.glb$/, "plants.bin"),
  ).then((r) => r.arrayBuffer());
  const [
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
  ] = await Promise.all([
    // (Draco-compressed: scripts/valley/README.md.)
    loaders.gltf().loadAsync(valleyUrl),
    // The land's shade, baked in Blender (scripts/valley/bake_ground.py).
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "ground-shade.webp"),
    ),
    // The ground's materials (scripts/valley/pack_textures.py).
    // (And the river's ripples, scripts/valley/bake_water.py.)
    ...[
      "grain-0",
      "grain-1",
      "moss-gravel-nor",
      "gravel-colour",
      "water-nor",
    ].map((n) =>
      new THREE.TextureLoader().loadAsync(
        valleyUrl.replace(/valley\.glb$/, `ground/${n}.webp`),
      ),
    ),
    // The trees and bushes: their cards, and where each grows.
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "plants-grain.webp"),
    ),
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "plants-normal.webp"),
    ),
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "plants-cover.webp"),
    ),
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "river.webp"),
    ),
    // Its banks: the way in from the grass and to the water (scripts/valley/bake_bank.py).
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "bank.webp"),
    ),
    // Their shape and light, baked in Blender (scripts/valley/bake_bank_shade.py).
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "bank-shade.webp"),
    ),
  ]);
  const plantsBin = await plantsBinP;
  return {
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
  };
}

/** The opening's, after the renderer (the KTX2 loader asks it what it can read). */
export async function loadOpeningModels(valleyUrl: string, loaders: Loaders, small: boolean) {
  const gratitudeDir = valleyUrl.replace(/valley\.glb$/, "");
  const models = loaders.gltf(true);
  const [peaksGltf, spotGltf, plinthGltf] = await Promise.all([
    // 108.bt's ranges (their mountains.glb, baked colour), for the skyline.
    models.loadAsync(
      `${gratitudeDir}${small ? "mountains-mobile.glb" : "mountains.glb"}`,
    ),
    // The sites' ground floodlights (scripts/fixtures/build_spotlight.py).
    models.loadAsync(`${gratitudeDir}spotlight.glb`),
    models.loadAsync(`${gratitudeDir}plinth.glb`),
  ]);
  return { peaksGltf, spotGltf, plinthGltf };
}

/** A streamed part's files (core/waves.ts), in the order named: a glTF for a .glb, a
    texture for a picture, decoded already, so putting it on the GPU does not wait on it.
    A file named twice is fetched once. */
export async function loadFiles(valleyUrl: string, loaders: Loaders, files: string[]): Promise<(GLTF | THREE.Texture)[]> {
  const dir = valleyUrl.replace(/valley\.glb$/, "");
  const one = async (file: string) => {
    // (The mandala is the home page's, one folder up.)
    const url = file.startsWith("../") ? dir.replace(/[^/]+\/$/, "") + file.slice(3) : dir + file;
    if (file.endsWith(".glb")) return loaders.gltf(true).loadAsync(url);
    const t = await new THREE.TextureLoader().loadAsync(url);
    await (t.image as HTMLImageElement).decode().catch(() => {});
    return t;
  };
  const once = new Map(files.map((f) => [f, null as null | ReturnType<typeof one>]));
  for (const f of once.keys()) once.set(f, one(f));
  return Promise.all(files.map((f) => once.get(f)!));
}
