/* The crowd's places: the eight gatherings, the figure's geometry (in full and
   simplified), the seats and those come late, the trees and bushes cleared from among
   them, and the one person the camera comes to. Moved verbatim from chortenScene.ts.
   Draws the people's dice (rnd), after the lamps and before the lights' places. */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bedEdge, groundAt } from "../valley/site";
import { stoneWest } from "../valley/river";
import type { CrowdMap } from "../world/types";

export function seatCrowd({
  rnd,
  foot,
  geometries,
  figGltf,
  figFarGltf,
  figDistantGltf,
  N,
  crowdMap,
  plantAt,
  plantSize,
  up,
}: {
  rnd: () => number;
  foot: THREE.Vector3;
  geometries: THREE.BufferGeometry[];
  figGltf: GLTF;
  figFarGltf: GLTF;
  figDistantGltf: GLTF;
  N: number;
  crowdMap: CrowdMap;
  plantAt: Float32Array | null;
  plantSize: THREE.InstancedBufferAttribute | null;
  up: THREE.Vector3;
}) {
  /* The eight gatherings of the day, along the left bank across from the row,
     each a different size and set back a different distance from the water.
     Each is people seated in rows facing the river, as on the night, every
     one holding an orb: the crowd's lights, one to a person. People are drawn
     at the chortens' scale (PERSON units to the metre: a 15 m chorten is about
     three units), not the valley's. */
  const PERSON = 0.2;
  const SEAT = 1.6 * PERSON; // along a row
  const ROW = 2.0 * PERSON; // between rows
  // Along the stretch of west bank the valley view shows (measured on screen:
  // x 180 to 440), at uneven gaps: some close together, some far apart, so
  // they read as gatherings that formed, not stepping stones.
  const gaps = Array.from({ length: 7 }, () => 0.45 + rnd() * 1.1);
  const xAt = (k: number) =>
    180 +
    (gaps.slice(0, k).reduce((t, v) => t + v, 0) /
      gaps.reduce((t, v) => t + v, 0)) *
      260;
  const nearest = () =>
    [0, 1, 2, 3, 4, 5, 6, 7].reduce(
      (best, k) =>
        Math.abs(xAt(k) - foot.x) < Math.abs(xAt(best) - foot.x) ? k : best,
      0,
    );
  // How steep the ground is at x, z.
  const steep = (x: number, z: number) =>
    Math.hypot(
      groundAt(x + 3, z) - groundAt(x - 3, z),
      groundAt(x, z + 3) - groundAt(x, z - 3),
    ) / 6;
  const GROUPS = Array.from({ length: 8 }, (_, k) => {
    const rz = 4 + rnd() * 2;
    // In one line along the bank, each about as far from the water, with a
    // little give: set further back by turns, or further still, one stood in
    // front of another from above.
    const back = [5, 7, 6, 8, 6, 7, 5, 6][k];
    // (Back from the river's stone by a bank's width of rough grass; where the
    // river swings away across its bed, they follow it.)
    const zAt = (x: number) =>
      Math.min(bedEdge(x, "west"), stoneWest(x)) + 11 + back + rz;
    const x = xAt(k);
    // (One on a hillside kept small and close: spread over the slope, seen
    // from down the valley, its lights are drawn into a bright streak at the
    // crest.)
    const hill = steep(x, zAt(x)) > 0.08;
    return {
      x,
      back,
      z: zAt(x),
      // (The one the camera comes down among kept to a middling size: its
      // people are drawn in full, and many more would weigh on the scroll.)
      // (Each its own size, from the far end: one clearly large, one large,
      // one small, the rest between; the dice still thrown, so nothing after
      // moves.)
      size: Math.min(
        (rnd(), [0.9, 1.0, 0.4, 1.0, 2.6, 0.7, 1.6, 1.0][k]),
        k === nearest() ? 0.75 : hill ? 0.45 : 3,
      ),
      // Each its own outline: longer or rounder, turned a little to the bank,
      // and uneven round its edge (lobes at a phase of its own).
      aspect: 1.1 + rnd() * 0.7,
      // (Turned well enough that, seen down the valley, no row lines up with
      // the eye: one that does stacks its lights into a bright streak.)
      turn: (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.3),
      lobes: [rnd() * 6.28, rnd() * 6.28, 0.18 + rnd() * 0.22],
    };
  });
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
  const figGeoFar = figureGeo(figFarGltf);
  const figGeoDistant = figureGeo(figDistantGltf);
  const orbLocal = figGltf.scene
    .getObjectByName("orb")!
    .getWorldPosition(new THREE.Vector3());

  // The seats: in each gathering, rows across the bank, bowed a little toward
  // the river, with an aisle about every ninth seat, rounded off at the ends.
  type Seat = { x: number; y: number; z: number; yaw: number; group: number };
  const seats: Seat[] = [];
  const weight = GROUPS.reduce((t, g) => t + g.size, 0);
  // Some not in any gathering: in small knots by a gathering's edge, come
  // late, and out between them.
  // (More out in four of the gaps, counting from the far end: between the
  // 1st and 2nd, 2nd and 3rd, 3rd and 4th, and 7th and 8th.)
  const GAPS = [0, 1, 2, 6];
  const STRAY_GAP = Math.round(N * 0.0125);
  const STRAY = Math.round(N * 0.06) + GAPS.length * STRAY_GAP;
  GROUPS.forEach((g, k) => {
    const n =
      k === GROUPS.length - 1
        ? N - STRAY - seats.length
        : Math.round(((N - STRAY) * g.size) / weight);
    const b = Math.sqrt((n * SEAT * ROW) / Math.PI / g.aspect) * 1.08; // depth half-width
    const a = b * g.aspect; // along the river
    crowdMap.uGroups.value[k].set(g.x, g.z, a * 2, b * 2);
    crowdMap.uGroupTurn.value[k] = -g.turn;
    const cand: { x: number; z: number; m: number }[] = [];
    for (let i = -Math.ceil(a / SEAT) - 2; i <= Math.ceil(a / SEAT) + 2; i++) {
      for (let r = -Math.ceil(b / ROW) - 2; r <= Math.ceil(b / ROW) + 2; r++) {
        // (The aisles wander a little from row to row: walked, not ruled.)
        if ((i + Math.round(Math.sin(r * 0.45 + k * 2.1) * 1.4)) % 9 === 0)
          continue;
        // (Every other row shifted half a place, as people settle between
        // those in front, not square behind them.)
        const dx = i * SEAT + (r & 1 ? SEAT * 0.5 : 0);
        const dz = r * ROW + dx * dx * 0.025;
        // (Never on the stones or in the water.)
        if (g.z + dz < stoneWest(g.x + dx) + 3) continue;
        // Uneven round the edge, and thinning toward it: full in the middle,
        // sparser out to the edge, a few sitting apart beyond it.
        const th = Math.atan2(dz / b, dx / a);
        const [p1, p2, amp] = g.lobes;
        const edge =
          1 + amp * Math.sin(2 * th + p1) + amp * 0.6 * Math.sin(3 * th + p2);
        const rr = ((dx / a) ** 2 + (dz / b) ** 2) / (edge * edge);
        cand.push({ x: dx, z: dz, m: rr + rnd() * (0.3 + 1.2 * rr) });
      }
    }
    cand.sort((p, q) => p.m - q.m);
    for (const c of cand.slice(0, n)) {
      // Where each actually sat: near their place, not on it; the whole
      // gathering turned a little to the bank.
      const ct = Math.cos(g.turn),
        stn = Math.sin(g.turn);
      // (Enough that from afar no pattern of rows shows through. In the far
      // gatherings, where only the lights are ever seen, anywhere in their own
      // place: a row there seen end on stacks its lights into a bright streak.)
      const loose = k === nearest() ? 0.7 : 1;
      const x = g.x + c.x * ct - c.z * stn + (rnd() - 0.5) * SEAT * loose;
      const z =
        g.z +
        c.x * stn +
        c.z * ct +
        (rnd() - 0.5) * ROW * loose * (k === nearest() ? 1 : 1.4);
      // Facing the river (figure's +Z to the world's -z), a little turned
      // each, and now and then one turned well round, to a neighbour.
      const turned = rnd() < 0.12 ? (rnd() - 0.5) * 1.8 : 0;
      seats.push({
        x,
        y: groundAt(x, z),
        z,
        yaw: Math.PI + (rnd() - 0.5) * 0.5 + turned,
        group: k,
      });
    }
  });
  for (let i = 0; i < STRAY; ) {
    // Most just outside a gathering's edge; the rest out between two of
    // them, off the line between. Alone, in twos and threes, or a larger
    // knot of up to eight, a row or two deep. (The last of them all out in
    // GAPS, a quarter to each.)
    const inGap = i >= STRAY - GAPS.length * STRAY_GAP;
    const k = inGap
      ? GAPS[
          Math.min(
            GAPS.length - 1,
            Math.floor((i - (STRAY - GAPS.length * STRAY_GAP)) / STRAY_GAP),
          )
        ]
      : Math.floor(rnd() * (GROUPS.length - 1));
    let cx: number, cz: number, group: number;
    if (!inGap && rnd() < 0.6) {
      group = k + (rnd() < 0.5 ? 0 : 1);
      const gv = crowdMap.uGroups.value[group];
      const th = rnd() * Math.PI * 2;
      const out = 0.55 + rnd() * 0.35; // of uGroups' half-size (twice the gathering's)
      cx = GROUPS[group].x + Math.cos(th) * gv.z * out;
      cz = GROUPS[group].z + Math.sin(th) * gv.w * out;
    } else {
      const t = 0.2 + rnd() * 0.6;
      group = t < 0.5 ? k : k + 1;
      cx =
        THREE.MathUtils.lerp(GROUPS[k].x, GROUPS[k + 1].x, t) +
        (rnd() - 0.5) * 8;
      cz =
        THREE.MathUtils.lerp(GROUPS[k].z, GROUPS[k + 1].z, t) +
        (rnd() - 0.5) * 12;
    }
    // (None near the gathering the camera comes down among: its people are
    // drawn in full, these only as lights, and there they would float.)
    const hg = crowdMap.uGroups.value[nearest()];
    if (Math.hypot(cx - hg.x, cz - hg.y) < Math.max(hg.z, hg.w) * 1.1) continue;
    const roll = rnd();
    const together =
      roll < 0.35
        ? 1
        : roll < 0.75
          ? 2 + Math.floor(rnd() * 2)
          : 4 + Math.floor(rnd() * 5);
    for (let j = 0; j < together && i < STRAY; j++, i++) {
      const x = cx + (j % 3) * SEAT * (0.9 + rnd() * 0.3);
      const z = cz + Math.floor(j / 3) * ROW + (rnd() - 0.5) * ROW * 0.5;
      // (Never on the stones or in the water.)
      if (z < stoneWest(x) + 3) continue;
      seats.push({
        x,
        y: groundAt(x, z),
        z,
        yaw: Math.PI + (rnd() - 0.5) * 0.9,
        group,
      });
    }
  }
  // Shuffled, so the contributors' lights are spread through every gathering.
  for (let i = seats.length - 1; i > 0; i--) {
    const k = Math.floor(rnd() * (i + 1));
    [seats[i], seats[k]] = [seats[k], seats[i]];
  }
  // No tree or bush among the gatherings or out in the grass between them,
  // where the people sit: none within a few units of anyone, nor in the band
  // along the bank joining one gathering to the next. (Laid out from the
  // river's edge, the gatherings moved back with it when it widened, in
  // among a few bushes and under trees.)
  if (plantAt && plantSize) {
    const band = (x: number, z: number) => {
      let d = Infinity;
      for (let k = 0; k + 1 < GROUPS.length; k++) {
        const a = GROUPS[k],
          b = GROUPS[k + 1];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.min(
          Math.max(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0),
          1,
        );
        d = Math.min(d, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
      }
      return d;
    };
    const near = new Map<string, Seat[]>();
    const cell = (x: number, z: number) =>
      `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    for (const st of seats) {
      const c = cell(st.x, st.z);
      if (!near.has(c)) near.set(c, []);
      near.get(c)!.push(st);
    }
    const bySeat = (x: number, z: number) => {
      const i = Math.floor(x / 8),
        j = Math.floor(z / 8);
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++)
          for (const st of near.get(`${a},${b}`) ?? [])
            if (Math.hypot(st.x - x, st.z - z) < 6) return true;
      return false;
    };
    const sz = plantSize.array as Float32Array;
    for (let i = 0; i < sz.length; i++) {
      const x = plantAt[i * 3],
        z = plantAt[i * 3 + 2];
      if (x < GROUPS[0].x - 30 || x > GROUPS[GROUPS.length - 1].x + 30)
        continue;
      if (band(x, z) < 14 || bySeat(x, z)) sz[i] = 0;
    }
    plantSize.needsUpdate = true;
  }
  const tmpV = new THREE.Vector3();
  const handAt = (st: Seat, out: THREE.Vector3) =>
    out
      .copy(orbLocal)
      .multiplyScalar(PERSON)
      .applyAxisAngle(up, st.yaw)
      .add(new THREE.Vector3(st.x, st.y, st.z));

  /* The gathering straight across the river from CHORTEN's site, and in it
     the one person the camera comes to: in the front row, near the middle. */
  const hero = GROUPS.reduce(
    (best, g, k) =>
      Math.abs(g.x - foot.x) < Math.abs(GROUPS[best].x - foot.x) ? k : best,
    0,
  );
  const heroSeats = seats.filter((st) => st.group === hero);
  const g0 = GROUPS[hero];
  const front = heroSeats.filter((st) => Math.abs(st.x - g0.x) < 1.5);
  const one = (front.length ? front : heroSeats).reduce((a2, b2) =>
    b2.z < a2.z ? b2 : a2,
  );
  // (The one the camera comes to faces the river: the close shot is framed
  // on that.)
  one.yaw = Math.PI + THREE.MathUtils.clamp(one.yaw - Math.PI, -0.2, 0.2);
  const oneOrb = handAt(one, new THREE.Vector3());
  return { PERSON, figGeo, figGeoFar, figGeoDistant, orbLocal, seats, tmpV, handAt, hero, g0, one, oneOrb };
}
