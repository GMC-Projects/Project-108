/* What grows: the valley's trees and bushes, the meadow's blades, its dandelions.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { WIND, MIST } from "./shared";

/* 108.bt's grass and rocks: their colour, greyed by night as the ground is,
   lit from above as the ground under them, hazed with distance; the grass
   swaying a little at its tips, its cut-out edges kept sharp (uCut). */
/* The valley's trees and bushes (scripts/valley/bake_plants.py), each a card
   from Poly Haven's models (scripts/valley/bake_impostors.py): turned to the
   eye about its trunk, showing whichever of its VIEWS faces the eye, and lit
   by the moon, low, on the card's own normals, in the brief's forest greens
   (as TERRAIN_FRAG lights the land). */
export const PLANT_VERT = /* glsl */ `
${WIND}
uniform float uTime;
attribute vec3 aPos;
attribute float aSize;
attribute float aKind;
attribute float aTurn;
attribute float aShade;
attribute float aRidge;
uniform vec4 uAspect;
uniform float uViews, uRows;
varying vec2 vUv;
varying vec3 vR;
varying vec3 vF;
varying float vDepth;
varying float vShade;
varying float vRidge;
varying float vKind;
varying vec3 vW;
varying float vUp;
varying float vFoot;
varying float vAcross;
void main() {
  vUp = uv.y;
  vAcross = uv.x;
  vec3 toEye = cameraPosition - aPos;
  vec3 f = normalize(vec3(toEye.x, 0.0, toEye.z));
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
  int k = int(aKind + 0.5);
  float aspect = k == 0 ? uAspect.x : k == 1 ? uAspect.y : k == 2 ? uAspect.z : uAspect.w;
  float w = aSize, h = aSize * aspect;
  // (A little into the ground, so it stands in it on a slope.)
  vec3 p = aPos + r * (uv.x - 0.5) * w + vec3(0.0, 1.0, 0.0) * (uv.y * h - 0.06 * h);
  // (Its height over the ground, in units, for the grass at its foot.)
  vFoot = uv.y * h - 0.06 * h;
  // (Its crown stirring in the breeze, its foot still.)
  vec2 sw = windOff(aPos.xz, uTime) * h * 0.05 * uv.y * uv.y;
  p.xz += sw;
  // Which view: the eye's way round the plant, against the plant's own turn.
  float a = atan(-f.z, f.x) - aTurn * 6.2831853;
  float view = mod(floor(a / 6.2831853 * uViews + 0.5), uViews);
  vUv = vec2((view + uv.x) / uViews, (uRows - aKind - 1.0 + uv.y) / uRows);
  vR = r;
  vF = f;
  vShade = aShade;
  vRidge = aRidge;
  vKind = aKind;
  vW = p;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const PLANT_FRAG = /* glsl */ `
${MIST}
uniform vec3 uMoon, uMoonCol, uAmbient, uNight, uHaze;
uniform float uFogNear, uFogFar, uShow, uDay;
uniform sampler2D uGrainMap, uNormalMap;
varying vec2 vUv;
varying vec3 vR;
varying vec3 vF;
varying float vDepth;
varying float vShade;
varying float vRidge;
varying float vKind;
varying vec3 vW;
varying float vUp;
varying float vFoot;
varying float vAcross;
void main() {
  /* The grass grown up round its foot: below a ragged line of blades the
     card is cut away and the meadow shows, so the trunk stands in the turf,
     not on it. (Cut off straight at the ground, every tree sat on the hill
     like a sticker.) A few centimetres to half a metre, some blades taller. */
  float bx = vAcross * 26.0 + vShade * 7.0;
  float bi = floor(bx);
  float bh = fract(sin(bi * 91.7 + vShade * 13.1) * 43758.5453);
  float tip = 1.0 - abs(fract(bx) - 0.5) * 2.0;
  // (Taller with distance, so it reads at every range: from far off a
  // true half-metre is under a pixel and the cut line showed again.)
  float grassH = (0.006 + 0.022 * bh * bh + vDepth * 0.0016 * (0.4 + 0.6 * bh)) * tip;
  if (vFoot < grassH) discard;
  vec4 g = texture2D(uGrainMap, vUv);
  // A ragged edge, not a cut-out (the outline dithered); and none close to
  // the eye, where a card shows itself flat.
  float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (g.a < 0.35 + 0.3 * h) discard;
  if (h < 1.0 - smoothstep(6.0, 14.0, vDepth)) discard;
  vec3 nc = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;
  vec3 n = normalize(vR * nc.x + vec3(0.0, 1.0, 0.0) * nc.y + vF * nc.z);
  vec3 rl = normalize(vec3(uMoon.x, uMoon.y * 0.4, uMoon.z));
  // Lit as the ground is (TERRAIN_FRAG's L), so they sit in the same light.
  float L = clamp(dot(n, rl) * 1.05 - 0.05, 0.0, 1.0);
  // (The leaves' light and dark kept gentle: strong, single clusters flash.)
  L = clamp(L + (g.r - 0.5) * 0.3, 0.0, 1.0);
  // Lighter along the ridges, darker down the gullies; dark in at the foot,
  // where the crown shades the trunk and the ground.
  L = clamp(L * (1.0 + 0.3 * vRidge) * mix(0.45, 1.0, smoothstep(0.0, 0.35, vUp)), 0.0, 1.0);
  #define RAMP(s, m, l) mix(mix(s, m, smoothstep(0.0, 0.5, L)), l, smoothstep(0.5, 1.0, L))
  // (The canopy's greens the meadow's own, a little deeper: woodland from
  // afar is only a shade darker than the grass beside it, never a hole in
  // the hill.)
  vec3 c = RAMP(vec3(0.044, 0.084, 0.036), vec3(0.068, 0.124, 0.052), vec3(0.108, 0.162, 0.088));
  // (Rounded: lit at the top of the crown, darker toward its base, so it
  // reads as a mass of leaves, not a flat cut-out.)
  c *= mix(0.75, 1.35, smoothstep(0.25, 0.95, vUp));
  // Further off, softer: less light and dark between the crowns, and their
  // colour toward the shade under them, so a far grove reads as woodland,
  // not specks.
  float far = smoothstep(90.0, 600.0, vDepth);
  c = mix(c, vec3(0.07, 0.125, 0.054), far * 0.45);
  // Each its own green; the bushes a little lighter and warmer.
  c *= mix(vec3(0.93, 0.97, 1.04), vec3(1.04, 1.03, 0.96), vShade);
  if (vKind > 2.5) c *= vec3(1.06, 1.06, 1.0);
  float dayK = smoothstep(0.0, 0.45, uDay);
  vec3 dayC = c * vec3(1.75, 1.7, 1.5);
  c = mix(c, mix(dayC, vec3(dot(dayC, vec3(0.3, 0.59, 0.11))), 0.3), dayK);
  c = mix(c, mistColour(uHaze), mist(vW, vDepth));
  c = mix(c, uHaze, smoothstep(600.0, 1800.0, vDepth) * 0.3);
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(mix(uNight, c, uShow), 1.0);
}`;

/* The meadow close by, where the camera comes down to the ground among the
   people (their close shot, the raising's first moments): tufts of blades
   made here (BLADE_*: aH up the blade, aTone each blade's own shade), and
   among them 108.bt's dandelions (the yellow heads of their grass clumps,
   FLOWER_*, in their own colours, dimmed to the night). Each sways a little and
   sinks into the ground with distance (uFade), so it gives way to
   TERRAIN_FRAG's painted meadow with no edge; warmed by the orbs as the
   ground beneath them is (uCrowd). */
export const BLADE_VERT = /* glsl */ `
${WIND}
uniform float uTime, uSway;
uniform vec2 uFade;
attribute float aH;
attribute float aTone;
varying float vH;
varying float vTone;
varying float vDepth;
varying vec3 vW;
void main() {
  vH = aH;
  vTone = aTone;
  vec4 o = viewMatrix * modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float keep = 1.0 - smoothstep(uFade.x, uFade.y, -o.z);
  vec4 w = modelMatrix * instanceMatrix * vec4(position * keep, 1.0);
  float bend = aH * aH * keep;
  // (The breeze, and each blade a little its own way on it.)
  vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  w.xz += windOff(root.xz, uTime) * uSway * bend;
  w.x += sin(uTime * 2.1 + w.x * 13.0 + w.z * 9.0) * 0.3 * uSway * bend * uWind;
  w.xyz = pushBend(w.xyz, root.xyz, aH * keep);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

/* (The orbs' warmth on whatever stands in the meadow, as on the ground.) */
export const MEADOW_WARM = /* glsl */ `
uniform vec3 uOrbWarm;
uniform float uCrowdOn, uGatherT;
uniform sampler2D uCrowd;
uniform vec4 uCrowdBox;
float orbWarm(vec3 w) {
  if (uCrowdOn < 0.5) return 0.0;
  vec2 cu = (w.xz - uCrowdBox.xy) / uCrowdBox.zw;
  if (cu.x < 0.0 || cu.x > 1.0 || cu.y < 0.0 || cu.y > 1.0) return 0.0;
  vec3 cm = texture2D(uCrowd, cu).rgb;
  float st = cm.b < 0.002 ? 0.086 : 0.13 + cm.b * 0.3;
  return cm.g * (1.0 - smoothstep(st, st + 0.012, uGatherT));
}
`;

export const BLADE_FRAG = /* glsl */ `
uniform vec3 uHaze, uMoon;
uniform float uFogNear, uFogFar;
// The ground under the grass as the land draws it (TERRAIN_FRAG, its light,
// patches, wear and the people's shadows), seen from above over uGroundBox
// (x0, z0, x1, z1): each blade grows out of it in its colour.
uniform sampler2D uGround;
uniform vec4 uGroundBox;
// (Root and tip against the ground's colour: near the eye as gentle as the
// close shot's (xy), far off, from uRootFar's distances, more between them
// (zw), so a tuft still reads as one.)
uniform vec4 uRootTip;
uniform vec2 uRootFar;
varying float vH;
varying float vTone;
varying float vDepth;
varying vec3 vW;
void main() {
  vec2 gu = vec2((vW.x - uGroundBox.x) / (uGroundBox.z - uGroundBox.x), (uGroundBox.w - vW.z) / (uGroundBox.w - uGroundBox.y));
  vec3 g = texture2D(uGround, gu).rgb;
  // The meadow's ramp (TERRAIN_FRAG's): dark at the root, lighter up the
  // blade; some blades greener, some going straw.
  // Each blade lit by which way it faces: turned to the moon, lighter; edge
  // on or away, darker (either face, the blade being thin).
  vec3 bn = normalize(cross(dFdx(vW), dFdy(vW)));
  float face = abs(dot(bn, normalize(vec3(uMoon.x, 0.5, uMoon.z))));
  // The ground's own colour at the root, a shade under it where the blades
  // crowd; lighter up the blade, as its tips catch the sky; some blades
  // going straw.
  vec2 rt = mix(uRootTip.xy, uRootTip.zw, smoothstep(uRootFar.x, uRootFar.y, vDepth));
  vec3 c = g * mix(rt.x, rt.y, smoothstep(0.0, 1.0, vH)) * (0.8 + 0.4 * face) * (0.9 + 0.2 * vTone);
  c = mix(c, c * vec3(1.3, 1.18, 0.75), smoothstep(0.75, 0.98, vTone) * vH);
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(c, 1.0);
}`;

export const FLOWER_VERT = /* glsl */ `
${WIND}
uniform float uTime, uSway, uTop;
uniform vec2 uFade;
attribute float aStem;
varying vec2 vUv;
varying float vH;
varying float vDepth;
varying vec3 vW;
varying float vStem;
varying float vVar;
void main() {
  vUv = uv;
  vH = clamp(position.y / uTop, 0.0, 1.0);
  vStem = aStem;
  // (Each clump its own shade, from where it stands.)
  vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vVar = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
  vec4 o = viewMatrix * root;
  // (Further out than the grass: a head holds its shape where a blade is a
  // hair; none right at the lens, a blur across the shot.)
  float keep = (1.0 - smoothstep(uFade.x, uFade.y, -o.z)) * smoothstep(0.15, 0.35, -o.z);
  vec4 w = modelMatrix * instanceMatrix * vec4(position * keep, 1.0);
  float bend = vH * vH * keep;
  w.xz += windOff(root.xz, uTime) * uSway * bend;
  w.xyz = pushBend(w.xyz, root.xyz, vH * keep);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const FLOWER_FRAG = /* glsl */ `
${MEADOW_WARM}
uniform vec3 uHaze, uNight, uTint;
uniform float uFogNear, uFogFar, uShow, uDay, uGain, uCut;
uniform sampler2D uMap;
varying vec2 vUv;
varying float vH;
varying float vDepth;
varying vec3 vW;
varying float vStem;
varying float vVar;
void main() {
  vec3 c;
  if (vStem > 0.5) {
    // The stalks: the grass's own greens, dark at the root.
    c = mix(vec3(0.05, 0.09, 0.04), vec3(0.09, 0.15, 0.065), smoothstep(0.0, 0.8, vH));
  } else {
    vec4 t = texture2D(uMap, vUv);
    if (t.a < uCut) discard;
    // Their own colours, cooled and dimmed by the moon.
    // (Only the heads: any of the clump's grass at their edges left out.)
    if (t.r < t.b * 1.8 || t.g < t.r * 0.3 || t.r < 0.06) discard;
    c = t.rgb * uTint * uGain * (0.8 + 0.2 * vH);
    // (Some clumps a deeper gold, some a paler lemon, some brighter.)
    c *= mix(vec3(1.06, 0.93, 0.72), vec3(0.96, 1.02, 1.12), vVar) * (0.85 + 0.3 * fract(vVar * 7.13));
  }
  vec3 own = c / (uGain * 0.9);
  c += uOrbWarm * orbWarm(vW) * (0.06 + 0.5 * own) * (0.4 + 0.6 * vH);
  // (By day, the ending: lighter, as TERRAIN_FRAG's meadow.)
  c = mix(c, own * (0.55 + 0.45 * vH) * 0.75, smoothstep(0.0, 0.45, uDay));
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(mix(uNight, c, uShow), 1.0);
}`;

/* The dandelions where the camera stands higher (round CHORTEN's site): a
   head a pixel or two across, drawn as a dot of its yellow, a little
   larger than life so it reads, and gone into the meadow with distance. */
export const SPECK_VERT = /* glsl */ `
uniform float uScale;
uniform vec2 uFade;
attribute float aSeed;
varying float vA;
varying float vSeed;
varying float vDepth;
varying float vSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vDepth = -mv.z;
  // (Far off, a pixel and fainter, not a carpet of dots.)
  float px = 0.035 * (0.8 + 0.4 * aSeed) * uScale / vDepth;
  gl_PointSize = clamp(px, 1.4, 6.0);
  vSize = gl_PointSize;
  // (And dimmer with distance, as small things go into the dusk.)
  vA = (1.0 - smoothstep(uFade.x, uFade.y, vDepth)) * clamp(px / 2.5, 0.35, 1.0) * (1.0 - 0.55 * smoothstep(15.0, 60.0, vDepth));
  vSeed = aSeed;
}`;

export const SPECK_FRAG = /* glsl */ `
uniform vec3 uHaze, uNight;
uniform float uFogNear, uFogFar, uShow, uDay, uSolo;
varying float vA;
varying float vSeed;
varying float vDepth;
varying float vSize;
void main() {
  // (Not once CHORTEN stands alone (uSolo), the land gone dark round it:
  // there they read as more lights, among the contributors' own.)
  // (Round only once big enough to be: a tiny dot's soft edge is all of it.)
  float a = mix(1.0, smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5)), smoothstep(2.0, 4.0, vSize)) * vA * (1.0 - uSolo);
  if (a < 0.02) discard;
  // Dandelion yellow, dimmed and cooled under the moon; its own at dawn.
  vec3 c = mix(vec3(0.62, 0.44, 0.05), vec3(0.7, 0.55, 0.08), vSeed);
  c = mix(c * vec3(0.85, 0.85, 0.95), c * 1.1, smoothstep(0.0, 0.45, uDay));
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(mix(uNight, c, uShow), a);
}`;
