/* The quality governor. Moved verbatim from chortenScene.ts. resize() is the scene's,
   called on each step; camera is read to tell one shot from another. */
import * as THREE from "three";

export function createQuality(camera: THREE.Camera, resize: () => void) {
  /* QUALITY: the page keeps itself smooth on whatever device opens it, as
     108.bt's does. After a few seconds' settling it averages real frames,
     ninety at a time: past 21 ms (under about 48 a second) it draws at 0.85
     of the pixels, down to 0.6 of them (and never under the screen's own:
     sharpness, above); under 17.5 ms for two such spells running it steps
     back up. A step it fell back from is not tried again for a minute, so it
     never see-saws, unless the camera has gone on to another shot (FORGET
     units off): the page's chapters differ in cost twofold, and a heavy
     one's step down was held through the light ones after it. Pixels are what the finish costs by: fewer of them is
     the one change that helps on every device and leaves the picture whole.
     The lens's blur is off at the lowest. */
  let quality = 1;
  let lastNow = 0;
  let startAt = -1;
  let changedAt = -Infinity;
  let fellAt = -Infinity;
  let failedAt = Infinity; // the share it last fell back from
  const failedFrom = new THREE.Vector3(); // and where the camera was
  const FORGET = 8;
  let sum = 0;
  let count = 0;
  let good = 0;
  const setQuality = (q: number) => {
    quality = Math.max(0.6, Math.min(1, q));
    resize();
    if (process.env.NODE_ENV !== "production") (window as unknown as { __grQuality?: number }).__grQuality = quality;
  };
  const watchFrames = () => {
    const now = performance.now();
    const dt = now - lastNow;
    lastNow = now;
    // (Not across a pause: a hidden tab, a stall loading, the first frame.)
    if (dt <= 0 || dt > 250 || document.hidden) return;
    if (startAt < 0) startAt = now;
    if (now - startAt < 3000 || now - changedAt < 4000) {
      sum = count = 0;
      return;
    }
    sum += Math.min(dt, 50);
    if (++count < 90) return;
    const avg = sum / count;
    sum = count = 0;
    if (avg > 21) {
      good = 0;
      fellAt = now;
      if (quality <= 0.6 + 1e-6) return;
      failedAt = quality;
      failedFrom.copy(camera.position);
      setQuality(quality * 0.85);
      changedAt = now;
      return;
    }
    if (avg >= 17.5) {
      good = 0;
      return;
    }
    if (quality >= 1 - 1e-6 || ++good < 2) return;
    const next = Math.min(1, quality / 0.85);
    if (next >= failedAt - 1e-6) {
      if (now - fellAt < 60000 && camera.position.distanceTo(failedFrom) < FORGET) return;
      failedAt = Infinity;
    }
    good = 0;
    setQuality(next);
    changedAt = now;
  };
  return {
    get quality() {
      return quality;
    },
    get lastNow() {
      return lastNow;
    },
    set lastNow(v: number) {
      lastNow = v;
    },
    setQuality,
    watchFrames,
  };
}
