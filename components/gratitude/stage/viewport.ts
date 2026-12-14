/* The screen's height for the story's scroll maths: 100svh, not the window's.
   As 108bt-web's _scene/viewport.js (stableHeight), which this copies.

   A phone's browser bars slide away and back as the page scrolls, and
   window.innerHeight grows and shrinks with them (Safari's by some 80 px).
   Chapter progress worked out from it moved with the bars, mid-scroll. The
   chapters are sized in svh (gratitude.css), which the bars leave alone, and
   this measures the same unit, so neither the page's height nor the story's
   place moves when the bars do.

   Where nothing slides (a desktop, a tablet's fixed bars) 100svh is the
   window's height, so nothing changes there. Measured once, and again only
   when the window's size has changed, so reading it costs no layout. (Keyed
   to the size, not cleared by a resize listener: a listener added before
   this one, such as the scene's, would read the old height.)

   largeHeight() is the same for 100lvh, the screen with the bars slid away:
   the canvas's height, as 108bt's canvas is 100lvh (canvasFits, below). */

const probes: Record<string, HTMLDivElement> = {};
const heights: Record<string, number> = {};
const sizes: Record<string, string> = {};

function measure(unit: "svh" | "lvh"): number {
  const size = `${window.innerWidth}x${window.innerHeight}`;
  if (heights[unit] && sizes[unit] === size) return heights[unit];
  sizes[unit] = size;
  let probe = probes[unit];
  if (!probe) {
    probe = probes[unit] = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "1px",
      height: `100${unit}`,
      visibility: "hidden",
      pointerEvents: "none",
    });
    document.body.appendChild(probe);
  }
  heights[unit] = probe.offsetHeight || window.innerHeight;
  return heights[unit];
}

/** The small viewport's height in CSS px: the screen with the browser's bars shown. */
export function stableHeight(): number {
  return measure("svh");
}

/** The large viewport's height in CSS px: the screen with the browser's bars slid away. */
export function largeHeight(): number {
  return measure("lvh");
}

/* Whether the canvas, as last sized (w × h CSS px), still fits the window.
   Resizing the renderer clears the canvas and rebuilds the finish's render
   targets: a hitch, and a phone's bars sliding would do it every frame of
   the slide. 108bt keeps its canvas at 100lvh, which the bars leave alone;
   here the canvas is sized from script (so a height change that is not a
   resize leaves the picture unstretched), and this says when to leave it.

   It fits while the width is the same and the window is no taller than the
   canvas (the picture may run on under a bar, never short of the screen's
   edge) and shorter by no more than a bar can explain: the gap between the
   large and small viewports, at least BAR px (emulators and some browsers
   report no gap). On a screen with a mouse nothing slides, so any change is
   a resize there. */
const BAR = 120;
const touch = () => matchMedia("(hover: none) and (pointer: coarse)").matches;
export function canvasFits(w: number, h: number): boolean {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw !== w || vh > h) return false;
  if (vh === h) return true;
  return touch() && h - vh <= Math.max(BAR, largeHeight() - stableHeight());
}
