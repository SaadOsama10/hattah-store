"""Print file: mark the trimmed page (297 x 210) inside the 3 mm bleed. Both files: title and Arabic reading direction."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, RectangleObject, DictionaryObject, BooleanObject, TextStringObject
O = Path(__file__).resolve().parent.parent / "out"; mm = 72 / 25.4
for f in ("hattah-catalog-ar.pdf", "hattah-catalog-ar-print.pdf"):
    w = PdfWriter(clone_from=PdfReader(O / f))
    if "print" in f:
        for p in w.pages: W, H = float(p.mediabox.width), float(p.mediabox.height); p.trimbox = RectangleObject((3 * mm, 3 * mm, W - 3 * mm, H - 3 * mm)); p.bleedbox = RectangleObject((0, 0, W, H))
    w._root_object[NameObject("/ViewerPreferences")] = DictionaryObject({NameObject("/Direction"): NameObject("/R2L"), NameObject("/DisplayDocTitle"): BooleanObject(True)}); w._root_object[NameObject("/Lang")] = TextStringObject("ar"); w.add_metadata({"/Title": "HATTAH | حَطّة"}); w.write(O / f)
