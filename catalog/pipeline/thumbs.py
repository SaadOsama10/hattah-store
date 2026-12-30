"""Small square pictures for the product index -> images/thumbs/<id8>.jpg (from the approved cut or crop in data/display.json; nothing is redrawn)."""
import json, glob
from pathlib import Path
from PIL import Image, ImageOps
R = Path(__file__).resolve().parent.parent; D = json.loads((R / "data/display.json").read_text()); N = 260; (R / "images/thumbs").mkdir(exist_ok=True)
OVER = json.loads((R / "data/thumbs.json").read_text()) if (R / "data/thumbs.json").exists() else {}
for p in json.loads((R / "data/raw.json").read_text())["products"]:
    k = p["id"][:8]; d = OVER.get(k) or D.get(k) or {"photo": k + "/1"}
    if d.get("cut"):
        c = Image.open(R / f"images/cut/{d['cut']}.png").convert("RGBA"); c = c.crop(c.getchannel("A").point(lambda v: 255 * (v > 20)).getbbox()); c.thumbnail((N - 24, N - 24)); im = Image.new("RGB", (N, N), "#E6D7BC"); im.paste(c, ((N - c.width) // 2, (N - c.height) // 2), c)
    else:
        im = ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{d['photo']}.*"))[0])).convert("RGB"); w, h = im.size
        if d.get("crop"): x0, y0, x1, y1 = d["crop"]; im = im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
        im = ImageOps.fit(im, (N, N), Image.LANCZOS, centering=(.5, d.get("cy", .4)))
    im.save(R / f"images/thumbs/{k}.jpg", quality=88)
