/* The chortens and their shadows.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { ARRIVE } from "./shared";

/* The chortens are 108.bt's own (public/gratitude/chorten-hero.glb, their
   chorten.glb, used with their permission), drawn with its own physically
   based materials, and lit by the scene's lights (see "The chortens" below).
   Onto that material: building it course by course from the base up, a line
   of gold light at the course being laid (uRise; aDelay: how long after the
   first this one starts), and the scene's own finish: its colours written out
   as the rest of the scene's are, its haze, its fade to the night. */
export const CHORTEN_VERT_HEAD = /* glsl */ `
uniform float uRise, uBaseM, uTallM;
attribute float aDelay;
varying float vHb;
varying float vBuild;
varying float vDepthC;
`;

/* A chorten's shadow: its own shape flattened along the light (uMoon: the
   moon, then the sun) onto the stone it stands on, and past the stone's
   edge (uFootHalf from its middle) onto the ground, uDrop below; as far up
   it as it has risen (as CHORTEN_*). Dark, and darker by day. */
export const CSHADOW_VERT = /* glsl */ `
uniform vec3 uMoon;
uniform float uRise, uBaseM, uTallM, uFootHalf, uDrop;
attribute float aDelay;
varying float vHb;
varying float vBuild;
void main() {
  vHb = (position.y - uBaseM) / uTallM;
  vBuild = clamp((uRise - aDelay * 0.65) / 0.35, 0.0, 1.0);
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, uBaseM, 0.0, 1.0)).xyz;
  vec3 L = normalize(uMoon);
  L.y = max(L.y, 0.3);
  w.xz -= L.xz * ((w.y - o.y) / L.y);
  vec2 d = abs(w.xz - o.xz);
  w.y = o.y - (max(d.x, d.y) > uFootHalf ? uDrop : 0.0) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const CSHADOW_FRAG = /* glsl */ `
varying float vHb;
varying float vBuild;
void main() {
  if (vBuild <= 0.0 || vHb > vBuild * 1.02) discard;
  // (Into the shadow map, darkest under the base, lighter toward the tip's
  // shadow, as the light spreads round it.)
  gl_FragColor = vec4(vec3(1.0 - 0.45 * clamp(vHb, 0.0, 1.0)), 1.0);
}`;

/* The shadow map softened: one direction of a Gaussian at a time (uStep, in
   the map's own texels). */
export const BLUR_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  float w[5];
  w[0] = 0.2270; w[1] = 0.1946; w[2] = 0.1216; w[3] = 0.0541; w[4] = 0.0162;
  float v = texture2D(uMap, vUv).r * w[0];
  for (int i = 1; i < 5; i++) v += (texture2D(uMap, vUv + uStep * float(i)).r + texture2D(uMap, vUv - uStep * float(i)).r) * w[i];
  gl_FragColor = vec4(v, v, v, 1.0);
}`;

export const CHORTEN_FRAG_HEAD = /* glsl */ `
${ARRIVE}
uniform vec3 uEdge, uHaze, uNight;
uniform float uFogNear, uFogFar, uShow, uDay;
varying float vHb;
varying float vBuild;
varying float vDepthC;
`;

export const CHORTEN_FRAG_TAIL = /* glsl */ `
  gl_FragColor.rgb = sRGBTransferOETF(vec4(max(gl_FragColor.rgb, 0.0), 1.0)).rgb;
  float edge = (1.0 - smoothstep(0.0, 0.08, vBuild * 1.02 - vHb)) * (1.0 - smoothstep(0.96, 1.0, vBuild));
  // (Gentle, and only on those near enough to read as a course being laid:
  // far off, a few bright pixels, it blooms into a white flash; and fading
  // as the day comes up.)
  edge *= (1.0 - smoothstep(8.0, 20.0, vDepthC)) * (1.0 - smoothstep(0.1, 0.5, uDay));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdge, edge * 0.8);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, smoothstep(uFogNear, uFogFar, vDepthC));
  gl_FragColor.rgb = mix(uNight, gl_FragColor.rgb, uShow);
`;
