/* The mist layers in the low ground.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { MIST } from "./shared";

export const MISTLAYER_VERT = /* glsl */ `
attribute float aUnder;
varying float vUnder;
varying vec3 vW;
varying float vDepth;
void main() {
  vUnder = aUnder;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const MISTLAYER_FRAG = /* glsl */ `
${MIST}
uniform vec3 uHaze, uNight;
uniform float uShow, uDay, uTime, uSolo, uAmt, uFogNear, uFogFar;
varying float vUnder;
varying vec3 vW;
varying float vDepth;
void main() {
  // Thick where the ground lies well under it; none where the land comes up
  // through it (a hillside), so it ends softly, not in a line.
  float thick = smoothstep(0.2, 2.2, vUnder);
  // In banks, drifting slowly down the valley.
  vec2 q = vW.xz * 0.012 + vec2(uTime * 0.004, 0.0);
  float banks = 0.5 + 0.3 * sin(q.x * 3.1 + sin(q.y * 2.3) * 1.7) + 0.2 * sin(q.y * 4.7 - q.x * 1.3 + 1.1);
  // Only off in the distance, and only seen from above it.
  float a = thick * banks * smoothstep(120.0, 520.0, vDepth) * smoothstep(-0.5, 2.0, cameraPosition.y - vW.y);
  // (By day, burning off; and gone once CHORTEN stands alone.)
  a *= uAmt * (1.0 - 0.6 * smoothstep(0.2, 0.9, uDay)) * (1.0 - uSolo) * uShow;
  a *= 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  if (a < 0.003) discard;
  gl_FragColor = vec4(mistColour(uHaze), a);
}`;
