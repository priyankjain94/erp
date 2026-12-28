#!/usr/bin/env python3
"""proposal.py job.json outbase  ->  outbase.pdf (cover, plans, elevations, island) + outbase.dxf (1:1 mm)
Stops with a clear message when a cabinet, filler or shutter breaks a house rule."""
import os,sys,json
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
import base as A, render as V
W,mm=V.W,V.mm
# house style: solid colours only, no line hatching
V.straight=V.cathedral=V.diag=lambda *a,**k:None
_l=V.P.l
V.P.l=lambda s,pts,c,w=.09:None if w<=.05 or c=="#FFFFFF" else _l(s,pts,c,w)
V.leaf=lambda p,a,z,w,h,M,*k:p.r(a+1.5,z+1.5,w-3,h-3,M["base"])
_ext=V.external
def external(*a):
    D=_ext(*a); D.p=[q for q in D.p if not(q[0]=="pl" and q[1]=="FLUTE")]; return D
V.external=external
FIN={"walnut":dict(base="#BA956F",draw="#C3A17D",grain="#7A5738"),"light oak":dict(base="#DFC7A3",draw="#DFC7A2",grain="#A07D50"),"sage green":dict(base="#B7BEB2",draw="#D3C2A6",grain="#7E877A"),
"white":dict(base="#EDEAE4",draw="#DFC7A2",grain="#8F8A82"),"greige":dict(base="#C9C0B4",draw="#D3C2A6",grain="#857B6E"),"charcoal":dict(base="#5A5B5E",draw="#C3A17D",grain="#34353A"),"blue grey":dict(base="#9FADB8",draw="#D3C2A6",grain="#66737E"),"terracotta":dict(base="#C58A6E",draw="#DFC7A2",grain="#8A5540")}
def pal(f):
    q=FIN[f] if isinstance(f,str) else dict(dict(draw="#DFC7A2",grain="#7A6A58"),**f); lum=sum(int(q["base"][i:i+2],16) for i in(1,3,5))/3; return dict(q,panel=q["base"] if lum>125 else V.mix(q["base"],"#FFFFFF",.5),ring=q["base"],kind="flat",dgrain=q["grain"])
def as_pdf(path):
    """an image plan becomes a one-page PDF in which 1 image pixel is 1 px of the 130 dpi grid"""
    if path.lower().endswith(".pdf"): return path
    from PIL import Image, ImageOps; from reportlab.pdfgen import canvas; from reportlab.lib.utils import ImageReader
    im=ImageOps.exif_transpose(Image.open(path)).convert("L"); o=f"{V.TMP}/img_{abs(hash(path))}.pdf"; w,h=[q*72/130 for q in im.size]; C=canvas.Canvas(o,pagesize=(w,h)); C.drawImage(ImageReader(im),0,0,w,h); C.save(); return o
def load(path):
    job=json.load(open(path)); job.setdefault("company","Akshat Home Furnishing"); lim=job.get("limits",{}); mc,mf=lim.get("cabinet",900),lim.get("filler",100); err=[]; A.rooms.clear()
    V.LOGO=job.get("logo") or os.path.join(H,"..","assets","ahf_logo.png")
    for i,r in enumerate(job["rooms"],1):
        runs=[]; r.setdefault("body",2743); r.setdefault("lofts",[762])
        for q in r["runs"]:
            nm=f"{r['name']}, wall {q['name']}"; cs=[]
            for c in q["cabs"]:
                d=dict(m=c["m"],w=c["w"]); m=str(c["m"]); 
                if m in("BL","BR"): d.update(door=c.get("door",590),hinge="R" if m=="BL" else "L")
                if m=="LC": d.update({kk:c[kk] for kk in("corner","lead","pair") if kk in c})
                elif m!="LC" and c["w"]<=600: d["doors"]=1
                if c.get("open"): d["open"]=True
                if c.get("glass"): d["shutter"]="EPONA"
                if c.get("hinge"): d["hinge"]=c["hinge"]
                if m not in("LC","BL","BR") and c["w"]>mc: err.append(f"{nm}: cabinet {c['w']} is wider than {mc}")
                cs.append(d)
            t=sum(q["fill"])+sum(c["w"] for c in cs)
            if t!=q["wall"]: err.append(f"{nm}: fillers and cabinets add to {t}, the wall is {q['wall']}")
            if max(q["fill"])>mf: err.append(f"{nm}: filler {max(q['fill'])} is over {mf}")
            z=dict(name=q["name"],wall=q["wall"],fill=q["fill"],cabs=cs,shutter="PLAIN",geo=(q["side"],*q["at"]),open_end=q.get("open_end",""))
            if q.get("corner"): z["corner"]=q["corner"]
            runs.append(z); V.WALLS[f"{i}{q['name']}"]=q.get("walls","")
        if err: continue
        V.PAL[i]=pal(r["finish"]); V.BODY[r["name"]]=r["body"]
        if r.get("redraw"): A.REDRAW[r["name"]]=[tuple(x) for x in r["redraw"]]
        A.rooms.append((r["name"],as_pdf(r["pdf"])[:-4],r["mm_per_px"],tuple(r["crop"]),r["lofts"],[tuple(x) for x in r["masks"]],runs))
    if err: sys.exit("REJECTED\n"+"\n".join(err))
    return job
def check(job):
    """rules that need the drawn cabinets"""
    err=[]; trays=job.get("limits",{}).get("trays_per_room",4)
    for r,room in zip(job["rooms"],A.rooms):
        n=0; glass=False
        for q in room[6]:
            for a,b,_,ok in A.leaves(q):
                if ok and not 400<=b-a<600: err.append(f"{r['name']} {q['name']}: shutter {b-a:.0f} is outside 400-599")
            for c in q["cabs"]:
                lg=[x[0] for x in c["log"]]; n+=lg.count("a") if not(c["m"]=="LC") else 0; glass|=c["shutter"]=="EPONA"
                if c["m"] not in("LC","BL","BR") and c["w"]<=600 and any(x in"de" for x in lg): err.append(f"{r['name']} {q['name']}: module {c['m']} at {c['w']} has drawers; use shelves at 600 or less")
        want=r.get("trays",trays)
        if n!=want: err.append(f"{r['name']}: {n} accessory trays, wanted {want}")
        if not glass: err.append(f"{r['name']}: no glass shutter")
    return err
def island_in_plan(job):
    import island as I
    k0=next((i for i,r in enumerate(job["rooms"]) if r.get("island")),None)
    if k0 is None: return None,None
    g=job["rooms"][k0]["island"]; I.setup(V.PAL[k0+1]); _p=A.plan
    def plan(room,k):
        D,Mk,cw,ch=_p(room,k)
        if room is not A.rooms[k0]: return D,Mk,cw,ch
        Q,cr=room[2],room[3]; P=lambda x,y:((x-cr[0])*Q,-(y-cr[1])*Q)
        for x0,y0,x1,y1 in g.get("masks",[]): a,b=P(x0,y1); c,d=P(x1,y0); Mk.append((a,b,c-a,d-b))
        ox,oy=P(g["right_px"]-(I.L+I.BL)/Q,g["bottom_px"]); f=lambda pts:[(u+ox,v+oy) for u,v in pts]
        for q in I.top(k,False).p: D.p.append((q[0],q[1],f(q[2]))+tuple(q[3:]) if q[0]=="pl" else (q[0],f(q[1]))+tuple(q[2:]) if q[0] in"fl" else q[:2]+(q[2]+ox,q[3]+oy)+tuple(q[4:]))
        I.T(D,ox+I.L/2,oy+I.DP/2+.4*k,"CENTRE ISLAND",1.9,0,True); I.T(D,ox+I.L/2,oy+I.DP/2-3*k,f"{I.L+I.BL} x {I.DP}",1.7)
        c=g.get("clear",{}); mx=ox+I.L*.62; my=oy+I.DP*.8; X1=ox+I.L+I.BL
        if "up" in c: D.dimv(mx,oy+I.DP,oy+I.DP+c["up"],.8*k)
        if "down" in c: D.dimv(mx,oy-c["down"],oy,.8*k)
        if "left" in c: D.dimh(ox-c["left"],ox,my,.8*k)
        if "right" in c: D.dimh(X1,X1+c["right"],my,.8*k)
        return D,Mk,cw,ch
    A.plan=plan; return I,k0
def build(job,out):
    W.fonts(); I,k0=island_in_plan(job); at=0; vs=[]; f=V.fitz
    pagesof=lambda room:1+sum(2 if r["wall"]>4500 else 1 for r in room[6])
    if I: 
        at=sum(map(pagesof,A.rooms[:k0+1])); iv=I.island_pages(V.TMP+"/isl.pdf",f"{k0+1}   {A.rooms[k0][0]}, centre island"); n=sum(1+2*len(r[6]) for r in A.rooms[:k0+1]); d0=V.dxf; V.dxf=lambda v,p:d0(v[:n]+iv+v[n:],p)
    V.main(out); err=check(job)
    if err: 
        for e in(".pdf",".dxf"): os.remove(out+e)
        sys.exit("REJECTED\n"+"\n".join(err))
    import cover
    def art(C,GW):
        r=A.rooms[0][6][0]; W.TIERS=A.rooms[0][4]; D=V.external(r,15,V.PAL[1],""); D.p=[q for q in D.p if q[0]!="t" and not(q[0]=="pl" and q[1] in("DIM","WALL"))]
        s=r["height"]/297; w=r["wall"]/s; C.saveState(); p=C.beginPath(); p.rect(0,0,GW*mm,297*mm); C.clipPath(p,0,0); V.put(C,D,min(0,(GW-w)/2) if w>=GW else (GW-w)/2,0,s); C.restoreState()
    cover.cover(V.TMP+"/cov.pdf",job,art); c=f.open(V.TMP+"/cov.pdf"); a=f.open(out+".pdf")
    if I: a.insert_pdf(f.open(V.TMP+"/isl.pdf"),start_at=at)
    c.insert_pdf(a); c.set_metadata({"title":f"{job['project']}, prepared for {job['client']}"}); c.save(out+"_.pdf",garbage=4,deflate=True); a.close(); os.replace(out+"_.pdf",out+".pdf"); print(len(c),"pages")
    for room in A.rooms:
        for r in room[6]: print(room[0],r["name"],"fillers",r["fill"],A.cnt(r),"shutters",sorted({round(b-a,1) for a,b,_,ok in A.leaves(r) if ok}))
if __name__=="__main__": build(load(sys.argv[1]),sys.argv[2])
