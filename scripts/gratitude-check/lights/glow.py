# The orb's look in a still: how much is clipped white, and how far the glow reaches (Audit E).
# Radii in CSS px. Each image is PATH[:SCALE[:x0,y0,x1,y1]]: SCALE is the screenshot's device
# scale (default 3 if the name contains "phone", else 2); the box limits the white search (CSS px).
#   python3 -I scripts/gratitude-check/lights/glow.py OUT.json DIR/orb-held-px175.png DIR/orb-held-phone.png ...
# Step 4a passes when clippedDisc is under 5% of the orb's disc and radius_glow_halfway stays
# within +-5% across sharpness levels and the phone.
import sys, os, json, numpy as np
from PIL import Image
res = {}
def measure(path, scale, near=None):
    a = np.asarray(Image.open(path).convert("RGB")).astype(float)
    lum = a @ [0.299, 0.587, 0.114]
    white = a.min(axis=2) >= 250
    H, W = lum.shape
    if near:  # restrict search to a box (x0,y0,x1,y1) in CSS px
        x0, y0, x1, y1 = [int(v * scale) for v in near]
        m = np.zeros_like(white); m[y0:y1, x0:x1] = True; white &= m
    ys, xs = np.nonzero(white)
    if len(xs) == 0:
        cy, cx = np.unravel_index(np.argmax(lum), lum.shape); clipped = 0
    else:
        # the largest clump: take the median point of the white pixels
        cy, cx = int(np.median(ys)), int(np.median(xs)); clipped = len(xs)
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.hypot(yy - cy, xx - cx) / scale
    bg = np.median(lum[(r > 220) & (r < 260)]) if ((r > 220) & (r < 260)).any() else np.median(lum)
    prof = []
    for rr in range(0, 200, 2):
        ring = (r >= rr) & (r < rr + 2)
        prof.append(float(lum[ring].mean()) if ring.any() else 0)
    prof = np.array(prof)
    def reach(level):
        idx = np.nonzero(prof < level)[0]
        return int(idx[0] * 2) if len(idx) else 200
    return {"centre_css": [round(cx / scale), round(cy / scale)], "clippedWhite_css_px2": round(clipped / scale / scale), "clippedDisc_radius_css": round(float(np.sqrt(clipped / np.pi)) / scale, 1),
            "background": round(float(bg)), "radius_lum_above_200": reach(200), "radius_glow_halfway": reach((255 + bg) / 2), "radius_glow_10pct_over_bg": reach(bg + 0.1 * (255 - bg)), "profile_every2px": [round(v) for v in prof[:60]]}
if len(sys.argv) < 3:
    sys.exit("usage: glow.py OUT.json IMAGE[:SCALE[:x0,y0,x1,y1]] ...")
for spec in sys.argv[2:]:
    bits = spec.split(":")
    path = bits[0]
    scale = int(bits[1]) if len(bits) > 1 and bits[1] else (3 if "phone" in os.path.basename(path) else 2)
    box = [float(v) for v in bits[2].split(",")] if len(bits) > 2 else None
    res[os.path.splitext(os.path.basename(path))[0]] = measure(path, scale, box)
json.dump(res, open(sys.argv[1], "w"), indent=1)
for k, v in res.items(): print(k, {x: y for x, y in v.items() if x != "profile_every2px"})
