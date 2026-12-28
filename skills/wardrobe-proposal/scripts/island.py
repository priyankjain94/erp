"""Standard centre island 2400 x 990 (two 900 units each side + 550 seat)."""
import math,random
import render as V
from reportlab.lib.colors import HexColor
W,mm,X=V.W,V.mm,V.X
L,DP,H,BL,BH=1850,990,900,550,450      # body length, depth, height, bench length, bench height
M=None; LAM=GR=None; STONE,SEAT,SEATD="#F1ECE4","#B98A63","#8A6040"; DARK="#6B5A4A"
def setup(pal):
    global M,LAM,GR
    M=pal; LAM=pal["base"]; GR=pal["grain"]
def T(D,x,y,t,z=1.7,rot=0,b=False): W.Draw.text(D,x,y,t,z,"m",rot,bold=b)
def box(D,x,y,w,h,c,g=None,R=None,hz=False,pitch=15):
    p=V.P(); p.r(x,y,w,h,c)
    if g: V.straight(p,x,y,w,h,g,R,pitch,hz,.06)
    D.p+=p.q; D.rect(x,y,w,h,"SHELF")
def brass(D,x,y,w,h): D.p.append(("f",[(x,y),(x+w,y),(x+w,y+h),(x,y+h)],V.BRASS)); D.p.append(("l",[(x,y),(x+w,y),(x+w,y+h),(x,y+h),(x,y)],"#5E4520",.08))
def bench(D,x,w,R):
    box(D,x+20,0,w-40,60,DARK); box(D,x,60,w,250,LAM,GR,R); p=V.P(); q=22
    c=[(x+q,310),(x+w-q,310),(x+w,310+q),(x+w,BH-q),(x+w-q,BH),(x+q,BH),(x,BH-q),(x,310+q)]; p.f(c,SEAT); p.l(c+[c[0]],V.INK,.18); p.l([(x+6,380),(x+w-6,380)],SEATD,.12); D.p+=p.q
CAB={"A":["d4","d4"],"B":["d3","sh"]}; HT={"d4":[225,225,200,160],"d3":[270,270,270]}
def elev(side,k,inner):
    D=W.Draw(); R=random.Random(5); b0=0 if side=="A" else L; x0=BL if side=="A" else 0
    box(D,x0+30,0,L-60,60,DARK)
    if inner: box(D,x0+25,60,L-50,810,V.BACK)
    for e in(x0,x0+L-25): box(D,e,60 if not inner else 0,25,H-30-(0 if inner else 60)+0,LAM if not inner else V.CARC)
    for i,c in enumerate(CAB[side]):
        x=x0+25+900*i
        if inner:
            for e in(x,x+882): box(D,e,60,18,810,V.CARC)
            box(D,x+18,60,864,18,V.CARC); box(D,x+18,852,864,18,V.CARC)
        if c in HT:
            z=60 if not inner else 78; hs=HT[c] if not inner else [h*774/810 for h in HT[c]]
            for h in hs:
                if inner: box(D,x+43,z,814,h-14,M["draw"],M["grain"],R,True,17); T(D,x+450,z+h/2-22,f"{h-14:.0f}",1.5)
                else: box(D,x+1.5,z+1.5,897,h-3,LAM,GR,R,True); brass(D,x+350,z+h-52,200,12)
                z+=h
        elif inner:
            box(D,x+18,456,864,18,V.CARC); p=V.P(); RR=random.Random(3)
            for z,hh in((78,378),(474,378)):
                for j in range(3): (V.folded if j!=1 else V.crate)(p,x+45+282*j,z,225,hh*(.8 if j!=1 else .6),RR)
                D.p+=p.q; p=V.P(); W.Draw.text(D,x+870,z+hh-60,f"{hh}",1.35,"e")
        else:
            for j in(0,1): box(D,x+450*j+1.5,61.5,447,807,LAM,GR,R)
            for j in(-1,1): brass(D,x+450+j*26-6,400,12,300)
    box(D,x0-10,870,L+20,30,STONE); bench(D,0 if side=="A" else L,BL,R)
    D.pl([(-120,0),(L+BL+120,0)],"WALL"); y=-7*k
    s=[(0,BL)] if side=="A" else []; s+=[(x0+25+900*i,x0+925+900*i) for i in(0,1)]; s+=[] if side=="A" else [(L,L+BL)]
    for a,b in s: D.dimh(a,b,y,.8*k)
    if inner is False:
        for i,c in enumerate(CAB[side]):
            if c=="sh": pass
    D.dimh(0,L+BL,y-7*k,.8*k,f"{L+BL}  ({W.ft(L+BL)})")
    bx=0 if side=="A" else L+BL
    if side=="A": D.dimv(-7*k,0,BH,.8*k); D.dimv(L+BL+9*k,0,H,.8*k)
    else: D.dimv(-7*k,0,H,.8*k); D.dimv(L+BL+9*k,0,BH,.8*k)
    return D
def end(which,k):
    D=W.Draw(); R=random.Random(9); box(D,30,0,DP-60,60,DARK); box(D,10,60,DP-20,810,LAM,GR,R); box(D,0,870,DP,30,STONE)
    if which=="bench": bench(D,0,DP,R)
    D.pl([(-100,0),(DP+100,0)],"WALL"); D.dimh(0,DP,-7*k,.8*k,f"{DP}  ({W.ft(DP)})"); D.dimv(-7*k,0,H,.8*k)
    if which=="bench": D.dimv(DP+9*k,0,BH,.8*k)
    return D
def top(k,cut=True):
    """plan. x east, y north. cut = shows the cabinets under the top"""
    D=W.Draw(); R=random.Random(4); box(D,0,0,L,DP,STONE)
    if cut:
        for n,y,cs in(("A",515,CAB["A"][::-1]),("B",30,CAB["B"])):
            for i,c in enumerate(cs):
                x=25+900*i; box(D,x,y-(0 if n=="A" else 0),900,445,M["panel"],M["grain"],R,True,26); yy=960 if n=="A" else 10
                T(D,x+450,y+240,{"d4":"4 DRAWERS","d3":"3 DRAWERS","sh":"SHELVES"}[c],1.7)
                if c=="sh":
                    for h,sg in((x,1),(x+900,-1)): D.pl([(h+sg*450*math.cos(t*math.pi/36),20-450*math.sin(t*math.pi/36)) for t in range(19)],"FLUTE"); box(D,h if sg>0 else h-20,-430,20,450,M["grain"])
                    box(D,x+2,10,896,20,M["grain"])
                else:
                    box(D,x+2,yy,896,20,M["grain"]); o=450 if n=="A" else -450; q=[(x+20,yy),(x+20,yy+o),(x+880,yy+o),(x+880,yy)]
                    for a,b in zip(q,q[1:]):
                        m=int(math.dist(a,b)/(2.2*k))
                        for j in range(0,m,2): D.pl([(a[0]+(b[0]-a[0])*t/m,a[1]+(b[1]-a[1])*t/m) for t in(j,min(j+1,m))],"FLUTE")
        for x in(0,L-25): box(D,x,10,25,970,M["base"])
    p=V.P(); q=60; c=[(L,0),(L+BL-q,0)]+[(L+BL-q+q*math.sin(t*math.pi/16),q-q*math.cos(t*math.pi/16)) for t in range(1,9)]+[(L+BL-q+q*math.cos(t*math.pi/16),DP-q+q*math.sin(t*math.pi/16)) for t in range(0,9)]+[(L,DP)]
    p.f(c,SEAT); p.l(c+[c[0]],V.INK,.18); D.p+=p.q; T(D,L+BL/2,DP/2-20,"SEAT",1.7)
    return D
def topdims(k):
    D=top(k); y=DP+450+8*k; D.dimh(25,925,y,.8*k); D.dimh(925,1825,y,.8*k); D.dimh(L,L+BL,y,.8*k); D.dimh(0,L+BL,y+7*k,.8*k,f"{L+BL}  ({W.ft(L+BL)})"); D.dimv(-8*k,0,DP,.8*k,f"{DP}  ({W.ft(DP)})"); D.dimv(-1.5*k,960,1410,.8*k,"450")
    for t,yy in(("A",DP+215),("B",-225)): D.arc(475,yy,3.2*k,0,360,"SHUTTER"); T(D,475,yy-1.2*k,t,2.6,0,True)
    return D
def axo():
    D=W.Draw(); c,s=math.cos(math.pi/6),math.sin(math.pi/6); I=lambda x,y,z:(x*c+y*c,-x*s+y*s+z); R=random.Random(2)
    def face(o,u,v,w,h,col,g=None,hz=False,line=.2):
        f=lambda a,b:I(*(o[i]+u[i]*a+v[i]*b for i in range(3))); D.p.append(("f",[f(0,0),f(w,0),f(w,h),f(0,h)],col))
        if g:
            p=V.P(); V.straight(p,0,0,w,h,g,R,17,hz,.06); D.p+=[("l",[f(*a) for a in q[1]],q[2],q[3]) for q in p.q]
        D.p.append(("l",[f(0,0),f(w,0),f(w,h),f(0,h),f(0,0)],V.INK,line))
    ex,ey,ez=(1,0,0),(0,1,0),(0,0,1); SH=V.mix(LAM,"#3B2F28",.18)
    D.p.append(("f",[I(-60,-70,0),I(L+BL+40,-70,0),I(L+BL+40,DP+40,0),I(-60,DP+40,0)],"#F0EBE3"))
    face((30,30,0),ex,ez,L-60,60,DARK); face((L-10,30,0),ey,ez,DP-60,60,DARK)
    face((L,10,60),ey,ez,DP-20,810,SH,V.mix(GR,"#3B2F28",.2))
    for x in(0,L-25): face((x,10,60),ex,ez,25,810,LAM)
    z=60
    for h in HT["d3"]: face((25,10,z),ex,ez,900,h,LAM,GR,True); face((375,2,z+h-52),ex,ez,200,12,V.BRASS,line=.08); z+=h
    for j in(0,1): face((925+450*j,10,60),ex,ez,450,810,LAM,GR)
    for j in(-1,1): face((1375+j*26-6,2,400),ex,ez,12,300,V.BRASS,line=.08)
    face((-10,0,870),ex,ez,L+20,30,"#E3DCD0"); face((L+10,0,870),ey,ez,DP,30,"#D6CDBF"); face((-10,0,900),ex,ey,L+20,DP,STONE)
    face((L+20,20,0),ex,ez,BL-40,60,DARK); face((L+BL-20,20,0),ey,ez,DP-40,60,DARK)
    face((L,0,60),ex,ez,BL,250,LAM,GR); face((L+BL,0,60),ey,ez,DP,250,SH,V.mix(GR,"#3B2F28",.2))
    face((L,0,310),ex,ez,BL,140,SEAT); face((L+BL,0,310),ey,ez,DP,140,V.mix(SEAT,"#3B2F28",.2)); face((L,0,450),ex,ey,BL,DP,V.mix(SEAT,"#FFFFFF",.16))
    return D
def island_pages(path,title):
    from reportlab.pdfgen import canvas
    C=canvas.Canvas(path,pagesize=(420*mm,297*mm)); vs=[]
    def head(t,s):
        C.setFillColor(X(V.INK)); C.setFont("IM",12); C.drawString(14*mm,284*mm,t); C.drawImage(V.LOGO,386*mm,276.6*mm,20*mm,17.4*mm,preserveAspectRatio=True,anchor="e"); C.setFont("IR",8); C.drawRightString(406*mm,6.5*mm,s)
    def at(D,x,y,s,cap=None,cx=None,cy=None):
        V.put(C,D,x,y,s,True)
        if cap: C.setFillColor(X(V.INK)); C.setFont("IR",9); C.drawCentredString(cx*mm,cy*mm,cap)
    head(title,"1:15")
    D=topdims(15); vs.append(("ISLAND PLAN",D)); at(D,34,128,15,"Plan",34+80,52)
    ax=axo(); at(ax,218,132,17,"View from the wall B side" if False else "View from side B",300,52); C.showPage()
    head(title,"1:15")
    for r,sd in enumerate("AB"):
        y=200-88*r
        for j,inn in enumerate((False,True)):
            D=elev(sd,15,inn); vs.append((f"ISLAND {sd} {'INTERNAL' if inn else 'EXTERNAL'}",D)); x=30+197*j; at(D,x,y,15,f"Side {sd}, {'internal' if inn else 'external'}",x+80,y-22)
    for j,(w,t) in enumerate((("bench","Seat end"),("panel","Plain end"))):
        D=end(w,15); vs.append((f"ISLAND {t.upper()}",D)); x=77+197*j; at(D,x,28,15,t,x+33,10)
    C.showPage(); C.save(); return vs
