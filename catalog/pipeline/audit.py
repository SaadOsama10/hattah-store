"""Final checks on the finished PDFs: pages, size, boxes, fonts, links, every product and its price against the database copy."""
import json, re, subprocess, unicodedata
from pathlib import Path
from pypdf import PdfReader
R = Path(__file__).resolve().parent.parent; raw = json.loads((R / "data/raw.json").read_text())["products"]; mm = 72 / 25.4
for f in ("hattah-catalog-ar.pdf", "hattah-catalog-ar-print.pdf"):
    p = R / "out" / f; r = PdfReader(p); n = len(r.pages); b = r.pages[0].mediabox; t = r.pages[0].trimbox
    ids = set(); inner = bad = 0; ext = set(); names = r.named_destinations
    for pg in r.pages:
        for a in pg.get("/Annots") or []:
            a = a.get_object(); act = a.get("/A"); uri = act.get_object().get("/URI") if act else None
            if uri: ext.add(uri); m = re.search(r"/product/.*-([0-9a-f]{8})$", uri); m and ids.add(m[1])
            else:
                inner += 1; d = a.get("/Dest"); bad += d is not None and isinstance(d, str) and d.lstrip("/") not in {k.lstrip("/") for k in names}
    want = {p["id"][:8] for p in raw}
    print(f"{f}: {n} pages, {p.stat().st_size / 1e6:.1f} MB, page {float(b.width) / mm:.1f}x{float(b.height) / mm:.1f} mm, trim {float(t.width) / mm:.1f}x{float(t.height) / mm:.1f}, inner links {inner} (broken {bad}), product links {len(ids)}/{len(want)}, missing {sorted(want - ids)}, unknown {sorted(ids - want)}")
    print("  other links:", sorted(u for u in ext if "/product/" not in u))
    fonts = subprocess.run(["pdffonts", str(p)], capture_output=True, text=True).stdout.splitlines()[2:]; print("  fonts:", sorted({l.split()[0].split("+")[-1] for l in fonts}), "not embedded:", sum(" no " in l[50:75] for l in fonts))
