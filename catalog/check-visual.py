"""Contrast test for every page whose photographs share one flat colour: the page background is amplified x25; a halo, seam or stain would show as a stripe. Also decodes QR codes."""
import json, glob, cv2, numpy as np
from pathlib import Path
R = Path(__file__).resolve().parent; S = json.loads((R / "scenes.json").read_text()); B = 3; K = 10
for n, sc in S.items():
    if "flat" not in sc["bg"]: continue
    im = cv2.imread(str(R / f"images/scenes/{n}.jpg")).astype(np.float32); c = sc["bg"]["flat"]; c = np.array([int(c[i:i + 2], 16) for i in (5, 3, 1)], np.float32); d = np.abs(im - c).max(2)
    m = cv2.imread(str(R / f"images/scenes/{n}-mask.png"), cv2.IMREAD_UNCHANGED); m = m[..., 0]; far = cv2.dilate((m > 20).astype("uint8"), np.ones((25, 25))) == 0
    cv2.imwrite(str(R / f"out/contrast-{n}.jpg"), cv2.resize(255 - np.clip(d * 25, 0, 255), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)); print(n, "stray background pixels:", f"{(d[far] > 4).mean() * 100:.3f}%")
for f in sorted(glob.glob(str(R / "out/pages/*.jpg"))):
    a = cv2.imread(f); h, w = a.shape[:2]
    for box in (a, a[int(h * .72):, int(w * .8):], a[int(h * .72):, :int(w * .2)]):
        t = cv2.QRCodeDetector().detectAndDecode(cv2.copyMakeBorder(cv2.resize(box, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(218, 235, 244)))[0]
        if t: print(Path(f).name, "QR ->", t); break
