"""Cover: an N of two shutters and a silk sweep when the name starts with N, else a large elevation."""
import math,random
import render as V
W,mm,X=V.W,V.mm,V.X
MESSAGE="The best mornings begin quietly: doors open, light on, everything just where you left it. We drew these wardrobes for those mornings, and for everyone at home who shares them."
def monogram(C,poly,X):
    R=random.Random(11)
    top_=257; x1,x2,sw=36,150,50
    def door(x,hx):
        C.setFillColor(X("#8A5F40")); C.rect(x*mm,0,sw*mm,top_*mm,0,1)
        C.setFillColor(X("#C99B4E")); C.rect((hx-.9)*mm,104*mm,1.8*mm,40*mm,0,1)
    door(x1,x1+sw-7)
    # silk: satin strips along a gentle S from the top of the left shutter to behind the right one
    B=lambda t,p:sum(c*v for c,v in zip(((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3),p)); N=60
    cx=lambda t:B(t,(61,92,128,175)); cy=lambda t:B(t,(top_,182,92,0)); wd=lambda t:50-9*math.sin(math.pi*t)
    q=C.beginPath(); q.rect(x1*mm,0,sw*mm,top_*mm); C.saveState(); C.clipPath(q,0,0)      # one flat shadow
    poly([(cx(t/N)-.5*wd(t/N)-7,cy(t/N)-3) for t in range(N+1)]+[(cx(t/N),cy(t/N)) for t in range(N,-1,-1)],"#6B472E"); C.restoreState(); C.setFillColor(X("#C99B4E")); C.rect((x1+sw-7.9)*mm,104*mm,1.8*mm,40*mm,0,1)
    e_=[(0,.13,"#B5482F"),(.13,.36,"#CF5F41"),(.36,.47,"#A33F2A"),(.47,.80,"#CF5F41"),(.80,.90,"#A33F2A"),(.90,1,"#B5482F")]   # flat folds
    f=lambda t,e:(cx(t)+(e-.5)*wd(t)+(3.2*math.sin(t*math.pi)*(1 if .1<e<.9 else 0)),cy(t))
    poly([f(t/N,0) for t in range(N+1)]+[f(t/N,1) for t in range(N,-1,-1)],"#C9573A")
    for a,b,c in e_: 
        if 0: poly([f(t/N,a) for t in range(N+1)]+[f(t/N,b+.004) for t in range(N,-1,-1)],c)
    door(x2,x2+7)
def cover(path,job,art):
    from reportlab.pdfgen import canvas; from reportlab.pdfbase import pdfmetrics; from reportlab.pdfbase.ttfonts import TTFont
    for n,f in(("CL","300Light"),("CR","400Regular"),("CI","500Medium_Italic")): pdfmetrics.registerFont(TTFont(n,f"{W.AS}/CormorantGaramond_{f}.ttf"))
    C=canvas.Canvas(path,pagesize=(420*mm,297*mm)); R=random.Random(11)
    def poly(pts,c,al=1):
        q=C.beginPath(); q.moveTo(pts[0][0]*mm,pts[0][1]*mm); [q.lineTo(a*mm,b*mm) for a,b in pts[1:]]; q.close(); C.setFillColor(X(c)); C.setFillAlpha(al); C.drawPath(q,0,1)
    GW=236; C.setFillColor(X("#E6D6BF")); C.rect(0,0,GW*mm,297*mm,0,1)
    if job["client"][:1].upper()!="N": art(C,GW)
    else: monogram(C,poly,X)
    xx=GW+37
    C.drawImage(V.LOGO,(GW+36)*mm,208*mm,72*mm,61*mm,preserveAspectRatio=True,anchor="nw")
    C.setFillColor(X("#3B2F28")); C.setFont("CL",45)
    for i,l in enumerate(job.get("headline",["Everything","you love,","in its place."])): C.drawString((xx-1)*mm,(160-16.2*i)*mm,l)
    from reportlab.lib.utils import simpleSplit
    y=103; C.setFont("CR",15.5); C.drawString(xx*mm,y*mm,job.get("greeting") or f"Dear {job['client'].split()[0]},"); y-=9.4
    for l in simpleSplit(job.get("message") or MESSAGE,"CR",15.5,118*mm): C.drawString(xx*mm,y*mm,l); y-=7
    C.setFillColor(X("#8E3323")); C.setFont("CI",15.5); C.drawString(xx*mm,(y-4)*mm,"With warm regards, "+job["company"])
    C.setFillColor(X("#7A6658")); C.setFont("IR",8.5); C.drawString(xx*mm,22*mm,job["project"]); C.setFillColor(X("#3B2F28")); C.setFont("IM",8.5); C.drawString(xx*mm,27*mm,"Prepared for "+job["client"]); C.save()
