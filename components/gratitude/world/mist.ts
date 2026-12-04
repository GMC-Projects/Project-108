/* The low mist over the valley floor (MISTLAYER_*). Moved verbatim from chortenScene.ts. */
import * as THREE from "three";
import { FEET, groundAt } from "../valley/site";
import { MISTLAYER_VERT, MISTLAYER_FRAG } from "../shaders/mist";
import type { Night, Shared, Solo, U } from "./types";

export function buildMist({
  night,
  dayU,
  shared,
  solo,
  scene,
  geometries,
  materials,
}: {
  night: Night;
  dayU: U<number>;
  shared: Shared;
  solo: Solo;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── Low mist over the valley floor ── (MISTLAYER_*)
     A layer of it lying a couple of units over the floor, draped over the
     land smoothed broad (so it follows the valley down, and not each hill),
     thickest where the ground beneath lies furthest under it, thinning to
     nothing up the hillsides, so the hills rise out of it. Seen only from
     above it and off in the distance: a pale band where the far floor
     meets the hills and the ranges behind. */
  {
    const X0 = 60,
      X1 = 640,
      Z0 = -180,
      Z1 = 140,
      STEP = 4;
    const nx = Math.round((X1 - X0) / STEP) + 1,
      nz = Math.round((Z1 - Z0) / STEP) + 1;
    const ground = new Float32Array(nx * nz);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++)
        ground[j * nx + i] = groundAt(X0 + i * STEP, Z0 + j * STEP);
    // The land smoothed broad: a box blur, twice, 9 cells (36 units) across.
    const blur = (src: Float32Array) => {
      const out = new Float32Array(src.length);
      const R = 4;
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          let s = 0,
            n = 0;
          for (let d = -R; d <= R; d++) {
            const ii = Math.min(nx - 1, Math.max(0, i + d));
            s += src[j * nx + ii];
            n++;
          }
          out[j * nx + i] = s / n;
        }
      const out2 = new Float32Array(src.length);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          let s = 0,
            n = 0;
          for (let d = -R; d <= R; d++) {
            const jj = Math.min(nz - 1, Math.max(0, j + d));
            s += out[jj * nx + i];
            n++;
          }
          out2[j * nx + i] = s / n;
        }
      return out2;
    };
    let broad = blur(ground);
    broad = blur(broad);
    // (Its floor: the smoothed land, but never above the land's own low
    // ground round it, so on a hill it lies at the foot, not over the top.)
    const LIFT = 2.4;
    const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx - 1, nz - 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const pos = geo.getAttribute("position");
    const under = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) {
      const i = Math.round((pos.getX(k) - X0) / STEP),
        j = Math.round((pos.getZ(k) - Z0) / STEP);
      const y = Math.min(broad[j * nx + i], ground[j * nx + i] + 6) + LIFT;
      pos.setY(k, y);
      // (Thinning out toward the edges of the land it knows, so it ends in no line.)
      const edge = Math.min(
        pos.getX(k) - X0,
        X1 - pos.getX(k),
        pos.getZ(k) - Z0,
        Z1 - pos.getZ(k),
      );
      // (Lighter round the river's head, where it leaves the gorge and the
      // row begins: the opening comes close over it, and there it hung heavy.)
      const head = Math.hypot(
        pos.getX(k) - FEET[0][0] + 10,
        pos.getZ(k) - FEET[0][2] - 8,
      );
      under[k] =
        (y - ground[j * nx + i]) *
        THREE.MathUtils.smoothstep(edge, 0, 50) *
        THREE.MathUtils.lerp(0.4, 1, THREE.MathUtils.smoothstep(head, 70, 180));
    }
    geo.setAttribute("aUnder", new THREE.BufferAttribute(under, 1));
    geometries.push(geo);
    const mat = new THREE.ShaderMaterial({
      vertexShader: MISTLAYER_VERT,
      fragmentShader: MISTLAYER_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        ...night,
        uDay: dayU,
        uTime: shared.uTime,
        uSolo: solo.uSolo,
        uAmt: { value: 0.45 },
      },
    });
    materials.push(mat);
    const layerMesh = new THREE.Mesh(geo, mat);
    layerMesh.renderOrder = 1;
    layerMesh.frustumCulled = false;
    scene.add(layerMesh);
  }
}
