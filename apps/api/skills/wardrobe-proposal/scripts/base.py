"""Room geometry: leaves, plan sheet. Rooms come from job.py."""
import math,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import clean
from clean import W,mm,X,INK,put
import pymupdf as fitz
TMP=os.environ.get("WD_TMP") or "/tmp/wd"; os.makedirs(TMP,exist_ok=True); U=""
def R(name,wall,fill,cabs,sh,geo,**k):
    cs=[]
    for c in cabs:
        m,w=c[:2]; o=c[2] if len(c)>2 else None; d=dict(m=m,w=w)
        if m in("BL","BR"): d.update(door=o,hinge="R" if m=="BL" else "L")
        elif w<=600: d["doors"]=1
        if o=="open": d["open"]=True
        elif isinstance(o,str): d["shutter"]=o
        cs.append(d)
    return dict(name=name,wall=wall,fill=fill,cabs=cs,shutter=sh,geo=geo,**k)
rooms=[]
# architect's lines that a mask has to cross, drawn back in px
REDRAW={}
def leaves(r):
    o=[];u=r["fill"][0]
    for c in r["cabs"]:
        w=c["w"]
        if c.get("open"): o+=[(u,u+w,"",0)]
        elif c["m"]=="LC": o+=[(u,u+w-600,"L",1),(u+w-600,u+w,"",0)] if (c.get("corner") or r["corner"])=="R" else [(u,u+600,"",0),(u+600,u+w,"R",1)]
        elif c["m"]=="BL": o+=[(u,u+w-c["door"],"",0),(u+w-c["door"],u+w,"R",1)]
        elif c["m"]=="BR": o+=[(u,u+c["door"],"L",1),(u+c["door"],u+w,"",0)]
        elif w<=600: o+=[(u,u+w,c.get("hinge") or ("R" if r.get("corner")=="L" else "L"),1)]
        else: o+=[(u,u+w/2,"L",1),(u+w/2,u+w,"R",1)]
        u+=w
    return o
def external(r,k):
    sh=W.shell
    def shell(D,run,kk,inner): sh(D,dict(run,cabs=[dict(w=b-a) for a,b,_,_ in leaves(r)]),kk,inner)
    W.shell=shell; D=W.external(r,k); W.shell=sh
    for a,b,h,ok in leaves(r):
        if not ok: continue
        x0,x1=(b,a) if h=="R" else (a,b); y0,y1=60,r["body"]
        for y in(y0,y1):
            n=int(math.dist((x0,(y0+y1)/2),(x1,y))/(2.2*k)); P=[(x1+(x0-x1)*i/n,y+((y0+y1)/2-y)*i/n) for i in range(n+1)]
            for i in range(0,n,2): D.pl([P[i],P[i+1]],"FLUTE")
    return D
def plan(room,k):
    t,f,Q,cr,lf,ms,runs=room; D=W.Draw(); cw,ch=(cr[2]-cr[0])*Q,(cr[3]-cr[1])*Q
    M=[((a-cr[0])*Q,-(d-cr[1])*Q,(c-a)*Q,(d-b)*Q) for a,b,c,d in ms]
    for a,b,c,d in REDRAW.get(t,[]): D.pl([((a-cr[0])*Q,-(b-cr[1])*Q),((c-cr[0])*Q,-(d-cr[1])*Q)],"SHUTTER")
    for r in runs:
        side,px,py=r["geo"]; x0,y0=(px-cr[0])*Q,(py-cr[1])*Q
        def P(u,v): return {"T":(x0+u,-(y0+v)),"D":(x0-u,-(y0-v)),"L":(x0+v,-(y0-u)),"R":(x0-v,-(y0+u))}[side]
        def box(a,b,c,d,layer):
            p,q=P(a,c),P(b,d); D.rect(min(p[0],q[0]),min(p[1],q[1]),abs(p[0]-q[0]),abs(p[1]-q[1]),layer)
        u=r["fill"][0]; rot=0 if side in"TD" else 90
        def tx(uu,v,s,z): a,c=P(uu,v); W.Draw.text(D,a+(.6*k if rot else 0),c-(0 if rot else .6*k),s,z,"m",rot)
        if u: box(0,u,0,600,"FILLER")
        for c in r["cabs"]:
            w=c["w"]
            if c["m"]=="LC":
                if c.get("lead",r["name"]=="A"):   # one wall of each corner pair draws the L
                    A=(lambda a:u+w-a) if (c.get("corner") or r["corner"])=="R" else (lambda a:u+a)
                    D.pl([P(A(0),0),P(A(w),0),P(A(w),600),P(A(600),600),P(A(600),w),P(A(0),w),P(A(0),0)],"CARCASS"); tx(A(330),330,"L CORNER",1.6)
            else:
                box(u,u+w,0,600,"CARCASS"); tx(u+w/2,300,W.label(c).replace(" CORNER",""),1.6)
                if c.get("open"): tx(u+w/2,430,"open",1.4)
            u+=w
        if r["fill"][1]: box(u,r["wall"],0,600,"FILLER")
        for a,b,h,ok in leaves(r):
            if not ok:
                if any(c["m"] in("BL","BR") for c in r["cabs"]): box(a,b,600,622,"SHUTTER")
                continue
            hh,s=(a,1) if h=="L" else (b,-1); n=b-a
            box(a+2,b-2,600,622,"SHUTTER"); box(hh,hh+s*22,622,600+n,"SHUTTER")
            D.pl([P(hh+s*n*math.cos(i*math.pi/36),612+n*math.sin(i*math.pi/36)) for i in range(19)],"FLUTE")
        off={"T":0,"D":-ch,"L":0,"R":cw}[side]; sg={"T":1,"D":-1,"L":-1,"R":1}[side]
        p=P(r["wall"]/2,0); at=lambda l:off+sg*l*k; a,c=(p[0],at(22)) if side in"TD" else (at(22),p[1])
        D.arc(a,c,3.2*k,0,360,"SHUTTER"); W.Draw.text(D,a,c-1.2*k,r["name"]+" ",2.8,"m",0,bold=True)
        ee=[r["fill"][0]]
        for c in r["cabs"]: ee.append(ee[-1]+c["w"])
        for lvl,seq in((6,[(ee[i],ee[i+1]) for i in range(len(ee)-1)]),(13,[(0,r["wall"])])):
            for a,b in seq:
                p,q=P(a,0),P(b,0); lab=f"{b-a:g}" if lvl==6 else f"{r['wall']:g}  ({W.ft(r['wall'])})"
                if side in"TD": D.dimh(min(p[0],q[0]),max(p[0],q[0]),at(lvl+(2 if side=="D" else 0)),.8*k,lab)
                else: D.dimv(at(lvl+(2 if side=="R" else 0)),min(p[1],q[1]),max(p[1],q[1]),.8*k,lab)
    return D,M,cw,ch
def cnt(r): 
    L=[q[0] for c in r["cabs"] for q in c["log"]]; return dict(drawers=sum(q in"de" for q in L),trays=L.count("a"),lockers=L.count("L"),shoe=L.count("r"))
