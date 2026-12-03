/* The sky dome and its clouds.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

/* Originkit's Cloud Sky noise, as 108.bt's sky uses it (its
   surroundings/cloud-noise.glsl.js): the puffs, their erosion and shade.
   Reads uSize, uCoverage and uShadow as globals. */
export const CLOUD_NOISE = /* glsl */ `
vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm2(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise2(p); p *= 2.03; a *= 0.5; }
  return s;
}
vec2 blobs(vec2 uv, float seed) {
  vec2 id = floor(uv), f = fract(uv);
  float best = -1e4, wsum = 0.0, ysum = 0.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h = hash22(id + o + seed);
      if (fract(h.x * 37.1) > uCoverage) continue;
      vec2 c = o + 0.15 + h * 0.7;
      float w = min(2.15, (0.30 + 0.42 * fract(h.y * 19.7)) * uSize);
      vec2 d = f - c;
      float ry = (d.y > 0.0 ? 0.34 : 0.19) * uSize * (0.8 + 0.5 * fract(h.y * 7.3));
      float e = length(vec2(d.x / max(w, 1e-3), d.y / max(ry, 1e-3)));
      float val = 1.0 - e;
      float yN = d.y / max(ry, 1e-3);
      if (val > best) {
        float k = exp(12.0 * (best - val));
        wsum = wsum * k + 1.0; ysum = ysum * k + yN; best = val;
      } else {
        float g = exp(12.0 * (val - best));
        wsum += g; ysum += g * yN;
      }
    }
  }
  return vec2(best, ysum / max(wsum, 1e-4));
}
vec2 cloudField(vec2 uv, float seed, float detailScale) {
  vec2 b = blobs(uv, seed);
  float n = fbm2(uv * detailScale + seed * 3.1) * 0.72 + fbm2(uv * detailScale * 3.3 + seed * 7.7) * 0.28;
  return vec2(b.x - (1.0 - n) * 0.7, b.y);
}
vec3 shadeCloud(float dyNorm, vec3 sky, vec3 cloudCol) {
  float t = smoothstep(-0.95, 0.25, dyNorm);
  vec3 base = mix(cloudCol * 0.52, sky, 0.34);
  return mix(mix(cloudCol, base, uShadow), cloudCol, t);
}`;

/* The sky: a dome round the camera, zenith to horizon, with the sun's glow
   and, at night, stars. */
export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uZenith, uHorizon, uGlow, uSun, uMoonDir, uNight;
uniform float uStars, uMoonAmt, uSunAmt, uShow, uTime, uClouds;
uniform vec3 uCloudCol;
// Originkit's cloud parameters, as 108.bt's sky sets them.
const float uCoverage = 1.0;
const float uSize = 1.3;
const float uSoftness = 2.25;
const float uShadow = 0.7;
const float PI = 3.14159265;
varying vec3 vDir;
${CLOUD_NOISE}
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + 1.0), f.x), f.y), f.z);
}
// One layer of stars: a few per cell, each a different brightness and colour.
vec3 stars(vec3 d, float scale, float density) {
  vec3 cell = floor(d * scale);
  float r = hash(cell);
  if (r < 1.0 - density) return vec3(0.0);
  vec3 at = (cell + 0.5 + (vec3(hash(cell + 1.1), hash(cell + 2.3), hash(cell + 3.7)) - 0.5) * 0.7) / scale;
  float dist = length(d - normalize(at)) * scale;
  float mag = pow(hash(cell + 5.9), 6.0);
  float core = exp(-dist * dist * 60.0) * (0.3 + 1.6 * mag);
  float tw = 0.75 + 0.25 * sin(uTime * (1.5 + 3.0 * hash(cell + 7.1)) + hash(cell) * 50.0);
  float t = hash(cell + 9.3);
  vec3 tint = t < 0.15 ? vec3(1.0, 0.82, 0.68) : t < 0.35 ? vec3(0.78, 0.86, 1.0) : vec3(1.0, 0.98, 0.95);
  return tint * core * tw;
}
// The clouds at a way round the sky (az) and height (elev), over the sky's
// colour c: their colour, and in alpha how thickly they cover it.
vec4 cloudsAt(float az, float elev, vec3 c, vec3 cloudCol) {
  vec2 q = vec2(az * 6.0, elev * 6.0);
  float drift = uTime * 1.28;
  vec3 col = c;
  vec2 cuv = vec2(q.x * 1.4 - drift * 0.014, q.y * 5.5);
  float veil = fbm2(cuv) * fbm2(cuv * 2.3 + 9.0);
  veil = smoothstep(0.24, 0.55, veil) * smoothstep(0.15, 0.7, q.y);
  col = mix(col, cloudCol, veil * 0.35);
  vec2 fd = cloudField(vec2(q.x - drift * 0.026, q.y) * 2.15, 17.0, 11.0);
  float fa = clamp(fd.x * uSoftness, 0.0, 1.0);
  col = mix(col, mix(shadeCloud(fd.y, c, cloudCol), c, 0.55), fa);
  vec2 nuv = vec2(q.x - drift * 0.055, q.y) * 1.05;
  vec2 nd = cloudField(nuv, 3.0, 8.5);
  float na = clamp(nd.x * uSoftness, 0.0, 1.0);
  col = mix(col, shadeCloud(nd.y, c, cloudCol), na);
  return vec4(col, max(fa, na));
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float cover = 0.0;
  vec3 c = mix(uHorizon, uZenith, pow(smoothstep(-0.05, 0.6, h), 0.7));
  // Sun: a broad warm glow along the horizon and a brighter one near it.
  float sun = max(dot(d, uSun), 0.0);
  c += uGlow * (pow(sun, 4.0) * 0.5 + pow(sun, 32.0) * 0.7) * smoothstep(-0.15, 0.2, h);
  float above = smoothstep(-0.02, 0.12, h);
  if (uStars > 0.0) {
    // A moonlit sky: only the brighter stars show, sparse and gentle.
    vec3 st = stars(d, 110.0, 0.022) + stars(d, 220.0, 0.012) * 0.6;
    float moonWash = 1.0 - smoothstep(0.9, 0.99, dot(d, uMoonDir));
    c += st * 0.8 * uStars * above * moonWash;
  }
  // Clouds as 108.bt draws them (Originkit's Cloud Sky): two layers of
  // puffs with rounded tops and flat bases, eroded by noise, and a high
  // cirrus veil, laid round the sky by direction and drifting; lit by the
  // moon at night, white by day.
  {
    float elev = asin(clamp(d.y, 0.0, 1.0));
    float az = atan(d.x, -d.z);
    float lit = pow(max(dot(d, uMoonDir), 0.0), 5.0) * uMoonAmt;
    vec3 cloudCol = mix(uCloudCol, vec3(0.72, 0.75, 0.86), lit);
    vec4 cl = cloudsAt(az, elev, c, cloudCol);
    // (Where the way round comes back to its start, due south behind the
    // valley, the pattern meets its other end; faded from one to the other
    // there, or it stood as a straight seam up the sky.)
    const float SEAM = 0.35;
    if (abs(az) > PI - SEAM) {
      float u = az < 0.0 ? az + 2.0 * PI : az;
      vec4 a = cloudsAt(u, elev, c, cloudCol), b = cloudsAt(u - 2.0 * PI, elev, c, cloudCol);
      cl = mix(a, b, smoothstep(PI - SEAM, PI + SEAM, u));
    }
    c = mix(c, cl.rgb, smoothstep(0.0, 0.12, d.y) * uClouds);
    cover = cl.a * uClouds;
  }
  if (uMoonAmt > 0.0) {
    // The moon: a pale disc with faint seas, in a soft halo.
    float m = dot(d, uMoonDir);
    float disc = smoothstep(0.99978, 0.99983, m);
    float seas = 1.0 - 0.18 * smoothstep(0.45, 0.75, n3(d * 160.0 + 2.0));
    // Over the clouds, dimmed where they are thick, so it shows through a thin one.
    float veiled = 1.0 - 0.7 * cover;
    c += vec3(0.6, 0.64, 0.78) * (pow(max(m, 0.0), 2500.0) * 0.5 + pow(max(m, 0.0), 90.0) * 0.28) * uMoonAmt * veiled;
    c = mix(c, vec3(0.96, 0.95, 0.9) * seas, disc * uMoonAmt * veiled);
  }
  if (uSunAmt > 0.0) {
    // The sun by day, where the moon hung by night: a small white disc in a
    // warm haze, dimmed behind the clouds.
    float m = max(dot(d, uSun), 0.0);
    float veiled = 1.0 - 0.75 * cover;
    c += vec3(1.0, 0.96, 0.86) * (pow(m, 1200.0) * 0.6 + pow(m, 90.0) * 0.12 + pow(m, 12.0) * 0.015) * uSunAmt * veiled;
    c = mix(c, vec3(1.0, 0.99, 0.95), smoothstep(0.99955, 0.99965, m) * uSunAmt * veiled);
  }
  gl_FragColor = vec4(mix(uNight, c, uShow), 1.0);
}`;
