// The quality controller (components/gratitude/core/quality.ts) on made-up frames: no browser.
//  - the rules it must keep (as 108bt-web's checks/quality.check.ts tests them);
//  - with --ref <108bt-web's _scene/quality.js>, the same random frames through both controllers:
//    the quality after every frame must be the same.
//   node --experimental-strip-types scripts/gratitude-check/frame/governor.mjs [--ref PATH]
import { pathToFileURL } from "node:url";
import { parseArgs } from "../lib.mjs";
import { ADAPT, createQuality } from "../../../components/gratitude/core/quality.ts";

const { opts } = parseArgs();
let bad = 0;
const expect = (what, got, want) => {
  const ok = got === want;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${got}${ok ? "" : `, wanted ${want}`}`);
};
const round = (v) => Math.round(v * 1000) / 1000;
/** Frames of `ms` each for `secs` seconds. */
const run = (q, t, ms, secs) => { for (const end = t + secs * 1000; t < end; ) { t += ms; q.sample(ms, t); } return t; };

{
  const q = createQuality({ ...ADAPT, min: 0.8 });
  let t = run(q, 0, 40, 2.9);
  expect("nothing judged in the first 3 s", q.quality, 1);
  t = run(q, t, 40, 4);
  expect("a slow stretch steps down once", round(q.quality), 0.85);
  t = run(q, t, 40, 30);
  expect("no lower than min (a desktop's 0.8 of 1.25, 1 device pixel)", round(q.quality), 0.8);
  t = run(q, t, 16, 40);
  expect("quick again, but not back to a size it failed at within the minute", round(q.quality), 0.8);
  run(q, t, 16, 60);
  expect("a minute after its last failure it may go back", q.quality, 1);
}
{
  const q = createQuality(ADAPT);
  let t = run(q, 0, 18, 60);
  expect("18 ms (between the thresholds) changes nothing", q.quality, 1);
  for (let i = 0; i < 4000; i++) { t += i % 2 ? 11 : 22; q.sample(i % 2 ? 11 : 22, t); }
  expect("11 and 22 ms by turns (90 Hz) changes nothing", q.quality, 1);
  for (let i = 0; i < 400; i++) { t += 300; q.sample(300, t); }
  expect("gaps over 250 ms are not frames", q.quality, 1);
}
{
  const q = createQuality({ ...ADAPT, fixed: 0.7 });
  run(q, 0, 45, 60);
  expect("a pinned quality never moves", q.quality, 0.7);
}
if (opts.ref) {
  const ref = await import(pathToFileURL(opts.ref).href);
  let s = 12345, frames = 0, steps = 0, off = 0;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) {
    const cfg = { ...ADAPT, min: k % 2 ? 0.6 : 0.8 };
    const a = createQuality(cfg), b = ref.createQuality(cfg);
    let t = 0;
    for (let seg = 0; seg < 30; seg++) {
      const base = 8 + rnd() * 30;
      for (let i = 0; i < 300; i++) {
        const gap = rnd() < 0.002 ? 400 : base * (0.7 + 0.6 * rnd());
        t += gap; frames++;
        const x = a.sample(gap, t), y = b.sample(gap, t);
        if (x) steps++;
        if (x !== y || a.quality !== b.quality) off++;
      }
    }
  }
  expect(`as 108bt-web's on ${frames} random frames (${steps} steps), frames that differ`, off, 0);
}
process.exit(bad ? 1 : 0);
