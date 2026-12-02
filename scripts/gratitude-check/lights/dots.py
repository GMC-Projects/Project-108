# Draw the chorten of light's dots (dots.mjs output): side view, a slice through the axis, top view (Audit E).
# Gold = contributor (clickable), pale = other, red = on the axis rod, blue = inside the volume.
#   python3 -I scripts/gratitude-check/lights/dots.py DIR/dots-desktop.json -> DIR/dots-desktop-side.png, -top.png
import json, sys
from PIL import Image, ImageDraw
src = sys.argv[1]; stem = src[:-5] if src.endswith(".json") else src
d = json.load(open(src)); dots = d["dots"]; T = d["tall"]
S = 260  # px per unit
col = {"s": (150, 130, 100), "n": (150, 130, 100), "i": (90, 140, 230), "a": (230, 70, 70)}
def view(fn, title):
    W, H = 900, int(T * S) + 80
    im = Image.new("RGB", (W, H), (28, 10, 18)); dr = ImageDraw.Draw(im)
    for x, y, z, c, k in dots:
        u, v = fn(x, y, z)
        px, py = W / 2 + u * S, H - 40 - v * S
        colr = (240, 200, 110) if c and k in "sn" else col[k]
        dr.ellipse((px - 1.2, py - 1.2, px + 1.2, py + 1.2), fill=colr)
    dr.text((10, 10), title, fill=(255, 255, 255))
    dr.text((10, 26), "gold contributor (surface) / pale other (surface) / blue inside / red axis rod", fill=(200, 200, 200))
    return im
side = view(lambda x, y, z: (x, y), f"side view, all {len(dots):,} dots")
# a thin slice through the middle shows the rod and the interior
slice_ = Image.new("RGB", side.size, (28, 10, 18)); dr = ImageDraw.Draw(slice_)
W, H = side.size
for x, y, z, c, k in dots:
    if abs(z) > 0.06: continue
    px, py = W / 2 + x * S, H - 40 - y * S
    colr = (240, 200, 110) if c and k in "sn" else col[k]
    dr.ellipse((px - 2, py - 2, px + 2, py + 2), fill=colr)
dr.text((10, 10), "slice |z| < 0.06 through the axis", fill=(255, 255, 255))
top = Image.new("RGB", (900, 900), (28, 10, 18)); dr = ImageDraw.Draw(top)
for x, y, z, c, k in dots:
    px, py = 450 + x * 420, 450 + z * 420
    colr = (240, 200, 110) if c and k in "sn" else col[k]
    dr.ellipse((px - 1.2, py - 1.2, px + 1.2, py + 1.2), fill=colr)
dr.text((10, 10), "top view", fill=(255, 255, 255))
out = Image.new("RGB", (side.width * 2 + 8, side.height), (255, 255, 255))
out.paste(side, (0, 0)); out.paste(slice_, (side.width + 8, 0)); out.save(stem + "-side.png")
top.save(stem + "-top.png")
print(stem + "-side.png", stem + "-top.png")
