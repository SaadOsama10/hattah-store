"""Before (store photo) / after (catalogue page) sheet for the owner."""
from PIL import Image, ImageOps, ImageDraw, ImageFont
from pathlib import Path
import glob
R = Path(__file__).resolve().parent.parent; W, H, G = 900, 900, 24
rows = [("bbb813ed/3", "index", (213, 22, 297, 136)), ("4131805d/4", "index", (163, 125, 221, 183)), ("c7bcf2be/1", "hero", (8, 10, 192, 194)), ("6c77242e/1", "index", (3, 122, 73, 182))]
im = Image.new("RGB", (W * 4 + G * 5, H * 2 + G * 3), "#F4EBDA")
for k, (src, sc, b) in enumerate(rows):
    x = G + k * (W + G)
    a = ImageOps.pad(ImageOps.exif_transpose(Image.open(glob.glob(str(R / f"source/{src}.*"))[0])).convert("RGB"), (W, H), color="#ffffff"); im.paste(a, (x, G))
    z = Image.open(R / f"images/scenes/{sc}.jpg").crop([round((v + 3) * 10) for v in b]); im.paste(ImageOps.fit(z, (W, H), Image.LANCZOS), (x, H + 2 * G))
im.save(R / "out/before-after.jpg", quality=92)
