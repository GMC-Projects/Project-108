/* The story's scroll state: where each chapter stands on the page, how far
   through each the scroll is (0..1), and from that the scene's state. Every
   value here is a pure function of the scroll position (and the page's
   layout): the same position always gives the same story, however it was
   reached (a wheel, a jump, a refresh, a hash link). The one smoothing of the
   scroll is upstream of this (Lenis on the desktop wheel, the browser's own
   elsewhere); the one easing after it is the camera's follow, in the scene.

   Moved from GratitudeStory.tsx (step 2a), without the page-wide damping
   (DAMP_S) it read the scroll through.

   Where the chapters stand is kept as fractions of the story's length, and
   the screen's height (stableHeight, viewport.ts) as one too, never as
   pixels (step 2b). The chapters are sized in svh (gratitude.css), so the
   fractions do not change when the window does; and the reader's own place
   is a fraction of the story, so after a resize or a phone's turn the page
   is put back at the same place in the story, not the same pixel. A phone's
   browser bars sliding change neither. */
import { TIMELINE } from "@/lib/gratitude";
import type { SceneState } from "../chortenScene";
import { cutPage } from "./glide";
import type { StageMap, Zone } from "./settle";
import { stableHeight } from "./viewport";

export const CHAPTERS = ["open", "timeline", "close", "raise", "noon", "lights", "explore", "many"] as const;
export type Chapter = (typeof CHAPTERS)[number];

/** The scene's state from the scroll alone: SceneState less the page's clock
    and the reader's choices. */
export type StoryState = Omit<SceneState, "time" | "dt" | "hold" | "resting">;

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (x: number) => x * x * (3 - 2 * x);
// For the long camera moves: starts and settles more gently than ease.
const sine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;

/* The raising, as the storyboard has it (https://claude.ai/artifact/4dRctSoiFZDwVtKnkwihjW),
   on one table: where each beat begins in the chapter's scroll (0..1), and
   how far the lights have gone up (uGather) and down (uDescend) there. The
   camera and the lights are both keyed on those two, so they keep step.
     the first light      0     - 0.10   gather 0    - 0.30
     the answer           0.10  - 0.26   gather 0.30 - 0.50
     gathering in the sky 0.26  - 0.40   gather 0.50 - 0.62
     the mandala          0.40  - 0.56   gather 0.62 - 1, then a hold
     the river of light   0.56  - 0.84   descend 0   - 0.63
     arrival, the coil    0.84  - 1      descend 0.63 - 1 */
const GATHER: [number, number][] = [[0, 0], [0.1, 0.3], [0.3, 0.56], [0.54, 1]];
const DESCEND: [number, number] = [0.56, 1];
const along = (x: number, keys: [number, number][]) => {
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [x1, y1] = keys[i];
    const [x0, y0] = keys[i - 1];
    if (x <= x1) return y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
  }
  return keys[keys.length - 1][1];
};
/* The chapter is longer than the table above was laid out on: the
   chorten's building keeps its pace; the first light's ride takes most of
   twice as much scroll (rising beside it from under a metre away, the close
   shot opened out to the wide one too quickly), and the stretch between (the
   camera drawing back, the mandala, the river of light down to the
   foundation) half again as much. Maps the chapter's own
   progress onto the table's. */
const RETIME: [number, number][] = [[0, 0], [0.16, 0.1], [0.337, 0.3], [0.543, 0.54], [0.552, 0.56], [0.855, 0.758], [1, 1]];
// As along, but smooth through the keys (monotone cubic), so the pace eases
// from one stretch into the next instead of changing at a step.
const alongSmooth = (x: number, keys: [number, number][]) => {
  const n = keys.length;
  if (x <= keys[0][0]) return keys[0][1];
  if (x >= keys[n - 1][0]) return keys[n - 1][1];
  const slope = (i: number) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  const tangent = (i: number) => {
    if (i === 0) return slope(0);
    if (i === n - 1) return slope(n - 2);
    const a = slope(i - 1);
    const b = slope(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  let i = 0;
  while (x > keys[i + 1][0]) i++;
  const [x0, y0] = keys[i];
  const [x1, y1] = keys[i + 1];
  const h = x1 - x0;
  const t = (x - x0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tangent(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * tangent(i + 1);
};
const descendAt = (raise: number) => clamp((raise - DESCEND[0]) / (DESCEND[1] - DESCEND[0]));
/** The raising's own progress (0..1) where the beats table reaches `table` (RETIME inverted). */
const rawAt = (table: number) => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (alongSmooth(mid, RETIME) < table) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
};

/* Where the page comes to rest (step 2c; stage/settle.ts). Today's chapters
   until the new stage table (step 8): the beats below, from the same numbers
   that drive the story, and between two beats further apart than
   REST_GAP screens, resting places spaced evenly, so one gesture never
   carries the page more than about a screen and a quarter, and no settling
   glide is longer. A beat is a point, or a stretch [from, to] where the story
   stands still to be looked at (the one person, the mandala complete, the
   search, the end), anywhere in which the page may rest. */
const REST_GAP = 1.25;
type Beat = { id: string; at: [Chapter, number]; to?: [Chapter, number] };
const BEATS: Beat[] = [
  { id: "top", at: ["open", 0] },
  // The night's way down ends at the one person (night(), 0.6 of close).
  { id: "person", at: ["close", 0.6], to: ["raise", 0] },
  { id: "first-light", at: ["raise", rawAt(0.1)] },
  { id: "answer", at: ["raise", rawAt(0.26)] },
  { id: "gathered", at: ["raise", rawAt(0.4)] },
  // gather reaches 1 (GATHER) until the descent begins (DESCEND).
  { id: "mandala", at: ["raise", rawAt(0.54)], to: ["raise", rawAt(DESCEND[0])] },
  // The river of light reaches the foundation (toValley ends).
  { id: "foundation", at: ["raise", 0.84] },
  { id: "chorten", at: ["raise", 1] },
  { id: "noon", at: ["noon", 1] },
  { id: "lights", at: ["lights", 1] },
  // The search, while its words are fully shown.
  { id: "explore", at: ["explore", 0.1], to: ["explore", 0.92] },
  { id: "stone", at: ["many", 0.42] },
  // All 108 at the end, while its words are shown and after.
  { id: "end", at: ["many", 0.88], to: ["many", 1] },
];

/* A jump: the story moved more than this many screens in one frame (a link,
   the inscription's button, a refresh's restore, the scrollbar flung). The
   camera's follow cuts to its place then, rather than flying the story. A
   resize that keeps the reader's place is not a jump. */
const JUMP_SCREENS = 1.5;

export function createStageController(root: HTMLElement, recordId = "gr-record") {
  const els = Object.fromEntries(
    CHAPTERS.map((k) => [k, root.querySelector<HTMLElement>(`[data-ch="${k}"]`)!]),
  ) as Record<Chapter, HTMLElement>;
  // (Only the search's chapter has copy for now: the story's words are to
  // come. A chapter without any is passed over.)
  const copies = CHAPTERS.map((k) => els[k].querySelector<HTMLElement>(".gr-copy"));
  const recordEl = document.getElementById(recordId);

  /* The layout, as fractions of the story's length: each chapter's top and
     height, the screen's height (scr), where the names begin (record). Only
     `top` and `len` are pixels, kept to turn a scroll position into a place
     in the story and back; all of it is measured again whenever the window
     changes (sync), never kept from an earlier size. */
  const geo: Record<Chapter, { top: number; h: number }> = {} as never;
  let top = 0;
  let len = 1;
  let scr = 0;
  let record = Infinity;
  const measure = () => {
    top = root.offsetTop;
    len = Math.max(1, root.offsetHeight);
    scr = stableHeight() / len;
    for (const k of CHAPTERS) geo[k] = { top: els[k].offsetTop / len, h: els[k].offsetHeight / len };
    record = recordEl ? (recordEl.offsetTop - top) / len : Infinity;
  };
  /** The place in the story (a fraction of its length) at scroll position y, and back. */
  const placeAt = (y: number) => (y - top) / len;
  const yAtPlace = (f: number) => top + f * len;

  /* The reader's place, as of the last read, and the window it was read in.
     When the window changes, the page is put back at the same place. */
  let place = NaN;
  let over = 0; // (px past the story's end, when the place is past it)
  let size = "";
  const sync = () => {
    const now = `${window.innerWidth}x${window.innerHeight}x${stableHeight()}`;
    if (now === size) return;
    const first = !size;
    size = now;
    measure();
    if (first || !Number.isFinite(place)) return;
    // (Past the story's end, among the names, the place is kept in pixels
    // past its end: the names do not scale with the screen.)
    const y = place > 1 ? yAtPlace(1) + over : yAtPlace(place);
    if (Math.abs(y - window.scrollY) >= 1) {
      window.__lenis?.resize();
      cutPage(y);
    }
  };
  sync();

  /** The scroll position at chapter k's progress q (0..1). */
  const yAt = (k: Chapter, q: number) => yAtPlace(geo[k].top + q * Math.max(1 / len, geo[k].h - scr));

  /** The resting places, in scroll positions, and where the story ends
      (beyond it, among the names, the scroll is free). Measured when asked
      (as a gesture starts and ends), kept until the layout changes. */
  let map: (StageMap & { key: string }) | null = null;
  const stageMap = (): StageMap => {
    const vh = stableHeight();
    const key = `${window.innerWidth}x${vh}x${len}x${top}`;
    if (map?.key === key) return map;
    const zones: Zone[] = [];
    const gap = REST_GAP * vh;
    for (const b of BEATS) {
      const from = Math.round(yAt(...b.at));
      const to = b.to ? Math.round(yAt(...b.to)) : from;
      const last = zones[zones.length - 1];
      if (last) {
        const n = Math.ceil((from - last.to) / gap);
        for (let i = 1; i < n; i++) {
          const y = Math.round(last.to + ((from - last.to) * i) / n);
          zones.push({ id: `${last.id.split("~")[0]}~${i}`, from: y, to: y });
        }
      }
      zones.push({ id: b.id, from, to });
    }
    map = { key, zones, end: Math.round(yAt("many", 1)), vh };
    return map;
  };

  /** Each chapter's progress, 0..1 (raise retimed onto the beats table), as
      of the last read. */
  const p: Record<Chapter, number> = {} as never;
  let lastPlace = NaN;

  /* The night, down the valley and in among the people: one way, read
     straight from the scroll, from the page's top (so the opening moves
     too, and the way does not change course where Before dawn begins) to
     the close shot's settling. The scene paces it (nightAt). */
  const night = (f: number) => {
    const to = geo.close.top + 0.6 * Math.max(1 / len, geo.close.h - scr);
    return clamp(f / Math.max(1 / len, to));
  };

  /** How many screens from the reader's place to chapter k's start (or its end). */
  const ahead = (k: Chapter, end = false) => (geo[k].top + (end ? geo[k].h : 0) - place) / scr;

  /** The story at scroll position y: chapter progress, the copy's opacity
      (painted here), and the scene's state. Call sync() first in a frame,
      so a changed window is caught before the scroll is read. */
  const read = (y: number): StoryState => {
    const f = placeAt(y);
    const one = 1 / len;
    CHAPTERS.forEach((k, i) => {
      p[k] = clamp((f - geo[k].top) / Math.max(one, geo[k].h - scr));
      let o =
        i === 0
          ? 1 - clamp((p[k] - 0.55) / 0.3)
          : clamp(p[k] / 0.12) * (1 - clamp((p[k] - 0.86) / 0.12));
      if (k === "explore") o = clamp(p[k] / 0.1) * (1 - clamp((p[k] - 0.92) / 0.08));
      // Its words come once the camera has reached the person.
      if (k === "close") o = clamp((p[k] - 0.55) / 0.12) * (1 - clamp((p[k] - 0.88) / 0.1));
      // Once the camera is out over the site and the others stand: earlier,
      // the copy sits over the chorten of lights as the camera leaves it.
      if (k === "many") o = clamp((p[k] - 0.35) / 0.15) * (1 - clamp((p[k] - 0.86) / 0.12));
      copies[i]?.style.setProperty("--o", o.toFixed(3));
      if (copies[i]) copies[i]!.style.visibility = o < 0.01 ? "hidden" : "visible";
    });
    // (From here on, the raising by the beats table's own timing.)
    p.raise = alongSmooth(p.raise, RETIME);
    const cut = Math.abs(f - lastPlace) > scr * JUMP_SCREENS;
    lastPlace = place = f;
    over = f > 1 ? y - yAtPlace(1) : 0;
    return {
      // The raising, by the beats table above (GATHER).
      release: clamp(p.raise / 0.02),
      gather: along(p.raise, GATHER),
      descend: descendAt(p.raise),
      // The chorten complete: its breath, from the last light settling on
      // through the screen before "All 108" (read from the scroll, so that
      // screen moves too).
      breath: (() => {
        const from = geo.raise.top + 0.97 * Math.max(one, geo.raise.h - scr);
        return ease(clamp((f - from) / Math.max(one, geo.noon.top - from)));
      })(),
      // (in step with the first light, which lands at 0.375 of the descent)
      // (Arriving as the ribbon's head reaches the foundation, at 0.63 of the descent.)
      toValley: 1 - sine(clamp((p.raise - 0.7) / 0.14)),
      reveal: ease(p.lights),
      // ...and as the camera settles on the foundation the night gives way
      // to the page's maroon, before the lights set off.
      valley: clamp(1 - ease(clamp((p.raise - 0.8) / 0.08)) + ease(clamp(p.many / 0.22))),
      night: night(f),
      // The gatherings breathe with a slow pulse through the last line, waiting.
      pulse: (() => {
        const n = TIMELINE.length;
        const chant = (n - 1) / n;
        return clamp((p.timeline - chant) * n) * (1 - clamp(p.raise * 4));
      })(),
      // Round the chorten from the last lights settling, through noon and
      // the lights, read from the scroll across them (so the screens
      // between move too); begun as late as noon, the end of the raising
      // held still for screens.
      orbit: (() => {
        const from = geo.raise.top + 0.9 * Math.max(one, geo.raise.h - scr);
        return sine(clamp((f - from) / Math.max(one, geo.explore.top - from)));
      })(),
      /* The ending, one thing after another, not all at once: the night
         comes back over the valley (valley, above), the camera still; the
         stone rises through CHORTEN's lights and they go into it; then
         the camera pulls back as first light comes and the others rise.
         (Over a fifth of the chapter together, the stone rose white
         inside the maroon grade and the bloom burnt it out.) */
      stone: ease(clamp((p.many - 0.12) / 0.3)),
      settle: ease(clamp(p.many / 0.45)),
      many: ease(clamp((p.many - 0.38) / 0.5)),
      // Night throughout the raising; first light comes as the camera pulls back
      // to show all 108 standing.
      daylight: ease(clamp((p.many - 0.4) / 0.45)),
      fade: 1 - clamp((f + scr * 0.6 - record) / (scr * 0.6)),
      cut,
      ahead,
    };
  };

  return { p, sync, read, yAt, stageMap };
}
