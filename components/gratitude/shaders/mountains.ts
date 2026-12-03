/* 108.bt's ranges round the valley.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */


/* 108.bt's ranges: their baked colour, greyed toward the night and lit by
   it, then into the haze with distance (each ring its own share, uFar). */
export const PEAK_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying float vDepth;
varying float vY;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vY = (modelMatrix * vec4(position, 1.0)).y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const PEAK_FRAG = /* glsl */ `
uniform vec3 uMoon, uMoonCol, uAmbient, uNight, uHaze;
uniform float uShow, uFar, uDay, uTop, uDim, uHazeK;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vN;
varying float vDepth;
varying float vY;
// The forest's light and dark over them: the map's own, and its grain at a
// finer scale, so the slopes read as wooded, with clearings, not one smooth
// skin. (Mipmapped both, so from far off it averages, not shimmers.)
float forestMottle(vec2 uv) {
  float a = dot(texture2D(uMap, uv).rgb, vec3(0.3, 0.59, 0.11));
  float b = dot(texture2D(uMap, uv * 5.3 + 0.37).rgb, vec3(0.3, 0.59, 0.11));
  return clamp(a * 0.55 + b * 0.45, 0.0, 1.0);
}
void main() {
  vec3 base = texture2D(uMap, vUv).rgb;
  base = mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.55) * 0.7;
  vec3 n = normalize(vN);
  float lit = max(dot(n, uMoon), 0.0);
  // (By night as by day: the forest's colour, deep, the moon on the slopes
  // turned to it and the rest in shadow, and the haze lying low: in the
  // haze's flat blue they stood as cut-outs.)
  float lumN = forestMottle(vUv);
  vec3 c = vec3(0.16, 0.24, 0.12) * (0.45 + 1.1 * lumN) * (uAmbient * 2.0 + uMoonCol * (0.2 + 1.2 * lit));
  float lowN = 1.0 - smoothstep(0.0, uTop, vY);
  // (Darker than the sky behind them, as hills stand against a moonlit
  // sky, with the moon catching their crests: in the haze's blue they were
  // the sky's own colour, their outline weak.)
  float crest = smoothstep(uTop * 0.6, uTop, vY) * lit;
  c = (c * 0.8 + uMoonCol * crest * 0.12) * uDim;
  float haze = clamp(uFar * 0.55 + lowN * 0.2 + smoothstep(1500.0, 3200.0, vDepth) * 0.15, 0.0, 0.9);
  /* By day, in the sun: their slopes lit and shaded by it, so ridge and
     gully show, and less of the haze on the nearer rings, so the forest's
     colour comes through, thickest low down, where it settles, and
     thinner on the crests; the furthest ring still pale. (In the night's
     haze, kept for the day, they stood as flat blue cut-outs, one behind
     another.) */
  float dayK = smoothstep(0.0, 0.45, uDay);
  // (Their forest green, its light and dark from the baked colour: the
  // baked colour itself is the haze's blue-grey already, and lit, it stayed
  // a cut-out.)
  vec3 forest = vec3(0.16, 0.24, 0.12) * (0.45 + 1.1 * lumN);
  vec3 cDay = forest * (uAmbient * 0.6 + uMoonCol * (0.25 + 1.1 * lit));
  float low = 1.0 - smoothstep(0.0, uTop, vY);
  // (Each ring well paler than the one before it: at near the same haze,
  // the middle and furthest stood as one.)
  float hazeDay = clamp((uFar - 0.38) * 1.7 + low * 0.22 + smoothstep(1500.0, 3200.0, vDepth) * 0.15, 0.0, 0.92);
  c = mix(c, cDay, dayK);
  c = mix(c, uHaze, mix(haze, hazeDay, dayK) * uHazeK);
  gl_FragColor = vec4(mix(uNight, c, uShow), 1.0);
}`;
