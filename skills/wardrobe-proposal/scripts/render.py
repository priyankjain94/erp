"""Coloured elevations, PDF and DXF."""
"""V3: V2 geometry with material hatching. Primitives added to Draw.p: ("f",pts,colour) solid, ("l",pts,colour,weight) hatch line."""
import math,os,random,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import base as A
from base import W,mm,X,fitz,leaves,TMP,U
from reportlab.pdfbase.pdfmetrics import stringWidth as SWd
INK="#2B2622"; BRASS="#9C7638"; PAPER="#FFFFFF"
WAL=dict(base="#B18B66",panel="#BF9C78",grain="#7A5738",kind="veneer",draw="#C3A17D")
OAK=dict(base="#D8BD96",panel="#E3CDAB",grain="#A07D50",kind="veneer",draw="#DFC7A2")
SAGE=dict(base="#B7BEB2",panel="#C8CEC3",ring="#A3AB9D",grain="#7E877A",kind="pu",draw="#D3C2A6",dgrain="#9A8159")
PAL={}; BACK="#F6F1E8"; CARC="#E6DAC6"
CLO=["#E9E1D3","#C9B79C","#8C8F82","#5E6872","#B9826A","#D8C9B4","#3F464D","#A7A99B","#F2ECE2","#7D6A58"]
class P:
    def __init__(s): s.q=[]
    def f(s,pts,c): s.q.append(("f",pts,c))
    def r(s,x,y,w,h,c):
        if w>0 and h>0: s.f([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],c)
    def l(s,pts,c,w=.09): s.q.append(("l",pts,c,w))
    def box(s,x,y,w,h,c,o=INK,lw=.12): s.r(x,y,w,h,c); s.l([(x,y),(x+w,y),(x+w,y+h),(x,y+h),(x,y)],o,lw)
def straight(p,x,y,w,h,c,R,pitch=26,horiz=False,lw=.07):
    a,b=(h,w) if horiz else (w,h); n=max(2,int(a/pitch)); ph=R.random()*6; am=min(pitch*.28,5)
    for i in range(1,n):
        u=a*i/n+R.uniform(-.25,.25)*pitch; m=max(3,int(b/110)); t0=R.choice([0,0,0,R.uniform(0,.3)]); t1=R.choice([1,1,1,R.uniform(.7,1)])
        pts=[]
        for j in range(m+1):
            v=b*(t0+(t1-t0)*j/m); q=min(a-1,max(1,u+am*math.sin(v/330+ph+i*.13))); pts.append((x+v,y+q) if horiz else (x+q,y+v))
        p.l(pts,c,lw*R.choice([.7,1,1,1.5]))
def cathedral(p,x,y,w,h,c,R,mir=False):
    """flat-sawn veneer: nested arches in the middle, straight grain at the edges"""
    off=w*R.uniform(.44,.5); cx=x+(w-off if mir else off); hb=w*.30; Ln=h*.10+90
    k=0; yj=y+R.uniform(40,120)
    while yj<y+h+Ln*3.2:
        q=hb*(.72+.28*((k*7)%5)/4); pts=[]
        for sg in(-1,1):
            side=[]
            for t in range(0,25):
                d=Ln*3.4*(t/24)**2; side.append((cx+sg*q*(1-math.exp(-d/Ln)),yj-d))
            pts=(side[::-1] if sg<0 else pts+side[1:])
        seg=[]
        for a in pts:
            if y<a[1]<y+h: seg.append(a)
            elif len(seg)>1: p.l(seg,c,.075); seg=[]
            else: seg=[]
        if len(seg)>1: p.l(seg,c,.075*R.choice([.8,1,1.5]))
        yj+=R.uniform(75,125); k+=1
    L=cx-hb-x; Rr=x+w-cx-hb
    straight(p,x,y,L,h,c,R,15); straight(p,cx+hb,y,Rr,h,c,R,15)
def diag(p,x,y,w,h,c,pitch,lw=.06,sg=1):
    k=-h
    while k<w:
        a,b=max(0,k),min(w,k+h)
        if b>a: p.l([(x+a,y+(a-k if sg>0 else h-a+k)),(x+b,y+(b-k if sg>0 else h-b+k))],c,lw)
        k+=pitch
def clothes(p,x,y,w,h,R):
    top=y+h-72; a=x+w*.05; end=x+w*R.uniform(.74,.84); long=h>1500
    base=R.sample(CLO,5)
    while a<end:
        g=R.uniform(40,66); L=(R.uniform(.62,.8) if not long else R.uniform(.68,.86))*(h-120) if h>1000 else R.uniform(.7,.86)*(h-120); c=R.choice(base); cx=a+g/2; b=top-38
        p.l([(cx,b),(cx,top+14),(cx+8,top+24)],INK,.1)
        fl=g*.1; pts=[(a+g*.36,b),(a+g*.64,b),(a+g*.92,b-26),(a+g,b-70),(a+g+fl,b-L),(a-fl,b-L),(a,b-70),(a+g*.08,b-26)]
        p.f(pts,c); p.l(pts+[pts[0]],INK,.09)
        for q in(.3,.62): p.l([(a+g*q,b-70),(a+g*(q+.02),b-L+R.uniform(0,90))],INK,.05)
        a+=g+R.choice([3,5,8,8,26])
def folded(p,x,y,w,h,R):
    n=max(2,min(6,int((h*.62)/42))); a=y; base=R.sample(CLO,4)
    for i in range(n):
        t=R.uniform(32,42); d=R.uniform(0,8); c=R.choice(base); xx,ww=x+d,w-2*d; q=t*.45
        pts=[(xx+q,a),(xx+ww,a),(xx+ww,a+t),(xx+q,a+t),(xx+q*.3,a+t*.8),(xx,a+t/2),(xx+q*.3,a+t*.2)]
        p.f(pts,c); p.l(pts+[pts[0]],INK,.09); p.l([(xx+q,a+t/2),(xx+ww,a+t/2)],INK,.05); a+=t
def crate(p,x,y,w,h,R):
    c=R.choice(["#CBB28D","#D9CBB4","#A89C88"]); p.box(x,y,w,h*.78,c); diag(p,x,y,w,h*.78,"#8F7B5C",22,.05); diag(p,x,y,w,h*.78,"#8F7B5C",22,.05,-1); p.box(x-6,y+h*.78,w+12,h*.22,c); p.box(x+w/2-32,y+h*.4,64,24,"#F6F1E8")
def bag(p,x,y,w,h,R):
    c=R.choice(["#A9714F","#5B4A3E","#C9A878","#7E8579","#8E5B4A"]); b=h*.62
    n=16; p.l([(x+w*.5+w*.24*math.cos(math.pi*i/n),y+b-4+(h-b)*math.sin(math.pi*i/n)) for i in range(n+1)],INK,.22)
    pts=[(x+w*.02,y),(x+w*.98,y),(x+w*.88,y+b),(x+w*.12,y+b)]; p.f(pts,c); p.l(pts+[pts[0]],INK,.12); p.l([(x+w*.08,y+b*.66),(x+w*.92,y+b*.66)],INK,.08); p.box(x+w/2-10,y+b*.58,20,22,"#D9B65F",INK,.06)
def case(p,x,y,w,h,R):
    c=R.choice(["#8B6A4E","#59636B","#B79B74"]); p.box(x,y,w,h,c); p.box(x+w/2-50,y+h,100,20,BACK)
    for q in(.22,.78): p.box(x+w*q-9,y,18,h,"#E3D3B5",INK,.07)
    p.l([(x,y+h*.5),(x+w,y+h*.5)],INK,.08)
def shoes(p,x,y,w,h,R):
    n=max(1,int(w/125)); g=w/n
    for i in range(n):
        c=R.choice(["#5B4A3E","#A9714F","#3F464D","#C9B79C"])
        for d in(0,46):
            a=x+g*i+g/2-46+d; pts=[(a,y),(a+42,y),(a+42,y+16),(a+37,y+44),(a+27,y+54),(a+15,y+54),(a+5,y+44),(a,y+16)]; p.f(pts,c); p.l(pts+[pts[0]],INK,.08)
def fillzones(p,zs,M,R,bags=False,dim=False):
    g=M.get("dgrain",M["grain"])
    for k,x,z,w,h in zs:
        if k in("H","h"): clothes(p,x,z,w,h,R)
        elif k in("d","dd","a","j"):
            xs=[(x+25,w-50)] if k!="dd" else [(x+25,w/2-25),(x+w/2,w/2-25)]
            for a,b in xs:
                p.r(a,z,b,h,M["draw"] if k!="a" else "#B98A63")
                straight(p,a,z,b,h,g,R,17,True,.07) if k!="a" else diag(p,a,z,b,h,"#8A6040",16,.05)
        elif k=="L": p.r(x,z,w-25,h,"#8D8A84"); diag(p,x,z,w-25,h,"#5F5C57",18,.05)
        elif k=="r": shoes(p,x+20,z+h*.54,w-40,h,R)
        elif k=="o" and h>=240:
            if bags: bag(p,x+w*.12,z,w*.62,h*.74,R); continue
            m=max(1,round(w/330)); u=w*.9/m
            for i in range(m):
                a=x+w*.03+u*i
                if h>500 and i%2==0: crate(p,a+12,z,u*.72,min(230,h*.42),R)
                elif h>500: folded(p,a+5,z,u*.78,h*.6,R)
                elif i%3==2 or h<255: crate(p,a+10,z,u*.7,h*.55,R)
                else: folded(p,a+5,z,u*.78,h,R)
        elif k=="p2":
            for j in(0,1): folded(p,x+w/2*j+14,z,w/2-34,h*.9,R)
        elif k=="loft":
            if bags: crate(p,x+w*.12,z,w*.62,240,R); continue
            if w<330: folded(p,x+20,z,w-70,420,R)
            elif w<600: case(p,x+w*.1,z,w*.66,300,R)
            else: case(p,x+w*.04,z,w*.46,330,R); folded(p,x+w*.56,z,w*.3,400,R)
def leaf(p,a,z,w,h,M,sh,R,mir,loft):
    a+=1.5; z+=1.5; w-=3; h-=3
    if M["kind"]=="veneer":
        fr=75 if sh=="TESSERA" else 60
        p.r(a,z,w,h,M["base"]); straight(p,a,z,fr,h,M["grain"],R,13); straight(p,a+w-fr,z,fr,h,M["grain"],R,13)
        ph=[(z+fr,h-2*fr)] if loft or sh=="TESSERA" else [(z+60,690),(z+820,h-880)]
        ys=[(z,fr),(z+h-fr,fr)]+([(z+750,70)] if len(ph)>1 else [])
        for q,t in ys: p.r(a+fr,q,w-2*fr,t,M["base"]); straight(p,a+fr,q,w-2*fr,t,M["grain"],R,13,True)
        for q,t in ph: p.r(a+fr,q,w-2*fr,t,M["panel"]); cathedral(p,a+fr,q,w-2*fr,t,M["grain"],R,mir)
    else:
        p.r(a,z,w,h,M["base"])
        ph=[(z+50,h-100)] if loft else [(z+50,810),(z+910,h-960)]
        for q,t in ph:
            i=0 if loft else 55
            p.r(a+50,q,w-100,t,M["ring"]); p.r(a+50+i,q+i,w-100-2*i,t-2*i,M["panel"]); diag(p,a+50+i,q+i,w-100-2*i,t-2*i,M["grain"],24,.06,1 if mir else -1)
def surround(p,r,H,walls):
    Wd=r["wall"]; t=62; a=-t if "L" in walls else 0; b=Wd+(t if "R" in walls else 0)
    parts=[(a,H,b-a,t)]+([(-t,0,t,H)] if "L" in walls else [])+([(Wd,0,t,H)] if "R" in walls else [])
    for q in parts: p.box(*q,"#D6D2CB",INK,.3); diag(p,*q,"#8B867D",22,.07)
def base(r,p,H,M,R):
    for a,b in((0,r["fill"][0]),(r["wall"]-r["fill"][1],r["fill"][1])): p.r(a,0,b,H,M["base"])
def hidden(r):
    x=r["fill"][0]; o=[]
    for c in r["cabs"]:
        if c["m"]=="LC": o.append(x+c["w"]-600 if (c.get("corner") or r["corner"])=="R" else x)
        x+=c["w"]
    return o
def compose(D,p):
    D.p=p.q+[q for q in D.p if not(q[0]=="pl" and q[1]=="HATCH")]; return D
def internal(r,k,M,walls):
    R=random.Random(r["wall"]); D=W.internal(r,k); H=r["body"]+r["loft"]; p=P(); surround(p,r,H,walls); p.r(0,0,r["wall"],H,BACK); base(r,p,H,M,R)
    for q in D.p:
        if q[0]=="pl" and q[1] in("CARCASS","SHELF") and len(q[2])==5:
            (a,b),(c,d)=q[2][0],q[2][2]
            if min(c-a,d-b)<=30: p.r(a,b,c-a,d-b,CARC)
    x=r["fill"][0]; ox=[]
    for c in r["cabs"]:
        if c.get("open"): ox.append((x,x+c["w"]))
        if c["m"] in("BL","BR"): p.r(x+(c["door"] if c["m"]=="BR" else 18),60,c["w"]-c["door"]-18,r["body"]-85,M["base"])
        x+=c["w"]
    for hx in hidden(r): p.r(hx,0,600,H,"#ECE8E1"); diag(p,hx,0,600,H,"#A9A399",45,.07)
    f=lambda z:any(a<=z[1]<b for a,b in ox); fillzones(p,[z for z in D.z if f(z)],M,R,True); fillzones(p,[z for z in D.z if not f(z)],M,R)
    return compose(D,p)
def external(r,k,M,walls):
    R=random.Random(r["wall"]+7); D=A.external(r,k); B=r["body"]; H=B+r["loft"]; p=P(); surround(p,r,H,walls); base(r,p,H,M,R)
    p.r(r["fill"][0],0,r["wall"]-sum(r["fill"]),60,"#6B5A4A"); hx=hidden(r)
    x=r["fill"][0]; lv=leaves(r); mir=False
    for c in r["cabs"]:
        w=c["w"]
        if c.get("open"):
            p.r(x,0,w,H,BACK); T=W.Draw(); W.cabinet(T,c,x,B,r["loft"])
            for q in T.p:
                if q[0]=="pl" and q[1] in("CARCASS","SHELF") and len(q[2])==5:
                    (a,b),(cc,d)=q[2][0],q[2][2]; p.r(a,b,cc-a,d-b,CARC)
            fillzones(p,T.z,M,R,True); D.p=[q for q in D.p if not(q[0]=="t" and x<q[2]<x+w and 0<q[3]<H)]
        for a,b,h,ok in lv:
            if not(x-.1<=a and b<=x+w+.1): continue
            if ok and c["shutter"]=="EPONA":
                if a>x+.1: continue
                p.r(x,60,w,H-60,"#EAD3AE"); T=W.Draw(); W.cabinet(T,dict(c,m=c["m"]),x,B,r["loft"]); zz=T.z; q0=len(p.q); fillzones(p,zz,dict(M,draw="#CFAE84"),R)
                for q in T.p:
                    if q[0]=="pl" and q[1] in("CARCASS","SHELF","DRAWER"): p.l([(u,max(60,v)) for u,v in q[2]],"#94714A" if q[1]!="DRAWER" else "#3A2612",.1 if q[1]!="DRAWER" else .2)
                    elif q[0]=="pl" and q[1]=="HANGER": p.f(q[2],BRASS)
                p.q[q0:]=[(q[0],q[1],mix(q[2],"#EAD3AE",.42))+tuple(q[3:]) for q in p.q[q0:]]
                nl=c.get("doors",2); lw_=w/nl
                if nl==1: D.p=[(q[0],q[1],[(u+31,v) for u,v in q[2]])+tuple(q[3:]) if q[0]=="pl" and q[1]=="HANDLE" and x<q[2][0][0]<x+w else q for q in D.p]
                for j in range(nl):
                    aa=x+lw_*j
                    for z0,hh in((60,B-60),(B,r["loft"])):
                        for (e,g,u,v) in((aa,z0,lw_,20),(aa,z0+hh-20,lw_,20),(aa,z0,20,hh),(aa+lw_-20,z0,20,hh)): p.r(e,g,u,v,"#4A4038")
                        gw=lw_-40
                        for s0 in(.18,.30,.34,.58): 
                            sl=min(hh*.32,gw*1.7); yb=z0+hh*s0+hh*.05; p.l([(aa+20,yb),(aa+20+gw,min(yb+sl,z0+hh-20))],"#FFFFFF",.22 if s0 in(.18,.34) else .1)
            elif ok:
                leaf(p,a,60,b-a,B-60,M,c["shutter"],R,mir,False); leaf(p,a,B,b-a,r["loft"],M,c["shutter"],R,mir,True); mir=not mir
            elif c["m"] in("BL","BR"):
                for z0,hh in((60,B-60),(B,r["loft"])): p.r(a,z0,b-a,hh,M["base"]); straight(p,a,z0,b-a,hh,M["grain"],R,20)
        x+=w
    for hq in hx: p.r(hq,0,600,H,"#ECE8E1"); diag(p,hq,0,600,H,"#A9A399",45,.07)
    return compose(D,p)
def mix(a,b,t):
    f=lambda c:[int(c[i:i+2],16) for i in(1,3,5)]; return "#%02X%02X%02X"%tuple(round(u*(1-t)+v*t) for u,v in zip(f(a),f(b)))
def put(C,D,ox,oy,s,halo=False):
    C.setLineJoin(1); C.setLineCap(1)
    def path(pts,close=False):
        q=C.beginPath()
        for i,(a,b) in enumerate(pts): (q.lineTo if i else q.moveTo)((ox+a/s)*mm,(oy+b/s)*mm)
        if close: q.close()
        return q
    for q in D.p:
        if q[0]=="f": C.setFillColor(X(q[2])); C.drawPath(path(q[1],True),0,1)
        elif q[0]=="l": C.setStrokeColor(X(q[2])); C.setLineWidth(q[3]*mm); C.drawPath(path(q[1]),1,0)
        elif q[0]=="pl":
            br=q[1] in("HANDLE","HANGER"); C.setStrokeColor(X("#5E4520" if br else INK)); C.setFillColor(X(BRASS)); C.setLineWidth(W.LW[q[1]]*mm*(.6 if br else .75)); knob=br and len(q[2])==37; C.drawPath(path(q[2]),1,1 if q[3] or knob else 0)
        elif q[0]=="t":
            _,_,a,b,t,z,an,rot,red,bold=q; fs=z*mm*1.25; f="IM" if bold else "IR"; C.saveState(); C.translate((ox+a/s)*mm,(oy+b/s)*mm); C.rotate(rot)
            if halo and z<1.6: wd=SWd(t,f,fs); o=-wd/2 if an=="m" else -wd; C.setFillColor(X("#FFFFFF")); C.roundRect(o-1.6,-1.5,wd+3.2,fs+1.6,1.4,0,1)
            C.setFillColor(X(INK)); C.setFont(f,fs); (C.drawCentredString if an=="m" else C.drawRightString)(0,0,t); C.restoreState()
def dxf(V,path):
    import ezdxf; from ezdxf.enums import TextEntityAlignment as TA; from ezdxf.colors import rgb2int
    d=ezdxf.new("R2010",setup=True); d.units=4; ms=d.modelspace(); tc=lambda c:rgb2int(tuple(int(c[i:i+2],16) for i in(1,3,5)))
    for k in W.LW: d.layers.add("AHF_"+k,color=7)
    for k in("MATERIAL_FILL","MATERIAL_HATCH"): d.layers.add("AHF_"+k,color=8)
    ox=0
    for n,D in V:
        P_=[q for p in D.p if p[0]=="pl" for q in p[2]]; a=min(q[0] for q in P_); c=max(q[0] for q in P_); b=min(q[1] for q in P_); S=ox-a
        for p in D.p:
            if p[0]=="f": h=ms.add_hatch(dxfattribs={"layer":"AHF_MATERIAL_FILL","true_color":tc(p[2])}); h.paths.add_polyline_path([(u+S,v) for u,v in p[1]],is_closed=True)
            elif p[0]=="l": ms.add_lwpolyline([(u+S,v) for u,v in p[1]],dxfattribs={"layer":"AHF_MATERIAL_HATCH","true_color":tc(p[2])})
            elif p[0]=="pl":
                Q=[(u+S,v) for u,v in p[2]]; cl=len(Q)>3 and math.dist(Q[0],Q[-1])<.01; ms.add_lwpolyline(Q[:-1] if cl else Q,close=cl,dxfattribs={"layer":"AHF_"+p[1]})
            elif p[0]=="t": ms.add_text(p[4],height=p[5]*18,rotation=p[7],dxfattribs={"layer":"AHF_TEXT"}).set_placement((p[2]+S,p[3]),align=TA.CENTER if p[6]=="m" else TA.RIGHT)
        ms.add_text(n,height=70,dxfattribs={"layer":"AHF_TEXT"}).set_placement((ox,b-250)); ox+=c-a+1500
    d.saveas(path)
def grey(g):
    d=fitz.open(g); d[0].recolor(1); return d
WALLS={}; BODY={}
LOGO=os.environ.get("AHF_LOGO")
def main(out):
    from reportlab.pdfgen import canvas
    for room in A.rooms:
        lf=room[4]
        for r in room[6]: r["lofts"]=lf; r["loft"]=sum(lf); r["body"]=BODY[room[0]]; r["tall"]=True; r["height"]=r["body"]+sum(lf)
        W.prep(dict(project="",room=room[0],runs=room[6]))
    W.fonts(); C=canvas.Canvas(TMP+"/ov3.pdf",pagesize=(420*mm,297*mm)); V=[]; bg={}; pn=0
    def head(t,s):
        C.setFillColor(X(INK)); C.setFont("IM",12); C.drawString(14*mm,284*mm,t); 
        if LOGO: C.drawImage(LOGO,386*mm,276.6*mm,20*mm,17.4*mm,preserveAspectRatio=True,anchor="e")
        else: C.setFont("IL",13); C.drawRightString(406*mm,284*mm,"Akshat Home Furnishing")
        C.setFont("IR",8); C.drawRightString(406*mm,6.5*mm,f"1:{s}")
    for i,room in enumerate(A.rooms,1):
        t,f,Q,cr,lf,ms,runs=room; M=PAL[i]; W.TIERS=lf; t0=t; t=f"{i}   {t}"; sides={r["geo"][0] for r in runs}; T,B=26*("T" in sides),26*("D" in sides); Lm,Rm=26*("L" in sides),26*("R" in sides)
        cw,ch=(cr[2]-cr[0])*Q,(cr[3]-cr[1])*Q; s=next(z for z in(15,20,25,30,40) if ch/z+T+B<=264 and cw/z+Lm+Rm<=392)
        D,Mk,cw,ch=A.plan(room,s); p=P(); R=random.Random(i)
        for q in D.p:
            if q[0]!="pl" or q[1] not in("CARCASS","SHUTTER","FILLER"): continue
            xs=[a for a,_ in q[2]]; ys=[b for _,b in q[2]]; x0,y0,w,h=min(xs),min(ys),max(xs)-min(xs),max(ys)-min(ys)
            if q[1]=="SHUTTER":
                if len(q[2])==5: p.r(x0,y0,w,h,M["grain"])
            elif len(q[2])==5: p.r(x0,y0,w,h,M["panel"]); straight(p,x0,y0,w,h,M["grain"],R,30,w>h)
            else:
                p.f(q[2],M["panel"]); x1,y1=x0+w,y0+h; straight(p,x0,y1-600,w,600,M["grain"],R,30,True); straight(p,x1-600,y0,600,h-600,M["grain"],R,30)
        D.p=p.q+D.p; V.append((f"{i} PLAN",D)); hh=ch/s; x=(420-cw/s+Lm-Rm)/2; top=8+(268-hh-T-B)/2+B+hh; bg[pn]=(f,cr,(x,top,cw/s,hh))
        C.setFillColor(X("#FFFFFF")); [C.rect((x+a/s)*mm,(top+b/s)*mm,c/s*mm,d/s*mm,0,1) for a,b,c,d in Mk]
        head(t+", plan",s); put(C,D,x,top,s,True); C.showPage(); pn+=1
        for r in runs:
            wl=WALLS[f"{i}{r['name']}"]; wide=r["wall"]>4500; s=next(z for z in(15,20,25) if (1 if wide else 2)*((r["wall"]+124)/z+17)<=405)
            od=W.Draw.dimv
            if "L" in wl: W.Draw.dimv=lambda D,x,a,b,k,t=None:od(D,x-62,a,b,k,t)
            I=internal(r,s,M,wl); E=external(r,s,M,wl); W.Draw.dimv=od
            for D in(I,E): D.p=[q[:3]+(q[3]+62,)+q[4:] if q[0]=="t" and q[3]>r["height"] else q for q in D.p]
            n=t+f", wall {r['name']}"; V+=[(f"{i}{r['name']} INTERNAL",I),(f"{i}{r['name']} EXTERNAL",E)]
            for it in ([[("Internal",I)],[("External",E)]] if wide else [[("Internal",I),("External",E)]]):
                head(n,s); B_=[W.bbox(d) for _,d in it]; ws=[(b[2]-b[0])/s for b in B_]; g=(420-sum(ws))/(len(it)+1); xx=g; assert g>4,g
                tp=r["height"]+62+4*s; bt=min(q[1] for q in B_)
                for (cap,d),b,w in zip(it,B_,ws):
                    oy=max(14,(272-(tp-bt)/s)/2+9)-bt/s; put(C,d,xx-b[0]/s,oy,s,True); C.setFillColor(X(INK)); C.setFont("IR",9); C.drawCentredString((xx+w/2+(4 if cap=="Internal" else 0))*mm,(oy+bt/s-6)*mm,cap); xx+=w+g
                C.showPage(); pn+=1
    C.save(); dxf(V,out+".dxf"); ov=fitz.open(TMP+"/ov3.pdf"); doc=fitz.open()
    for k in range(len(ov)):
        p=doc.new_page(width=420*mm,height=297*mm)
        if k in bg:
            f,cr,(x,top,w,h)=bg[k]; g=f"{TMP}/{abs(hash(f))}.pdf"; g2=g[:-4]+"_g.pdf"; (os.system(f"pdftocairo -pdf '{U}{f}.pdf' {g}") if __import__("shutil").which("pdftocairo") else fitz.open(f"{U}{f}.pdf").save(g)); y=297-top
            p.show_pdf_page(fitz.Rect(x*mm,y*mm,(x+w)*mm,(y+h)*mm),grey(g),0,clip=fitz.Rect(*[v*72/130 for v in cr]))
        p.show_pdf_page(p.rect,ov,k)
    doc.set_metadata({"title":"Mr. Agrawal residence, Indore: walk-in wardrobes, hatched"}); doc.save(out+".pdf",garbage=4,deflate=True); print(len(doc),"pages")
