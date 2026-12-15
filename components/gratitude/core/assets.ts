/* What the scene fetches, and when. Moved verbatim from chortenScene.ts.
   Two waves, as before: loadValley first (the valley, the figures, the mandala, the
   ground's and plants' maps, plants.bin), then, once the renderer exists, loadModels
   (108.bt's chortens, ranges, the fixtures and grass; KTX2, so they need it). */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** The first wave: everything the renderer is not needed for. */
export async function loadValley(valleyUrl: string) {
  const dir = valleyUrl.replace(/valley\.glb$/, "textures/");
  const loadImage = (url: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
  const figDraco = new DRACOLoader().setDecoderPath(
    valleyUrl.replace(/valley\.glb$/, "draco/"),
  );
  const figLoader = new GLTFLoader().setDRACOLoader(figDraco);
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
    // (Its decoder's workers let go however the loading ends.)
  ]).finally(() => figDraco.dispose());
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
export async function loadModels(valleyUrl: string, renderer: THREE.WebGLRenderer, small: boolean) {
  // The chorten, 108.bt's: theirs for the one the lights make, and the same
  // mesh made lighter for the row (scripts/chorten), in its textures. Its
  // textures are KTX2, so these need the renderer.
  const gratitudeDir = valleyUrl.replace(/valley\.glb$/, "");
  const ktx2 = new KTX2Loader()
    .setTranscoderPath(`${gratitudeDir}basis/`)
    .detectSupport(renderer);
  const draco = new DRACOLoader().setDecoderPath(`${gratitudeDir}draco/`);
  const models = new GLTFLoader()
    .setDRACOLoader(draco)
    .setKTX2Loader(ktx2)
    .setMeshoptDecoder(MeshoptDecoder);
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
    // (The decoders' workers let go however the loading ends.)
  ]).finally(() => {
    ktx2.dispose();
    draco.dispose();
  });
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
