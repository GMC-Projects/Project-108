/* The ground: the valley's terrain, the river and its bed.
   Moved verbatim from chortenScene.ts; joined there into the scene's materials. */

import { MIST, LIT } from "./shared";

export const TERRAIN_VERT = /* glsl */ `
attribute vec3 color;
// (TERRAIN_FRAG's river map: red its water, green its gravel; over uRiverBox.)
uniform sampler2D uRiver;
uniform vec4 uRiverBox;
uniform float uRiverOn;
varying float vBed;
varying float vAcross;
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
// (How far down the bank, 0 to 1, how steep it falls there, and which
// way: the sink's gradient.)
varying float vSink;
varying float vSteep;
varying vec2 vFall;
// (TERRAIN_FRAG's zones down the bank: bankAt.)
varying vec2 vBank;
// (The bank's baked light, uBankShade's green and blue.)
varying vec3 vBankLight;
float riverAt(vec2 p, float ch) {
  vec2 u = vec2((p.x - uRiverBox.x) / (uRiverBox.z - uRiverBox.x), (uRiverBox.w - p.y) / (uRiverBox.w - uRiverBox.y));
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return 0.0;
  vec4 r = texture2D(uRiver, u);
  return ch < 0.5 ? r.r : r.r + r.g;
}
// The banks (scripts/valley/bake_bank.py, over uRiverBox). uBank: red and
// green the way into the stone from the grass (whole tenths of a unit and
// their fraction), blue the way to the water. uBankShade, the bank's own
// shape and its light, baked in Blender (bake_bank_shade.py): red how far
// the ground falls below the meadow (0 to 2 units), green how open it is to
// the sky, blue lit by the moon (0 in the cut's shadow). The river's bed
// lies level with the meadow in the land's heights, so it is cut here.
uniform sampler2D uBank, uBankShade;
const float BED_DROP = 1.8;
vec2 boxUv(vec2 p) {
  return vec2((p.x - uRiverBox.x) / (uRiverBox.z - uRiverBox.x), (uRiverBox.w - p.y) / (uRiverBox.w - uRiverBox.y));
}
bool inRiverBox(vec2 u) { return u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0; }
// (The way in from the grass and to the water, in units; off the map, on grass far from it.)
vec2 bankAt(vec2 p) {
  vec2 u = boxUv(p);
  if (!inRiverBox(u)) return vec2(0.0, 25.5);
  vec3 b = texture2D(uBank, u).rgb;
  return vec2((b.r * 255.0 + b.g) / 10.0, b.b * 25.5);
}
float sinkAt(vec2 p) {
  vec2 u = boxUv(p);
  return inRiverBox(u) ? uRiverOn * texture2D(uBankShade, u).r * 2.0 : 0.0;
}
void main() {
  vBed = color.r;
  vAcross = color.g;
  vec3 pos = position;
  vec3 n = normal;
  vec2 wp = (modelMatrix * vec4(position, 1.0)).xz;
  float h = sinkAt(wp);
  vSink = h / BED_DROP;
  vBank = bankAt(wp);
  vec2 bu = boxUv(wp);
  // (Green the sky, blue the moon, alpha the noon sun, from 0.3: bake_bank_shade.py.)
  vBankLight = inRiverBox(bu) ? texture2D(uBankShade, bu).gba : vec3(1.0);
  vSteep = 0.0;
  vFall = vec2(0.0);
  if (h > 0.0001) {
    // (Its slope into the normal, so the sunk gravel is lit as sloping.)
    float e = 0.3;
    vec2 g = vec2(sinkAt(wp + vec2(e, 0.0)) - sinkAt(wp - vec2(e, 0.0)), sinkAt(wp + vec2(0.0, e)) - sinkAt(wp - vec2(0.0, e))) / (2.0 * e);
    pos.y -= h;
    vSteep = length(g);
    vFall = g;
    // (Not over the lip's first fall, where the turf still is: tilted from
    // the moon there, its grass drew a dark seam along the edge.)
    n = normalize(n / max(n.y, 0.2) + vec3(g.x, 0.0, g.y) * smoothstep(0.0, 0.35, h));
  }
  vN = normalize(mat3(modelMatrix) * n);
  vW = (modelMatrix * vec4(pos, 1.0)).xyz;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

/* The ground, painted from four Poly Haven textures (CC0) by height, slope
   and the gravel bed: mossy grass on the valley floor, a darker moss for the
   forested hills, rock on the steepest faces, and river pebbles in the Mau
   Chhu's bed. Each is sampled at two scales and angles and mixed by a broad
   noise, so its tiling never shows, and lit from the terrain's real slopes. */
export const TERRAIN_FRAG = /* glsl */ `
${MIST}
precision highp float;
${LIT}
uniform sampler2D uDetail;
// The ground's materials (scripts/valley/pack_textures.py, Poly Haven, CC0):
// their grain, a channel each (uGrain0: meadow, damp, dirt, rock; uGrain1:
// moss, gravel), and their surface detail, two to a map (uNor0: meadow,
// damp; uNor1: dirt, rock; uNor2: moss, gravel).
uniform sampler2D uGrain0, uGrain1, uNor0, uNor1, uNor2;
// (The gravel's own colour, its stones and the shade between them.)
uniform sampler2D uGravelCol;
// The land's colour, and its shade (red: open to the sky; green: in the
// low moon's light), baked over the valley from above (uBakeBox).
uniform sampler2D uGroundShade;
// How much the groves cover the ground (red; scripts/valley/bake_plants.py).
// The Mao Chhu's bed from the satellite (scripts/valley/bake_river.py): red
// its water, green its gravel, blue the scrub on its islands, over uRiverBox
// (x0, z0, x1, z1); and the moon in the sky, for its glint on the water.
uniform sampler2D uRiver;
uniform vec4 uRiverBox;
uniform vec3 uMoonSky;
// (Off while the river's look is settled: the bed as it was, water filling it.)
uniform float uRiverOn;
uniform vec4 uBakeBox;
// The chortens' shadows, softened, seen from above over uChBox (x0, z0, x1,
// z1), and how dark (uChAmt).
uniform sampler2D uChShadow;
uniform vec4 uChBox;
uniform float uChAmt;
uniform float uWind;
// The pointer's ripples: a patch of water simulated in uRipple (red its
// height), lying over uRipBox (its corner x, z; its size; on or off).
uniform sampler2D uRipple;
uniform vec4 uRipBox;
// Where the gathering the camera comes down among sits (uCrowdBox: its
// corner and size in x, z): in uCrowd, red the soft shadow under each
// person, green their orb's light on the ground before them, blue when that
// orb leaves (its aOrder), against the lights' uGatherT.
uniform sampler2D uCrowd;
uniform vec4 uCrowdBox;
uniform float uCrowdOn, uGatherT;
uniform vec3 uOrbWarm;
// Every gathering, for the warmth of its lights on the ground round it: its
// centre and half-size (x, z, along, across) and its turn.
uniform vec4 uGroups[8];
uniform float uGroupTurn[8];
uniform float uDay, uTime;
varying float vSink;
varying float vSteep;
varying vec2 vFall;
varying vec2 vBank;
varying vec3 vBankLight;
// The bank's own ground (scripts/valley/pack_bank.py, Poly Haven, CC0): grain
// (red damp_sand, green excavated_soil_wall, blue grass_ground, alpha that
// turf's grass). (Its surface detail the gravel's, uNor2: the terrain is at
// the GPU's sixteen textures.)
uniform sampler2D uBankGrain;
// The river's ripples (scripts/valley/bake_water.py): slope across and along
// in red and green, height in blue, tiling, waves drawn out along x.
uniform sampler2D uWaterNor;
varying float vBed;
varying float vAcross;
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y);
}
vec3 tex2(sampler2D t, vec2 p, float s, float m) {
  vec2 r = mat2(0.8, -0.6, 0.6, 0.8) * p;
  return mix(texture2D(t, p * s).rgb, texture2D(t, r * s * 0.37 + 0.31).rgb, m);
}
void main() {
  vec3 n = normalize(vN);
  vec2 p = vW.xz;
  float m = smoothstep(0.3, 0.7, vn(p * 0.012 + 4.0));
  float slope = 1.0 - n.y;

  vec2 bakeUv = vec2((p.x - uBakeBox.x) / (uBakeBox.z - uBakeBox.x), (uBakeBox.w - p.y) / (uBakeBox.w - uBakeBox.y));
  vec3 shadeT = texture2D(uGroundShade, bakeUv).rgb;
  vec2 shade = shadeT.rg;

  /* The land, painted as 108.bt's is: what each place is (meadow, damp
     ground, dirt, rock, moss on rock) from its slope, its wetness, its folds
     and a broad variation; its light from the moon, low, on the surface's
     own detail, shadowed by the hills and darker in the folds; and its
     colour taken from that light along the material's own ramp (shadow,
     mid, lit, and the moon's cool sheen on what faces the eye), so the
     greens are always the brief's, whatever the photographs' own. */
  float macro = vn(p * 0.006) * 0.6 + vn(p * 0.021 + 3.0) * 0.4;
  float patchN = vn(p * 0.045 + 7.0) * 0.7 + vn(p * 0.13 + 1.0) * 0.3;
  float gully = 1.0 - smoothstep(0.78, 0.97, shade.r);
  // The river's map (bake_river.py): red its water, green its gravel, blue
  // its bank, out from the stone into the grass; nothing outside uRiverBox.
  vec2 rUv = vec2((p.x - uRiverBox.x) / (uRiverBox.z - uRiverBox.x), (uRiverBox.w - p.y) / (uRiverBox.w - uRiverBox.y));
  float inBox = uRiverOn * step(0.0, rUv.x) * step(rUv.x, 1.0) * step(0.0, rUv.y) * step(rUv.y, 1.0);
  vec3 rv = vec3(0.0);
  // (The water's outline smoothed: the map read round the point, so its
  // edge runs in a soft line, not along the map's pixels. Only inside its
  // box: outside it all ten reads came to nothing, on every pixel.)
  if (inBox > 0.5) {
    rv = texture2D(uRiver, clamp(rUv, 0.0, 1.0)).rgb;
    vec2 du = vec2(1.6 / (uRiverBox.z - uRiverBox.x), 1.6 / (uRiverBox.w - uRiverBox.y));
    float w = rv.r * 2.0;
    w += texture2D(uRiver, clamp(rUv + vec2(du.x, 0.0), 0.0, 1.0)).r + texture2D(uRiver, clamp(rUv - vec2(du.x, 0.0), 0.0, 1.0)).r;
    w += texture2D(uRiver, clamp(rUv + vec2(0.0, du.y), 0.0, 1.0)).r + texture2D(uRiver, clamp(rUv - vec2(0.0, du.y), 0.0, 1.0)).r;
    w += texture2D(uRiver, clamp(rUv + du, 0.0, 1.0)).r + texture2D(uRiver, clamp(rUv - du, 0.0, 1.0)).r;
    w += texture2D(uRiver, clamp(rUv + vec2(du.x, -du.y), 0.0, 1.0)).r + texture2D(uRiver, clamp(rUv - vec2(du.x, -du.y), 0.0, 1.0)).r;
    rv.r = w / 10.0 * inBox;
  }
  // (The grass by the river damp and dark, out to the bank's end.)
  float nearWater = rv.b * rv.b;
  // Rock on the steep faces, and along the crests: open to the sky all round
  // (the bake's red), up off the floor, broken by noise into outcrops.
  float crest = smoothstep(0.955, 0.99, shade.r) * smoothstep(0.1, 0.25, slope) * smoothstep(10.0, 22.0, vW.y);
  float wRock = max(smoothstep(0.36, 0.52, slope + (macro - 0.5) * 0.18), crest * smoothstep(0.45, 0.7, patchN));
  float wMoss = smoothstep(0.22, 0.38, slope + (patchN - 0.5) * 0.12) * (1.0 - wRock);
  float wDamp = clamp(max(nearWater * 0.85, gully * 0.75) * (0.7 + 0.6 * patchN), 0.0, 1.0) * (1.0 - wRock) * (1.0 - wMoss * 0.5);
  float wDirt = smoothstep(0.66, 0.74, patchN) * (1.0 - smoothstep(0.08, 0.2, slope)) * (1.0 - wDamp) * 0.7;
  // (Few bare patches near the eye, where they read as dirt on the meadow,
  // not as its variety.)
  wDirt *= 1.0 - 0.7 * (1.0 - smoothstep(20.0, 80.0, vDepth));
  float wMeadow = max(0.0, 1.0 - wRock - wMoss - wDamp - wDirt);
  // The grain and the detail: each at two sizes, the smaller fading out with
  // distance before it can shimmer; rock and moss also from the side, so
  // the steep faces do not stretch.
  float far = smoothstep(25.0, 140.0, vDepth);
  vec2 ua = p * 0.16, ub = mat2(0.8, -0.6, 0.6, 0.8) * p * 0.031 + 0.37;
  vec4 g0 = mix(texture2D(uGrain0, ua), texture2D(uGrain0, ub), far * 0.7 + 0.15);
  // (Each read only where its material lies: on the meadow, most of the
  // valley, they came to nothing. Weighed by zero, the same picture.)
  vec3 tw = pow(abs(n), vec3(4.0));
  tw /= tw.x + tw.y + tw.z;
  float rockSide = 0.0, mossSide = 0.0;
  if (wRock > 0.0) rockSide = texture2D(uGrain0, vW.zy * 0.12).a * tw.x + texture2D(uGrain0, vW.xy * 0.12).a * tw.z + g0.a * tw.y;
  if (wMoss > 0.0) {
    vec4 g1 = mix(texture2D(uGrain1, ua), texture2D(uGrain1, ub), far * 0.7 + 0.15);
    mossSide = texture2D(uGrain1, vW.zy * 0.12).r * tw.x + texture2D(uGrain1, vW.xy * 0.12).r * tw.z + g1.r * tw.y;
  }
  float grainV = g0.r * wMeadow + g0.g * wDamp + g0.b * wDirt + rockSide * wRock + mossSide * wMoss - 0.5;
  vec4 n0 = mix(texture2D(uNor0, ua), texture2D(uNor0, ub), far * 0.7 + 0.15);
  vec2 dn = n0.rg * wMeadow + n0.ba * wDamp;
  if (wDirt + wRock > 0.0) {
    vec4 n1 = mix(texture2D(uNor1, ua), texture2D(uNor1, ub), far * 0.7 + 0.15);
    dn += n1.rg * wDirt + n1.ba * wRock;
  }
  if (wMoss > 0.0) {
    vec4 n2 = mix(texture2D(uNor2, ua), texture2D(uNor2, ub), far * 0.7 + 0.15);
    dn += n2.rg * wMoss;
  }
  dn = dn * 2.0 - (wMeadow + wDamp + wDirt + wRock + wMoss);
  // (Laid flat over the ground from above: x along the world's x, y along
  // its z; strongest close by, where the moon's skim can find it.)
  vec3 nd = normalize(n + vec3(dn.x, 0.0, -dn.y) * mix(0.9, 0.35, far));
  // The moon's light: as if low, skimming, so ridges and the surface's
  // own detail stand out; shadowed by the hills; darker in the folds.
  vec3 rl = normalize(vec3(uMoon.x, uMoon.y * 0.4, uMoon.z));
  // (Flat ground lands at the ramp's middle; slopes turned to the moon at its
  // lit end, those turned away in shadow.)
  float L = clamp(dot(nd, rl) * 1.05 - 0.12, 0.0, 1.0);
  L *= mix(0.3, 1.0, shade.g) * mix(0.5, 1.0, smoothstep(0.55, 1.0, shade.r));
  L = clamp(L + grainV * mix(0.55, 0.25, far), 0.0, 1.0);
  // The brief's ramps (shadow, mid, lit), for each material.
  #define RAMP(s, m, l) mix(mix(s, m, smoothstep(0.0, 0.5, L)), l, smoothstep(0.5, 1.0, L))
  // (Cool, deep emerald even where the moon is on it: lit, it reads lighter,
  // never yellower; yellow-olive under the moon read as daylight.)
  vec3 meadow = RAMP(vec3(0.05, 0.096, 0.04), vec3(0.078, 0.14, 0.058), vec3(0.13, 0.192, 0.105));
  // (Some of the meadow a cooler, bluer green, some a touch warmer.)
  meadow *= mix(vec3(0.94, 1.0, 1.08), vec3(1.03, 1.03, 0.95), macro);
  // The slopes turned to the moon drier and paler, the grass thinner there;
  // the hollows lush and dark.
  float parched = smoothstep(0.15, 0.6, dot(n, normalize(vec3(rl.x, 0.0, rl.z)))) * smoothstep(0.04, 0.2, slope);
  meadow = mix(meadow, meadow * vec3(1.1, 1.12, 1.05), parched * 0.6);
  meadow *= mix(1.0, 0.78, gully);
  vec3 dampC = RAMP(vec3(0.043, 0.078, 0.043), vec3(0.078, 0.118, 0.071), vec3(0.133, 0.169, 0.125));
  vec3 dirtC = RAMP(vec3(0.082, 0.082, 0.063), vec3(0.137, 0.137, 0.102), vec3(0.212, 0.208, 0.165));
  vec3 rockC = RAMP(vec3(0.071, 0.09, 0.11), vec3(0.125, 0.149, 0.169), vec3(0.204, 0.235, 0.267));
  vec3 mossC = mix(rockC, meadow, 0.55);
  vec3 c = meadow * wMeadow + dampC * wDamp + dirtC * wDirt + rockC * wRock + mossC * wMoss;
  // Under the groves and just past them, the ground in their shade: dark,
  // the forest floor's, so a grove reads as one soft mass on the hill.
  // (Packed into the land's shade map, its blue: the land's shader is at
  // its sixteen textures.)
  float cover = shadeT.b;
  c = mix(c, c * vec3(0.5, 0.56, 0.52), cover);
  // Broad light and dark over the land, so from up here no hill and no
  // stretch of the floor is one tone: at three sizes, strongest far off,
  // where the grain no longer carries.
  float tone = vn(p * 0.0045 + 11.0) * 0.5 + vn(p * 0.013 + 5.0) * 0.3 + vn(p * 0.04 + 2.0) * 0.2;
  c *= mix(1.0, 0.72 + tone * 0.56, 0.55 + 0.45 * far);
  // The grass's own coarse pattern (clumps, worn patches, stones), a few
  // metres across: kept where the fine grain has faded, so from up here the
  // hills are textured, not airbrushed.
  float coarse = texture2D(uGrain0, p * 0.021 + 0.13).r * 0.6 + texture2D(uGrain0, mat2(0.6, -0.8, 0.8, 0.6) * p * 0.0073 + 0.61).a * 0.4;
  c *= mix(1.0, 0.62 + coarse * 0.76, 0.35 + 0.55 * far);
  // The moon's cool sheen, where the land turns from the eye (ridges, the
  // shoulders of the hills): strongest on rock.
  // (Not close by, where the grass stands on it: its floor is in the
  // blades' shade, with no sheen.)
  float nearG = 1.0 - smoothstep(0.8, 9.0, vDepth);
  vec3 toEye = normalize(cameraPosition - vW);
  float rim = pow(1.0 - clamp(dot(nd, toEye), 0.0, 1.0), 3.0) * smoothstep(0.2, 0.8, L) * (1.0 - nearG);
  c += mix(vec3(0.2, 0.26, 0.23), vec3(0.29, 0.333, 0.408), wRock) * rim * 0.35;
  // Close by, where the people sit: the meadow's own blades and soil (108.bt's
  // ground detail), at two scales, and the turf's shaded floor under the
  // blades (BLADE_*), darker than they are.
  if (nearG > 0.0) {
    vec2 r2 = mat2(0.8, -0.6, 0.6, 0.8) * p;
    float dt = texture2D(uDetail, p * 3.7).r * 0.6 + texture2D(uDetail, r2 * 1.3 + 0.37).r * 0.4;
    c *= mix(1.0, 0.45 + dt * 1.1, nearG * 0.8);
    c *= 1.0 - 0.22 * nearG;
  }
  // The wind over the meadow: broad, slow swells of a lighter green passing
  // over the flat ground, the blades bent over and their paler sides to
  // the light, as a breeze reads across a field from afar. (In narrow,
  // patchy bands they stood still in any one frame as worm-shaped blotches,
  // and on the far bank, seen across the river, fell under a pixel and
  // were cut, so one bank had them and the other not; on the hills too.)
  // The meadow is painted, its own blades too fine to bend; only the close
  // grass, made blade by blade, moves itself.
  if (uWind > 0.0 && vDepth < 260.0) {
    vec2 wd = normalize(vec2(0.2, 1.0));
    float ph = dot(p, wd) * 0.85 - uTime * 0.55 + (vn(p * 0.08 + 4.0) - 0.5) * 2.2;
    float g = 0.5 + 0.5 * sin(ph);
    g = g * g * (3.0 - 2.0 * g);
    // (Waxing and waning along their length, broadly.)
    g *= mix(0.45, 1.0, smoothstep(0.2, 0.8, vn(p * 0.06 - wd * uTime * 0.12 + 9.0)));
    float px = fwidth(ph);
    float k = wMeadow * (1.0 - smoothstep(0.03, 0.08, slope)) * (1.0 - smoothstep(0.5, 1.2, px)) * smoothstep(1.5, 6.0, vDepth) * uWind;
    c *= 1.0 + (g - 0.4) * 0.04 * k;
    c = mix(c, c * vec3(1.03, 1.05, 0.99), g * 0.22 * k);
  }
  vec2 chUv = vec2((p.x - uChBox.x) / (uChBox.z - uChBox.x), (uChBox.w - p.y) / (uChBox.w - uChBox.y));
  if (uChAmt > 0.0 && chUv.x > 0.0 && chUv.x < 1.0 && chUv.y > 0.0 && chUv.y < 1.0) c *= 1.0 - uChAmt * texture2D(uChShadow, chUv).r;
  // (By day, the ending: a natural green, lighter, a little greyed at first
  // light; by noon brighter and fuller, in broad lighter, drier stretches
  // and deeper ones, as a sunlit meadow is.)
  float dayK = smoothstep(0.0, 0.45, uDay);
  float noonK = smoothstep(0.55, 1.0, uDay);
  vec3 dayC = c * mix(vec3(1.75, 1.7, 1.5), vec3(2.3, 2.25, 1.8) * (0.86 + 0.28 * macro), noonK);
  dayC = mix(dayC, dayC * vec3(1.08, 1.04, 0.86), noonK * smoothstep(0.55, 0.85, patchN) * 0.6);
  dayC = mix(dayC, vec3(dot(dayC, vec3(0.3, 0.59, 0.11))), mix(0.3, 0.1, noonK));
  c = mix(c, dayC, dayK);
  vec3 land = c;

  // The Mau Chhu: water fills the bed, with a thin strip of pebbles along
  // each bank and a few slim islands lying with the current.
  // (Under the river box's own painting below, never seen but at its edges;
  // the gravel's colour, uGravelCol, so it costs no texture of its own.)
  // A ragged bank, not a ruled line: the edge wanders with noise at two
  // scales, grass creeps onto the gravel in tufts, and a darker band of
  // damp ground runs along it.
  float edgeN = vn(p * 0.035) * 0.65 + vn(p * 0.14 + 5.0) * 0.35;
  float bedM = smoothstep(0.2, 0.8, vBed + (edgeN - 0.5) * 0.7);
  float tufts = smoothstep(0.5, 0.72, vn(p * 0.09 + 11.0)) * (1.0 - smoothstep(0.6, 1.0, vBed));
  bedM *= 1.0 - tufts * 0.8;
  // (The old bed's own painting only where it shows: under the river's box
  // the river is painted over it, and over the meadow its mask is nought.)
  if (bedM > 0.0 && inBox < 0.5) {
    vec3 stones = tex2(uGravelCol, p, 0.11, m) * 0.4;
    float wobble = (vn(vec2(p.x * 0.03, 1.7)) - 0.5) * 0.08;
    float edge = min(vAcross, 1.0 - vAcross) + wobble;
    float dry = 1.0 - smoothstep(0.04, 0.09, edge);
    // Broad across and long in the flow, so they are simple lozenges, never forks.
    float isle = vn(vec2(p.x * 0.007, vAcross * 3.0)) * 0.85 + vn(vec2(p.x * 0.02, vAcross * 6.0) + 3.0) * 0.15;
    // No islands in the narrow reach below the gorge, where they would squeeze
    // into slivers; they appear only once the bed has widened.
    float wide = smoothstep(200.0, 260.0, p.x);
    dry = max(dry, smoothstep(0.74, 0.78, isle) * smoothstep(0.18, 0.32, edge) * wide);
    // Dark water holding the sky; fine ripples, long in the flow, carried
    // downstream; a soft path of moonlight down its length.
    float t = uTime;
    float rip = vn(vec2(p.x * 0.35 - t * 1.2, p.y * 2.2)) * 0.6 + vn(vec2(p.x * 0.9 - t * 2.0, p.y * 4.5) + 7.0) * 0.4;
    float streak = smoothstep(0.62, 0.8, rip) * (1.0 - smoothstep(150.0, 600.0, vDepth));
    vec3 deep = mix(vec3(0.03, 0.05, 0.09), vec3(0.14, 0.24, 0.26), uDay);
    vec3 water = mix(deep, uHaze, mix(0.35, 0.15, uDay));
    water += mix(vec3(0.5, 0.56, 0.72), vec3(0.7, 0.78, 0.8), uDay) * streak * mix(0.22, 0.15, uDay);
    float sheen = smoothstep(0.3, 0.7, vn(vec2(p.x * 0.02 - t * 0.2, p.y * 0.05)));
    water += vec3(0.08, 0.1, 0.14) * sheen * (1.0 - uDay);
    // The water's edge: a pale lip of wet stone.
    float lip = smoothstep(0.0, 0.6, dry) * (1.0 - smoothstep(0.6, 1.0, dry));
    vec3 bedCol = mix(water, stones, dry);
    bedCol = mix(bedCol, stones * 1.15, lip * 0.4);
    // (The bed keeps its own light until the river is rebuilt.)
    float night = 1.0 - smoothstep(0.0, 0.3, uDay);
    bedCol = mix(bedCol, vec3(dot(bedCol, vec3(0.3, 0.59, 0.11))) * vec3(0.9, 0.97, 1.08), 0.2 * night);
    float l = clamp(dot(n, rl) * 1.15 + 0.1, 0.0, 1.0) * mix(0.3, 1.0, shade.g);
    vec3 key = mix(uMoonCol, vec3(dot(uMoonCol, vec3(0.333))), 0.55 * night) * mix(1.0, 1.15, night);
    bedCol *= (uAmbient * mix(1.0, 1.3, night) + key * l) * mix(0.35, 1.0, smoothstep(0.45, 1.0, shade.r));
    c = mix(land, bedCol, bedM);
  }

  /* The river, as bake_river.py draws it: winding down from the gorge,
     gravel bars on the inside of its bends and a strip of stone along its
     edges, side channels across the widest bars; the water deep, taking
     the sky where it is seen at a low angle, rippled as it runs downstream
     (+x), with the moon's path glinting on it. */
  if (inBox > 0.5) {
    vec3 stones = tex2(uGravelCol, p, 0.11, m) * 0.4;
    /* The stone: a river's shingle, dry and pale on the bars' crowns, darker
       and wet toward the water, in streaks laid down along the flow; sand
       between; and at its landward edge the grass growing out over it in
       tufts, so stone and meadow meet raggedly, not on a line. */
    float nearS = 1.0 - smoothstep(6.0, 40.0, vDepth);
    // (Cobbles, dry_river_pebbles (scripts/valley/pack_gravel.py): sorted by
    // the river as real banks are, finer up the bank and coarser down by the
    // water, so the stones themselves grow as the bank falls; each size at
    // two scales, the larger for far off, where the smaller would blur.)
    // (At about the stones' own size, a hand to a foot across: drawn bigger,
    // as they were, they read as rubble from the page's heights.)
    vec2 uA = p * 1.6, uB = mat2(0.8, -0.6, 0.6, 0.8) * p * 0.5 + 0.17;
    vec2 uA2 = mat2(0.6, 0.8, -0.8, 0.6) * p * 0.75 + 0.41, uB2 = p * 0.24 + 0.63;
    // (Coarser toward the water, and in patches anywhere over the bars, as
    // floods leave them: fine gravel here, a spread of big cobbles there,
    // not one even size, nor a row of them traced along the water.)
    float coarse = clamp(smoothstep(0.35, 0.9, vSink) * 0.55 * smoothstep(0.3, 0.6, vn(p * 0.12 + 17.0)) + smoothstep(0.5, 0.72, vn(p * 0.055 + 31.0)), 0.0, 1.0);
    float gA = mix(texture2D(uGrain1, uA).g, texture2D(uGrain1, uA2).g, coarse);
    float gB = mix(texture2D(uGrain1, uB).g, texture2D(uGrain1, uB2).g, coarse);
    vec4 nA = mix(texture2D(uNor2, uA), texture2D(uNor2, uA2), coarse);
    vec4 nB = mix(texture2D(uNor2, uB), texture2D(uNor2, uB2), coarse);
    vec3 cA = mix(texture2D(uGravelCol, uA).rgb, texture2D(uGravelCol, uA2).rgb, coarse);
    vec3 cB = mix(texture2D(uGravelCol, uB).rgb, texture2D(uGravelCol, uB2).rgb, coarse);
    float stoneG = mix(gB, gA * 0.65 + gB * 0.35, nearS);
    vec2 sn = mix(nB.ba, nA.ba, nearS) * 2.0 - 1.0;
    // (On the slope with the sky's floor the sand has, then its own relief.)
    float gL = clamp(dot(normalize(n + vec3(sn.x, 0.0, -sn.y) * 1.1), rl) * 1.05 - 0.05, 0.0, 1.0);
    gL = clamp(max(gL, 0.5 * smoothstep(0.05, 0.8, vSteep)) + (stoneG - 0.5) * mix(0.8, 1.2, nearS), 0.0, 1.0);
    gL *= mix(0.4, 1.0, shade.g);
    vec3 gravelC = mix(mix(vec3(0.1, 0.102, 0.105), vec3(0.2, 0.203, 0.21), smoothstep(0.0, 0.5, gL)), vec3(0.32, 0.325, 0.335), smoothstep(0.5, 1.0, gL));
    // (The stones' own colours, greys and tans, kept a little.)
    vec3 sc = mix(cB, cA * 0.65 + cB * 0.35, nearS);
    gravelC *= mix(vec3(1.0), sc / max(dot(sc, vec3(0.333)), 0.05), 0.22);
    // The bank, as a river leaves it, and lit as baked (uBankShade): sand
    // over most of it, the cobbles in a band along the water, where the
    // current washes the fines away, and only a few strewn up the slope; the
    // cut's face bare silt; the meadow's turf ending at the lip. Every edge
    // between them is blended by height, as material meets material in
    // fact: the stones come up through the sand where it thins, each by its
    // own height (stoneG, their tops bright), and the turf breaks up at the
    // lip into its own clumps (grass_ground's grass), soil between, not
    // along a line or a blur.
    float hDrop = vSink * 1.8; // (TERRAIN_VERT's BED_DROP: the fall in units.)
    float jag = vn(p * 0.3 + 5.0) - 0.5 + (vn(p * 1.1 + 2.0) - 0.5) * 0.4;
    // (The sand: damp_sand, lit by the bank's own slope.)
    vec2 sA = p * 1.1, sB = mat2(0.8, -0.6, 0.6, 0.8) * p * 0.27 + 0.3;
    vec4 bgA = texture2D(uBankGrain, sA), bgB = texture2D(uBankGrain, sB);
    float sG = mix(bgB.r, bgA.r * 0.65 + bgB.r * 0.35, nearS);
    vec2 along = normalize(vec2(-vFall.y, vFall.x) + vec2(1e-4, 0.0));
    float wallT = smoothstep(0.1, 0.8, vSteep);
    vec2 sNo = (mix(texture2D(uNor2, sB).ba, texture2D(uNor2, sA).ba, nearS) * 2.0 - 1.0) * 0.4;
    vec3 sGrain = vec3(sNo.x, 0.0, -sNo.y) * 0.6;
    float sL = clamp(dot(normalize(n + sGrain), rl) * 1.05 - 0.05, 0.0, 1.0);
    // (Only a third of the slope's own light: in full, the bank falling
    // away from the moon came out a shade of grey beside the bright one
    // across the water, as if of another stuff. The two are the same sand.)
    sL = mix(clamp(dot(normalize(vec3(0.0, 1.0, 0.0) + sGrain), rl) * 1.05 - 0.05, 0.0, 1.0), sL, 0.35);
    sL *= mix(0.4, 1.0, shade.g);
    // (A steep face turned from the moon still has the sky on it, and the
    // bright sand below: lit by them at about the level ground's light, not
    // the moon's black side.)
    sL = max(sL, 0.5 * smoothstep(0.05, 0.8, vSteep));
    // (Its grain over that, not under it: taken into the light before the
    // sky's floor, the floor flattened it away and the slope read smooth
    // beside the grainy level sand.)
    sL = clamp(sL + (sG - 0.5) * mix(0.4, 0.8, nearS), 0.0, 1.0);
    // (damp_sand's own brown, greyed toward the Mao Chhu's grey micaceous
    // sand; damper and a little darker over the last metres to the water.)
    vec3 sandC = mix(vec3(0.488, 0.369, 0.218) / 0.39, vec3(1.0), 0.9) * mix(0.13, 0.31, sL);
    // (Not one even colour: in broad patches a cooler grey silt, a warmer
    // dry sand, as floods lay them down in turn.)
    float silt = vn(p * 0.06 + 41.0) * 0.65 + vn(p * 0.21 + 7.0) * 0.35;
    sandC *= mix(vec3(0.94, 0.97, 1.02), vec3(1.05, 1.01, 0.94), smoothstep(0.3, 0.7, silt));
    // (Over a fixed width from the waterline, not the bank's whole breadth:
    // measured out to three units, a narrow cut bank's sand was damp, and
    // dark, from the water to the foot of the cut.)
    sandC *= mix(0.84, 1.0, smoothstep(0.0, 2.4, vBank.y + jag * 1.2));
    // (Broad, soft changes of tone over it: drier crowns, damper hollows.)
    sandC *= mix(0.92, 1.08, vn(p * 0.04 + 11.0) * 0.6 + vn(p * 0.13 + 2.0) * 0.4);
    // (Lit by its slope as a relief map is, the slope drawn three times as
    // steep for the light alone: a bar's fall to the water is too gentle for
    // the true light to show from the page's heights, as a real one shows it
    // to the eye by its sheen and its shadows. Faces toward the light a
    // little brighter, those away a shade darker, the flat as it was.)
    vec3 Lsl = normalize(uMoon);
    float relief = dot(normalize(vec3(vFall.x * 3.0, 1.0, vFall.y * 3.0)), Lsl) - Lsl.y;
    // (Toward the light by more than away: the shaded side is filled by the
    // sky and the bright bar, and kept from going dark again.)
    // (Not on the cut's wall, whose steepness, drawn three times over, put
    // it all in the shade side: there the sky and the bar light it.)
    // (And by steepness, not at a threshold, so wall, talus and bar meet in
    // one tone with no line between.)
    float wallK = smoothstep(0.05, 0.8, vSteep);
    sandC *= mix(clamp(1.0 + relief * (relief > 0.0 ? 0.9 : 0.2), 0.93, 1.25), 0.96, wallK);
    // (The stones: in a band along the water two to four metres wide, its
    // width wandering, and a few on the slope above, fewer the higher.)
    // (Its top thinning out into the sand over a broad margin, the larger
    // stones standing furthest up it, so no line marks where it ends.)
    // (Narrower where the bank is narrow: the same three metres on a cut
    // bank's short strip covered nearly all of it, and in grey stones it
    // read as another, darker bank from the sandy bar across the water.)
    float bandK = mix(0.4, 1.0, smoothstep(4.0, 12.0, vBank.x + vBank.y));
    float stoneAmt = 1.0 - smoothstep(0.3 * bandK, 3.2 * bandK, vBank.y + jag * 2.2 * bandK);
    stoneAmt = max(stoneAmt, 0.55 * smoothstep(0.74, 0.86, vn(p * 0.5 + 9.0)) * (1.0 - smoothstep(1.0 * bandK, 5.0 * bandK, vBank.y)));
    // (And down the slope under the cut, the stones fallen out of it with
    // the sand, scattered, thinning toward the turf: bare, it read smooth
    // beside the stony level ground.)
    stoneAmt = max(stoneAmt, 0.5 * smoothstep(0.45, 0.7, vn(p * 3.2 + 3.0)) * smoothstep(0.25, 0.8, hDrop) * smoothstep(0.05, 0.4, vSteep));
    float stoneSel = smoothstep(-0.06, 0.06, stoneAmt - 0.5 + (stoneG - 0.5) * 1.4);
    vec3 groundC = mix(sandC, gravelC, stoneSel);
    // (The cut's face: the bank's own sand and silt, bared, a little browner
    // than the sand below and with its runnels down it (excavated_soil_wall,
    // laid on the face, along the bank and up it); lit as the sand is, by
    // its own slope, the sky and the bright bar below it filling its shade,
    // not dark earth.)
    // (excavated_soil_wall at its own scale, its layers and runnels clear:
    // faint, the wall read as a blur beside the crisp stones.)
    vec2 fUv = vec2(dot(p, along), vW.y * 1.3) * 1.4;
    float soG = texture2D(uBankGrain, fUv).g * 0.7 + texture2D(uBankGrain, fUv * 0.31 + 0.5).g * 0.3;
    // (Dry silt: near the sand's own colour, a touch browner, in faint
    // runnels down it.)
    vec3 faceC = sandC * vec3(0.99, 0.96, 0.91) * mix(0.72, 1.18, soG);
    // (Into the sand below over a broad, broken margin, as the talus is its
    // own fallen sand: no line where the wall ends.)
    float face = smoothstep(0.35, 1.4, vSteep + jag * 0.5) * (1.0 - smoothstep(0.6, 1.3, hDrop + jag * 0.15));
    // (Only faintly: the wall is the sand's own slope, rolling down to the
    // stones, not a band of its own.)
    groundC = mix(groundC, faceC, face * 0.35);
    // (The meadow's edge, as one is: over the lip's first fall the turf
    // thins into its own clumps standing on the sand (grass_ground's grass,
    // turfH), each drier and paler the further out, the sand between them,
    // until the last tufts give out; wide on a bar's gentle fall, narrow on
    // a cut's steep one. No line along it, light or dark.)
    vec4 tg = texture2D(uBankGrain, p * 0.7 + 0.2);
    float turfH = tg.a * 0.5 + tg.b * 0.25 + vn(p * 2.3 + 7.0) * 0.25;
    float edgeT = smoothstep(0.0, 0.26, hDrop + jag * 0.07);
    float grassSel = smoothstep(-0.07, 0.07, (1.0 - edgeT) - 0.5 + (turfH - 0.5) * 1.0);
    // (All meadow where the ground has not begun to fall: the edge's noise
    // only moves the lip, never out onto the level grass.)
    grassSel = max(grassSel, 1.0 - smoothstep(0.0, 0.03, hDrop));
    // (Dried grass: the meadow's own, its green gone to straw, as bright.)
    vec3 straw = vec3(dot(land, vec3(0.3, 0.59, 0.11))) * vec3(1.22, 1.08, 0.72);
    vec3 riverC = groundC;
    // (The meadow in the last metre before the lip a little worn, in patches.)
    vec3 bankLand = mix(land, mix(land, straw, 0.35), smoothstep(0.0, 0.6, vBank.x) * smoothstep(0.4, 0.7, tg.b));
    bankLand = mix(bankLand, mix(land, straw, 0.6), smoothstep(0.1, 0.8, edgeT));
    // (By day, the bank pale, lighter than the grass, as sand and shingle
    // are in sun.)
    riverC = mix(riverC, riverC * vec3(1.85, 1.84, 1.8), dayK);
    riverC = mix(riverC, bankLand, grassSel);
    // Its light, baked (bake_bank_shade.py): the sky shut out at the foot of
    // the cut and in the hollows, and by night the cut's shadow on the bank
    // below; softly, the sky and the sand's own light filling them.
    float aoK = smoothstep(0.7, 1.0, vBankLight.x);
    // (By day, the cut's shadow from the low noon sun on the bank below it,
    // the sky filling it.)
    float sunLit = clamp((vBankLight.z - 0.3) / 0.7, 0.0, 1.0);
    float bankK = mix(0.78, 1.0, aoK) * mix(1.0, mix(0.76, 1.0, vBankLight.y), 1.0 - dayK);
    // (Together, on the sand below the cut, no darker than the face's own
    // shade allows: on a narrow cut bank the crease's shade, the cut's moon
    // shadow, the damp and the slope's own fall from the moon all lay over
    // the same strip and multiplied it nearly to black. The face keeps more
    // of them, the sky still on it.)
    riverC *= max(bankK, 0.9);
    // (Outside that floor: a shadow, not a shading.)
    riverC *= mix(1.0, mix(0.72, 1.0, sunLit), dayK);
    float t = uTime;
    float rough = 0.35 + 0.9 * smoothstep(0.3, 0.7, vn(p * 0.035 + vec2(-t * 0.015, 0.0)));
    /* Its ripples (uWaterNor, scripts/valley/bake_water.py), twice, at two
       scales, drifting downstream (+x) at two paces, so they never repeat in
       step. (Made of noise alone, they were soft blotches, the same
       everywhere and going nowhere.) */
    // (In the world's own x and z, the river's way near enough. Turned to
    // its course as read off the water map, they tore along contour lines:
    // an 8-bit map turns the course in small steps, and coordinates hundreds
    // of units out swing far at each.)
    vec3 wa = texture2D(uWaterNor, (p - vec2(t * 1.1, 0.0)) / vec2(26.0, 11.0)).rgb;
    vec3 wb = texture2D(uWaterNor, (p - vec2(t * 1.8, 0.0)) / vec2(9.0, 4.8) + 0.37).rgb;
    /* Halfway between that and the soft swell it had before (noise warped
       along the flow), to sit with the rest of the valley, which is painted
       soft: on its own the map's fine, crisp facets read as photographed
       water, and where the eye looks along the surface (low, or far off) they
       crowded into marbled contours, the moon and sky glittering in them. So
       its fine layer kept faint, and the map's part of the surface easing to
       the soft swell with distance and as the view lowers. */
    vec2 slope = (wa.rg - 0.5) * 0.3 + (wb.rg - 0.5) * 0.1;
    vec2 q = vec2(p.x * 0.22 - t * 0.55, p.y * 1.5);
    q += vec2(vn(p * 0.05 + vec2(-t * 0.08, 3.0)) * 1.6, vn(p * 0.07 + 9.0) * 0.8);
    float h0 = vn(q) * 0.6 + vn(q * 2.9 + 5.0) * 0.4;
    float hx = vn(q + vec2(0.06, 0.0)) * 0.6 + vn((q + vec2(0.06, 0.0)) * 2.9 + 5.0) * 0.4;
    float hz = vn(q + vec2(0.0, 0.06)) * 0.6 + vn((q + vec2(0.0, 0.06)) * 2.9 + 5.0) * 0.4;
    vec2 soft = vec2((hx - h0) * 1.1, (hz - h0) * 1.8);
    float graze = abs(normalize(cameraPosition - vW).y);
    float mapK = 0.5 * (1.0 - smoothstep(60.0, 400.0, vDepth)) * smoothstep(0.08, 0.4, graze);
    // How deep: the water map blurred wide, a cheap measure of how far in
    // from the edge (0 at the shallows, 1 in the channel's deep middle).
    float deepK = smoothstep(0.55, 0.97, textureLod(uRiver, clamp(rUv, 0.0, 1.0), 4.5).r);
    vec2 slopeW = mix(soft, slope, mapK) * rough;
    /* The pointer's ripples, from the simulated patch: its slope across
       and along, from the heights either side. (Rings drawn one by one
       from each touch read as beads, folds or a graphic laid on the water,
       and the same size on screen near and far; simulated, a moving touch
       draws a wake, the rings run through one another, and, being a size
       in the world, they are small far off and large close by.) Its
       mipmaps soften the waves where they are finer than the pixels, along
       the way they are, so they don't shimmer, yet seen low over the water
       those running across the view still show. */
    vec2 ringS = vec2(0.0);
    if (uRipBox.w > 0.0) {
      vec2 ru = (p - uRipBox.xy) / uRipBox.z;
      if (ru.x > 0.0 && ru.x < 1.0 && ru.y > 0.0 && ru.y < 1.0) {
        float e = 1.0 / 256.0;
        float hl = texture2D(uRipple, ru - vec2(e, 0.0)).r;
        float hr = texture2D(uRipple, ru + vec2(e, 0.0)).r;
        float hd = texture2D(uRipple, ru - vec2(0.0, e)).r;
        float hu = texture2D(uRipple, ru + vec2(0.0, e)).r;
        ringS = vec2(hr - hl, hu - hd) * 1.6;
        // (Never steep: where the pointer presses, the slope ran far past
        // any ripple's, and the sky in it turned to black blots and glare.)
        ringS *= min(1.0, 0.12 / max(length(ringS), 1e-5));
        // (Fading out toward the patch's edges: a wake left behind as it
        // follows the pointer dies away there rather than ending at once.)
        vec2 rm = min(ru, 1.0 - ru);
        ringS *= smoothstep(0.0, 0.25, min(rm.x, rm.y));
      }
    }
    slopeW += ringS;
    vec3 nW = normalize(vec3(-slopeW.x, 1.0, -slopeW.y));
    vec3 V = normalize(cameraPosition - vW);
    vec3 refl = reflect(-V, nW);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(nW, V), 0.0), 5.0);
    float shallowK = 1.0 - smoothstep(0.0, 0.35, deepK);
    /* White water: broken lines of it over the shallows, running with the
       bank (along the depth's own contours, so they follow each bend), in
       pieces drifting downstream, thinning out toward the channel. (In
       blobs of noise, they lay over the shallows as white confetti.) */
    float brk = vn(p * vec2(0.18, 0.45) + vec2(-t * 0.5, 3.0)) * 0.7 + vn(p * 0.9 + vec2(-t * 1.3, 0.0)) * 0.3;
    float ring = deepK * 7.0 + (vn(p * 0.08 + 1.0) - 0.5) * 1.2;
    float rline = 1.0 - abs(fract(ring) - 0.5) * 2.0;
    // (Faint, and in short, uneven pieces: whole and bright, they ran along
    // the banks as painted dashes.)
    float rif = smoothstep(0.86, 0.98, rline) * smoothstep(0.58, 0.8, brk) * (0.5 + 0.5 * vn(p * 0.5 + 8.0)) * (1.0 - smoothstep(0.08, 0.45, deepK));
    float rifNear = 1.0 - smoothstep(150.0, 500.0, vDepth);
    /* By night: nearly black, a deep blue-green in the channel, a little
       lighter over the shallows, the stony bed faint through them; the
       night sky in it only where it is seen low, grey-blue; a dark rim of
       the banks mirrored along its edges; the moon's path; and the riffles
       catching its light. (It was one glowing royal blue bank to bank,
       brighter than the meadow.) */
    vec3 bodyN = mix(vec3(0.07, 0.09, 0.1), vec3(0.03, 0.05, 0.07), smoothstep(0.0, 0.8, deepK));
    bodyN = mix(bodyN, stones * 0.5, shallowK * 0.25);
    vec3 skyN = mix(vec3(0.19, 0.22, 0.31), vec3(0.09, 0.11, 0.17), pow(clamp(refl.y, 0.0, 1.0), 0.6));
    // (Some of the sky in it from every angle, the moonlit sheen water has;
    // with none, looked down on, the river was a black ribbon.)
    vec3 waterN = mix(bodyN, skyN, clamp(0.22 + fres * 1.4, 0.0, 0.85));
    waterN = mix(waterN, bodyN * 0.6, shallowK * fres * 0.7);
    // Patches of the surface catching more of the sky, others less.
    waterN *= 0.85 + 0.3 * vn(p * 0.06 + vec2(-t * 0.03, 2.0));
    // (The moon's path, held from burning out near the lens at a low angle.)
    float glint = pow(max(dot(refl, uMoonSky), 0.0), 260.0) * 3.0 + pow(max(dot(refl, uMoonSky), 0.0), 30.0) * 0.1;
    waterN += vec3(0.875, 0.902, 0.949) * min(glint, 0.85);
    // (A faint silver by the moon: the one thing in the dark water showing
    // it runs.)
    waterN += vec3(0.36, 0.4, 0.46) * rif * rifNear * 0.6;
    /* By day, its own: coloured by its depth, the stony bed showing through
       at the shallows; the sky in it where it is seen low, its own colour
       looking down; the sun's glitter; and white water broken over the
       shallows, running with the current. (It was one flat slate blue,
       opaque, as paint.) */
    // (A clear blue-green, chosen over the Mao Chhu's milky grey-turquoise;
    // greyed well down: the page's grade lifts colour a third again, and
    // fuller, the river read as a swimming pool.)
    vec3 shallowW = vec3(0.4, 0.46, 0.42);
    vec3 midW = vec3(0.21, 0.31, 0.34);
    vec3 deepW = vec3(0.1, 0.18, 0.22);
    vec3 bodyW = mix(mix(shallowW, midW, smoothstep(0.0, 0.5, deepK)), deepW, smoothstep(0.45, 1.0, deepK));
    // (The bed under the shallows, its own pattern through the water.)
    // (Clearer the more steeply it is looked into: from above, the bed seen
    // well out from the edge, fading as the water deepens, and the channel
    // dark; seen low, its own colour and the sky. Looked down on, it was one
    // even opaque blue.)
    float downK = smoothstep(0.25, 0.85, V.y);
    float bedK = mix(shallowK * 0.25, (1.0 - smoothstep(0.0, 0.7, deepK)) * 0.5, downK);
    bodyW = mix(bodyW, stones * 1.5 * vec3(0.85, 0.97, 0.95), bedK);
    vec3 skyDay = mix(uHaze * 1.05, vec3(0.42, 0.58, 0.8), smoothstep(0.0, 0.6, refl.y));
    // (The far reach a little less bright than the sky it mirrors.)
    vec3 waterD = mix(bodyW, skyDay, clamp(fres * 1.1, 0.0, 0.75));
    vec3 sunL = normalize(uMoon);
    float sunG = pow(max(dot(refl, sunL), 0.0), 140.0) * 1.6 + pow(max(dot(refl, sunL), 0.0), 18.0) * 0.08;
    waterD += vec3(1.0, 0.98, 0.92) * sunG * (1.0 - smoothstep(300.0, 900.0, vDepth));
    // (Softly: stronger, the riffles at the near edge read as white chips.)
    waterD = mix(waterD, vec3(0.82, 0.87, 0.86), rif * rifNear * 0.28);
    vec3 waterC = mix(waterN, waterD, smoothstep(0.0, 0.45, uDay));
    /* Looked down on, the ripples lit in relief as well: the side of each
       turned toward the moon (the sun by day) a little lighter, the side
       away a little darker. (From above the water mirrors a sky nearly
       even overhead, so by their slope alone they hardly showed; seen low,
       the mirrored sky shows them, as on real water, and this goes.) */
    float ringL = dot(ringS, normalize(uMoon.xz + vec2(1e-4)));
    waterC *= clamp(1.0 + ringL * 1.2 * smoothstep(0.3, 0.85, V.y), 0.86, 1.14);
    // (By night the water near black, so a ripple, mirroring a sky as dark
    // and even, hardly showed from any side: the moonlit sky's grey-blue
    // caught softly on the side of each turned toward the moon.)
    waterC += vec3(0.16, 0.19, 0.26) * clamp(ringL * 2.0, -0.1, 0.18) * (1.0 - smoothstep(0.0, 0.45, uDay));
    // (Its edge shallow: the water thin over the wet stones at first, the
    // stones seen through it, deepening to its own colour a little way out.)
    // Over a broad margin: wet stones under a film of water, then the
    // stones seen through it, tinted by it, then its own colour as it deepens.
    // (Only where the bank has come down to the water's level: faint water
    // in the map up on the shingle left dark wet patches on dry stone.)
    float wr = rv.r * smoothstep(0.88, 0.98, vSink);
    // (Above it, the stones and sand wet a hand's breadth or so up from the
    // water, darker and a little cooler, its edge ragged as the lapping
    // leaves it: the water met dry stone at a clean line.)
    float wetB = (1.0 - smoothstep(0.9, 2.3, vBank.y + jag * 0.6)) * (1.0 - smoothstep(0.3, 0.6, wr));
    riverC = mix(riverC, riverC * vec3(0.9, 0.92, 0.94), wetB);
    vec3 shoal = mix(riverC, waterC, 0.35) + vec3(0.01, 0.015, 0.02);
    riverC = mix(riverC, shoal, smoothstep(0.02, 0.4, wr));
    riverC = mix(riverC, waterC, smoothstep(0.35, 0.95, wr));
    // (A fine line of foam where the water laps the stones, broken, coming
    // and going with the current.)
    float lapF = smoothstep(0.3, 0.42, wr) * (1.0 - smoothstep(0.48, 0.66, wr)) * smoothstep(0.5, 0.72, brk) * (0.4 + 0.6 * vn(p * 0.7 + 2.0)) * rifNear;
    riverC = mix(riverC, mix(vec3(0.36, 0.4, 0.46), vec3(0.84, 0.88, 0.87), smoothstep(0.0, 0.45, uDay)), lapF * mix(0.5, 0.3, uDay));
    // (Over the whole of uRiverBox, so the old bed's paint never shows.)
    c = riverC;
  }
  // The people sitting on it: the ground darkened where they rest on it, and
  // warmed before them by the orb in their hands, until it rises.
  if (uCrowdOn > 0.5) {
    vec2 cu = (p - uCrowdBox.xy) / uCrowdBox.zw;
    if (cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0) {
      vec3 cm = texture2D(uCrowd, cu).rgb;
      // (When its light leaves: CROWD_VERT's st.)
      float st = cm.b < 0.002 ? 0.086 : 0.13 + cm.b * 0.3;
      float held = 1.0 - smoothstep(st, st + 0.012, uGatherT);
      c *= 1.0 - 0.75 * cm.r;
      // (Only a little: from high up the warmth on the grass, more of it,
      // ran into one yellow-green patch and the people in it were lost;
      // less, their shadows and lights read as a crowd sitting with lamps.)
      c += uOrbWarm * cm.g * 0.07 * held;
    }
  }
  // And round every gathering, a soft warmth on the ground from all their
  // lights together, going as the lights rise.
  float warmK = 0.035 * (1.0 - smoothstep(0.1, 0.45, uGatherT)) * (1.0 - smoothstep(0.1, 0.5, uDay));
  if (warmK > 0.0) {
    float warm = 0.0;
    for (int i = 0; i < 8; i++) {
      vec2 q = p - uGroups[i].xy;
      float ct = cos(uGroupTurn[i]), sn = sin(uGroupTurn[i]);
      q = vec2(ct * q.x + sn * q.y, -sn * q.x + ct * q.y);
      warm += exp(-1.6 * (pow(q.x / uGroups[i].z, 2.0) + pow(q.y / uGroups[i].w, 2.0)));
    }
    // (Faint, and uneven at its edge, not a lit oval.)
    float wob = 0.5 + 0.25 * sin(p.x * 0.9 + sin(p.y * 0.6)) + 0.25 * sin(p.y * 1.3 + p.x * 0.4);
    warm *= mix(1.0, wob, smoothstep(0.85, 0.15, warm));
    c += uOrbWarm * warmK * min(warm, 1.0);
  }
  // Distance: the far land takes the sky's colour, cooled, as air does,
  // so the hills step back one behind another.
  c = mix(c, mistColour(uHaze), mist(vW, vDepth));
  c = mix(c, uHaze, smoothstep(600.0, 1800.0, vDepth) * 0.3);
  c = mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(mix(uNight, c, uShow), 1.0);
}`;
