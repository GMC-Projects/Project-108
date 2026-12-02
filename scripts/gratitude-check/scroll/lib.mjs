// Scroll helpers (from Audit B): a camera sampler injected into the page, and
// apparent-speed maths (the night rail's measure, chortenScene.ts nightPace):
//   speed = |dP| / min(dist, 3h) + view turn, in degrees per second,
// dist = distance along the view to the ground, h = eye height over ground.
import { groundAt } from "../../../components/gratitude/valley/site.ts";

// Injected with addInitScript. Every animation frame, once the dev hook
// __grScene exists, records time, scrollY and the camera's eye and forward.
export const SAMPLER = () => {
  const log = [];
  window.__bLog = log;
  window.__bInputs = [];
  for (const k of ["wheel", "keydown", "touchmove", "pointerdown"]) {
    addEventListener(k, (e) => window.__bInputs.push({ t: performance.now(), k, d: e.deltaY ?? 0 }), { capture: true, passive: true });
  }
  const tick = (t) => {
    const s = window.__grScene;
    if (s && window.__bOn !== false) {
      const c = s.camera;
      const e = c.matrixWorld.elements;
      // forward = -Z column of the world matrix
      log.push([+t.toFixed(1), Math.round(scrollY * 10) / 10, +e[12].toFixed(4), +e[13].toFixed(4), +e[14].toFixed(4), +(-e[8]).toFixed(5), +(-e[9]).toFixed(5), +(-e[10]).toFixed(5)]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b) || 1))));

// Distance along the view ray to the ground (Infinity if it never meets it).
function groundDist(p, f) {
  let t = 0.05;
  for (let i = 0; i < 400 && t < 3000; i++) {
    const x = p[0] + f[0] * t, y = p[1] + f[1] * t, z = p[2] + f[2] * t;
    if (y < groundAt(x, z)) return t;
    t *= 1.04;
    t += 0.02;
  }
  return Infinity;
}

// rows: [t, scrollY, ex, ey, ez, fx, fy, fz] -> per-frame motion.
export function motion(rows) {
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const [t0, , ...a] = rows[i - 1];
    const [t1, y1, ...b] = rows[i];
    const dt = (t1 - t0) / 1000;
    if (dt <= 0) continue;
    const p0 = a.slice(0, 3), p1 = b.slice(0, 3), f0 = a.slice(3), f1 = b.slice(3);
    const h = Math.max(0.3, p1[1] - groundAt(p1[0], p1[2]));
    const d = Math.min(groundDist(p1, f1), 3 * h);
    const move = len(sub(p1, p0)) / d; // rad
    const turn = angle(f0, f1); // rad
    const deg = ((move + turn) * 180) / Math.PI;
    out.push({ t: t1, y: y1, dt, h, d, move: (move * 180) / Math.PI, turn: (turn * 180) / Math.PI, deg, speed: deg / dt, vel: sub(p1, p0) });
  }
  return out;
}

export { angle, len, sub };
