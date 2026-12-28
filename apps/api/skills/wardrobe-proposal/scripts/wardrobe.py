#!/usr/bin/env python3
"""Makemyspace wardrobe elevations from catalogue modules.
  wardrobe.py suggest 3048                 straight-wall width options
  wardrobe.py suggest-l 3048 2438          L-wall options with a corner unit
  wardrobe.py draw job.json outbase        -> outbase.pdf (A3) + outbase.dxf (1:1 mm)
  wardrobe.py library out.pdf              all modules / all shutters, for checking
Needs: pip install reportlab ezdxf"""
import sys,json,math,os,re
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from modules import M,LC,BC,SH
import shutters
HERE=os.path.dirname(os.path.abspath(__file__)); AS=os.path.join(HERE,"..","assets")
SK=60; BODY=2100; MID=850
RED="#F40009"; INK="#1A1A1A"; WARM="#F7F4F0"
LW={"CARCASS":.35,"SHELF":.25,"DRAWER":.25,"HANGER":.3,"SHUTTER":.35,"SHUTTER_DETAIL":.13,"FLUTE":.06,"HANDLE":.25,"DIM":.13,"FILLER":.2,"HATCH":.06,"WALL":.5,"TEXT":.1}
TIERS=None
class Draw:
    def __init__(s): s.p=[]; s.z=[]
    def pl(s,pts,layer,fill=False): s.p.append(("pl",layer,pts,fill))
    def rect(s,x,y,w,h,layer,fill=False):
        if w>0 and h>0: s.pl([(x,y),(x+w,y),(x+w,y+h),(x,y+h),(x,y)],layer,fill)
    def arc(s,x,y,r,a,b,layer): s.pl([(x+r*math.cos(math.radians(a+(b-a)*i/36)),y+r*math.sin(math.radians(a+(b-a)*i/36))) for i in range(37)],layer)
    def text(s,x,y,t,size=1.7,anchor="m",rot=0,layer="TEXT",red=False,bold=False): s.p.append(("t",layer,x,y,str(t),size,anchor,rot,red,bold))
    def hatch(s,x,y,w,h,p,cross=False):
        for sg in((1,-1) if cross else (1,)):
            k=-h
            while k<w:
                a,b=max(0,k),min(w,k+h)
                if b>a: s.pl([(x+a,y+(a-k if sg>0 else h-a+k)),(x+b,y+(b-k if sg>0 else h-b+k))],"HATCH")
                k+=p
    def dimh(s,x0,x1,y,k,t=None,red=False):
        if x1-x0<1: return
        s.pl([(x0,y),(x1,y)],"DIM")
        for q in(x0,x1): s.pl([(q-k,y-k),(q+k,y+k)],"DIM"); s.pl([(q,y-1.6*k),(q,y+1.6*k)],"DIM")
        s.text((x0+x1)/2,y+k*.9,t or f"{x1-x0:.0f}",2.1,red=red)
    def dimv(s,x,y0,y1,k,t=None):
        if y1-y0<1: return
        s.pl([(x,y0),(x,y1)],"DIM")
        for q in(y0,y1): s.pl([(x-k,q-k),(x+k,q+k)],"DIM"); s.pl([(x-1.6*k,q),(x+1.6*k,q)],"DIM")
        if y1-y0<9*k: s.text(x-1.6*k,(y0+y1)/2-.7*k,t or f"{y1-y0:.0f}",1.8,"e")
        else: s.text(x-k*.9,(y0+y1)/2,t or f"{y1-y0:.0f}",2.1,rot=90)
    def mask(s,x,y,w,h): s.p.append(("m",None,x,y,w,h))
# ---------- module engine
def split(s,sep):
    out=[];cur="";d=0
    for c in s:
        d+=c in"{("; d-=c in"})"
        if c==sep and d==0: out.append(cur);cur=""
        else: cur+=c
    return [q.strip() for q in out+[cur] if q.strip()]
NAME={"d":"DRAWER","dd":"DRAWER","a":"ACC. TRAY","j":"JEWEL. TRAY","t":"TROUSER RACK","e":"EXT. DRAWER","r":"SHOE RACK","p2":"OPEN","p3":"OPEN","L":"LOCKER","H":"HANGER ROD","h":"HANGER ROD"}
class Bad(Exception): pass
def stack(D,s,x,y,w,h,t,log,ox,ow):
    it=[]
    for q in split(s,' '):
        if q[0]=="{": m=re.match(r"(\{.*\})(?::(\d+))?$",q); it.append([m[1],float(m[2]) if m[2] else None])
        elif q[0]=="T": it.append([q,None])
        elif q in"-=": it.append([q,t])
        else: a=q.split(":"); it.append([a[0],float(a[1]) if len(a)>1 else None])
    free=[i for i in it if i[1] is None]; rest=h-sum(i[1] for i in it if i[1] is not None)
    if rest<-1: raise Bad(f"module does not fit: {s} needs {-rest:.0f} mm more height")
    for i in free: i[1]=rest/len(free)
    if free and rest/len(free)<100: raise Bad(f"open bay only {rest/len(free):.0f} mm: {s}")
    if not free and rest>1 : it.append(["o",rest])
    z=y; cx=x+w/2
    for n,(k,hh) in enumerate(it):
        D.z.append((k,x,z,w,hh))
        if k in"-=": D.rect(x,z,w,t,"SHELF")
        elif k=="o": D.text(x+w-15,z+hh/2-12,f"{hh:.0f}",1.35,"e"); log.append(("open",hh,w))
        elif k in("d","a","j"):
            D.rect(x+25,z,w-50,hh,"DRAWER"); D.text(cx,z+hh/2-15,f"{NAME[k]} {hh:.0f}",1.35); log.append((k,hh,w-50))
        elif k=="dd":
            D.rect(x+25,z,w/2-25,hh,"DRAWER"); D.rect(cx,z,w/2-25,hh,"DRAWER")
            for q in(-.24,.24): D.text(cx+q*w,z+hh/2-15,f"DRAWER {hh:.0f}",1.2)
            log+= [("d",hh,w/2-25)]*2
        elif k=="e":
            z0=z-(t if n==0 else 0); D.rect(ox,z0,ow,hh+z-z0,"DRAWER"); D.text(cx,z+hh/2-15,f"EXT. DRAWER {hh:.0f}",1.35); log.append((k,hh,ow))
        elif k=="t":
            D.rect(x+25,z,w-50,hh,"DRAWER"); m=max(4,int(w/110))
            for i in range(m): D.arc(x+60+(w-120)*i/(m-1),z+hh/2,9,0,360,"DRAWER")
            D.text(cx,z-55,"TROUSER RACK",1.35); log.append((k,hh,w))
        elif k=="r":
            D.rect(x,z+hh*.3,w,hh*.24,"DRAWER"); D.text(cx,z+hh*.38,"SHOE RACK",1.2); log.append((k,hh,w))
        elif k[0] in"pq":
            m=int(k[1]); cw=(w-t*(m-1))/m
            for i in range(m):
                if i: D.rect(x+i*cw+(i-1)*t,z,t,hh,"SHELF")
                D.text(x+i*(cw+t)+cw/2,z+hh/2-12,f"{hh:.0f}",1.35)
            log+= [("open",hh,cw)]*m
        elif k=="L": D.rect(x,z,w-25,hh,"DRAWER"); D.text(cx,z+hh/2-15,"LOCKER",1.35); log.append((k,hh,w))
        elif k in"Hh":
            D.rect(x,z+hh-70,w,20,"HANGER"); 
            if w>330: D.text(cx,z+hh-125,"HANGER ROD",1.35)
            if w>400: D.text(cx,z+hh/2-40,f"HANGING {hh:.0f}",1.5,bold=True)
            else: D.text(cx,z+hh/2,"HANG",1.5,bold=True); D.text(cx,z+hh/2-55,f"{hh:.0f}",1.5,bold=True)
            log.append((k,hh,w))
        elif k[0]=="{":
            q=split(k[1:-1],";"); r=[float(v) for v in q[0].split(",")]; r.append(1-sum(r)); cl=w-18*(len(r)-1); a=x
            for i,(f,st) in enumerate(zip(r,q[1:])):
                stack(D,st,a,z,cl*f,hh,t,log,ox,ow); a+=cl*f
                if i<len(r)-1: D.rect(a,z,18,hh,"CARCASS"); a+=18
        elif k[0]=="T":
            m=re.match(r"T(\.\d+)([LR])\((.*)\)$",k); f=float(m[1]); sub=m[3]; tw=(w-18)*f
            th=sum(float(v.split(":")[1]) if ":" in v else t for v in split(sub,' ')); tx=x if m[2]=="L" else x+w-tw
            stack(D,sub,tx,z,tw,th,t,log,ox,ow); D.rect(tx if m[2]=="L" else tx-18,z+th,tw+18,t,"SHELF"); D.rect(x+tw if m[2]=="L" else tx-18,z,18,th,"CARCASS")
            D.rect(x,z+hh-70,w,20,"HANGER"); D.text(cx,z+hh-125,"HANGER ROD",1.35)
            hz=hh-th-t; D.text(cx,z+th+t+hz/2-40,f"HANGING {hz:.0f}",1.5,bold=True); q=x+tw+18+(w-tw-18)/2 if m[2]=="L" else x+(w-tw-18)/2
            D.text(q,z+th/2,f"LONG",1.35); D.text(q,z+th/2-50,f"{hh:.0f}",1.35); log+= [("H",hz,tw),("H",hh,w-tw-18)]
        z+=hh
def tk(w): return 18 if w<=900 else 25
def cabinet(D,c,x,body,loft,open_side=None,t=None):
    """internal elevation. returns content log"""
    w=c["w"]; m=mod(c); t=t or tk(w); log=[]; l=0 if open_side=="L" else 18; rr=0 if open_side=="R" else 18
    ix,iw=x+l,w-l-rr
    T=(TIERS or [loft]) if loft else []; zz=[(0,body)]
    for h_ in T: zz.append((sum(q[1] for q in zz),h_))
    for z,hh in zz:
        if l: D.rect(x,z,18,hh,"CARCASS")
        if rr: D.rect(x+w-18,z,18,hh,"CARCASS")
    D.rect(ix,body-t,iw,t,"CARCASS"); D.rect(ix,SK,iw,t,"CARCASS"); lx,lw=ix,iw; y=SK+t; H=body-t-y
    if c["m"] in("BL","BR"):
        blind=w-c["door"]; D.rect(x+(0 if c["m"]=="BL" else w-blind),SK,blind,body-SK,"CARCASS"); D.text(x+(blind/2 if c["m"]=="BL" else w-blind/2),body/2,"BLIND PANEL",1.5,rot=90)
        ix=x+blind if c["m"]=="BL" else x+18; iw=w-blind-18
    ext=max(0,body-BODY); up=m["up"]; full=m["full"]; topbay=0
    if ext and not m["grow"]: topbay=max(ext-t,0) if ext>=250 else None
    if topbay is None: raise Bad("body height between 2100 and 2350 leaves a useless top bay: use 2100 (+ loft) or 2350-2400")
    if topbay: D.z.append(("o",ix,y+H-topbay,iw,topbay)); H-=topbay+t; D.rect(ix,y+H,iw,t,"SHELF"); D.text(ix+iw-15,y+H+t+topbay/2,f"{topbay:.0f}",1.35,"e"); log.append(("open",topbay,iw))
    if m["grow"] and body>=2250:
        if full: full+=" - o"
        else: up+=" - o"
    if full: stack(D,full,ix,y,iw,H,t,log,x,w)
    else:
        stack(D,m["low"],ix,y,iw,MID,t,log,x,w); D.rect(ix,y+MID,iw,t,"SHELF"); stack(D,up,ix,y+MID+t,iw,H-MID-t,t,log,x,w)
    for n_,(z,hh) in enumerate(zz[1:]):
        D.rect(lx,z+hh-t,lw,t,"CARCASS")
        if hh>=500 and n_==0 and len(T)>1: D.rect(lx,z+(hh-t)/2-t/2,lw,t,"SHELF"); [D.text(lx+lw-15,z+q-12,f"{(hh-2*t)/2:.0f}",1.35,"e") for q in(hh*.24,hh*.74)]
        else: D.text(lx+lw-15,z+hh/2-12,f"{hh-t:.0f}",1.35,"e")
        D.z.append(("loft",lx,z,lw,hh-t)); log.append(("loft",hh,w))
    return log
def mod(c): return LC if c["m"]=="LC" else BC if c["m"] in("BL","BR") else M[int(c["m"])]
def label(c): return {"LC":"L CORNER UNIT","BL":"BLIND CORNER LH","BR":"BLIND CORNER RH"}.get(c["m"]) or f"EP HW {int(c['m']):02d}"
def extdr(c):
    f=mod(c)["full"] or mod(c)["low"]; return sum(float(q.split(":")[1]) for q in split(f,' ') if q[0]=="e")
def validate(run,job):
    e=[];warn=[]; body=run["body"]; loft=run["loft"]; sl=run.get("sliding")
    tot=run["fill"][0]+run["fill"][1]+sum(c["w"] for c in run["cabs"])
    if abs(tot-run["wall"])>.5: e.append(f"{run['name']}: widths add to {tot}, wall is {run['wall']}")
    if not 2100<=body<=2400 and not run.get("tall"): e.append("carcass height must be 2100-2400")
    for q in(run.get("lofts") or [loft]):
        if q and not 300<=q<=900: e.append(f"loft {q} outside 300-900")
    if max(run["fill"])>50: warn.append(f"filler {max(run['fill'])} mm is wide (over 50)")
    for c in run["cabs"]:
        w=c["w"]; m=mod(c); n=c.get("doors",2); s=SH[c["shutter"]]; nm=label(c)
        if c["m"]=="LC":
            if w not in(1050,1100,1150,1200): e.append("L corner must be 1050/1100/1150/1200")
        elif c["m"] in("BL","BR"):
            if not 1000<=w<=1200: e.append("blind corner must be 1000-1200 wide")
            if not 400<=c["door"]<=600: e.append("blind corner door must be 400-600")
        elif sl:
            if "L" not in m["doors"]: e.append(f"{nm} is not offered with sliding doors")
            if not 800<=w<=1180: e.append(f"{nm}: sliding width 800-1180, got {w}")
        elif n==2:
            if "D" not in m["doors"] or not 800<=w<=1200: e.append(f"{nm}: double door 800-1200, got {w}")
        else:
            if "S" not in m["doors"]: e.append(f"{nm} is not offered as single door")
            if not 400<=w<=600: e.append(f"{nm}: single door 400-600, got {w}")
        if not sl:
            lw={"LC":w-600,"BL":c.get("door"),"BR":c.get("door")}.get(c["m"],w/n); dh=body-SK-extdr(c)
            if not s["w"][0]<=lw<=s["w"][1]: e.append(f"{nm}: {c['shutter']} leaf {lw:.0f} outside {s['w']}")
            if not s["h"][0]<=dh<=s["h"][1]: e.append(f"{nm}: {c['shutter']} door height {dh:.0f} outside {s['h']} (catalogue)")
            if s["pair"] and (n==1 or c["m"] in("LC","BL","BR")): e.append(f"{c['shutter']} is available in 2-door only, not on {nm}")
            if s["slide"] and s["w"][0]>=800: e.append(f"{c['shutter']} is a sliding shutter")
            if extdr(c) and s["pair"]: warn.append(f"{nm}: check {c['shutter']} pattern above external drawers")
        if loft and s["fam"]=="Aluminium/glass": warn.append(f"{c['shutter']} loft shutter below catalogue minimum height: confirm")
    if sl:
        s=SH[sl["shutter"]]; dw=run["wall"]-sum(run["fill"]); n=sl["doors"]; lw=(dw+(n-1)*40)/n
        if n not in(2,3): e.append("sliding: 2 or 3 doors only")
        if not s["slide"]: e.append(f"{sl['shutter']} is not a sliding shutter (use RIDGE or LUXOR)")
        if not 800<=lw<=1200: e.append(f"sliding door width {lw:.0f} outside 800-1200")
        if not 2000<=body-SK<=2900: e.append("sliding door height outside 2000-2900")
    if e: raise Bad("\n".join(e))
    return warn
# ---------- views
def shell(D,run,k,inner):
    W=run["wall"]; H=run["body"]+run["loft"]; f=run["fill"]; x=f[0]
    D.pl([(-120,0),(W+120,0)],"WALL")
    for a,b in((0,f[0]),(W-f[1],f[1])):
        D.rect(a,0,b,H,"FILLER"); b>0 and D.hatch(a,0,b,H,60)
    y1=-7*k; y2=-13*k
    if f[0]: D.text(f[0]/2,y1-5.2*k,f"{f[0]:g}",1.6)
    if f[1]: D.text(W-f[1]/2,y1-5.2*k,f"{f[1]:g}",1.6)
    a=x
    for c in run["cabs"]: D.dimh(a,a+c["w"],y1,k*.8); a+=c["w"]
    D.dimh(0,W,y2-3*k,k*.8,f"{W:g}  ({ft(W)})")
    if inner:
        D.dimv(-7*k,0,SK,k*.7); D.dimv(-7*k,SK,run["body"],k*.7); z_=run["body"]
        for q in(run.get("lofts") or [run["loft"]]): q and D.dimv(-7*k,z_,z_+q,k*.7); z_+=q
        D.dimv(-13*k,0,H,k*.7)
def ft(v): i=round(v/25.4*2)/2; return f"{int(i//12)}'-{i%12:g}\""
def internal(run,k):
    D=Draw(); shell(D,run,k,True); x=run["fill"][0]; H=run["body"]+run["loft"]
    for i,c in enumerate(run["cabs"]):
        w=c["w"]
        if c["m"]=="LC":
            cn=c.get("corner") or run["corner"]; v=w-600; vis=x if cn=="R" else x+600; hid=x+v if cn=="R" else x
            c["log"]=cabinet(D,dict(m="LC",w=v),vis,run["body"],run["loft"],cn,tk(w))
            D.rect(hid,0,600,H,"CARCASS"); D.hatch(hid,0,600,H,110); D.mask(hid+235,H/2-800,105,1600); D.text(hid+300,H/2,"CORNER UNIT RETURN (600 DEEP)",1.7,rot=90,bold=True)
        else: c["log"]=cabinet(D,c,x,run["body"],run["loft"])
        D.text(x+w/2,H+2.2*k,f"{c['id']}   {label(c)}",2.0,red=True,bold=True); x+=w
    return D
def external(run,k):
    D=Draw(); shell(D,run,k,False); x=run["fill"][0]; B=run["body"]; L=run["loft"]; H=B+L; W=run["wall"]
    D.rect(x,0,W-sum(run["fill"]),SK,"CARCASS")
    if run.get("sliding"):
        s=run["sliding"]; dw=W-sum(run["fill"]); n=s["doors"]; lw=(dw+(n-1)*40)/n
        for i in sorted(range(n),key=lambda i:i%2):
            a=x+i*(lw-40); D.p=[q for q in D.p]; shutters.draw(D,s["shutter"],a,SK,lw,B-SK,1,handle=False); D.text(a+lw/2,B/2-150,("<-" if i%2 else "->"),4)
    for i,c in enumerate(run["cabs"]):
        w=c["w"]; n=c.get("doors",2); e=extdr(c); a,dw,nn=x,w,n; keep=len(D.p)
        if c["m"]=="LC":
            cn=c.get("corner") or run["corner"]; a=x if cn=="R" else x+600; dw=w-600; nn=1; hid=x+dw if cn=="R" else x
            D.rect(hid,0,600,H,"CARCASS"); D.hatch(hid,0,600,H,110); D.mask(hid+235,H/2-800,105,1600); D.text(hid+300,H/2,"CORNER UNIT RETURN (600 DEEP)",1.7,rot=90,bold=True)
        if c["m"] in("BL","BR"):
            dw=c["door"]; a=x+(w-dw if c["m"]=="BL" else 0); nn=1; D.rect(x if c["m"]=="BL" else x+dw,SK,w-dw,B-SK,"CARCASS"); D.text((x if c["m"]=="BL" else x+dw)+(w-dw)/2,B/2,"BLIND PANEL",1.7,rot=90)
        z=SK
        if e:
            m=[float(q.split(":")[1]) for q in split(mod(c)["full"] or mod(c)["low"],' ') if q[0]=="e"]
            for q in m: D.rect(x+1.5,z+1.5,w-3,q-3,"SHUTTER"); D.rect(x+w/2-100,z+q-45,200,12,"HANDLE",fill=True); z+=q
        hg=c.get("hinge",("L" if (c.get("corner") or run.get("corner"))!="L" else "R") if c["m"]=="LC" else ("L" if run.get("corner")!="L" else "R"))
        if not run.get("sliding"): shutters.draw(D,c["shutter"],a,z,dw,B-z,nn,hinge=hg)
        z_=B
        if c.get("open"): D.p=D.p[:keep]; cabinet(D,c,x,B,L)
        for L_ in((run.get("lofts") or [L]) if L and not c.get("open") else []): shutters.draw(D,(run["sliding"]["shutter"] if run.get("sliding") else c["shutter"]),a,z_,dw,L_,max(nn,1 if dw<=600 else 2),loft=True); z_+=L_
        if L and c["m"] in("BL","BR"): D.rect(x if c["m"]=="BL" else x+dw,B,w-dw,L,"CARCASS")
        D.text(x+w/2,H+2.2*k,c["id"],2.0,red=True,bold=True); x+=w
    return D
def plan(job,k):
    D=Draw(); r=job["runs"]
    A,Bn=(r+[None])[:2]; d=600
    def cab(a,b,w,h,c,rot=0): D.rect(a,b,w,h,"CARCASS"); D.text(a+w/2,b+h/2+1*k,c["id"],2.2,red=True,bold=True); D.text(a+w/2,b+h/2-2.4*k,label(c),1.5)
    W=A["wall"]; right=A.get("corner")=="R"
    D.rect(-115,0,W+230,115,"WALL"); D.hatch(-115,0,W+230,115,60)
    x=A["fill"][0]
    if x: D.rect(0,-d,x,d,"FILLER")
    for c in A["cabs"]:
        if c["m"]!="LC": cab(x,-d,c["w"],d,c)
        D.dimh(x,x+c["w"],115+6*k,k*.8); x+=c["w"]
    if A["fill"][1]: D.rect(x,-d,A["fill"][1],d,"FILLER")
    D.dimh(0,W,115+12*k,k*.8,f"{W:g}  ({ft(W)})")
    if Bn:
        c=next(q for q in A["cabs"] if q["m"]=="LC"); q=c["w"]; s=1 if right else -1; o=W if right else 0; X=lambda u:o-s*u
        D.pl([(X(0),0),(X(q),0),(X(q),-d),(X(d),-d),(X(d),-q),(X(0),-q),(X(0),0)],"CARCASS"); D.text(X(d*.55),-d*.45,c["id"],2.2,red=True,bold=True); D.text(X(d*.55),-d*.45-3.4*k,f"L {q}x{q}",1.5)
        xx=X(0); D.rect(min(xx,xx+s*115),-Bn["wall"],115,Bn["wall"],"WALL"); D.hatch(min(xx,xx+s*115),-Bn["wall"],115,Bn["wall"],60)
        seq=[z for z in Bn["cabs"] if z["m"]!="LC"]; seq=seq if Bn["corner"]=="L" else seq[::-1]; y=-q; dx=X(0)+s*(115+8*k)
        D.dimv(dx,-q,0,k*.8)
        for z in seq: y-=z["w"]; cab(min(X(0),X(d)),y,d,z["w"],z); D.dimv(dx,y,y+z["w"],k*.8)
        if -y<Bn["wall"]: D.rect(min(X(0),X(d)),-Bn["wall"],d,Bn["wall"]+y,"FILLER")
        D.dimv(X(0)+s*(115+15*k),-Bn["wall"],0,k*.8,f"{Bn['wall']:g} ({ft(Bn['wall'])})")
        D.text(W/2,-d-9*k,"ELEVATION A (look up)",2,bold=True); D.text(X(d+14*k),-(q+Bn["wall"])/2,"ELEVATION B",2,bold=True,rot=90)
    return D
def bbox(D):
    P=[q for p in D.p if p[0]=="pl" for q in p[2]]; X=[q[0] for q in P]; Y=[q[1] for q in P]; return min(X),min(Y),max(X),max(Y)
# ---------- pdf
def fonts():
    from reportlab.pdfbase import pdfmetrics; from reportlab.pdfbase.ttfonts import TTFont
    for n,f in(("L","300Light"),("R","400Regular"),("M","500Medium"),("B","600SemiBold")): pdfmetrics.registerFont(TTFont("I"+n,f"{AS}/Inter_{f}.ttf"))
mm=72/25.4
def put(C,D,ox,oy,s):
    from reportlab.lib.colors import HexColor as X
    C.setLineJoin(0)
    for p in D.p:
        if p[0]=="m": C.setFillColor(X("#FFFFFF")); C.rect((ox+p[2]/s)*mm,(oy+p[3]/s)*mm,p[4]/s*mm,p[5]/s*mm,0,1); continue
        if p[0]=="pl":
            C.setStrokeColor(X(INK)); C.setFillColor(X(INK)); C.setLineWidth(LW[p[1]]*mm*.9); q=C.beginPath()
            for i,(a,b) in enumerate(p[2]): (q.lineTo if i else q.moveTo)((ox+a/s)*mm,(oy+b/s)*mm)
            C.drawPath(q,stroke=1,fill=1 if p[3] else 0)
        else:
            _,_,a,b,t,z,an,rot,red,bold=p; C.saveState(); C.translate((ox+a/s)*mm,(oy+b/s)*mm); C.rotate(rot); C.setFillColor(X(RED if red else INK)); C.setFont("IB" if bold else "IR",z*mm*1.25)
            (C.drawCentredString if an=="m" else C.drawRightString)(0,0,t); C.restoreState()
def frame(C,job,title,scale,no,n):
    from reportlab.lib.colors import HexColor as X
    C.setFillColor(X("#FFFFFF")); C.rect(0,0,420*mm,297*mm,0,1)
    C.setFillColor(X(RED)); C.rect(14*mm,280*mm,8*mm,.9*mm,0,1); C.setFont("IB",8); C.drawString(14*mm,275*mm,(job["project"]+"  /  "+job["room"]).upper())
    C.setFillColor(X(INK)); C.setFont("IL",21); C.drawString(14*mm,265.5*mm,title)
    C.setLineWidth(.35*mm); C.setStrokeColor(X(INK)); C.line(14*mm,27*mm,406*mm,27*mm)
    C.drawImage(f"{AS}/logo_white_on_red.png",14*mm,5*mm,19*mm*420/400,19*mm)
    cols=[("DATE",job["date"]),("SHEET",f"{no} / {n}"),("SCALE",f"1:{scale} on A3"),("REV",job.get("rev","V1")),("STATUS",job.get("status","For review. Verify all sizes on site."))]
    x=44
    for (a,b),w in zip(cols,(36,26,38,22,120)):
        C.setFillColor(X(RED)); C.setFont("IB",6); C.drawString(x*mm,18*mm,a); C.setFillColor(X(INK)); C.setFont("IR",9); C.drawString(x*mm,12*mm,b); x+=w
    C.setFont("IR",8); C.drawRightString(406*mm,12*mm,"makemyspace.in")
def contents(c):
    o=[];L=c["log"]; g=lambda k:[round(q[1]) for q in L if q[0]==k]
    for k,n in(("H","hanging"),("h","lower hanging")):
        if g(k): o.append(n+" "+"/".join(map(str,g(k))))
    for k,n in(("d","drawer"),("e","ext. drawer"),("a","tray"),("j","jewellery tray"),("t","trouser rack"),("r","shoe rack"),("L","locker"),("open","open bay")):
        if g(k): o.append(f"{len(g(k))} {n}"+("s" if len(g(k))>1 else ""))
    return ", ".join(o)
def table(C,rows,heads,ws,x,y,rh=6.2):
    from reportlab.lib.colors import HexColor as X
    from reportlab.pdfbase.pdfmetrics import stringWidth as sw
    def row(r,y,f,col):
        a=x
        for t,w in zip(r,ws):
            t=str(t); z=7.6
            while sw(t,f,z)>(w-2)*mm and z>4.5: z-=.2
            C.setFont(f,z); C.setFillColor(X(col)); C.drawString(a*mm,y*mm,t); a+=w
    row(heads,y,"IB",RED); C.setStrokeColor(X(INK)); C.setLineWidth(.35*mm); C.line(x*mm,(y-2)*mm,(x+sum(ws))*mm,(y-2)*mm)
    for r in rows: y-=rh; row(r,y,"IR",INK); C.setLineWidth(.08*mm); C.line(x*mm,(y-2)*mm,(x+sum(ws))*mm,(y-2)*mm)
    return y
def sched(run,loft):
    R=[]
    for c in run["cabs"]:
        w=c["w"]; m=mod(c); s=c["shutter"]; n=c.get("doors",2)
        sz=f"{w} x {w}" if c["m"]=="LC" else w; lw={"LC":w-600}.get(c["m"],c.get("door") or w/n)
        dr="sliding" if run.get("sliding") else f"{1 if c['m'] in('BL','BR') else n} x {lw:.0f}"
        R.append([c["id"],label(c),f"{sz} x {run['body']} x 600",f"{loft}" if loft else "-",dr,(run["sliding"]["shutter"] if run.get("sliding") else s).title(),"18" if tk(w)==18 else "25 (sides 18)",contents(c),m["page"]])
    return R
HD=["CAB","MODULE","W x H x D (mm)","LOFT H","LEAVES","SHUTTER","SHELF THK","INTERNALS (clear mm)","CAT. PAGE"]; WS=[14,38,46,18,26,28,28,160,20]
SC=[10,15,20,25,30,40,50]
def prep(job):
    ids=iter("ABCDEFGHIJKLMNOPQRSTUVWXYZ"); lc={}   # the two halves of one corner unit ('pair') share an id
    for r in job["runs"]:
        r.setdefault("body",BODY); r.setdefault("loft",r["height"]-r["body"]); r.setdefault("fill",[0,0])
        for c in r["cabs"]:
            c["m"]=str(c["m"]); c.setdefault("shutter",r.get("shutter","PLAIN")); pk=c.get("pair",0)
            if c["m"]=="LC" and pk in lc: c["id"]=lc[pk]
            else: c["id"]=next(ids)
            if c["m"]=="LC": lc[pk]=c["id"]
    W=[]
    for r in job["runs"]: W+=validate(r,job)
    return list(dict.fromkeys(W))
def draw(job,out):
    from reportlab.pdfgen import canvas
    warn=prep(job); fonts(); C=canvas.Canvas(out+".pdf",pagesize=(420*mm,297*mm)); C.setTitle(f"{job['project']} {job['room']} wardrobe elevations"); runs=job["runs"]; isL=len(runs)==2 and runs[0].get("corner")
    n=len(runs)+(1 if isL else 0); no=0; views=[]
    if isL:
        no+=1; s=next(q for q in SC if (max(runs[0]["wall"],runs[1]["wall"])+900)/q<205); D=plan(job,s); views.append(("PLAN",D)); a,b,c,d=bbox(D)
        frame(C,job,"Key plan and cabinet schedule",s,no,n); put(C,D,14-a/s,254-d/s,s)
        R=[]; [R.append(q) for r in runs for q in sched_blank(r) if q not in R]
        X0=14+(c-a)/s+18; table(C,R,["CAB","MODULE","W (mm)","TYPE"],[12,36,26,min(110,400-X0-74)],X0,248)
        notes(C,job,warn,X0,248-6.2*len(R)-14); C.showPage()
    for r in runs:
        no+=1; H=r["body"]+r["loft"]; s=next(q for q in SC if 2*r["wall"]/q+52<=392 and H/q<=158)
        I=internal(r,s); E=external(r,s); views+= [(r["name"]+" INTERNAL",I),(r["name"]+" EXTERNAL",E)]
        frame(C,job,f"{r['name']}: internal and external elevation",s,no,n)
        w=r["wall"]/s; gap=(392-20-2*w)/2; x1=14+18+gap*.3; x2=x1+w+gap+4; y=252-H/s
        put(C,I,x1,y,s); put(C,E,x2,y,s)
        from reportlab.lib.colors import HexColor as X
        C.setFillColor(X(INK)); C.setFont("IB",8.5); C.drawString(x1*mm,(y-24)*mm,"INTERNAL (shutters removed)"); C.drawString(x2*mm,(y-24)*mm,"EXTERNAL (shutters closed)")
        yy=table(C,sched(r,r["loft"]),HD,WS,14,y-33)
        if not isL: notes(C,job,warn,14,yy-9)
        C.showPage()
    C.save(); dxf(views,out+".dxf"); return warn
def sched_blank(r): return [[c["id"],label(c),f"{c['w']} x {c['w']}" if c["m"]=="LC" else c["w"],mod(c)["use"]] for c in r["cabs"]]
def notes(C,job,warn,x,y):
    from reportlab.lib.colors import HexColor as X
    from reportlab.lib.utils import simpleSplit
    C.setFillColor(X(RED)); C.setFont("IB",7.6); C.drawString(x*mm,y*mm,"NOTES"); C.setFont("IR",7.2); C.setFillColor(X(INK)); y-=5
    for t in job.get("notes",[])+["Check: "+w for w in warn]:
        for l in simpleSplit(t,"IR",7.2,(404-x)*mm): C.drawString(x*mm,y*mm,l); y-=3.7
    if y<27: print("WARNING: notes run into title band",round(y))
def dxf(views,path):
    import ezdxf; from ezdxf.enums import TextEntityAlignment as TA
    d=ezdxf.new("R2010",setup=True); d.units=4; ms=d.modelspace()
    for k,v in LW.items(): d.layers.add("MMS_"+k,color=1 if k=="HANDLE" else 8 if k in("FLUTE","HATCH","DIM") else 7,lineweight=max([q for q in(5,9,13,18,20,25,30,35,50) if q<=v*100+1] or [5]))
    ox=0
    for n,D in views:
        a,b,c,e=bbox(D); X=ox-a
        for p in D.p:
            if p[0]=="m": continue
            if p[0]=="pl":
                P=[(q[0]+X,q[1]) for q in p[2]]; cl=len(P)>3 and math.dist(P[0],P[-1])<.01
                ms.add_lwpolyline(P[:-1] if cl else P,close=cl,dxfattribs={"layer":"MMS_"+p[1]})
            else: ms.add_text(p[4],height=p[5]*18,rotation=p[7],dxfattribs={"layer":"MMS_TEXT","style":"Arial" if "Arial" in d.styles else "Standard"}).set_placement((p[2]+X,p[3]),align=TA.CENTER if p[6]=="m" else TA.RIGHT)
        ms.add_text(n,height=70,dxfattribs={"layer":"MMS_TEXT"}).set_placement((ox,b-250)); ox+=c-a+1500
    d.saveas(path)
# ---------- planner
def suggest(L,fmin=40,fmax=100):
    """all combinations of k equal doubles + 0/1 single that fill L with total filler fmin..fmax"""
    R=[]
    for n in range(0,8):
        for s in(0,1,2):
            if n+s==0: continue
            for sw in(range(400,601,50) if s else [0]):
                w=(L-fmin-s*sw)/n if n else 0; w=math.floor(w/5)*5 if n else 0
                if n and w>1200: w=1200
                if n and w<800: continue
                f=L-n*w-s*sw
                if fmin<=f<=fmax+.01: R.append(dict(doubles=n,double_w=w,singles=s,single_w=sw,filler_total=round(f,1),score=abs(w-950)/10*(n>0)+s*25+(0 if n else 40)+(8 if w>900 else 0)*0+f/5))
    return sorted(R,key=lambda q:q["score"])[:6]
def suggest_l(A,B):
    R=[]
    for c in(1050,1100,1150,1200):
        a=suggest(A-c,20,50); b=suggest(B-c,20,50)
        if a and b: R.append((a[0]["score"]+b[0]["score"],c,a[0],b[0]))
    return sorted(R,key=lambda q:q[0])
def library(out):
    from reportlab.pdfgen import canvas; fonts(); C=canvas.Canvas(out,pagesize=(420*mm,297*mm)); s=30
    for off in(0,32):
        for i,n in enumerate(range(1+off,min(33+off,63))):
            D=Draw(); w=1000 if "D" in M[n]["doors"] else 600; cabinet(D,dict(m=str(n),w=w),0,2100,0); D.text(w/2,2150,f"M{n:02d}",2.2,red=True,bold=True); put(C,D,8+(i%11)*37.5,205-(i//11)*85,s)
        C.showPage()
    for i,n in enumerate(SH):
        D=Draw(); shutters.draw(D,n,0,0,1000,2040,2); D.text(500,2090,n,2,red=True); put(C,D,6+(i%14)*29.5,215-(i//14)*66,40)
    C.showPage(); C.save()
if __name__=="__main__":
    a=sys.argv[1:]
    try:
        if a[:1]==["suggest"]: [print(q) for q in suggest(float(a[1]))]
        elif a[:1]==["suggest-l"]: [print(*q[1:],sep="\n  ") for q in suggest_l(float(a[1]),float(a[2]))]
        elif a[:1]==["draw"]: print("OK. Warnings:",draw(json.load(open(a[1])),a[2]))
        elif a[:1]==["library"]: library(a[1])
        else: print(__doc__)
    except Bad as e: print("REJECTED:\n"+str(e)); sys.exit(1)
