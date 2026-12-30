"""Builds every full-bleed page picture from scenes.json: ORIGINAL cut-outs / original photos on an empty background, one light, contact + cast shadows.
Products are only scaled and colour-balanced, never redrawn. Unchanged scenes are skipped (hash). Usage: compose.py [name ...]
Output: images/scenes/<name>.jpg (3 mm bleed, 10 px/mm) and <name>-mask.png (products + their shadows: the rope passes behind them)."""
import json, sys, glob, hashlib, cv2, numpy as np; cv2.setNumThreads(1)
from pathlib import Path
from PIL import Image, ImageOps
R = Path(__file__).resolve().parent.parent; K = 10; B = 3; PW, PH = 297, 210; W, H = (PW + 2 * B) * K, (PH + 2 * B) * K  # W doubles for a spread (one scene over two facing pages)
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s) if s > .3 else a
hexc = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
def grade(im, g=1, warm=0, sat=1):
    im = im * g * np.array([1 + warm, 1, 1 - warm * 1.4]); y = (im @ [.299, .587, .114])[..., None]
    return np.clip(y + (im - y) * sat, 0, 1)
def shift(a, dx, dy): return cv2.warpAffine(a, np.float32([[1, 0, dx], [0, 1, dy]]), (a.shape[1], a.shape[0]))
def noise(rng, cell):
    n = rng.normal(0, 1, (int(H / cell) + 3, int(W / cell) + 3)).astype(np.float32); return cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)
def coded(spec, seed):
    """Plaster / linen / paper in a brand colour with the same upper-left window light as the photographed sets."""
    rng = np.random.default_rng(seed); c = hexc(spec["color"]); kind = spec.get("kind", "plaster"); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); f = np.zeros((H, W), np.float32)
    if kind == "plaster":
        h = noise(rng, 260) * .9 + noise(rng, 90) * .6 + noise(rng, 26) * .22 + noise(rng, 7) * .1
        f += noise(rng, 420) * .018 + noise(rng, 130) * .011 + np.clip(cv2.Sobel(blur(h, 3), cv2.CV_32F, 1, 1, ksize=5), -3, 3) * .006 + (shift(h, 3, 3) - h) * .05 + rng.normal(0, .007, (H, W))
    elif kind == "linen":
        a = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), sigmaX=16, sigmaY=.8); b = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), sigmaX=.8, sigmaY=16)
        f += a / a.std() * .017 + b / b.std() * .017 + noise(rng, 300) * .012 + .008 * np.sin(xx * 2 * np.pi / 6) * np.sin(yy * 2 * np.pi / 6)
    else: f += rng.normal(0, .008, (H, W)) + noise(rng, 5) * .005 + noise(rng, 300) * .008
    f += .055 * (1 - (xx / W * .62 + yy / H * .38) * 2)
    lt = spec.get("light")
    if lt:  # light through a window / arch, softly skewed
        m = np.zeros((H, W), np.uint8); x, y, w, h = [v * K for v in lt["box"]]; sk = lt.get("skew", .35)
        q = lambda px, py: [px + (py - y) * sk, py + (px - x) * .16]
        if lt.get("shape", "window") == "arch":
            t = np.linspace(0, 1, 40); L = [(x + w * .5 * (1 - (1 - s) ** .55), y + h * .42 * (1 - s) ** 1.5) for s in t]; Rr = [(2 * x + w - px, py) for px, py in L[::-1]]
            cv2.fillPoly(m, [np.int32([q(*p) for p in L + Rr + [(x + w, y + h), (x, y + h)]])], 255)
        else:
            for i in range(2):
                for j in range(3): cv2.fillPoly(m, [np.int32([q(x + (i + a) * w / 2 + (w * .03 if a == 0 else -w * .03), y + (j + b) * h / 3 + (h * .02 if b == 0 else -h * .02)) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])], 255)
        f += blur(m.astype(np.float32) / 255, lt.get("soft", 28)) * lt.get("k", .13)
    im = c[None, None] * (1 + f[..., None] * np.array([1.05, 1, .86]) * (1.25 if c.mean() < .5 else 1))
    ld = spec.get("ledge")
    if ld:  # a stone ledge along the bottom: lit top, slightly darker front with a worn edge
        yy = np.mgrid[0:H, 0:W][0].astype(np.float32) / K - B; wob = cv2.GaussianBlur(rng.normal(0, 1, (1, W)).astype(np.float32), (0, 0), 60)[0]; wob = wob / wob.std() * .05; y, e = ld["y"], ld.get("top", 10); g = noise(rng, 34) * .007 + noise(rng, 9) * .006 + cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), sigmaX=26, sigmaY=1.6) * .16; st = hexc(ld.get("color", spec["color"]))[None, None]
        ss = lambda v, w: np.clip(v / w + .5, 0, 1); top = ss(yy - y - wob, .25); front = ss(yy - y - e - wob, .5); im = im * (1 - np.clip(1 - (y - yy) / 7, 0, 1) ** 2 * .22 * (1 - top))[..., None]
        s_ = st * (1 + g[..., None]) * (1 + .055 * (1 - xx / W * 2))[..., None]; hi = np.exp(-((yy - y - e - wob) / .5) ** 2)[..., None] * .10; im = im * (1 - top[..., None]) + s_ * (1.09 - .02 * np.clip((yy - y) / e, 0, 1))[..., None] * top[..., None] * (1 - front[..., None]) + s_ * (.93 - .07 * np.clip((yy - y - e) / 60, 0, 1))[..., None] * front[..., None]; im = im * (1 + hi)
    kf = spec.get("keffiyeh")
    if kf:  # faint woven keffiyeh net, texture only
        x0, y0, x1, y1 = [int(v * K) for v in kf["box"]]; p = 92; g = np.zeros((H, W), np.float32)
        a = np.abs(((xx + yy) / p + .5) % 1 - .5) * p; b = np.abs(((xx - yy) / p + .5) % 1 - .5) * p; g = ((a < 5) & (((xx - yy) / 14) % 1 < .72) | (b < 5) & (((xx + yy) / 14) % 1 < .72)).astype(np.float32); g = np.maximum(g, ((a < 13) & (b < 13)).astype(np.float32))
        win = np.zeros((H, W), np.float32); win[max(y0, 0):y1, max(x0, 0):x1] = 1; im = im * (1 - (blur(g, 1.1) * blur(win, kf.get("soft", 60)))[..., None] * kf.get("k", .07))
    return np.clip(im, 0, 1)
def bgfile(n): return glob.glob(str(R / f"images/backgrounds/{n}.*"))[0]
def background(bg, name):
    if "flat" in bg: return np.broadcast_to(hexc(bg["flat"]).astype(np.float32), (H, W, 3)).copy()  # one exact colour: the photographs' own background
    if "photo" in bg:  # the photograph's own cloth carried on over the whole page, out of focus
        p = original(bg["photo"]); c = bg["crop"]; b = p.crop([round(c[0] * p.width), round(c[1] * p.height), round(c[2] * p.width), round(c[3] * p.height)]).resize((W // 8, H // 8), Image.LANCZOS)
        im = cv2.resize(cv2.GaussianBlur(np.asarray(b).astype(np.float32) / 255, (0, 0), bg.get("blur", 4)), (W, H), interpolation=cv2.INTER_CUBIC); rng = np.random.default_rng(3)
        im = grade(im, bg.get("gain", 1), bg.get("warm", 0), bg.get("sat", 1)) * (1 + noise(rng, 6)[..., None] * .025 + noise(rng, 2.5)[..., None] * .03); lo, hi = bg.get("fall", [1, 1]); return np.clip(im * np.linspace(lo, hi, W)[None, :, None], 0, 1)
    if "color" in bg: return coded(bg, int(hashlib.md5(name.encode()).hexdigest()[:6], 16))
    b = Image.open(bgfile(bg["src"])).convert("RGB"); z = bg.get("zoom", 1); r = max(W / b.width, H / b.height) * z
    if bg.get("flip"): b = ImageOps.mirror(b)
    b = b.resize((round(b.width * r), round(b.height * r)), Image.LANCZOS); x, y = round((b.width - W) * bg.get("fx", .5)), round((b.height - H) * bg.get("fy", .5))
    im = np.asarray(b.crop((x, y, x + W, y + H))) / 255.0
    if bg.get("blur"): im = np.stack([blur(im[..., i].astype(np.float32), bg["blur"]) for i in range(3)], 2)
    im = grade(im, bg.get("gain", 1), bg.get("warm", 0), bg.get("sat", 1))
    for x0, y0, x1, y1, k in bg.get("calm", []):  # gentle falloff under text
        m = np.zeros((H, W), np.float32); m[max(int((y0 + B) * K), 0):int((y1 + B) * K), max(int((x0 + B) * K), 0):int((x1 + B) * K)] = 1; im = np.clip(im * (1 + (blur(m, 130) * k)[..., None]), 0, 1)
    return im
def original(key): return ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{key}.*"))[0])).convert("RGB")
def clean(q, box):
    """Grey-white studio paper seen between the fringes becomes pure white (= page colour). Only neutral light pixels inside the box."""
    if not box: return q
    h, w = q.shape[:2]; r = np.zeros((h, w), np.float32); r[int(box[1] * h):int(box[3] * h), int(box[0] * w):int(box[2] * w)] = 1; lo, hi = q.min(2), q.max(2); m = np.clip((lo - .42) / .22, 0, 1) * np.clip((.13 - (hi - lo)) / .05, 0, 1) * r
    return q * (1 - m[..., None]) + m[..., None]
def shape_mask(kind, x, y, w, h):
    s = 3; m = np.zeros((H * s, W * s), np.uint8); X, Y, w, h = [v * K * s for v in (x + B, y + B, w, h)]
    if kind == "circle": cv2.ellipse(m, (int(X + w / 2), int(Y + h / 2)), (int(w / 2), int(h / 2)), 0, 0, 360, 255, -1)
    elif kind == "arch":
        rise = min(w * .62, h * .7); t = np.linspace(0, 1, 60)[:, None]; bz = lambda a, b, c, d: (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d; P = lambda px, py: np.array([X + px * w, Y + py * rise])
        L = bz(P(0, 1), P(0, .45), P(.27, .14), P(.5, 0)); Q = bz(P(.5, 0), P(.73, .14), P(1, .45), P(1, 1)); cv2.fillPoly(m, [np.int32(np.vstack([L, Q, [[X + w, Y + h], [X, Y + h]]]))], 255)
    else: cv2.rectangle(m, (int(X), int(Y)), (int(X + w), int(Y + h)), 255, -1)
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
def poly_mask(P):
    m = np.zeros((H * 3, W * 3), np.uint8); cv2.fillPoly(m, [((np.array(P, float)[:, :2] + B) * K * 3).round().astype(np.int32)], 255); return cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
def load_cut(it):
    p = Image.open(R / f"images/cut/{it['cut']}.png")
    if it.get("part"): w, h = p.size; a = it["part"]; p = p.crop((int(a[0] * w), int(a[1] * h), int(a[2] * w), int(a[3] * h)))
    if it.get("rot"): p = p.rotate(it["rot"], Image.BICUBIC, expand=True); p = p.crop(p.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())
    return p
def outline(M):
    cs, _ = cv2.findContours((M > .5).astype("uint8"), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    return "".join("M" + "L".join(f"{v[0][0] / K - B:.2f} {v[0][1] / K - B:.2f}" for v in cv2.approxPolyDP(c, .8, True)) + "Z" for c in cs if cv2.contourArea(c) > 150)
def pools(im, P):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    for p in P:  # soft pool that carries the page to the colour of the photograph's own background: a superellipse with a long falloff
        x, y, rx, ry = [v * K for v in p["at"]]; d = (np.abs((xx - x - B * K) / rx) ** 2.6 + np.abs((yy - y - B * K) / ry) ** 2.6) ** (1 / 2.6); t = np.clip((d - p.get("core", .55)) / (1 - p.get("core", .55)), 0, 1); g = (1 - t * t * (3 - 2 * t)) * p.get("k", 1)
        im = im * (1 - g[..., None]) + hexc(p.get("color", "#FFFFFF")).astype(np.float32) * g[..., None]
    return im
def compose(name, sc):
    global W, PW; PW = 297 * sc.get("pages", 1); W = (PW + 2 * B) * K
    im = pools(background(sc["bg"], name).astype(np.float32), sc["bg"].get("pools", [])).astype(np.float32); C = []; U = np.zeros((H, W), np.float32); Sh = np.zeros((H, W), np.float32); tint = np.array([.16, .10, .05]); side_flip = sc["bg"].get("flip")
    sx = -1 if side_flip else 1
    def shade(m, k):
        nonlocal im, Sh; m = np.clip(m * k, 0, 1); Sh = 1 - (1 - Sh) * (1 - m); m = m[..., None]; im = im * (1 - m) + im * tint * m
    for it in sc["items"]:
        if "melt" in it:  # original photograph whose own background dissolves into the page: nothing is cut
            p = original(it["melt"]); c = it.get("crop", [0, 0, 1, 1]); bx = [round(c[0] * p.width), round(c[1] * p.height), round(c[2] * p.width), round(c[3] * p.height)]; w = round(it["w"] * K); h = round(w * (bx[3] - bx[1]) / (bx[2] - bx[0])); up = w / (bx[2] - bx[0])
            q = np.asarray(p.crop(bx).resize((w, h), Image.LANCZOS)).astype(np.float32) / 255; q = np.clip(q + .35 * (q - cv2.GaussianBlur(q, (0, 0), 1.5 * max(up, 1))), 0, 1); q = grade(q, it.get("gain", 1), it.get("warm", 0), it.get("sat", 1)).astype(np.float32)
            if "flat" in sc["bg"]: q = np.clip(q / it.get("white", .984), 0, 1); q = q if "deepen" not in it else 1 - np.clip((1 - q) * (1 + (it["deepen"] - 1) * np.clip((q.min(2) - .78) / .1, 0, 1)[..., None]), 0, 1); q = clean(q, it.get("clean")) * hexc(sc["bg"]["flat"]).astype(np.float32)  # studio white = page colour, exactly
            X, Y = round((it["x"] + B) * K), round((it["y"] + B) * K); fl, ft, fr, fb = [max(v * K, .01) for v in it.get("feather", [0, 0, 0, 0])]; ux, uy = np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)
            ss = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1)); m = (ss(ux / fl) * ss((w - 1 - ux) / fr))[None] * (ss(uy / ft) * ss((h - 1 - uy) / fb))[:, None]
            if it.get("oval"): d = np.hypot((ux[None] / w - .5) * 2, (uy[:, None] / h - .5) * 2); m = ss((1 - d) / it["oval"])
            y0, y1, x0, x1 = max(Y, 0), min(Y + h, H), max(X, 0), min(X + w, W); M = np.zeros((H, W), np.float32); L = np.zeros((H, W, 3), np.float32); M[y0:y1, x0:x1] = m[y0 - Y:y1 - Y, x0 - X:x1 - X]; L[y0:y1, x0:x1] = q[y0 - Y:y1 - Y, x0 - X:x1 - X]
            sf = R / f"images/sil/{it['melt'].replace('/', '-')}.png"
            if it.get("halo"):  # the photograph's white fades out AROUND the figure, never through it
                S1 = np.asarray(Image.open(sf).crop(bx).resize((w // 4, h // 4), Image.LANCZOS)); S1 = np.pad(S1, 400); d = cv2.distanceTransform((S1 < 40).astype("uint8"), cv2.DIST_L2, 5)[400:-400, 400:-400] * 4 / K; a_, b_ = it["halo"]; hm = cv2.resize(ss(1 - (d - a_) / (b_ - a_)), (w, h)); mm = np.zeros((H, W), np.float32); mm[y0:y1, x0:x1] = hm[y0 - Y:y1 - Y, x0 - X:x1 - X]; M = M * mm
            im = im * (1 - M[..., None]) + L * M[..., None]
            if sf.exists():
                sil = np.asarray(Image.open(sf).crop(bx).resize((w, h), Image.LANCZOS)).astype(np.float32) / 255; F = np.zeros((H, W), np.float32); F[y0:y1, x0:x1] = sil[y0 - Y:y1 - Y, x0 - X:x1 - X]
                if it.get("ground"):  # soft floor shadow, painted only OUTSIDE the product
                    ys = np.where((F > .5).any(1))[0]; base = ys[-1]; hh = .2 * (base - ys[0]); xs = np.where((F[max(base - int(hh * .25), 0):base] > .5).any(0))[0]; keep = im.copy()
                    e = np.zeros((H, W), np.float32); cv2.ellipse(e, (int((xs[0] + xs[-1]) / 2) + int(hh * .10), base - int(hh * .05)), (int((xs[-1] - xs[0]) * .56 + hh * .10), int(hh * .055)), 0, 0, 360, 1, -1); shade(blur(e, hh * .035), it["ground"]); shade(blur(shift(e, int(hh * .22), int(hh * .03)), hh * .11), it["ground"] * .9); im = keep * F[..., None] + im * (1 - F[..., None])
                if "flat" in sc["bg"]: F = np.maximum(F, np.clip((np.abs(L - hexc(sc['bg']['flat'])).max(2) * M - .03) / .05, 0, 1))  # sheer sleeves and fringes hide the rope too
                U = np.maximum(U, F); C.append({"id": it["melt"], "box": [it["x"], it["y"], it["w"], h / K]})
            else: U = np.maximum(U, M); C.append({"id": it["melt"], "box": [it["x"], it["y"], it["w"], h / K]})
            continue
        if "photo" in it:  # original photograph shown inside a designed opening
            M = poly_mask(it["poly"]) if "poly" in it else shape_mask(it.get("shape", "arch"), it["x"], it["y"], it["w"], it["h"]); p = original(it["photo"]); c = it.get("crop", [.5, .5, 1]); w, h = round(it["w"] * K), round(it["h"] * K)
            r = max(w / p.width, h / p.height) * c[2]; q = p.resize((round(p.width * r), round(p.height * r)), Image.LANCZOS); x, y = round((q.width - w) * c[0]), round((q.height - h) * c[1]); q = np.asarray(q.crop((x, y, x + w, y + h))) / 255.0
            q = np.clip(q + .35 * (q - cv2.GaussianBlur(q, (0, 0), 1.6 * max(r, 1))), 0, 1); q = grade(q, it.get("gain", 1), it.get("warm", .012), it.get("sat", .94))
            if it.get("paper"): q = q * hexc(it["paper"])  # white studio paper takes the colour of the page
            X, Y = round((it["x"] + B) * K), round((it["y"] + B) * K); L = np.zeros((H, W, 3), np.float32); y0, y1, x0, x1 = max(Y, 0), min(Y + h, H), max(X, 0), min(X + w, W); L[y0:y1, x0:x1] = q[y0 - Y:y1 - Y, x0 - X:x1 - X]
            if it.get("raise", False): shade(blur(shift(M, 9 * sx, 14), 12), .38); inner = 0
            else: inner = np.clip(M - blur(shift(M, 16 * sx, 20), 16), 0, 1) * .42
            L = L * (1 - np.asarray(inner)[..., None] * it.get('inner', 1) if np.ndim(inner) else 1); im = im * (1 - M[..., None]) + L * M[..., None]
            rim = np.clip(cv2.dilate(M, np.ones((9, 9))) - M, 0, 1)
            if it.get("rim", True): im = im * (1 - rim[..., None] * .55) + np.array([.96, .92, .85]) * rim[..., None] * .55
            U = np.maximum(U, M); C.append({"id": it["photo"], "box": [it["x"], it["y"], it["w"], it["h"]]}); continue
        p = load_cut(it); ph = round(it["h"] * K); pw = round(p.width * ph / p.height)
        a0 = np.asarray(p).astype(np.float32) / 255; a0[..., :3] *= a0[..., 3:]
        q = cv2.resize(a0, (pw, ph), interpolation=cv2.INTER_AREA if ph < p.height else cv2.INTER_CUBIC)
        al = np.clip(q[..., 3], 0, 1); rgb = np.clip(q[..., :3] / np.maximum(al, 1e-3)[..., None], 0, 1); up = max(ph / p.height, 1)
        rgb = np.clip(rgb + .45 * (rgb - cv2.GaussianBlur(rgb, (0, 0), 1.6 * up)), 0, 1); rgb = grade(rgb, it.get("gain", 1), it.get("warm", .01), it.get("sat", 1))
        side = np.linspace(1.035, .93, pw)[None, :, None]; rgb = np.clip(rgb * (side[:, ::-1] if side_flip else side), 0, 1)
        hang, flat = it.get("hang"), it.get("flat")
        X = round((it["x"] + B) * K - pw / 2); Y = round((it["y"] + B) * K) - (0 if hang else ph // 2 if flat else ph)
        M = np.zeros((H, W), np.float32); L = np.zeros((H, W, 3), np.float32); y0, y1, x0, x1 = max(Y, 0), min(Y + ph, H), max(X, 0), min(X + pw, W)
        M[y0:y1, x0:x1] = al[y0 - Y:y1 - Y, x0 - X:x1 - X]; L[y0:y1, x0:x1] = rgb[y0 - Y:y1 - Y, x0 - X:x1 - X]; u = ph / 1000
        if hang: shade(blur(shift(M, 7 * sx, 10), 6), .42); shade(blur(shift(M, 26 * sx, 34), 22), it.get("depth", .34))
        elif flat: shade(blur(shift(M, 5 * sx, 7), 5), .5); shade(blur(shift(M, 15 * sx, 20), 16), .36)
        else:
            foot = np.zeros_like(M); base = Y + ph; yy = np.arange(H)[:, None]; hh = it.get("lie", 60) * u; src = np.float32([[X, base], [X + pw, base], [X, Y]]); dst = np.float32([[X, base], [X + pw, base], [X + sx * it.get("lean", 330) * u, base - hh]])
            cast = cv2.warpAffine(M, cv2.getAffineTransform(src, dst), (W, H)); shade(blur(shift(cast, 6 * u * sx, -2 * u), 13 * u), it.get("cast", .5))
            col = M > .5; has = col.any(0); low = np.where(has, H - 1 - np.argmax(col[::-1], 0), 0); reach = it.get("reach", 210) * u
            for x_ in np.where(has & (low > base - reach))[0]: foot[max(low[x_] - int(9 * u), 0):low[x_] + int(7 * u) + 2, x_] = 1
            shade(blur(foot, 5 * u), .75); shade(blur(shift(foot, 14 * u * sx, 6 * u), 19 * u), .6)
            if it.get("wall") is not None: shade(blur(shift(M, 34 * sx, 6), 26) * (yy < (it["wall"] + B) * K), .22)
        im = im * (1 - M[..., None]) + L * M[..., None]; U = np.maximum(U, M); C.append({"id": it["cut"], "box": [round(X / K - B, 2), round(Y / K - B, 2), pw / K, ph / K]})
    im = pools(im, sc.get("veil", []))  # shade under text, over the photograph's quiet corner
    if "src" in sc["bg"]: im = np.clip(im + np.random.default_rng(7).normal(0, .006, (H, W, 1)), 0, 1)
    out = Image.fromarray((np.clip(im, 0, 1) * 255).round().astype("uint8")); n = sc.get("pages", 1); one = (297 + 2 * B) * K
    msk = Image.fromarray((np.stack([U, Sh], 2).clip(0, 1) * 255).round().astype("uint8"), "LA")
    for i in range(n): msk.crop((297 * K * i, 0, 297 * K * i + one, H)).save(R / f"images/scenes/{name}{'-' + 'lr'[i] if n > 1 else ''}-mask.png")
    for i in range(n): out.crop((297 * K * i, 0, 297 * K * i + one, H)).save(R / f"images/scenes/{name}{'-' + 'lr'[i] if n > 1 else ''}.jpg", quality=93, subsampling=0, dpi=(254, 254))
    return C
def job(a):
    name, sc, h = a; return name, h, compose(name, sc)
if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    S = json.loads((R / "scenes.json").read_text()); only = sys.argv[1:]; cf = R / "data/contours.json"; old = json.loads(cf.read_text()) if cf.exists() else {}; out = {}; todo = []; code = hashlib.md5(Path(__file__).read_bytes()).hexdigest()
    (R / "images/scenes").mkdir(exist_ok=True, parents=True); st = lambda f: hashlib.md5(Path(f).read_bytes()).hexdigest()
    for n, sc in S.items():
        dep = [str(R / f"images/cut/{i['cut']}.png") if "cut" in i else glob.glob(str(R / "source" / f"{i.get('photo') or i['melt']}.*"))[0] for i in sc["items"]] + [str(f) for i in sc["items"] if "melt" in i for f in [R / f"images/sil/{i['melt'].replace('/', '-')}.png"] if f.exists()] + ([bgfile(sc["bg"]["src"])] if "src" in sc["bg"] else [])
        h = hashlib.md5((code + json.dumps(sc, sort_keys=True) + "".join(st(f) for f in dep)).encode()).hexdigest()
        if (n in old and isinstance(old[n], dict) and old[n]["hash"] == h and glob.glob(str(R / f"images/scenes/{n}*.jpg"))) or (only and n not in only): out[n] = old.get(n)
        else: todo.append((n, sc, h))
    with ProcessPoolExecutor(5) as ex:
        for n, h, c in ex.map(job, todo): out[n] = {"hash": h, "items": c}; cf.write_text(json.dumps({**old, **{k: out[k] for k in S if out.get(k)}}))
    cf.write_text(json.dumps({**old, **{k: out[k] for k in S if out.get(k)}})); print(f"scenes: {len(todo)} built, {len(S) - len(todo)} unchanged")
