/* The camera's finish: the page's grade, vignette and grain (GRADE), drawn last.
   Moved verbatim from chortenScene.ts; drawn there by core/post.ts. */
import * as THREE from "three";

/* ── The camera's finish, drawn over the whole picture ──
   The bloom (UnrealBloomPass) comes first; then this: the page's grade,
   where uTint maps the picture onto maroon and gold by its brightness, so
   the valley stays in the frame while the chorten stands complete; a
   vignette; and a fine moving grain. */
export const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uTint: { value: 0 },
    uExposure: { value: 1.35 },
    uVibrance: { value: 1.3 },
    uDeep: { value: new THREE.Color() },
    uMaroon: { value: new THREE.Color() },
    uGold: { value: new THREE.Color() },
    uCream: { value: new THREE.Color() },
  },
  vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse;
uniform float uTime, uTint, uExposure, uVibrance;
uniform vec3 uDeep, uMaroon, uGold, uCream;
varying vec2 vUv;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 g = mix(uDeep, uMaroon, smoothstep(0.0, 0.32, l));
  g = mix(g, uGold, smoothstep(0.22, 0.7, l));
  g = mix(g, uCream, smoothstep(0.75, 1.2, l));
  // The lamps and their beams, bright and near colourless, stay white.
  float hi = max(c.r, max(c.g, c.b));
  float sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4);
  float white = smoothstep(0.18, 0.5, l) * (1.0 - smoothstep(0.12, 0.3, sat));
  g = mix(g, vec3(l), white);
  // The valley, brighter and its colours fuller, as 108.bt's is at every
  // hour (the brief's maroon and gold, under uTint, as they are): lifted,
  // the lights rolled off gently so nothing burns out.
  vec3 v = c * uExposure;
  v = v / (1.0 + 0.18 * max(v - 0.6, 0.0));
  float lv = dot(v, vec3(0.299, 0.587, 0.114));
  v = max(mix(vec3(lv), v, uVibrance), 0.0);
  c = mix(v, g, uTint);
  vec2 q = (vUv - 0.5) * vec2(1.0, 0.8);
  c *= 1.0 - 0.2 * smoothstep(0.25, 0.8, length(q));
  c += (hash(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(37.0, 17.0)) - 0.5) * 0.03;
  gl_FragColor = vec4(c, 1.0);
}`,
};
