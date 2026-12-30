"""Contact sheet of cut-outs on a chosen colour: sheet.py out.jpg cell name..."""
import sys; from PIL import Image; from pathlib import Path
R=Path(__file__).resolve().parent.parent; out,c,*n=sys.argv[1:]; c=int(c)
W=min(len(n),5); im=Image.new("RGB",(W*c,-(-len(n)//W)*c),"#5C6B45")
for k,x in enumerate(n):
    a=Image.open(R/f"images/cut/{x}.png"); a.thumbnail((c-10,c-10)); im.paste(a,(k%W*c+5,k//W*c+5),a)
im.save(out,quality=92)
