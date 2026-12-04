/* The ranges beyond the valley (108.bt's) and the foothills. Moved verbatim from
   chortenScene.ts. srnd is the scenery's dice, shared with the rest of the scene. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PEAK_VERT, PEAK_FRAG } from "../shaders/mountains";
import type { Night, U } from "./types";

export function buildMountains({
  peaksGltf,
  grain0,
  srnd,
  night,
  dayU,
  scene,
  geometries,
  materials,
}: {
  peaksGltf: GLTF;
  grain0: THREE.Texture;
  srnd: () => number;
  night: Night;
  dayU: U<number>;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── The ranges beyond the valley: 108.bt's ── */
  /* Their foothills and middle ridges (not the snow summits: Gelephu looks
     out on forested hills), set in rings round the valley, each copy turned
     to face it and some mirrored, so no one shape repeats side by side. The
     baked daylight colour is greyed and lit by the night, and each ring
     falls further into the haze, so they step back in tone. */
  {
    const centre = new THREE.Vector3(93, 0, -8);
    const peakMat = (
      map: THREE.Texture | null,
      haze: number,
      top: number,
      dim = 1,
      hazeK = 1,
    ) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: PEAK_VERT,
        fragmentShader: PEAK_FRAG,
        uniforms: {
          ...night,
          uDay: dayU,
          uMap: { value: map },
          uFar: { value: haze },
          uTop: { value: top },
          uDim: { value: dim },
          uHazeK: { value: hazeK },
        },
      });
      materials.push(m);
      return m;
    };
    const ranges: [string, number, number, number, number][] = [
      // name, ring radius, copies, height above the floor, how far into the haze
      ["Alpine_Foothills", 1150, 7, 55, 0.5],
      ["Alpine_Middle_Ridges", 1750, 7, 105, 0.68],
      ["Alpine_Middle_Ridges", 2450, 6, 160, 0.82],
    ];
    peaksGltf.scene.updateMatrixWorld(true);
    ranges.forEach(([name, radius, copies, height, haze], ri) => {
      const src = peaksGltf.scene.getObjectByName(name);
      let mesh: THREE.Mesh | null = null;
      src?.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh;
      });
      if (!mesh) return;
      const m0 = mesh as THREE.Mesh;
      // (Shaded smooth: as made, their faces were flat, and the ridges read
      // as facets.)
      // (Copied out of their interleaved buffers first, which mergeVertices
      // cannot write.)
      const src0 = m0.geometry as THREE.BufferGeometry;
      const flat = new THREE.BufferGeometry();
      for (const name of ["position", "uv"]) {
        const at = src0.getAttribute(name);
        if (!at) continue;
        const arr = new Float32Array(at.count * at.itemSize);
        for (let v = 0; v < at.count; v++)
          for (let c = 0; c < at.itemSize; c++)
            arr[v * at.itemSize + c] = at.getComponent(v, c);
        flat.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
      }
      if (src0.index)
        flat.setIndex(Array.from(src0.index.array as ArrayLike<number>));
      const g = mergeVertices(flat, 1e-3);
      flat.dispose();
      g.computeVertexNormals();
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const width = b.max.x - b.min.x;
      const tall = b.max.y - b.min.y;
      const mat = peakMat(
        (m0.material as THREE.MeshBasicMaterial).map ?? null,
        haze,
        height,
      );
      const arc = ((2 * Math.PI * radius) / copies) * 1.5;
      for (let i = 0; i < copies; i++) {
        const a = ((i + ri * 0.37) / copies) * Math.PI * 2;
        const at = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
          .multiplyScalar(radius)
          .add(centre);
        const copy = new THREE.Mesh(g, mat);
        // (Each a little wider or narrower and turned its own way, from its
        // own place in the ring, so one shape does not come round again.)
        const jit = (k: number) => {
          const v =
            Math.sin((i + 1) * 12.9898 + (ri + 1) * 78.233 + k * 37.719) *
            43758.5453;
          return v - Math.floor(v);
        };
        const sx = (arc / width) * (0.8 + 0.45 * jit(1)) * (i % 2 ? -1 : 1);
        const sy = (height * (0.8 + 0.4 * srnd())) / tall;
        // (Six tenths deep: at their full depth their front slopes reached
        // out through the foothills, in blue patches.)
        copy.scale.set(sx, sy, Math.abs(sx) * 0.6);
        // Their ranges face +z, toward the camera at their origin: turned to face the valley.
        const toward = centre.clone().sub(at).normalize();
        copy.rotation.y =
          Math.atan2(toward.x, toward.z) + (jit(2) - 0.5) * 0.35;
        copy.position.set(at.x, -b.min.y * sy - 12, at.z);
        copy.frustumCulled = false;
        copy.renderOrder = -0.5;
        scene.add(copy);
      }
      geometries.push(g);
    });

    /* The foothills: low forested ridges in a ring between the valley and
       the first of the ranges, rising out from under the plain's edge, so
       the land steps up to the mountains and does not run flat into their
       feet along one line. Coloured as the ranges are (PEAK_FRAG), nearer
       and so less into the haze. (Their own dice.) */
    {
      let hseed = 3301;
      const hrnd = () => {
        hseed = (hseed * 16807) % 2147483647;
        return (hseed - 1) / 2147483646;
      };
      const G = 64;
      const lat = Array.from({ length: G * G }, () => hrnd());
      const vn2 = (x: number, y: number) => {
        const i = Math.floor(x),
          j = Math.floor(y);
        let fx = x - i,
          fy = y - j;
        fx = fx * fx * (3 - 2 * fx);
        fy = fy * fy * (3 - 2 * fy);
        const h = (a: number, b: number) =>
          lat[(((a % G) + G) % G) * G + (((b % G) + G) % G)];
        return (
          (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) +
          (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy
        );
      };
      // Ridged: crests and the gullies between them, at three sizes.
      const ridges = (x: number, z: number) => {
        let r = 0,
          amp = 0.55,
          f = 1 / 160;
        for (let o = 0; o < 4; o++) {
          r +=
            amp * (1 - Math.abs(2 * vn2(x * f + o * 7.1, z * f - o * 3.3) - 1));
          amp *= 0.5;
          f *= 2.1;
        }
        return r;
      };
      const R0 = 700,
        R1 = 1080,
        NR = 50,
        NA = 900;
      const pos = new Float32Array((NR + 1) * NA * 3);
      const uv = new Float32Array((NR + 1) * NA * 2);
      for (let i = 0; i <= NR; i++) {
        const r = R0 + ((R1 - R0) * i) / NR;
        for (let j = 0; j < NA; j++) {
          const th = (j / NA) * Math.PI * 2;
          const x = centre.x + Math.cos(th) * r,
            z = centre.z + Math.sin(th) * r;
          // (Under the plain at the valley's edge; up to their full height
          // by the first range's foot.)
          // (Low: at their first height they stood as one green wall and
          // hid the ranges behind.)
          // (A low step up from the plain, all in front of the first range:
          // reaching under it, high, they stood as one tall green slab with
          // the range's own slopes breaking through.)
          const rise = THREE.MathUtils.smoothstep(r, 860, 1040);
          // (Higher here, lower there, as hills go: at one height all round,
          // their top ran along the horizon as one even belt.)
          // (Rolling all along, knolls added on top: the knolls multiplied
          // in instead flattened the ground between them, and they stood as
          // mesas on a plain.)
          const knoll = vn2(x / 260 + 11, z / 260 - 5);
          const y = -14 + rise * (10 + 12 * ridges(x, z) + 10 * knoll * knoll);
          const k = i * NA + j;
          pos.set([x, y, z], k * 3);
          uv.set([x * 0.02, z * 0.02], k * 2);
        }
      }
      const idx: number[] = [];
      for (let i = 0; i < NR; i++)
        for (let j = 0; j < NA; j++) {
          const a0 = i * NA + j,
            a1 = i * NA + ((j + 1) % NA),
            b0 = a0 + NA,
            b1 = a1 + NA;
          idx.push(a0, a1, b0, a1, b1, b0);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      // (Darker by night than the ranges: nearer, less of the moonlit haze
      // on them; at the ranges' own light they stood as a pale teal band.)
      // (The haze even over them, top to foot: low as they are, at the
      // ranges' low-lying haze their hollows went pale and their crests
      // stayed dark, and they stood as mesas on a flat.)
      // (And less of it than on the ranges, nearer as they are: at the
      // ranges' share they stood pale, grey by day, a flat mist at dawn.)
      const foothills = new THREE.Mesh(g, peakMat(grain0, 0.5, 400, 0.62, 0.5));
      foothills.frustumCulled = false;
      foothills.renderOrder = -0.5;
      scene.add(foothills);
      geometries.push(g);
    }
  }
}
