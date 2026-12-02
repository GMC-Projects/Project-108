// Interface helpers (from Audit F). Production-safe: no __gr* hooks. Counts WebGL draws, keeps the
// page's GL context for context-loss tests, and logs rAF frame gaps.
import { chromium, webkit, firefox, devices } from "playwright";

export const GPU_ARGS = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];

export const VIEWPORTS = {
  "phone-portrait": { ...devices["iPhone 15"] },
  "phone-landscape": { ...devices["iPhone 15 landscape"] },
  tablet: { ...devices["iPad (gen 7)"] },
  laptop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  ultrawide: { viewport: { width: 2560, height: 1080 }, deviceScaleFactor: 1 },
};
for (const v of Object.values(VIEWPORTS)) delete v.defaultBrowserType;

export async function launch(kind = "chromium", extra = []) {
  const bt = { chromium, webkit, firefox }[kind];
  return bt.launch(kind === "chromium" ? { args: [...GPU_ARGS, ...extra] } : {});
}

export const INIT = () => {
  const st = { draws: 0, firstDrawAt: -1, gaps: [], gl: null, lost: 0, restored: 0, last: 0 };
  window.__f = st;
  const wrap = (P) => {
    if (!P) return;
    for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
      const f = P[k];
      if (!f) continue;
      P[k] = function (...a) {
        st.draws++;
        if (st.firstDrawAt < 0) st.firstDrawAt = performance.now();
        return f.apply(this, a);
      };
    }
  };
  wrap(window.WebGL2RenderingContext?.prototype);
  wrap(window.WebGLRenderingContext?.prototype);
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    const c = gc.call(this, t, o);
    if (c && /webgl/.test(t) && this.classList?.contains("gr-stage")) {
      st.gl = c;
      this.addEventListener("webglcontextlost", () => st.lost++);
      this.addEventListener("webglcontextrestored", () => st.restored++);
    }
    return c;
  };
  const raf = window.requestAnimationFrame.bind(window);
  const tick = (t) => {
    if (st.last) st.gaps.push([Math.round(t), Math.round(t - st.last)]);
    st.last = t;
    if (st.gaps.length > 20000) st.gaps.splice(0, 10000);
    raf(tick);
  };
  raf(tick);
};

export async function open(browser, ctxOpts, url, { console: logs = [] } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`[${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.addInitScript(INIT);
  await page.goto(url, { waitUntil: "load", timeout: 120000 });
  return { ctx, page };
}

/** Waits until the scene has drawn for a while (the first frame plus settle). */
export async function ready(page, settle = 2500, timeout = 90000) {
  await page.waitForFunction(() => window.__f && window.__f.draws > 50, null, { timeout });
  await page.waitForTimeout(settle);
}

export const yAt = (page, ch, p) =>
  page.evaluate(([ch, p]) => {
    const c = document.querySelector(`[data-ch="${ch}"]`);
    return Math.round(c.offsetTop + (c.offsetHeight - innerHeight) * p);
  }, [ch, p]);

export async function goTo(page, ch, p, wait = 3500) {
  const y = await yAt(page, ch, p);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
  await page.waitForTimeout(wait);
  return y;
}

/** Which chapter and progress a scroll position reads as (as GratitudeStory's read()). */
export const where = (page) =>
  page.evaluate(() => {
    const y = scrollY, vh = innerHeight;
    for (const el of document.querySelectorAll("[data-ch]")) {
      const top = el.offsetTop, h = el.offsetHeight;
      if (y < top + h - vh || el === [...document.querySelectorAll("[data-ch]")].at(-1))
        return { ch: el.dataset.ch, p: +Math.max(0, Math.min(1, (y - top) / Math.max(1, h - vh))).toFixed(3), y, vh, vw: innerWidth };
    }
  });

export const rect = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), right: Math.round(r.right), vis: cs.visibility, op: cs.opacity };
  }, sel);
