/* The renderer and the device: the context's settings (antialiasing off on a small
   screen), what kind of device this is, and the sharpness (pixel ratio) it is drawn at.
   NIGHT is the scene's clear colour. */
import * as THREE from "three";

export function createRenderer(canvas: HTMLCanvasElement, NIGHT: number) {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !small,
    alpha: false,
  });
  // Sharpness: 1.25 on a desktop, 2 on a phone (1.5 on a weak one), never past
  // seven million pixels. core/quality.ts takes a share of it on a device that
  // cannot keep up. (1.25, not 108bt's 1.75: ours draws more in every pixel,
  // and held 60 a second on a desktop only at 1 to 1.25. No floor here: one of
  // 1.5 kept the share from ever helping.)
  const nav = navigator as Navigator & { deviceMemory?: number };
  const weak = (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4;
  const sharpness = (q: number) => {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    // (Or a phone on its side: no desktop window is this short.)
    const phone = w < 768 || h < 500;
    const top = Math.min(dpr, phone ? (weak ? 1.5 : 2) : 1.25) * q;
    return Math.min(top, Math.sqrt(7e6 / Math.max(1, w * h)));
  };
  renderer.setPixelRatio(sharpness(1));
  renderer.setClearColor(NIGHT, 1); // under the sky, only ever seen fading in
  const pr = renderer.getPixelRatio();
  return { small, renderer, sharpness, pr };
}
