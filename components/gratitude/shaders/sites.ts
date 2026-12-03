/* The 108 sites: the shade at the foundations' feet, the foundations, the spotlights' beams.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { SOLO, LIT } from "./shared";

/* The shade where a foundation or a lamp meets the ground (aShade: how dark). */
export const CONTACT_VERT = /* glsl */ `
${SOLO}
attribute float aShade;
varying float vShade;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vShade = aShade * (1.0 - away(w.xyz));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const CONTACT_FRAG = /* glsl */ `
uniform float uShow;
varying float vShade;
void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, vShade * uShow);
}`;

export const FOUND_VERT = /* glsl */ `
${SOLO}
varying vec3 vN;
varying float vDepth;
varying float vH;
varying vec3 vW;
void main() {
  vH = position.y;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  w.y -= 0.6 * away((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const FOUND_FRAG = /* glsl */ `
precision highp float;
${LIT}
uniform vec3 uCol;
uniform float uGlow;
uniform sampler2D uStone;
varying vec3 vN;
varying float vDepth;
varying float vH;
varying vec3 vW;
void main() {
  // Laid stone: the rock texture across the top and down the sides.
  vec3 n = normalize(vN);
  vec2 uv = abs(n.y) > 0.5 ? vW.xz : vec2(vW.x + vW.z, vW.y);
  // (uStone: the ground's grain, its rock in alpha.)
  vec3 stone = uCol * (0.55 + 0.75 * texture2D(uStone, uv * 0.9).aaa);
  vec3 c = lit(stone, n, vDepth) * 0.5 + stone * 0.06 * uGlow * uShow;
  gl_FragColor = vec4(c, 1.0);
}`;

/* A spotlight's beam: brightest at the lamp, fading up its length, with a
   faint slow shimmer as if through night air. */
export const BEAM_VERT = /* glsl */ `
${SOLO}
varying float vH;
varying vec3 vN;
varying vec3 vView;
varying float vOn;
void main() {
  vH = position.y;
  vOn = 1.0 - dim((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const BEAM_FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uCol;
uniform float uAlpha, uH, uTime;
varying float vH;
varying vec3 vN;
varying vec3 vView;
varying float vOn;
void main() {
  if (vOn < 0.01) discard;
  float t = clamp(vH / uH, 0.0, 1.0);
  float fall = pow(1.0 - t, 2.2);
  // Brighter where the beam is seen edge-on, so it reads as a volume.
  float rim = 1.0 - abs(dot(normalize(vN), vView));
  float shimmer = 0.85 + 0.15 * sin(uTime * 1.3 + vH * 3.0);
  gl_FragColor = vec4(uCol, uAlpha * vOn * fall * (0.12 + 0.5 * rim * rim) * shimmer);
}`;
