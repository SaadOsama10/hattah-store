"""One rope for the whole catalogue. The pages are stacked vertically (page i starts at y = i*210 mm); every page only adds way-points, the curve is ONE C2 spline
through all of them, so it cannot break at a page edge. The rope is rendered as a lit three-strand cord: height field + fibres -> normals -> light from the upper left.
Its shadow moves away and softens with the height z (mm) above the surface. Input: data/stage.json (written by build.mjs). Output: images/pages/<id>.jpg
Usage: rope.py [page-id ...]"""
import json, sys, hashlib, cv2, numpy as np
from pathlib import Path
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
R = Path(__file__).resolve().parent.parent; K, B, PW, PH, SS = 10, 3, 297, 210, 2; W, H = (PW + 2 * B) * K, (PH + 2 * B) * K; ROPE = 2.7; STEP = .1
LIGHT = np.array([-.50, -.58, .64]); LIGHT /= np.linalg.norm(LIGHT); TERRA = (.755, .482, .285)
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s) if s > .3 else a
hexc = lambda c: tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))
def tile():
    """Straight cord, one lay long: u along (0..1 = one strand pitch), v across (-1..1). Returns height, albedo factor, occlusion."""
    rng = np.random.default_rng(4); U, V = 720, 200; n = 6; u = (np.arange(U * n) / U)[None]; v = np.linspace(-1, 1, V)[:, None]
    ph = u + .62 * np.arcsin(np.clip(v, -1, 1)) / (np.pi / 2) * .9; f = ph % 1; bump = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1)); base = np.sqrt(np.clip(1 - v * v, 0, 1))
    h = base * (.80 + .20 * bump) + .13 * bump  # yarn fibres run along each strand, twisted the other way
    g = rng.normal(0, 1, (V, U * n)).astype(np.float32); fib = np.zeros_like(g)
    for k in (5, 9): a = cv2.GaussianBlur(np.tile(rng.normal(0, 1, (400, 1)).astype(np.float32), (1, 8)), (0, 0), .8)[:, 0]; idx = ((ph * k * 9 + v * k * 5.5 + .25 * np.sin(u * 6.283 * 2 / n + k)) % 400); fib += np.interp(idx, np.arange(400), a, period=400).astype(np.float32)
    fib = fib / fib.std(); g = cv2.GaussianBlur(g, (0, 0), 1.1); g /= g.std(); h = h + .006 * fib * bump
    return h.astype(np.float32), (1 + .042 * fib + .015 * g).astype(np.float32), (.36 + .64 * np.clip(bump * 1.5, 0, 1) ** .8).astype(np.float32), n
def yarns():
    """Extra close-up detail for the thick writing rope: every strand is spun from yarns with their own grooves and hairs."""
    rng = np.random.default_rng(9); U, V, n = 720, 200, 6; u = (np.arange(U * n) / U)[None]; v = np.linspace(-1, 1, V)[:, None]; ph = u + .62 * np.arcsin(np.clip(v, -1, 1)) / (np.pi / 2) * .9; f = ph % 1; bump = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1)); q = 6 * f + 1.5 * v + .10 * np.sin(u * 2 * np.pi * 2 + v * 3); a = np.abs((q % 1) * 2 - 1); yarn = 1 - a ** 2.6
    tone = rng.normal(0, 1, 97)[(np.floor(q) + 13 * np.floor(ph)).astype(int) % 97]; hair = cv2.GaussianBlur(rng.normal(0, 1, (V, U * n)).astype(np.float32), (0, 0), sigmaX=9, sigmaY=.9); hair /= hair.std(); return (.055 * yarn * bump + .008 * hair).astype(np.float32), ((.78 + .24 * yarn) * (1 + .035 * tone + .06 * hair)).astype(np.float32)
YH, YA = yarns(); HT, AL, AO, NT = tile(); GU = np.gradient(HT, axis=1); GV = np.gradient(HT, axis=0); YU = np.gradient(YH, axis=1); YV = np.gradient(YH, axis=0)
def curve(pts, smooth=1.6):
    """Control points {x,y,z,w,b} -> evenly spaced samples."""
    P = np.array([[p["x"], p["y"], p.get("z", .4), p.get("w", ROPE)] for p in pts], float); b = np.array([p.get("b", 0) for p in pts]); keep = np.r_[True, np.hypot(*np.diff(P[:, :2], axis=0).T) > .05]; P, b = P[keep], b[keep]
    t = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T) ** .5)]  # centripetal: no overshoot
    q = np.linspace(0, t[-1], int(t[-1] * 60) + 50) if t[-1] < 40 else np.linspace(0, t[-1], int(t[-1] * 40)); C = CubicSpline(t, P[:, :2], bc_type="natural")(q) if len(P) > 2 else np.stack([np.interp(q, t, P[:, i]) for i in (0, 1)], 1)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(C, axis=0).T))]; S = np.arange(0, s[-1], STEP); tq = np.interp(S, s, q); xy = np.stack([np.interp(S, s, C[:, i]) for i in (0, 1)], 1)
    if smooth: e = xy[[0, -1]].copy(); xy = gaussian_filter1d(xy, smooth / STEP, axis=0, mode="nearest"); xy[0], xy[-1] = e
    z = gaussian_filter1d(np.interp(tq, t, P[:, 2]), 3 / STEP if smooth else 1, mode="nearest"); w = gaussian_filter1d(np.interp(tq, t, P[:, 3]), 2 / STEP if smooth else 1, mode="nearest")
    bb = b[np.clip(np.searchsorted(t, tq, "right") - 1, 0, len(b) - 1)]; d = np.gradient(xy, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    return dict(xy=xy, s=S, z=z, w=w, b=bb, t=d, lay=np.cumsum(STEP / (w * .92)))
def cut(c, y0, m=14):
    k = (c["xy"][:, 1] > y0 - m) & (c["xy"][:, 1] < y0 + PH + m); r = {n: a[k] for n, a in c.items()}; r["xy"] = r["xy"] - [0, y0]; return r
class Layer:
    """Premultiplied RGBA at SS times the page resolution."""
    def __init__(s): s.rgb = np.zeros((H * SS, W * SS, 3), np.float32); s.a = np.zeros((H * SS, W * SS), np.float32)
    def down(s): return cv2.resize(s.rgb, (W, H), interpolation=cv2.INTER_AREA), cv2.resize(s.a, (W, H), interpolation=cv2.INTER_AREA)
def paint(lay, c, colour=TERRA, sel=None, order=None, plain=False):
    k = K * SS; xy = (c["xy"] + B) * k; n = len(xy); ch = int(4 / STEP); col = np.array(colour, np.float32); idx = np.arange(n) if sel is None else np.where(sel)[0]
    if not len(idx): return
    allt = cKDTree(c["xy"]); chunks = [np.array(a) for a in np.split(idx, np.where(np.diff(idx) > 1)[0] + 1)]; parts = [a[i:i + ch] for a in chunks for i in range(0, len(a), ch)]; parts.sort(key=lambda a: (round(float(c["z"][a].mean()) * 2), a[0]))
    for a in parts:
        lo, hi = max(a[0] - 14, 0), min(a[-1] + 15, n); r = c["w"][a].max() * k / 2 + 3; p = xy[a]; x0, y0 = np.floor(p.min(0) - r).astype(int); x1, y1 = np.ceil(p.max(0) + r).astype(int); x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W * SS), min(y1, H * SS)
        if x1 <= x0 or y1 <= y0: continue
        Y, X = np.mgrid[y0:y1, x0:x1]; Q = np.stack([X.ravel(), Y.ravel()], 1) + .5; d, j = cKDTree(xy[lo:hi]).query(Q, distance_upper_bound=r); ok = np.isfinite(d); ok[ok] = (j[ok] + lo >= a[0]) & (j[ok] + lo <= a[-1])
        if not ok.any(): continue
        Q, j = Q[ok], j[ok] + lo; T = c["t"][j]; D = Q - xy[j]; along = (D * T).sum(1) / k; off = D[:, 0] * -T[:, 1] + D[:, 1] * T[:, 0]; hw = c["w"][j] * k / 2; v = off / hw; u = (c["lay"][j] + along / (c["w"][j] * .92)) % NT
        ui = (u * 720).astype(int) % HT.shape[1]; sb = AO[np.where(v < 0, 6, 193), ui]; al = np.clip((.93 + .07 * sb - np.abs(v)) * hw + .5, 0, 1); ends = np.where((j == 0) | (j == n - 1), np.clip(1 - np.abs(along) * k / 3, 0, 1), 1); al = al * ends
        vi = (np.clip(v, -1, 1) * 99.5 + 100).astype(int).clip(0, 199); fat = np.clip((c["w"][j] - 3) / 1.6, 0, 1); gu, gv = (GU[vi, ui] + fat * YU[vi, ui]) * 720 / 1.84, (GV[vi, ui] + fat * YV[vi, ui]) * 100  # height is in half-widths
        gu = np.clip(gu, -3, 3); gv = np.clip(gv, -4, 4); nx, ny = -(gu * T[:, 0] - gv * T[:, 1]), -(gu * T[:, 1] + gv * T[:, 0]); nz = np.ones_like(nx); ln = np.sqrt(nx * nx + ny * ny + 1); L = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / ln
        half = LIGHT + [0, 0, 1]; half = half / np.linalg.norm(half); sp = np.clip((nx * half[0] + ny * half[1] + nz * half[2]) / ln, 0, 1) ** 22; lit = .34 + .86 * np.clip(L * .82 + .18, 0, 1.2)
        ao = AO[vi, ui]; f = AL[vi, ui] * (1 - fat + fat * YA[vi, ui]) * ao * lit
        # another turn of the rope lying above this one darkens it
        pos = c["xy"][j]; P_ = Q / k - B - np.array([.55, .7]); nb = allt.query(P_, k=1)[1]; dd = np.hypot(*(c["xy"][nb] - P_).T); up = (np.abs(nb - j) > 60) & (c["z"][nb] > c["z"][j] + .4); f = f * np.where(up, 1 - .5 * np.clip(1.5 - dd / (c["w"][nb] * .62), 0, 1), 1)
        rgb = col[None] * f[:, None] * np.array([1.05, 1, .92]) + (sp * (1 - .75 * fat))[:, None] * .10 * np.array([1, .9, .74]); rgb = rgb + (1 - ao)[:, None] * col[None] * np.array([.16, .07, .03]); rgb = np.clip(rgb, 0, 1)
        yy, xx = (Q[:, 1] - .5).astype(int), (Q[:, 0] - .5).astype(int); al = al.astype(np.float32)[:, None]; lay.rgb[yy, xx] = lay.rgb[yy, xx] * (1 - al) + rgb.astype(np.float32) * al; lay.a[yy, xx] = lay.a[yy, xx] * (1 - al[:, 0]) + al[:, 0]
def fuzz(lay, c, colour, sel):
    """Loose hairs on the outline of the thick rope."""
    ok = np.where((c["w"] > 3.4) & (sel if sel is not None else True))[0]
    if len(ok) < 20: return
    rng = np.random.default_rng(5); k = K * SS; m = np.zeros_like(lay.a); pick = rng.choice(ok, min(int(len(ok) * .55), 9000))
    for i in pick:
        t = c["t"][i]; nn = np.array([-t[1], t[0]]) * rng.choice([-1, 1]); p = c["xy"][i] + nn * c["w"][i] * .47; L = rng.uniform(.35, 1.15); d = t * rng.choice([-1, 1]) * .9 + nn * rng.uniform(.15, .65); q = p + d * L * .55 + nn * rng.uniform(-.05, .1); e = p + d * L; cv2.polylines(m, [((np.array([p, q, e]) + B) * k * 16).astype(np.int32)], False, float(rng.uniform(.25, .6)), 1, cv2.LINE_AA, 4)
    m = m * (1 - lay.a); col = np.array(colour, np.float32) * .92; lay.rgb += col * m[..., None]; lay.a += m
def shadow(c, sel=None, k=1.0):
    """Darkness 0..1 at page resolution: the higher the rope, the further, softer and fainter."""
    Z = np.array([0, 1, 2.5, 5, 8, 12, 17]); out = np.zeros((H, W), np.float32); z = np.clip(c["z"], 0, 17); q = np.interp(z, Z, np.arange(len(Z))); jump = np.r_[False, np.hypot(*np.diff(c["xy"], axis=0).T) > 1]; inc = np.ones(len(z), bool) if sel is None else sel
    for i, zz in enumerate(Z):
        wt = np.clip(1 - np.abs(q - i), 0, 1) * inc
        if not wt.any(): continue
        m = np.zeros((H, W), np.float32); dx, dy = .35 + .52 * zz, .5 + .72 * zz; P = ((c["xy"] + B + [dx, dy]) * K * 16).round().astype(int)
        for j in range(3, len(P), 3):
            if wt[j] > 0 and not jump[j - 2:j + 1].any(): cv2.line(m, tuple(int(v) for v in P[j - 3]), tuple(int(v) for v in P[j]), float(wt[j]), max(int(c["w"][j] * K * .96), 1), cv2.LINE_AA, 4)
        out = 1 - (1 - out) * (1 - np.clip(blur(m, (.28 + .30 * zz) * K * .8), 0, 1) * k * .62 / (1 + .10 * zz))
        if zz < 1.5: out = 1 - (1 - out) * (1 - blur(m, 2.2) * .22 * k)
    return out
RAMP = np.array([[0, .30], [.12, .52], [.27, .97], [.36, 1.0], [.48, .74], [.62, .50], [.78, .40], [.90, .62], [1, .36]])
def metal(lay, prof, x, y, ang, L, hole=None, tint=(1, .985, .95)):
    """Lit steel body of revolution: prof(u) = half width in mm for u in 0..L."""
    k = K * SS; a = np.deg2rad(ang); T = np.array([np.cos(a), np.sin(a)]); N = np.array([-T[1], T[0]]); r = 6; c0 = np.array([x, y]); e = np.array([c0 - r, c0 + r, c0 + T * L - r, c0 + T * L + r]); x0, y0 = np.floor((e.min(0) + B) * k).astype(int).clip(0); x1, y1 = np.ceil((e.max(0) + B) * k).astype(int); x1, y1 = min(x1, W * SS), min(y1, H * SS)
    Y, X = np.mgrid[y0:y1, x0:x1]; dx, dy = (X + .5) / k - B - x, (Y + .5) / k - B - y; u = dx * T[0] + dy * T[1]; v = dx * N[0] + dy * N[1]; hw = prof(u); al = np.clip((hw - np.abs(v)) * k + .5, 0, 1) * (hw > 0)
    vv = v / np.maximum(hw, 1e-3); g = np.interp((vv * np.sign(N[1] if abs(N[1]) > .05 else 1) + 1) / 2, RAMP[:, 0], RAMP[:, 1])
    if hole: hx, hl, hh = hole; q = ((u - hx) / hl); hs = hh * np.sqrt(np.clip(1 - np.abs(q) ** 2.6, 0, 1)); ha = np.clip((hs - np.abs(v)) * k + .5, 0, 1) * (np.abs(q) < 1); al = al * (1 - ha); g = g * (1 - .45 * np.clip(1 - np.abs(np.abs(v) - hs) / .28, 0, 1) * (np.abs(q) < 1.05) * (v < 0)) + .2 * np.clip(1 - np.abs(np.abs(v) - hs) / .22, 0, 1) * (np.abs(q) < 1) * (v > 0)
    g = np.clip(g, 0, 1)[..., None] * np.array(tint); al = al[..., None].astype(np.float32); s = np.s_[y0:y1, x0:x1]; lay.rgb[s] = lay.rgb[s] * (1 - al) + g.astype(np.float32) * al; lay.a[s] = lay.a[s] * (1 - al[..., 0]) + al[..., 0]
def needle(lay, n):  # x,y = eye end, ang = direction of the point (degrees, y down)
    L, w = n.get("len", 78), n.get("w", 1.9); prof = lambda u: np.where((u < 0) | (u > L), 0, w * np.where(u < 2.2, np.sqrt(np.clip(1 - (1 - u / 2.2) ** 2, 0, 1)), 1) * np.interp(u, [0, 9, 17, 26, L * .72, L], [1, 1, .78, .72, .52, .02])); metal(lay, prof, n["x"], n["y"], n["ang"], L, hole=(7.6, 5.6, w * .46))
def wire(lay, pts, w=.95):
    c = curve([dict(x=p[0], y=p[1], w=w) for p in pts], smooth=.5); k = K * SS; xy = (c["xy"] + B) * k; r = w * k / 2 + 2; x0, y0 = np.floor(xy.min(0) - r).astype(int).clip(0); x1, y1 = np.ceil(xy.max(0) + r).astype(int); Y, X = np.mgrid[y0:min(y1, H * SS), x0:min(x1, W * SS)]; Q = np.stack([X.ravel(), Y.ravel()], 1) + .5
    d, j = cKDTree(xy).query(Q, distance_upper_bound=r); ok = np.isfinite(d); Q, j = Q[ok], j[ok]; T = c["t"][j]; D = Q - xy[j]; v = (D[:, 0] * -T[:, 1] + D[:, 1] * T[:, 0]) / (w * k / 2); s = np.where(np.abs(T[:, 0]) > .7, np.sign(T[:, 0]), -np.sign(T[:, 1])); g = np.interp((v * s + 1) / 2, RAMP[:, 0], RAMP[:, 1]) * .92
    al = np.clip((1 - np.hypot(v, 0)) * w * k / 2 + .5, 0, 1).astype(np.float32); al = np.where(d[ok] > w * k / 2 + .5, 0, al)[:, None]; yy, xx = (Q[:, 1] - .5).astype(int), (Q[:, 0] - .5).astype(int); lay.rgb[yy, xx] = lay.rgb[yy, xx] * (1 - al) + (g[:, None] * np.array([1, .97, .92])).astype(np.float32) * al; lay.a[yy, xx] = lay.a[yy, xx] * (1 - al[:, 0]) + al[:, 0]; return c
def peg(im, x, y, r=1.9):
    """Small turned-wood peg in the wall."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); px, py = (x + B) * K, (y + B) * K; s = np.s_[max(int(py) - 90, 0):int(py) + 120, max(int(px) - 90, 0):int(px) + 120]; X, Y = xx[s] - px, yy[s] - py; r *= K; m = blur((np.hypot(X - 11, Y - 15) < r * 1.05).astype(np.float32), 6) * .55; q = im[s] * (1 - m[..., None] * np.array([.8, .88, .95]))
    d = np.hypot(X, Y); a = np.clip(r - d + .5, 0, 1)[..., None]; nx, ny = X / r, Y / r; nz = np.sqrt(np.clip(1 - .8 * (nx ** 2 + ny ** 2), .05, 1)); l = np.clip(-.5 * nx - .58 * ny + .64 * nz, 0, 1); c = np.array([.50, .33, .18]) * (.35 + .95 * l + .06 * np.sin(d * .9))[..., None]; im[s] = q * (1 - a) + c * a
def pin(im, x, y, ang=0, L=15.5, w=3.9):
    """Wooden clothes-peg gripping the rope at (x, y), seen from the front: two grained slats and a steel spring."""
    yy, xx = np.mgrid[0:H, 0:W][0:2]; X0, Y0 = int((x + B) * K), int((y + B) * K); s = np.s_[max(Y0 - 130, 0):Y0 + 200, max(X0 - 110, 0):X0 + 130]; X, Y = (xx[s] - (x + B) * K) / K, (yy[s] - (y + B) * K) / K; a = np.deg2rad(ang); U, V = X * np.cos(a) + Y * np.sin(a), -X * np.sin(a) + Y * np.cos(a); q = im[s]
    def body(U, V, grow=0): hw = w / 2 * (1 - .10 * np.clip((V - 4) / 7, 0, 1)) + grow; r = .9; dx, dy = np.abs(U) - hw + r, np.abs(V - (L / 2 - 5.2)) - L / 2 - grow + r; return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r
    sh = blur(np.clip(.5 - body(U - .9, V - 1.3) * 3, 0, 1).astype(np.float32), 6) * .5; q = q * (1 - sh[..., None] * np.array([.8, .87, .94])); d = body(U, V); al = np.clip(.5 - d * K, 0, 1)[..., None]; rng = np.random.default_rng(int(x * 7)); g = cv2.GaussianBlur(rng.normal(0, 1, U.shape).astype(np.float32), (0, 0), sigmaX=1.1, sigmaY=22); g /= g.std(); e = np.clip(1 + d / .55, 0, 1); f = .97 + .035 * g - .20 * e * (U * .6 + V * .1 > 0) + .10 * e * (U < 0) - .10 * U / w; f = f * (1 - .5 * np.exp(-((V - 1.9) / .22) ** 2)) * (1 - .22 * np.exp(-((V + 3.4) / .18) ** 2)); q = q * (1 - al) + np.clip(np.array([.80, .62, .41]) * f[..., None], 0, 1) * al
    for v0 in (1.25, 1.75, 2.25): t = (V - v0) / .26; c = np.clip((1 - np.abs(t)) * .26 * K + .5, 0, 1) * (np.abs(U) < w / 2 + .75 - .1 * (v0 != 1.75)); l = np.interp((t + 1) / 2, RAMP[:, 0], RAMP[:, 1])[..., None] * np.array([1, .98, .94]) * .9; q = q * (1 - c[..., None]) + l * c[..., None]
    im[s] = q
SP = {}
def stitches(im, S):
    """Raised cross stitches in fine thread: [x, y, size, colour]."""
    k = K * SS * 2
    def sprite(size, colour, var):
        key = (size, colour, var)
        if key in SP: return SP[key]
        n = int(size * 1.5 * k); rng = np.random.default_rng(var); a = np.zeros((n, n, 4), np.float32); Y, X = np.mgrid[0:n, 0:n] + .5; col = np.array(hexc(colour))
        for (sx, zz) in ((1, 0), (-1, 1)):
            t = np.array([sx, 1]) / 2 ** .5; o = np.array([n / 2, n / 2]) + rng.normal(0, .02 * n, 2); u = ((X - o[0]) * t[0] + (Y - o[1]) * t[1]) / (size * k * .66); v = ((X - o[0]) * -t[1] + (Y - o[1]) * t[0]) / (size * k * .175); hw = np.sqrt(np.clip(1 - np.abs(u) ** 5, 0, 1)); al = np.clip((hw - np.abs(v)) * size * k * .175 + .5, 0, 1) * (np.abs(u) < 1); vv = v / np.maximum(hw, .05); nrm = np.array([-t[1], t[0]])
            fib = np.sin((u * 7 + vv * 1.1) * 6.283) * .10 + np.sin(vv * 13 + u * 5) * .05; l = np.clip((vv * nrm[0] * LIGHT[0] + vv * nrm[1] * LIGHT[1]) * 1 + np.sqrt(np.clip(1 - vv ** 2, 0, 1)) * LIGHT[2], 0, 1); f = (.42 + .82 * l) * (1 + fib) * (1 - .35 * np.abs(u) ** 6)
            if zz: a[..., :3] *= (1 - .45 * blur(al.astype(np.float32), 4) * (1 - al))[..., None]
            a[..., :3] = a[..., :3] * (1 - al[..., None]) + np.clip(col * f[..., None], 0, 1) * al[..., None]; a[..., 3] = a[..., 3] * (1 - al) + al
        m = max(int(size * 1.5 * K), 3); SP[key] = cv2.resize(a, (m, m), interpolation=cv2.INTER_AREA); return SP[key]
    L = np.zeros((H, W, 4), np.float32)
    for i, (x, y, size, colour) in enumerate(S):
        a = sprite(size, colour, i % 6); m = a.shape[0]; X, Y = round((x + B) * K - m / 2), round((y + B) * K - m / 2)
        if X < 0 or Y < 0 or X + m > W or Y + m > H: continue
        s = np.s_[Y:Y + m, X:X + m]; L[s] = L[s] * (1 - a[..., 3:]) + a
    A = L[..., 3]; sh = np.clip(blur(np.roll(A, (4, 3), (0, 1)), 2.2) * .62 + blur(np.roll(A, (7, 5), (0, 1)), 6) * .25, 0, 1); im = im * (1 - sh[..., None] * np.array([.80, .86, .92])); return im * (1 - A[..., None]) + L[..., :3]
def render(job):
    pg, main, y0 = job; name = pg["id"]; im = np.asarray(Image.open(R / f"images/scenes/{pg['bg']}.jpg").convert("RGB")).astype(np.float32) / 255
    mf = R / f"images/scenes/{pg['bg']}-mask.png"; occ = np.asarray(Image.open(mf)).astype(np.float32) / 255 if mf.exists() else np.zeros((H, W, 2), np.float32); occ, sh0 = (occ[..., 0], occ[..., 1]) if occ.ndim == 3 else (occ, occ * 0)
    if pg.get("stitches"): im = stitches(im, pg["stitches"])
    c = cut(main, y0); fine = [(curve([dict(x=p[0], y=p[1], z=p[2] if len(p) > 2 else .3, w=(p[3] if len(p) > 3 else t.get("w", .9)), b=t.get("b", 0)) for p in t["pts"]], smooth=t.get("smooth", .8)), hexc(t["color"]) if t.get("color") else TERRA) for t in pg.get("threads", [])]
    if not pg.get("holes"):  # the change from front to behind always happens outside the product, never on it
        c["b"] = c["b"].copy(); nn = np.stack([-c["t"][:, 1], c["t"][:, 0]], 1) * (c["w"][:, None] * .5); on = np.zeros(len(c["xy"]), bool)
        for q in (-1, 0, 1): P_ = ((c["xy"] + nn * q + B) * K).round().astype(int); on |= occ[P_[:, 1].clip(0, H - 1), P_[:, 0].clip(0, W - 1)] > .06
        for j in range(1, len(on)):
            if c["b"][j - 1] == 1 and c["b"][j] == 0 and on[j]: c["b"][j] = 1
        for j in range(len(on) - 2, -1, -1):
            if c["b"][j + 1] == 1 and c["b"][j] == 0 and on[j]: c["b"][j] = 1
    dark = np.array([.80, .87, .94])
    for back in (1, 0):
        if back == 0:
            for p in pg.get("pegs", []): peg(im, *p)
        items = [(q, col, (q["b"] == back)) for q, col in fine + [(c, TERRA)] if (q["b"] == back).any()]; ndl = pg.get("needle") if not back else None
        if not items and not ndl: continue
        sh = np.zeros((H, W), np.float32)
        for q, col, sel in items: sh = 1 - (1 - sh) * (1 - shadow(q, sel, pg.get("shadow", 1)))
        lay = Layer()
        for q, col, sel in items: paint(lay, q, col, sel)
        for q, col, sel in items: fuzz(lay, q, col, sel)
        rgb, a = lay.down()
        if back: keep = 1 - occ; sh = sh * keep; f = (1 - sh0 * .8) * keep; rgb = rgb * f[..., None]; a = a * keep
        im = im * (1 - sh[..., None] * dark); im = im * (1 - a[..., None]) + rgb
        if ndl:  # needle over the thread that leaves it, thread through the eye in front (b = 2)
            l2 = Layer(); needle(l2, ndl); rg, al = l2.down(); s2 = np.clip(blur(np.roll(al, (13, 9), (0, 1)), 5) * .42 + blur(np.roll(al, (5, 4), (0, 1)), 2) * .25, 0, 1) * (1 - al); im = im * (1 - s2[..., None] * dark); im = im * (1 - al[..., None]) + rg
            if (c["b"] == 2).any(): l3 = Layer(); paint(l3, c, TERRA, c["b"] == 2); rg, al = l3.down(); s3 = blur(np.roll(al, (6, 4), (0, 1)), 3) * .5; im = im * (1 - s3[..., None] * dark); im = im * (1 - al[..., None]) + rg
    for x, y in pg.get("holes", []):  # where the rope dives into the cloth
        m = np.zeros((H, W), np.float32); cv2.ellipse(m, (int((x + B) * K), int((y + B) * K)), (15, 11), 30, 0, 360, 1, -1); im = im * (1 - blur(m, 3.5)[..., None] * .8)
    for p in pg.get("pins", []): pin(im, *p)
    if pg.get("wires"):
        l4 = Layer(); [wire(l4, w) for w in pg["wires"]]; rg, al = l4.down(); s4 = blur(np.roll(al, (16, 11), (0, 1)), 6) * .4; im = im * (1 - s4[..., None] * dark * (1 - al[..., None])); im = im * (1 - al[..., None]) + rg
    (R / "images/pages").mkdir(exist_ok=True); Image.fromarray((np.clip(im, 0, 1) * 255).round().astype("uint8")).save(R / f"images/pages/{name}.jpg", quality=93, subsampling=0, dpi=(254, 254)); return name
def main_curve(D): return curve([dict(p, y=p["y"] + i * PH) for i, pg in enumerate(D["pages"]) for p in pg["rope"]])
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    D = json.loads((R / "data/stage.json").read_text()); M = main_curve(D); only = sys.argv[1:]; cf = R / "data/rope-cache.json"; old = json.loads(cf.read_text()) if cf.exists() else {}; code = Path(__file__).read_bytes(); todo = []
    for i, pg in enumerate(D["pages"]):
        c = cut(M, i * PH); dep = [f for f in (R / f"images/scenes/{pg['bg']}.jpg", R / f"images/scenes/{pg['bg']}-mask.png") if f.exists()]; h = hashlib.md5(code + json.dumps({k: v for k, v in pg.items() if k != "rope"}, sort_keys=True).encode() + np.round(c["xy"], 1).tobytes() + np.round(c["z"], 1).tobytes() + np.round(c["w"], 2).tobytes() + c["b"].tobytes() + b"".join(f.read_bytes() for f in dep)).hexdigest()
        if (only and pg["id"] not in only) or (old.get(pg["id"]) == h and (R / f"images/pages/{pg['id']}.jpg").exists()): continue
        todo.append((pg, M, i * PH)); old[pg["id"]] = h
    with ProcessPoolExecutor(5) as ex: list(ex.map(render, todo))
    cf.write_text(json.dumps(old)); (R / "data/rope-path.json").write_text(json.dumps([[round(float(a), 2) for a in (*M["xy"][i], M["w"][i])] + [int(M["b"][i])] for i in range(0, len(M["s"]), 8)])); print("rope:", len(todo), "pages drawn")
