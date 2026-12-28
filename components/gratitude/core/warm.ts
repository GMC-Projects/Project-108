/* The warm-up: every shader the page will draw compiled, and every texture put on the
   GPU, before either is first needed, as 108bt-web warms its scene (its front.js
   warmShaders: renderer.compileAsync). A shader first needed on a visible frame was
   compiled on the spot, and that frame held for 50–170 ms on a first visit (the
   people, the meadow, the lens, the chortens and their shadows, the leaves:
   03-performance.md §4); the chortens' KTX2 textures went up the same way.

   It starts after the first frame (the opening's own shaders are compiled by that
   frame, as before, so it is no later) and goes a part at a time in the browser's
   idle time, so no frame waits on it and the scroll is never held. Compiling only
   starts each shader: the GPU's driver builds it on its own threads
   (KHR_parallel_shader_compile) and the first frame that draws it finds it ready.

   A shader is the one a draw will use only if it is compiled as that draw has it, so:
   - drawn into a render target (every pass here but the last, the grade's, is), not
     the screen, which three builds with another colour space;
   - for the lens's depth (core/post.ts), as that pass draws it: each object with the
     depth material in place of its own;
   - for what is drawn outside the scene (the chortens' shadows, the ripples, the
     lens's blur), each on its own.
   A part that comes later (core/stream.ts) has the same done for it alone (jobsFor),
   before it is put in the scene.
   Stopped when the page is left or the context lost; run again once it is back,
   since a lost context takes every shader and texture with it. */
import * as THREE from "three";

type Drawn = THREE.Mesh | THREE.Points | THREE.Line;
const drawable = (o: THREE.Object3D): o is Drawn =>
  !!((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine);

export function createWarm({
  renderer,
  scene,
  camera,
  target,
  roots,
  depth,
  notInDepth,
}: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** A target the scene is drawn into (the composer's). */
  target: () => THREE.WebGLRenderTarget;
  /** What is drawn on its own, outside the scene. */
  roots: () => THREE.Object3D[];
  /** The lens's depth material, drawn over the scene in each material's place. */
  depth: THREE.Material;
  /** What the lens's depth pass leaves out. */
  notInDepth: () => THREE.Object3D[];
}) {
  let run = 0;

  /** As a draw into a target has it. */
  const intoTarget = (f: () => void) => {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target());
    try {
      f();
    } finally {
      renderer.setRenderTarget(was);
    }
  };

  /** The work, in parts small enough for an idle moment each: for `parts`, drawn in the
      scene, `own`, each drawn by itself, and any textures besides. */
  const jobsFor = (parts: THREE.Object3D[], own: THREE.Object3D[], textures: THREE.Texture[] = []) => {
    const list: (() => void)[] = [];
    // The scene, one of its parts at a time, with its lights (compile's third argument).
    for (const part of parts) list.push(() => intoTarget(() => renderer.compile(part, camera, scene)));
    // The lens's depth: each object with the depth material, twenty at a time.
    const left = new Set<THREE.Object3D>();
    for (const o of notInDepth()) o.traverse((c) => left.add(c));
    const inDepth: Drawn[] = [];
    for (const part of parts)
      part.traverse((o) => {
        if (drawable(o) && !left.has(o)) inDepth.push(o);
      });
    for (let i = 0; i < inDepth.length; i += 20) {
      const some = inDepth.slice(i, i + 20);
      list.push(() =>
        intoTarget(() => {
          for (const o of some) {
            // (Only the object itself: its children have their own turn.)
            const own = o.material;
            const kids = o.children;
            o.material = depth;
            o.children = [];
            try {
              renderer.compile(o, camera, scene);
            } finally {
              o.material = own;
              o.children = kids;
            }
          }
        }),
      );
    }
    // What is drawn on its own.
    for (const r of own) list.push(() => intoTarget(() => renderer.compile(r, camera)));
    // Then every texture not yet on the GPU, one at a time (render targets aside:
    // they are drawn, not uploaded).
    list.push(() => {
      const seen = new Set<THREE.Texture>(textures);
      const isTex = (v: unknown): v is THREE.Texture => !!(v as THREE.Texture | null)?.isTexture;
      const add = (m: THREE.Material) => {
        for (const v of Object.values(m)) if (isTex(v)) seen.add(v);
        for (const u of Object.values((m as THREE.ShaderMaterial).uniforms ?? {}))
          for (const v of ([] as unknown[]).concat(u?.value)) if (isTex(v)) seen.add(v);
      };
      for (const root of [...parts, ...own])
        root.traverse((o) => {
          for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) add(m);
        });
      for (const t of seen) {
        if ((t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture || t.version === 0) continue;
        if ((renderer.properties.get(t) as { __version?: number }).__version === t.version) continue;
        list.push(() => renderer.initTexture(t));
      }
    });
    return list;
  };
  const jobs = () => jobsFor([...scene.children], roots());

  const idle = (f: (d?: IdleDeadline) => void) =>
    typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 250 }) : setTimeout(f, 16);

  return {
    /** After the first frame: the whole warm-up, in idle moments. `then`: once all of it is
        done (never, if it is stopped). */
    start(then?: () => void) {
      const mine = ++run;
      const list = jobs();
      let i = 0;
      const step = (d?: IdleDeadline) => {
        if (mine !== run || renderer.getContext().isContextLost()) return;
        // (As many parts as the moment has room for; one if it was given no deadline.)
        do list[i++]();
        while (i < list.length && d && !d.didTimeout && d.timeRemaining() > 8);
        if (i < list.length) idle(step);
        else then?.();
      };
      idle(step);
    },
    /** All of it at once (development: the stills check, which holds the page's timers). */
    now() {
      ++run;
      const list = jobs();
      for (let i = 0; i < list.length; i++) list[i]();
    },
    stop() {
      ++run;
    },
    jobsFor,
    /** Are these objects' shaders built (the driver's threads done with them)? */
    compiled(objects: THREE.Object3D[]) {
      type Programs = { programs?: Map<string, { isReady(): boolean }> };
      const mats = new Set<THREE.Material>([depth]);
      for (const root of objects)
        root.traverse((o) => {
          for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) mats.add(m);
        });
      return [...mats].every((m) => [...((renderer.properties.get(m) as Programs).programs?.values() ?? [])].every((p) => p.isReady()));
    },
  };
}
