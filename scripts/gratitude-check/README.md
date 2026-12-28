# /gratitude check kit

The measuring scripts from Audits A–F (`docs/gratitude-audit/`), kept for the rebuild in 07-synthesis.md §4. Each build step is checked with these before and after, at the same points.

**Rules.** Own servers only: dev on **3006** (the `__gr*` hooks exist only in dev), production on **3005** (for timings). Ports 3000–3002 belong to other projects. Every script needs `--url`; none assumes a port. Output goes to `--out DIR`, or by default to `docs/gratitude-audit/runs/<date>-<label>/`, which git ignores (`--label` changes the folder name). Stop every server you start. Run one browser check at a time: they share the GPU.

```bash
pnpm dev -p 3006                                        # dev, for stills, scroll and lights
BASE_PATH= pnpm build && BASE_PATH= pnpm start -p 3005  # production, for frame, parts, memory, load, interface
```

**Since step 5a-2 the scene streams in after its first frame.** `stills/fixed`, `memory/loss` and `load/critical` bring every part in at once first (`window.__grAll`, dev only; `stills/fixed --all 0` leaves them out). `frame/measure`, `memory/memory` and `load/rewarm` wait for the page's own mark that all is in (`gr:in`; `arrived()` in `lib.mjs`). A new script that needs the whole scene should do one or the other. `load/load` does not wait: its walk is meant to meet the waves.

**Since step 5b a loader covers the page until the scene can be seen** (`components/gratitude/Loader.tsx`, `gate.ts`): about 0.3 s after the first scene frame on a desktop, 0.9 s on a throttled phone, and then a 1.2 s fade. While it is up the page is inert and does not scroll by wheel, finger or key (a script's `scrollTo` still works). A new script that clicks, types, tabs or takes a picture early should wait for `document.querySelector(".gr-loader").hidden`. The checks that hold the page's clock never reach the hand-off, which is on a timer: they take the loader off with `noLoader(page)` (`lib.mjs`), as `stills/fixed` and `memory/loss` do.

**Timings need mains power.** The timing checks (`frame/measure`, `parts/parts`, `load/load`, `load/strip`) refuse to run when the Mac is on battery or in Low Power Mode (read from `pmset -g batt` and `pmset -g`, where the setting is `lowpowermode` or `powermode`), because a throttled Mac gives numbers that compare with nothing. `--allow-battery` runs anyway, prints a warning and records it in the output JSON (`power`). Also let background work settle first: after plugging in, macOS's Photos analysis (`mediaanalysisd`) can load the machine for several minutes.

Scripts that import the page's own `.ts` (scroll, lights/paths, lights/dots) need `node --experimental-strip-types` on Node 22. Python scripts need numpy and Pillow; run them with `python3 -I`.

`[dev]` needs the dev server; `[prod]` should be run on production; `[file]` works on a saved JSON or image.

**Pin the quality.** Since step 4b `?quality=1` on the page's address holds the sharpness at its top (a share, 0 to 1, of 1.25 on a desktop, 2 on a phone), so two runs draw the same: `--url "http://localhost:3005/gratitude?quality=1"`. Without it the controller (`core/quality.ts`, 108bt-web's) follows real frame times. Quote the address: `?` is a wildcard in zsh.

## Stills

- `stills/shoot.mjs` `[dev]` — settled stills (the page's own `__grFrame`) at Audit A's 12 points, desktop 1440×900 @2 by default; `@crop=` and `@cam=` per shot. Not repeatable pixel for pixel (see fixed.mjs below); for crops, set camera views and looking by eye.
  `node scripts/gratitude-check/stills/shoot.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--out DIR] [open:0.5 raise:0.8@crop=600,400,400,200 ...]`

- `stills/fixed.mjs` `[dev]` — **the stills check for every build step**: the same 12 points, PNG, pixel for pixel the same on every run of the same code. Take a set before the change and after it, and compare by pixel difference; for a refactor (steps **1a–1d**, the three.js upgrade) expect 0 differing pixels. Compare only runs with the same points in the same order: the page's `time` adds up over every shot, so a still depends on the shots before it. Options as shoot.mjs, plus `--points`, `--wait` (ms for assets, default 12000) and `--settle`.
  **Every build step shoots its own "before" stills from HEAD in the same session** (from an APFS clone if the working tree has changed), never reusing an earlier run's: stills from different days are not proof of anything, and asset or dev-runtime changes can creep in between sessions.
  `node scripts/gratitude-check/stills/fixed.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--points open:0.5,raise:0.1] [--out DIR]`
  `--returns N`: after the shots, leave by the page's home link and come back with Back, N times, then take the same shots again (`return<N>-…`): a return visit must look the same as the first. Step **3** (close, raise, lights and explore at 0.5 after the 3rd return: pixel-identical). It needs the dev hooks; on a production build, build a scratch clone with the guards `process.env.NODE_ENV !== "production"` in `components/gratitude` set to `true`, nothing else changed.
  Why not shoot.mjs: the page's `time` (grain, wind, sky, the mandala's turn) runs on the real clock while the page loads and settles, and the quality governor reacts to real frame times, so two shoot.mjs runs of unchanged code differ in about 80% of pixels. That also means the reference stills (taken with shoot.mjs) can never be matched exactly; use them by eye only. fixed.mjs pauses the page's clock with Playwright's fake clock and seeds `Math.random`, without touching page code.
  **Two sources of run-to-run noise are removed, kit-side only** (since step 1c, 4 December 2026). Without these fixes, two runs of the same code differed in 2–3 of the 24 stills:
  - **The cookie notice never shows.** The cookie choice is set to `"denied"` in `localStorage` (`p108_cookie_consent`) before the page loads, so analytics never load either. Before this fix, Chrome drew the notice's soft shadow over the canvas a level brighter or darker from one run to the next.
  - **The falling leaves are hidden.** Through the dev hook `window.__grScene`, from a point's first frame, well before its shot, the kit sets `material.visible = false` on the scene's one instanced `ShapeGeometry`. The page's frame code sets the mesh's own `visible` every frame, so the kit turns off the material instead. The leaves draw from the page-wide `Math.random`, which the dev runtime also draws from a varying number of times, so they fell in different places from run to run (`many 1`, up to 255 levels). Everything else is still drawn. The kit stops with an error if it finds no leaves mesh, or more than one.
  - Proof: HEAD `95111d9` shot twice gives **24 of 24 pixel-identical** (`docs/gratitude-audit/runs/2026-12-04-step1c-kit/`). Stills taken before this fix show the notice and the leaves, so they will not match stills taken with it.

- `stills/fixed.mjs --warm 1` `[dev]` — after the first frame, the page's whole warm-up at once (`window.__grWarm`, step **5a-1**), which the held clock never lets run in idle time; the log says `warm-up (__grWarm): run` (or `none` on code without it). Use it for every stills check from step 5a-1 on, before and after alike.
- `stills/fixed.mjs --hide lights` `[dev]` — the same stills with the crowd's lights (and their trails) hidden, for `stills/diff.py --lights`. Step **4a**.
- `stills/diff.py` `[file]` — pixel difference between two folders of stills: count and largest difference per still, and a sheet per still (A | B | mask | difference ×4). With `--lights B_NOLIGHTS [--lights-a A_NOLIGHTS]` the mask is split: red where the lights touch the pixel, white elsewhere; `outside` counts the white, what changed that is not the lights' glow. Steps **4a**, and the hand-off checks (6b, 10, 11, 14b, 15).
  `python3 -I scripts/gratitude-check/stills/diff.py A/stills B/stills OUT [--lights B/stills-nolights --lights-a A/stills-nolights]`

- `stills/crops.py` `[file]` — detail crops from two folders of desktop stills, side by side at 1:1 (face, cloth, gold, text, lights, trees; or your own boxes), with each crop's fine detail as a share of the first's. Step **4b**.
  `python3 -I scripts/gratitude-check/stills/crops.py A/stills B/stills OUT [--labels "HEAD 1.75,new 1.25"]`

- `stills/sheet.py` `[file]` — the 12 points side by side, top to bottom: A | B | difference ×4, with the count of differing pixels. Steps **3**, **4b**, **4c**.
  `python3 -I scripts/gratitude-check/stills/sheet.py A/stills B/stills OUT.jpg [--tag iphone-15] [--width 260] [--labels "HEAD,new"]`
- `stills/zoom.py` `[file]` — edges zoomed with nearest neighbour (default 3×), A | B, one row per box. Step **4c** (night and noon edges without multisampling), **16**.
  `python3 -I scripts/gratitude-check/stills/zoom.py A_DIR B_DIR OUT.jpg [--k 3] [--labels "HEAD,new"] "noon spire=desktop-many-1.png:400,640,200,130" ...`
- `stills/strip.py` `[file]` — one crop through a run of stills (`fixed.mjs --points many:0.60,many:0.61,…`): a strip of N frames, A above B, and a clip of every frame, to see whether edges crawl as the camera moves. Step **4c** (the pull-back, many 0.60–0.80), **16**.
  `python3 -I scripts/gratitude-check/stills/strip.py A_DIR B_DIR OUT_PREFIX x,y,w,h [--from 14 --n 6] [--labels "HEAD,new"]`

## Frame and size

- `frame/measure.mjs` `[prod]` — average and p95 frame time, JS time, draw calls, triangles, points, pixel ratio at the 12 points; bytes by type and before the first scene frame; first scene frame. Steps **0**, **4b**, **5a**, **6a**, **16**, **20**.
  `node scripts/gratitude-check/frame/measure.mjs --url http://localhost:3005/gratitude [--device "iPhone 15"] [--out DIR]`

- `frame/governor.mjs` `[file]` — the quality controller on made-up frames: its rules, and with `--ref` the same random frames through 108bt-web's own `quality.js` (0 frames may differ). Step **4b**.
  `node --experimental-strip-types scripts/gratitude-check/frame/governor.mjs [--ref "<108bt-web>/app/src/app/(public)/_scene/quality.js"]`
- `frame/steps.mjs` `[prod]` — the controller on the page: frames slowed on purpose, then freed; logs each change of pixel ratio, and that a step is no window resize, no CSS size change and no scroll. Step **4b**.
  `node scripts/gratitude-check/frame/steps.mjs --url http://localhost:3005/gratitude [--device "iPhone 15"] [--out DIR]`
- `frame/resizes.mjs` `[dev]` — desktop resizes over many fresh pages: canvas size, longest frame gap, any lost context. Step **4b**.
  `node scripts/gratitude-check/frame/resizes.mjs --url http://localhost:3006/gratitude [--runs 10]`

## Parts

- `parts/parts.mjs` `[prod]` — GPU ms per part (terrain, sky, grass, post…) per point, by hiding each part's draws; quality held at 1. `--mode frame` for vsync frame times, `--scale 1|1.25|1.5|2` for the sharpness table (C §3). Uses `parts/inject.js` and the shader-token rules in `parts/rules.json`; if it warns about unmatched programs, add tokens for the new shaders to `rules.json`. Steps **1a–1d** (same draws and triangles), **4b**, **4c**, **7** (sky ms), **8** (hold cost), **14b**, **16**.
  `node scripts/gratitude-check/parts/parts.mjs --url http://localhost:3005/gratitude [--mode gpu|frame] [--scale 2] [--points open:0.5,...] [--configs full,terrain,...] [--out DIR]`

## Memory

- `memory/memory.mjs` `[prod]` — every live texture, buffer and renderbuffer after visiting all 12 points; then trips to Home and back (`--visits`, default 3), with heap, textures, buffers and WebGL contexts each time (the leak). `--walk 1` visits the 12 points again after each return, so every visit ends where the first did. Steps **3**, **6a**.
  `workers`: the page's live web workers, each visit (since step 5a-1 the shared Draco and KTX2 decoders live for the visit, up to 8, since 5a-2 up to 4, and 0 while away).
  Two counts of each since step 3: `tex`, `bufs`, `rbs` are every object not deleted (as Audit C), and `texLive`, `bufsLive`, `rbsLive` only those whose context is not lost, since a lost context frees all of its own (three.js never deletes the four 1×1 placeholder textures it makes per context; they go with the context). `contexts` counts every context that drew; `liveContexts` those not lost. Heap is taken after the kit empties its own frame and upload logs, which otherwise grow about 2 MB a visit. The kit holds a reference to every GL object it counts, so a context that is let go without `forceContextLoss` stays live here, as it may in a browser until it is collected.
  `node scripts/gratitude-check/memory/memory.mjs --url http://localhost:3005/gratitude [--visits 10] [--walk 1] [--out DIR]`
- `memory/heap.mjs` `[prod]` — the JS heap over visits, with nothing of the kit's in the page: after each return and garbage collection, heap used and how many canvases, WebGL2 contexts and three.js renderers are still alive. Use this, not memory.mjs, for the heap: memory.mjs holds every GL object it counts. `--snapshot 1` saves a heap snapshot at the end. Steps **3** (flat; 1 context back, 0 away), **6a**.
  `node scripts/gratitude-check/memory/heap.mjs --url http://localhost:3005/gratitude [--visits 10] [--snapshot 1] [--out DIR]`
- `memory/loss.mjs` `[dev]` — WebGL context loss and restore, deterministic as stills/fixed.mjs: at each point a still, the context lost, frames asked for while lost (draws counted) and a still of the lost state, then restored and a still at the same place and time to compare with the first. Default points raise 0.5 and explore 0.5; a second loss within 30 s of a restore is final (the ground stays), so use `--points explore:0.5` alone to see that point come back. Step **3** (raise identical; explore within 13 levels, identical under `--reduce 1`; 0 draws while lost; no console messages).
  `node scripts/gratitude-check/memory/loss.mjs --url http://localhost:3006/gratitude [--points explore:0.5] [--tag alone] [--reduce 1] [--device "iPhone 15"] [--out DIR]`
- `memory/loss-prod.mjs` `[prod]` — the same on a production build, on the real clock: frame callbacks and draws over 2 s while running, lost and still, lost after a wheel, and back; whether the page scrolls while lost, whether `.gr-lost` is shown, where it comes back, and the console. Step **3** (0 callbacks and 0 draws while lost and still; same place on return).
  `node scripts/gratitude-check/memory/loss-prod.mjs --url http://localhost:3005/gratitude [--reduce 1] [--out DIR]`

## Load

- `load/load.mjs --mode phone` `[prod]` — iPhone 15 on Fast 4G with 4× CPU, cold cache: a film of the load, first scene frame (s), MB, FCP, LCP, CLS, TBT, longest task, INP. `--mode vitals` adds an unthrottled desktop run first. Steps **5a**, **5b**, **6a**, **20**.
  `node scripts/gratitude-check/load/load.mjs --url http://localhost:3005/gratitude --mode phone [--out DIR]`
- `load/load.mjs --mode stalls` `[prod]` — every frame over 50 ms on a first walk through the chapters, with its shader compiles and texture uploads; per step (chapter at a quarter) its longest frame and the programs linked and textures uploaded there; the first scene frame on its own. Step **5a** (no frame over 50 ms on first entry). **Pass `--cold 1`**: macOS keeps compiled GPU shaders between runs (the Metal shader cache), so without it a shader compiled in any earlier run costs nothing and the stalls do not show (step 5a-1: HEAD had none over 17 ms warm, seven cold). `--cold 1` runs Playwright's full Chrome for Testing and empties only that browser's own Metal cache first (`parts/common.mjs` `coldBrowser`); the Mac-wide cache the default headless shell uses is never touched. `--device "iPhone 15"` for a phone.
  `node scripts/gratitude-check/load/load.mjs --url http://localhost:3005/gratitude --mode stalls --cold 1 [--device "iPhone 15"] [--out DIR]`
- `load/profile.mjs` `[dev]` — the same walk, with a CPU profile around the steps in `--at`: per step its long frames and the functions with the most self and total time. Best on dev (names not minified). Step **5a-1** (the old JS stalls).
  `node scripts/gratitude-check/load/profile.mjs --url http://localhost:3006/gratitude --at open:1,many:0 [--cold 1] [--device "iPhone 15"] [--out DIR]`
- `load/trace.mjs` `[prod]` — the same walk, cold, with a Chrome trace (GPU process included) around the steps in `--at`, for a long frame with no JS, link or upload in it. Step **5a-1** (both such were Chrome's own raster of the page's HTML and CSS, not WebGL).
  `node scripts/gratitude-check/load/trace.mjs --url http://localhost:3005/gratitude --at many:1 --out DIR/desktop [--device "iPhone 15"]`
- `load/rewarm.mjs` `[prod]` — a lost context and its return: programs linked in the first frame back, by the warm-up after it, and on first use while walking on to the late shots (0 when the warm-up ran again). Step **5a-1**.
  `node scripts/gratitude-check/load/rewarm.mjs --url http://localhost:3005/gratitude [--out DIR]`
- `load/waves.mjs` `[prod]` — the parts that stream in after the opening (step **5a-2**; which file is in which wave: `components/gratitude/core/waves.ts`). `--mode walk --pace 0.6|3|jump`: iPhone 15, Fast 4G, 4× CPU, when each wave was asked for, had its files and was in, against when the scroll reached its chapter. `fade --at many:0.7 --hold chorten-`: a part kept back until the page stands there, then let go, as a strip. `fail --hold chorten-`: those files fail; what was left out, any words about it, stills at the 12 points. `loss`: the context lost while the waves are coming; is every part in after, and was anything fetched twice? `workers`: the decoders' WebAssembly memory. `return`: what a second visit fetches again, and how many files the server only confirmed (304s, counted on the wire); `--walk 1` reads the story through first, `--fresh 1` closes the browser and opens the page anew in the same profile instead of Home and Back, `--touch FILE` changes a file between the visits (a scratch clone's only; refused inside this repo). Step **5c**.
  `node scripts/gratitude-check/load/waves.mjs --url http://localhost:3005/gratitude --mode walk --pace 0.6 [--out DIR]`
- `load/critical.mjs` `[dev]` — which of the ground's and plants' maps change a picture: each swapped for one pixel of its mean, at places on the page; prints those means (`FLAT` in `world/terrain.ts`). Step **5a-2**; run again if a map is remade (6a) or the opening's camera moves.
  `node scripts/gratitude-check/load/critical.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--points open:0,timeline:0.5] [--out DIR]`
- `load/strip.mjs` `[prod]` — what the visitor sees while loading: a still every 0.5 s, LCP element, frame gaps after the first frame. Its `firstSceneFrameWallMs` is when it asked, not when the scene showed: the page answers only after its long first frame, so runs of the same code give 7.4 or 10.4 s. Compare `firstDrawPerfMs`, and take the first scene frame from `load/load.mjs`. Step **5b** (the loader's pass test, side by side with today's strip).
  `node scripts/gratitude-check/load/strip.mjs --url http://localhost:3005/gratitude --device phone-portrait --net fast4g --cpu 4 [--consent 1] [--out DIR]`
- `load/loader.mjs` `[prod]` — the loader itself (step **5b**). `--mode first`: when something first moves, the line all the way (does it go back, or reach its end early), Tab, keys and wheel meanwhile, the status line, the focus after, every frame in the 3.2 s from the hand-off, and whether the files the line counts (`CRITICAL` in `app/gratitude/page.tsx`) are the ones fetched before the first scene frame: **run it whenever the critical set changes**. `return` (`--clear 1`: with the cache emptied between), `cap` (`--net 3`, `--scroll 1`), `watchdog` (`--abort 1`, `--late 1`, `--hung 1`), `nogl`; `--reduce 1`, `--consent 1`, `--device`, `--net`, `--cpu`. Each hand-off is saved as a strip and frame by frame.
  `node scripts/gratitude-check/load/loader.mjs --url http://localhost:3005/gratitude --mode first [--device "iPhone 15" --cpu 4] [--out DIR]`
- `load/poster.mjs` `[prod]` — shoots the loader's poster (`public/gratitude/poster-*.webp`). A placeholder: **shoot it again after any change to the opening** (its camera, the night's grade in step 7, the sky). Step **5b**.
  `node scripts/gratitude-check/load/poster.mjs --url http://localhost:3005/gratitude --out public/gratitude`

## Scroll

- `scroll/pace.mjs` `[dev]` — scrolls the whole story with real wheel events and logs the camera every frame. `--mode wheel` (100 px every 100 ms), `pad`, or `step` (input-to-camera lag from rest). Steps **2a** (step), **8**, **10**, **13**, **14b**, **16**.
  `node --experimental-strip-types scripts/gratitude-check/scroll/pace.mjs --url http://localhost:3006/gratitude --mode wheel|step [--out DIR]`
- `scroll/analyse.mjs` `[file]` — from a pace run: degrees of view change per screen, dead and rushed stretches, kinks, run-on after input; for step runs, scroll and camera 10/50/90/99% times. Same steps as pace.
  `node --experimental-strip-types scripts/gratitude-check/scroll/analyse.mjs DIR/pace-wheel.json`
- `scroll/checks.mjs` `[dev]` — Audit B checks: flick, reverse, scrollbar, keyboard, link, refresh, resize, reduced, touch, webkit (camera jumps, where it rests, landing error, first frame after refresh). Steps **2a** (refresh, link), **2b** (resize), **2c** (flick, keyboard, link), **18** (reduced).
  Since step 2c the story settles on resting places. The flick here is 10 equal 400 px wheel events, which the settling reads as a mouse wheel kept turning (108bt's steady-wheel rule: held 260 ms against a place, it goes on), so it resting two places on is expected. A trackpad flick, which fades, stops at the first place (`scroll/flick.mjs`, below).
  `node --experimental-strip-types scripts/gratitude-check/scroll/checks.mjs --url http://localhost:3006/gratitude [--only refresh,resize] [--out DIR]`
- `scroll/flick.mjs` `[prod]` — flicks on a production build, each run in a fresh page: wheel event times, long tasks, frame gaps, where the page rests. `--mode fade` (default) is a trackpad flick shaped like 108bt-web's own test; each of its three flicks should stop at the next resting place. `--mode steady` is the kit's 10 × 400 px flick (rests two places on, as above). Steps **2c**, **2d**, **8**.
  `node scripts/gratitude-check/scroll/flick.mjs --url http://localhost:3005/gratitude [--mode fade|steady] [--runs 3] [--out DIR]`

## Lights

- `lights/dump.mjs` `[dev]` — reads the crowd lights' attributes and uniforms off the page; the input for the three below. Steps **1d**, **9**, **12–14b**.
  `node scripts/gratitude-check/lights/dump.mjs --url http://localhost:3006/gratitude [--device "iPhone 15"] [--out DIR]`
- `lights/paths.mjs` `[file]` — every light's path as a function of scroll: stops and jumps at each hand-off, mandala forming by ring, coil direction. Its constants copy today's code; keep them in step until step 12 shares one path table. Steps **1d** (identical output), **12**, **13**, **14b**.
  `node --experimental-strip-types scripts/gratitude-check/lights/paths.mjs DIR/lights-desktop.json`
- `lights/build.mjs` `[file]` — the order the chorten is built in: placement time against height (rank correlation), where the first light lands. Step **14b** (correlation 1.00, crown last).
  `node scripts/gratitude-check/lights/build.mjs DIR/lights-desktop.json`
- `lights/dots.mjs` + `lights/dots.py` `[file]` — the chorten of light's dots: on the surface, inside, on the axis; density per unit of surface by height; side, slice and top pictures. Step **14a**.
  `node --experimental-strip-types scripts/gratitude-check/lights/dots.mjs DIR/lights-desktop.json && python3 -I scripts/gratitude-check/lights/dots.py DIR/dots-desktop.json`
- `lights/shoot.mjs` `[dev]` — PNG stills of the lights alone, quality pinned at 1, with `--dpr` to fake a sharpness level (up to the page's own top, 1.25 on a desktop since step 4b: for 1.5 and 1.75 use a scratch clone with that 1.25 in `core/renderer.ts` set to 1.75). Steps **4a**, **13**.
  `node scripts/gratitude-check/lights/shoot.mjs --url http://localhost:3006/gratitude --dpr 1.25 [--device "iPhone 15"] [--out DIR] close:0.8@as=orb-held raise:0.1@as=orb-rise`
- `lights/glow.py` `[file]` — on those stills: clipped-white area and glow radii of the orb. Since step 4a, shoot.mjs writes a JSON beside each still (the first light's place on screen, CSS px per world unit, the orb's radius), and glow.py then centres on the first light, counts clipped white within 60 CSS px of it, and gives the radii in world units and as a share of the orb's disc (`clipped_share_of_orb_disc`, `world_glow_halfway`), so a phone compares with a desktop. Steps **4a** (clipped < 5% of the disc, half-bright radius within ±5% across sharpness and phone), **13**.
  `python3 -I scripts/gratitude-check/lights/glow.py DIR/glow.json DIR/orb-held-px125.png DIR/orb-held-phone.png`

## Interface

All `[prod]`. Sizes (`phone-portrait`, `phone-landscape`, `tablet`, `laptop`, `desktop`, `ultrawide`) are in `interface/lib.mjs`. Their selectors (`.gr-field`, `.gr-card`…) are today's; update them as stages 5 and 7 are rebuilt.

- `interface/responsive.mjs` — six sizes: what is cut off, the cookie notice over the search, the card. Step **15**.
  `node scripts/gratitude-check/interface/responsive.mjs --url http://localhost:3005/gratitude [--only laptop] [--out DIR]`
- `interface/rotate.mjs` — turning a phone at the mandala and with a card open: place in the story before, during and after. Steps **2b**, **15**.
  `node scripts/gratitude-check/interface/rotate.mjs --url http://localhost:3005/gratitude [--out DIR]`
- `interface/a11y.mjs` — Tab from the top, focus rings, the accessibility tree (headings, landmarks), Esc, reduced motion and turning the chorten. Steps **11**, **15**, **17**, **18**.
  `node scripts/gratitude-check/interface/a11y.mjs --url http://localhost:3005/gratitude [--out DIR]`
- `interface/a11y-search.mjs` — the keyboard inside the search and the card. Step **15**.
  `node scripts/gratitude-check/interface/a11y-search.mjs --url http://localhost:3005/gratitude [--device phone-portrait] [--out DIR]`
- `interface/contrast.mjs` + `interface/contrast.py` — WCAG contrast of each text box against the pixels actually behind it. Steps **15**, **17**, **19**.
  `node scripts/gratitude-check/interface/contrast.mjs --url http://localhost:3005/gratitude --out DIR && python3 -I scripts/gratitude-check/interface/contrast.py DIR`
- `interface/robust.mjs` — Chromium, WebKit and Firefox; WebGL context loss and restore; no WebGL; deep links; a hidden tab. Steps **3** (`--only loss`), **18** (`--only nogl`).
  `node scripts/gratitude-check/interface/robust.mjs --url http://localhost:3005/gratitude [--only browsers|loss|nogl|links|hidden] [--out DIR]`

## Also here

- `lib.mjs` — shared arguments, output folder, GPU flags, Audit A's 12 points.
- `REFERENCE.md` — the key numbers from today's code, for comparison at each step. Full reference run: `docs/gratitude-audit/runs/reference/`.
- `PHONE.md` — the real-phone sheet (steps 0 and 20).

Not yet in the kit: step 9's check that every contributor's light sits in the same place on desktop and phone (Audit F's `f-links-lights`), to be written with step 9.
