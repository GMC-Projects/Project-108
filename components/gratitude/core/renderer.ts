/* The renderer and the device: the context's settings (antialiasing off on a small
   screen), what kind of device this is, and the sharpness (pixel ratio) it is drawn at.
   Moved verbatim from chortenScene.ts. NIGHT is the scene's clear colour. */
import * as THREE from "three";

export function createRenderer(canvas: HTMLCanvasElement, NIGHT: number) {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !small,
    alpha: false,
  });
  // Sharpness as 108.bt has it: up to 1.75 on a desktop, 2 on a phone (1.5
  // on a weak one), never past seven million pixels. QUALITY, below, takes a
  // share of it on a device that cannot keep up, but never under 1.5 (1 on a
  // weak phone): the page was drawn at 1.5 before QUALITY, and under it, at
  // 108.bt's floor of the screen's own, ours went visibly soft (its bloom,
  // lens and ground are finer-grained than theirs).
  const nav = navigator as Navigator & { deviceMemory?: number };
  const weak = (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4;
  const sharpness = (q: number) => {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const phone = w < 768;
    const top = Math.min(dpr, phone ? (weak ? 1.5 : 2) : 1.75) * q;
    const floor = Math.min(dpr, phone && weak ? 1 : 1.5);
    return Math.max(floor, Math.min(top, Math.sqrt(7e6 / Math.max(1, w * h))));
  };
  renderer.setPixelRatio(sharpness(1));
  renderer.setClearColor(NIGHT, 1); // under the sky, only ever seen fading in
  const pr = renderer.getPixelRatio();
  return { small, renderer, sharpness, pr };
}
