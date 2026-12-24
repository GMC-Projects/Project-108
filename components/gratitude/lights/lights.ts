/* The crowd's lights: their buffers and the chorten they become (lightBuffers), the
   mandala's places, the order they leave in, the river of light and the lights' own
   layer (buildLights), and the trails behind them (buildTrails). Moved verbatim from
   chortenScene.ts. Three builders, called where their code stood: the buffers before
   the people are seated (their count sets the seats'), the rest after the meadow and
   the mist, the trails after the people. buildLights draws the people's dice (rnd). */
import * as THREE from "three";
import { groundAt } from "../valley/site";
import { PROFILE } from "../valley/chorten-profile";
import { CROWD_VERT, CROWD_FRAG } from "../shaders/crowd";
import type { seatCrowd } from "../crowd/seats";
import type { Hex, Layer, Seat } from "../world/types";

export function lightBuffers({
  small,
  contributorCount,
  R0,
}: {
  small: boolean;
  contributorCount: number;
  R0: number;
}) {
  /* ── The crowd, and the chorten it becomes ──
     Targets follow 108.bt's own chorten figure at the row's scale: a 26-turn
     helix round the outline, a shell, an inner haze and a bright core. */
  const prof = (t: number) => {
    const f = Math.min(Math.max(t, 0), 1) * (PROFILE.length - 1);
    const i = Math.floor(f);
    const a = PROFILE[i];
    const b = PROFILE[Math.min(i + 1, PROFILE.length - 1)];
    return (a + (b - a) * (f - i)) * R0;
  };
  const N = small ? 4500 : 9000;
  const TOTAL = Math.min(contributorCount, N);
  const tgt = new Float32Array(N * 3),
    sct = new Float32Array(N * 3);
  const rand = new Float32Array(N),
    ord = new Float32Array(N),
    ids = new Float32Array(N);
  return { prof, N, TOTAL, tgt, sct, rand, ord, ids };
}

export function buildLights({
  g0,
  one,
  up,
  N,
  rnd,
  TOTAL,
  prof,
  tgt,
  ord,
  sct,
  rand,
  ids,
  handAt,
  seats,
  tmpV,
  foot,
  layer,
  pr,
  hex,
  HS,
  WALK,
}: {
  g0: ReturnType<typeof seatCrowd>["g0"];
  one: Seat;
  up: THREE.Vector3;
  N: number;
  rnd: () => number;
  TOTAL: number;
  prof: (t: number) => number;
  tgt: Float32Array;
  ord: Float32Array;
  sct: Float32Array;
  rand: Float32Array;
  ids: Float32Array;
  handAt: (st: Seat, out: THREE.Vector3) => THREE.Vector3;
  seats: Seat[];
  tmpV: THREE.Vector3;
  foot: THREE.Vector3;
  layer: Layer;
  pr: number;
  hex: Hex;
  HS: number;
  WALK: number;
}) {
  /* The mandala the lights make in the sky: above the gathering, a little
     behind its front row, so the first light rises straight up out of the
     hands to its centre. Seen from the camera's place below it, out at the
     water's edge (lookUp), and turned to face it. */
  const lookUp = new THREE.Vector3(g0.x - 14, 0, one.z - 48);
  lookUp.y = groundAt(lookUp.x, lookUp.z) + 0.8;
  const mandC = new THREE.Vector3(g0.x, one.y + 18, one.z + 5);
  const mandN = lookUp.clone().sub(mandC).normalize();
  const mandU = new THREE.Vector3().crossVectors(up, mandN).normalize();
  const mandV = new THREE.Vector3().crossVectors(mandN, mandU);
  const MAND_R = 9;
  // Its places: points along the image's gold lines, as many as there are lights. (The
  // dice for them thrown here, three to a light, before the picture has come, so all after
  // fall as they do.)
  const thrown = Float64Array.from({ length: N * 3 }, () => rnd());
  // Filled from the centre out, the first light at its very middle.
  const fromCentre = (out: [number, number][]) => {
    out.sort((a2, b2) => Math.hypot(...a2) - Math.hypot(...b2));
    out[0] = [0, 0];
    return out;
  };
  // (Till the picture is in, or if it never comes: an even disc of lights, its size.)
  const discPts = fromCentre(
    Array.from({ length: N }, (_, j): [number, number] => {
      const r = 0.92 * Math.sqrt(thrown[j * 3 + 1]);
      const a = thrown[j * 3 + 2] * Math.PI * 2;
      return [r * Math.cos(a), r * Math.sin(a)];
    }),
  );
  const pointsOn = (mandalaImg: CanvasImageSource) => {
    const S = 300;
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const cx = cv.getContext("2d", { willReadFrequently: true })!;
    cx.drawImage(mandalaImg, 0, 0, S, S);
    const px = cx.getImageData(0, 0, S, S).data;
    const ink: number[] = [];
    const wt: number[] = [];
    let total = 0;
    for (let i = 0; i < S * S; i++) {
      const w = (px[i * 4 + 3] / 255) * ((px[i * 4] + px[i * 4 + 1]) / 510);
      if (w < 0.25) continue;
      total += w;
      ink.push(i);
      wt.push(total);
    }
    const out: [number, number][] = [];
    for (let j = 0; j < N; j++) {
      const r = thrown[j * 3] * total;
      let lo = 0;
      let hi = wt.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (wt[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      const i = ink[lo];
      out.push([
        (((i % S) + thrown[j * 3 + 1]) / S) * 2 - 1,
        1 - ((Math.floor(i / S) + thrown[j * 3 + 2]) / S) * 2,
      ]);
    }
    return fromCentre(out);
  };

  for (let j = 0; j < N; j++) {
    // Contributors only on the helix and shell, where they read as points of light.
    const u = j < TOTAL ? rnd() * 0.75 : rnd();
    let x: number, y: number, z: number;
    if (u < 0.34) {
      const t = rnd();
      const ha = t * 26 * Math.PI * 2;
      const r = prof(t) * 1.004;
      x = Math.cos(ha) * r;
      z = Math.sin(ha) * r;
      y = t * HS;
    } else {
      const v = (u - 0.34) / 0.66;
      const t = v < 0.78 ? rnd() : Math.pow(rnd(), 0.8);
      const a = rnd() * Math.PI * 2;
      const r =
        v < 0.6
          ? prof(t) * (1 + (rnd() - 0.5) * 0.045)
          : v < 0.78
            ? prof(t) * Math.pow(rnd(), 0.7)
            : prof(t) * Math.pow(rnd(), 4) * 0.5;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = t * HS;
    }
    tgt.set([x * WALK, y * WALK, z * WALK], j * 3);
    ord[j] = y / HS;
    // In the hands of the person in seat j.
    handAt(seats[j], tmpV);
    sct.set([tmpV.x, tmpV.y, tmpV.z], j * 3);
    rand[j] = rnd();
    ids[j] = j < TOTAL ? j + 1 : 0;
  }
  /* The order they leave in: by distance from that one orb (aOrder, 0..1).
     The places in the chorten are dealt out by the same order, lowest first,
     among the contributors and among the rest apart (the contributors keep
     the helix and shell, where they can be found). */
  const far = seats.map((st) => Math.hypot(st.x - one.x, st.z - one.z));
  const dealt = new Float32Array(N * 3);
  const deal = (js: number[]) => {
    // Nearest first: they come down first, from the mandala's centre.
    const byFar = [...js].sort((a2, b2) => far[a2] - far[b2]);
    const byLow = [...js].sort((a2, b2) => tgt[a2 * 3 + 1] - tgt[b2 * 3 + 1]);
    byFar.forEach((j, r) =>
      dealt.set(tgt.subarray(byLow[r] * 3, byLow[r] * 3 + 3), j * 3),
    );
  };
  const all = Array.from({ length: N }, (_, j) => j);
  deal(all.slice(0, TOTAL));
  deal(all.slice(TOTAL));
  tgt.set(dealt);
  /* The river of light: from the mandala's centre, out and down over the
     water, to the edge of the foundation, at its top. */
  const toSite = foot.clone().sub(mandC).setY(0).normalize();
  const ribbon = [
    mandC.clone(),
    mandC
      .clone()
      .addScaledVector(toSite, 10)
      .add(new THREE.Vector3(0, -6, 0)),
    foot
      .clone()
      .addScaledVector(toSite, -8)
      .add(new THREE.Vector3(0, 3.5, 0)),
    foot
      .clone()
      .addScaledVector(toSite, -1.25)
      .add(new THREE.Vector3(0, 0.3, 0)),
  ];
  const byFar = [...all].sort((a2, b2) => far[a2] - far[b2]);
  byFar.forEach((j, r) => (ord[j] = r / (N - 1)));
  const firstJ = byFar[0];
  const placesFrom = (pts: [number, number][]) => {
    const mand = new Float32Array(N * 2);
    byFar.forEach((j, r) => mand.set(pts[r], j * 2));
    return mand;
  };
  const crowd = layer(
    {
      position: [tgt, 3],
      aScatter: [sct, 3],
      aRand: [rand, 1],
      aOrder: [ord, 1],
      aMand: [placesFrom(discPts), 2],
      aId: [ids, 1],
      aHit: [new Float32Array(N), 1],
    },
    CROWD_VERT,
    CROWD_FRAG,
    {
      uSize: { value: 0.11 }, // an orb about 17 cm across, in its glow, at the people's scale
      uDotSize: { value: 0.016 * Math.pow(WALK, 0.85) * 1.2 },
      uMaxPx: { value: 420 * pr }, // an orb held close to the camera is large
      uMinPx: { value: 3 * pr },
      uReveal: { value: 0 },
      uSel: { value: 0 },
      uRot: { value: 0 },
      uPulse: { value: 0 },
      uGrow: { value: 1 },
      uFoot: { value: foot.clone() },
      uS0: { value: ribbon[0] },
      uS1: { value: ribbon[1] },
      uS2: { value: ribbon[2] },
      uS3: { value: ribbon[3] },
      uBreath: { value: 0 },
      uTall: { value: HS * WALK },
      uMandC: { value: mandC },
      uMandU: { value: mandU },
      uMandV: { value: mandV },
      uMandR: { value: MAND_R },
      uSpin: { value: 0 },
      uGather: { value: 0 },
      uDescend: { value: 0 },
      // Gold through and through: over the lit town a white core washed out.
      uCol: { value: hex(0xb8903f) },
      uCore: { value: hex(0xe2c788) },
      uHotCol: { value: hex(0xfff2d6) },
    },
  );
  const crowdMat = crowd.m;
  /** The mandala's own places, from its picture once it is in: k 0..1, each light from its
      place in the disc to its place on the lines. */
  const mandala = (img: CanvasImageSource) => {
    const attr = crowd.g.getAttribute("aMand") as THREE.BufferAttribute;
    const now = attr.array as Float32Array;
    const from = now.slice();
    const to = placesFrom(pointsOn(img));
    return (k: number) => {
      if (k === 1) now.set(to);
      else for (let i = 0; i < now.length; i++) now[i] = from[i] + (to[i] - from[i]) * k;
      attr.needsUpdate = true;
    };
  };
  return { lookUp, mandC, ribbon, firstJ, crowd, crowdMat, mandala };
}

export function buildTrails({
  crowdMat,
  small,
  crowd,
  scene,
  materials,
}: {
  crowdMat: THREE.ShaderMaterial;
  small: boolean;
  crowd: { g: THREE.BufferGeometry; m: THREE.ShaderMaterial };
  scene: THREE.Scene;
  materials: THREE.Material[];
}) {
  crowdMat.uniforms.uLag = { value: 0 };
  crowdMat.uniforms.uGhost = { value: 1 };
  // The trails: the crowd drawn again, each a step further behind and
  // fainter, sharing the lights' own uniforms.
  const TRAIL = small
    ? [
        [0.004, 0.45],
        [0.008, 0.2],
      ]
    : [
        [0.003, 0.5],
        [0.006, 0.34],
        [0.009, 0.2],
        [0.012, 0.1],
      ];
  const trails: THREE.Points[] = [];
  for (const [lag, ghost] of TRAIL) {
    const m = new THREE.ShaderMaterial({
      vertexShader: CROWD_VERT,
      fragmentShader: CROWD_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...crowdMat.uniforms,
        uLag: { value: lag },
        uGhost: { value: ghost },
      },
    });
    const trail = new THREE.Points(crowd.g, m);
    trail.frustumCulled = false;
    trail.renderOrder = 2;
    trails.push(trail);
    scene.add(trail);
    materials.push(m);
  }
  return { trails };
}
