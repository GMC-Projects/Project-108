// Shared by every check in scripts/gratitude-check/: arguments, where output goes,
// the GPU flags and Audit A's 12 points.
//
// Every check needs --url (no port is ever assumed). Output goes to --out, or by
// default to docs/gratitude-audit/runs/<date>-<label>/ (git ignores that folder).
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const GPU = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Audit A's 12 points, chapter and progress through it.
export const POINTS = [
  ["open", 0.5], ["timeline", 0.5], ["close", 0.5],
  ["raise", 0.1], ["raise", 0.5], ["raise", 0.8], ["raise", 0.95],
  ["noon", 0.5], ["lights", 0.5], ["explore", 0.5], ["many", 0.5], ["many", 1],
];

// Flags that take no value.
const SWITCHES = new Set(["allow-battery"]);

/** --key value pairs into opts (--allow-battery alone is a switch); anything else into rest (in order). */
export function parseArgs(argv = process.argv.slice(2)) {
  const opts = {}, rest = [];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].slice(2);
    if (argv[i].startsWith("--") && SWITCHES.has(k)) opts[k] = argv[i + 1] === "1" ? argv[++i] : "1";
    else if (argv[i].startsWith("--")) opts[k] = argv[++i];
    else rest.push(argv[i]);
  }
  return { opts, rest };
}

/** The page's URL, or stop with a message. */
export function needUrl(opts) {
  if (!opts.url) {
    console.error("Pass --url, e.g. --url http://localhost:3006/gratitude (dev) or http://localhost:3005/gratitude (production).");
    process.exit(2);
  }
  return opts.url;
}

/** The output folder: --out, or docs/gratitude-audit/runs/<YYYY-MM-DD>-<--label or label>/. Made if missing. */
export function outDir(opts, label) {
  const day = new Date().toISOString().slice(0, 10);
  const dir = opts.out ? resolve(opts.out) : join(ROOT, "docs/gratitude-audit/runs", `${day}-${opts.label ?? label}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Timing checks only: stop unless the Mac is on mains power with Low Power Mode off, since a
 * throttled Mac gives frame and load times that compare with nothing (see REFERENCE.md).
 * --allow-battery 1 runs anyway and records it. Reads `pmset -g batt` and `pmset -g`; macOS
 * names the setting `lowpowermode` on some Macs and `powermode` (1 = low power) on others.
 * Returns what it found, for the output JSON.
 */
export function needMainsPower(opts) {
  if (process.platform !== "darwin") return { checked: false };
  let batt = "", settings = "";
  try {
    batt = execFileSync("pmset", ["-g", "batt"], { encoding: "utf8" });
    settings = execFileSync("pmset", ["-g"], { encoding: "utf8" });
  } catch {
    return { checked: false };
  }
  const onBattery = /Battery Power/.test(batt);
  const lowPower = /^\s*(lowpowermode|powermode)\s+1\b/m.test(settings);
  const power = { checked: true, onBattery, lowPower, allowed: !!opts["allow-battery"] };
  if ((onBattery || lowPower) && !opts["allow-battery"]) {
    const why = [onBattery && "on battery", lowPower && "in Low Power Mode"].filter(Boolean).join(" and ");
    console.error(`Refusing to run: the Mac is ${why}, so timings would not be comparable.`);
    console.error("Plug in and turn Low Power Mode off (System Settings > Battery), or pass --allow-battery 1 to run anyway.");
    process.exit(3);
  }
  if (onBattery || lowPower) console.warn("Warning: running on battery or in Low Power Mode (--allow-battery); timings are not comparable.");
  return power;
}

/** For the checks that hold the page's clock (stills/fixed, memory/loss): the loader (step 5b)
    goes on a timer, which never comes, so it is taken off the picture. Nothing under it changes. */
export const noLoader = (page) => page.addStyleTag({ content: ".gr-loader,.gr-poster{display:none!important}" });

/** "open:0.5,raise:0.1" into [["open", 0.5], ["raise", 0.1]]; POINTS when empty. */
export const pointList = (s) => (s ? s.split(",").map((x) => { const [c, p] = x.split(":"); return [c, +p]; }) : POINTS);

/** A file-name-safe version of a device name ("iPhone 15" -> "iphone-15"). */
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The waves' own marks (components/gratitude/core/stream.ts, step 5a-2), in ms:
    { ground: { start, files, in, list }, …, all, without: [] }. Empty before 5a-2. */
export const waveMarks = (page) =>
  page.evaluate(() => {
    const r = {};
    for (const m of performance.getEntriesByType("mark")) {
      const [gr, id, what] = m.name.split(":");
      if (gr !== "gr") continue;
      if (id === "in") r.all = Math.round(m.startTime);
      else if (what === "without") (r.without ??= []).push(id);
      else {
        (r[id] ??= {})[what] = Math.round(m.startTime);
        if (m.detail) r[id].list = m.detail;
      }
    }
    return r;
  });

/** Waits till everything streamed has arrived and faded in (a page from before 5a-2 has it
    all from its first frame, and marks nothing: then it returns at once). */
export async function arrived(page, timeout = 120000) {
  await page.waitForTimeout(500);
  if (!Object.keys(await waveMarks(page)).length) return false;
  await page.waitForFunction(() => performance.getEntriesByName("gr:in").length > 0, null, { timeout, polling: 250 });
  await page.waitForTimeout(900);
  return true;
}
