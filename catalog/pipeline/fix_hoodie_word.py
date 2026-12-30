"""One-off: the word on the BLACK hoodie (bbb813ed, photo 3) is printed black on black. Its shape is taken from the white hoodie (photo 1) as a mask, only the word's own pixels become ivory,
keeping the cloth's folds and grain. Nothing else in the artwork is touched. Output: images/fixed/bbb813ed-3.jpg"""
import cv2, numpy as np
from pathlib import Path
R = Path(__file__).resolve().parent.parent; a = cv2.imread(str(R / "source/bbb813ed/1.jpg")).astype(np.float32); b = cv2.imread(str(R / "source/bbb813ed/3.jpg")).astype(np.float32); out = b.copy()
IV = np.array([206, 222, 231], np.float32)  # BGR ivory
def word(box, poly, up, t=(0, 0), kind=cv2.MOTION_AFFINE):
    global out
    x0, y0, x1, y1 = box; A, Bk = [cv2.resize(i[y0:y1, x0:x1], None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC) for i in (a, b)]; g = cv2.cvtColor(A, cv2.COLOR_BGR2GRAY); sat = A.max(2) - A.min(2); bg = cv2.GaussianBlur(cv2.dilate(g, np.ones((9 * up, 9 * up))), (0, 0), 6 * up)
    m = np.clip((bg - g) / (bg - 34), 0, 1); P = np.zeros(g.shape, np.uint8); cv2.fillPoly(P, [np.int32((np.array(poly) - [x0, y0]) * up)], 1); m = m * P; m[(sat > 42) & (m < .8)] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats((m > .5).astype(np.uint8)); keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, 4] > 14 * up * up: keep[lab == i] = 1
    m = m * cv2.dilate(keep, np.ones((3, 3), np.uint8), iterations=max(up // 2, 1))
    gb = cv2.cvtColor(Bk, cv2.COLOR_BGR2GRAY); dk = np.clip((cv2.GaussianBlur(cv2.dilate(gb, np.ones((5 * up, 5 * up))), (0, 0), 5 * up) - gb) / 14, 0, 1); W = np.array([[1, 0, t[0] * up], [0, 1, t[1] * up]], np.float32); near = cv2.dilate(keep, np.ones((5 * up, 5 * up))).astype(np.uint8)
    cc, W = cv2.findTransformECC(cv2.GaussianBlur(dk.astype(np.float32), (0, 0), up * .6), cv2.GaussianBlur(m.astype(np.float32), (0, 0), up * .6), W, kind, (3, 200, 1e-6), near, 5); print("alignment", round(cc, 3), W.round(3).tolist())
    m = cv2.warpAffine(m, W, (m.shape[1], m.shape[0]), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); m = np.clip(m * 1.12, 0, 1) * np.clip((105 - cv2.GaussianBlur(gb, (0, 0), up * .4)) / 25, 0, 1)
    M = cv2.resize(m, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA); D = b[y0:y1, x0:x1]; hole = (cv2.dilate(M, np.ones((3, 3))) > .06).astype(np.uint8); cloth = cv2.inpaint(D.astype(np.uint8), hole, 5, cv2.INPAINT_TELEA).astype(np.float32)
    gd = cv2.cvtColor(cloth, cv2.COLOR_BGR2GRAY); fold = cv2.GaussianBlur(gd, (0, 0), 7); fold = (fold / np.median(fold)) ** .55; aa = cv2.cvtColor(D, cv2.COLOR_BGR2GRAY); grain = (aa - cv2.GaussianBlur(aa, (0, 0), 1.6)) * cv2.erode((M > .9).astype(np.float32), np.ones((3, 3))); yy, xx = np.mgrid[0:D.shape[0], 0:D.shape[1]]; rng = np.random.default_rng(2); knit = cv2.GaussianBlur(rng.normal(0, 1, D.shape[:2]).astype(np.float32), (0, 0), sigmaX=.5, sigmaY=1.1) * 7
    tone = np.clip(fold, .8, 1.12) * (1 + np.clip(grain * 1.6 + knit, -14, 12) / 255); ink = np.clip(IV * tone[..., None], 0, 255); a_ = (M * .97)[..., None]; base = cloth * hole[..., None] + D * (1 - hole[..., None]); out[y0:y1, x0:x1] = base * (1 - a_) + ink * a_
word((1285, 935, 1625, 1065), [(1290, 958), (1346, 958), (1352, 985), (1378, 985), (1392, 976), (1410, 988), (1435, 975), (1441, 956.4), (1464, 956.4), (1470, 970), (1545, 970), (1547, 945), (1565, 945), (1572, 958), (1583, 953), (1594, 965), (1590, 974), (1601, 984), (1601, 1010), (1590, 1025), (1500, 1033), (1438, 1040), (1436, 1060), (1342, 1060), (1342, 1048), (1290, 1046)], 4)
word((605, 690, 725, 745), [(614, 704), (628, 704), (629, 709.5), (634, 712.5), (641.6, 712.5), (641.6, 709.5), (655, 709), (660, 703.7), (667.6, 703.7), (669, 706), (690, 706), (692, 701), (698, 701), (700, 704), (706, 704), (708.5, 709), (710.5, 712), (710.5, 721), (708, 724.5), (676, 728), (661, 728), (660, 735), (628, 735), (614, 728)], 8, (-.6, -1), cv2.MOTION_EUCLIDEAN)
(R / "images/fixed").mkdir(exist_ok=True); cv2.imwrite(str(R / "images/fixed/bbb813ed-3.jpg"), out.clip(0, 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, 0x111111])
d = np.abs(out - b).max(2) > 0; print("changed pixels", int(d.sum()), "outside the two word boxes", int(d.sum() - d[935:1065, 1285:1625].sum() - d[690:745, 605:725].sum()))
