/* The Mau Chhu's banks in the land's mesh. Moved verbatim from chortenScene.ts. */
import * as THREE from "three";

/* The land's mesh made finer along the Mao Chhu's banks, so TERRAIN_VERT's
   cut (sinkAt) is a step and not a ramp ten metres wide: each of the mesh's
   two-unit triangles on the stone short of the deep water, and a ring of
   them round it, split `n` ways along each side, their new points laid on
   the old surface (TERRAIN_VERT sinks them). The ring keeps the split ones'
   edges on level grass or deep water, where the sink is even and no crack
   opens against an unsplit neighbour. `bank` is bank.webp's pixels. */
function refineBanks(g: THREE.BufferGeometry, bank: ImageData, n: number) {
  const pos = g.getAttribute("position"),
    nor = g.getAttribute("normal"),
    col = g.getAttribute("color");
  const idx = g.index!;
  const tris = idx.count / 3;
  // (bank.webp over uRiverBox, x -130 to 880, z -180 to 75.)
  const into = (x: number, z: number) => {
    const i = Math.floor(((x + 130) / 1010) * bank.width),
      j = Math.floor(((z + 180) / 255) * bank.height);
    if (i < 0 || i >= bank.width || j < 0 || j >= bank.height) return -1;
    const k = (j * bank.width + i) * 4;
    // (-1 off the map; 0 on grass; 2 in deep water; 1 on the bank.)
    return bank.data[k] === 0
      ? 0
      : bank.data[k + 2] === 0 && bank.data[k] > 20
        ? 2
        : 1;
  };
  const near = new Uint8Array(pos.count);
  const corner = (t: number, c: number) => idx.getX(t * 3 + c);
  for (let t = 0; t < tris; t++) {
    let on = false;
    for (let s = 0; s <= 4 && !on; s++)
      for (let r = 0; r <= 4 - s && !on; r++) {
        const a = corner(t, 0),
          b = corner(t, 1),
          c = corner(t, 2),
          w = 1 - (s + r) / 4;
        const x =
          pos.getX(a) * w + pos.getX(b) * (s / 4) + pos.getX(c) * (r / 4);
        const z =
          pos.getZ(a) * w + pos.getZ(b) * (s / 4) + pos.getZ(c) * (r / 4);
        on = into(x, z) === 1;
      }
    if (on) for (let c = 0; c < 3; c++) near[corner(t, c)] = 1;
  }
  // How many ways to split each: the mesh's two-unit cells `n`, its five-by-two
  // ones beyond (the river's far reaches) twice that, so the points of either
  // fall on a shared lattice; 0, not split.
  const split = (t: number) => {
    const a = corner(t, 0),
      b = corner(t, 1),
      c = corner(t, 2);
    if (!near[a] && !near[b] && !near[c]) return 0;
    const span = Math.max(
      Math.abs(pos.getX(a) - pos.getX(b)),
      Math.abs(pos.getX(a) - pos.getX(c)),
      Math.abs(pos.getZ(a) - pos.getZ(b)),
      Math.abs(pos.getZ(a) - pos.getZ(c)),
    );
    // (Within a tenth: Draco's quantising leaves the mesh's points a little off its grid.)
    return Math.abs(span - 2) < 0.1 ? n : Math.abs(span - 5) < 0.1 ? n * 2 : 0;
  };
  const cs = col.itemSize;
  const P: number[] = [],
    N: number[] = [],
    C: number[] = [];
  for (let v = 0; v < pos.count; v++) {
    P.push(pos.getX(v), pos.getY(v), pos.getZ(v));
    N.push(nor.getX(v), nor.getY(v), nor.getZ(v));
    for (let i = 0; i < cs; i++) C.push(col.getComponent(v, i));
  }
  const out: number[] = [];
  const at = new Map<number, number>();
  const key = (x: number, z: number) =>
    Math.round(x * 16 + 16000) * 100000 + Math.round(z * 16 + 16000);
  for (let v = 0; v < pos.count; v++) at.set(key(pos.getX(v), pos.getZ(v)), v);
  for (let t = 0; t < tris; t++) {
    const a = corner(t, 0),
      b = corner(t, 1),
      c = corner(t, 2);
    const n = split(t);
    if (!n) {
      out.push(a, b, c);
      continue;
    }
    const vert = (s: number, r: number) => {
      const w = 1 - (s + r) / n,
        u = s / n,
        q = r / n;
      const x = pos.getX(a) * w + pos.getX(b) * u + pos.getX(c) * q;
      const z = pos.getZ(a) * w + pos.getZ(b) * u + pos.getZ(c) * q;
      const k = key(x, z);
      let v = at.get(k);
      if (v === undefined) {
        v = P.length / 3;
        at.set(k, v);
        P.push(x, pos.getY(a) * w + pos.getY(b) * u + pos.getY(c) * q, z);
        for (let i = 0; i < 3; i++)
          N.push(
            nor.getComponent(a, i) * w +
              nor.getComponent(b, i) * u +
              nor.getComponent(c, i) * q,
          );
        for (let i = 0; i < cs; i++)
          C.push(
            col.getComponent(a, i) * w +
              col.getComponent(b, i) * u +
              col.getComponent(c, i) * q,
          );
      }
      return v;
    };
    for (let s = 0; s < n; s++)
      for (let r = 0; r < n - s; r++) {
        out.push(vert(s, r), vert(s + 1, r), vert(s, r + 1));
        if (r < n - s - 1)
          out.push(vert(s + 1, r), vert(s + 1, r + 1), vert(s, r + 1));
      }
  }
  const f = new THREE.BufferGeometry();
  f.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  f.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  f.setAttribute("color", new THREE.Float32BufferAttribute(C, cs));
  f.setIndex(out);
  f.computeBoundingSphere();
  f.computeBoundingBox();
  return f;
}

export { refineBanks };
