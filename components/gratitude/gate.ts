/* What runs the loader (Loader.tsx has its markup, gratitude.css its look): the gold line,
   the cap and the watchdog, the poster, the page held still behind it, and the hand-off to
   the scene. After 108bt-web's opening (its _scene/index.js), less the scan and the sound.

   It is written into the page's first HTML as it stands (Loader.tsx: gate.toString()) and
   runs as that is read, before any of the page's own code, so the cap and the watchdog hold
   even if that code never comes. So: nothing from outside the function may be used in it, no
   imports and no async/await. On a visit from inside the site (Home, then Back) the browser
   does not run a script React adds, and Loader.tsx calls it instead.

   What it is told by the page (GratitudeStory.tsx), as events on the window:
     gr:opening   the first scene frame is drawn and the scene warmed: it can be seen
     gr:without   there will be no scene (no WebGL, or its files failed) */

/** A file the first scene frame waits for (core/assets.ts), under public/gratitude, and its
    size on disk. `on`: only a phone's, or only a desktop's. */
export type CriticalFile = { file: string; bytes: number; on?: "phone" | "desktop" };

/** `from`: when this visit to the page began, on performance.now()'s clock. */
export function gate(critical: CriticalFile[], from: number): () => void {
  const CAP_MS = 10000; // the longest the loader holds the page, while files are still coming
  const WATCHDOG_MS = 12000; // ...and the longest with nothing at all happening
  const POSTER_MS = 5000; // when a slow visit asks for the poster, to have it by the cap
  const FADE_MS = 1200; // gratitude.css, .gr-loader.is-leaving and .gr-poster.is-leaving
  const SEEN = "p108_gratitude_seen";

  const one = (s: string) => document.querySelector<HTMLElement>(s);
  const loader = one(".gr-loader");
  const behind = one(".gr-behind");
  if (!loader || !behind) return () => {};
  const status = one(".gr-status");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dir = (location.pathname.startsWith("/108") ? "/108" : "") + "/gratitude/";
  // (As core/renderer.ts has it.)
  const phone = Math.min(innerWidth, innerHeight) < 700;
  const files = critical.filter((f) => !f.on || f.on === (phone ? "phone" : "desktop"));
  const total = files.reduce((a, f) => a + f.bytes, 0);

  const timers: ReturnType<typeof setTimeout>[] = [];
  const after = (ms: number, f: () => void) => {
    const t = setTimeout(f, Math.max(0, ms));
    timers.push(t);
    return t;
  };
  const say = (words: string) => {
    if (status) status.textContent = words;
  };

  /* The page behind: inert, so nothing in it takes focus or is read out, and still. The
     scrollbar is taken away in gratitude.css; the wheel, a finger and the scroll keys are
     stopped here, before the page's own listeners (stage/settle.ts and Lenis move the page
     themselves). Zooming is left alone. */
  behind.inert = true;
  // (The cookie notice, which React adds beside the page once it runs: under the loader too.)
  const hush = (on: boolean) =>
    document.querySelectorAll<HTMLElement>(".cookie-banner").forEach((n) => (n.inert = on));
  const notice = new MutationObserver(() => hush(true));
  notice.observe(document.body, { childList: true });
  hush(true);
  loader.classList.add("is-held");
  const KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];
  const hold = (e: Event) => {
    const k = e as KeyboardEvent;
    if (k.ctrlKey || k.metaKey || k.altKey) return;
    if (e.type === "keydown" && KEYS.indexOf(k.key) < 0) return;
    if (e.type === "touchmove" && (e as TouchEvent).touches.length > 1) return;
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  };
  const HELD = ["wheel", "touchmove", "keydown"];
  for (const t of HELD) addEventListener(t, hold, { capture: true, passive: false });
  const letGo = () => {
    for (const t of HELD) removeEventListener(t, hold, { capture: true });
    loader.classList.remove("is-held");
    behind.inert = false;
    notice.disconnect();
    hush(false);
  };

  /* The line. It only ever goes forward. Each step is a CSS transition, which the browser
     runs off the main thread, so it goes on moving while the scene is being built (two and a
     half seconds of a slow phone with nothing else able to). */
  const parts = loader.querySelectorAll<HTMLElement>("[data-line]");
  let at = 0;
  const line = (to: number, ms: number) => {
    if (to <= at) return;
    at = to;
    parts.forEach((el) => {
      void getComputedStyle(el).transform; // (from where it is now)
      el.style.transition = `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.transform = el.dataset.line === "fill" ? `scaleX(${to})` : `translateX(${to * 100}%)`;
    });
  };

  /* The critical files, as the browser's own record of what it fetched says each is in: the
     loaders are not asked, and what streams in later is not in the list. The share of their
     bytes takes the line from 6% to 90%; the scene being built from them, on toward 97%; and
     only the hand-off itself, to the end. */
  let opened = false;
  let looking = false; // (at what is cached, below: those reads are not the page's own)
  let since = from;
  const came = new Map<string, number>();
  const allIn = () => files.every((f) => (came.get(f.file) ?? -1) >= since);
  const count = () => {
    if (looking || opened) return;
    let got = 0;
    for (const f of files) if ((came.get(f.file) ?? -1) >= since) got += f.bytes;
    if (got) line(0.06 + (0.84 * got) / total, 1400);
    if (allIn()) line(0.97, 6000);
  };
  let dog = after(WATCHDOG_MS, () => toPoster());
  const seen = new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      const f = files.find((x) => e.name.endsWith(dir + x.file));
      if (!f || e.startTime < from) continue;
      came.set(f.file, e.startTime);
      clearTimeout(dog);
      dog = after(WATCHDOG_MS, () => toPoster());
    }
    count();
  });
  seen.observe({ type: "resource", buffered: true });

  /* A return visit. This browser has opened the scene before (SEEN), and every critical file
     is in its cache, asked of the cache alone ("only-if-cached" never goes to the network):
     then no words and no line, only the ground until the first frame is drawn. If the cache
     has been cleared, or one file is gone from it, the words and line come in after all, some
     hundredths of a second late. Someone never here before is not asked about, and one file is
     asked for before the rest: a file missing is an error in the console. */
  const anew = () => {
    loader.classList.remove("is-again");
    line(0.06, 4000);
  };
  let been = false;
  try {
    been = !!localStorage.getItem(SEEN);
  } catch {}
  if (been) {
    loader.classList.add("is-again");
    looking = true;
    const kept = (f: CriticalFile) =>
      fetch(dir + f.file, { cache: "only-if-cached", mode: "same-origin" }).then((r) => {
        void r.body?.cancel(); // (that it is there is all that is asked)
        if (!r.ok) throw 0;
      });
    const looked = (all: boolean) => {
      looking = false;
      since = performance.now();
      if (opened) return;
      if (!all) anew();
      count();
    };
    kept(files[0])
      .then(() => Promise.all(files.slice(1).map(kept)))
      .then(
        () => looked(true),
        () => looked(false),
      );
  } else anew();

  /* The poster: a still of the opening (scripts/gratitude-check/load/poster.mjs), laid over
     the canvas and under the page's words. Asked for only by a visit already slow. */
  let poster: Promise<void> | null = null;
  const fetchPoster = () =>
    (poster ??= new Promise((go) => {
      const img = new Image();
      img.alt = "";
      img.fetchPriority = "high"; // (it is small, and would wait behind everything else)
      img.onload = img.onerror = () => go();
      img.src = `${dir}poster-${innerWidth < innerHeight ? "phone" : "desktop"}.webp`;
      one(".gr-poster")?.replaceChildren(img);
    }));
  after(from + POSTER_MS - performance.now(), () => {
    if (!opened) void fetchPoster();
  });

  const fadeOut = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.add("is-leaving");
    after(FADE_MS + 50, () => (el.hidden = true));
  };
  /** The page is the visitor's: the loader fades from over it. */
  const open = (words: string) => {
    if (opened) return;
    opened = true;
    clearTimeout(dog);
    seen.disconnect();
    letGo();
    say(words);
    // Focus to the page's start, so the next Tab is its first link. (Not if it is in use.)
    const main = behind.closest<HTMLElement>("main");
    if (main && (!document.activeElement || document.activeElement === document.body)) {
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
    fadeOut(loader);
  };
  function toPoster() {
    if (opened) return;
    // (Two seconds for it at most: without it, the stage's own dark ground.)
    void Promise.race([fetchPoster(), new Promise((go) => after(2000, () => go(0)))]).then(() => {
      if (opened) return;
      one(".gr-poster")?.classList.add("is-on");
      open("The page is ready.");
    });
  }
  /* The cap. With the critical files in and only the scene still to be built, it is a moment
     away, and is waited for; if it never comes, the watchdog has it. */
  after(from + CAP_MS - performance.now(), () => {
    if (!allIn()) toPoster();
  });

  const onOpening = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
    // (The poster up, at the cap: it gives way to the scene, wherever the reader is by now.)
    if (opened) return fadeOut(one(".gr-poster.is-on"));
    const shown = !still && !loader.classList.contains("is-again");
    line(1, 300);
    after(shown ? 250 : 0, () => open("The night is ready."));
  };
  addEventListener("gr:opening", onOpening);
  addEventListener("gr:without", toPoster);

  // (Placeholder words, as the visible line's. Set a moment in: what a status line holds from
  // the start is not read out.)
  after(300, () => {
    if (!opened) say("Preparing the night.");
  });

  return () => {
    opened = true;
    timers.forEach(clearTimeout);
    seen.disconnect();
    letGo();
    removeEventListener("gr:opening", onOpening);
    removeEventListener("gr:without", toPoster);
  };
}
