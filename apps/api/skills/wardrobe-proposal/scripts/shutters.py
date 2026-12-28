"""Simplified 2D line versions of the catalogue shutters. D = drawing sink with .pl/.rect/.arc/.fill."""
import math
FRAME={"MODENA":35,"RIVA":50,"NOTCH":50,"TORINO":12,"MONZA":60,"ARIA":60,"BELLA":60,"MARCELLO":60,"OLIVIA":60,"RIMO":75,"ZENO":60,"CELINE":60,"FARO":60,"MARA":60,"EIRA":75,"TESSERA":75,"AVELINE":60,"LINO":60,"SERENA":50,"NOVA":20,"EPONA":20,"OLYMPUS":20,"MU011":45,"MU012":45,"DESEO":30,"LUXOR":42}
PAIRF={"VENEZIA":(12,26,40),"CAMEO":(20,32,44),"VERA":(50,60,167,177),"RAVELLO":(40,58),"ELARA":(60,),"STRATO":(60,),"LUCIA":(40,58)}
FL="FLUTE"; DT="SHUTTER_DETAIL"
def draw(D,name,x,y,W,h,n,loft=False,hinge="L",handle=True):
    """x,y bottom-left; W total; n leaves (1/2). hinge only for n==1."""
    g=1.5; w=W/n; leaves=[(x+i*w+g,y+g,w-2*g,h-2*g) for i in range(n)]
    for a,b,c,d in leaves: D.rect(a,b,c,d,"SHUTTER")
    def fl(a,b,c,d,p=30):
        k=max(2,round(c/p)); [D.pl([(a+c*i/k,b),(a+c*i/k,b+d)],FL) for i in range(1,k)]
    def inset(a,b,c,d,*ins):
        for i in ins: D.rect(a+i,b+i,c-2*i,d-2*i,DT)
    cx=x+W/2
    if loft:
        f=FRAME.get(name) or 0
        for L in leaves:
            if f: inset(*L,f)
        if name in PAIRF: 
            for i in PAIRF[name][:3]: D.rect(x+i,y+i,W-2*i,h-2*i,DT)
        if name in("CELESTE","AMELIE"):
            for a,b,c,d in leaves: fl(a,b,c,d,45)
        return
    def bars(z0,z1,off=22,wd=14):
        xs=[cx-off-wd/2,cx+off-wd/2] if n==2 else [x+W-45 if hinge=="L" else x+45-wd]
        for q in xs: D.rect(q,y+z0,wd,z1-z0,"HANDLE",fill=True)
    def knobs(z=950):
        xs=[cx-35,cx+35] if n==2 else [x+W-40 if hinge=="L" else x+40]
        for q in xs: D.arc(q,y+z,12,0,360,"HANDLE")
    if name=="PLAIN": handle and bars(850,1150); return
    if name in PAIRF:
        for i in PAIRF[name]:
            if name=="ELARA": continue
            if name=="LUCIA": continue
            D.rect(x+i,y+i,W-2*i,h-2*i,DT)
    if name=="VENEZIA": D.rect(cx-24,y+125,24,800,"HANDLE")
    elif name=="COMO":
        for a,b,c,d in leaves: fl(a,b,c,832,24)
        D.rect(x,y+832,W,14,"HANDLE",fill=True); D.rect(cx-150,y+990,300,20,"HANDLE",fill=True)
    elif name=="MODENA":
        for a,b,c,d in leaves:
            D.rect(a+35,b+35,c-70,665,DT); fl(a+35,b+35,c-70,665,28); D.rect(a+35,b+735,c-70,365,DT); D.rect(a+35,b+1135,c-70,d-1170,DT)
            D.rect(a+c/2-70,b+672,140,28,"HANDLE")
    elif name=="RIVA":
        for a,b,c,d in leaves:
            D.rect(a+50,b+20,c-100,480,DT); fl(a+50,b+20,c-100,480,28)
            for i in(50,62): D.rect(a+i,b+500+i,c-2*i,d-500-2*i,DT)
        bars(20,1000,14,20)
    elif name=="RIDGE":
        for a,b,c,d in leaves: D.pl([(a,b+1050),(a+c,b+1050)],DT); fl(a,b,c,1050,22)
        D.rect(cx-20 if n==2 else x+W-45,y+3,40,1047,"HANDLE")
    elif name=="CELESTE":
        for a,b,c,d in leaves:
            fl(a,b,c,d,45); [D.pl([(a,b+260+45*i),(a+c,b+260+45*i)],FL) for i in range(17)]
        bars(600,1500)
    elif name=="NOIR":
        for a,b,c,d in leaves:
            for z in(450,1250): D.pl([(a,b+z),(a+c,b+z)],"HANDLE")
            fl(a,b+450,c,800,35)
        r=110; c0=y+850; q=cx if n==2 else x+W/2
        D.pl([(q+r*math.cos(t),c0+(80 if math.sin(t)>=0 else -80)+r*math.sin(t)) for t in [i*math.pi/24 for i in range(49)]],"HANDLE",fill=True)
    elif name=="LUCENT":
        a,b,c,d=leaves[0]; D.pl([(a,b),(a+c,b+.17*d)],DT)
        for z in(.21,.35): D.pl([(a,b+z*d),(a+c,b+(z+.21)*d)],DT)
        for i in range(1,14): u=i/14; D.pl([(a+c*u,b+(.21+.21*u)*d),(a+c*u,b+(.35+.21*u)*d)],FL)
        if n==2:
            a,b,c,d=leaves[1]; D.pl([(a,b+.49*d),(a+c,b+.66*d)],DT)
            for z in(.17,.42): D.pl([(a,b+z*d),(a+c,b+(z-.17)*d)],DT)
            for i in range(1,14): u=i/14; D.pl([(a+c*u,b+(.17-.17*u)*d),(a+c*u,b+(.42-.17*u)*d)],FL)
        bars(20,1000,14,20)
    elif name=="SCALA":
        for a,b,c,d in leaves:
            r=(c-240)/2; z0=b+.18*d+r; z1=b+.82*d-r; l=a+90; m=a+c/2; R=a+c-90
            top=[(m+r*math.cos(t),z1+r*math.sin(t)) for t in [i*math.pi/20 for i in range(21)]]
            bot=[(m-r*math.cos(t),z0-r*math.sin(t)) for t in [i*math.pi/20 for i in range(21)]]
            D.pl([(R,z0),(R,z1)]+top+[(l,z1),(l,z0)]+bot+[(R,z0)],DT)
        knobs(1000)
    elif name=="CAMEO":
        for i in(0,14): D.rect(cx-110+i,y+430+i,220-2*i,1200-2*i,DT)
        bars(450,1000,45,20)
    elif name in("NOTCH","AVELINE"):
        sp=850 if name=="NOTCH" else 750
        for a,b,c,d in leaves:
            for i in((50,60,95,105) if name=="NOTCH" else (60,78)):
                D.rect(a+i,b+i,c-2*i,sp-2*i+60,DT); D.rect(a+i,b+sp+i+10,c-2*i,d-sp-2*i-10,DT)
        bars(20,1000,14,20) if name=="NOTCH" else knobs(1000)
    elif name=="RAVELLO":
        for r in(70,120,140): D.arc(cx,y+1000,r,0,360,"HANDLE" if r==70 else DT)
    elif name=="TORINO":
        for a,b,c,d in leaves: inset(a,b,c,d,12); D.rect(a+12,b+950,c-24,40,"HANDLE",fill=True)
    elif name in("MONZA","OLIVIA","MARCELLO"):
        for a,b,c,d in leaves:
            inset(a,b,c,d,60); X0,X1=a+60,a+c-60; Z0,Z1=b+60,b+d-60; cw=X1-X0
            if name=="MARCELLO":
                for q in(X0+60,X1-60): D.pl([(q,Z0),(q,Z1)],DT)
                for q in(Z0+100,Z1-100): D.pl([(X0,q),(X1,q)],DT)
            elif name=="MONZA":
                k=3; s=(Z1-Z0)/k
                for i in range(1,k):
                    z=Z0+s*i; D.pl([(X0,z-cw*.35),(X1,z+cw*.35)],DT); D.pl([(X0,z+cw*.35),(X1,z-cw*.35)],DT)
                for q in(X0+60,X1-60): D.pl([(q,Z0),(q,Z1)],FL)
            else:
                s=(Z1-Z0)/5
                for i in range(5):
                    z=Z0+s*i
                    for sg in(1,-1): D.pl([((X0+X1)/2+sg*cw*.38*math.sin(math.pi*t/16),z+s*t/16) for t in range(17)],DT)
                    if i: D.pl([(X0+cw*t/16,z+(.12*s)*math.cos(math.pi*(t/8-1))-.12*s) for t in range(17)],FL)
        knobs()
    elif name=="ARIA":
        for a,b,c,d in leaves:
            D.rect(a+60,b+60,c-120,600,DT); fl(a+60,b+60,c-120,600,25); D.rect(a+60,b+720,c-120,d-1440,DT); D.rect(a+60,b+d-660,c-120,600,DT); fl(a+60,b+d-660,c-120,600,25)
        knobs()
    elif name=="BELLA":
        for a,b,c,d in leaves:
            m=a+c/2; r=c/2-60; Z=b+1000
            D.arc(m,Z,r,0,360,DT); D.arc(m,Z,r-25,0,360,DT); D.arc(m,Z,30,0,360,"HANDLE")
            D.pl([(a+60,Z-r*.45),(a+60,b+60),(a+c-60,b+60),(a+c-60,Z-r*.45)],DT); D.pl([(a+60,Z+r*.45),(a+60,b+d-60),(a+c-60,b+d-60),(a+c-60,Z+r*.45)],DT)
    elif name=="ELARA":
        r=W/2-90; zc=y+h-60-r; hw=W/2-60; z2=zc-r*.55
        a0=math.asin(-.55); pts=[(cx+r*math.cos(a0+(math.pi-2*a0)*i/40),zc+r*math.sin(a0+(math.pi-2*a0)*i/40)) for i in range(41)]
        D.pl([(cx+hw,y+60),(cx+hw,z2)]+pts+[(cx-hw,z2),(cx-hw,y+60),(cx+hw,y+60)],DT)
    elif name in("RIMO","FARO","LINO","ZENO"):
        f=FRAME[name]
        for a,b,c,d in leaves:
            lo=b+(820 if name=="ZENO" else f)
            D.rect(a+f,lo,c-2*f,b+d-f-lo,DT)
            if name=="LINO": D.rect(a+f+15,lo+15,c-2*f-30,b+d-f-lo-30,DT)
            D.hatch(a+f,lo,c-2*f,b+d-f-lo,55)
            if name=="ZENO": D.rect(a+60,b+60,c-120,700,DT); D.hatch(a+60,b+60,c-120,700,35,True)
        knobs()
    elif name=="VERA": bars(20,1000,14,20)
    elif name=="CELINE":
        for a,b,c,d in leaves:
            e=(d-240)/3; D.rect(a+60,b+60,c-120,e,DT); D.rect(a+60,b+120+e,c-120,e,DT); r=(c-120)/2; z=b+180+2*e; zt=b+d-60-r
            D.pl([(a+60,z),(a+c-60,z)]+[(a+c/2+r*math.cos(math.pi*i/20),zt+r*math.sin(math.pi*i/20)) for i in range(21)]+[(a+60,z)],DT)
        knobs()
    elif name in("STRATO","IBANA"):
        ins=[120,150] if name=="STRATO" else [50]
        for i in ins:
            r=W/2-i; zt=y+h-(120 if name=="STRATO" else .16*h)-(i-ins[0])-r; z0=y+(i+20 if name=="STRATO" else 60)
            D.pl([(cx-r,z0),(cx+r,z0)]+[(cx+r*math.cos(math.pi*q/24),zt+r*math.sin(math.pi*q/24)) for q in range(25)]+[(cx-r,z0)],DT)
            if name=="IBANA":
                k=round(2*r/35)
                for q in range(1,k): u=-r+2*r*q/k; D.pl([(cx+u,z0),(cx+u,zt+math.sqrt(max(0,r*r-u*u)))],FL)
        if name=="STRATO": D.rect(x+60,y+650,W-120,400,DT); fl(x+60,y+650,W-120,400,28); knobs(1075)
        else: bars(60,900,14,20)
    elif name=="MARA":
        for a,b,c,d in leaves:
            for z,hh in((60,700),(820,250),(1130,d-1190)):
                for i in(0,12,34): D.rect(a+60+i,b+z+i,c-120-2*i,hh-2*i,DT)
        bars(20,820,14,20)
    elif name=="LUCIA":
        for sg in((-1,1) if n==2 else ()):
            for i in(0,14):
                r=140-i*0; R=125+i; q=lambda u:cx+sg*u; o=W/2-40-i; inn=45+i; zc=y+1000; dz=math.sqrt(R*R-inn*inn)
                arc=[(q(R*math.cos(t)),zc+R*math.sin(t)) for t in [(-1+2*k/16)*math.asin(dz/R) for k in range(17)]]
                D.pl([(q(inn),y+40+i),(q(inn),zc-dz)]+arc+[(q(inn),zc+dz),(q(inn),y+h-40-i),(q(o),y+h-40-i),(q(o),y+40+i),(q(inn),y+40+i)],DT)
        D.arc(cx,y+1000,60,0,360,"HANDLE"); D.arc(cx,y+1000,95,0,360,DT)
    elif name in("EIRA","TESSERA","AMELIE"):
        for a,b,c,d in leaves:
            if name=="AMELIE": fl(a+75,b,c-150,d,32); D.pl([(a+75,b),(a+75,b+d)],FL); D.pl([(a+c-75,b),(a+c-75,b+d)],FL); continue
            inset(a,b,c,d,75)
            for u,v,s,t in((a,b,1,1),(a+c,b,-1,1),(a,b+d,1,-1),(a+c,b+d,-1,-1)): D.pl([(u,v),(u+75*s,v+75*t)],DT)
            if name=="EIRA": fl(a+75,b+75,c-150,d-150,22)
        knobs()
    elif name in("FIORE","NOELLE","BIANCO","SERENA"):
        if name=="SERENA":
            for a,b,c,d in leaves:
                for z,hh in((50,.27*d),(.27*d+80,d-.27*d-130)): D.rect(a+50,b+z,c-100,hh,DT)
        if name=="BIANCO":
            for a,b,c,d in leaves:
                for k in(.33,.67): D.pl([(a,b+k*d),(a+c,b+k*d)],DT)
        bars(500,1500,12,14)
    elif SHG(name):
        f=FRAME[name]
        for a,b,c,d in leaves: inset(a,b,c,d,f); D.pl([(a+c*.3,b+d*.55),(a+c*.6,b+d*.7)],FL); D.pl([(a+c*.4,b+d*.55),(a+c*.7,b+d*.7)],FL)
        if name!="LUXOR": bars(450,1650,10,8)
def SHG(n): return n in("NOVA","EPONA","OLYMPUS","MU011","MU012","DESEO","LUXOR")
