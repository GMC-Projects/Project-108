/* The waves (core/waves.ts) run: what the opening does not need, fetched after its first
   frame, in the order the page needs it, each part built, warmed and only then shown.

   When a wave starts: in its turn, as soon as the one before it has its files (so the
   connection is never idle, nor shared by two waves the reader does not need yet); or at
   once, alongside those of earlier chapters still coming, when the reader is within LEAD
   screens of its first chapter, by scrolling fast or by a link. What the reader is looking
   at goes first (the latest chapter's before the earlier ones'), then what lies ahead,
   nearest first, then what is behind.

   The page never waits for a part. Nothing of it is drawn until it is whole: its files in,
   built, its shaders compiled and its textures on the GPU. Then it is added and fades in
   (FADE_MS), seen or not. A part whose files fail, or that cannot be built, is left out,
   and the scene carries on as it is without it.

   The building is done in slices of a few milliseconds, in the browser's idle moments
   (the builders are generators, and pause where they yield), so no frame waits on it. */
import * as THREE from "three";
import type { Chapter } from "../stage/controller";
import { WAVES, type PartId, type Wave } from "./waves";

const LEAD = 1.5; // screens
const FADE_MS = 700;
const SLICE_MS = 5;

/** How many screens the reader is from chapter k's start (or its end): negative, past it. */
export type Ahead = (k: Chapter, end?: boolean) => number;

/** A part built and not yet in the scene. */
export type Built = {
  /** What it draws, for the warm-up. */
  roots?: THREE.Object3D[];
  /** ...and what it draws outside the scene, on its own (a shadow into its map). */
  own?: THREE.Object3D[];
  /** Textures its materials do not hold yet. */
  textures?: THREE.Texture[];
  /** Puts it in the scene. */
  add(): void;
  /** Its fade, 0..1 (called with 1 at the last, always). */
  fade(k: number): void;
};
export type Builders = Record<PartId, (files: unknown[]) => Generator<void, Built>>;

export function createStream({
  renderer,
  small,
  load,
  parts,
  warm,
}: {
  renderer: THREE.WebGLRenderer;
  small: boolean;
  load: (files: string[]) => Promise<unknown[]>;
  parts: Builders;
  warm: {
    jobsFor(roots: THREE.Object3D[], own: THREE.Object3D[], textures: THREE.Texture[]): (() => void)[];
    compiled(roots: THREE.Object3D[]): boolean;
  };
}) {
  type Run = Wave & { placed: Promise<void> | null; coming: boolean };
  const waves: Run[] = WAVES.map((w) => ({ ...w, placed: null, coming: false }));
  let stopped = false;
  let begun = false;
  // (Development, the stills check: everything at once, no idle moment or timer waited for.)
  let hurry = false;
  // (Counts the contexts: what was warmed for one is warmed again for the next.)
  let context = 0;
  let ahead: Ahead = () => 0;
  const files = new Set<Promise<unknown>>();
  const fades = new Set<{ from: number; set: (k: number) => void }>();

  /* An idle moment, waited for: not while the context is lost, and never again once the
     page is left (it throws, and the part is dropped). */
  const LEFT = new Error("left");
  const waiting = new Set<() => void>();
  const wake = () => [...waiting].forEach((f) => f());
  const breathe = () =>
    new Promise<void>((go, no) => {
      const on = () => {
        if (!stopped && renderer.getContext().isContextLost()) return;
        if (!waiting.delete(on)) return;
        if (stopped) no(LEFT);
        else go();
      };
      waiting.add(on);
      if (stopped || hurry) on();
      // (Within 32 ms at the latest: on a phone that fills every frame there are no idle
      // moments, and the parts must still come.)
      else if (typeof requestIdleCallback === "function") requestIdleCallback(on, { timeout: 32 });
      else setTimeout(on, 16);
    });
  const work = async <T>(steps: Generator<void, T>) => {
    for (;;) {
      await breathe();
      const till = performance.now() + SLICE_MS;
      do {
        const r = steps.next();
        if (r.done) return r.value;
      } while ((hurry || performance.now() < till) && !renderer.getContext().isContextLost());
    }
  };
  function* each(jobs: (() => void)[]) {
    for (const job of jobs) {
      job();
      yield;
    }
  }

  // (One part built at a time, in the order their files came.)
  let queue: Promise<void> = Promise.resolve();
  const place = async (id: PartId, got: unknown[]) => {
    const built = await work(parts[id](got));
    const roots = built.roots ?? [];
    const own = built.own ?? [];
    for (let was = -1; was !== context; ) {
      was = context;
      await work(each(warm.jobsFor(roots, own, built.textures ?? [])));
      // (Three seconds at most: past that it is compiled as it is drawn.)
      for (const t = performance.now(); !hurry && was === context && !warm.compiled([...roots, ...own]) && performance.now() - t < 3000; ) await breathe();
    }
    built.add();
    built.fade(hurry ? 1 : 0);
    if (!hurry) fades.add({ from: performance.now(), set: built.fade });
  };

  /* (In the browser's own timeline, for the checks and a real phone's inspector:
     gr:<wave>:start, :files, :in, and gr:in once all are.) */
  const mark = (name: string, detail?: unknown) => performance.mark(`gr:${name}`, { detail });

  const start = (w: Run) => (w.placed ??= run(w));
  const run = (w: Run) => {
    w.coming = true;
    const ids = Object.keys(w.parts) as PartId[];
    mark(`${w.id}:start`, ids.flatMap((id) => w.parts[id]!(small)));
    const got = ids.map((id) => {
      const p = load(w.parts[id]!(small));
      files.add(p);
      const settled = () => files.delete(p);
      p.then(settled, settled);
      return p;
    });
    const placed = got.map((p, i) =>
      p.then((g) => (queue = queue.then(() => place(ids[i], g)).catch(left(ids[i])))).catch(left(ids[i])),
    );
    Promise.allSettled(got).then(() => {
      if (stopped) return;
      w.coming = false;
      mark(`${w.id}:files`);
      if (!waves.some((o) => o.coming)) turn();
    });
    return Promise.all(placed).then(() => {
      if (stopped) return;
      mark(`${w.id}:in`);
      if (++done === waves.length) mark("in");
    });
  };
  let done = 0;
  const without: PartId[] = [];
  // (A part left out: said in the timeline, never on the page.)
  const left = (id: PartId) => () => {
    if (stopped) return;
    without.push(id);
    mark(`${id}:without`);
  };

  const seenNow = (w: Wave) => ahead(w.from) <= 0 && ahead(w.to, true) > 0;
  const near = (w: Wave) => ahead(w.from) <= LEAD && ahead(w.to, true) > 0;
  /** The one wanted most, of those not yet asked for. */
  const next = () => {
    const rest = waves.filter((w) => !w.placed);
    const rank = (w: Wave) => (seenNow(w) ? 0 : ahead(w.from) > 0 ? 1 : 2);
    rest.sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? ahead(a.from) - ahead(b.from) : ahead(b.from) - ahead(a.from)));
    return rest[0] as Run | undefined;
  };
  const turn = () => {
    const w = next();
    if (w) void start(w);
  };

  return {
    /** After each frame drawn: the first one starts the waves. */
    frame(to: Ahead) {
      ahead = to;
      if (stopped) return;
      if (!begun) {
        begun = true;
        turn();
      }
      const w = next();
      if (w && near(w) && waves.every((o) => !o.coming || ahead(o.from) < ahead(w.from))) void start(w);
    },
    /** Before each frame: the fades under way. */
    fades() {
      const now = performance.now();
      for (const f of fades) {
        const k = Math.min(1, (now - f.from) / FADE_MS);
        f.set(k * k * (3 - 2 * k));
        if (k === 1) fades.delete(f);
      }
    },
    /** The context is back: go on, warming again what had been warmed. */
    restored() {
      context++;
      wake();
    },
    /** Development: every wave in and shown, without waiting for time to pass. Gives the
        parts left out, if any. */
    all() {
      hurry = begun = true;
      for (const f of fades) f.set(1);
      fades.clear();
      wake();
      return Promise.all(waves.map(start)).then(() => without);
    },
    /** The page is left: nothing more is built. Resolves once the files under way are in,
        when the decoders can be let go. */
    stop() {
      stopped = true;
      fades.clear();
      wake();
      return Promise.allSettled([...files]).then(() => {});
    },
  };
}
