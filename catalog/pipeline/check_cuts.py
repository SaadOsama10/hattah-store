"""Automatic cut check against the original photo: solid body, no unexpected holes, nothing missing (independent BiRefNet silhouette). Results cached in data/cut-check.json."""
import json, sys, cv2, numpy as np, hashlib
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent)); import birefnet as B, cut as C
R = C.R; D = json.loads((R / "data/display.json").read_text()); O = json.loads((R / "pipeline/outlines.json").read_text()); main = R / "data/cut-check.json"; res = json.loads(main.read_text()) if main.exists() else {}; s = None
I, N = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (0, 1); cf = main if N == 1 else R / f".cache/cut-check-{I}.json"
for k in sorted({v["cut"] for v in D.values() if isinstance(v, dict) and "cut" in v})[I::N]:
    f = R / f"images/cut/{k}.png"; h = hashlib.md5(f.read_bytes()).hexdigest()
    if res.get(k, {}).get("hash") == h: continue
    s = s or B.session("gen"); a = np.asarray(Image.open(f))[..., 3] / 255.0; pic = R / f".cache/crop/{k}.png"
    rgb = np.asarray(Image.open(pic).convert("RGB")) if pic.exists() else C.load(k.replace("-", "/")); m = B.predict(s, rgb) > .5
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype("uint8")); m = np.isin(lab, [i for i in range(1, n) if st[i, 4] > .02 * st[1:, 4].max()]); ys, xs = np.where(m)
    b = (a > .5).astype("uint8"); cs, _ = cv2.findContours(b, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); full = np.zeros_like(b); cv2.drawContours(full, cs, -1, 1, -1); core = cv2.erode(full, np.ones((13, 13))) > 0
    res[k] = {"hash": h, "see_through_pct": round(100 * float((a[core] < .98).mean()), 2), "holes_pct": round(100 * float(1 - b.sum() / full.sum()), 2), "area_vs_reference": round(float(b.sum() / m.sum()), 3), "w_h_vs_reference": [round(float(np.where(b)[1].max() - np.where(b)[1].min()) / float(xs.max() - xs.min()), 3), round(float(np.where(b)[0].max() - np.where(b)[0].min()) / float(ys.max() - ys.min()), 3)]}
    d = cv2.distanceTransform(cv2.copyMakeBorder(b, 1, 1, 1, 1, cv2.BORDER_CONSTANT), cv2.DIST_L2, 5)[1:-1, 1:-1]; c = np.asarray(Image.open(f))[..., :3].astype(np.float32) / 255; w = ((d > 10) & (d < 20)).astype(np.float32)
    inner = cv2.blur(c * w[..., None], (41, 41)) / np.maximum(cv2.blur(w, (41, 41)), 1e-3)[..., None]; pale = (c.min(2) > .72) & (c.max(2) - c.min(2) < .14) & ((c - inner).mean(2) > .3) & (d > 0) & (d < 7)
    n, _, st, _ = cv2.connectedComponentsWithStats(pale.astype("uint8")); res[k]["rim_remnant_px"] = int(st[1:, 4].max()) if n > 1 else 0
    r = res[k]; bad = r["rim_remnant_px"] > 40 or r["see_through_pct"] > .3 or abs(r["area_vs_reference"] - 1) > .03 or max(abs(v - 1) for v in r["w_h_vs_reference"]) > .03
    print("LOOK" if bad else "ok  ", k, {x: y for x, y in r.items() if x != "hash"}, flush=True); cf.write_text(json.dumps(res, indent=0))
