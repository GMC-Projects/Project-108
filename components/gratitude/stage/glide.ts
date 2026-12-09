/* Every scroll the page makes itself goes through here: it either glides or
   cuts, on purpose (step 2c). Ported from 108bt-web's _scene/smooth-scroll.js
   (glidePage, handoverEasing, the native glide, scrollPage's jump).

   - glidePage: a glide that starts at the speed the page already has (cubic
     Hermite) and comes to rest softly at its place, so a flick, the eased
     wheel or a key hands over to it without a jolt. Where Lenis eases the
     wheel (the desktop), Lenis carries it, so its next frame does not
     overrule a scroll of another kind. Elsewhere (a touch screen, Safari)
     it is stepped from the page's one frame loop (frame(), called by
     GratitudeStory), never from a loop of its own. A wheel, a touch, a
     scroll key or a press stops it where it is: the page is the person's
     again at once.
   - cutPage: straight there in one frame (through Lenis when it drives the
     wheel). The story's controller sees a move of more than 1.5 screens as a
     jump and the camera cuts with it, so a far move never flies the story.

   Under reduced motion every glide is a cut. */

type Ease = (t: number) => number;
type Opts = { duration: number; velocity?: number; easing?: Ease; onComplete?: () => void };

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scroll the page to y at once, through Lenis when it drives the wheel (so
    its next step does not carry the page back to where it was going). */
export function cutPage(y: number) {
  stopGlide();
  const lenis = window.__lenis;
  if (lenis) {
    if (y > lenis.limit) lenis.resize();
    lenis.scrollTo(y, { immediate: true, force: true });
  } else window.scrollTo({ top: y, behavior: "instant" });
}

/** A curve from where the page is, moving at `velocity` (px/ms, + is down),
    to rest at `distance` px on, `duration` s later (cubic Hermite): the
    glide carries on the motion it takes over. A motion the wrong way round
    is mostly let go, or the page would swing past where it started. As
    108bt's handoverEasing. */
export function handoverEasing(distance: number, velocity: number, duration: number): Ease {
  const m = distance ? Math.max(-0.8, Math.min(2.6, (velocity * duration * 1000) / distance)) : 0;
  return (t) => (3 - 2 * t) * t * t + m * t * (1 - t) * (1 - t);
}

/* The glide where nothing eases the scroll, stepped once a frame by frame(). */
let native: { from: number; to: number; t0: number; ms: number; ease: Ease; onComplete?: () => void } | null = null;
/* The place a glide is heading for (Lenis's or ours), while one runs. */
let heading: number | null = null;

/** Stop a glide where it is. */
export function stopGlide() {
  native = null;
  heading = null;
  const lenis = window.__lenis;
  if (lenis?.isScrolling === "smooth") lenis.scrollTo(window.scrollY, { immediate: true, force: true });
}

/** Glide the page to `top` in `duration` s, on `easing` or, by default, the
    hand-over curve from `velocity`. Under reduced motion, a cut. */
export function glidePage(top: number, { duration, velocity = 0, easing, onComplete }: Opts) {
  if (reduced() || duration <= 0) {
    cutPage(top);
    onComplete?.();
    return;
  }
  const lenis = window.__lenis;
  const from = lenis ? lenis.animatedScroll : window.scrollY;
  const ease = easing || handoverEasing(top - from, velocity, duration);
  heading = top;
  const done = () => {
    heading = null;
    onComplete?.();
  };
  if (lenis) {
    native = null;
    if (top > lenis.limit) lenis.resize();
    lenis.scrollTo(top, { duration, easing: ease, force: true, onComplete: done });
  } else {
    native = { from, to: top, t0: performance.now(), ms: duration * 1000, ease, onComplete: done };
  }
}

/** Step our own glide (from the page's frame loop, before the scroll is
    read). True while a glide of the page's own is moving it. */
export function frame(now: number): boolean {
  const g = native;
  if (g) {
    const p = Math.min(1, Math.max(0, (now - g.t0) / g.ms));
    window.scrollTo({ top: g.from + (g.to - g.from) * g.ease(p), behavior: "instant" });
    if (p >= 1) {
      native = null;
      g.onComplete?.();
    }
  }
  return gliding();
}

/** True while a glide of the page's own is moving it (Lenis's or ours). */
export const gliding = () => heading !== null && (!!native || window.__lenis?.isScrolling === "smooth");

/** Where the page is heading: a glide's place, else the eased wheel's
    target, else where it is. */
export const headingTo = () => (gliding() && heading !== null ? heading : (window.__lenis?.targetScroll ?? window.scrollY));

/* A wheel, a touch, a scroll key or a press stops our own glide where it is
   (SmoothScroll stops Lenis's for keys and presses; a wheel during Lenis's
   glide is Lenis's own to take over, as in 108bt). */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
export function listen() {
  const stop = () => {
    if (native) stopGlide();
    // (Lenis's own glide, taken over by a wheel, heads elsewhere now.)
    heading = null;
  };
  const onKey = (e: KeyboardEvent) => {
    if (SCROLL_KEYS.has(e.key)) stop();
  };
  const types = ["wheel", "touchstart", "pointerdown"] as const;
  for (const t of types) window.addEventListener(t, stop, { capture: true, passive: true });
  window.addEventListener("keydown", onKey, true);
  return () => {
    for (const t of types) window.removeEventListener(t, stop, { capture: true });
    window.removeEventListener("keydown", onKey, true);
    native = null;
    heading = null;
  };
}
