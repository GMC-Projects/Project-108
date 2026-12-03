/* The pointer's effects: its pollen over the meadow and its ripples on the water.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

/* The pointer's trail over the meadow, as 108.bt's pollen: specks kicked up
   where it passes, each rising and drifting out a little and fading in
   LIFE seconds, warm gold, glowing. A size in the world (aSize, px by
   uScale over depth, as DOT's), drawn only on the ground near the eye. */
const POLLEN_LIFE = 1.35;
export const POLLEN_VERT = /* glsl */ `
attribute vec3 aVel;
attribute float aBirth;
attribute float aSize;
attribute vec3 aCol;
uniform float uTime, uScale, uShow, uPx;
varying vec3 vCol;
varying float vA;
void main() {
  float age = uTime - aBirth;
  float life = ${POLLEN_LIFE.toFixed(2)};
  vA = age >= 0.0 && age < life ? (1.0 - age / life) * smoothstep(0.0, 0.12, age) * uShow : 0.0;
  vCol = aCol;
  float a = max(age, 0.0);
  vec3 p = position + aVel * a;
  p.y += aSize * 1.6 * a * a;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vA > 0.0 ? clamp(aSize * uScale / max(-mv.z, 0.01), 1.0, uPx) : 0.0;
}`;

export const POLLEN_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vCol;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.03, 0.5, r)) * vA * 0.28;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol, a);
}`;

/* The pointer's ripples: a square of water RIP_N texels a side, stepped on
   by the wave equation as three.js's gpgpu water and Evan Wallace's WebGL
   Water are: each point's new height from its four neighbours' and its own
   last, a little lost each step. Red the height, green the last. The
   pointer presses the water down along its way since the last frame (uA to
   uB, in the patch's own 0..1, uA.z how wide, uA.w how deep); the patch
   moves under the water by uShift whole texels, so what is on it stays
   where it lies in the world; its edges soak waves up rather than throw
   them back. */
export const RIP_N = 256;
export const RIP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPrev;
uniform vec2 uShift;
uniform vec4 uA, uB;
uniform float uDamp;
varying vec2 vUv;
void main() {
  vec2 e = vec2(1.0 / ${RIP_N}.0);
  vec2 q = vUv + uShift * e;
  vec2 c = texture2D(uPrev, q).rg;
  float n = texture2D(uPrev, q + vec2(0.0, e.y)).r;
  float so = texture2D(uPrev, q - vec2(0.0, e.y)).r;
  float ea = texture2D(uPrev, q + vec2(e.x, 0.0)).r;
  float w = texture2D(uPrev, q - vec2(e.x, 0.0)).r;
  float h = ((n + so + ea + w) * 0.5 - c.g) * uDamp;
  // (Evened out a little toward its neighbours each step: the crests
  // softened, as water's own are.)
  h = mix(h, (n + so + ea + w) * 0.25, 0.04);
  vec2 pa = vUv - uA.xy, ba = uB.xy - uA.xy;
  float k = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-10), 0.0, 1.0);
  float d = length(pa - ba * k);
  if (d < uA.z) h -= (cos(d / uA.z * 3.14159) + 1.0) * 0.5 * uA.w;
  vec2 m = min(vUv, 1.0 - vUv);
  h *= mix(0.9, 1.0, smoothstep(0.0, 0.08, min(m.x, m.y)));
  gl_FragColor = vec4(h, c.r, 0.0, 1.0);
}`;
