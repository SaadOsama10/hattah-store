"""Contact sheets of the FINAL look of every product (20 per sheet) on catalogue colours. Photos sit in an arch / panel that continues their own background colour."""
import json, glob, cv2, numpy as np
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFilter
R = Path(__file__).resolve().parent.parent; D = json.loads((R / "data/display.json").read_text()); T = 480; S = 2
def edge_colour(im):
    a = np.asarray(im.convert("RGB")); e = np.concatenate([a[:6].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)]); return tuple(int(v) for v in np.median(e, 0))
def window(w, h, shape, rise=None):
    m = Image.new("L", (w * S, h * S), 0); d = ImageDraw.Draw(m)
    if shape == "rect": d.rectangle((0, 0, w * S, h * S), fill=255)
    else:
        r = (w * rise if rise else min(w * .62, h * .7)) * S; W = w * S; t = np.linspace(0, 1, 60)[:, None]; bz = lambda p: (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t * t * p[2] + t ** 3 * p[3]
        a = bz(np.array([[0, 1], [0, .45], [.27, .14], [.5, 0]])) * [W, r]; b = a[::-1] * [-1, 1] + [W, 0]; d.polygon([tuple(p) for p in np.vstack([a, b, [[W, h * S], [0, h * S]]])], fill=255)
    return m.resize((w, h), Image.LANCZOS)
def photo(v, bw, bh):
    im = ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{v['photo']}.*"))[0])).convert("RGB"); W, H = im.size
    if v.get("crop"): c = v["crop"]; im = im.crop((int(c[0] * W), int(c[1] * H), int(c[2] * W), int(c[3] * H)))
    if v.get("panel"):
        c = edge_colour(im); w, h = (int(bh * .8), bh) if im.height >= im.width else (bw, int(bw * .92)); k = min(w * .9 / im.width, h * .74 / im.height); q = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
        out = Image.new("RGB", (w, h), c); x, y = (w - q.width) // 2, int(h * .93) - q.height; f = Image.new("L", q.size, 0); ImageDraw.Draw(f).rectangle((8, 8, q.width - 9, q.height - 9), fill=255); out.paste(q, (x, y), f.filter(ImageFilter.GaussianBlur(4))); im = out
    k = min(bw / im.width, bh / im.height); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); return im, window(*im.size, v.get("shape", "arch"), v.get("rise"))
def tile(k, v, dark):
    bg = Image.new("RGB", (T, T), dark if "photo" in v else {0: "#F4EBDA", 1: "#5C6B45", 2: "#EFE3D0", 3: "#A05A2C"}[tile.n % 4]); tile.n += "cut" in v
    if "photo" in v: im, m = photo(v, T - 90, T - 70)
    else: p = Image.open(R / f"images/cut/{v['cut']}.png"); p.thumbnail((T - 80, T - 70), Image.LANCZOS) if max(p.size) > T - 70 else None; z = min((T - 80) / p.width, (T - 70) / p.height); p = p.resize((round(p.width * z), round(p.height * z)), Image.LANCZOS) if z > 1 else p; im, m = p.convert("RGB"), p.getchannel("A")
    x, y = (T - im.width) // 2, (T - im.height) // 2; sh = Image.new("L", (T, T), 0); sh.paste(m, (x + 7, y + 10)); bg.paste((30, 18, 8), (0, 0), sh.filter(ImageFilter.GaussianBlur(9)).point(lambda a: int(a * .42))); bg.paste(im, (x, y), m); return bg
tile.n = 0
raw = {p["id"][:8]: p for p in json.loads((R / "data/raw.json").read_text())["products"]}; L = [(k, v) for k, v in D.items() if k != "_"]; out = R / "out/contact"; out.mkdir(parents=True, exist_ok=True)
for s in range(0, len(L), 20):
    P = L[s:s + 20]; g = Image.new("RGB", (5 * T, -(-len(P) // 5) * T), "#F4EBDA")
    for i, (k, v) in enumerate(P):
        tile.n = i + s // 20 if "cut" in v else tile.n; t = tile(k, v, "#3B4728" if (i // 5 + i) % 2 else "#7A3F22"); ImageDraw.Draw(t).text((8, T - 18), str(s + i + 1), fill="#F4EBDA" if "photo" in v else "#8A8070"); g.paste(t, (i % 5 * T, i // 5 * T))
    g.save(out / f"products-{s // 20 + 1}.jpg", quality=90)
print(len(L), "products", sum("cut" in v for _, v in L), "cut", sum("photo" in v for _, v in L), "shown as designed photographs")
