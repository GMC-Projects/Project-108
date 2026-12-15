# Pixel difference between two sets of stills (stills/fixed.mjs, lights/shoot.mjs): for every PNG
# in both folders, how many pixels differ and by how much, and a sheet per still: A | B | the mask
# of differing pixels (white: over --tol levels in any channel) | the difference times --gain.
# With --lights DIR (stills of B with the lights hidden, stills/fixed.mjs --hide lights), the mask
# is split: red where the pixel differs and the lights touch it (B and B-without-lights differ
# there), white where it differs and no light does. "Outside" counts the white: what changed that
# is not the lights' glow. --lights-a DIR (A's stills with the lights hidden) adds where A's
# lights touched: a glow that reaches less far than it did changes pixels only A's lights lit.
#   python3 -I scripts/gratitude-check/stills/diff.py A_DIR B_DIR OUT_DIR [--tol 2] [--gain 4] [--lights DIR] [--lights-a DIR]
import sys, os, json, numpy as np
from PIL import Image

args = sys.argv[1:]
opt = {"--tol": "2", "--gain": "4", "--lights": None, "--lights-a": None}
pos = []
i = 0
while i < len(args):
    if args[i] in opt:
        opt[args[i]] = args[i + 1]; i += 2
    else:
        pos.append(args[i]); i += 1
if len(pos) != 3:
    sys.exit(__doc__ or "usage: diff.py A_DIR B_DIR OUT_DIR [--tol 2] [--gain 4] [--lights DIR]")
A, B, OUT = pos
tol, gain, L, LA = int(opt["--tol"]), float(opt["--gain"]), opt["--lights"], opt["--lights-a"]
os.makedirs(OUT, exist_ok=True)
load = lambda p: np.asarray(Image.open(p).convert("RGB")).astype(np.int16)
res = {}
for name in sorted(f for f in os.listdir(A) if f.endswith(".png") and os.path.exists(os.path.join(B, f))):
    a, b = load(os.path.join(A, name)), load(os.path.join(B, name))
    if a.shape != b.shape:
        res[name] = {"error": f"sizes differ {a.shape} {b.shape}"}; continue
    d = np.abs(a - b).max(axis=2)
    diff = d > tol
    r = {"pixels": int(d.size), "differ": int(diff.sum()), "share": round(float(diff.mean()), 5), "max": int(d.max())}
    mask = np.zeros(a.shape, np.uint8)
    mask[diff] = 255
    if L and os.path.exists(os.path.join(L, name)):
        lit = np.abs(b - load(os.path.join(L, name))).max(axis=2) > tol
        if LA and os.path.exists(os.path.join(LA, name)):
            lit |= np.abs(a - load(os.path.join(LA, name))).max(axis=2) > tol
        # (a light's glow reaches a little past where it shows over 2 levels: grown by 3 px)
        from PIL import ImageFilter
        lit = np.asarray(Image.fromarray((lit * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
        out = diff & ~lit
        r.update({"lit": int(lit.sum()), "outside": int(out.sum()), "outsideMax": int(d[out].max()) if out.any() else 0})
        mask[diff & lit] = (255, 40, 40)
    res[name] = r
    amp = np.clip(np.abs(a - b) * gain, 0, 255).astype(np.uint8)
    h, w = a.shape[:2]
    sheet = Image.new("RGB", (w * 4, h))
    for k, im in enumerate([a.astype(np.uint8), b.astype(np.uint8), mask, amp]):
        sheet.paste(Image.fromarray(im), (k * w, 0))
    k = 1600 / sheet.width
    sheet.resize((1600, int(h * k))).save(os.path.join(OUT, name.replace(".png", ".jpg")), quality=88)
    print(name, r)
json.dump(res, open(os.path.join(OUT, "diff.json"), "w"), indent=1)
