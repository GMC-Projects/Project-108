# The 12 points side by side, top to bottom: A | B | difference x4 (black = identical), with the count of
# differing pixels. Steps 3, 4b, 4c.
#   python3 -I scripts/gratitude-check/stills/sheet.py A_DIR B_DIR OUT.jpg [--tag desktop] [--width 600] [--labels "HEAD,new"]
import sys, numpy as np
from PIL import Image, ImageDraw
P = ['open-0.5', 'timeline-0.5', 'close-0.5', 'raise-0.1', 'raise-0.5', 'raise-0.8', 'raise-0.95', 'noon-0.5', 'lights-0.5', 'explore-0.5', 'many-0.5', 'many-1']
args = sys.argv[1:]; o = {'--tag': 'desktop', '--width': '600', '--labels': 'A,B'}
for key in list(o):
    if key in args: i = args.index(key); o[key] = args[i + 1]; del args[i:i + 2]
if len(args) != 3: sys.exit('usage: sheet.py A_DIR B_DIR OUT.jpg [--tag desktop] [--width 600] [--labels a,b]')
A, B, OUT = args; tag = o['--tag']; w = int(o['--width']); la, lb = o['--labels'].split(','); gain = 4; rows = []
for p in P:
    a = Image.open(f'{A}/{tag}-{p}.png').convert('RGB'); b = Image.open(f'{B}/{tag}-{p}.png').convert('RGB')
    d = np.abs(np.asarray(a).astype(int) - np.asarray(b).astype(int)).max(2); n = int((d > 0).sum()); mx = int(d.max())
    di = Image.fromarray(np.clip(d * gain, 0, 255).astype(np.uint8)).convert('RGB')
    h = round(a.height * w / a.width); a, b, di = a.resize((w, h)), b.resize((w, h)), di.resize((w, h))
    r = Image.new('RGB', (3 * w + 40, h + 24), (250, 246, 237)); r.paste(a, (10, 22)); r.paste(b, (w + 20, 22)); r.paste(di, (2 * w + 30, 22))
    ImageDraw.Draw(r).text((10, 4), f'{p}   left {la}   middle {lb}   right difference x{gain}: {n} px differ, max {mx}', fill=(45, 20, 25)); rows.append(r)
s = Image.new('RGB', (rows[0].width, sum(r.height for r in rows)), (250, 246, 237)); y = 0
for r in rows: s.paste(r, (0, y)); y += r.height
s.save(OUT, quality=85); print('wrote', OUT)
