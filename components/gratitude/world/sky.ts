/* The sky dome and the light through the night to noon (KEYS, daylight()). Moved
   verbatim from chortenScene.ts. */
import * as THREE from "three";
import { SKY_VERT, SKY_FRAG } from "../shaders/sky";
import type { Hex, Night, Shared, U } from "./types";

export function createSky({
  hex,
  NIGHT,
  night,
  shared,
  dayU,
  T0,
  C0,
  scene,
  geometries,
  materials,
}: {
  hex: Hex;
  NIGHT: number;
  night: Night;
  shared: Shared;
  dayU: U<number>;
  T0: THREE.Vector3;
  C0: THREE.Vector3;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* ── The sky ── */
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: hex(NIGHT) },
      uHorizon: { value: hex(NIGHT) },
      uGlow: { value: new THREE.Color(0, 0, 0) },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uMoonAmt: { value: 1 },
      uSunAmt: { value: 0 },
      uClouds: { value: 1 },
      uCloudCol: { value: new THREE.Color() },
      uNight: night.uNight,
      uStars: { value: 1 },
      uShow: { value: 1 },
      uTime: shared.uTime,
    },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  geometries.push(sky.geometry);
  materials.push(skyMat);

  /* The light, as keyframes on daylight (0 night .. 1 noon): zenith,
     horizon, the sun's glow, the key light and the sky's fill. A clear
     moonlit night, the blue hour, the first gold light behind the ridges,
     and on to midday, when the last of the 108 was finished (11:58 to
     12:00): a clear sky, the sun high in the south. */
  const KEYS = [
    {
      at: 0,
      zenith: 0x161c3e,
      horizon: 0x3a4677,
      glow: 0x000000,
      key: [0.5, 0.58, 0.78],
      fill: [0.13, 0.16, 0.26],
      stars: 1,
      moon: 1,
    },
    {
      at: 0.3,
      zenith: 0x1a2350,
      horizon: 0x5a4a74,
      glow: 0x6a3a40,
      key: [0.58, 0.56, 0.72],
      fill: [0.14, 0.15, 0.24],
      stars: 0.5,
      moon: 0.8,
    },
    {
      at: 0.55,
      zenith: 0x2b3d6e,
      horizon: 0xd9935a,
      glow: 0xffa860,
      key: [0.95, 0.76, 0.58],
      fill: [0.18, 0.17, 0.22],
      stars: 0.08,
      moon: 0.45,
    },
    {
      at: 1,
      zenith: 0x3f70b4,
      horizon: 0xbfd4e4,
      glow: 0x0c0c0a,
      key: [1.05, 1.02, 0.95],
      fill: [0.36, 0.42, 0.52],
      stars: 0,
      moon: 0,
    },
  ];
  const cb = new THREE.Color();
  // Clouds: blue-grey by night (lit pale near the moon in the shader), rose at
  // first light, white at noon.
  const cloudNight = hex(0x3c4570);
  const cloudDawn = hex(0xb08a8c);
  const cloudNoon = hex(0xc4ccd6);
  /* The moon hangs low in the upper right of the opening view, over the far
     end of the valley; the night's light comes from it. */
  const view = new THREE.Vector3().subVectors(T0, C0).setY(0).normalize();
  const right = new THREE.Vector3(-view.z, 0, view.x);
  const moonDir = view
    .clone()
    .addScaledVector(right, 0.42)
    .setY(0.15)
    .normalize();
  /* The night's light on the land comes from the moon's side of the valley
     (east, the opening view's right) and a little behind the eye, low, so
     it rakes across the hills: the slopes facing us still lit, but each one
     turned to it brighter than the one turned away, and the land's height
     and folds read. (From over the viewer's
     shoulder, as 108.bt lights its hero, every slope facing us lit alike, and
     the hills read flat. bake_ground.py traces its shadows from here: NIGHT.) */
  // (As high as the old light, so open ground keeps its brightness; only its
  // way round has changed.)
  const nightLight = view
    .clone()
    .multiplyScalar(-0.4)
    .add(new THREE.Vector3(0, 1.1, 0))
    .addScaledVector(right, 0.7)
    .normalize();
  // The sun comes up behind the ridges to the east (-z).
  const sunDir = new THREE.Vector3();
  const noonSun = moonDir
    .clone()
    .setY(0)
    .normalize()
    .multiplyScalar(Math.cos(0.5))
    .setY(Math.sin(0.5));
  function daylight(d: number) {
    let i = 0;
    while (i < KEYS.length - 2 && d > KEYS[i + 1].at) i++;
    const A = KEYS[i];
    const B = KEYS[i + 1];
    const t = THREE.MathUtils.clamp((d - A.at) / (B.at - A.at), 0, 1);
    const mixHex = (a: number, b: number, out: THREE.Color) =>
      out.copy(hex(a)).lerp(cb.copy(hex(b)), t);
    mixHex(A.zenith, B.zenith, skyMat.uniforms.uZenith.value);
    mixHex(A.horizon, B.horizon, skyMat.uniforms.uHorizon.value);
    mixHex(A.glow, B.glow, skyMat.uniforms.uGlow.value);
    // The fog and the river take the low sky, cooled toward the zenith.
    night.uHaze.value
      .copy(skyMat.uniforms.uHorizon.value)
      .lerp(skyMat.uniforms.uZenith.value, 0.4);
    skyMat.uniforms.uStars.value = A.stars + (B.stars - A.stars) * t;
    skyMat.uniforms.uMoonAmt.value = A.moon + (B.moon - A.moon) * t;
    skyMat.uniforms.uMoonDir.value.copy(moonDir);
    (night.uMoonCol.value as THREE.Vector3).set(
      ...(A.key.map((v, k) => v + (B.key[k] - v) * t) as [
        number,
        number,
        number,
      ]),
    );
    (night.uAmbient.value as THREE.Vector3).set(
      ...(A.fill.map((v, k) => v + (B.fill[k] - v) * t) as [
        number,
        number,
        number,
      ]),
    );
    // East is -z; in November the sun comes up a little south of east, and
    // by noon stands where the moon hung through the night (moonDir's way
    // round, the upper right of the valley's view), higher.
    const noon = THREE.MathUtils.smoothstep(d, 0.55, 1);
    sunDir
      .set(0.35, 0.02 + 0.18 * Math.min(d / 0.55, 1), -0.94)
      .normalize()
      .lerp(noonSun, noon)
      .normalize();
    skyMat.uniforms.uSunAmt.value = noon;
    skyMat.uniforms.uSun.value.copy(sunDir);
    // The key light turns part way toward the low sun, so the slopes still
    // read; by noon it is the sun's.
    night.uMoon.value
      .copy(nightLight)
      .lerp(
        sunDir,
        THREE.MathUtils.lerp(
          0.55 * THREE.MathUtils.smoothstep(d, 0.25, 0.55),
          1,
          noon,
        ),
      )
      .normalize();
    dayU.value = 0.45 * THREE.MathUtils.smoothstep(d, 0.2, 0.55) + 0.55 * noon;
    skyMat.uniforms.uCloudCol.value
      .copy(cloudNight)
      .lerp(cloudDawn, THREE.MathUtils.smoothstep(d, 0.2, 0.55))
      .lerp(cloudNoon, noon);
  }
  return { skyMat, sky, daylight, moonDir, nightLight, noonSun };
}
