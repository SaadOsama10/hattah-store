"""Straight-edged products (framed pieces, boxes): rough corners in % (quads.json) -> every side snapped to the real edge -> outlines.json."""
import json, glob, cv2, numpy as np
from pathlib import Path
from PIL import Image, ImageOps
R = Path(__file__).resolve().parent.parent; Q = json.loads((R / "pipeline/quads.json").read_text()); of = R / "pipeline/outlines.json"; O = json.loads(of.read_text())
def fit(name, q):
    im = np.asarray(ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{name.replace('-', '/')}.*"))[0])).convert("RGB")).astype(np.float32); h, w = im.shape[:2]
    lab = cv2.GaussianBlur(cv2.cvtColor(im / 255, cv2.COLOR_RGB2LAB), (0, 0), 1.2); P = np.array(q) / 100 * [w, h]; c = P.mean(0); lines = []; R_ = .016 * max(w, h)
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]; t = (b - a) / np.linalg.norm(b - a); n = np.array([-t[1], t[0]]); n = n if n @ ((a + b) / 2 - c) > 0 else -n
        s = np.linspace(.08, .92, 90); o = np.arange(-R_, R_, .5); X = a + s[:, None, None] * (b - a) + o[None, :, None] * n
        v = cv2.remap(lab, X[..., 0].astype(np.float32), X[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); g = np.linalg.norm(v[:, 4:] - v[:, :-4], axis=2); oo = o[2:-2]
        # best straight line = largest summed edge strength over (offset, tilt)
        best = (-1, 0, 0)
        for d0 in np.arange(-R_ * .9, R_ * .9, .75):
            for d1 in np.arange(d0 - R_ * .6, d0 + R_ * .6, .75):
                k = np.clip(((d0 + (d1 - d0) * s - oo[0]) / .5).round().astype(int), 0, len(oo) - 1); sc = np.minimum(g[np.arange(90), k], 25).mean() * (1 + .12 * (d0 + d1) / 2 / R_)
                if sc > best[0]: best = (sc, d0, d1)
        ins = 1.0; lines.append((a + n * (best[1] - ins), b + n * (best[2] - ins)))
    out = []
    for i in range(len(P)):
        (a, b), (c_, d) = lines[i - 1], lines[i]; u, v = b - a, d - c_; k = ((c_ - a)[0] * v[1] - (c_ - a)[1] * v[0]) / (u[0] * v[1] - u[1] * v[0]); out.append(np.round(a + k * u, 1).tolist())
    return out
for n, q in Q.items():
    if n in O and O[n].get("from") == q: continue
    O[n] = {"band": 0, "poly": [fit(n, q)], "from": q}; print(n, O[n]["poly"][0])
of.write_text(json.dumps(O))
