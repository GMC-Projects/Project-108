/* The chortens (108.bt's): their light, made with the scene (the number of lights is in
   every lit shader), and, once their files have come (core/waves.ts), their material, the
   other 107 on the row and CHORTEN's own (stones). */
import * as THREE from "three";
import { type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CHORTEN_VERT_HEAD, CHORTEN_FRAG_HEAD, CHORTEN_FRAG_TAIL } from "../shaders/chortens";
import type { Hex, Night, U } from "./types";

export function buildChortens({
  renderer,
  small,
  textures,
  hex,
  night,
  dayU,
  feet,
  CHORTEN,
  CHORTEN_H,
  scene,
  geometries,
  materials,
}: {
  renderer: THREE.WebGLRenderer;
  small: boolean;
  textures: THREE.Texture[];
  hex: Hex;
  night: Night;
  dayU: U<number>;
  feet: THREE.Vector3[];
  CHORTEN: number;
  CHORTEN_H: number;
  scene: THREE.Scene;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}) {
  /* Something for the gold to reflect: a soft sky over dark ground, with a
     warm glow low on one side, all within white (three's RoomEnvironment
     runs far past it, for tone-mapped scenes, and blew the whitewash out on
     a real GPU). On the materials themselves: a material's envMapIntensity
     scales only its own envMap, not the scene's. */
  const envScene = new THREE.Scene();
  {
    const sphere = new THREE.SphereGeometry(10, 32, 16);
    const pos = sphere.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const sky = new THREE.Color(0.22, 0.24, 0.34);
    const horizon = new THREE.Color(0.42, 0.36, 0.32);
    const ground = new THREE.Color(0.05, 0.05, 0.04);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 10;
      if (t >= 0) c.copy(horizon).lerp(sky, Math.pow(t, 0.6));
      else c.copy(horizon).lerp(ground, Math.min(1, -t * 3));
      c.toArray(col, i * 3);
    }
    sphere.setAttribute("color", new THREE.BufferAttribute(col, 3));
    envScene.add(
      new THREE.Mesh(
        sphere,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.BackSide,
        }),
      ),
    );
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 3),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.78, 0.52) }),
    );
    glow.position.set(0, 1.5, -9);
    envScene.add(glow);
  }
  const envMeshes = envScene.children as THREE.Mesh[];
  // (Its meshes' buffers let go once it is drawn; three uploads them again
  // if it is drawn again.)
  const bakeEnv = () => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    for (const m of envMeshes) m.geometry.dispose();
    return rt;
  };
  let envTarget = bakeEnv();
  const envUsers: THREE.MeshStandardMaterial[] = [];
  /* The env map is drawn once, on the GPU, so a lost and restored context
     brings it back empty: let go as the context is lost (dispose, below),
     drawn again once it is back, the same, and handed to the materials that
     use it. */
  const env = {
    remake() {
      envTarget = bakeEnv();
      for (const m of envUsers) m.envMap = envTarget.texture;
    },
    dispose() {
      envTarget.dispose();
      for (const m of envMeshes) (m.material as THREE.Material).dispose();
    },
  };
  /* The chortens' light: they take the scene's own (set from KEYS each
     frame): the key (moon, then the low sun), the sky's fill, and their own
     site's four lamps. */
  const keyLight = new THREE.DirectionalLight(0xffffff, 1);
  const fillLight = new THREE.HemisphereLight(0xffffff, 0x223322, 1);
  scene.add(keyLight, keyLight.target, fillLight);
  const m4 = new THREE.Matrix4();
  const uIn = { value: 1 }; // (how far they have come in: ARRIVE, shaders/shared.ts)
  // (Made now, filled in when the chortens come: three draws in the order materials were
  // made, and where two things meet at one depth the later wins. As meadowDraws.)
  const mats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial());
  /** The chortens, laid in `into`. */
  function* stones([heroGltf, nearGltf, rowGltf]: GLTF[], into: THREE.Object3D) {
    /* ── The chortens: 108.bt's ── */
    const meshIn = (g: GLTF) => {
      let mesh: THREE.Mesh | null = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
      });
      const m = mesh as unknown as THREE.Mesh;
      return {
        geo: m.geometry.clone().applyMatrix4(m.matrixWorld),
        mat: m.material as THREE.MeshStandardMaterial,
      };
    };
    const heroSrc = meshIn(heroGltf);
    yield;
    const nearSrc = meshIn(nearGltf);
    const rowSrc = meshIn(rowGltf);
    yield;
    heroSrc.geo.computeBoundingBox();
    const chortenBox = heroSrc.geo.boundingBox!;
    const BASE_M = chortenBox.min.y;
    const TALL_M = chortenBox.max.y - chortenBox.min.y;
    for (const src of [heroSrc, nearSrc])
      for (const t of [src.mat.map, src.mat.normalMap, src.mat.roughnessMap])
        if (t && !textures.includes(t)) textures.push(t);
    // Its own material, with the build and the scene's finish added (CHORTEN_*).
    const chortenMat = (m: THREE.MeshStandardMaterial, from: THREE.MeshStandardMaterial = heroSrc.mat) => {
      m.copy(from);
      m.envMap = envTarget.texture;
      envUsers.push(m);
      m.side = THREE.FrontSide;
      m.envMapIntensity = 0.2;
      const u = {
        uRise: { value: 0 },
        uBaseM: { value: BASE_M },
        uTallM: { value: TALL_M },
        uEdge: { value: hex(0xe2c788) },
        uIn,
      };
      m.userData.build = u.uRise;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u, {
          uHaze: night.uHaze,
          uNight: night.uNight,
          uFogNear: night.uFogNear,
          uFogFar: night.uFogFar,
          uShow: night.uShow,
          uDay: dayU,
        });
        sh.vertexShader =
          CHORTEN_VERT_HEAD +
          sh.vertexShader
            .replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\n  vHb = (position.y - uBaseM) / uTallM;\n  vBuild = clamp((uRise - aDelay * 0.65) / 0.35, 0.0, 1.0);",
            )
            .replace(
              "#include <project_vertex>",
              "#include <project_vertex>\n  vDepthC = -mvPosition.z;",
            );
        sh.fragmentShader =
          CHORTEN_FRAG_HEAD +
          sh.fragmentShader
            .replace(
              "void main() {",
              "void main() {\n  if (notYet()) discard;\n  if (vBuild <= 0.0 || vHb > vBuild * 1.02) discard;",
            )
            // (Where the surface turns faster than a pixel can show, the shine
            // spread wider: the gold's fine rings, else, glint on and off from
            // frame to frame as the camera moves, and the bloom makes each a
            // flash. And far off, satin: there a whole course is a pixel, and
            // any shine on it a twinkle.)
            .replace(
              "#include <lights_physical_fragment>",
              "vec3 nDx = dFdx(normal), nDy = dFdy(normal);\n  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + min(0.5 * (dot(nDx, nDx) + dot(nDy, nDy)), 0.3), 0.0, 1.0));\n  roughnessFactor = max(roughnessFactor, 0.85 * smoothstep(6.0, 25.0, vDepthC));\n  #include <lights_physical_fragment>",
            )
            .replace(
              "#include <dithering_fragment>",
              CHORTEN_FRAG_TAIL + "\n  #include <dithering_fragment>",
            );
      };
      m.customProgramCacheKey = () => "gratitude-chorten";
      return m;
    };
    // Placed on a foot, standing on its base, `height` tall, turned `turn`.
    const chortenAt = (
      at: THREE.Vector3,
      height: number,
      turn: number,
      out: THREE.Matrix4,
    ) => {
      const k = height / TALL_M;
      return out.compose(
        new THREE.Vector3(at.x, at.y - BASE_M * k, at.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
        new THREE.Vector3(k, k, k),
      );
    };

    /* The other 107, in two weights: CHORTEN's nearest neighbours, which the
       closing shot sees close, in 108.bt's own lighter chorten (made properly,
       so its texture holds); the rest, small on screen, in the same mesh
       simplified (scripts/chorten), whose texture tears along its seams close
       up but not at their distance. */
    const NEAR = small ? 1 : 3;
    const reach = Math.max(CHORTEN, feet.length - 1 - CHORTEN);
    const rowOf = (
      geo: THREE.BufferGeometry,
      mat: THREE.MeshStandardMaterial,
      near: boolean,
    ) => {
      const at: THREE.Vector3[] = [];
      const delay: number[] = [];
      feet.forEach((f, i) => {
        const n = Math.abs(i - CHORTEN);
        if (n === 0 || n <= NEAR !== near) return;
        at.push(f);
        delay.push((n - 1) / (reach - 1));
      });
      geo.setAttribute(
        "aDelay",
        new THREE.InstancedBufferAttribute(Float32Array.from(delay), 1),
      );
      const mesh = new THREE.InstancedMesh(geo, mat, at.length);
      mesh.frustumCulled = false;
      mesh.visible = false;
      into.add(mesh);
      geometries.push(geo);
      return { mesh, at };
    };
    const stupaMat = chortenMat(mats[0]);
    const nearMat = chortenMat(mats[1], nearSrc.mat);
    materials.push(stupaMat, nearMat);
    yield;
    const rows = [
      rowOf(nearSrc.geo, nearMat, true),
      rowOf(rowSrc.geo, stupaMat, false),
    ];
    let rowHeight = -1;
    const placeRow = (height: number) => {
      if (Math.abs(height - rowHeight) < 1e-4) return;
      rowHeight = height;
      for (const r of rows) {
        r.at.forEach((f, k) =>
          r.mesh.setMatrixAt(k, chortenAt(f, height, 0, m4)),
        );
        r.mesh.instanceMatrix.needsUpdate = true;
      }
    };
    placeRow(CHORTEN_H);
    yield;

    /* CHORTEN's own, at full detail: built course by course where its lights
       stood, as the camera pulls back to the 108 and they go, turned as they
       were. A touch smaller than their figure, so the two never fight. */
    const heroMat = chortenMat(mats[2]);
    heroSrc.geo.setAttribute(
      "aDelay",
      new THREE.InstancedBufferAttribute(new Float32Array(1), 1),
    );
    const hero1 = new THREE.InstancedMesh(heroSrc.geo, heroMat, 1);
    hero1.frustumCulled = false;
    hero1.visible = false;
    into.add(hero1);
    geometries.push(heroSrc.geo);
    materials.push(heroMat);
    return { rows, hero1, heroMat, BASE_M, TALL_M, nearMat, stupaMat, placeRow, chortenAt, uIn };
  }
  return { m4, keyLight, fillLight, env, stones };
}
