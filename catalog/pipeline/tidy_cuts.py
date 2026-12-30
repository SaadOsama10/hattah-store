"""Local clean-up of existing cut-outs (no redraw): light studio slivers left on the outline of DARK garments go transparent, faint hanger wires above the wood are trimmed
(a clear steel hook is drawn on the rope), stray blobs under a hem are removed. Output: images/cut/<name>-t.png"""
import cv2, numpy as np
from pathlib import Path
C = Path(__file__).resolve().parent.parent / "images/cut"
def go(n, dark=False, wire=False, hem=None):
    a = cv2.imread(str(C / f"{n}.png"), -1); al = a[..., 3].copy(); k = np.ones((3, 3), np.uint8)
    if hem: al[int(hem[1] * a.shape[0]):, int(hem[0] * a.shape[1]):int(hem[2] * a.shape[1])] = 0
    if dark:
        lum = a[..., :3].max(2).astype(int); sat = lum - a[..., :3].min(2)
        for _ in range(26):  # peel only light neutral pixels that touch the outside
            out = cv2.dilate((al < 90).astype(np.uint8), k) > 0; m = out & (al > 0) & (lum > 105) & (sat < 40)
            m[:int(a.shape[0] * (.12 if wire else 0))] = False
            if not m.any(): break
            al[m] = 0
    if wire:
        row = (al > 128).sum(1); top = int(np.argmax(row > a.shape[1] * .05)); al[:top] = 0
    b = (al > 100).astype(np.uint8); cnt, lab, st, _ = cv2.connectedComponentsWithStats(b); al[(lab != 1 + np.argmax(st[1:, 4])) & (al > 100)] = 0
    s = cv2.GaussianBlur(al, (0, 0), .7); al = np.minimum(al, np.clip(s.astype(int) * 1.0, 0, 255).astype(np.uint8)); a[..., 3] = al; ys, xs = np.where(al > 8); a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; cv2.imwrite(str(C / f"{n}-t.png"), a); print(n, a.shape)
for n in ("9de0779e-1", "9de0779e-2", "345bbd25-2", "495de6f1-4", "13512047-2", "31db6155-4", "1ba02983-1", "1ba02983-2", "4d33bbab-3"): go(n, dark=True)
for n in ("6bc223aa-1", "54709828-1", "63746db8-1"): go(n, dark=True, wire=True)
go("345bbd25-4", hem=(.5, .953, .72)); go("495de6f1-2", hem=(.5, .953, .72))
