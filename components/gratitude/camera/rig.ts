/* The camera's way: the valley view and the close shot, the night's one path down the
   valley to the person and how the scroll is spent along it (nightAt), the first light's
   way for the camera to ride with, the release, the ending's shot, and shot(), which
   places it for the story's state. Moved verbatim from chortenScene.ts; the frame loop
   there still eases the camera onto these each frame (its one follow). Also points the
   noon sun from the ending's shot (noonSun, passed in) before the trees' shade is built.
   shot() takes the lights' gather and descend as arguments, straight from the scroll
   (step 2a: they were eased at 3/s before). */
import * as THREE from "three";
import { groundAt } from "../valley/site";
import { JOINF, FL, PAN } from "../lights/timing";
import type { Seat } from "../world/types";

export function createRig({
  foot,
  one,
  PERSON,
  up,
  C0,
  T0,
  oneOrb,
  rand,
  firstJ,
  mandC,
  ribbon,
  lookUp,
  allFeet,
  noonSun,
  CHORTEN_H,
  CHORTEN_SITE,
}: {
  foot: THREE.Vector3;
  one: Seat;
  PERSON: number;
  up: THREE.Vector3;
  C0: THREE.Vector3;
  T0: THREE.Vector3;
  oneOrb: THREE.Vector3;
  rand: Float32Array;
  firstJ: number;
  mandC: THREE.Vector3;
  ribbon: THREE.Vector3[];
  lookUp: THREE.Vector3;
  allFeet: THREE.Vector3[];
  noonSun: THREE.Vector3;
  CHORTEN_H: number;
  CHORTEN_SITE: number;
}) {
  /* ── Camera ──
     The valley view: from downstream and above, looking back up the valley at
     the middle of the row. The close shot: across the water from CHORTEN. */
  const closeEye = new THREE.Vector3();
  const closeAt = new THREE.Vector3(
    foot.x + 0.5,
    foot.y + CHORTEN_H * 0.28,
    foot.z - 2,
  );
  const wantEye = new THREE.Vector3();
  const orbitEye = new THREE.Vector3();
  const orbitAt = new THREE.Vector3();
  const wantAt = new THREE.Vector3();

  /* Then down among them (approach), to one person in the front row near the
     middle: from in front and a little to one side, at the height of their
     eyes, a metre or so away, as the photographs of the night were taken. */
  const onePos = new THREE.Vector3(one.x, one.y, one.z);
  // A point on that person, from their own metres (+z the way they face).
  const onBody = (x: number, y: number, z: number) =>
    new THREE.Vector3(x, y, z)
      .multiplyScalar(PERSON)
      .applyAxisAngle(up, one.yaw)
      .add(onePos);

  // The close shot is on the orb and the face bowed over it: a little above
  // the orb, to one side, aimed between the two.
  // In profile, as the photographs of the night have them: the face bowed
  // to the orb in the hands, both lit by it.
  const CLOSE = onBody(-1.0, 0.72, 1.05);
  const closeLook = onBody(0, 0.57, 0.28);
  /* The whole night as one way, from the opening's view down the valley and
     in to the one person's orb: the camera's a single curve, and its aim one
     move from the row to the person, each turning one way only. The last of
     it is a push in along the close shot's own line of sight, so the shot
     arrives without a turn; the way down the valley bends onto that line in
     one arc. (Threaded through the old beats, a look across at the site, a
     stop in front of the gathering, a point before the person, then their
     side, the view swung left and back right four times, nearly two hundred
     degrees for fifty.) NIGHT_WIDE: where the way leaves the valley's glide
     and comes down onto the line. */
  /* The way in: a spiral onto the person (a logarithmic one, a bird's as it
     comes in to land on a branch), from the opening's place to the close
     shot's: round them at one even rate while the distance falls by the
     same share at every step, so the picture turns at one rate and moves at
     one pace the whole way, each turning one way only. Looking at them
     throughout, after a short blend out of the opening's view. (A circle's
     arc turned evenly by distance, so the turning all came high up at the
     start and almost none in the long last stretch near the ground; a
     straight push in after a turn had the same fault; threaded through
     waypoints, the view snaked.) NIGHT_WIDE: from here on, in among the
     people. */
  const NIGHT_WIDE = 0.6;
  const spiral = (() => {
    const r0 = Math.hypot(C0.x - closeLook.x, C0.z - closeLook.z);
    const r1 = Math.hypot(CLOSE.x - closeLook.x, CLOSE.z - closeLook.z);
    const th0 = Math.atan2(C0.z - closeLook.z, C0.x - closeLook.x);
    let th1 = Math.atan2(CLOSE.z - closeLook.z, CLOSE.x - closeLook.x);
    // (The shorter way round.)
    while (th1 - th0 > Math.PI) th1 -= 2 * Math.PI;
    while (th1 - th0 < -Math.PI) th1 += 2 * Math.PI;
    const e0 = Math.atan2(C0.y - closeLook.y, r0);
    const e1 = Math.atan2(CLOSE.y - closeLook.y, r1);
    return { r0, r1, th0, th1, e0, e1 };
  })();
  const nightEye = {
    getPoint: (u: number, out: THREE.Vector3) => {
      const r = spiral.r0 * Math.pow(spiral.r1 / spiral.r0, u);
      const th = spiral.th0 + (spiral.th1 - spiral.th0) * u;
      const e = spiral.e0 + (spiral.e1 - spiral.e0) * u;
      return out.set(
        closeLook.x + Math.cos(th) * r,
        closeLook.y + Math.tan(e) * r,
        closeLook.z + Math.sin(th) * r,
      );
    },
  };
  // (From the opening's aim, at the row, onto the person over the first
  // NIGHT_ONTO of the way, turning the same way as the spiral then does.)
  const NIGHT_ONTO = 0.65;
  const aimOpen = T0.clone().sub(C0).normalize();
  const aimEye = new THREE.Vector3();
  const aimTo = new THREE.Vector3();
  const nightAim = {
    getPoint: (u: number, out: THREE.Vector3) => {
      nightEye.getPoint(u, aimEye);
      aimTo.subVectors(closeLook, aimEye);
      const d = Math.max(aimTo.length(), CLOSE.distanceTo(closeLook));
      aimTo
        .normalize()
        .lerp(aimOpen, 1 - THREE.MathUtils.smoothstep(u, 0, NIGHT_ONTO))
        .normalize();
      return out.copy(aimEye).addScaledVector(aimTo, d);
    },
  };
  /* Paced by how fast it looks, not by how far it goes: the same distance
     sweeps the ground past ten times faster four metres up than seventy, so
     taken evenly by distance it crept along the valley and then plunged in.
     Along the way, how far the picture turns for each step: the camera's
     move over the distance to what it sees (the aim, or the ground under it,
     whichever is nearer) and the aim's own turn. The scroll is spent evenly
     on that (nightAt), eased in and out over the first and last NIGHT_EASE. */
  const NIGHT_EASE = 0.16;
  const nightPace = (() => {
    const N = 2400;
    const cum = new Float32Array(N + 1);
    const p = new THREE.Vector3(),
      a = new THREE.Vector3(),
      pp = new THREE.Vector3(),
      dir = new THREE.Vector3(),
      pdir = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      nightEye.getPoint(i / N, p);
      nightAim.getPoint(i / N, a);
      dir.subVectors(a, p);
      const d = dir.length();
      dir.divideScalar(d);
      if (i > 0) {
        const h = Math.max(0.3, p.y - groundAt(p.x, p.z));
        cum[i] =
          cum[i - 1] +
          p.distanceTo(pp) / Math.min(d, 3 * h) +
          dir.angleTo(pdir);
      }
      pp.copy(p);
      pdir.copy(dir);
    }
    for (let i = 0; i <= N; i++) cum[i] /= cum[N];
    return cum;
  })();
  // The scroll's share eased at the two ends: its pace rising and falling
  // smoothly over NIGHT_EASE, even between.
  const nightEase = (() => {
    const N = 512;
    const cum = new Float32Array(N + 1);
    for (let i = 1; i <= N; i++) {
      const x = (i - 0.5) / N;
      cum[i] =
        cum[i - 1] +
        THREE.MathUtils.smoothstep(x, 0, NIGHT_EASE) *
          (1 - THREE.MathUtils.smoothstep(x, 1 - NIGHT_EASE, 1));
    }
    for (let i = 0; i <= N; i++) cum[i] /= cum[N];
    return cum;
  })();
  // A table's value at x (0..1), and the x at which a rising table reaches v.
  const tableAt = (t: Float32Array, x: number) => {
    const f = THREE.MathUtils.clamp(x, 0, 1) * (t.length - 1);
    const i = Math.min(t.length - 2, Math.floor(f));
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };
  const tableFind = (t: Float32Array, v: number) => {
    let lo = 0,
      hi = t.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (t[mid] < v) lo = mid;
      else hi = mid;
    }
    return (lo + (v - t[lo]) / Math.max(1e-9, t[hi] - t[lo])) / (t.length - 1);
  };
  const nightAt = (night: number) =>
    tableFind(nightPace, tableAt(nightEase, night));
  /* The first light's own way, as CROWD_VERT moves it (first = 1), so the
     camera can follow it: up out of the hands to the mandala's centre, and
     later down from there to the foundation. */
  const cubic = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    k: number,
    out: THREE.Vector3,
  ) => {
    const m = 1 - k;
    return out
      .copy(a)
      .multiplyScalar(m * m * m)
      .addScaledVector(b, 3 * m * m * k)
      .addScaledVector(c, 3 * m * k * k)
      .addScaledVector(d, k * k * k);
  };
  const firstLift = oneOrb
    .clone()
    .add(new THREE.Vector3(0, 6 + rand[firstJ] * 4, 0));
  const firstUnder = mandC.clone().add(new THREE.Vector3(0, -3, 0));
  const firstUp = (g: number, out: THREE.Vector3) =>
    cubic(
      oneOrb,
      firstLift,
      firstUnder,
      mandC,
      Math.pow(THREE.MathUtils.smoothstep(g, PAN, PAN + 0.4), 1.6),
      out,
    );
  // How far along the ribbon its head is (the first light down, aOrder 1,
  // as CROWD_VERT has it: JOINF and FL), and where.
  const headAlong = (d: number) =>
    THREE.MathUtils.clamp(
      (THREE.MathUtils.smoothstep(d, 0, 0.75) - JOINF) / (FL - JOINF),
      0,
      1,
    );
  // When the head leaves the centre (smoothstep(d, 0, 0.75) reaching JOINF).
  const D_OUT = 0.75 * 0.3;
  const onRibbon = (k: number, out: THREE.Vector3) =>
    cubic(ribbon[0], ribbon[1], ribbon[2], ribbon[3], k, out);
  const headAt = new THREE.Vector3();
  const headBack = new THREE.Vector3();
  const headAhead = new THREE.Vector3();
  const firstAt = new THREE.Vector3();
  // Where the camera rides relative to it: from the close shot's place, out to
  // a little below and behind.
  const closeOff = CLOSE.clone().sub(oneOrb);
  // Round to the right of the close shot's view, level, a couple of metres off.
  const view0 = closeOff.clone().negate().setY(0).normalize();
  const right0 = new THREE.Vector3().crossVectors(view0, up).normalize();
  // (A side view of them: round to the right, square on to their side.)
  const sideOff = view0
    .clone()
    .multiplyScalar(-0.05)
    .addScaledVector(right0, 0.75);
  const followOff = new THREE.Vector3();
  // How far up (in uGather) the camera rides with it before drawing back.
  const RIDE = 0.3;
  // How far round under the mandala the camera goes while it fills.
  const MANDALA_DRIFT = THREE.MathUtils.degToRad(10);

  /* The release (the raising's first part): from the orb the camera drops
     back low, looking up after the first light as it climbs, and keeps
     drawing back along the ground to the water's edge (lookUp), the people in
     the foreground, their lights rising past it into the mandala overhead. */
  // Where the camera draws back to: toward the water's edge (lookUp), low,
  // near enough the mandala that it fills the upper part of the picture.
  const pullEnd = lookUp
    .clone()
    .lerp(mandC.clone().add(new THREE.Vector3(0, -7, 0)), 0.38);
  /* The ending: low, at about the height of its spire, just behind the
     chorten the lights have made and out on the bank toward the water,
     looking down the valley along the row: it stands large in the foreground
     on the left, the others lining up beyond it, the river on the right, and
     first light ahead (the closing copy sits right, over the river and sky). */
  const downRow = allFeet[Math.min(allFeet.length - 1, CHORTEN_SITE + 10)]
    .clone()
    .sub(foot)
    .setY(0)
    .normalize();
  const landward = new THREE.Vector3(downRow.z, 0, -downRow.x); // to the camera's left, away from the water
  // Far enough behind it that it stands in the left third, the one before it
  // just out of the picture.
  const endEye = foot
    .clone()
    .addScaledVector(downRow, -7.5)
    .addScaledVector(landward, -3.6);
  // (Some sixty metres over the meadow, a little lower than at first.)
  endEye.y = groundAt(endEye.x, endEye.z) + 3.3;

  const endAt = allFeet[Math.min(allFeet.length - 1, CHORTEN_SITE + 22)]
    .clone()
    .addScaledVector(landward, -1.8)
    .add(new THREE.Vector3(0, 0.3, 0));
  // The noon sun: in the upper right of the end's picture, as the moon is in
  // the opening's, so the chortens' shadows fall toward the eye and left.
  {
    const fwd = endAt.clone().sub(endEye).setY(0).normalize();
    const rightOf = new THREE.Vector3(-fwd.z, 0, fwd.x);
    noonSun
      .copy(fwd)
      .addScaledVector(rightOf, 0.5)
      .normalize()
      .multiplyScalar(Math.cos(0.3))
      .setY(Math.sin(0.3));
  }
  // On a tall, narrow screen, aimed nearer it, so it stays in the picture.
  const endAtNarrow = foot
    .clone()
    .addScaledVector(downRow, 6)
    .addScaledVector(landward, 0.8)
    .add(new THREE.Vector3(0, 1.6, 0));
  const shotEye = new THREE.Vector3();
  const shotAt = new THREE.Vector3();
  function shot(d: number, approach: number, release: number, gather: number, descend: number) {
    // (d: where on the night's way, nightAt's; approach: how far in from the
    // gathering's view.)
    if (release > 0) {
      /* The subject is the first light. The camera pans right, round to its
         side, and rises with it, level with it, so it climbs through the
         picture against the hills and the sky; once it is a few metres up the
         camera stops, then draws back and down along the ground, tilting up to
         the mandala as that fills. */
      /* By the storyboard's beats, all keyed on uGather like the lights:
         the first light (to RIDE): the camera pans to its side, rides with it;
         then one unbroken move (to 0.56): it draws back, down and away toward
           the water, tilting up after the first light as it climbs to the
           mandala's centre, the others rising up through the picture;
         the mandala (to 1): it holds below it as it fills from the centre. */
      const g = gather;
      // (Round to the side unhurried, as the light lifts: not a swing.)
      followOff.lerpVectors(
        closeOff,
        sideOff,
        THREE.MathUtils.smoothstep(g, 0, RIDE),
      );
      // (Easing to a stop past RIDE, not stopping there: stopped dead, the
      // light under a metre off climbed away from it so fast that the camera,
      // looking after it, tipped fifty degrees in four frames, a cut.)
      const gRide =
        g <= RIDE ? g : RIDE + 0.12 * (1 - Math.exp(-(g - RIDE) / 0.12));
      shotEye.copy(firstUp(gRide, firstAt)).add(followOff);
      shotEye.lerp(pullEnd, THREE.MathUtils.smoothstep(g, RIDE + 0.02, 0.56));
      // Looking after the first light all the way, aimed a little below it
      // more and more, so it climbs the picture and the valley stays along the
      // foot of it: it ends at the mandala's centre, upper middle.
      firstUp(g, firstAt);
      // (Kept on the light itself while it climbs into the sky, the camera
      // tilting up after it; lowered toward the mandala's place in the
      // picture only as it reaches the centre.)
      shotAt.copy(firstAt).y -= 6.5 * THREE.MathUtils.smoothstep(g, 0.42, 0.6);
      // (From where the close shot was looking, between the face and the orb,
      // eased onto the light as it begins to rise: never a cut.)
      shotAt.lerp(closeLook, 1 - THREE.MathUtils.smoothstep(g, 0, PAN));
      // While the mandala fills, round under it slowly, MANDALA_DRIFT, the
      // ground and the hills passing beneath it, its centre held: still, the
      // picture stood for screens on end. (From just before the drawing back
      // settles, so the one move runs into the other.)
      // (On into the first of the way down, until the camera turns after the
      // lights: stopped when the mandala was whole, it stood still again
      // until they set off.)
      shotEye
        .sub(mandC)
        .applyAxisAngle(
          up,
          MANDALA_DRIFT *
            THREE.MathUtils.smoothstep(g + 2 * descend, 0.5, 1.35),
        )
        .add(mandC);
      return;
    }
    // The night's one way, at the place nightAt found for the scroll.
    nightEye.getPoint(d, shotEye);
    nightAim.getPoint(d, shotAt);
    // Under the path's holds (each line held still while it is read), a slow
    // drift in and to the side with the scroll, rising and settling across
    // the whole night, so the picture is never quite still; gone again
    // where the way down among the people begins.
    // Never into the ground. (The spiral comes down in step with its
    // closing in; held higher, the camera hovered over the person looking
    // steeply down, then dropped the last of the way at once.)
    shotEye.y = Math.max(shotEye.y, groundAt(shotEye.x, shotEye.z) + 0.12);
  }
  return { closeEye, closeAt, wantEye, orbitEye, orbitAt, wantAt, onBody, closeLook, NIGHT_WIDE, nightAt, firstAt, firstUp, headAlong, D_OUT, onRibbon, headAt, headBack, headAhead, RIDE, endEye, endAt, endAtNarrow, shotEye, shotAt, shot };
}
