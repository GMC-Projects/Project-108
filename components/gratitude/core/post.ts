/* The finish: the scene drawn into a half-float target, the lens blur (close shot only),
   the bloom, then GRADE. Moved verbatim from chortenScene.ts; the one addition is
   getNearOnly, since the meadow's close-range parts (nearOnly) are made after this. */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
// (three 0.169's bloom: three 0.186's own, set alike, gives a brighter and
// wider glow everywhere, the moon's and the noon's included; see the file's
// header.)
import { UnrealBloomPass } from "./UnrealBloomPass169.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { GRADE } from "../shaders/post";

// The most a light's pixel gives the bloom, in luminance (its threshold is about 1).
const BLOOM_CAP = 1.5;

export function createPost({
  renderer,
  scene,
  camera,
  getNearOnly,
  hex,
  NIGHT,
}: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  getNearOnly: () => { mesh: THREE.Object3D }[];
  hex: (h: number) => THREE.Color;
  NIGHT: number;
}) {
  // Drawn through the finish: the scene into a half-float target (so the
  // lights can run past white into the bloom), the bloom, then GRADE.
  // No multisampling, on any device (step 4c; phones never had it): at night
  // it made no difference that shows, and it cost a desktop 4–6 ms a frame
  // and the largest share of its GPU memory. The composer clones this target
  // for its second buffer, so neither multisamples. Noon's white edges do
  // step without it; step 16 gives that stretch its own edge smoothing.
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: 0,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Depth of field, for the close shot among the people only (off elsewhere:
  // it draws the scene's depth a second time). Their orbs don't write depth,
  // so each takes the depth of what stands behind it: the held orb that of
  // its person, in focus, the gathering's behind blurred, as a lens has it.
  const bokeh = new BokehPass(scene, camera, {
    focus: 1,
    aperture: 0,
    maxblur: 0.012,
  });
  bokeh.enabled = false;
  // (Its depth drawn without the meadow's close-range parts, the blades,
  // tussocks and dandelions: millions of triangles, drawn a second time for a
  // depth no different from the ground's they stand on.)
  // The blur itself drawn at half size, and laid over the picture only where
  // it is more than a pixel or two across: at full size its 41 reads a pixel
  // cost more than the rest of the finish together, and what it draws there
  // is soft by its nature, so half the pixels show no different. Where the
  // lens is in focus the picture is the scene's own, at full size.
  const bokehHalf = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const bu = bokeh.uniforms as Record<string, THREE.IUniform>;
  const bokehMix = new FullScreenQuad(
    new THREE.ShaderMaterial({
      defines: { DEPTH_PACKING: 1, PERSPECTIVE_CAMERA: 1 },
      uniforms: {
        tColor: { value: null },
        tBlur: { value: bokehHalf.texture },
        tDepth: bu.tDepth,
        focus: bu.focus,
        aperture: bu.aperture,
        maxblur: bu.maxblur,
        nearClip: bu.nearClip,
        farClip: bu.farClip,
        uWidth: { value: 1 },
      },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
#include <common>
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor, tBlur, tDepth;
uniform float focus, aperture, maxblur, nearClip, farClip, uWidth;
void main() {
  float viewZ = perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, vUv)), nearClip, farClip);
  // (The blur's reach in pixels, as BokehShader's furthest read.)
  float px = abs(clamp((focus + viewZ) * aperture, -maxblur, maxblur)) * 0.4 * uWidth;
  vec3 sharp = texture2D(tColor, vUv).rgb;
  gl_FragColor = vec4(mix(sharp, texture2D(tBlur, vUv).rgb, smoothstep(0.75, 2.0, px)), 1.0);
}`,
    }),
  );
  // (three.js made BokehPass's depth material, depth target and quad private:
  // _materialDepth, _renderTargetDepth, _fsQuad. @types/three still lists them
  // under their old names, which are undefined at run time.)
  const bp = bokeh as unknown as {
    _materialDepth: THREE.MeshDepthMaterial;
    _renderTargetDepth: THREE.WebGLRenderTarget;
    _fsQuad: FullScreenQuad;
  };
  bokeh.render = (renderer, writeBuffer, readBuffer) => {
    const nearOnly = getNearOnly();
    const shown = nearOnly.map((n) => n.mesh.visible);
    for (const n of nearOnly) n.mesh.visible = false;
    // (As BokehPass draws it: the depth, then the blur, here into the half.)
    scene.overrideMaterial = bp._materialDepth;
    const clear = renderer.getClearColor(new THREE.Color());
    const clearA = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(bp._renderTargetDepth);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    nearOnly.forEach((n, i) => (n.mesh.visible = shown[i]));
    bu.tColor.value = readBuffer.texture;
    bu.nearClip.value = camera.near;
    bu.farClip.value = camera.far;
    renderer.setRenderTarget(bokehHalf);
    renderer.clear();
    bp._fsQuad.render(renderer);
    (bokehMix.material as THREE.ShaderMaterial).uniforms.tColor.value = readBuffer.texture;
    renderer.setRenderTarget(bokeh.renderToScreen ? null : writeBuffer);
    renderer.clear();
    bokehMix.render(renderer);
    renderer.setClearColor(clear, clearA);
    renderer.autoClear = autoClear;
  };
  {
    const sizeBokeh = bokeh.setSize.bind(bokeh);
    bokeh.setSize = (w: number, h: number) => {
      sizeBokeh(w, h);
      bokehHalf.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
      (bokehMix.material as THREE.ShaderMaterial).uniforms.uWidth.value = w;
    };
  }
  composer.addPass(bokeh);
  // The bloom, as it was for all but the lights: their golds, over white,
  // give it only a faint wide haze (from over about 1, not 0.84), capped
  // in brightness, and at 0.18 of its strength (uWarm, by night; set each
  // frame). A light's core, many times white, spread a wide glare in screen
  // pixels round it: that, not its own halo sized in the world, set the orb's
  // glow, and so drew it larger on a phone, where the orb is smaller on
  // screen. The moon, the clouds and the sky bloom as they did.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.4, 0.84);
  Object.assign(bloom.highPassUniforms as Record<string, THREE.IUniform>, {
    uWarm: { value: 1 },
    uWarmThreshold: { value: 1 },
    uWarmGain: { value: 0.18 },
    uCap: { value: BLOOM_CAP },
  });
  bloom.materialHighPassFilter.fragmentShader = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 defaultColor;
uniform float defaultOpacity, luminosityThreshold, smoothWidth;
uniform float uWarm, uWarmThreshold, uWarmGain, uCap;
varying vec2 vUv;
void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  float v = luminance(texel.xyz);
  // (Warm as the grade's shoulder judges it, shaders/post.ts, and over
  // white: lit stone, under it, blooms as it did.)
  float hi = max(texel.r, max(texel.g, texel.b));
  float warm = uWarm * smoothstep(1.0, 1.5, v) * smoothstep(0.05, 0.15, (texel.r - texel.b) / max(hi, 1e-4)) * smoothstep(0.6, 0.85, texel.r / max(hi, 1e-4));
  float t = mix(luminosityThreshold, uWarmThreshold, warm);
  texel.rgb *= mix(1.0, uWarmGain * min(1.0, uCap / max(v, 1e-4)), warm);
  gl_FragColor = mix(vec4(defaultColor.rgb, defaultOpacity), texel, smoothstep(t, t + smoothWidth, v));
}`;
  // Drawn at a fixed size in CSS pixels, as it was at a desktop's sharpness
  // of 1.75, whatever the sharpness: its blur is counted in its own pixels,
  // so sized with the canvas, a lower sharpness spread the same glow over
  // more of the screen.
  {
    const sizeBloom = bloom.setSize.bind(bloom);
    bloom.setSize = (w: number, h: number) => {
      const k = 1.75 / renderer.getPixelRatio();
      sizeBloom(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    };
  }
  composer.addPass(bloom);
  const grade = new ShaderPass(GRADE);
  grade.uniforms.uDeep.value = hex(NIGHT);
  grade.uniforms.uMaroon.value = hex(0x4a1a2c);
  grade.uniforms.uGold.value = hex(0xc8a663);
  grade.uniforms.uCream.value = hex(0xf2e9d8);
  composer.addPass(grade);
  // (The lens's depth material and its blur's two quads, which draw nothing until
  // the close shot: for the warm-up, core/warm.ts.)
  const lens = {
    depth: bp._materialDepth as THREE.Material,
    quads: [bp._fsQuad, bokehMix].map((q) => (q as unknown as { _mesh: THREE.Mesh })._mesh),
  };
  return { composer, bokeh, bokehHalf, bokehMix, bloom, grade, lens };
}
