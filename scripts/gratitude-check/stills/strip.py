# Motion between stills: one crop through a run of stills (fixed.mjs --points many:0.60,many:0.61,...),
# A above B as a strip of N frames, and a clip of every frame A | B. Step 4c (does the stepping crawl).
#   python3 -I scripts/gratitude-check/stills/strip.py A_DIR B_DIR OUT_PREFIX x,y,w,h [--k 3] [--from 0 --n 6] [--labels "HEAD,new"]
# Stills are ordered by the number in their name; writes OUT_PREFIX-strip.jpg and OUT_PREFIX.gif.
import os, re, sys
from PIL import Image, ImageDraw
args = sys.argv[1:]; o = {'--k': '3', '--from': '0', '--n': '6', '--labels': 'A,B'}
for key in list(o):
    if key in args: i = args.index(key); o[key] = args[i + 1]; del args[i:i + 2]
if len(args) != 4: sys.exit('usage: strip.py A_DIR B_DIR OUT_PREFIX x,y,w,h [--k 3] [--from 0 --n 6] [--labels a,b]')
A, B, OUT, box = args; x, y, w, h = map(int, box.split(',')); k = int(o['--k']); la, lb = o['--labels'].split(',')
num = lambda s: float(re.findall(r'(\d+(?:\.\d+)?)\.png$', s)[0])
fs = sorted((f for f in os.listdir(A) if f.endswith('.png')), key=num)
crop = lambda d, f: Image.open(f'{d}/{f}').convert('RGB').crop((x, y, x + w, y + h)).resize((w * k, h * k), Image.NEAREST)
W, H = w * k, h * k; sel = fs[int(o['--from']):int(o['--from']) + int(o['--n'])]
s = Image.new('RGB', (len(sel) * (W + 6) + 6, 2 * (H + 22) + 6), (250, 246, 237)); d = ImageDraw.Draw(s)
for i, f in enumerate(sel):
    for j, dd in enumerate((A, B)): s.paste(crop(dd, f), (6 + i * (W + 6), 22 + j * (H + 22)))
    d.text((6 + i * (W + 6), 4), f[:-4], fill=(45, 20, 25))
d.text((6, H + 26), f'top {la}   bottom {lb}', fill=(45, 20, 25)); s.save(f'{OUT}-strip.jpg', quality=90)
frames = []
for f in fs:
    fr = Image.new('RGB', (2 * W + 10, H + 20), (250, 246, 237)); fr.paste(crop(A, f), (0, 20)); fr.paste(crop(B, f), (W + 10, 20))
    ImageDraw.Draw(fr).text((4, 4), f'{f[:-4]}   left {la}   right {lb}', fill=(45, 20, 25)); frames.append(fr)
frames[0].save(f'{OUT}.gif', save_all=True, append_images=frames[1:], duration=160, loop=0)
print('wrote', f'{OUT}-strip.jpg', f'{OUT}.gif')
