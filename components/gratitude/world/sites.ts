/* The 108 sites: the foundations, and the spotlights at their edges (beams, lamps,
   fixtures) with the ground's shade round them. Moved verbatim from chortenScene.ts.
   Two builders, because the trees were made between them: the scene calls them in
   that order. buildLamps draws the people's dice (rnd) for the lamps' twinkle. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { groundAt } from "../valley/site";
import { CONTACT_VERT, CONTACT_FRAG, FOUND_VERT, FOUND_FRAG, BEAM_VERT, BEAM_FRAG } from "../shaders/sites";
import { LIGHT_VERT, LIGHT_FRAG } from "../shaders/crowd";
import type { Hex, Layer, Night, Shared, Solo } from "./types";

export function buildFoundations({
  plinthGltf,
  grain0,
  feet,
  m4,
  hex,
  night,
  solo,
  R0,
  WALK,
  scene,
  geometries,
  materials,
}: {
  plinthGltf: GLTF;
  grain0: THREE.Texture;
  feet: THREE.Vector3[];
  m4: THREE.Matrix4;
  hex: Hex;
  night: Night;
  solo: Solo;
  R0: number;
  WALK: number;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── The 108 foundations, and the spotlights set into the ground ──
     Before the raising each site was a square stone foundation with lights
     fitted in the ground at its corners, shining up into the space where
     the chorten would stand. The chortens then rise on these foundations. */
  const BASE = R0 * WALK * 2.3; // a little wider than the chorten's own base
  // Two laid courses, the lower sunk into the bank, the upper stepped in; its
  // top where the chorten stands (scripts/fixtures/build_plinth.py).
  const foundGeo = (plinthGltf.scene.getObjectByName("plinth") as THREE.Mesh)
    .geometry;
  const foundMat = new THREE.ShaderMaterial({
    vertexShader: FOUND_VERT,
    fragmentShader: FOUND_FRAG,
    uniforms: {
      ...night,
      ...solo,
      uRise: { value: 1 },
      uGrow: { value: 1 },
      uCol: { value: hex(0xb8ad98) },
      uGlow: { value: 1 },
      uStone: { value: grain0 },
    },
  });
  const foundations = new THREE.InstancedMesh(foundGeo, foundMat, feet.length);
  // Each foundation turned to follow the row, as they were laid along the bank.
  const yaw = feet.map((_, i) => {
    const a2 = feet[Math.max(0, i - 1)],
      b2 = feet[Math.min(feet.length - 1, i + 1)];
    return Math.atan2(-(b2.z - a2.z), b2.x - a2.x);
  });
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  feet.forEach((f, i) => {
    turn.setFromAxisAngle(up, yaw[i]);
    foundations.setMatrixAt(i, m4.compose(f, turn, new THREE.Vector3(1, 1, 1)));
  });
  foundations.frustumCulled = false;
  scene.add(foundations);
  geometries.push(foundGeo);
  materials.push(foundMat);
  return { BASE, yaw, up, foundGeo, foundMat };
}

export function buildLamps({
  spotGltf,
  foundGeo,
  feet,
  foot,
  yaw,
  up,
  m4,
  BASE,
  rnd,
  layer,
  pr,
  hex,
  night,
  solo,
  shared,
  CHORTEN,
  CHORTEN_H,
  scene,
  geometries,
  materials,
}: {
  spotGltf: GLTF;
  foundGeo: THREE.BufferGeometry;
  feet: THREE.Vector3[];
  foot: THREE.Vector3;
  yaw: number[];
  up: THREE.Vector3;
  m4: THREE.Matrix4;
  BASE: number;
  rnd: () => number;
  layer: Layer;
  pr: number;
  hex: Hex;
  night: Night;
  solo: Solo;
  shared: Shared;
  CHORTEN: number;
  CHORTEN_H: number;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  // Four spotlights set in the ground just outside the foundation, one past
  // each of its four edges, each aimed in and up at where the chorten stands.
  const AIM_H = CHORTEN_H * 0.55;
  const OUT = BASE * 0.5 + 0.35; // from the centre, along each side
  const beamGeo = new THREE.CylinderGeometry(0.38, 0.03, 1, 10, 1, true);
  beamGeo.translate(0, 0.5, 0); // base at the lamp, length 1 along +y; scaled per beam
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: {
      ...solo,
      uAlpha: { value: 1 },
      uH: { value: 1 },
      uCol: { value: hex(0xfff4dc) },
      uTime: shared.uTime,
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, feet.length * 4);
  // One off the middle of each of the four sides.
  const corners: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const aimQ = new THREE.Quaternion();
  const lamp = new THREE.Vector3();
  const aimAt = new THREE.Vector3();
  const dirV = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const lampPos: number[] = [];
  // Each fixture: where it stands on the ground, and the way its head points.
  // (CHORTEN's four first, so that alone they can be drawn alone.)
  const fixtures: { at: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  const slot = (i: number, k: number) =>
    i === CHORTEN ? k : (i < CHORTEN ? i + 1 : i) * 4 + k;
  // The fixture's tilt pivot above the ground, and its lens ahead of that
  // along the head (as build_spotlight.py makes it).
  const PIVOT = 0.085;
  const FRONT = 0.07;
  feet.forEach((f, i) => {
    const c = Math.cos(yaw[i]),
      sn = Math.sin(yaw[i]);
    aimAt.set(f.x, f.y + AIM_H, f.z);
    corners.forEach(([cx, cz], k) => {
      const lx = cx * OUT,
        lz = cz * OUT;
      const ground = new THREE.Vector3(
        f.x + c * lx + sn * lz,
        0,
        f.z - sn * lx + c * lz,
      );
      ground.y = groundAt(ground.x, ground.z);
      lamp.copy(ground).y += PIVOT;
      dirV.subVectors(aimAt, lamp).normalize();
      fixtures[slot(i, k)] = { at: ground, dir: dirV.clone() };
      // The beam and the lamp's glow from its lens.
      lamp.addScaledVector(dirV, FRONT);
      const len = aimAt.distanceTo(lamp); // reaching the centre
      aimQ.setFromUnitVectors(up, dirV);
      scl.set(1, len, 1);
      beams.setMatrixAt(i * 4 + k, m4.compose(lamp, aimQ, scl));
      lampPos.push(lamp.x, lamp.y, lamp.z);
    });
  });
  // CHORTEN's own four lamps light its stone (they are its spotlights).
  const siteLamps = [0, 1, 2, 3].map((k) => {
    // (The beams' own white, and set in from the lamp toward the stone, so
    // it lights the foundation and the chorten as the others' beams seem to,
    // not its own fixture: right by it, it burned the yoke orange and this
    // one site stood out from the 107.)
    // (Out at the lamp and up at a beam's height, so its light falls evenly
    // over the base: set in low by it, the nearest step took four times the
    // rest and burnt white.)
    const l = new THREE.PointLight(0xfff4dc, 0, 9, 2);
    l.position.fromArray(lampPos, (CHORTEN * 4 + k) * 3).lerp(foot, 0.1).y =
      foot.y + 1.4;
    scene.add(l);
    return l;
  });
  beams.frustumCulled = false;
  beams.renderOrder = 3;
  scene.add(beams);
  geometries.push(beamGeo);
  materials.push(beamMat);

  // The lamps themselves: a bright point at each corner, visible from afar.
  const lightsMat = (() => {
    const pos = new Float32Array(lampPos);
    const sd = new Float32Array(pos.length / 3);
    for (let i = 0; i < sd.length; i++) sd[i] = rnd();
    return layer(
      { position: [pos, 3], aSeed: [sd, 1] },
      LIGHT_VERT,
      LIGHT_FRAG,
      {
        uSize: { value: 0.35 },
        uMaxPx: { value: 30 * pr },
        uMinPx: { value: 2.5 * pr },
        ...solo,
        uPulse: { value: 0 },
        uCol: { value: hex(0xfff2d6) },
        uCore: { value: hex(0xffffff) },
      },
    ).m;
  })();

  /* The fixtures themselves: a floodlight on a yoke, its base turned to the
     chorten and its head tilted along the beam, the lens lit while the lamps
     burn. Under uSolo only CHORTEN's own four are drawn (they come first). */
  // (A dull, powder-coated finish: polished, each of the 432 heads, a pixel
  // or two from afar, catches the sun and lets it go, a flash.)
  const fixtureMat = new THREE.MeshStandardMaterial({
    color: 0x1c1c1e,
    roughness: 0.85,
    metalness: 0.15,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0xffe2b0,
    toneMapped: false,
  });
  const fixtureParts = (["base", "head", "lens"] as const).map((name) => {
    const src = spotGltf.scene.getObjectByName(name) as THREE.Mesh;
    const mesh = new THREE.InstancedMesh(
      src.geometry,
      name === "lens" ? lensMat : fixtureMat,
      fixtures.length,
    );
    fixtures.forEach(({ at, dir }, n) => {
      // Its tilt axis, level and square to the beam; the head's axis is +y.
      const side = new THREE.Vector3().crossVectors(up, dir).normalize();
      const along = name === "base" ? up : dir;
      const fwd = new THREE.Vector3().crossVectors(side, along);
      const rot = new THREE.Matrix4().makeBasis(side, along, fwd);
      const pos = name === "base" ? at : at.clone().setY(at.y + PIVOT);
      mesh.setMatrixAt(n, rot.setPosition(pos));
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    geometries.push(src.geometry);
    return mesh;
  });
  materials.push(fixtureMat, lensMat);
  const lensCol = new THREE.Color(0xffe2b0);

  /* Where the foundations and their lamps meet the ground, its shade: soft
     and dark at their edges, gone a little way out (CONTACT_*), laid over
     the land and following it; under uSolo only CHORTEN's own. */
  foundGeo.computeBoundingBox();
  const footHalf = Math.max(
    -foundGeo.boundingBox!.min.x,
    foundGeo.boundingBox!.max.x,
    -foundGeo.boundingBox!.min.z,
    foundGeo.boundingBox!.max.z,
  );
  const contact = (() => {
    const pos: number[] = [],
      shade: number[] = [],
      idx: number[] = [];
    // A grid laid over the ground about (x, z), turned by `turn`: each point's
    // shade from how far it is outside a square of half-side `half`.
    const lay = (
      x: number,
      z: number,
      turnBy: number,
      half: number,
      reach: number,
      dark: number,
      n: number,
    ) => {
      const c = Math.cos(turnBy),
        sn = Math.sin(turnBy),
        H = half + reach,
        b = pos.length / 3;
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const lx = -H + (2 * H * i) / n,
            lz = -H + (2 * H * j) / n;
          const wx = x + c * lx + sn * lz,
            wz = z - sn * lx + c * lz;
          pos.push(wx, groundAt(wx, wz) + 0.012, wz);
          const d = Math.max(Math.abs(lx) - half, Math.abs(lz) - half, 0);
          shade.push(dark * (1 - THREE.MathUtils.smoothstep(d, 0, reach)));
        }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = b + j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
    };
    feet.forEach((f, i) => lay(f.x, f.z, yaw[i], footHalf, 0.9, 0.12, 12));
    fixtures.forEach(({ at }) => lay(at.x, at.z, 0, 0.04, 0.14, 0.2, 4));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
    g.setIndex(idx);
    geometries.push(g);
    const mat = new THREE.ShaderMaterial({
      vertexShader: CONTACT_VERT,
      fragmentShader: CONTACT_FRAG,
      uniforms: { ...solo, uShow: night.uShow },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    materials.push(mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  })();
  return { footHalf, contact, fixtures, lightsMat, beamMat, siteLamps, beams, fixtureParts, lensMat, lensCol };
}
