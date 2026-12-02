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
