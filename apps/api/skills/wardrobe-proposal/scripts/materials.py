#!/usr/bin/env python3
"""materials.py job.json outbase [--loft-shutters-only]  ->  outbase.xlsx (summary, cost, cut list, fittings) + outbase layouts.pdf
18 mm board for every part, 8 mm backs and drawer bottoms, 8 x 4 ft sheets."""
import os,sys,json,math,subprocess,collections
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import proposal as PR; from proposal import A,V,W
job=PR.load(sys.argv[1]); OUT=sys.argv[2]; BOX="--loft-shutters-only" not in sys.argv
D=592; DS=572; SK=60; FN=lambda f:f if isinstance(f,str) else f.get("name","custom")
FIN=[FN(r["finish"]).capitalize() for r in job["rooms"]]; DRW=FIN; RN=[r.get("short",r["name"]) for r in job["rooms"]]
P=[]; HW=dict(drawers=[],trays=0,rods=[],leaves=[],glass=[],loft=[],lockers=0,minifix=[],pins=0)
def mf(room,what,n): HW["minifix"].append((room,what,n))
def add(mat,room,cab,part,L,Wd,q=1,edge=0):
    """L = along the grain / sheet length. edge = metres per piece"""
    assert L>0 and Wd>0; assert (L<=2420 and Wd<=1200) or (mat in("C","B") and L<=1200 and Wd<=2420),(mat,room,cab,part,L,Wd)
    P.append(dict(mat=mat,room=room,cab=cab,part=part,L=round(L),W=round(Wd),q=q,edge=edge))
C="C"; B="B"
for ri,room in enumerate(A.rooms):
    lf=room[4]; Lh=lf[0]; W.TIERS=lf; BD=job["rooms"][ri]["body"]; JO=2100 if BD>2420 else BD; UP=BD-JO
    HS=[(JO-SK,"lower")]+([(UP,"upper")] if UP else [])
    for r in room[6]:
        assert len(lf)==1,"one loft tier only"; r["lofts"]=lf; r["loft"]=Lh; r["body"]=BD; r["tall"]=True; r["height"]=BD+Lh
    W.prep(dict(project="",room=room[0],runs=room[6])); F=FIN[ri]; seen=set()
    for r in room[6]:
        wall=f"{RN[ri]} {r['name']}"
        for ci,c in enumerate(r["cabs"]):
            w=c["w"]; m=c["m"]; nm=f"L corner {w}" if m=="LC" else f"Blind corner {w}" if m in("BL","BR") else f"HW {int(m):02d} / {w}"; cab=f"{ci+1}. {nm}"
            gl=c.get("shutter")=="EPONA"; op=c.get("open")
            e=lambda L,Wd,k: (2*(L+Wd) if k==4 else L)/1000
            def side(n):
                for h,t in((JO,"Side, lower"),(UP,"Side, upper"),(Lh if BOX else 0,"Side, loft")): h and add(C,wall,cab,t,h,D,n,h/1000)
            def leaf(lw,n=1,kind="Shutter"):
                for h,t in((JO-SK-3,"lower"),(UP-1,"upper"),(Lh-3,"loft")): h>0 and add(F,wall,cab,f"{kind}, {t}",h,lw-3,n,e(h,lw-3,4))
            if m=="LC":
                if c.get("pair",0) in seen: continue
                seen.add(c.get("pair",0)); side(2)
                for t in["Bottom","Fixed shelf","Top"]+(["Shelf at 2100"] if UP else [])+(["Loft top"] if BOX else []): add(C,wall,cab,t+", long leg",w-36,D,1,.5); add(C,wall,cab,t+", short leg",w-600-18,D,1,.5); mf(wall,"L corner panels",8)
                for ww in(w,w-8):
                    for h,t in HS+([(Lh,"loft")] if BOX else []): add(B,wall,cab,"Back, "+t,h,ww)
                leaf(w-600,2); HW["leaves"]+=[w-600]*2; HW["loft"]+=[w-600]*2; HW["rods"]+=[w-36,w-36,w-618,w-618]
                add(C,wall,cab,"Skirting",w-600,SK,2); continue
            d=W.Draw(); 
            W.cabinet(d,dict(c),0,BD,Lh); side(2)
            iw=w-36; adj={round(z) for k,x,z,zw,h in d.z if k=="-"}
            for q in d.p:
                if q[0]!="pl" or len(q[2])!=5 or q[1] not in("CARCASS","SHELF"): continue
                (x0,y0),(x1,y1)=q[2][0],q[2][2]; a,b=x1-x0,y1-y0
                if b<=26 and a>100:
                    if m in("BL","BR"): a=iw
                    if y0>BD and not BOX: continue
                    loose=q[1]=="SHELF" and round(y0) in adj
                    add(C,wall,cab,"Top / bottom" if q[1]=="CARCASS" else "Shelf, adjustable" if loose else "Shelf, fixed",a,DS if loose else D,1,a/1000)
                    if loose: HW["pins"]+=4
                    else: mf(wall,"Fixed panels",4)
                elif a<=19 and b>100 and b not in(BD,Lh) and x0>20 and x1<w-20: add(C,wall,cab,"Partition",b,DS,1,b/1000); mf(wall,"Partitions",4)
            for k,x,z,zw,h in d.z:
                if k in("d","dd","a"):
                    for fw in([zw-50] if k!="dd" else [zw/2-26]*2):
                        nmn="Tray" if k=="a" else "Drawer"; bh=max(80,h-60); bw=fw-26
                        add(DRW[ri],wall,cab,nmn+" front",fw,h-3,1,e(fw,h-3,4)); add(C,wall,cab,nmn+" box side",500,bh,2,.5); add(C,wall,cab,nmn+" box front/back",bw-36,bh,2,(bw-36)/1000)
                        add(C,wall,cab,"Channel packer",500,80,2); add(B,wall,cab,nmn+" bottom",500,bw)
                        if k=="a": HW["trays"]+=1
                        else: HW["drawers"].append(500)
                elif k=="L": add(DRW[ri],wall,cab,"Locker door",zw-28,h-3,1,e(zw-28,h-3,4)); add(C,wall,cab,"Base under drawers and locker",iw,DS,1,iw/1000); HW["lockers"]+=1; mf(wall,"Fixed panels",4)
                elif k=="r": add(C,wall,cab,"Shoe rack shelf",zw,350,1,zw/1000); mf(wall,"Shoe racks",4)
                elif k in"Hh": HW["rods"].append(iw if m in("BL","BR") else zw)
            for h,t in HS+([(Lh,"loft")] if BOX else []): add(B,wall,cab,"Back, "+t,h,w)
            add(C,wall,cab,"Skirting",iw,SK)
            if m in("BL","BR"):
                leaf(c["door"]); leaf(w-c["door"]+3,1,"Blind panel"); HW["leaves"].append(c["door"]); HW["loft"].append(c["door"])
            elif op:
                if not BOX: add(F,wall,cab,"Shutter, loft",Lh-3,w-3,1,e(Lh-3,w-3,4)); HW["loft"].append(w)
            else:
                n=c.get("doors",2); lw=w/n
                if gl: HW["glass"]+=[(f"{wall}, {nm}",lw-3,BD-SK-3),(f"{wall}, {nm} loft",lw-3,Lh-3)]*n
                else: leaf(lw,n); HW["leaves"]+=[lw]*n; HW["loft"]+=[lw]*n
        # fillers and finished ends
        for s in(0,1):
            f=r["fill"][s]; o="LR"[s] in r["open_end"]
            if o:
                for h,t in((JO,"lower"),(UP,"upper"),(Lh,"loft")): h and add(F,wall,"Ends",f"Finished end panel, {t}",h,D,1,h/1000)
                f=max(0,f-18)
            if f>=10:
                for h,t in((JO,"lower"),(UP,"upper"),(Lh,"loft")): h and add(F,wall,"Ends",f"Filler, {t}",h,f,1,h/1000)
k0=next((i for i,r in enumerate(job["rooms"]) if r.get("island")),None)
if k0 is not None:
    import island as ISL
    I=RN[k0]+" island"; F=FIN[k0]
    for i,k in enumerate(["d4","d4","d3","sh"]):
        cab=f"Unit {i+1} / 900"; add(C,I,cab,"Side",810,465,2,.81); add(C,I,cab,"Top / bottom",864,465,2,.864); mf(I,"Fixed panels",8); add(B,I,cab,"Back",810,900)
        if k=="sh": add(C,I,cab,"Shelf, adjustable",864,445,1,.864); HW["pins"]+=4; add(F,I,cab,"Shutter",807,447,2,2.5); HW["island_doors"]=2
        else:
            for h in ISL.HT[k]:
                add(F,I,cab,"Drawer front",897,h-3,1,2*(897+h-3)/1000); bh=h-60; bw=864-26
                add(C,I,cab,"Drawer box side",450,bh,2,.45); add(C,I,cab,"Drawer box front/back",bw-36,bh,2,.8); add(B,I,cab,"Drawer bottom",450,bw); HW["drawers"].append(450)
    add(F,I,"Ends","End panel",810,970,2,1.8); add(C,I,"Plinth","Plinth, long",1790,60,2); add(C,I,"Plinth","Plinth, short",894,60,2)
    add(F,I,"Seat","Seat box side",250,550,2,.55); add(F,I,"Seat","Seat box front",250,990,1,.99); add(C,I,"Seat","Seat top / inner",954,532,2); add(C,I,"Seat","Seat plinth",930,60,2)
# ---------- nesting and output
from openpyxl import Workbook; from openpyxl.styles import Font,PatternFill,Alignment,Border,Side; from openpyxl.utils import get_column_letter as GL
ORD=["C","B"]+list(dict.fromkeys(FIN)); NM={"C":"Carcass and internal, 18 mm","B":"Back ply, 8 mm"}; NM.update({f:f"{f}, 18 mm" for f in ORD[2:]}); PX={"C":"C","B":"B"}; PX.update({f:f"F{i}-" for i,f in enumerate(ORD[2:],1)})
exe=V.TMP+"/nest"; subprocess.run(["g++","-O3","-march=native","-o",exe,os.path.join(PR.H,"nest.cpp")],check=True); N={}; SEC=int(os.environ.get("NEST_SECONDS","60"))
def nest(jobs):
    ps=[]
    for g,seed in jobs:
        I_=[(i,p) for i,p in enumerate(P) if p["mat"]==g for _ in range(p["q"])]; t=SEC*(2 if g in "CB" else 1)
        q=subprocess.Popen([exe],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True); q.stdin.write(f"2420 1200 {t} {seed} {len(I_)}\n"+"\n".join(f"{i} {p['L']} {p['W']} {int(g in 'CB')}" for i,p in I_)); q.stdin.close(); ps.append((g,len(I_),q))
    for g,n,q in ps:
        v=list(map(int,q.stdout.read().split())); k=1; S_=[]
        for _ in range(v[0]): c=v[k]; k+=1; S_.append([v[k+5*j:k+5*j+5] for j in range(c)]); k+=5*c
        assert sum(map(len,S_))==n
        if g not in N or len(S_)<len(N[g]): N[g]=S_
for g in ORD: nest([(g,1),(g,2)])
rows=collections.OrderedDict()
for m in ORD:
    for i,p in enumerate(P):
        if p["mat"]==m: k=(m,p["room"],p["cab"],p["part"],p["L"],p["W"],round(p["edge"],3)); rows.setdefault(k,[0,[]]); rows[k][0]+=p["q"]; rows[k][1].append(i)
no={}; R=[]
for n,(k,(q,ids)) in enumerate(rows.items(),1):
    R.append((n,)+k+(q,))
    for i in ids: no[i]=n
cnt={m:len(N[m]) for m in ORD}; cut=collections.Counter()
for m in ORD:
    for S in N[m]:
        for a,p in enumerate(S):
            cut[no[p[0]]]+=1; assert p[1]+p[3]<=2420 and p[2]+p[4]<=1200
            for q in S[a+1:]: assert p[1]+p[3]+4<=q[1] or q[1]+q[3]+4<=p[1] or p[2]+p[4]+4<=q[2] or q[2]+q[4]+4<=p[2]
assert all(cut[r[0]]==r[8] for r in R); print("verified",sum(cut.values()),"pieces, no overlaps",cnt,len(R),"rows")
# ---------- xlsx
wb=Workbook(); hd=PatternFill("solid",fgColor="3B2F28"); inp=PatternFill("solid",fgColor="FBF1DC"); B=Font(bold=True)
def head(ws,r,vals):
    for j,v in enumerate(vals,1): c=ws.cell(r,j,v); c.font=Font(bold=True,color="FFFFFF"); c.fill=hd; c.alignment=Alignment(wrap_text=True,vertical="center")
def width(ws,ws_):
    for j,w in enumerate(ws_,1): ws.column_dimensions[GL(j)].width=w
S=wb.active; S.title="Summary"; L=wb.create_sheet("Cut list"); F=wb.create_sheet("Fittings"); G=wb.create_sheet("Glass shutters"); C=wb.create_sheet("Cutting sheets")
head(L,1,["No.","Board","Room / wall","Cabinet","Part","Length (mm)","Width (mm)","Qty","Area (sq m)","Edge band per piece (m)","Edge band total (m)"])
for r,(n,m,room,cab,part,l,w,e,q) in enumerate(R,2):
    for j,v in enumerate([n,NM[m],room,cab,part,l,w,q,f"=F{r}*G{r}*H{r}/1000000",e,f"=H{r}*J{r}"],1): L.cell(r,j,v)
    for j in(9,10,11): L.cell(r,j).number_format="0.00"
E=len(R)+1; L.freeze_panes="A2"; L.auto_filter.ref=f"A1:K{E}"; width(L,[6,27,16,20,30,11,11,7,10,13,13])
rg=lambda c:f"'Cut list'!${c}$2:${c}${E}"
S["A1"]=job["project"]+": material calculation"; S["A1"].font=Font(bold=True,size=14); S["A2"]=("" if BOX else "Shutters only in the loft, no loft cabinet. ")+"Sheets are 8 x 4 ft (2440 x 1220 mm)."
S["A4"]="Extra for damage and re-cuts"; S["B4"]=0.05; S["B4"].number_format="0%"; S["B4"].fill=inp; S["A5"]="Edge band wastage"; S["B5"]=0.10; S["B5"].number_format="0%"; S["B5"].fill=inp
S["A7"]="Boards"; S["A7"].font=B; head(S,8,["Board","Sheets needed","Sheets to order","Net area (sq m)","Sheet used","Pieces"])
for r,g in enumerate(ORD,9):
    for j,v in enumerate([NM[g],cnt[g],f"=ROUNDUP(B{r}*(1+$B$4),0)",f"=SUMIFS({rg('I')},{rg('B')},A{r})",f"=D{r}/(B{r}*2.44*1.22)",f"=SUMIFS({rg('H')},{rg('B')},A{r})"],1): S.cell(r,j,v)
    S.cell(r,4).number_format="0.0"; S.cell(r,5).number_format="0%"
e0=8+len(ORD); r=e0+1; S.cell(r,1,"Total 18 mm")
for j,c in((2,"B"),(3,"C"),(4,"D"),(6,"F")): S.cell(r,j,f"={c}9+SUM({c}11:{c}{e0})")
S.cell(r,5,f"=D{r}/(B{r}*2.44*1.22)"); S.cell(r,4).number_format="0.0"; S.cell(r,5).number_format="0%"
for j in range(1,7): S.cell(r,j).font=B
r+=3; S.cell(r-1,1,"Laminate, 8 x 4 ft").font=B; head(S,r,["Laminate","Sheets needed","Sheets to order","How it is counted"]); f0=r+1
for i,g in enumerate(ORD[2:]): r+=1; S.cell(r,1,f"Front: {g.lower()}"); S.cell(r,2,f"=B{11+i}"); S.cell(r,3,f"=ROUNDUP(B{r}*(1+$B$4),0)"); S.cell(r,4,"Outer face of these boards")
r+=1; ft=r
for j,v in enumerate(["Front total",f"=SUM(B{f0}:B{r-1})",f"=SUM(C{f0}:C{r-1})"],1): S.cell(r,j,v).font=B
for a_,b_,c_,d_ in(("Internal: back face of the shutters",f"=B{ft}",f"=C{ft}","Inner face of the front boards"),("Internal: carcass, both faces","=B9*2",None,"Two faces of each carcass board"),("Internal: back ply, inside face","=B10",None,"One face of each 8 mm board")):
    r+=1; S.cell(r,1,a_); S.cell(r,2,b_); S.cell(r,3,c_ or f"=ROUNDUP(B{r}*(1+$B$4),0)"); S.cell(r,4,d_)
r+=1
for j,v in enumerate(["Internal total",f"=SUM(B{ft+1}:B{r-1})",f"=SUM(C{ft+1}:C{r-1})"],1): S.cell(r,j,v).font=B
r+=3; S.cell(r-1,1,"Edge band, 22 mm wide").font=B; head(S,r,["Edge band","Net (m)","To order (m)","Where"]); f0=r+1
for g in ORD[2:]+["C"]: r+=1; S.cell(r,1,"Internal colour" if g=="C" else f"Front: {g.lower()}"); S.cell(r,2,f'=SUMIFS({rg("K")},{rg("B")},"{NM[g]}")').number_format="0"; S.cell(r,3,f"=ROUNDUP(B{r}*(1+$B$5),0)"); S.cell(r,4,"Front edges of sides, shelves and drawer boxes" if g=="C" else "Shutters, fronts, end panels")
r+=1
for j,v in enumerate(["Total",f"=SUM(B{f0}:B{r-1})",f"=SUM(C{f0}:C{r-1})"],1): S.cell(r,j,v).font=B
S.cell(r,2).number_format="0"; fr=r+3
# fittings
head(F,1,["Room / wall","Panel type","Panels","Minifix per panel","Minifix sets"]); mc=collections.OrderedDict()
for a,b,n in HW["minifix"]: mc[(a,b,n)]=mc.get((a,b,n),0)+1
for i,((a,b,n),q) in enumerate(mc.items(),2): [F.cell(i,j,v) for j,v in enumerate([a,b,q,n,f"=C{i}*D{i}"],1)]
fe=len(mc)+1; F.cell(fe+1,1,"Total minifix sets"); F.cell(fe+1,5,f"=SUM(E2:E{fe})"); F.cell(fe+1,1).font=F.cell(fe+1,5).font=B; F.freeze_panes="A2"; width(F,[34,24,12,18,14])
S.cell(fr-1,1,"Fittings").font=B; head(S,fr,["Item","Quantity","To order","How it is counted"])
nl=len(HW["leaves"]); g=HW["glass"]; ng=len(g)
hinge=nl*(4+2)+len(HW["loft"])*2+HW.get("island_doors",0)*2
fit=[("Minifix sets (cam, bolt, dowel)",f"=Fittings!E{fe+1}","2 at each end of every fixed panel"),("Shelf pins",HW["pins"],"4 for each adjustable shelf"),("Drawer channels, 500 mm (pairs)",sum(x==500 for x in HW["drawers"]),"Wardrobe drawers"),("Drawer channels, 450 mm (pairs)",sum(x==450 for x in HW["drawers"]),"Island drawers"),("Accessory tray channels, 500 mm (pairs)",HW["trays"],"4 trays in each room"),("Hinges, laminate shutters",hinge,"4 lower, 2 upper, 2 loft; 2 on each island door"),("Locks for lockers",HW["lockers"],"1 for each locker"),("Hanging rod (m)",round(sum(HW["rods"])/1000,1),f"{len(HW['rods'])} rods"),("Glass shutters in aluminium frame",ng,"Sizes on the Glass shutters sheet")]
for i,(a,b,c) in enumerate(fit,fr+1):
    S.cell(i,1,a); S.cell(i,2,b); S.cell(i,3,f"=ROUNDUP(B{i}*(1+$B$4),0)" if "Glass" not in a and "Locks" not in a else f"=B{i}"); S.cell(i,4,c)
ar=fr+len(fit)+2; S.cell(ar,1,"What this assumes").font=B
for i,t in enumerate(["All 18 mm parts, including drawer boxes, are cut from 18 mm board. Backs and drawer bottoms are 8 mm.","10 mm is trimmed from every edge of a sheet, and each saw cut takes 4 mm.","Parts taller than one sheet are cut in two at 2100 mm.","Front colours are not rotated on the sheet. Carcass and back parts may be.","Carcass depth is 592 mm plus the 8 mm back, so two sides fit across one sheet.","Front boards also include the inner drawer, tray and locker fronts of the room.","Internal laminate is for plain plywood. If the boards come pre-laminated, leave it out.",*([] if BOX else ["The loft has shutters, fillers and end panels only. The frame that holds the shutters is not counted.","The loft above each open shelf unit is closed with a shutter."]),"Not included: glass, stone top, seat cushion, false ceiling, used cloth units, dressing tables."],ar+1): S.cell(i,1,t)
width(S,[42,16,16,46,12,10])
head(G,1,["Wall and cabinet","Width (mm)","Height (mm)","Qty"]); gc=collections.OrderedDict()
for a,b,c in g: gc[(a,b,c)]=gc.get((a,b,c),0)+1
for i,((a,b,c),q) in enumerate(gc.items(),2): [G.cell(i,j,v) for j,v in enumerate([a,round(b),round(c),q],1)]
i=len(gc)+2; G.cell(i,1,"Total").font=B; G.cell(i,4,f"=SUM(D2:D{i-1})").font=B; width(G,[36,14,14,8])
head(C,1,["Sheet","Board","Pieces","Used","Cut list numbers"]); r=2
for m in ORD:
    for j,Q in enumerate(N[m],1):
        c=collections.Counter(no[p[0]] for p in Q); u=sum(p[3]*p[4] for p in Q)/(2440*1220)
        for k,v in enumerate([f"{PX[m]}{j}",NM[m],len(Q),u,", ".join(f"{a}" if b==1 else f"{a} (x{b})" for a,b in sorted(c.items()))],1): C.cell(r,k,v)
        C.cell(r,4).number_format="0%"; C.cell(r,5).alignment=Alignment(wrap_text=True,vertical="top"); r+=1
C.freeze_panes="A2"; width(C,[10,28,10,10,90])
Q=wb.create_sheet("Cost",1)
Q["A1"]="Panel cost"; Q["A1"].font=Font(bold=True,size=14); Q["A3"]="Rate, 18 mm (Rs per sq ft)"; Q["B3"]=job.get("rates",{}).get("board18",200); Q["A4"]="Rate, 8 mm (Rs per sq ft)"; Q["B4"]=job.get("rates",{}).get("board8",120); Q["A5"]="Sheet area (sq ft)"; Q["B5"]=32
for c_ in("B3","B4","B5"): Q[c_].fill=inp
head(Q,7,["Board","Sheets needed","Cost (Rs)","Sheets to order","Cost with spare (Rs)"])
for i,(row,rt) in enumerate([(9,"$B$3")]+[(11+i,"$B$3") for i in range(len(ORD)-2)]+[(10,"$B$4")],8):
    for j,v in enumerate([f"=Summary!A{row}",f"=Summary!B{row}",f"=B{i}*$B$5*{rt}",f"=Summary!C{row}",f"=D{i}*$B$5*{rt}"],1): Q.cell(i,j,v)
for j,v in enumerate(["Total"]+[f"=SUM({x}8:{x}{7+len(ORD)})" for x in "BCDE"],1): Q.cell(8+len(ORD),j,v).font=B
for i in range(8,9+len(ORD)): Q.cell(i,3).number_format=Q.cell(i,5).number_format="#,##0"
Q.cell(10+len(ORD),1).value="Panels only. Laminate, edge band, fittings, glass, stone, labour, transport and GST are not included."; width(Q,[32,16,16,16,20])
wb.save(OUT+".xlsx")
# ---------- pdf layouts
from reportlab.pdfgen import canvas; from reportlab.lib.colors import HexColor as X; from reportlab.pdfbase import pdfmetrics; from reportlab.pdfbase.ttfonts import TTFont; from reportlab.pdfbase.pdfmetrics import stringWidth as sw
mm=72/25.4; AS=os.path.join(PR.H,"..","assets")
for n,f in(("IR","400Regular"),("IM","500Medium"),("IB","600SemiBold")): pdfmetrics.registerFont(TTFont(n,f"{AS}/Inter_{f}.ttf"))
COL={"C":"#F1E8D9","B":"#E3E1DC"}; COL.update({f:V.mix(PR.pal(r["finish"])["base"],"#FFFFFF",.35) for f,r in zip(FIN,job["rooms"])})
K=canvas.Canvas(OUT+" layouts.pdf",pagesize=(420*mm,297*mm)); K.setTitle(job["project"]+", cutting layouts")
s=2440/124; pg=0; tot=sum(math.ceil(cnt[m]/9) for m in ORD)
for m in ORD:
    for a in range(0,cnt[m],9):
        pg+=1; K.setFillColor(X("#2B2622")); K.setFont("IM",12); K.drawString(14*mm,284*mm,f"Cutting layouts: {NM[m]}"); K.setFont("IR",9); K.drawString(14*mm,277.5*mm,f"{cnt[m]} sheets of 2440 x 1220 mm. Each piece shows its cut list number and size in mm."); K.drawImage(V.LOGO,386*mm,276.6*mm,20*mm,17.4*mm,preserveAspectRatio=True,anchor="e"); K.setFont("IR",8); K.drawRightString(406*mm,6.5*mm,f"{pg} / {tot}")
        for q,Q in enumerate(N[m][a:a+9]):
            ox=14+(q%3)*134; oy=205-(q//3)*88; u=sum(p[3]*p[4] for p in Q)/(2440*1220)
            K.setFillColor(X("#2B2622")); K.setFont("IB",9); K.drawString(ox*mm,(oy+64.5)*mm,f"{PX[m]}{a+q+1}"); K.setFont("IR",8); K.drawRightString((ox+124)*mm,(oy+64.5)*mm,f"{len(Q)} piece{'s' if len(Q)>1 else ''}, {u:.0%} used")
            K.setStrokeColor(X("#2B2622")); K.setLineWidth(.6); K.setFillColor(X("#FFFFFF")); K.rect(ox*mm,oy*mm,124*mm,1220/s*mm,1,1)
            for i,x,y,w,h in Q:
                X0,Y0,WW,HH=(ox+(x+10)/s)*mm,(oy+(y+10)/s)*mm,w/s*mm,h/s*mm; K.setFillColor(X(COL[m])); K.setLineWidth(.35); K.rect(X0,Y0,WW,HH,1,1); K.setFillColor(X("#2B2622"))
                t1,t2=str(no[i]),f"{w} x {h}"; rot=HH>WW*1.25; aw,ah=(HH,WW) if rot else (WW,HH); K.saveState(); K.translate(X0+WW/2,Y0+HH/2); rot and K.rotate(90)
                two=ah>13; one=f"{t1}:  {t2}"; f=min(7,(ah-2)/(2.3 if two else 1.15)); line=max(sw(t1,"IB",1),sw(t2,"IR",1)) if two else sw(one,"IR",1); f=min(f,(aw-3)/line)
                if two: K.setFont("IB",f); K.drawCentredString(0,f*.22,t1); K.setFont("IR",f); K.drawCentredString(0,-f*.95,t2)
                else: K.setFont("IR",f); K.drawCentredString(0,-f*.35,one)
                K.restoreState()
        K.showPage()
K.save(); print(pg,"pages",hinge,nl,ng,sum(HW["rods"]))
