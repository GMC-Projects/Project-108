/* What the scene fetches, and when. Moved verbatim from chortenScene.ts.
   Two waves, as before: loadValley first (the valley, the figures, the mandala, the
   ground's and plants' maps, plants.bin), then, once the renderer exists, loadModels
   (108.bt's chortens, ranges, the fixtures and grass; KTX2, so they need it).
   Both come through one set of decoders (createLoaders), as 108bt-web's loader.js:
   each wave had its own Draco loader, which started its own workers and compiled
   the decoder again. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** The page's one Draco loader and one KTX2 loader, made once a visit and shared by
    every file. Their workers are let go by dispose(), when the page is left (or the
    loading fails), not as each wave ends: the later waves (step 5a-2) use them too.
    The KTX2 loader can read nothing until it knows the GPU (setRenderer). */
export function createLoaders(valleyUrl: string) {
  const dir = valleyUrl.replace(/valley\.glb$/, "");
  const draco = new DRACOLoader().setDecoderPath(`${dir}draco/`);
  const ktx2 = new KTX2Loader().setTranscoderPath(`${dir}basis/`);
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

/** The first wave: everything the renderer is not needed for. */
export async function loadValley(valleyUrl: string, loaders: Loaders) {
  const dir = valleyUrl.replace(/valley\.glb$/, "textures/");
  const loadImage = (url: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
  const figLoader = loaders.gltf();
  // Where the trees and bushes grow (scripts/valley/bake_plants.py).
  const plantsBinP = fetch(
    valleyUrl.replace(/valley\.glb$/, "plants.bin"),
  ).then((r) => r.arrayBuffer());
  const [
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
  ] = await Promise.all([
    // (Draco-compressed: scripts/valley/README.md.)
    figLoader.loadAsync(valleyUrl),
    // The seated figure in full, for those near the camera, simplified, and
    // simpler again for those further off (scripts/figure/build_figure_mpfb.py,
    // decimate_figure.py; Draco-compressed).
    figLoader.loadAsync(valleyUrl.replace(/valley\.glb$/, "figure.glb")),
    figLoader.loadAsync(valleyUrl.replace(/valley\.glb$/, "figure-far.glb")),
    figLoader.loadAsync(valleyUrl.replace(/valley\.glb$/, "figure-distant.glb")),
    // The home page's mandala ("Why 108"), whose lines the lights trace in the sky.
    loadImage(
      valleyUrl.replace(/gratitude\/valley\.glb$/, "assets/Mandala.webp"),
    ),
    // 108.bt's ground detail (their models/ground_detail.jpg), for the ground close by.
    new THREE.TextureLoader().loadAsync(`${dir}ground_detail.jpg`),
    // The land's shade, baked in Blender (scripts/valley/bake_ground.py).
    new THREE.TextureLoader().loadAsync(
      valleyUrl.replace(/valley\.glb$/, "ground-shade.webp"),
    ),
    // The ground's materials (scripts/valley/pack_textures.py).
    // (And the river's ripples, scripts/valley/bake_water.py.)
    ...[
      "grain-0",
      "grain-1",
      "meadow-damp-nor",
      "dirt-rock-nor",
      "moss-gravel-nor",
      "gravel-colour",
      "bank-grain",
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
  };
}

/** The second wave, after the renderer (the KTX2 loader asks it what it can read). */
export async function loadModels(valleyUrl: string, loaders: Loaders, small: boolean) {
  // The chorten, 108.bt's: theirs for the one the lights make, and the same
  // mesh made lighter for the row (scripts/chorten), in its textures. Its
  // textures are KTX2, so these need the renderer.
  const gratitudeDir = valleyUrl.replace(/valley\.glb$/, "");
  const models = loaders.gltf(true);
  const [
    heroGltf,
    nearGltf,
    rowGltf,
    peaksGltf,
    spotGltf,
    plinthGltf,
    grassGltf,
  ] = await Promise.all([
    models.loadAsync(
      `${gratitudeDir}${small ? "chorten-hero-mobile.glb" : "chorten-hero.glb"}`,
    ),
    models.loadAsync(`${gratitudeDir}chorten-hero-mobile.glb`),
    models.loadAsync(
      `${gratitudeDir}${small ? "chorten-row-mobile.glb" : "chorten-row.glb"}`,
    ),
    // 108.bt's ranges (their mountains.glb, baked colour), for the skyline.
    models.loadAsync(
      `${gratitudeDir}${small ? "mountains-mobile.glb" : "mountains.glb"}`,
    ),
    // The sites' ground floodlights (scripts/fixtures/build_spotlight.py).
    models.loadAsync(`${gratitudeDir}spotlight.glb`),
    models.loadAsync(`${gratitudeDir}plinth.glb`),
    // 108.bt's grass clumps, for the dandelions in them.
    models.loadAsync(
      `${gratitudeDir}${small ? "grass-patches-mobile.glb" : "grass-patches.glb"}`,
    ),
  ]);
  return {
    heroGltf,
    nearGltf,
    rowGltf,
    peaksGltf,
    spotGltf,
    plinthGltf,
    grassGltf,
  };
}
