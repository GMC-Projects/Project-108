/* How finely the scene is drawn, from how its frames keep time: 108bt-web's controller
   (_scene/quality.js), typed, its logic unchanged. Pure, no DOM.

   Every `window` drawn frames are one verdict on their mean. Over `downMs` and the canvas is
   drawn one `step` coarser; under `upMs` for `goodWindows` verdicts in a row, one step finer,
   but not back to a size it failed at until `forgiveMs` after its last failure, so it never
   see-saws. Nothing is judged in the first `warmupMs` (shaders compiling, models arriving), nor
   for `cooldownMs` after a change. A frame counts for at most 50 ms, and a gap over 250 ms is
   not a frame (a hidden tab, a stall). A mean, not a median: a 90 Hz screen's frames alternate
   11 and 22 ms. A fixed quality (`?quality=0.7`) is never changed. */

/** 108bt-web's numbers (_scene/config.js, quality.adapt). Its `min` also has a limit of ours: chortenScene.ts. */
export const ADAPT = { min: 0.6, max: 1, step: 0.85, downMs: 21, upMs: 17.5, window: 90, goodWindows: 3, warmupMs: 3000, cooldownMs: 4000, forgiveMs: 60000 };

export function createQuality({ min, max, step, downMs, upMs, window, goodWindows, warmupMs, cooldownMs, forgiveMs, fixed = null }: typeof ADAPT & { fixed?: number | null }) {
  let quality = fixed ?? max;
  let failedAt = Infinity;
  let failedWhen = -Infinity;
  let sum = 0;
  let count = 0;
  let good = 0;
  let startedAt = -1;
  let changedAt = -Infinity;
  const restart = () => {
    sum = 0;
    count = 0;
  };
  return {
    get quality() {
      return quality;
    },
    /** One drawn frame, `gap` ms after the last, at time `now`. True when the quality changed. */
    sample(gap: number, now: number): boolean {
      if (fixed !== null || gap > 250) return false;
      if (startedAt < 0) startedAt = now;
      if (now - startedAt < warmupMs || now - changedAt < cooldownMs) {
        restart();
        return false;
      }
      sum += Math.min(gap, 50);
      if (++count < window) return false;
      const mean = sum / count;
      restart();
      if (mean > downMs) {
        good = 0;
        // Still too slow at the coarsest: the failure is fresh again, so recovery waits the longer.
        if (quality <= min + 1e-6) {
          failedWhen = now;
          return false;
        }
        failedAt = quality;
        failedWhen = now;
        quality = Math.max(min, quality * step);
        changedAt = now;
        return true;
      }
      if (mean >= upMs) {
        good = 0;
        return false;
      }
      if (quality >= max - 1e-6 || ++good < goodWindows) return false;
      const finer = Math.min(max, quality / step);
      if (finer >= failedAt - 1e-6 && now - failedWhen < forgiveMs) return false;
      if (finer >= failedAt - 1e-6) failedAt = Infinity;
      quality = finer;
      good = 0;
      changedAt = now;
      return true;
    },
  };
}
