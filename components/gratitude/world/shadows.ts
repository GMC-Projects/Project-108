/* Two passes drawn to textures before a frame: the chortens' shadows (CSHADOW_*) and the
   ground as the land draws it, for the grass (groundSnap). Together because the second
   reads the first's counter (shadeCount). Moved verbatim from chortenScene.ts. Built where
   the shadows were; groundSnap, defined further down there, is only called later (by the
   meadow), so nothing is made in a different order. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { groundAt } from "../valley/site";
import { CSHADOW_VERT, CSHADOW_FRAG, BLUR_FRAG } from "../shaders/chortens";
import type { buildChortens } from "./chortens";
import type { buildLamps } from "./sites";
import type { ChShadow, CrowdMap, Night, U } from "./types";

type Chortens = Awaited<ReturnType<ReturnType<typeof buildChortens>["stones"]> extends Generator<void, infer R> ? R : never>;

export function createShadows({
  foot,
  footHalf,
  night,
  feet,
  small,
  chShadowU,
  renderer,
  camera,
  dayU,
  crowdMap,
  gltf,
  contact,
  geometries,
  materials,
}: {
  foot: THREE.Vector3;
  footHalf: number;
  night: Night;
  feet: THREE.Vector3[];
  small: boolean;
  chShadowU: ChShadow;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  dayU: U<number>;
  crowdMap: CrowdMap;
  gltf: GLTF;
  contact: ReturnType<typeof buildLamps>["contact"];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* The chortens' shadows (CSHADOW_*): each chorten's shape flattened along
     the light, drawn from above into a map of the row (the brightest where
     several fall), softened, and laid on the land by TERRAIN_FRAG (uChShadow),
     so they follow the ground and the grass grows in them; one for each of
     the chortens' meshes, sharing its places, drawn when it is shown. */
  const shadowPairs: [THREE.InstancedMesh, THREE.InstancedMesh][] = [];
  const shadowMaps: THREE.WebGLRenderTarget[] = [];
  // (What these draw outside the scene: the shadows and their blur, for the
  // warm-up, core/warm.ts.)
  const ownDraws: THREE.Object3D[] = [];
  let shadeRow: () => void = () => {};
  // (Counts each time the shadows are drawn again: the grass's pictures of
  // the ground are taken again after them.)
  let shadeCount = 0;
  // (Each pass's "drawn as" key, cleared to draw it again: after the GPU
  // context is lost and restored, every texture here comes back empty.)
  const forget: (() => void)[] = [];
  /** The chortens cast theirs from when they come (core/waves.ts); what draws them. */
  let castBy: (ch: Chortens) => THREE.Object3D[] = () => [];
  {
    const drop = Math.max(
      0,
      foot.y - groundAt(foot.x + footHalf + 0.4, foot.z),
    );
    castBy = ({ rows, hero1, heroMat, BASE_M, TALL_M }) => [
      ...rows.map(
        (r) => [r.mesh, r.mesh.material as THREE.MeshStandardMaterial] as const,
      ),
      [hero1, heroMat] as const,
    ].map(
      ([m, mat]) => [m, mat.userData.build as { value: number }] as const,
    ).map(([src, build]) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CSHADOW_VERT,
        fragmentShader: CSHADOW_FRAG,
        uniforms: {
          uMoon: night.uMoon,
          uRise: build,
          uBaseM: { value: BASE_M },
          uTallM: { value: TALL_M },
          uFootHalf: { value: footHalf },
          uDrop: { value: drop },
        },
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      });
      materials.push(mat);
      const sh = new THREE.InstancedMesh(src.geometry, mat, src.count);
      sh.instanceMatrix = src.instanceMatrix;
      sh.frustumCulled = false;
      shadowPairs.push([src, sh]);
      ownDraws.push(sh);
      return sh;
    });
    // The map: over the row and some way round it, from straight above.
    const xs = feet.map((f) => f.x),
      zs = feet.map((f) => f.z);
    const M = 20;
    const x0 = Math.min(...xs) - M,
      x1 = Math.max(...xs) + M,
      z0 = Math.min(...zs) - M,
      z1 = Math.max(...zs) + M;
    const N = small ? 1024 : 2048;
    const opts = { depthBuffer: false } as const;
    const mapA = new THREE.WebGLRenderTarget(N, N, opts),
      mapB = new THREE.WebGLRenderTarget(N, N, opts);
    shadowMaps.push(mapA, mapB);
    const cam = new THREE.OrthographicCamera(
      (x0 - x1) / 2,
      (x1 - x0) / 2,
      (z1 - z0) / 2,
      (z0 - z1) / 2,
      -500,
      500,
    );
    cam.up.set(0, 0, -1);
    cam.position.set((x0 + x1) / 2, 100, (z0 + z1) / 2);
    cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    cam.updateMatrixWorld();
    const blurMat = new THREE.ShaderMaterial({
      vertexShader:
        "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: BLUR_FRAG,
      uniforms: {
        uMap: { value: null as THREE.Texture | null },
        uStep: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    });
    materials.push(blurMat);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
    quad.frustumCulled = false;
    geometries.push(quad.geometry);
    ownDraws.push(quad);
    const blurCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    chShadowU.uChShadow.value = mapA.texture;
    chShadowU.uChBox.value.set(x0, z0, x1, z1);
    // (Under a metre of softening: the edge soft, the chorten's shape kept.)
    const SOFT = 0.12 / ((x1 - x0) / N);
    let key = "";
    forget.push(() => (key = ""));
    shadeRow = () => {
      const shown = shadowPairs.filter(([src]) => src.visible);
      const m = night.uMoon.value as THREE.Vector3;
      const now =
        [
          m.x,
          m.y,
          m.z,
          ...shown.map(
            ([src, sh]) =>
              Number(
                (sh.material as THREE.ShaderMaterial).uniforms.uRise.value,
              ) +
              src.instanceMatrix.version * 7,
          ),
        ]
          .map((v) => v.toFixed(3))
          .join() + shown.length;
      if (now === key) return;
      key = now;
      shadeCount++;
      const was = renderer.getRenderTarget();
      const clear = renderer.getClearColor(new THREE.Color()),
        alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.setRenderTarget(mapA);
      renderer.clear();
      // (Each drawn over the last: not cleared between.)
      const clearing = renderer.autoClear;
      renderer.autoClear = false;
      for (const [, sh] of shown) renderer.render(sh, cam);
      renderer.autoClear = clearing;
      for (let pass = 0; pass < 2; pass++) {
        blurMat.uniforms.uMap.value = mapA.texture;
        blurMat.uniforms.uStep.value.set(SOFT / N, 0);
        renderer.setRenderTarget(mapB);
        renderer.render(quad, blurCam);
        blurMat.uniforms.uMap.value = mapB.texture;
        blurMat.uniforms.uStep.value.set(0, SOFT / N);
        renderer.setRenderTarget(mapA);
        renderer.render(quad, blurCam);
      }
      renderer.setClearColor(clear, alpha);
      renderer.setRenderTarget(was);
    };
  }

  /* The ground as the land draws it (TERRAIN_FRAG: its light, patches, wear
     and the people's shadows), seen from straight above over a box (x0, z0,
     x1, z1) from `over` above it, so with the land's detail as from that
     far: for grass to grow out of in its colour (BLADE_FRAG's uGround).
     Taken before a frame is drawn whenever the light on it has changed,
     while the camera is within `near` of it. */
  const snaps: (() => void)[] = [];
  const stale: (() => void)[] = [];
  const groundTargets: THREE.WebGLRenderTarget[] = [];
  const groundSnap = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    over: number,
    near: number,
  ) => {
    const rt = new THREE.WebGLRenderTarget(
      small ? 512 : 1024,
      small ? 512 : 1024,
      { type: THREE.HalfFloatType },
    );
    groundTargets.push(rt);
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    let top = -Infinity;
    for (let i = 0; i <= 12; i++)
      for (let j = 0; j <= 12; j++)
        top = Math.max(
          top,
          groundAt(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * j) / 12),
        );
    const cam = new THREE.OrthographicCamera(
      (x0 - x1) / 2,
      (x1 - x0) / 2,
      (z1 - z0) / 2,
      (z0 - z1) / 2,
      0.01,
      over + 50,
    );
    // (Looking down, the picture's right along x, its top toward -z.)
    cam.up.set(0, 0, -1);
    cam.position.set(cx, top + over, cz);
    cam.lookAt(cx, top - 10, cz);
    cam.updateMatrixWorld();
    let key = "";
    const again = () => (key = "");
    forget.push(again);
    stale.push(again);
    snaps.push(() => {
      const p = camera.position;
      if (
        Math.hypot(
          Math.max(x0 - p.x, 0, p.x - x1),
          Math.max(z0 - p.z, 0, p.z - z1),
        ) > near
      )
        return;
      const m = night.uMoon.value as THREE.Vector3;
      const now = [
        m.x,
        m.y,
        m.z,
        dayU.value,
        night.uShow.value,
        crowdMap.uGatherT.value,
        crowdMap.uCrowdOn.value,
        shadeCount,
      ]
        .map((v) => Number(v).toFixed(3))
        .join();
      if (now === key) return;
      key = now;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(gltf.scene, cam);
      const clearing = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(contact, cam);
      renderer.autoClear = clearing;
      renderer.setRenderTarget(was);
    });
    return {
      uGround: { value: rt.texture },
      uGroundBox: { value: new THREE.Vector4(x0, z0, x1, z1) },
    };
  };
  /** Draw every pass again before the next frame (a restored context). */
  const redraw = () => {
    for (const f of forget) f();
  };
  /** ...or only the ground's pictures (the ground itself having changed). */
  const resnap = () => {
    for (const f of stale) f();
  };
  return { shadowMaps, shadeRow, castBy, snaps, groundTargets, groundSnap, redraw, resnap, ownDraws };
}
