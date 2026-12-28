# Reference: /gratitude before the rebuild

Taken with this kit on the `gratitude` branch: stills, memory, scroll and lights at `7b3a823`, timings at `330c094` (the merge of `main`, which changed only the cookie notice, PR #11). The /gratitude scene is unchanged since the audits. Production build on 3005, dev on 3006, Playwright Chromium with the Metal GPU on an M4 Pro. Timings re-taken 2 December 2026 on mains power, Low Power Mode off, after background work settled; the rest taken 30 November 2026. Full output: `docs/gratitude-audit/runs/reference/` (not in git; the earlier battery-run timings are kept in `battery-2026-11-30/` for the record only).

Compare each build step against these numbers, taken the same way. Desktop frame times here match Audit C's frame-mode runs; Audit A's desktop frame times (28–50 ms) were about twice these, most likely from other load on the Mac during that run, so do not compare against Audit A's frame-time column.

## Frame and size (`frame/measure.mjs`, production)

| Point | Desktop avg ms | Desktop p95 ms | Desktop draws | Desktop tris | Desktop pixel ratio | iPhone 15 draws | iPhone 15 tris |
|---|---|---|---|---|---|---|---|
| open 0.5 | 19.3 | 33.4 | 54 | 3.24 M | 1.5 | 54 | 1.71 M |
| timeline 0.5 | 22.5 | 33.4 | 66 | 12.62 M † | 1.5 | 66 | 3.69 M † |
| close 0.5 | 18.4 | 33.3 | 133 * | 15.29 M * † | 1.5 | 130 | 6.56 M † |
| raise 0.1 | 19.4 | 33.4 | 93 | 9.58 M † | 1.5 | 85 | 3.69 M † |
| raise 0.5 | 18.7 | 33.3 | 61 | 4.99 M | 1.5 | 59 | 2.98 M |
| raise 0.8 | 22.3 | 33.4 | 85 | 5.77 M | 1.5 | 67 | 3.03 M |
| raise 0.95 | 16.7 | 16.8 | 107 | 3.79 M | 1.5 | 97 | 1.32 M |
| noon 0.5 | 16.7 | 16.7 | 107 | 3.87 M | 1.5 | 101 | 1.38 M |
| lights 0.5 | 17.5 | 33.3 | 103 | 3.82 M | 1.75 | 103 | 1.40 M |
| explore 0.5 | 19.1 | 33.3 | 99 | 3.75 M | 1.5 | 94 | 1.35 M |
| many 0.5 | 22.8 | 33.4 | 110 | 6.47 M | 1.5 | 101 | 2.85 M |
| many 1 | 23.2 | 33.4 | 112 | 7.94 M | 1.5 | 117 | 3.15 M |

Points per frame (desktop): 26,896; 62,896 during the raise. iPhone 15 emulation holds 16.7 ms at pixel ratio 2 everywhere, which says nothing about a real phone (see PHONE.md).

\* The lens blur at close 0.5 runs only while the quality governor is above 0.65 (`bokeh.enabled = lens > 0.01 && quality > 0.65` in `chortenScene.ts`), and its depth pass redraws the scene. So draws, triangles and points there follow the governor: 133 draws and 54,592 points with the lens on (this run), 91–107 draws and about 29,800 points with it off (Audit A and the battery run). Every other point's counts are identical run to run.

† Updated for three.js 0.186 (7 December 2026, commit a6e567e). three 0.186's KTX2Loader picks ETC2 rather than BC7 for our KTX2 textures on a GPU that offers both, as Chrome on a Mac does (0.169 had a bug in its priority order). The dandelion heads in `world/vegetation.ts` are picked from a readback of the grass-patches texture, so 5 more triangles per dandelion clump pass as "yellow", and more triangles are drawn wherever the near meadow is in view. Desktop: timeline 0.5 12,512,278 → 12,615,670 (+103,392); close 0.5 15,229,676 → 15,287,740 (+58,064, lens on); raise 0.1 9,535,750 → 9,582,758 (+47,008). iPhone 15, the same three points: 3,685,402 → 3,693,094 (+7,692); 6,553,646 → 6,557,753 (+4,107); 3,685,138 → 3,690,580 (+5,442). Draws and points are unchanged at every point; every other point's triangles are unchanged. The frame times in this table are still 0.169's; on 0.186 they were within run-to-run noise of them (`docs/gratitude-audit/runs/2026-12-07-three186/`).

At lights 0.5 and explore 0.5 the governor's pixel ratio varies between runs of the same code, from 1.5 to 1.75 (step 1d: HEAD gave 1.75, 1.71 and 1.71; the moved code gave 1.75, 1.5 and 1.5). The governor follows real frame times, so compare draws and triangles there, not pixel ratio, until step 4b replaces the governor.

**Since step 4b (16 December 2026):** desktop draws at 1.25 at all 12 points, every run (iPhone 15 still 2), the lens follows the shot alone, so draws, triangles and points are the same run to run (close 0.5: always 133 draws). Desktop average over the 12 points 17.1 ms (HEAD the same day 19.9): 16.7 at eight of them; timeline 0.5 17.6, raise 0.8 17.8–18.1, many 0.5 17.4–17.6, many 1 18.6–18.7. GPU memory after the 12 points: textures 346.7 MB, renderbuffers 235.4 MB.

**Since step 4c (23 December 2026):** the scene target has no multisampling on any device. Desktop 16.67 ms at all 12 points in three of four runs (the fourth: timeline 0.5 at 16.9); HEAD the same day 17.3–17.4 on average, over 16.7 at timeline 0.5, raise 0.8, many 0.5 and many 1. Draws, triangles and points unchanged. GPU memory after the 12 points: textures 346.7 MB, renderbuffers **50.0 MB** (−185 MB). iPhone 15 stills unchanged (it never multisampled). Noon's white edges now step and crawl in the pull-back: step 16's edge pass.

**Since step 5a-1 (23 December 2026):** one Draco and one KTX2 loader for the visit (the Draco decoder fetched once, not once per wave: 75 KB less before the first frame), and every shader and texture warmed after the first frame. Stall run, cold (`load/load.mjs --mode stalls --cold 1`), two runs each: frames over 50 ms after the first, desktop HEAD 7 and 6 → **1 and 1**, iPhone 15 HEAD 5 and 6 → **1 and 2**; programs linked after the first frame on first use 12 → **0** (14 linked and 63/60 textures uploaded by the warm-up during the opening, longest frame there 17 ms). What is left is Chrome's own raster of the page's HTML (desktop many 1, 100 ms; iPhone explore 0.25, 83 ms) and once on the iPhone the lens at close 0 (50 ms). First scene frame cold: desktop 3.07–3.12 s both, iPhone 2.68–2.72 s both (27 links and 57/53 uploads in it, unchanged). Frame times, draws, triangles, points, stills and textures after the 12 points (51) unchanged.

**Since step 5a-2 (23 December 2026):** the first scene frame waits for 8.78 MB of 16.06 on desktop, 7.57 of 13.06 on iPhone 15; the rest streams in (people 1.69 / 1.09 MB, ground 3.24, mandala 0.39, chortens 1.97 / 0.77). Throttled phone: first scene frame 16.4 → **10.8 s**, TBT 3.2 → 2.6 s, longest task 2.1 → 1.6 s. Draws, triangles, stills and 51 textures unchanged once all is in. The decoders are capped at 2 Draco and 2 KTX2 workers, as 108bt's: they hold 99 MB (171 with three's own 4 + 4). A return visit fetches 9.7 MB again on desktop and 6.7 on a phone after a full read-through, up to 15.3 on desktop in one run (HEAD 5.9 and 2.9): the site sends `no-store`, settled in step 5c, below.

**Since step 5c (25 December 2026):** the files under `/gratitude/` are sent `public, no-cache`: kept by the browser, confirmed on each visit (a 304 of about 240 bytes each). Fetched again after a full read-through, Home and Back: desktop 9.66 MB → **0.39**, iPhone 15 6.66 → **0.39** (20 and 19 files confirmed); browser closed and opened again: 15.26 and 12.26 → **0.39** (32 and 31 confirmed). The 0.39 is `/assets/Mandala.webp`, outside the rule. The page's own HTML, CSS and JS (0.6 MB) still come each time. Throttled phone, second visit: first scene frame 9.6 → **3.8 s**, all in 15.0 → 5.6 s. First visits unchanged: 16.06 and 13.06 MB; throttled phone first scene frame 10.7–10.8 s, the same with the decoder cap as before it.

| Download and start | Desktop | iPhone 15 |
|---|---|---|
| Total | 16.11 MB | 13.10 MB |
| Before the first scene frame | 16.11 MB (99.99%) | 13.10 MB (99.99%) |
| First contentful paint (localhost) | 112 ms | 60 ms |
| First scene frame (localhost) | 1.41 s | 0.84 s |

## Parts (`parts/parts.mjs --mode gpu`, production, desktop @2, quality held at 1, pixel ratio 1.75)

GPU ms per frame, synced pass by pass (totals run about 4–5 ms high from the syncing; part savings are good to about ±0.5–1 ms). "Nothing" is the saving with every part hidden.

| Point | Full | Terrain | Sky | Grass | Post | Nothing |
|---|---|---|---|---|---|---|
| open 0.5 | 28.9 | 12.5 | 5.4 | 1.9 | 3.1 | 20.6 |
| timeline 0.5 | 30.0 | 8.9 | 1.3 | 3.2 | 1.8 | 21.5 |
| close 0.5 | 26.1 | 2.5 | −1.9 | 2.6 | 3.3 | 13.6 |
| raise 0.1 | 27.1 | −0.8 | 6.3 | 2.6 | 1.3 | 15.3 |
| raise 0.5 | 26.9 | 2.0 | 11.1 | 0.6 | 2.3 | 15.6 |
| raise 0.8 | 32.0 | 13.8 | 1.1 | 1.3 | 2.6 | 20.4 |
| raise 0.95 | 21.5 | 4.8 | 0.5 | 1.2 | 1.8 | 9.9 |
| noon 0.5 | 20.8 | 4.0 | 0.1 | 1.1 | 1.8 | 9.4 |
| lights 0.5 | 23.0 | 6.6 | 0.3 | 0.9 | 1.5 | 12.5 |
| explore 0.5 | 25.4 | 8.9 | 1.3 | 0.7 | 2.3 | 14.2 |
| many 0.5 | 33.6 | 12.5 | 2.7 | 1.4 | 2.9 | 21.8 |
| many 1 | 34.4 | 13.0 | 3.1 | 0.6 | 1.7 | 21.9 |

Negative savings are noise where the part is barely drawn. The frame interval during this synced run was 23–37 ms; that is not a real frame time (use `frame/measure.mjs` or `--mode frame` for those).

## Memory and leak (`memory/memory.mjs`, production)

| | Value |
|---|---|
| Live textures after all 12 points | 50 textures, 361.4 MB (51 on three 0.186 ‡) |
| Buffers / renderbuffers | 100.8 MB / 324.3 MB |
| Textures after visits 1, 2, 3 (Home and back) | 50, 60, 70 (52, 63, 74 on three 0.186 ‡) |
| WebGL contexts after visits 1, 2, 3 | 2, 3, 4 |

‡ three.js 0.186 (7 December 2026, commit a6e567e) adds one texture per WebGL context: its 1 KB lookup table for lighting (16 × 16, RG16F). So there are 51 textures after the 12 points, and 52, 63, 74 after visits 1, 2, 3, because each leaked context keeps its own copy. Contexts are still 2, 3, 4, and texture MB is unchanged. Step 3's target on 0.186: 51 textures and 1 WebGL context after the third visit.

**Since step 3 (14 December 2026): no leak.** `memory/memory.mjs --visits 10 --walk 1` (the 12 points walked again after each return), production:

| | HEAD before step 3 | Since step 3 |
|---|---|---|
| Live textures after the 12 points | 51 (361.5 MB) | **51** (361.5 MB) |
| Live textures after visits 1, 3, 10 (12 points walked each time) | 60, 84, 161 (401, 565, 1,039 MB) | **49–51** every visit (334–362 MB) |
| While away (Home) after visits 1, 3, 10 | 11, 33, 110 textures (68, 203, 678 MB) | **0** |
| Live buffers after the 12 points; after visits 1, 3, 10 | 317; 443, 695, 1,577 | **313**; 313, 313, 313 (0 while away) |
| Live WebGL contexts after visits 1, 3, 10 | 2, 4, 11 | **1** (0 while away) |
| JS heap after GC, back after visits 1, 3, 10 (`memory/heap.mjs`, nothing of the kit in the page) | 13.9, 15.7, 21.0 MB (+0.8 MB a visit) | 13.7, 14.2, 15.6 MB |

"Live" counts only objects whose context is not lost (`texLive`, `bufsLive`, README). 49 or 51 on return follows the quality governor: the lens's two targets exist only while it is on (see * above). three.js never deletes the four 1×1 placeholder textures it makes per context; they go with the context, which is now lost on leaving (`forceContextLoss`), so they are not counted as live.

## Load (`load/load.mjs --mode phone`, production, iPhone 15, Fast 4G, 4× CPU)

| | Value |
|---|---|
| First scene frame | 16.8 s |
| Downloaded | 13.1 MB |
| FCP | 268 ms |
| LCP | 496 ms (the cookie notice's text) |
| TBT | 3,420 ms |
| Longest task | 2,192 ms (5 long tasks) |
| INP (type in search, click, key) | 24 ms |
| CLS | 0 |

## Loader (`load/loader.mjs`, production, Fast 4G; step 5b, 25 December 2026)

| | Desktop | iPhone 15, 4× CPU |
|---|---|---|
| Something moves (warm browser) | 0.23 s | 0.29 s |
| First scene frame | 9.1 s | 9.0 s |
| Loader starts to fade (1.2 s long) | 9.6 s | 10.2 s |
| Longest frame in the 3.2 s after | 17 ms | 17 ms |
| The same with every shader cold (`--cold 1`): fade starts, longest frame after | 11.7 s, 33 ms | 12.1 s, 33 ms |
| Return visit: first scene frame, fade starts | 0.9 s, 1.2 s | 3.1 s, 4.1 s |
| Return visit: frames over 50 ms after | none | 67 and 117 ms (the waves coming in from the cache; the same before 5b) |
| Critical files listed, fetched | 21, 21 | 21, 21 |

## Scroll (`scroll/checks.mjs`, dev)

| Check | Value |
|---|---|
| Refresh at raise 0.5: first frame off by | 196.8° (settles after 1,283 ms) |
| Resize 1440×900 → 1000×700 at raise 0.5 | progress 0.500 → 0.813 |
| Flick (10 × 400 px) from open 0.2 | rests at timeline 0.408, 2,800 px |
| Space × 3 / PageDown × 2 | 2,580 px / 1,720 px |
| Hash change to #light-40 | 28 frames over 4°, largest 40.7° in one frame |
| Touch flick (iPhone 15), landing error | 0.28° |

## Lights (`lights/dump.mjs` + `paths.mjs` + `build.mjs` + `dots.mjs`, dev, desktop)

| | Value |
|---|---|
| Lights (N) | 9,000 |
| Halo → mandala: median speed before / after (units per screen) | 4.606 / 0.319 |
| Mandala → drawn-in: median speed before | 0 (every light stops) |
| Drawn-in → river: before / after | 0.685 / 11.888 |
| River → coil: p95 jump in one step | 0.599 |
| Coil direction (seen from above) | 0 clockwise / 9,000 anticlockwise |
| Build order vs height (rank correlation) | 1.00 (steps up) |
| First light's height on the chorten | 0.00 of its height (lands at the base) |
| Chorten of light dots | as Audit E (`e-dots.json`), identical classes and density |

Stills at Audit A's 12 points, desktop 1440×900 @2 and iPhone 15: `docs/gratitude-audit/runs/reference/stills/`.
