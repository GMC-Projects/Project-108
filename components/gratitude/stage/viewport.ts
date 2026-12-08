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
   after a resize, so reading it costs no layout. */

let probe: HTMLDivElement | null = null;
let height = 0;

/** The small viewport's height in CSS px: the screen with the browser's bars shown. */
export function stableHeight(): number {
  if (height) return height;
  if (!probe) {
    probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "1px",
      height: "100svh",
      visibility: "hidden",
      pointerEvents: "none",
    });
    document.body.appendChild(probe);
    addEventListener("resize", () => (height = 0), { passive: true });
  }
  height = probe.offsetHeight || window.innerHeight;
  return height;
}
