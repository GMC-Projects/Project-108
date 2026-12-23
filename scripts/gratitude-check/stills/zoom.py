# Edges zoomed with nearest neighbour, two folders of stills side by side (A | B), one row per box.
# Step 4c (multisampling off: night and noon edges).
#   python3 -I scripts/gratitude-check/stills/zoom.py A_DIR B_DIR OUT.jpg [--k 3] [--labels "HEAD,new"] "name=still.png:x,y,w,h" ...
# Boxes are in the still's own pixels.
import sys
from PIL import Image, ImageDraw
args = sys.argv[1:]; k = 3; labels = ['A', 'B']
if '--k' in args: i = args.index('--k'); k = int(args[i + 1]); del args[i:i + 2]
if '--labels' in args: i = args.index('--labels'); labels = args[i + 1].split(','); del args[i:i + 2]
if len(args) < 4: sys.exit('usage: zoom.py A_DIR B_DIR OUT.jpg [--k 3] [--labels a,b] name=still.png:x,y,w,h ...')
A, B, OUT = args[:3]; rows = []
for spec in args[3:]:
    name, rest = spec.split('=', 1); still, box = rest.split(':'); x, y, w, h = map(int, box.split(','))
    ims = [Image.open(f'{d}/{still}').convert('RGB').crop((x, y, x + w, y + h)).resize((w * k, h * k), Image.NEAREST) for d in (A, B)]
    r = Image.new('RGB', (2 * w * k + 30, h * k + 24), (250, 246, 237)); r.paste(ims[0], (10, 22)); r.paste(ims[1], (w * k + 20, 22))
    ImageDraw.Draw(r).text((10, 5), f'{name}   left {labels[0]}   right {labels[1]}   {k}x nearest, {still} box {x},{y}', fill=(45, 20, 25)); rows.append(r)
W = max(r.width for r in rows); s = Image.new('RGB', (W, sum(r.height for r in rows)), (250, 246, 237)); yy = 0
for r in rows: s.paste(r, (0, yy)); yy += r.height
s.save(OUT, quality=90); print('wrote', OUT)
