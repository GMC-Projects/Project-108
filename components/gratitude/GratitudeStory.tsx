"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TIMELINE, displayName, type Contributor } from "@/lib/gratitude";
import type { ChortenScene } from "./chortenScene";
import { createStageController } from "./stage/controller";
import * as glide from "./stage/glide";
import { createSettle, settleDuration } from "./stage/settle";

declare function gtag(...args: unknown[]): void;

/**
 * The scroll story on /gratitude.
 *
 * Each chapter is a tall section with a sticky screen. One frame loop reads
 * every chapter's scroll progress (0..1), fades in and out what copy it has
 * (for now only the search: the story's words are to come), and hands the
 * scene its state. The Mao Chhu, the 108 lit
 * sites and the crowd's gold orbs are there from the start;
 * at "The raising" the camera comes down to one site and all 108 rise, the
 * contributor lights come on in "Within it", and the camera pulls back in
 * "One of 108".
 *
 * three.js is imported only here, after mount, so it never reaches the home
 * page's bundle. Without WebGL the story and every name still read.
 */

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export default function GratitudeStory({ contributors }: { contributors: Contributor[] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ChortenScene | null>(null);
  const stageRef = useRef<ReturnType<typeof createStageController> | null>(null);
  const exploringRef = useRef(false);
  const selectedRef = useRef(0);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [copied, setCopied] = useState("");
  const [noGl, setNoGl] = useState(false);
  const [fine, setFine] = useState(false);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return null;
    return contributors.filter((c) =>
      `${displayName(c)} ${c.dedication ?? ""}`.toLowerCase().includes(q),
    );
  }, [query, contributors]);

  useEffect(() => {
    sceneRef.current?.setHits(new Set(found?.map((c) => c.n) ?? []));
  }, [found]);

  /* To the search, when a light is chosen from outside it (a #light-n link,
     a click on a light as the search comes or goes). Within a screen and a
     half it glides there, as a settling does, under 4 degrees a frame;
     further, it cuts, and the camera cuts with it (the story's jump rule):
     a glide over many screens would fly the whole story past in a second.
     On a fresh load with a #light-n, the page is not yet anywhere: a cut. */
  function scrollToExplore(cut = false) {
    const stage = stageRef.current;
    if (!stage) return;
    stage.sync();
    if (window.scrollY >= stage.yAt("explore", 0) && window.scrollY <= stage.yAt("explore", 1)) return;
    const to = stage.yAt("explore", 0.3);
    const vh = stage.stageMap().vh;
    if (cut || Math.abs(to - window.scrollY) > 1.5 * vh) glide.cutPage(to);
    else glide.glidePage(to, { duration: settleDuration(to - window.scrollY, 0, vh) });
  }

  function select(n: number, fromLink = false, first = false) {
    selectedRef.current = n;
    setSelected(n);
    setCopied("");
    sceneRef.current?.select(n);
    if (!n) return;
    scrollToExplore(fromLink && first);
    if (!fromLink) {
      try {
        history.replaceState(null, "", `#light-${n}`);
      } catch {}
    }
  }

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setFine(window.matchMedia("(pointer: fine)").matches);

    // Where the story is, from the scroll alone (stage/controller.ts).
    const stage = createStageController(root);
    stageRef.current = stage;
    // Every move the page makes itself (stage/glide.ts), and the settling
    // after a gesture (stage/settle.ts; nothing under reduced motion).
    const unglide = glide.listen();
    const unsettle = createSettle(stage.stageMap);
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __grStages?: () => unknown }).__grStages = () => stage.stageMap();
    }
    const ticks = Array.from(root.querySelectorAll<HTMLElement>(".gr-ticks span"));

    /* Before dawn, after 108bt-web's word-by-word headings (landing-behaviour.js,
       "One prayer, sealed for as long as you choose."): each line of thanks
       comes in, its words brighten in reading order with the scroll, and only
       once it is read does the camera move on down the valley, in the last
       part of the line's own stretch of scroll. The shown reveal trails the
       scrolled one (LAG, per second), so it eases and settles. */
    const lines = Array.from(root.querySelectorAll<HTMLElement>(".gr-line"));
    const lineWords = lines.map((l) => Array.from(l.querySelectorAll<HTMLElement>(".gr-w")));
    const FAINT = 0.15;
    const SPREAD = 2.5;
    const LAG = 3.6;
    const READ = [0.04, 0.55]; // of a line's stretch: its words brighten across this
    const shown = lines.map(() => 0);
    const painted = lineWords.map((w) => w.map(() => -1));
    const paintLines = (t: number, dt: number) => {
      const n = TIMELINE.length;
      lines.forEach((el, i) => {
        const q = t * n - i;
        const o = (i === 0 ? 1 : clamp(q / 0.08)) * (i === n - 1 ? 1 : 1 - clamp((q - 0.92) / 0.08));
        el.style.setProperty("--lo", o.toFixed(3));
        el.style.visibility = o < 0.01 ? "hidden" : "visible";
        const words = lineWords[i];
        const target = clamp((q - READ[0]) / (READ[1] - READ[0])) * (words.length + SPREAD);
        shown[i] = reduce ? target : shown[i] + (target - shown[i]) * (1 - Math.exp(-dt * LAG));
        if (Math.abs(target - shown[i]) < 0.01) shown[i] = target;
        words.forEach((w, k) => {
          const v = Math.round((FAINT + (1 - FAINT) * clamp((shown[i] - k) / SPREAD)) * 100) / 100;
          if (v !== painted[i][k]) w.style.opacity = String((painted[i][k] = v));
        });
      });
      const ei = Math.min(n - 1, Math.floor(t * n * 0.999));
      ticks.forEach((tk, k) => tk.classList.toggle("on", k <= ei));
    };

    let raf = 0;
    let time = 0;
    let prev = performance.now();
    let disposed = false;
    /* For filming the scene (development only, scripts/film.mjs): a frame
       at a time, each at a scroll position and a timestep the caller gives,
       eased exactly as at full speed however slowly it is drawn. */
    let filming: { dt: number } | null = null;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __grFrame?: (y: number, dt: number) => void }).__grFrame = (y, dt) => {
        cancelAnimationFrame(raf);
        window.scrollTo({ top: y, behavior: "instant" });
        filming = { dt };
        loop(performance.now());
      };
    }
    /* At rest (nothing scrolled, pointed at or pressed for ten seconds) the
       scene is drawn thirty times a second, not every frame: it looks the
       same, the breeze and the fireflies a little less smooth, and the
       device cools. As 108.bt's meadow rests. */
    const REST_MS = 10000;
    let lastInput = performance.now();
    let lastDrawn = 0;
    const woke = () => {
      lastInput = performance.now();
      if (!raf && !disposed) raf = requestAnimationFrame(loop);
    };
    const INPUTS = ["scroll", "wheel", "pointermove", "pointerdown", "touchstart", "keydown"] as const;
    for (const k of INPUTS) window.addEventListener(k, woke, { passive: true });

    /* The GPU taken away (a phone under memory pressure, a driver reset), as
       108bt-web's scene.js has it: the scene is no longer drawn, and the loop
       stops once the scroll is still (it wakes for input, to step the eased
       wheel). In the canvas's place, a still maroon ground (.gr-lost), never
       the white of a lost canvas. When the context is back, three.js rebuilds
       the scene in place, and it returns where the scroll is, cut there, and
       only then the canvas shows again. Lost again within 30 s of coming
       back, it is let go, and the ground stays. */
    let lost = false;
    let gaveUp = false;
    let backAt = -Infinity;
    let returning = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      returning = false;
      root.classList.add("gr-lost");
      if (performance.now() - backAt < 30000) {
        gaveUp = true;
        sceneRef.current?.dispose();
        sceneRef.current = null;
      }
    };
    const onRestored = () => {
      if (gaveUp) return;
      lost = false;
      returning = true;
      backAt = performance.now();
      woke();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    /* The page's one frame loop. It steps the eased wheel first (Lenis has
       no loop of its own here: SmoothScroll's `driven`), then reads the
       story from the scroll that leaves, then draws the scene. As 108bt-web's
       scene.js drives smooth-scroll.js. */
    const loop = (now: number) => {
      const lenis = window.__lenis;
      if (lenis) {
        lenis.raf(now);
        // (A glide still under way is input: no resting while it moves.)
        if (lenis.isScrolling === "smooth") lastInput = now;
      }
      // (Our own glide, where Lenis is off: stepped here, never by a loop of its own.)
      if (glide.frame(now)) lastInput = now;
      if (lost && !filming && now - lastInput > 500) {
        raf = 0;
        return;
      }
      const resting = !filming && now - lastInput > REST_MS;
      if (resting && now - lastDrawn < 1000 / 30 - 4) {
        raf = requestAnimationFrame(loop);
        return;
      }
      lastDrawn = now;
      const dt = filming ? filming.dt : Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!reduce) time += dt;
      // (A changed window first: the page is put back at the reader's place.)
      stage.sync();
      const story = stage.read(window.scrollY);
      exploringRef.current = stage.p.explore > 0 && stage.p.explore < 1;
      paintLines(stage.p.timeline, dt);
      const scene = sceneRef.current;
      if (scene && !document.hidden && !lost) {
        scene.frame({
          ...story,
          cut: story.cut || returning,
          time,
          dt: reduce ? 0 : dt,
          hold: exploringRef.current && selectedRef.current > 0,
          resting,
        });
        if (returning) {
          returning = false;
          root.classList.remove("gr-lost");
        }
      }
      if (!filming) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    import("./chortenScene")
      .then((m) => {
        const base = window.location.pathname.startsWith("/108") ? "/108" : "";
        return m.createChortenScene(canvas, contributors.length, `${base}/gratitude/valley.glb`);
      })
      .then((scene) => {
        if (disposed) return scene.dispose();
        sceneRef.current = scene;
        if (selectedRef.current) scene.select(selectedRef.current);
        // To the loader (gate.ts): the scene can be seen, two frames on, so what is under
        // the fade is a frame drawn at the page's own pace.
        void scene.opening.then(() =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (!disposed) window.dispatchEvent(new Event("gr:opening"));
            }),
          ),
        );
      })
      .catch(() => {
        if (disposed) return;
        // The poster in its place. The words only where they are true: a browser that
        // cannot draw it, not a file that did not come.
        window.dispatchEvent(new Event("gr:without"));
        if (!document.createElement("canvas").getContext("webgl2")) setNoGl(true);
      });

    // (The story's own layout is caught by stage.sync() in the frame loop.)
    const onResize = () => sceneRef.current?.resize();
    window.addEventListener("resize", onResize);

    // Pointer: drag to turn (mouse), tap or click a light to open its card.
    let down = false;
    let moved = false;
    let lastX = 0;
    const tip = tipRef.current!;
    const onDown = (e: PointerEvent) => {
      if (!exploringRef.current) return;
      down = true;
      moved = false;
      lastX = e.clientX;
      if (e.pointerType === "mouse") sceneRef.current?.setDragging(true);
    };
    const onMove = (e: PointerEvent) => {
      const scene = sceneRef.current;
      if (!exploringRef.current || !scene || e.pointerType !== "mouse") {
        tip.classList.remove("on");
        return;
      }
      if (down) {
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        if (Math.abs(dx) > 1) moved = true;
        scene.drag(dx);
        return;
      }
      const n = scene.pickAt(e.clientX, e.clientY);
      if (n) {
        tip.textContent = displayName(contributors[n - 1]);
        tip.style.left = `${e.clientX}px`;
        tip.style.top = `${e.clientY}px`;
        tip.classList.add("on");
        canvas.style.cursor = "pointer";
      } else {
        tip.classList.remove("on");
        canvas.style.cursor = "grab";
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      sceneRef.current?.setDragging(false);
      if (moved || !sceneRef.current) return;
      const n = sceneRef.current.pickAt(e.clientX, e.clientY);
      if (n) select(n);
    };
    const onLeave = () => tip.classList.remove("on");
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);

    const fromHash = (first: boolean) => {
      const m = /^#light-(\d+)$/.exec(window.location.hash);
      if (m && +m[1] >= 1 && +m[1] <= contributors.length) select(+m[1], true, first);
    };
    fromHash(true);
    const onHash = () => fromHash(false);
    window.addEventListener("hashchange", onHash);

    return () => {
      disposed = true;
      stageRef.current = null;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      window.removeEventListener("resize", onResize);
      for (const k of INPUTS) window.removeEventListener(k, woke);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("hashchange", onHash);
      unsettle();
      unglide();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // select is stable in behaviour; the effect runs once per contributor list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contributors]);

  function copyLink() {
    const link = `${window.location.origin}${window.location.pathname}#light-${selected}`;
    if (typeof gtag === "function") gtag("event", "gratitude_copy_link");
    if (!navigator.clipboard) return setCopied(link);
    navigator.clipboard.writeText(link).then(
      () => setCopied("Link copied"),
      () => setCopied(link),
    );
  }

  const current = selected ? contributors[selected - 1] : null;

  return (
    <div className="gr-story" ref={rootRef}>
      <canvas className="gr-stage" ref={canvasRef} aria-hidden="true" />
      <div className="gr-tip" ref={tipRef} />

      <section className="gr-ch" data-ch="open">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch" data-ch="timeline">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch" data-ch="close">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch" data-ch="raise">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch" data-ch="noon">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch" data-ch="lights">
        <div className="gr-sticky" />
      </section>

      <section className="gr-ch gr-ch--explore" data-ch="explore">
        <div className="gr-sticky">
          <div className="gr-copy gr-live">
            <p className="gr-kicker">Find your light</p>
            <input
              className="gr-field"
              id="gr-search"
              type="search"
              placeholder="Search a name or a dedication"
              aria-label="Search a name or a dedication"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {found && found.length > 0 && (
              <ul className="gr-results">
                {found.slice(0, 30).map((c) => (
                  <li key={c.n}>
                    <button type="button" onClick={() => select(c.n)}>
                      <span>{displayName(c)}</span>
                      <span className="gr-no">No. {c.n}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="gr-hint" aria-live="polite">
              {found
                ? found.length
                  ? `${found.length} ${found.length === 1 ? "light" : "lights"} glowing brighter`
                  : "No name matches. Try part of a name."
                : fine
                  ? "Drag to turn the chorten · click a light"
                  : "Touch a light to see its name"}
            </p>
            {current && (
              <div className="gr-card">
                <span className="gr-card__lbl">Light</span>
                <div className="gr-card__num">No. {current.n}</div>
                <h3 className="gr-card__name">{displayName(current)}</h3>
                {current.dedication && <p className="gr-card__ded">{current.dedication}</p>}
                <button type="button" className="gr-btn" onClick={copyLink}>
                  Copy link to this light
                </button>
                {copied && <span className="gr-copied">{copied}</span>}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="gr-ch" data-ch="many">
        <div className="gr-sticky" />
      </section>

      {noGl && (
        <p className="gr-nogl">
          The 3D chorten could not load in this browser. Every name is still
          here.
        </p>
      )}
    </div>
  );
}
