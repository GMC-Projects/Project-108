/* Effects close to the eye: the fireflies (FLECK_*), and what the pointer stirs (the
   ripples on the river, RIP_*; the leaves on the breeze by day; the pollen trail,
   POLLEN_*). Moved verbatim from chortenScene.ts. buildFireflies is called where the
   fireflies were made (it draws the scenery's dice, srnd); createPointerFx where the
   ripples' patch was made, and its three steps are the frame loop's own blocks, called
   from it in the same order as they stood. The pointer itself (where it is, its sway)
   stays in the scene. */
import * as THREE from "three";
import { bedEdge, groundAt } from "../valley/site";
import { FLECK_VERT, FLECK_FRAG } from "../shaders/crowd";
import { POLLEN_VERT, POLLEN_FRAG, RIP_FRAG, RIP_N } from "../shaders/pointer";
import type { SceneState } from "../chortenScene";
import type { Hex, Layer, RipU, Seat, Shared, Solo, U } from "../world/types";

export function buildFireflies({
  srnd,
  pr,
  hex,
  layer,
  one,
  small,
  SITES,
}: {
  srnd: () => number;
  pr: number;
  hex: Hex;
  layer: Layer;
  one: Seat;
  small: boolean;
  SITES: [number, number, number][];
}) {
  /* ── Close by: the fireflies ── (FLECK_*) */
  const flies = (() => {
    const onLand = (x: number, z: number, bank: "west" | "east") =>
      bank === "west"
        ? z > bedEdge(x, "west") + 0.6
        : z < bedEdge(x, "east") - 0.6;
    const clearOfFeet = (x: number, z: number) =>
      SITES.every(
        ([fx, , fz]) => Math.abs(x - fx) > 1.25 || Math.abs(z - fz) > 1.25,
      );
    const where = (
      cx: number,
      cz: number,
      radius: number,
      bank: "west" | "east",
    ) => {
      for (let tries = 0; tries < 40; tries++) {
        // Thicker toward the middle, thinning out at the edge.
        const r = radius * Math.sqrt(srnd()) * (0.4 + 0.6 * srnd());
        const a = srnd() * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (onLand(x, z, bank) && clearOfFeet(x, z)) return { x, z, r };
      }
      return null;
    };
    const flecks = (
      cx: number,
      cz: number,
      radius: number,
      count: number,
      bank: "west" | "east",
      lift: number,
    ) => {
      const pos: number[] = [];
      const sd: number[] = [];
      for (let i = 0; i < count; i++) {
        const w = where(cx, cz, radius, bank);
        if (!w) continue;
        pos.push(w.x, groundAt(w.x, w.z) + 0.02 + lift * srnd(), w.z);
        sd.push(srnd());
      }
      return {
        position: [new Float32Array(pos), 3] as [Float32Array, number],
        aSeed: [new Float32Array(sd), 1] as [Float32Array, number],
      };
    };
    // (108.bt's grass clumps read as shards and boards here, not grass: the
    // grass round the person the camera comes to is made below, BLADE_*.)
    // The fireflies: a few over the crowd's grass.
    const softU = { value: 1 };
    const flyU = () => ({
      uSize: { value: 0.04 },
      uMaxPx: { value: 9 * pr },
      uFly: { value: 1 },
      uCol: { value: hex(0xc8e66a) },
      uSoft: softU,
    });
    const fly = layer(
      flecks(one.x, one.z, 5, small ? 40 : 80, "west", 0.5),
      FLECK_VERT,
      FLECK_FRAG,
      flyU(),
    ).m;
    // (On trial: more of them, on their own dice, so the scene's other
    // dice fall as they did. `bank` null: either side of the river.)
    const extra = (
      cx: number,
      cz: number,
      radius: number,
      count: number,
      seed: number,
      bank: "west" | "east" | null,
    ) => {
      let sd = seed;
      const rnd = () => {
        sd = (sd * 16807) % 2147483647;
        return (sd - 1) / 2147483646;
      };
      const pos: number[] = [];
      const sds: number[] = [];
      for (let tries = 0; sds.length < count && tries < count * 20; tries++) {
        const r = radius * Math.sqrt(rnd());
        const a = rnd() * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (bank ? !onLand(x, z, bank) : !onLand(x, z, "west") && !onLand(x, z, "east")) continue;
        pos.push(x, groundAt(x, z) + 0.02 + 0.5 * rnd(), z);
        sds.push(rnd());
      }
      return layer(
        {
          position: [new Float32Array(pos), 3],
          aSeed: [new Float32Array(sds), 1],
        },
        FLECK_VERT,
        FLECK_FRAG,
        flyU(),
      ).m;
    };
    const more = extra(one.x, one.z, 5, small ? 25 : 50, 4409, "west");
    return { fly, more, extra };
  })();
  return { flies };
}

export function createPointerFx({
  shadowMaps,
  renderer,
  ripU,
  small,
  shared,
  pr,
  camera,
  pointerGround,
  rayTo,
  pointerNdc,
  bankSink,
  still,
  solo,
  windU,
  scene,
  geometries,
  materials,
}: {
  shadowMaps: THREE.WebGLRenderTarget[];
  renderer: THREE.WebGLRenderer;
  ripU: RipU;
  small: boolean;
  shared: Shared;
  pr: number;
  camera: THREE.PerspectiveCamera;
  pointerGround: (out: THREE.Vector3, reach?: number) => THREE.Vector3 | null;
  rayTo: THREE.Vector3;
  pointerNdc: THREE.Vector2;
  bankSink: (x: number, z: number) => number;
  still: MediaQueryList;
  solo: Solo;
  windU: U<number>;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  const ripHit = new THREE.Vector3();
  /* The ripples' patch (RIP_FRAG): two targets, each step read from one
     and written to the other. Laid where the pointer first touches the
     water, its size by how far off that is (a little over the square root,
     so ripples are larger in the world far off, where at a finger's size
     they would be lost, yet smaller on screen than close by); kept while it
     moves, shifted under the water to keep the pointer near its middle;
     carried downstream with the current; laid afresh once all is still. */
  const ripOpts = {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    anisotropy: 8,
  } as const;
  let ripRead = new THREE.WebGLRenderTarget(RIP_N, RIP_N, ripOpts);
  let ripWrite = new THREE.WebGLRenderTarget(RIP_N, RIP_N, ripOpts);
  shadowMaps.push(ripRead, ripWrite);
  const ripMat = new THREE.ShaderMaterial({
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: RIP_FRAG,
    uniforms: {
      uPrev: { value: null as THREE.Texture | null },
      uShift: { value: new THREE.Vector2() },
      uA: { value: new THREE.Vector4() },
      uB: { value: new THREE.Vector4() },
      uDamp: { value: 0.985 },
    },
    depthTest: false,
    depthWrite: false,
  });
  materials.push(ripMat);
  const ripScene = new THREE.Scene();
  const ripQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ripMat);
  ripQuad.frustumCulled = false;
  ripScene.add(ripQuad);
  geometries.push(ripQuad.geometry);
  const ripCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let ripOn = false;
  let ripStill = 0; // seconds since the pointer last touched it
  let ripRest = 0; // seconds since its last touch while resting
  let ripNext = 1.5; // and until the next
  let ripSteps = 0;
  const ripLast = new THREE.Vector2(); // the pointer's last touch, in the patch
  let ripHad = false;
  const ripStep = (n: number, stamp: boolean, damp = 0.985) => {
    const u = ripMat.uniforms;
    u.uDamp.value = damp;
    const prev = renderer.getRenderTarget();
    for (let i = 0; i < n; i++) {
      u.uPrev.value = ripRead.texture;
      if (!stamp || i > 0) u.uA.value.w = 0;
      renderer.setRenderTarget(ripWrite);
      renderer.render(ripScene, ripCam);
      [ripRead, ripWrite] = [ripWrite, ripRead];
      u.uShift.value.set(0, 0);
    }
    renderer.setRenderTarget(prev);
    ripU.uRipple.value = ripRead.texture;
  };
  const RIP_LOW = 24; // the camera's height over the ground below which they are whole
  const RIP_HIGH = 32; // and above which there are none
  const RIP_FADE = 120; // units from the camera the touches begin to fade
  const RIP_FAR = 170; // and beyond which there are none
  const RIP_RATE = 40; // steps a second

  /* Leaves on the breeze, by day, as 108.bt's: a few dozen carried past
     the camera, in the air a few units before it (by day it stands some way
     up over the meadow, the ground before it out of the picture), on the
     same gusts the
     grass bends to (WIND's windOff), turning slowly, lifted a little by each
     gust and skimming the grass between; one gone out of the box starts
     again on its upwind side. The pointer blows them aside. A little larger
     than a real leaf: the valley is drawn so large that one true to size is
     under a pixel from any of its shots. */
  const LEAF_N = small ? 8 : 18;
  const LEAF_SIZE = 0.022;
  const LEAF_SPAN = 1.6; // the box's half-width, units
  const LEAF_AHEAD = 2.6; // its centre, units along the view
  const leafDir = new THREE.Vector2(0.2, 1).normalize(); // (WIND's)
  const leafSide = new THREE.Vector2(-leafDir.y, leafDir.x);
  const leafGust = (x: number, z: number, t: number) => {
    const g = 0.5 + 0.5 * Math.sin((x * leafDir.x + z * leafDir.y) * 2.8 - t * 1.3);
    return g * g;
  };
  const leafGeo = (() => {
    // A pointed leaf, cupped a little along its length, so it catches the
    // light as it turns rather than reading as a flat card.
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.5);
    shape.bezierCurveTo(0.32, -0.3, 0.3, 0.2, 0, 0.5);
    shape.bezierCurveTo(-0.3, 0.2, -0.32, -0.3, 0, -0.5);
    const g = new THREE.ShapeGeometry(shape, 6);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -0.35 * pos.getX(i) * pos.getX(i));
    g.computeVertexNormals();
    g.scale(LEAF_SIZE, LEAF_SIZE, LEAF_SIZE);
    return g;
  })();
  geometries.push(leafGeo);
  // (Coloured outright, by day: lit, they took none of the scene's light
  // and drifted through as black specks, read as flies.)
  const leafMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  materials.push(leafMat);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_N);
  leaves.frustumCulled = false;
  leaves.visible = false;
  scene.add(leaves);
  const leafCols = ["#6F8A34", "#8FA23F", "#B4A74A", "#C8A24A", "#8C6A3C"].map((c) => new THREE.Color(c));
  const leafState = Array.from({ length: LEAF_N }, (_, i) => {
    leaves.setColorAt(i, leafCols[i % leafCols.length].clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.08));
    return {
      pos: new THREE.Vector3(),
      push: new THREE.Vector3(),
      speed: 0,
      phase: 0,
      spin: new THREE.Vector3(0, 1, 0),
      rate: 0,
      scale: 1,
      placed: false,
    };
  });
  leaves.instanceColor!.needsUpdate = true;
  const leafAt = new THREE.Vector3();
  const leafFwd = new THREE.Vector3();
  const leafSpawn = (leaf: (typeof leafState)[number], anywhere: boolean) => {
    // On the box's upwind side, anywhere across it; or anywhere in it.
    const along = anywhere ? (Math.random() * 2 - 1) * LEAF_SPAN : -LEAF_SPAN;
    const across = (Math.random() * 2 - 1) * LEAF_SPAN;
    const x = leafAt.x + leafDir.x * along + leafSide.x * across;
    const z = leafAt.z + leafDir.y * along + leafSide.y * across;
    leaf.pos.set(x, Math.max(groundAt(x, z) + 0.02, leafAt.y + (Math.random() - 0.5) * 1.4), z);
    leaf.push.set(0, 0, 0);
    leaf.speed = 0.55 + Math.random() * 0.7;
    leaf.phase = Math.random() * Math.PI * 2;
    // (Turning mostly about the upright: about any axis, some flipped edge
    // on, over and over, and read as wings.)
    leaf.spin.set((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3).normalize();
    leaf.rate = 0.16 + Math.random() * 0.22;
    leaf.scale = 0.7 + Math.random() * 0.6;
    leaf.placed = true;
  };
  let leafShow = 0;
  const leafQ = new THREE.Quaternion();
  const leafScale = new THREE.Vector3();
  const leafM = new THREE.Matrix4();
  const leafRay = new THREE.Vector3();
  const leafTo = new THREE.Vector3();

  // The pointer's trail over the meadow (POLLEN_*): a ring of specks, the
  // oldest given again as new ones are kicked up.
  const POLLEN_N = small ? 200 : 400;
  const POLLEN_NEAR = 14; // units: the trail's reach by night, the camera down by the gathering
  const POLLEN_END = 55; // and once the stone stands, the camera higher
  const pollenPos = new Float32Array(POLLEN_N * 3);
  const pollenVel = new Float32Array(POLLEN_N * 3);
  const pollenBirth = new Float32Array(POLLEN_N).fill(-100);
  const pollenSize = new Float32Array(POLLEN_N);
  const pollenCol = new Float32Array(POLLEN_N * 3);
  const pollenGeo = new THREE.BufferGeometry();
  const pollenAttr = {
    position: new THREE.BufferAttribute(pollenPos, 3).setUsage(THREE.DynamicDrawUsage),
    aVel: new THREE.BufferAttribute(pollenVel, 3).setUsage(THREE.DynamicDrawUsage),
    aBirth: new THREE.BufferAttribute(pollenBirth, 1).setUsage(THREE.DynamicDrawUsage),
    aSize: new THREE.BufferAttribute(pollenSize, 1).setUsage(THREE.DynamicDrawUsage),
    aCol: new THREE.BufferAttribute(pollenCol, 3).setUsage(THREE.DynamicDrawUsage),
  };
  for (const [name, a] of Object.entries(pollenAttr)) pollenGeo.setAttribute(name, a);
  geometries.push(pollenGeo);
  const pollenMat = new THREE.ShaderMaterial({
    vertexShader: POLLEN_VERT,
    fragmentShader: POLLEN_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // (As 108.bt's, no more than four points across: larger, near the lens,
    // they read as blobs and drew the eye.)
    uniforms: { uTime: shared.uTime, uScale: shared.uScale, uShow: { value: 0 }, uPx: { value: 3 * pr } },
  });
  materials.push(pollenMat);
  const pollen = new THREE.Points(pollenGeo, pollenMat);
  pollen.frustumCulled = false;
  pollen.visible = false;
  scene.add(pollen);
  let pollenNext = 0;
  let pollenHad = false;
  const pollenLast = new THREE.Vector3();
  const pollenHit = new THREE.Vector3();
  const RIP_FLOW = 0.5; // units a second downstream (+x)
  // Each frame, in this order, from the scene's frame(): its own blocks, moved verbatim.
  const stepRipples = (s: SceneState, pointerOn: boolean, pointerMoved: boolean) => {
        // Over the river, moving, it touches the water: a ring at a time as
        // it goes, sized to how far off it is, so they read alike near and
        // far. (groundAt is the meadow's level over the bed; the water lies
        // its BED_DROP lower, so the ray is followed on down to it.)
        {
          const dt = s.dt > 0 ? s.dt : 1 / 60;
          let g: THREE.Vector3 | null = pointerOn ? pointerGround(ripHit, 3000) : null;
          if (g && !(g.z > bedEdge(g.x, "east") && g.z < bedEdge(g.x, "west") && bankSink(g.x, g.z) > 1.3)) g = null;
          if (g) {
            // (groundAt is the meadow's level over the bed; the water lies
            // its BED_DROP lower, so the ray is followed on down to it.)
            for (let k = 0; k < 2; k++) {
              const lift = (g.y - (groundAt(g.x, g.z) - 1.8)) / Math.max(-rayTo.y, 0.05);
              g.addScaledVector(rayTo, lift);
            }
          }
          // (Only once the camera is down by the river, a few metres over
          // the meadow, from the night's low pass along it on: none from
          // high over the valley. Then over all the water in view, but for
          // its farthest reach. By the water's distance alone, the near
          // strip of the low pass rippled and the rest of it, further up the
          // same river, did not.)
          const camUp = camera.position.y - groundAt(camera.position.x, camera.position.z);
          // (Once the night's way down is done the camera stays by the
          // river to the end, though it lifts some metres to follow the
          // lights along it: from there on, on throughout.)
          const ripDown = s.night >= 1 ? 1 : 1 - THREE.MathUtils.smoothstep(camUp, RIP_LOW, RIP_HIGH);
          const ripNear = g
            ? ripDown *
              (1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(g), RIP_FADE, RIP_FAR))
            : 0;
          if (ripNear <= 0) g = null;
          const box = ripU.uRipBox.value;
          ripStill += dt;
          if (g && (!ripOn || ripStill > 5)) {
            box.z = THREE.MathUtils.clamp(5 * Math.pow(camera.position.distanceTo(g), 0.55), 10, 130);
            box.x = g.x - box.z / 2;
            box.y = g.z - box.z / 2;
            ripMat.uniforms.uA.value.w = 0;
            ripStep(2, false, 0);
            ripOn = true;
            ripHad = false;
          }
          const u = ripMat.uniforms;
          let stamp = false;
          if (ripOn) {
            box.x += RIP_FLOW * dt;
            if (g) {
              // Kept near the pointer: moved under the water a whole
              // number of texels when it strays from the middle.
              const tx = Math.round(((g.x - box.x) / box.z - 0.5) * RIP_N);
              const tz = Math.round(((g.z - box.y) / box.z - 0.5) * RIP_N);
              if (Math.abs(tx) > RIP_N * 0.12 || Math.abs(tz) > RIP_N * 0.12) {
                u.uShift.value.set(tx, tz);
                box.x += (tx / RIP_N) * box.z;
                box.y += (tz / RIP_N) * box.z;
                ripLast.x -= tx / RIP_N;
                ripLast.y -= tz / RIP_N;
              }
              const at = new THREE.Vector2((g.x - box.x) / box.z, (g.z - box.y) / box.z);
              const r = 2.5 / RIP_N;
              if (pointerMoved && !ripHad) {
                // (Coming onto the water moving: no touch of its own, which
                // began each wake with a ring stronger than the wake.)
                ripStill = 0;
                ripRest = 0;
              } else if (pointerMoved) {
                // Moving: pressed along its way since the last frame,
                // harder the faster it goes, so it draws a wake.
                const speed = at.distanceTo(ripLast) / dt;
                u.uA.value.set(ripLast.x, ripLast.y, r * 2.2, THREE.MathUtils.clamp(speed * 0.2, 0.012, 0.055) * ripNear);
                u.uB.value.set(at.x, at.y, 0, 0);
                stamp = true;
                ripStill = 0;
                ripRest = 0;
              } else {
                // Resting on the water: a light, broad touch now and then,
                // each a little aside of the last, at no set beat and no
                // set strength, as a drip falls.
                ripRest += dt;
                if (ripRest > (ripHad ? ripNext : 0.4)) {
                  ripNext = 1.3 + Math.random() * 0.9;
                  const jx = at.x + ((Math.random() - 0.5) * 3) / RIP_N;
                  const jz = at.y + ((Math.random() - 0.5) * 3) / RIP_N;
                  u.uA.value.set(jx, jz, r * 2.4, 0.35 * (0.7 + 0.3 * Math.random()) * ripNear);
                  u.uB.value.set(jx, jz, 0, 0);
                  stamp = true;
                  ripStill = 0;
                  ripRest = 0;
                }
              }
              ripLast.copy(at);
              ripHad = true;
            } else ripHad = false;
            ripSteps += dt * RIP_RATE;
            const n = Math.min(4, Math.floor(ripSteps));
            ripSteps -= n;
            if (n > 0 || stamp || u.uShift.value.lengthSq() > 0) ripStep(Math.max(n, 1), stamp);
            if (ripStill > 6) ripOn = false;
          }
          box.w = ripOn ? 1 : 0;
        }
  };
  const stepLeaves = (s: SceneState, pointerOn: boolean) => {
        // The leaves: by day only, out of the maroon, the camera down in
        // the meadow, faded in and out.
        {
          const dt = s.dt > 0 ? s.dt : 1 / 60;
          const camUp = camera.position.y - groundAt(camera.position.x, camera.position.z);
          const want =
            still.matches
              ? 0
              : THREE.MathUtils.smoothstep(s.daylight, 0.5, 0.8) *
                (1 - solo.uSolo.value) *
                (1 - THREE.MathUtils.smoothstep(camUp, 8, 12));
          leafShow += (want - leafShow) * (1 - Math.exp(-dt * 1.5));
          leaves.visible = leafShow > 0.01;
          if (leaves.visible) {
            camera.getWorldDirection(leafFwd);
            leafAt.copy(camera.position).addScaledVector(leafFwd, LEAF_AHEAD);
            const t = s.time;
            const w = windU.value;
            // (The pointer's ray, to blow aside the leaves near it.)
            const pointing = pointerOn;
            if (pointing) leafRay.set(pointerNdc.x, pointerNdc.y, 0.5).unproject(camera).sub(camera.position).normalize();
            leafState.forEach((leaf, i) => {
              if (!leaf.placed) leafSpawn(leaf, true);
              const gust = leafGust(leaf.pos.x, leaf.pos.z, t);
              const drift = (0.16 + 0.55 * gust) * leaf.speed * w;
              leaf.pos.x += (leafDir.x * drift + leafSide.x * Math.sin(t * 0.5 + leaf.phase) * 0.05) * dt;
              leaf.pos.z += (leafDir.y * drift + leafSide.y * Math.sin(t * 0.5 + leaf.phase) * 0.05) * dt;
              // Bobbing on the air, lifted by the gusts, settling between.
              leaf.pos.y += (Math.sin(t * 1.1 + leaf.phase) * 0.06 + (gust - 0.35) * 0.1) * w * dt;
              if (pointing) {
                leafTo.subVectors(leaf.pos, camera.position);
                const along = leafTo.dot(leafRay);
                leafTo.addScaledVector(leafRay, -along);
                const d = leafTo.length();
                const reach = 0.12 + along * 0.02;
                if (along > 0 && d < reach) leaf.push.addScaledVector(leafTo.normalize(), ((reach - d) / reach) * 0.9 * dt);
              }
              leaf.pos.addScaledVector(leaf.push, dt);
              leaf.push.multiplyScalar(Math.exp(-dt * 2.5));
              const floor = groundAt(leaf.pos.x, leaf.pos.z) + 0.006;
              // (On the ground a leaf skims rather than sinks.)
              if (leaf.pos.y < floor) leaf.pos.y = floor;
              if (leaf.pos.y > leafAt.y + 0.8) leaf.pos.y -= 0.03 * dt;
              // Out of the box: again on its upwind side.
              const rx = leaf.pos.x - leafAt.x, rz = leaf.pos.z - leafAt.z;
              const a = rx * leafDir.x + rz * leafDir.y, c = rx * leafSide.x + rz * leafSide.y;
              const off = a < -LEAF_SPAN * 1.3 || Math.abs(c) > LEAF_SPAN * 1.2 || Math.abs(leaf.pos.y - leafAt.y) > 1.4;
              if (a > LEAF_SPAN || off) leafSpawn(leaf, off);
              leafQ.setFromAxisAngle(leaf.spin, t * leaf.rate * (0.6 + gust) + leaf.phase);
              leafScale.setScalar(leaf.scale * leafShow);
              leafM.compose(leaf.pos, leafQ, leafScale);
              leaves.setMatrixAt(i, leafM);
            });
            leaves.instanceMatrix.needsUpdate = true;
          }
        }
  };
  const stepPollen = (s: SceneState, pointerOn: boolean, gatherNow: number) => {
        // The pointer's trail over the meadow, only on the ground near the
        // eye, as 108.bt's: by night once the camera is down by the
        // gathering, out to POLLEN_NEAR, until the lights rise; again once
        // CHORTEN's stone stands, out to POLLEN_END, the camera higher. Specks
        // spaced by how far it moved, so the trail is even at any speed, and
        // a jump (a scroll, the page crossed) starts anew.
        {
          const down = THREE.MathUtils.smoothstep(s.night, 0.55, 0.6) * (1 - THREE.MathUtils.smoothstep(gatherNow, 0, 0.03));
          const built = THREE.MathUtils.smoothstep(s.stone, 0.9, 1);
          const reach = built > 0 ? POLLEN_END : POLLEN_NEAR;
          const show = still.matches ? 0 : Math.max(down, built) * (1 - solo.uSolo.value);
          // (By day a little stronger: faint gold on sunlit grass was lost.)
          pollenMat.uniforms.uShow.value = show * THREE.MathUtils.lerp(1, 1.7, s.daylight);
          pollen.visible = show > 0.01;
          let g: THREE.Vector3 | null = show > 0.1 && pointerOn ? pointerGround(pollenHit, 3000) : null;
          // (Off only where the ground falls to the river: the bed's outer
          // edges take in meadow by it, and there the trail never showed.)
          if (g && bankSink(g.x, g.z) > 0.3) g = null;
          const gFar = g ? camera.position.distanceTo(g) : 0;
          if (g && gFar > reach) g = null;
          if (g) {
            const far = gFar;
            // (Fading out toward the reach, not stopping at a line.)
            const fade = 1 - THREE.MathUtils.smoothstep(far, reach * 0.7, reach);
            const k = THREE.MathUtils.clamp(far / 10, 0.1, 4);
            const gap = Math.max(0.004, far * 0.0045);
            const moved = pollenHad ? pollenLast.distanceTo(g) : 0;
            if (pollenHad && moved < far * 0.25) {
              const n = Math.min(24, Math.floor(moved / gap));
              const now = shared.uTime.value as number;
              for (let m = 1; m <= n; m++) {
                const f = m / n;
                const i = pollenNext++ % POLLEN_N;
                const j = i * 3;
                pollenPos[j] = THREE.MathUtils.lerp(pollenLast.x, g.x, f) + (Math.random() - 0.5) * 0.06 * k;
                pollenPos[j + 1] = THREE.MathUtils.lerp(pollenLast.y, g.y, f) + (0.04 + Math.random() * 0.12) * k;
                pollenPos[j + 2] = THREE.MathUtils.lerp(pollenLast.z, g.z, f) + (Math.random() - 0.5) * 0.06 * k;
                pollenVel[j] = (Math.random() - 0.5) * 0.14 * k;
                pollenVel[j + 1] = (0.08 + Math.random() * 0.19) * k;
                pollenVel[j + 2] = (Math.random() - 0.5) * 0.14 * k;
                pollenBirth[i] = now;
                // A size in the world, so they are larger close by and finer
                // further off; larger after the stone stands, the camera
                // higher. (Faded toward the reach by size.)
                pollenSize[i] = (built > 0 ? THREE.MathUtils.lerp(0.024, 0.04, s.daylight) : 0.01) * (0.7 + Math.random() * 0.6) * (0.4 + 0.6 * fade);
                pollenCol[j] = 0.68 + Math.random() * 0.22;
                pollenCol[j + 1] = 0.64 + Math.random() * 0.24;
                pollenCol[j + 2] = 0.29 + Math.random() * 0.22;
              }
              if (n) for (const a of Object.values(pollenAttr)) a.needsUpdate = true;
              if (n || !pollenHad) pollenLast.copy(g);
            } else pollenLast.copy(g);
            pollenHad = true;
          } else pollenHad = false;
        }
  };
  // (ripScene, drawn on its own: for the warm-up, core/warm.ts.)
  return { stepRipples, stepLeaves, stepPollen, ripScene };
}
