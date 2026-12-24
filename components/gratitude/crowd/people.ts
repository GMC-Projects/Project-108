/* The people: from afar as points under their lights (SEATED_*), and in the gathering
   the camera comes down among as figures (FIG_*), with their marks on the ground (the
   terrain's uCrowd). Moved verbatim from chortenScene.ts. Robes and grey hair by their
   own dice (rrnd, prnd). */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SEATED_VERT, SEATED_FRAG, FIG_VERT, FIG_FRAG } from "../shaders/crowd";
import type { CrowdMap, Hex, Night, Seat, Shared } from "../world/types";

export function buildPeople({
  shared,
  night,
  pr,
  hex,
  crowd,
  orbLocal,
  small,
  one,
  PERSON,
  seats,
  hero,
  up,
  m4,
  tmpV,
  ord,
  nightLight,
  crowdMap,
  scene,
  geometries,
  materials,
}: {
  shared: Shared;
  night: Night;
  pr: number;
  hex: Hex;
  crowd: { g: THREE.BufferGeometry; m: THREE.ShaderMaterial };
  orbLocal: THREE.Vector3;
  small: boolean;
  one: Seat;
  PERSON: number;
  seats: Seat[];
  hero: number;
  geometries: THREE.BufferGeometry[];
  up: THREE.Vector3;
  m4: THREE.Matrix4;
  tmpV: THREE.Vector3;
  ord: Float32Array;
  nightLight: THREE.Vector3;
  crowdMap: CrowdMap;
  scene: THREE.Scene;
  materials: THREE.Material[];
}) {
  // (Under them, from afar, the people themselves: SEATED_*.)
  const seatedMat = new THREE.ShaderMaterial({
    vertexShader: SEATED_VERT,
    fragmentShader: SEATED_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...shared,
      uShow: night.uShow,
      uAlpha: { value: 1 },
      uMaxPx: { value: 40 * pr },
      uSize: { value: 0 },
      uCol: { value: hex(0x120c0a) },
    },
  });
  materials.push(seatedMat);
  const seated = new THREE.Points(crowd.g, seatedMat);
  seated.frustumCulled = false;
  seated.renderOrder = 1;
  scene.add(seated);

  /* The people themselves, in the gathering straight across the river from
     CHORTEN's site, where the camera will come down among them. Elsewhere on
     the bank a seated figure is under two pixels tall in every shot, so only
     the orbs are drawn there. */
  const ROBES = [
    0x5a2030, 0x6e4a2a, 0x2c3550, 0x34452f, 0x4a3a44, 0x7a2a2a, 0x3d3a36,
  ].map(hex);
  const figMat = new THREE.ShaderMaterial({
    vertexShader: FIG_VERT,
    fragmentShader: FIG_FRAG,
    uniforms: {
      ...night,
      uOrbAt: { value: orbLocal.clone() },
      uOrbCol: { value: hex(0xffd9a0) },
      uOrbOn: { value: 1 },
      uGather: { value: 0 },
      uFirstOff: { value: new THREE.Vector3() },
      uIn: { value: 1 },
    },
  });
  materials.push(figMat);
  // In full within a few seats of the one the camera comes to, simplified
  // beyond, where a face is a few pixels, and simpler again past MID_FIG,
  // where a whole person is a few dozen: there the 5,000 triangles each of
  // eight hundred people cost more than the rest of the close shots.
  const NEAR_FIG = small ? 0.9 : 1.4;
  const MID_FIG = 4;
  const figDist = (st: Seat) => Math.hypot(st.x - one.x, st.z - one.z);
  const isNear = (st: Seat) => figDist(st) < NEAR_FIG;
  const turnQ = new THREE.Quaternion();
  const personScale = new THREE.Vector3(PERSON, PERSON, PERSON);
  const seatOf = new Map(seats.map((st, j) => [st, j]));
  // (Each person's robe drawn in seat order, whichever mesh they are in.)
  // (Those come late sit apart from it: see STRAY.)
  const peopleSeats = seats.filter((st) => st.group === hero);
  // Who sits where: by their own dice, so the seats and robes stay as they were.
  let pseed = 1265;
  const prnd = () => {
    pseed = (pseed * 16807) % 2147483647;
    return (pseed - 1) / 2147483646;
  };
  // (Robes by their own dice too, dealt along the bank, so moving the other
  // gatherings never changes what this one wears.)
  let rseed = 4021;
  const rrnd = () => {
    rseed = (rseed * 16807) % 2147483647;
    return (rseed - 1) / 2147483646;
  };
  const robeOf = new Map(
    [...peopleSeats]
      .sort((p, q) => p.x - q.x || p.z - q.z)
      .map((st) => [st, ROBES[Math.floor(rrnd() * ROBES.length)]]),
  );
  // (Not the one the camera comes to.)
  const greyOf = new Map(
    peopleSeats.map((st) => [st, st !== one && prnd() < 0.22 ? 1 : 0]),
  );
  // (From far off, as from the valley's opening, the people are only a few
  // pixels: there their robes dull this gathering among the others, which
  // show only their lights, so they are drawn only from near enough to read
  // as people: PEOPLE_FROM.)
  const peopleMeshes: THREE.InstancedMesh[] = [];
  const PEOPLE_FROM = 60;
  /* The gathering's marks on the ground, painted once into a texture the
     terrain reads: under each person a soft shadow where they rest on it,
     and before them their orb's light (blue: when it leaves). Only for the
     gathering the camera comes down among; elsewhere they are too far off. */
  {
    const xs = peopleSeats.map((st) => st.x);
    const zs = peopleSeats.map((st) => st.z);
    const pad = 1;
    const x0 = Math.min(...xs) - pad;
    const z0 = Math.min(...zs) - pad;
    const w = Math.max(...xs) + pad - x0;
    const d = Math.max(...zs) + pad - z0;
    const SIZE = 2048;
    const px = SIZE / Math.max(w, d);
    const layer = () => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = SIZE;
      const cx = cv.getContext("2d")!;
      cx.fillStyle = "#000";
      cx.fillRect(0, 0, SIZE, SIZE);
      return { cv, cx };
    };
    const shadow = layer();
    const light = layer();
    const leave = layer();
    const orbFlat = new THREE.Vector3(orbLocal.x, 0, orbLocal.z).multiplyScalar(
      PERSON,
    );
    const blob = (
      cx: CanvasRenderingContext2D,
      x: number,
      z: number,
      r: number,
      a: number,
    ) => {
      const g = cx.createRadialGradient(
        (x - x0) * px,
        (z - z0) * px,
        0,
        (x - x0) * px,
        (z - z0) * px,
        r * px,
      );
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      cx.fillStyle = g;
      cx.fillRect((x - x0 - r) * px, (z - z0 - r) * px, 2 * r * px, 2 * r * px);
    };
    const seatIndex = new Map(seats.map((st, j) => [st, j]));
    // The moon's way across the ground (from it), for each person's shadow.
    const away = new THREE.Vector2(-nightLight.x, -nightLight.z).normalize();
    for (const st of peopleSeats) {
      // (Out past the gho's hem, darkest under it, and a soft shadow trailing
      // away from the moon.)
      blob(shadow.cx, st.x, st.z - 0.05 * PERSON, 0.95 * PERSON, 0.9);
      for (let k = 1; k <= 4; k++)
        blob(
          shadow.cx,
          st.x + away.x * k * 0.28 * PERSON,
          st.z + away.y * k * 0.28 * PERSON,
          (0.75 - k * 0.06) * PERSON,
          0.32 - k * 0.05,
        );
      const o = orbFlat
        .clone()
        .applyAxisAngle(up, st.yaw)
        .add(tmpV.set(st.x, 0, st.z));
      blob(light.cx, o.x, o.z, 1.0 * PERSON, 0.9);
      const v = Math.round(ord[seatIndex.get(st)!] * 255);
      leave.cx.fillStyle = `rgb(${v},${v},${v})`;
      leave.cx.beginPath();
      leave.cx.arc(
        (o.x - x0) * px,
        (o.z - z0) * px,
        1.3 * PERSON * px,
        0,
        Math.PI * 2,
      );
      leave.cx.fill();
    }
    const read = (cv: HTMLCanvasElement) =>
      cv.getContext("2d")!.getImageData(0, 0, SIZE, SIZE).data;
    const [a, b, e] = [read(shadow.cv), read(light.cv), read(leave.cv)];
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) {
      data[i * 4] = a[i * 4];
      data[i * 4 + 1] = b[i * 4];
      data[i * 4 + 2] = e[i * 4];
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    crowdMap.uCrowd.value = tex;
    crowdMap.uCrowdBox.value.set(x0, z0, SIZE / px, SIZE / px);
    crowdMap.uCrowdOn.value = 1;
  }
  /* The figures themselves, once they have come (core/waves.ts), laid in `into`: till then
     the gathering is its lights, and its marks on the ground. In steps, for the idle
     moments they are built in. */
  function* figures([figGltf, figFarGltf, figDistantGltf]: GLTF[], into: THREE.Object3D): Generator<void, void> {
    // The figure: its parts merged into one geometry, each marked by part.
    const PART: Record<string, number> = {
      robe: 0,
      skin: 1,
      cuff: 2,
      hair: 3,
      grey: 4,
      sock: 5,
      kera: 6,
      orb: 7,
      fold: 8,
    };
    const figureGeo = (src: GLTF) => {
      const figParts: THREE.BufferGeometry[] = [];
      src.scene.updateMatrixWorld(true);
      src.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
        const n = g.getAttribute("position").count;
        // How much of the skin is hair (painted on the scalp, in the red of the
        // second colour set: Blender's exporter writes a blank one first).
        const colour = g.getAttribute("color_1") ?? g.getAttribute("color");
        const hair = new Float32Array(n);
        // ...and in its green, the cloth's own shade: the crease under the
        // pouch, the line along the front's overlap.
        const fold = new Float32Array(n);
        if (colour)
          for (let i = 0; i < n; i++) {
            hair[i] = colour.getX(i);
            fold[i] = colour.getY(i);
          }
        for (const k of Object.keys(g.attributes))
          if (k !== "position" && k !== "normal") g.deleteAttribute(k);
        g.setAttribute("aHair", new THREE.BufferAttribute(hair, 1));
        g.setAttribute("aFold", new THREE.BufferAttribute(fold, 1));
        const part = PART[(m.material as THREE.Material).name] ?? 0;
        g.setAttribute(
          "aPart",
          new THREE.BufferAttribute(new Float32Array(n).fill(part), 1),
        );
        figParts.push(g.index ? g.toNonIndexed() : g);
      });
      const merged = mergeGeometries(figParts)!;
      for (const g of figParts) g.dispose();
      geometries.push(merged);
      return merged;
    };
    // One person, in full and simplified; each seat their own colours and
    // turn, and some grey-haired.
    const figGeo = figureGeo(figGltf);
    yield;
    const figGeoFar = figureGeo(figFarGltf);
    yield;
    const figGeoDistant = figureGeo(figDistantGltf);
    yield;
    const groupsOf: [THREE.BufferGeometry, Seat[]][] = [
      [figGeo, peopleSeats.filter(isNear)],
      [figGeoFar, peopleSeats.filter((st) => !isNear(st) && figDist(st) < MID_FIG)],
      [figGeoDistant, peopleSeats.filter((st) => figDist(st) >= MID_FIG)],
    ];
    for (const [geo, list] of groupsOf) {
      const people = new THREE.InstancedMesh(geo, figMat, list.length);
      peopleMeshes.push(people);
      const tint = new Float32Array(list.length * 3);
      list.forEach((st, i) => {
        turnQ.setFromAxisAngle(up, st.yaw);
        people.setMatrixAt(
          i,
          m4.compose(tmpV.set(st.x, st.y, st.z), turnQ, personScale),
        );
        robeOf.get(st)!.toArray(tint, i * 3);
      });
      geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
      geo.setAttribute(
        "aLeave",
        new THREE.InstancedBufferAttribute(
          Float32Array.from(list, (st) => ord[seatOf.get(st)!]),
          1,
        ),
      );
      geo.setAttribute(
        "aGrey",
        new THREE.InstancedBufferAttribute(
          Float32Array.from(list, (st) => greyOf.get(st)!),
          1,
        ),
      );
      people.frustumCulled = false;
      into.add(people);
      yield;
    }
  }
  return { seatedMat, figMat, peopleMeshes, PEOPLE_FROM, figures };
}
