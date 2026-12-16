# Detail crops from two sets of stills (stills/fixed.mjs, desktop 1440x900 @2), side by side at 1:1
# screen pixels, to judge sharpness by eye (04-visual.md §6.1): A left, B right.
#   python3 -I scripts/gratitude-check/stills/crops.py A_DIR B_DIR OUT_DIR [--labels "HEAD 1.75,new 1.25"] [name=still.png:x,y,w,h ...]
# With no crops given: faces, cloth, the chorten's gold by day and night, the row at noon, text over
# the scene, the held orb, the chorten of light, the mandala, the gathering, trees on the ridge.
# Boxes are in the still's own pixels. Also prints each crop's fine detail, B's as a share of A's:
# the mean step in brightness between neighbouring pixels (1.00: as sharp).
import sys, os, numpy as np
from PIL import Image, ImageDraw
CROPS = """face=desktop-close-0.5.png:1150,500,640,480
cloth=desktop-close-0.5.png:1040,1040,640,480
orb=desktop-close-0.5.png:1400,900,640,480
gold-noon=desktop-many-1.png:200,610,640,480
gold-night=desktop-many-0.5.png:1540,430,640,480
row-noon=desktop-many-1.png:980,700,640,480
text=desktop-explore-0.5.png:320,680,640,480
chorten-of-light=desktop-explore-0.5.png:1660,560,640,480
mandala=desktop-raise-0.5.png:1080,180,640,480
gathering=desktop-timeline-0.5.png:20,740,640,480
trees=desktop-timeline-0.5.png:1060,40,640,480""".split("\n")
args = sys.argv[1:]
labels = ["A", "B"]
if "--labels" in args:
    i = args.index("--labels"); labels = args[i + 1].split(","); del args[i:i + 2]
if len(args) < 3:
    sys.exit("usage: crops.py A_DIR B_DIR OUT_DIR [--labels a,b] [name=still.png:x,y,w,h ...]")
A, B, OUT = args[:3]
os.makedirs(OUT, exist_ok=True)
def detail(im):
    g = np.asarray(im.convert("L")).astype(float)
    return np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean()
rows = []
for spec in args[3:] or CROPS:
    name, rest = spec.split("=")
    still, box = rest.split(":")
    x, y, w, h = map(int, box.split(","))
    a, b = [Image.open(os.path.join(d, still)).convert("RGB").crop((x, y, x + w, y + h)) for d in (A, B)]
    r = Image.new("RGB", (2 * w + 12, h + 26), (250, 246, 237))
    r.paste(a, (0, 26)); r.paste(b, (w + 12, 26))
    d = ImageDraw.Draw(r)
    d.text((4, 7), f"{name}   {labels[0]}", fill=(45, 20, 25)); d.text((w + 16, 7), labels[1], fill=(45, 20, 25))
    r.save(os.path.join(OUT, f"{name}.png"))
    rows.append(r)
    print(f"{name:18s} detail {detail(b) / detail(a):.2f}")
W = max(r.width for r in rows)
s = Image.new("RGB", (W, sum(r.height for r in rows)), (250, 246, 237))
y = 0
for r in rows: s.paste(r, (0, y)); y += r.height
s.save(os.path.join(OUT, "all.jpg"), quality=92)
