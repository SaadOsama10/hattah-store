"""Trimap from the first-pass mask -> closed-form matting on the ORIGINAL pixels -> edge colours re-estimated (no halo).
Usage: refine.py name[:band_px] ...  Hand-traced corrections live in outlines.json."""
import sys, json, cv2, numpy as np
from pathlib import Path
from PIL import Image
from pymatting import estimate_alpha_cf, estimate_foreground_ml
R = Path(__file__).resolve().parent.parent
OUT = json.loads((R / "pipeline/outlines.json").read_text())
def run(arg):
    name, band = (arg.split(":") + [""])[:2]; band = int(band or 5)
    im = np.asarray(Image.open(R / f".cache/crop/{name}.png").convert("RGB")) / 255.0
    m = np.asarray(Image.open(R / f".cache/mask/{name}.png").convert("L")) / 255.0
    o = OUT.get(name, {}); band = o.get("band", band); h, w = m.shape
    def fill(polys):  # hand-traced outline, smooth and antialiased
        c = np.zeros((h * 4, w * 4), "uint8")
        for p in polys: cv2.fillPoly(c, [(np.array(p) * 4).round().astype(int)], 255)
        return cv2.GaussianBlur(cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA), (0, 0), .8) / 255.0
    if "poly" in o: m = fill(o["poly"])
    if "solid" in o:  # pale goods on white paper: closed silhouette, no see-through cloth, smooth contour
        c = (m > o.get("low", .12)).astype("uint8")
        for x0, y0, x1, y1 in o.get("cut", []): c[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = 0
        for e in o.get("ellipse", []): cv2.ellipse(c, (int(e[0] * w), int(e[1] * h)), (int(e[2] * w), int(e[3] * h)), 0, 0, 360, 1, -1)
        for p in o.get("plus", []): cv2.fillPoly(c, [(np.array(p) / 100 * [w, h]).round().astype(int)], 1)
        el = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)); sm = o["solid"]
        if o.get("close"): c = cv2.copyMakeBorder(cv2.morphologyEx(cv2.copyMakeBorder(c, 90, 90, 90, 90, cv2.BORDER_CONSTANT), cv2.MORPH_CLOSE, el(o["close"])), 0, 0, 0, 0, cv2.BORDER_CONSTANT)[90:-90, 90:-90]
        if o.get("open"): c = cv2.morphologyEx(c, cv2.MORPH_OPEN, el(o["open"]))
        cs, _ = cv2.findContours(c, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cs = sorted(cs, key=cv2.contourArea)[::-1]; c = np.zeros_like(c); cv2.drawContours(c, [q for q in cs if cv2.contourArea(q) > .25 * cv2.contourArea(cs[0])], -1, 1, -1)
        g = cv2.GaussianBlur(c.astype(np.float32), (0, 0), sm); m = cv2.GaussianBlur((g > .5 + o.get("in", .12)).astype(np.float32), (0, 0), .9); band = 0
    if "pct" in o: m = fill([[[x / 100 * w, y / 100 * h] for x, y in p] for p in o["pct"]]); band = 0
    if "hole" in o:  # studio background seen through the object
        d = np.abs(im - np.median(im[:20].reshape(-1, 3), 0)).max(2)
        n, lab, st, _ = cv2.connectedComponentsWithStats(((d < o["hole"][0]) & (m > .5)).astype("uint8"))
        for i in range(1, n):
            if st[i, 4] > (o["hole"] + [1500])[1]:
                m[lab == i] = 0
                if len(o["hole"]) > 1: continue
                near = cv2.dilate((lab == i).astype("uint8"), np.ones((31, 31))) > 0  # the soft grey shadow inside the opening goes too
                m[near & (im.max(2) - im.min(2) < .13) & (im.min(2) > .4)] = 0
    if "dark" in o:  # dark garment on a pale wall: luminance decides; the pale wooden hanger comes from the first pass
        lo, hi = o["dark"]; y = im.mean(2); t = np.clip((hi - y) / (hi - lo), 0, 1)
        solid = cv2.morphologyEx((t > .5).astype("uint8"), cv2.MORPH_CLOSE, np.ones((9, 9)))
        cs, _ = cv2.findContours(solid, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); body = np.zeros_like(solid)
        cv2.drawContours(body, [max(cs, key=cv2.contourArea)], -1, 1, -1)
        ys = np.where(body.any(1))[0][0]; hang = m.copy(); hang[ys + 40:] = 0
        m = np.maximum(body.astype(float), hang)
        if o.get("hook"):  # thin metal hook of the hanger
            xs = np.where(hang[:ys].max(0) > .5)[0]; cx = (xs.min() + xs.max()) // 2; bgc = np.median(y[:15, cx - 90:cx + 90])
            hk = np.zeros_like(m); hk[:ys, cx - 70:cx + 70] = np.clip((bgc - .035 - y[:ys, cx - 70:cx + 70]) / .2, 0, 1); hook = hk
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * max(band, 1) + 1,) * 2)
    fg, bg = cv2.erode((m > .95).astype("uint8"), k), cv2.dilate((m > .05).astype("uint8"), k)
    tri = np.full(m.shape, .5); tri[fg > 0] = 1; tri[bg == 0] = 0
    a = estimate_alpha_cf(im, tri) if band else m
    a = np.clip((a - .06) / .88, 0, 1)
    if "add" in o: a = np.maximum(a, fill(o["add"]))
    for x0, y0, x1, y1 in o.get("pocket", []):  # tiny enclosed pieces of white background
        z = im[y0:y1, x0:x1]; white = np.clip((z.min(2) - .55) / .2, 0, 1) * (z.max(2) - z.min(2) < .12)
        a[y0:y1, x0:x1] *= 1 - cv2.dilate(white.astype(np.float32), np.ones((3, 3)))
    if "hook" in o: a = np.maximum(a, hook)
    f = np.clip(estimate_foreground_ml(im, a), 0, 1)
    ys, xs = np.where(a > .02); y0, y1, x0, x1 = max(ys.min() - 6, 0), ys.max() + 7, max(xs.min() - 6, 0), xs.max() + 7
    Image.fromarray((np.dstack([f, a])[y0:y1, x0:x1] * 255).round().astype("uint8"), "RGBA").save(R / f"images/cut/{name}.png")
    return name, (x1 - x0, y1 - y0)
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(run, sys.argv[1:]): print(*r, flush=True)
