/* Chunks shared by several shaders, joined into them with ${...}: LIT, MIST, SOLO, WIND and DOT.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

/* ── The valley's own shading: moonlight, fog, and a fade to the night ── */
export const LIT = /* glsl */ `
uniform vec3 uMoon, uMoonCol, uAmbient, uNight, uHaze;
uniform float uFogNear, uFogFar, uShow;
vec3 lit(vec3 base, vec3 n, float depth) {
  vec3 c = base * (uAmbient + uMoonCol * max(dot(n, uMoon), 0.0));
  // Distance pales into the sky's own horizon colour.
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, depth));
  return mix(uNight, c, uShow);
}`;

/* Mist in the low ground: thickest on the valley floor (about 4 to 7 units
   up along the river), gone by 9, so the hills stand clear above it; only
   far off (from 160 units out), a band in the distance, never over the
   ground below the eye; broken into banks, not a sheet. Pale grey, with a
   hint of the low sky's colour (uHaze). TERRAIN_FRAG and PLANT_FRAG. */
export const MIST = /* glsl */ `
float mist(vec3 w, float depth) {
  float band = 1.0 - smoothstep(4.0, 9.0, w.y);
  float banks = 0.55 + 0.25 * sin(w.x * 0.021 + sin(w.z * 0.017) * 2.0) + 0.2 * sin(w.z * 0.043 - w.x * 0.011 + 1.3);
  return band * banks * smoothstep(160.0, 600.0, depth) * 0.35;
}
// (Pale and nearly grey, as mist is: silvery by moonlight, a soft warm grey
// at dawn; only a hint of the sky's own colour.)
vec3 mistColour(vec3 sky) {
  float grey = dot(sky, vec3(0.3, 0.59, 0.11));
  return mix(vec3(grey), sky, 0.25) * 1.6;
}`;

/* The foundations: stone, lit by the night and, while the lamps are on,
   by their own spotlights from below. Under uSolo all but CHORTEN's own
   sink into the ground. */
export const SOLO = /* glsl */ `
uniform float uSolo, uDim;
uniform vec3 uSoloAt;
// Its own lamps stand 1.3 out; the next site is 3.6 away.
float away(vec3 p) { return uSolo * step(1.8, distance(p.xz, uSoloAt.xz)); }
// The other sites' lamps: dimmed through the night (uDim) so the eye goes
// to CHORTEN's, and out under uSolo.
float dim(vec3 p) { return max(uSolo, uDim) * step(1.8, distance(p.xz, uSoloAt.xz)); }`;

/* The breeze, as 108.bt's: one wind for all that grows, its gusts rolling
   across the valley as waves along it, a small flutter riding on them;
   uWind its strength (0 under reduced motion). An offset in the wind's way
   for a thing rooted at base, to be scaled by how far it bends. (Gusts some
   forty metres apart: two and a half units.) */
// (Strengths, each thing's uSway: a blade's or tussock's tip leaning a
// quarter to a third of its height in a gust, as 108.bt's grass does; at
// a tenth of it, the first try, it barely moved.)
export const WIND = /* glsl */ `
uniform float uWind;
vec2 windOff(vec2 base, float t) {
  // (Across the ending's view, which looks down the valley along x: blowing
  // with it, the leaves on it went straight away from the camera and
  // seemed to hang in the air.)
  vec2 d = normalize(vec2(0.2, 1.0));
  float g = 0.5 + 0.5 * sin(dot(base, d) * 2.8 - t * 1.3);
  g *= g;
  float fl = sin(t * 3.7 + base.x * 11.0 + base.y * 9.0);
  return (d * (0.35 + 1.0 * g) + vec2(-d.y, d.x) * fl * 0.25) * uWind;
}
// The pointer parting the grass, as 108.bt's does: away from where it meets
// the ground (uPointer), within uPushR of it, uPush how hard (eased in and
// out, so blades spring back rather than snap).
uniform vec3 uPointer;
uniform float uPush, uPushR;
vec2 pushOff(vec2 at) {
  vec2 a = at - uPointer.xz;
  float l = length(a);
  float k = uPush * (1.0 - smoothstep(0.0, uPushR, l));
  return l > 1e-5 ? a / l * k : vec2(0.0);
}
// A blade or stem leaning over from its root, away from the pointer: turned
// about the root rather than its tip slid aside, so it keeps its length and
// bows (slid, it stretched and smeared). t, 0 at the root to 1 at the tip,
// curves it, the tip leaning most.
vec3 pushBend(vec3 w, vec3 root, float t) {
  vec2 pd = pushOff(root.xz);
  float k = length(pd);
  if (k < 1e-4) return w;
  float hgt = max(w.y - root.y, 0.0);
  float th = k * 1.15 * (0.35 + 0.65 * t);
  w.xz += pd / k * hgt * sin(th);
  w.y = root.y + hgt * cos(th);
  return w;
}`;

/* A streamed part coming in (uIn 0..1, core/stream.ts): drawn in a growing share of its
   pixels, scattered, till it is whole. At 1, always but for that moment, it does nothing. */
export const ARRIVE = /* glsl */ `
uniform float uIn;
bool notYet() { return uIn < 1.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) >= uIn; }
`;

/* Dots are sized in world units: px = size * uScale / depth, uScale being the
   drawing buffer's height. */
export const DOT = /* glsl */ `
uniform float uTime, uScale, uSize, uMaxPx, uAlpha;
float dotPx(float depth, float size) { return clamp(size * uScale / depth, 1.0, uMaxPx); }
`;
