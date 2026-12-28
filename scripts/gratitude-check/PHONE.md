# Real-phone checklist for /gratitude

From [03-performance.md §10](../../docs/gratitude-audit/03-performance.md). Fill it in once now (build step 0) and again before launch (step 20), on at least one iPhone and one mid-range Android. Phone numbers in the plan are only targets until this sheet has real figures.

## 1. Serve production to the phone

On the Mac:

```bash
cd ~/Desktop/108/Project-108
BASE_PATH= pnpm build
BASE_PATH= pnpm start -p 3005 -H 0.0.0.0
ipconfig getifaddr en0          # the Mac's address, e.g. 192.168.1.175
```

Allow "node" to accept incoming connections if macOS asks. On the phone, on the same Wi-Fi, open `http://<that address>:3005/gratitude`. Stop the server with Ctrl-C afterwards.

## 2. Connect the inspector

**iPhone (Safari Web Inspector).** iPhone: Settings › Apps › Safari › Advanced › Web Inspector on. Mac Safari: Settings › Advanced › "Show features for web developers" on. Connect by cable the first time and trust the Mac. Then Mac Safari: Develop › [the iPhone] › the page.

**Android (Chrome remote debugging).** Phone: Settings › About phone, tap Build number seven times; Developer options › USB debugging on; connect by cable. Mac Chrome: `chrome://inspect/#devices`, find the tab, click inspect.

## 3. Take a reading

Jump to a position (example: raise at 0.5), in the Console:

```js
((c,p)=>{const e=document.querySelector(`[data-ch="${c}"]`);scrollTo(0,e.offsetTop+(e.offsetHeight-innerHeight)*p)})('raise',0.5)
```

Tap an empty area, then time 300 frames while holding still:

```js
(()=>{const t=[];let l=performance.now();const f=n=>{t.push(n-l);l=n;if(t.length<300)requestAnimationFrame(f);else{t.shift();t.sort((a,b)=>a-b);const a=t.reduce((x,y)=>x+y)/t.length;console.log('avg',a.toFixed(1),'ms  p95',t[Math.floor(t.length*.95)].toFixed(1),'ms  fps',(1000/a).toFixed(0),'  canvas',document.querySelector('canvas.gr-stage').width)}};requestAnimationFrame(f)})()
```

- **Measure within 10 s of touching the screen.** After 10 s without input the page drops to 30 fps on purpose. Tap an empty area first.
- **Write down the canvas width** it prints. The quality governor lowers it on a slow phone; that width is the sharpness actually drawn.
- Load the page fresh for the first row (iPhone: Develop › Empty Caches; Android DevTools: Network › Disable cache).

## 4. Phones used

| | iPhone | Android |
|---|---|---|
| Model | | |
| OS and browser version | | |
| Date | | |
| Connection (Wi-Fi to the Mac) | | |
| Battery level, low-power mode off? | | |

## 5. Readings

Avg and p95 are frame times in ms; the snippet prints both. Targets are from 07-synthesis.md §5 (phone ≤ 16.7 ms aim, ≤ 22 ms floor; weak phone ≤ 33 ms).

| Position | iPhone avg ms | iPhone p95 ms | iPhone canvas width | Android avg ms | Android p95 ms | Android canvas width | Notes (heat, stutter) |
|---|---|---|---|---|---|---|---|
| Load: seconds until the valley shows | | | | | | | |
| open 0.5 (stage 1, valley from above) | | | | | | | |
| timeline 0.5 (stage 1, down the river) | | | | | | | |
| close 0.5 (stage 1 end, the person; lens on) | | | | | | | |
| raise 0.1 (stage 3, the rise) | | | | | | | |
| raise 0.5 (stage 3, the mandala; sky-heavy) | | | | | | | |
| raise 0.8 (stage 4, river of light) | | | | | | | |
| raise 0.95 (stage 4 end, chorten complete) | | | | | | | |
| explore 0.5 (stage 5, chorten of light) | | | | | | | |
| many 0.5 (stage 6, stone rises) | | | | | | | |
| many 1 (stage 6, noon, all 108; heaviest) | | | | | | | |

| Over time | iPhone | Android |
|---|---|---|
| After 2 minutes of scrolling: phone warm? frame rate held? | | |
| Leave to Home and come back 3 times: still smooth? (leak) | | |
| Any reload, crash or white screen? | | |

The positions are today's chapters. Once step 8 switches to the 7-stage table, re-label the rows by stage (start, middle and end of each 3D stage, and one reading in each 2D hold).

## 6. Step 20: what only a real device can show

Chromium's phone emulation has no sliding browser bars (100svh, 100lvh and the window's height all change together) and no real touch or trackpad momentum, so the build steps could not check these. Check each on the iPhone (Safari) and the Android (Chrome), and the trackpad on a Mac.

| From | Check | iPhone | Android |
|---|---|---|---|
| 2b | Scroll slowly so the address bar slides away and back, at the mandala (raise 0.5) and with a card open (explore 0.5): the story's place does not move, the words do not jump. | | |
| 2c | Touch: a short swipe and a hard flick each come to rest on the next resting place; the finger's own drag is never held back; no frame jumps. | | |
| 2c | Trackpad (Mac, two-finger flick, light and hard): stops at the first resting place, as the headless fading flick does (`scroll/flick.mjs`). | (Mac) | |
| 2c | Scrollbar: drag it and let go; the page settles on a place after release. | (Mac) | |
| 2d | While the bar slides: no stutter, the picture does not stretch or re-frame, and no strip of background shows at the top or bottom. With the inspector's timeline running, no canvas resize during the slide. | | |
| 2d | The sticky words keep one height while the bar slides (they sit up to a bar's height above the bottom edge when the bar is hidden, as on 108bt). | | |
| 2d | Turn the phone at raise 0.5 and with a card open: one resize, the place and the card kept, the picture fills the screen. | | |
| 2d | Open the search's keyboard (explore 0.5): the picture does not resize or stretch; on closing it, no gap. | | |
| 3 | Leave to Home and come back ten times (the page's Home link, then Back): the story still opens smoothly each time, no white flash, no reload; Safari's Web Inspector (Graphics) or Chrome's `chrome://gpu` shows one WebGL context. | | |
| 3 | A real context loss: switch to several heavy apps or tabs and back (iOS drops a background page's GPU memory under pressure), or on Android open `chrome://gpuclean` in another tab, at raise 0.5 and explore 0.5. While it is lost: the maroon ground, never white, and the page still scrolls. When it is back: the same place and chapter, no error text. | | |
| 3 | The same with Reduced Motion on (iOS: Settings > Accessibility > Motion; Android: Remove animations). | | |
| 3 | After a context loss, the first frame back re-uploads every texture (about 360 MB on a desktop, less on a phone): note any long freeze on that frame. | | |
| 5a-1 | The opening stays smooth while the warm-up runs after the first frame: with the inspector's timeline running from load, no frame over 50 ms in the first 5 s. | | |
| 5a-1 | The first visit to the close shot (close 0): note the lens's first frame (about 50 ms in the headless cold runs, Metal building its draw state; left for 5b's loader). | | |
| 5a-2 | First visit on mobile data, scrolled at once at a reading pace: the people are there as the camera comes down to them (TIMELINE); nothing pops in, no part is half drawn. | | |
| 5a-2 | First visit, flung straight to the end (or a `#light-12` link opened cold): the page goes there at once; the lights stand for the chorten until its stone fades in, within a few seconds. | | |
| 5a-2 | While the parts arrive (the first 10 s after the opening shows) the scroll stays smooth: with the inspector's timeline running, no frame over 50 ms. The marks `gr:people:in`, `gr:ground:in`, `gr:mandala:in`, `gr:chortens:in` say when each came. | | |
| 5a-2 | Aeroplane mode on just after the opening shows, then scroll to the end: no error words, the lights and valley as they are, the missing parts simply absent. | | |
| 5c | Second visit: read the story through, close the tab, open the page again with the inspector's Network list showing (its "disable cache" off): the files under `/gratitude/` come back as 304 or from the cache, about 0.4 MB of scene files in all, and the valley shows sooner than the first time. | | |
| 5c | The same after a deploy that changed one of those files: the new one is seen at once, with no reload by hand. | | |
| 5b | First visit on mobile data (Safari: a private tab): the maroon ground and the words are there within half a second, in Cormorant Garamond, not another face first; the light on the line moves at once and never stops for long, nor goes back. | | |
| 5b | The hand-off on a real screen: maroon to night with no flash, no jump in the valley and no stutter; the address bar's strip and the bottom edge change with it, no band of another colour. | | |
| 5b | While the loader shows: swipe up and down hard. Nothing scrolls, the bars do not slide, and the story is at its top after. | | |
| 5b | Second visit (close the tab, open it again): no words and no line, only maroon, then the night. In Safari above all: Playwright's WebKit keeps no cache on disk, so whether Safari answers "is it cached?" (`only-if-cached`) could not be checked. If it does not, the words and line simply show again. | | |
| 5b | On a slow line (Android DevTools: Slow 4G; iPhone: Developer > Network Link Conditioner, 3G): after 10 s the still of the valley, the page scrolls, and later the live scene takes its place without a jump. | | |
| 5b | VoiceOver / TalkBack: "Preparing the night." is read while loading and "The night is ready." after; nothing of the page can be reached by swiping meanwhile. | | |
| 5b | Reduced Motion on: the words, no line, a plain fade. | | |
