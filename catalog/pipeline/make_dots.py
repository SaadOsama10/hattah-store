"""The dots of the divider words: pendants trimmed at their own ring, and one real piece of the wooden puzzle (its printed cut line is followed). Nothing is redrawn."""
import sys, glob, cv2, numpy as np
from pathlib import Path
from PIL import Image
from pymatting import estimate_foreground_ml
R = Path(__file__).resolve().parent.parent; src = Path(sys.argv[1])
def save(a, f, n): ys, xs = np.where(a > .03); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1; Image.fromarray((np.dstack([f, a])[y0:y1, x0:x1].clip(0, 1) * 255).round().astype("uint8"), "RGBA").save(R / f"images/cut/{n}.png"); print(n, (x1 - x0, y1 - y0))
for n, top, keep in (("gold", .163, (.38, .66, .2)), ("steel", .268, (.3, .7, .30)), ("flag", .2, (0, 1, 0)), ("key", .215, (.33, .72, .27))):
    p = np.asarray(Image.open(src / f"pend-{n}.png")).astype(np.float64) / 255; h, w = p.shape[:2]; a = np.clip((p[..., 3] - .15) / .7, 0, 1); a[:int(h * top)] = 0; a[:int(h * keep[2]), :int(w * keep[0])] = 0; a[:int(h * keep[2]), int(w * keep[1]):] = 0
    k, lab, st, _ = cv2.connectedComponentsWithStats((a > .4).astype("uint8")); big = 1 + np.argmax(st[1:, 4]); a = a * cv2.dilate((lab == big).astype("uint8"), np.ones((5, 5))); a = cv2.GaussianBlur(a, (0, 0), .5); save(a, np.clip(estimate_foreground_ml(p[..., :3], a), 0, 1), "dot-" + n)
# the piece with the sun above the golden dome: traced on the cut line printed on the puzzle itself (e50d806b, photo 1)
from scipy.interpolate import CubicSpline
T = [(375,619),(430,619),(500,621),(560,623),(619,625),(618,660),(616,690),(608,703),(595,701),(575,692),(562,689),(545,694),(533,708),(531,724),(538,742),(552,752),(568,753),(585,746),(603,741),(612,746),(615,765),(615,795),(615,820),(575,819),(530,818),(515,821),(510,832),(516,846),(526,860),(523,875),(508,884),(490,886),(468,880),(456,868),(457,850),(470,833),(472,825),(460,817),(430,815),(369,813),(370,775),(368,745),(360,730),(345,733),(318,743),(300,738),(289,722),(290,702),(302,688),(318,684),(335,689),(350,699),(360,701),(369,692),(372,665)]
im = cv2.imread(glob.glob(str(R / "source/e50d806b/1.*"))[0])[:, :, ::-1]; x0, y0, k = 270, 600, 3; c = cv2.resize(im[y0:900, x0:640], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC).astype(np.float64) / 255; P = (np.array(T, float) - [x0, y0]) * k; C = np.vstack([P, P[:1]]); t = np.r_[0, np.cumsum(np.hypot(*np.diff(C, axis=0).T) ** .5)]; q = CubicSpline(t, C, bc_type="periodic")(np.linspace(0, t[-1], 1500))
a = np.zeros(c.shape[:2], np.uint8); cv2.fillPoly(a, [(q * 16).astype(int)], 255, cv2.LINE_AA, 4); a = cv2.GaussianBlur(a, (0, 0), 1).astype(np.float64) / 255; i = cv2.GaussianBlur(a, (0, 0), 5); lit = np.clip(i - np.roll(i, (7, 7), (0, 1)), -1, 1)[..., None]; save(a, c * (1 + lit * .9), "dot-puzzle")
