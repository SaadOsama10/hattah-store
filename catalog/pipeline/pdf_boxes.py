"""Title, language and right-to-left reading order of the finished file."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, DictionaryObject, BooleanObject, TextStringObject
f = Path(__file__).resolve().parent.parent / "out/hattah-catalog-ar.pdf"; w = PdfWriter(clone_from=PdfReader(f))
w._root_object[NameObject("/ViewerPreferences")] = DictionaryObject({NameObject("/Direction"): NameObject("/R2L"), NameObject("/DisplayDocTitle"): BooleanObject(True)}); w._root_object[NameObject("/Lang")] = TextStringObject("ar"); w.add_metadata({"/Title": "HATTAH | حَطّة"}); w.write(f)
