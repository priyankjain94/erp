"""Approved V3 look: drawings only, no notes/tables/title block."""
import re
import wardrobe as W
from wardrobe import mm,INK
from reportlab.lib.colors import HexColor as X
SKIP=re.compile(r"HANGER ROD|SHOE RACK|TROUSER RACK|LOCKER|LOFT|CORNER UNIT RETURN|BLIND PANEL|^LONG$|^HANG$|^ELEVATION|^L \d")
ot=W.Draw.text; oline=W.Draw.rect
def text(s,x,y,t,size=1.7,anchor="m",rot=0,layer="TEXT",red=False,bold=False):
    t=str(t)
    if t=="LOCKER": s.arc(x,y+15,14,0,360,"HANDLE"); s.pl([(x,y+15),(x,y-5)],"HANDLE"); return
    if SKIP.search(t): return
    m=re.match(r"(?:DRAWER|HANGING|ACC\. TRAY|JEWEL\. TRAY|EXT\. DRAWER) (\d+)$",t)
    if m: t=m[1]; size=1.5; bold=False
    if red:
        t=re.sub(r"^[A-Z]\s+","",t); red=False; bold=False; size=1.7
        if re.match(r"^[A-Z]$",t): return
        t=t.replace("L CORNER UNIT","L CORNER")
    ot(s,x,y,t,size,anchor,rot,layer,red,bold)
def rect(s,x,y,w,h,layer,fill=False):
    oline(s,x,y,w,h,layer,fill or layer=="HANGER")
    if layer=="DRAWER" and h>160 and w>200:
        q=min(160,w*.35); oline(s,x+w/2-q/2,y+h-38,q,12,"HANDLE",True)
W.Draw.text=text; W.Draw.rect=rect; W.Draw.mask=lambda *a:None
def put(C,D,ox,oy,s):
    C.setFillColor(X("#F7F4F0"))
    for p in D.p:
        if p[0]=="pl" and p[1] in("CARCASS","SHELF") and len(p[2])==5:
            a,b=p[2][0]; c,d=p[2][2]
            if min(c-a,d-b)<=30: C.rect((ox+a/s)*mm,(oy+b/s)*mm,(c-a)/s*mm,(d-b)/s*mm,0,1)
    W.put(C,D,ox,oy,s)
