/* The page follows the person, then settles (step 2c). Ported from 108bt-web's
   _scene/stage-settle.js and stages.js (gateFrom, locate, settleTarget),
   measured against this story's resting places (the controller's stages()).

   While someone scrolls, the page is theirs: the wheel (eased by Lenis where
   it runs), a finger and its coast, the keys all move it, and the story reads
   that one scroll position. Two things are added:

   - One gesture carries the page at most to the next resting place. On the
     eased wheel each wheel event is shortened, inside Lenis's own hook
     (SmoothScroll's hookWheel), so it comes to rest exactly there. A finger's
     coast (or Safari's) is handed over, a moment before it would pass the
     resting place, to a glide that carries on at the coast's own speed and
     stops there. On Safari's wheel, events past it are held back.
   - When the gesture is over (no wheel for WHEEL_GAP, the finger up and its
     coast finished, the keys let go), a page left between two resting places
     glides on to the next, or back to the last, by the way it was going and
     how far it got. The glide starts at the speed the page already has
     (glide.ts), so it reads as the scroll easing into place.

   The keys glide too (unlike 108bt, where the browser scrolls them and the
   page settles after): Space, Page Up and Page Down glide in one move to
   where the press leads (the next resting place, or a screen on inside a
   long one); the arrows glide their 40 px and settle once let go. Home and
   End are left to the browser: a jump, which the camera cuts.

   Never under reduced motion (the page is the browser's own), never past the
   story's end (the names scroll freely), never while typing in the search.
   A press anywhere but the scrollbar is not a gesture here. */

import type { VirtualScrollData } from "lenis";
import { hookWheel } from "@/components/SmoothScroll";
import { glidePage, headingTo } from "./glide";

export type Zone = { id: string; from: number; to: number };
export type StageMap = { zones: Zone[]; end: number; vh: number };

const WHEEL_GAP = 180; // ms without a wheel event: the gesture, and a trackpad's coast, are over
const STILL = 140; // ms the page has stood still with no finger down: a coast is over
const HANDOVER = 220; // ms: a coast this close to passing the next resting place is handed to a glide
const PRESS = 260; // ms pressed against a resting place before a steady wheel goes on past it
const KEY_GAP = 400; // ms after the last arrow key: the gesture is over
const ARROW = 40; // px, as the browser's own arrow step

/** Where y stands: in a zone (index), or between two. */
function locate(y: number, { zones, end }: StageMap) {
  if (y >= end - 1) return { footer: true as const };
  let before = -1;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (y >= z.from - 2 && y <= z.to + 2) return { in: i };
    if (z.to < y) before = i;
  }
  return { before, after: before + 1 < zones.length ? before + 1 : -1 };
}

/** How far one gesture that began at y0 may carry the page (dir 1 down, -1
    up): to the next resting place, and no further. Past the last, down to
    the story's end; beyond that it is free. */
export function gateFrom(y0: number, dir: number, map: StageMap) {
  const { zones, end } = map;
  if (!zones.length) return dir > 0 ? Infinity : -Infinity;
  if (dir > 0) {
    if (y0 >= end - 1) return Infinity;
    const next = zones.find((z) => z.from > y0 + 2);
    return next ? next.from : end;
  }
  if (y0 >= end - 1) return zones[zones.length - 1].to;
  const prev = [...zones].reverse().find((z) => z.to < y0 - 2);
  return prev ? prev.to : 0;
}

/** Where to settle once a gesture has ended at y, last moving in dir (1, -1
    or 0), or null to stay. In a resting place, or past the end, it stays.
    Between two, on to the next once the gesture has carried it a little way
    (a fifth of the way, or 0.22 of a screen, whichever is less), else back. */
export function settleTarget(y: number, dir: number, map: StageMap) {
  const at = locate(y, map);
  if ("footer" in at || at.in !== undefined) return null;
  const { zones, end, vh } = map;
  const back = at.before >= 0 ? zones[at.before].to : 0;
  const on = at.after >= 0 ? zones[at.after].from : end;
  const span = Math.max(1, on - back);
  const lean = Math.max(12, Math.min(0.2 * span, 0.22 * vh));
  if (dir > 0) return y - back >= lean ? on : back;
  if (dir < 0) return on - y >= lean ? back : on;
  return y - back <= on - y ? back : on;
}

/** How long a settling glide of `distance` px takes, in seconds: gentle,
    longer the further it goes; arriving already moving towards it, no longer
    than carrying on at that speed would take. As 108bt's. */
export function settleDuration(distance: number, velocity: number, vh: number) {
  const d = Math.abs(distance);
  let t = Math.min(1.25, Math.max(0.55, 0.5 + (0.45 * d) / vh));
  if (velocity * distance > 0) t = Math.max(0.28, Math.min(t, (2.4 * d) / Math.abs(velocity) / 1000));
  return t;
}

type Gesture = { kind: "wheel" | "touch" | "key" | "bar"; down: number; up: number; dir: number; released: boolean; handed: boolean; done: boolean; sideways?: boolean };

/** Start settling against `stageMap`. Returns a function that stops it.
    Nothing at all under reduced motion. */
export function createSettle(stageMap: () => StageMap) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const root = document.documentElement;
  const lenisOn = () => !!window.__lenis;
  const typing = (t: EventTarget | null) =>
    t instanceof Element && !!t.closest("input, textarea, select, [contenteditable]");
  // (Space on a button or a link presses it; the browser does not scroll.)
  const presses = (e: KeyboardEvent) =>
    e.key === " " && e.target instanceof Element && !!e.target.closest('button, a[href], summary, [role="button"]');

  // The page's recent positions, for its speed (px/ms), whoever moves it.
  const samples: { t: number; y: number }[] = [];
  const velocity = () => {
    const n = samples.length;
    if (n < 2) return 0;
    const last = samples[n - 1];
    if (performance.now() - last.t > 90) return 0;
    let first = last;
    for (let i = n - 2; i >= 0 && last.t - samples[i].t <= 70; i--) first = samples[i];
    return first === last ? 0 : (last.y - first.y) / (last.t - first.t);
  };

  let g: Gesture | null = null;
  // The last key glide's place and when it ends (onKey).
  let keyTo = 0;
  let keyEnd = 0;
  const begin = (kind: Gesture["kind"], y = window.scrollY) => {
    const map = stageMap();
    g = { kind, down: gateFrom(y, 1, map), up: gateFrom(y, -1, map), dir: 0, released: kind !== "touch", handed: false, done: false };
    return g;
  };
  let timer = 0;
  const later = (fn: () => void, ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(fn, ms);
  };
  const drop = () => {
    g = null;
    clearTimeout(timer);
  };

  /** The gesture is over: settle the page if it was left between two. */
  const settle = () => {
    if (!g || g.done) return;
    // Judge where the eased wheel (or a glide) is heading, not where it is.
    const y = headingTo();
    g.done = true;
    const map = stageMap();
    const to = settleTarget(y, g.dir, map);
    if (to === null || Math.abs(to - y) < 1.5) return;
    const v = velocity();
    const from = lenisOn() ? (window.__lenis?.animatedScroll ?? window.scrollY) : window.scrollY;
    glidePage(to, { duration: settleDuration(to - from, v, map.vh), velocity: v });
  };

  // ---- The wheel --------------------------------------------------------
  let lastWheel = -Infinity;
  let pressedAt = 0;
  const recent: number[] = [];
  /** A wheel event that starts a new gesture: after a pause, or, pressed
      against a resting place for PRESS, one of a steady or rising run (a
      mouse wheel still turning, a new swipe), never a coast fading. */
  const fresh = (now: number, d: number) => {
    if (now - lastWheel > WHEEL_GAP) return true;
    if (!pressedAt || now - pressedAt < PRESS || recent.length < 3) return false;
    const [c, b] = recent.slice(-2);
    const rising = d > b * 1.15 && b > c * 1.15 && d >= 8;
    const steady = d >= 20 && Math.abs(d - b) < 0.5 && Math.abs(b - c) < 0.5;
    return rising || steady;
  };
  const allowed = (t: number, delta: number) =>
    delta > 0 ? Math.max(0, Math.min(delta, g!.down - t)) : Math.min(0, Math.max(delta, g!.up - t));
  const onWheelEvent = (deltaY: number) => {
    const now = performance.now();
    const d = Math.abs(deltaY);
    keyEnd = 0;
    // A wheel during a settling glide takes the page back at once, as a gesture of its own.
    if (!g || g.done || g.kind !== "wheel" || fresh(now, d)) {
      begin("wheel", headingTo());
      pressedAt = 0;
      recent.length = 0;
    }
    recent.push(d);
    if (recent.length > 6) recent.shift();
    lastWheel = now;
    g!.dir = Math.sign(deltaY);
    later(settle, WHEEL_GAP);
  };
  const ownWheel = (e: Event) =>
    e.target instanceof Element && !!e.target.closest('dialog, [role="dialog"], [data-lenis-prevent]');

  // Lenis's wheel (Chrome, Firefox, Edge): each event before Lenis adds it to its target.
  hookWheel((data: VirtualScrollData) => {
    const e = data.event as WheelEvent;
    if (!e?.type?.includes("wheel") || e.ctrlKey || Math.abs(data.deltaX) > Math.abs(data.deltaY) || !data.deltaY || ownWheel(e)) return true;
    onWheelEvent(data.deltaY);
    const t = window.__lenis?.targetScroll ?? window.scrollY;
    const delta = allowed(t, data.deltaY);
    if (delta === data.deltaY) {
      pressedAt = 0;
      return true;
    }
    pressedAt ||= performance.now();
    if (Math.abs(delta) < 0.5) {
      // Used up: prevented here, since Lenis does not prevent an event it leaves.
      if (e.cancelable) e.preventDefault();
      return false;
    }
    data.deltaY = delta;
    return true;
  });

  // The browser's own wheel (Safari, where Lenis is off).
  const onNativeWheel = (e: WheelEvent) => {
    if (lenisOn() || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY || ownWheel(e)) return;
    const deltaY = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    onWheelEvent(deltaY);
    const delta = allowed(window.scrollY, deltaY);
    if (delta === deltaY) {
      pressedAt = 0;
      return;
    }
    pressedAt ||= performance.now();
    e.preventDefault();
    // Already past it (Safari makes the rest of a gesture uncancelable once its first event went through): back onto it.
    const gate = deltaY > 0 ? g!.down : g!.up;
    if (!e.cancelable && Number.isFinite(gate) && (gate - window.scrollY) * Math.sign(deltaY) < -0.5) window.scrollTo({ top: gate, behavior: "instant" });
    else if (Math.abs(delta) >= 1) window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
  };

  // ---- Touch -------------------------------------------------------------
  let touches = 0;
  let startX = 0;
  let startY = 0;
  const onTouchStart = (e: TouchEvent) => {
    touches = e.touches.length;
    if (touches !== 1 || typing(e.target)) {
      drop();
      return;
    }
    keyEnd = 0;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    begin("touch");
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!g || g.kind !== "touch" || g.sideways || !e.touches[0]) return;
    const dx = Math.abs(e.touches[0].clientX - startX);
    const dy = Math.abs(e.touches[0].clientY - startY);
    // A sideways drag (turning the chorten) is not a scroll.
    if (dx > 12 && dx > dy * 1.2) g.sideways = true;
  };
  const onTouchEnd = (e: TouchEvent) => {
    touches = e.touches.length;
    if (touches || !g || g.kind !== "touch") return;
    if (g.sideways) {
      drop();
      return;
    }
    g.released = true;
    const v = velocity();
    if (v) g.dir = Math.sign(v);
    // The coast may go only as far as the next resting place from where the finger let go.
    const map = stageMap();
    g.down = gateFrom(window.scrollY, 1, map);
    g.up = gateFrom(window.scrollY, -1, map);
    if (Math.abs(v) < 0.05) later(settle, STILL);
    else watchCoast();
  };
  /** A coast about to pass the next resting place is handed to a glide. */
  const watchCoast = () => {
    if (!g || g.kind !== "touch" || !g.released || g.handed || g.done || touches) return;
    const v = velocity();
    if (!v) return;
    const gate = v > 0 ? g.down : g.up;
    if (!Number.isFinite(gate)) return;
    const left = gate - window.scrollY;
    const close = Math.sign(left) !== Math.sign(v) || Math.abs(left) <= Math.abs(v) * HANDOVER;
    if (!close) return;
    g.handed = true;
    g.done = true;
    clearTimeout(timer);
    const duration = Math.min(0.75, Math.max(0.2, (2 * Math.abs(left)) / Math.max(0.05, Math.abs(v)) / 1000));
    glidePage(gate, { duration, velocity: v });
  };

  // ---- Keys and the scrollbar -------------------------------------------
  // The last key glide's place and when it ends: a second press while it runs
  // goes on from there (the press itself stops the glide, SmoothScroll and glide.ts).
  const keyGlide = (to: number, duration: number, v: number) => {
    keyTo = to;
    keyEnd = performance.now() + duration * 1000;
    glidePage(to, { duration, velocity: v });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typing(e.target) || presses(e)) {
      drop();
      return;
    }
    const page = e.key === "PageDown" || e.key === "PageUp" || e.key === " ";
    const arrow = e.key === "ArrowDown" || e.key === "ArrowUp";
    if (!page && !arrow) {
      drop();
      return;
    }
    const dir = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey) ? -1 : 1;
    const map = stageMap();
    // From where the page is heading: a second press while a glide runs goes on from its end.
    const from = performance.now() < keyEnd ? keyTo : window.scrollY;
    if (from >= map.end - 1 && !(dir < 0 && from <= map.end + 2)) {
      drop();
      return; // past the story: the browser's own
    }
    e.preventDefault();
    const v = velocity();
    const vh = map.vh;
    if (page) {
      // As far as the browser's page step, but at most to the next resting place;
      // left between two, on to the one the press leans towards.
      const gate = gateFrom(from, dir, map);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      let to = Math.max(0, Math.min(max, from + dir * Math.max(vh * 0.875, vh - 40)));
      to = dir > 0 ? Math.min(to, gate) : Math.max(to, gate);
      to = settleTarget(to, dir, map) ?? to;
      drop();
      if (Math.abs(to - window.scrollY) >= 1) keyGlide(to, settleDuration(to - window.scrollY, v, vh), v);
      return;
    }
    // An arrow: its own short step, and the page settles once the keys are let go.
    if (!g || g.kind !== "key" || g.done) begin("key", from);
    g!.dir = dir;
    const to = dir > 0 ? Math.min(from + ARROW, g!.down) : Math.max(from - ARROW, g!.up);
    if (Math.abs(to - window.scrollY) >= 1) keyGlide(to, 0.2, v);
    later(settle, KEY_GAP);
  };
  const onPointerDown = (e: PointerEvent) => {
    // A press on the page's own scrollbar is a scroll; any other press is not a gesture here.
    if (e.pointerType === "mouse" && e.target === root && e.clientX >= root.clientWidth) begin("bar");
    else if (e.pointerType !== "touch") drop();
  };
  const onPointerUp = () => {
    if (g?.kind === "bar") later(settle, STILL);
  };

  // ---- The scroll itself ------------------------------------------------
  const onScroll = () => {
    samples.push({ t: performance.now(), y: window.scrollY });
    if (samples.length > 12) samples.shift();
    if (!g || g.done) return;
    if (g.kind === "touch") {
      if (!g.released) return;
      watchCoast();
      if (!g.done) later(settle, STILL);
    } else if (g.kind === "bar") later(settle, STILL);
  };
  const onScrollEnd = () => {
    if (!g || g.done || touches) return;
    if ((g.kind === "touch" && g.released) || g.kind === "bar") later(settle, 60);
  };

  const cap = { capture: true, passive: true } as const;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("scrollend", onScrollEnd);
  window.addEventListener("wheel", onNativeWheel, { passive: false });
  window.addEventListener("touchstart", onTouchStart, cap);
  window.addEventListener("touchmove", onTouchMove, cap);
  window.addEventListener("touchend", onTouchEnd, cap);
  window.addEventListener("touchcancel", onTouchEnd, cap);
  window.addEventListener("keydown", onKey);
  window.addEventListener("pointerdown", onPointerDown, cap);
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  return () => {
    clearTimeout(timer);
    hookWheel(null);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("scrollend", onScrollEnd);
    window.removeEventListener("wheel", onNativeWheel);
    window.removeEventListener("touchstart", onTouchStart, { capture: true });
    window.removeEventListener("touchmove", onTouchMove, { capture: true });
    window.removeEventListener("touchend", onTouchEnd, { capture: true });
    window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("pointerdown", onPointerDown, { capture: true });
    window.removeEventListener("pointerup", onPointerUp);
  };
}
