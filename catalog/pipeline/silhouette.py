"""Silhouettes of products that stay in their ORIGINAL photograph. Never used to cut: only lets the thread pass behind and grounds a contact shadow.
Usage: silhouette.py id8/n ...  -> images/sil/id8-n.png (cached)"""
import sys, glob, cv2, numpy as np
from pathlib import Path
from PIL import Image, ImageOps
import birefnet
R = Path(__file__).resolve().parent.parent; todo = [k for k in sys.argv[1:] if not (R / f"images/sil/{k.replace('/', '-')}.png").exists()]
if todo:
    s = birefnet.session("gen")
    for k in todo:
        a = np.asarray(ImageOps.exif_transpose(Image.open(glob.glob(str(R / "source" / f"{k}.*"))[0])).convert("RGB")); m = birefnet.predict(s, a)
        cv2.imwrite(str(R / f"images/sil/{k.replace('/', '-')}.png"), (np.clip(m, 0, 1) * 255).astype("uint8")); print(k, round(float(m.mean()), 3), flush=True)
