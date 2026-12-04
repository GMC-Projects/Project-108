/* The renderer's and the finish's part of resize(): the pixel ratio at the governor's
   quality, the sizes set in pixels scaled with it, and the canvas and finish resized.
   Moved verbatim from chortenScene.ts; the camera's part stays in the scene's resize(). */
import * as THREE from "three";
import type { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";

export function createResize({
  renderer,
  composer,
  sharpness,
  pr,
  materials,
}: {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  sharpness: (q: number) => number;
  pr: number;
  materials: THREE.Material[];
}) {
  // (Sizes set in pixels, the lights' and dots' least and most, scaled with
  // it: left as they were, each light grew against the smaller picture and
  // the mandala's thousands ran together into a white sheet.)
  const pxBase = new Map<THREE.IUniform, number>();
  // How much of the first sharpness is drawn now.
  let drawn = 1;
  function size(w: number, h: number, quality: number) {
    renderer.setPixelRatio(sharpness(quality));
    drawn = renderer.getPixelRatio() / pr;
    for (const m of materials) {
      const u = (m as THREE.ShaderMaterial).uniforms;
      if (!u) continue;
      for (const k of ["uMinPx", "uMaxPx", "uPx"]) {
        const un = u[k];
        if (!un || typeof un.value !== "number") continue;
        if (!pxBase.has(un)) pxBase.set(un, un.value);
        un.value = pxBase.get(un)! * drawn;
      }
    }
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  }
  return {
    get drawn() {
      return drawn;
    },
    size,
  };
}
