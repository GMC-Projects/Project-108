/* The crowd and its lights: flecks and fireflies, work-lights, the seated people, the orbs and their journey, the far silhouettes.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { DOT, SOLO, LIT, ARRIVE } from "./shared";
import { JOINF, FL, PAN } from "../lights/timing";

/* Small flowers in that grass: specks of gold, dim under the moon; and a few
   fireflies over the crowd's grass, drifting, each in its own slow flicker. */
export const FLECK_VERT = /* glsl */ `
${DOT}
attribute float aSeed;
uniform float uFly;
// (A soft glow with a halo, uSoft.)
uniform float uSoft;
varying float vA;
varying float vSeed;
void main() {
  vec3 p = position;
  // (The fireflies drift and bob; the flowers stay put.)
  p += uFly * vec3(sin(uTime * 0.3 + aSeed * 40.0), 0.6 * sin(uTime * 0.5 + aSeed * 17.0), cos(uTime * 0.27 + aSeed * 23.0)) * 0.25;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  // (Soft, the point drawn larger to hold its halo.)
  gl_PointSize = dotPx(d, uSize * (0.7 + aSeed * 0.6)) * (1.0 + 1.6 * uSoft);
  vA = uAlpha * (1.0 - smoothstep(25.0, 60.0, d));
  // A slow flicker; soft, a brief glow and a long dark, as 108.bt's.
  float flick = smoothstep(0.2, 0.9, sin(uTime * (0.8 + aSeed) + aSeed * 60.0) * 0.5 + 0.5);
  float beat = sin(uTime * (0.6 + fract(aSeed * 0.37) * 0.9) + aSeed * 60.0);
  float glow = 0.12 + 0.88 * pow(max(beat, 0.0), 3.0);
  vA *= mix(1.0, mix(flick, glow, uSoft), uFly);
  vSeed = aSeed;
}`;

export const FLECK_FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uCol;
uniform highp float uSoft;
varying float vA;
varying float vSeed;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.15, d);
  // (Soft: a small bright core in a wide halo.)
  float r = d * 2.0;
  a = mix(a, smoothstep(0.14, 0.0, r) + exp(-r * r * 7.0) * 0.55, uSoft) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uCol * (0.85 + 0.3 * vSeed), a);
}`;

/* Work-lights: soft white pools that breathe and take the crowd's pulse. */
export const LIGHT_VERT = /* glsl */ `
${DOT}
${SOLO}
uniform float uPulse, uMinPx;
attribute float aSeed;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  gl_PointSize = max(dotPx(d, uSize * (0.8 + aSeed * 0.4)), uMinPx);
  vA = uAlpha;
  vA *= 1.0 - dim(position);
}`;

export const LIGHT_FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uCol, uCore;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float halo = smoothstep(0.5, 0.0, d);
  float core = smoothstep(0.24, 0.1, d) * 0.35;
  gl_FragColor = vec4(mix(uCol, uCore, core), (halo * halo * 0.5 + core) * vA);
}`;

/* The people on the bank: one seated figure (public/gratitude/figure.glb,
   scripts/figure/build_figure.py), instanced in rows, each lit almost only by
   the orb in its own hands, as the photographs of the night show them. Its
   parts (aPart: robe, skin, cuff, hair) take their colours here, the robe
   each person's own (aTint). uOrbAt is the orb in the figure's own metres. */
export const FIG_VERT = /* glsl */ `
attribute float aPart;
attribute float aHair;
attribute float aFold;
attribute float aGrey;
attribute vec3 aTint;
// When this person's own orb leaves (its aOrder), against the lights' uGather.
attribute float aLeave;
uniform float uGather;
// The first light's way up from the hands so far (the scene's firstUp, less
// where it started), and where its orb sits in the figure.
uniform vec3 uFirstOff, uOrbAt;
varying float vHeld;
varying float vBall;
varying vec3 vLocal;
varying vec3 vNl;
varying vec3 vN;
varying float vDepth;
varying float vPart;
varying vec3 vTint;
varying float vHair;
varying float vGrey;
varying vec3 vWorld;
varying float vFold;
void main() {
  vHair = aHair;
  vFold = aFold;
  vGrey = aGrey;
  vLocal = position;
  vNl = normal;
  // Their hands go dark as the orb rises out of them: as its light leaves
  // (CROWD_VERT's st; the first's a little after, as its lift is gentler),
  // quickly, gone by the time the light is clear of the hands (the people
  // are small: a few centimetres), or the orb is seen twice.
  float st = aLeave < 0.00001 ? 0.086 : 0.13 + aLeave * 0.3;
  vHeld = 1.0 - smoothstep(st, st + 0.012, uGather);
  vPart = aPart;
  vTint = aTint;
  // The first person's orb itself goes up with its light, along the same way
  // as the light and the camera beside it, shrinking into the light's glow
  // as it climbs: put out where it sat, it left the glow alone in a frame,
  // round and flat where a lit ball had been, and the light seemed to jump.
  float first = 1.0 - step(0.00001, aLeave);
  float ball = step(6.5, aPart) * step(aPart, 7.5) * first;
  vBall = mix(vHeld, 1.0 - smoothstep(0.1, 0.2, uGather), first);
  vec3 lp = mix(position, uOrbAt + (position - uOrbAt) * vBall, ball);
  vec4 w = modelMatrix * instanceMatrix * vec4(lp, 1.0);
  w.xyz += uFirstOff * ball;
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const FIG_FRAG = /* glsl */ `
precision highp float;
${LIT}
${ARRIVE}
uniform vec3 uOrbAt, uOrbCol;
uniform float uOrbOn;
varying float vHeld;
varying float vBall;
varying vec3 vLocal;
varying vec3 vNl;
varying vec3 vN;
varying float vDepth;
varying float vPart;
varying vec3 vTint;
varying float vHair;
varying float vGrey;
varying vec3 vWorld;
varying float vFold;
void main() {
  if (notYet()) discard;
  // The gho's weave: fine stripes running down it, two shades of the
  // person's colour with a gold thread every few, as the night's ghos were.
  float a = atan(vLocal.x, vLocal.z) * 9.55;
  vec3 robe = vTint * mix(0.78, 1.15, step(0.5, fract(a * 0.5)));
  robe = mix(robe, vec3(0.62, 0.48, 0.22), smoothstep(0.86, 0.96, fract(a)) * step(0.66, fract(floor(a) / 3.0)) * 0.55);
  // (The cloth's own shade: under the pouch, along the front's overlap.)
  robe *= 1.0 - 0.8 * vFold;
  vec3 base = vPart < 0.5 || vPart > 7.5 ? robe
    // Skin, with the hair painted on the scalp (black, or grey for some).
    : vPart < 1.5 ? mix(vec3(0.42, 0.28, 0.2), mix(vec3(0.035, 0.03, 0.03), vec3(0.42, 0.41, 0.4), vGrey), smoothstep(0.25, 0.6, vHair))
    // (The lagey, shaded inside its opening.)
    : vPart < 2.5 ? vec3(0.85, 0.83, 0.78) * (1.0 - 0.8 * vFold)
    : vPart < 3.5 ? vec3(0.03, 0.025, 0.025)
    : vPart < 4.5 ? vec3(0.5, 0.48, 0.46)
    // Knee-length socks, dark; the kera woven in bands of gold and red.
    : vPart < 5.5 ? vec3(0.13, 0.115, 0.105)
    : mix(vec3(0.55, 0.4, 0.16), vec3(0.45, 0.12, 0.1), step(0.5, fract(vLocal.y * 90.0)));
  // The orb's light: falling off over a hand's breadth or two, wrapping a
  // little round the side away from it.
  vec3 L = uOrbAt - vLocal;
  float d = length(L);
  float diff = max(dot(normalize(vNl), L / d), 0.0);
  // (Far enough to reach down over the lap and knees below it.)
  float fall = 1.0 / (1.0 + pow(d / 0.3, 2.0));
  vec3 glow = uOrbCol * (diff * 0.85 + 0.15) * fall * 2.4 * uOrbOn * vHeld;
  float fog = smoothstep(uFogNear, uFogFar, vDepth);
  vec3 c = lit(base * 0.35, normalize(vN), vDepth) + base * glow * (1.0 - fog) * uShow;
  // Settled on the ground: darker where the cloth and legs rest on it.
  c *= mix(0.55, 1.0, smoothstep(0.0, 0.12, vLocal.y));
  // The orb itself, resting in the hands: lit from within, brightest where
  // it faces the eye, gone once it has risen out of them (its light flies on).
  if (vPart > 6.5 && vPart < 7.5) {
    if (vBall < 0.02) discard;
    float facing = abs(dot(normalize(vN), normalize(cameraPosition - vWorld)));
    // (Fading with distance: far off the orb is a speck the bloom swells,
    // and a gathering's specks run together into a glaring bar. Its light
    // there is the crowd's own, which allows for that.)
    c = uOrbCol * (0.4 + 0.45 * facing) * uShow * mix(1.0, 0.12, smoothstep(12.0, 45.0, vDepth));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

/* The attendees. Sitting, each is a gold orb in the crowd; at 3:00 AM they
   leave the bank one by one, arc through the air and settle into the
   chorten from its base up, where the contributors' lights come on. */
export const CROWD_VERT = /* glsl */ `
${DOT}
uniform float uReveal, uSel, uRot, uPulse, uMinPx, uDotSize, uGrow;
// The camera's field of view, as dotPx leaves it out (chortenScene's sized()):
// 1 at the landscape 40 degrees, less at the portrait 56, so a light is the
// same size in the world on a phone held upright as on a desktop.
uniform float uProj;
// A trail: the same lights drawn again a little behind on their flight
// (uLag, in uGather and uDescend), fainter (uGhost); 0 for the lights themselves.
uniform float uLag, uGhost;
// The breath (0..1): a wave of light up the finished chorten, base to spire,
// leaving it a little brighter; uTall, the chorten's height in position.y.
uniform float uBreath, uTall;
uniform vec3 uFoot;
/* The mandala in the sky (public/assets/Mandala.webp, traced): its centre,
   the two axes of its face (turned to the camera below it), its radius, and
   how far it has turned. aMand is each light's place in it, -1..1. */
uniform vec3 uMandC, uMandU, uMandV;
uniform float uMandR, uSpin;
// Up (uGather) to the mandala, then down (uDescend) to the foundation.
uniform float uGather, uDescend;
// The river of light: one curve from the mandala's rim to the foundation's
// side (a cubic, uS0..uS3), which every light follows on its way down.
uniform vec3 uS0, uS1, uS2, uS3;
attribute vec3 aScatter;
attribute vec2 aMand;
attribute float aRand, aOrder, aId, aHit;
varying float vA;
varying float vHot;
varying float vFar;
// (Held in the hands and seen from beyond the gathering's own shot: 1.)
varying float vAmber;
// How much larger the light is than the point it is drawn in, where a point
// reaches uMaxPx (1 below that): CROWD_FRAG draws its core and halo at their
// true size, so only the faint outer edge of the halo is cut.
varying float vSpan;
// Of each light's way down (e): drawn in to the mandala's centre (to JOINF),
// out along the river of light to the foundation (to FL), then wound up the
// chorten's own surface.
const float JOINF = ${JOINF};
const float FL = ${FL};
// Of uGather, the camera's move round to the person's side before any rise.
const float PAN = ${PAN};
void main() {
  /* Each light goes up by its distance from the first (aOrder: 0 the one orb
     the camera watches, 1 the furthest), so that one rises alone to the
     mandala's centre, its neighbours follow to the rings round it, and so on
     out, the mandala drawing itself from the middle. They come down in the
     same order and take the chorten's places lowest first, so it still
     builds from its base. */
  float first = 1.0 - step(0.00001, aOrder);
  float g = uGather - uLag;
  // All rise together (the first a moment ahead, nearest after it, furthest last)...
  // (Nothing moves until the camera has come round to the person's side.)
  float st = PAN + 0.06 * (1.0 - first) + aOrder * 0.3;
  float up = smoothstep(st, st + 0.4, g);
  // (The first leaves the hands gently: the camera is beside it, under a
  // metre off, and at the others' pace it is over the person's head at once.
  // As firstUp has it.)
  up = mix(up, pow(up, 1.6), first);
  // ...wait in a halo turning round the mandala, and are taken into it from
  // the centre outward, ring by ring, each winding anticlockwise into place.
  float rr = clamp(length(aMand) / 0.9, 0.0, 1.0);
  float join = max(first, smoothstep(0.55 + rr * 0.33, 0.67 + rr * 0.33, g));
  // (A long, unhurried way down each, so the stream can be followed.)
  // Down, from the centre out (aOrder 0 first): the mandala drains into its
  // centre ring by ring and pours out from there, the first light leading.
  // The places in the chorten are dealt in the same order, lowest first.
  float e = smoothstep(aOrder * 0.25, aOrder * 0.25 + 0.75, uDescend - uLag);
  float cs = cos(uSpin), sn = sin(uSpin);
  vec2 m2 = vec2(cs * aMand.x - sn * aMand.y, sn * aMand.x + cs * aMand.y);
  vec3 inPlane = (uMandU * m2.x + uMandV * m2.y) * uMandR;
  vec3 M = uMandC + inPlane;
  vec2 dir2 = length(m2) > 0.0001 ? normalize(m2) : vec2(1.0, 0.0);
  float wait = 1.0 - join;
  float ha = -2.4 * wait;
  vec2 hd = vec2(cos(ha) * dir2.x - sin(ha) * dir2.y, sin(ha) * dir2.x + cos(ha) * dir2.y);
  vec2 h2 = hd * mix(length(m2), 1.0 + 0.25 * aRand, wait);
  vec3 H = uMandC + (uMandU * h2.x + uMandV * h2.y) * uMandR;
  float c = cos(uRot), s = sin(uRot);
  vec3 lp = position * uGrow;
  vec3 t = vec3(c * lp.x + s * lp.z, lp.y, -s * lp.x + c * lp.z) + uFoot;
  vec3 from = aScatter;
  // Held in someone's hands: it rises and falls a little with their breath.
  from.y += sin(uTime * 0.9 + aRand * 40.0) * 0.003;
  /* Up: out of the hands, straight up, then in to its place in the mandala
     from below. Down: into the river of light at the mandala's rim, along it
     to the foundation's side, low down; then a coil round the chorten's axis,
     drawing in and climbing to the light's own place. */
  vec2 rt = t.xz - uFoot.xz;
  // The winding begins where the river ends, at the foundation's edge.
  vec2 r3 = uS3.xz - uFoot.xz;
  float th0 = atan(r3.y, r3.x) + (aRand - 0.5) * 1.0;
  float r0 = length(r3);
  float h0 = uS3.y;
  float th1 = atan(rt.y, rt.x);
  // Always the same way round, and at most one turn more than it needs.
  float dth = -(mod(th0 - th1, 6.2831853) + 6.2831853 * floor(aRand * 1.999));
  vec3 p;
  if (e <= 0.0) {
    float m = 1.0 - up;
    vec3 a1 = from + vec3(0.0, 6.0 + aRand * 4.0, 0.0);
    vec3 a2 = H - (H - uMandC) * 0.3 - vec3(0.0, 3.0, 0.0);
    p = m * m * m * from + 3.0 * m * m * up * a1 + 3.0 * m * up * up * a2 + up * up * up * H;
  } else if (e < JOINF) {
    // Drawn in: winding anticlockwise in the mandala's face to its centre.
    float q = smoothstep(0.0, 1.0, e / JOINF);
    float a = 2.4 * q;
    vec2 d2 = vec2(cos(a) * m2.x - sin(a) * m2.y, sin(a) * m2.x + cos(a) * m2.y) * (1.0 - q);
    p = uMandC + (uMandU * d2.x + uMandV * d2.y) * uMandR;
  } else if (e < FL) {
    // Out along the river of light: a braid of two strands turning about the
    // curve, wider over the water, closing to nothing at the foundation.
    float k = (e - JOINF) / (FL - JOINF);
    float m = 1.0 - k;
    vec3 c = m * m * m * uS0 + 3.0 * m * m * k * uS1 + 3.0 * m * k * k * uS2 + k * k * k * uS3;
    vec3 T = normalize(3.0 * m * m * (uS1 - uS0) + 6.0 * m * k * (uS2 - uS1) + 3.0 * k * k * (uS3 - uS2));
    vec3 Nn = normalize(cross(T, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
    vec3 B = cross(Nn, T);
    float strand = step(0.5, fract(aRand * 5.3));
    float phi = k * 18.0 + strand * 3.14159 + (fract(aRand * 11.1) - 0.5) * 0.7;
    float rad = mix(1.8, 0.6, k) * (0.8 + 0.4 * fract(aRand * 17.3)) * (1.0 - smoothstep(0.85, 1.0, k)) * smoothstep(0.0, 0.08, k);
    p = c + (Nn * cos(phi) + B * sin(phi)) * rad;
  } else {
    float k = (e - FL) / (1.0 - FL);
    float f = 1.0 - (1.0 - k) * (1.0 - k);
    float th = th0 + dth * f;
    // In to the chorten's own outline first, then up it to its place.
    float rr = mix(r0, length(rt), smoothstep(0.0, 0.35, f));
    p = vec3(uFoot.x + cos(th) * rr, mix(h0, t.y, f), uFoot.z + sin(th) * rr);
  }
  p += vec3(sin(uTime * 0.7 + aRand * 40.0), cos(uTime * 0.6 + aRand * 30.0), 0.0) * 0.005 * e;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // Held, its glow is drawn from the near side of the orb, along the line of
  // sight (so not moving on screen): the fingers cupped round it, at about its
  // middle, would otherwise cut dark shapes out of the glow.
  // (The first's too as it flies, its orb carried with it: the orb, in
  // front of the glow's centre, showed as a dull spot in it.)
  mv.xyz -= normalize(mv.xyz) * 0.026 * max(1.0 - smoothstep(0.0, 0.05, up), first) * (1.0 - step(0.0001, e));
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  float rv = step(0.5, aId) * smoothstep(aRand * 0.8, aRand * 0.8 + 0.2, uReveal);
  float sel = (aId > 0.5 && abs(aId - uSel) < 0.5) ? 1.0 : 0.0;
  vHot = max(sel, aHit * 0.7);
  // The first orb a little larger and brighter: the one the eye follows.
  // (Larger still while it climbs, the camera riding beside it.)
  // The first light grows only as it rises: in the hands it is one of many.
  float risen = smoothstep(0.0, 0.05, up);
  float firstBig = first * risen * (0.5 + 1.5 * up * (1.0 - step(0.0001, e)));
  // (The first at one size, not one of the others' random sizes: it is a
  // different light on a phone, which has fewer, and was a third larger there.)
  float orbSize = uSize * uProj * mix(0.8 + aRand * 0.4, 1.0, first) * (1.0 + firstBig);
  float orb = max(dotPx(d, orbSize), uMinPx * (1.0 + 0.6 * first * risen));
  // (The least a settled light is drawn, in CSS pixels as uMinPx is: 1.5
  // buffer pixels at sharpness 1.75, the same share of the screen at any.)
  float settled = max(dotPx(d, uDotSize * uProj * (1.0 + rv * 1.4 + aHit * 2.0 + sel * 4.0)), uMinPx * 0.2857);
  // An orb, at its true size, all the way across, except that once it leaves
  // the hands one passing close by the camera is drawn no larger than a few
  // dozen pixels (only the first keeps its size: it is the subject); drawn in
  // small for the swirl, so it reads as threads of light, not a glare.
  // (Smaller still on the way down, where they arrive close by the camera.)
  float trueSize = max(first * (1.0 - step(0.0001, e)), 1.0 - smoothstep(0.0, 0.06, up));
  float flyPx = mix(min(orb, uMinPx * mix(14.0, 6.0, step(0.0001, e))), orb, trueSize);
  vSpan = mix(1.0, max(1.0, orbSize * uScale / d / orb), trueSize);
  gl_PointSize = mix(max(flyPx, settled * 2.0), settled * 1.3, smoothstep(FL - 0.08, FL + 0.08, e));
  gl_PointSize = mix(gl_PointSize, settled, smoothstep(FL + 0.08, 1.0, e));
  // (Steady for the first: the subject should not flicker.)
  // (Steady while held: a lamp in the hands, not a flicker; the first always.)
  float tw = mix(0.75 + 0.25 * sin(uTime * (1.0 + aRand * 2.0) + aRand * 60.0), 1.0, max(first, 1.0 - smoothstep(0.0, 0.05, up)));
  // Seen from far off an orb is smaller than the least it is drawn at, so it
  // gives only its share of light: a gathering reads as a soft field of
  // lights from across the valley, not a solid patch of overlapping dots.
  // (In proportion to its size, not softened: there they crowd together on
  // screen and, added up, would glare as solid bars.)
  float share = clamp(uSize * uProj * uScale / d / uMinPx, 0.04, 1.0);
  // (Far off a light is a few pixels, nearly all its pale core: so its core
  // is taken toward the gold of its halo there, or a gathering reads beige.)
  vFar = (1.0 - share) * (1.0 - up);
  vAmber = (1.0 - smoothstep(0.0, 0.05, up)) * smoothstep(15.0, 40.0, d);
  vA = uAlpha * tw * mix(share, 1.0, up) * mix(1.0, mix(0.55, 1.0, rv), e);
  vA = max(vA, vHot * uAlpha);
  // Only once a light is in its place.
  float rest = smoothstep(0.96, 1.0, e);
  float front = uBreath * 1.3 - 0.15;
  float swell = exp(-pow((position.y / uTall - front) / 0.06, 2.0)) * (1.0 - smoothstep(0.85, 1.0, uBreath));
  vA *= 1.0 + rest * (1.1 * swell + 0.2 * smoothstep(0.0, 0.6, uBreath));
  gl_PointSize *= 1.0 + rest * 0.3 * swell;
  // Brighter, and trailed, only over the river, so the stream reads there
  // without the swirl, bunched at the foundation, running to a glare.
  // (Not where an orb is already large on screen: that would glare.)
  float rising = smoothstep(0.0, 0.04, up) * (1.0 - smoothstep(0.8, 1.0, up)) * (1.0 - step(0.0001, e));
  float falling = smoothstep(0.0, 0.04, e) * (1.0 - smoothstep(FL - 0.15, FL - 0.03, e));
  float flying = max(rising, falling) * (1.0 - smoothstep(uMinPx * 4.0, uMinPx * 12.0, flyPx));
  vA *= (1.0 + 0.8 * rising * flying) * (1.0 + 0.6 * first * risen * (1.0 - smoothstep(FL - 0.1, FL, e)));
  // In the river all of them pass close together: each gives a share, so it
  // reads as a stream of lights, not a beam.
  // Winding up the chorten to their places they bunch at the build's top
  // edge: dimmed there, so it reads as lights gathering, not a glare.
  vA *= 1.0 - 0.55 * smoothstep(FL, FL + 0.05, e) * (1.0 - smoothstep(0.94, 1.0, e));
  vA *= 1.0 - 0.3 * smoothstep(0.0, JOINF, e) * (1.0 - smoothstep(FL - 0.05, FL + 0.05, e));
  // Held in the mandala: a slow ripple of light out from its centre.
  float held = up * join * (1.0 - step(0.0001, e));
  vA *= 1.0 + held * 0.35 * sin(uTime * 1.3 - length(aMand) * 9.0);
  // (Softer while held in it, and softer still toward its centre, where
  // they lie thickest: added up there and spread by the bloom, the mandala
  // shone as a glaring white sun.)
  float heart = 1.0 - smoothstep(0.0, 0.45, length(aMand));
  vA *= 1.0 - held * (0.3 + 0.62 * heart);
  gl_PointSize *= 1.0 - held * 0.4 * heart;
  // (And as the mandala drains, all of them funnel through its centre on
  // the way to the river of light: there, thousands on one spot added up to
  // a glaring white sun. Fainter close to it.)
  float funnel = (1.0 - smoothstep(0.0, uMandR * 0.4, distance(p, uMandC))) * step(0.0001, e) * (1.0 - smoothstep(FL - 0.1, FL, e));
  vA *= 1.0 - 0.85 * funnel;
  if (uLag > 0.0) {
    // (No trail behind the first: at its size it shows as a shaky double.)
    flying *= 1.0 - first;
    vA *= uGhost * flying;
    vHot = 0.0;
  }
}`;

export const CROWD_FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uCol, uCore, uHotCol;
varying float vA;
varying float vHot;
varying float vFar;
varying float vAmber;
varying float vSpan;
void main() {
  // A small core in a Gaussian halo, as 108.bt's fireflies are drawn; both
  // are shares of the light, which is sized in the world (CROWD_VERT), so
  // the glow keeps its size against the scene at any sharpness. (r is in
  // the light's own size; a light cut at the point's largest, vSpan over 1,
  // has its halo eased out before the point's edge.)
  float rp = length(gl_PointCoord - 0.5) * 2.0;
  float r = rp / vSpan;
  float halo = exp(-r * r * 5.5) * (vSpan > 1.0 ? smoothstep(1.0, 0.7, rp) : 1.0);
  float core = smoothstep(0.48, 0.2, r);
  vec3 col = mix(mix(uCol, mix(uCore, uCol * 1.25, 0.75 * vFar), core), uHotCol, vHot);
  // (Far off, still held, a deeper amber: added over the grass, its gold ran
  // to a lemon yellow and a gathering read as a patch of flowers, not lamps.)
  // (Far off, still held, the brand's gold (#C8A663) in hue, richer and a
  // little brighter, so they glow as lamps: in its own pale tone, over the
  // grass, they went dull.)
  vec3 brand = vec3(0.86, 0.64, 0.26);
  col = mix(col, brand * 1.18 * dot(col, vec3(0.3, 0.5, 0.2)) / dot(brand, vec3(0.3, 0.5, 0.2)), 0.85 * vAmber * (1.0 - vHot));
  gl_FragColor = vec4(col, (halo * 0.85 + core) * vA);
}`;

/* The people under the lights, seen from afar: each a small dark seated
   shape at their orb, drawn over the grass under its light, so from the
   valley's opening a gathering reads as people sitting with lamps, not a
   patch of gold. Fades out near, where the people themselves are drawn
   (PEOPLE_FROM), and is the crowd's own geometry (aScatter: the orb in the
   hands). */
export const SEATED_VERT = /* glsl */ `
${DOT}
attribute vec3 aScatter;
attribute float aRand;
uniform float uShow;
varying float vA;
void main() {
  // (Centred a little under the orb: the lap and shoulders round it.)
  vec4 mv = modelViewMatrix * vec4(aScatter + vec3(0.0, 0.02, 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  gl_PointSize = max(dotPx(d, 0.34 * (0.85 + 0.3 * aRand)), 2.0);
  vA = uAlpha * uShow * smoothstep(30.0, 60.0, d);
}`;

export const SEATED_FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uCol;
varying float vA;
void main() {
  // A seated figure: broad at the base, narrowing to the shoulders and head.
  vec2 q = gl_PointCoord - vec2(0.5, 0.55);
  float w = mix(0.46, 0.2, smoothstep(-0.3, 0.45, -q.y));
  float body = smoothstep(w, w - 0.12, abs(q.x)) * smoothstep(0.42, 0.3, abs(q.y));
  if (body < 0.01) discard;
  gl_FragColor = vec4(uCol, body * vA * 0.85);
}`;
