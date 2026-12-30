"""One-pass product cut: BiRefNet-general mask -> opaque body, soft edge, old background colour removed from the rim.
Usage: cut.py id8/n ...   -> images/cut/id8-n.png. Existing cuts are only redone when named here."""
import sys, glob, cv2, numpy as np, warnings
from pathlib import Path
from PIL import Image, ImageOps
sys.path.insert(0, str(Path(__file__).parent)); import birefnet as B
from pymatting import estimate_foreground_ml
R = Path(__file__).resolve().parent.parent
def load(key):
    a = ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{key}.*"))[0])).convert("RGBA"); b = Image.new("RGBA", a.size, "white"); b.alpha_composite(a); return np.asarray(b.convert("RGB"))
def main(keys):
    s = B.session("gen")
    for key in keys:
        rgb = load(key); m = B.predict(s, rgb); k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
        n, lab, st, _ = cv2.connectedComponentsWithStats((m > .5).astype("uint8")); keep = np.isin(lab, [i for i in range(1, n) if st[i, 4] > .02 * st[1:, 4].max()]).astype("uint8")
        a = np.clip((m - .12) / .76, 0, 1) * (cv2.dilate(keep, k) > 0)
        a[cv2.erode(cv2.morphologyEx(keep, cv2.MORPH_CLOSE, k), k) > 0] = 1  # the body is solid
        a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), .6); a = np.clip((a - .1) / .85, 0, 1).astype(np.float64)
        f = np.clip(estimate_foreground_ml(rgb / 255.0, a), 0, 1); ys, xs = np.where(a > .02); y0, y1, x0, x1 = max(ys.min() - 4, 0), ys.max() + 5, max(xs.min() - 4, 0), xs.max() + 5
        Image.fromarray((np.dstack([f, a])[y0:y1, x0:x1] * 255).round().astype("uint8"), "RGBA").save(R / f"images/cut/{key.replace('/', '-')}.png")
        e = [n for n, v in dict(top=a[0], bottom=a[-1], left=a[:, 0], right=a[:, -1]).items() if v.max() > .5]; print(key, "touches photo edge: " + ",".join(e) if e else "ok", flush=True)
if __name__ == "__main__": main(sys.argv[1:])
