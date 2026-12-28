"""Makemyspace catalogue modules as stack strings (bottom -> top).
o open | - adj shelf | = fix shelf | d drawer | dd drawer pair | a accessory tray | j jewellery tray
t trouser rack | e external drawer | r shoe rack bay | p2/p3 open pigeonholes | q2 plain divided bay
L locker | H hanging | h lower hanging | {r1,r2;stackA;stackB}[:h] columns | T.62L(stack) stepped tower under full-width hanging
':n' = clear height mm; without it the item shares the free height equally.
low = zone below the fixed middle shelf (850 clear); up = above it. full = no 850 shelf.
grow = shelf module: gains another shelf when the carcass is 2250+ high.
doors: S single 400-600, D double 800-1200, L sliding 800-1180. page = printed catalogue page of the drawing."""
S3="o - o - o"; S5="o - o - o - o - o"
_=lambda doors,use,low=None,up="H",full=None,grow=False:dict(doors=doors,use=use,low=low,up=up,full=full,grow=grow)
M={
1:_("SDL","All shelves",full="o - o - o - o - o - o",grow=True),
2:_("SDL","Double hanging",low="h"),
3:_("SDL","Long hanging + bottom shelf",full="o:245 = H"),
4:_("SDL","Long hanging + 1 drawer",full="d:225 = H"),
5:_("SDL","Hanging + 3 open bays",low=S3),
6:_("SDL","Hanging + 1 drawer + 2 bays",low="o - o d:225"),
7:_("SDL","Hanging + open bay + 2 drawers",low="d:300 d:225 = o"),
8:_("SDL","Hanging + 2 drawers + open bay",low="o d:225 d:225"),
9:_("SDL","Hanging + open bay + 2 equal drawers",low="d:225 d:225 = o"),
10:_("SDL","Hanging + 3 drawers",low="d:300 d d"),
11:_("SDL","Hanging + 4 drawers",low="d d d d"),
12:_("SDL","Hanging + 2 half drawers + 2 bays",low="o - o dd:225"),
13:_("SD","Hanging + drawer/shelves | short hanging",low="{.5;o - o d:225;h}"),
14:_("SD","Hanging | shelves + 2 wide drawers",full="d:300 d:300 = {.5;o:250 = H;o - o - o - o}"),
15:_("D","Hanging + 2 bays + 1 external drawer",low="e:250 o - o"),
16:_("SD","Hanging + bay + 2 external drawers",low="e:250 e:250 o"),
17:_("SD","Hanging + 3 external drawers",full="e:250 e:250 e:250 H"),
18:_("SD","Shelves + 3 external drawers",full="e:250 e:250 e:250 o - o - o - o",grow=True),
19:_("DL","Hanging + tray + drawer + 2 bays",low="o - o d:225 a:150"),
20:_("DL","Hanging + tray + 2 drawers + bay",low="o d:225 d:225 a:150"),
21:_("DL","Hanging + tray + 3 drawers",low="d d d a:150"),
22:_("SDL","Hanging + trouser rack",low="o t:120"),
23:_("DL","Hanging + drawer + trouser rack",full="o:630 t:120 = d:180 = H"),
24:_("DL","Hanging + drawer/shelves | trouser pull-out",low="{.5;o - o d:225;o t:120}"),
25:_("SDL","Shoe tower (5 racks)",full="r:315 - r:315 - r:315 - r:315 - r:315 = o"),
26:_("SDL","Shelves + pigeonholes + 2 shoe racks",full="r:280 - r:280 - p2:225 = o - o - o",grow=True),
27:_("SDL","Shelves + 4 pigeonholes + 2 shoe racks",full="r:280 - r:280 - p2:225 - p2:225 = o - o",grow=True),
28:_("SDL","Shelves + 2 drawers + 2 shoe racks",full="r:280 - r:280 - d:225 d:225 = o - o - o",grow=True),
29:_("DL","Hanging + 2 half + 3 wide drawers",low="d d d dd:225"),
30:_("SDL","Hanging + divided bay + 3 drawers",low="d d d = q2:260"),
31:_("DL","Hanging + 2 drawers | locker + bay",low="o {.5;d d;L}:450"),
32:_("DL","Hanging + 2 half drawers + 4 bays",low="{.5;o - o d:225;o - o d:225}"),
33:_("D","Hanging + 3 drawers | full-height shelves",full="{.5;d:275 d:275 d:275 = H;"+S5+"}"),
34:_("DL","Hanging + tray + drawer + 2 bays",low="o - o d:225 a:150"),
35:_("DL","Hanging + tray + 3 drawers",low="d d d a:150"),
36:_("DL","Shelves + 4 pigeonholes",full="o - o - p2:225 - p2:225 = o - o - o",grow=True),
37:_("DL","8 half shelves + tall top bay",full="{.5;o - o - o - o;o - o - o - o}:1316 = o"),
38:_("D","Hanging + 6 bays (wide | narrow)",low="{.62;"+S3+";"+S3+"}"),
39:_("SDL","Hanging + 2 bays + 1 drawer",low="d:225 = o = o"),
40:_("DL","Hanging + drawer + bay + divided bay",low="q2:260 = o d:225"),
41:_("DL","Half shelves + drawer + 2 bays",low="o - o d:225",up="{.5;o - o;o - o}:640 = o"),
42:_("D","Long hanging + drawer | full-height shelves",full="{.63;d:225 = H;"+S5+"}"),
43:_("DL","Stepped: long hanging right + 2 drawers left",full="o:220 = T.62L(d:225 d:225 = o:180)"),
44:_("DL","Stepped: long hanging left + 2 drawers right",full="p3:200 = T.62R(d:225 d:225 = o:180)"),
45:_("D","Hanging | shelves + 2 wide drawers + bay",low="o d:250 d:250",up="{.63;H;"+S3+"}"),
46:_("DL","Double hanging | shelves, 2 half drawers",low="{.5;h = d:225;o - o d:225}",up="{.5;H;"+S3+"}"),
47:_("DL","Hanging + 2 half drawers + bays + drawer",low="d:225 = {.5;o d:225;o d:225}"),
48:_("DL","Hanging + bay + 2 half + 1 wide drawer",low="d:225 dd:225 = o"),
49:_("D","Shelves + 3 drawers | extra-long hanging",full="{.63;d:225 d:225 d:225 = "+S5+";o:350 = H}"),
50:_("SDL","Shelves + 4 drawers",full="d:300 d:300 d:225 d:225 = o - o - o",grow=True),
51:_("DL","Shelves + 4 drawers | double hanging",low="{.5;d d d d;h}",up="{.5;"+S3+";H}"),
52:_("DL","Double hanging | shelves + 4 drawers",low="{.5;h;d d d d}",up="{.5;H;"+S3+"}"),
53:_("DL","Hanging + tray + bays",low="o = q2:220 = o a:150"),
54:_("DL","Hanging + jewellery tray + 2 pigeonholes",low="p2:320 = o j:150"),
55:_("DL","Hanging + tray + 3 pigeonholes",low="p3:320 = o a:150"),
56:_("DL","Hanging + tray | shelves",low="{.66;o - o a:150;o - o}",up="{.66;H;"+S3+"}"),
57:_("DL","Double hanging | shelves + tray",low="{.37;h;o - o a:150}",up="{.37;H;"+S3+"}"),
58:_("DL","Shelves + 2 trays",low="o - o a:150 a:150",up=S3,grow=True),
59:_("SDL","Hanging + 2 trays + 2 bays",low="o = o a:150 a:150"),
60:_("DL","6 half shelves + 3 shoe racks",full="r:290 - r:290 - r:290 = {.5;"+S3+";"+S3+"}"),
61:_("DL","9 pigeonhole shelves + 3 shoe racks",full="r:290 - r:290 - r:290 = {.333,.333;"+S3+";"+S3+";"+S3+"}"),
62:_("DL","Shelves + shoes | double hanging, 2 trays",low="{.5;r - r = a:150;h = a:150}",up="{.5;"+S3+";H}"),
}
for k,v in M.items(): v["page"]=13+2*k
LC=dict(doors="C",use="L corner: upper + lower hanging",low="h",up="H",full=None,grow=False,page="138-141")
BC=dict(doors="B",use="Blind corner: hanging + 3 bays",low=S3,up="H",full=None,grow=False,page="142-145")

# shutters: pair_only = "available in 2 door only"; hmin/hmax/wmin/wmax = catalogue door limits; lock
_s=lambda fam,pair=False,lock=True,h=(1500,2700),w=(400,600),slide=False,page=0:dict(fam=fam,pair=pair,lock=lock,h=h,w=w,slide=slide,page=page)
SH={"PLAIN":_s("Plain laminate/PU",page=176)}
for n,p,pr in [("VENEZIA",181,1),("COMO",184,0),("MODENA",187,0),("RIVA",190,0),("RIDGE",193,1),("CELESTE",196,0),("NOIR",199,0),("LUCENT",202,0),("SCALA",205,0),("CAMEO",208,1),("NOTCH",211,0),("RAVELLO",214,1),("TORINO",217,0),("MONZA",220,0),("ARIA",223,0),("BELLA",227,0),("MARCELLO",230,0),("OLIVIA",233,0),("ELARA",236,1),("RIMO",239,0),("VERA",242,1),("ZENO",245,0),("CELINE",248,0),("FARO",251,0),("STRATO",254,1),("IBANA",257,1),("MARA",260,0),("LUCIA",263,1)]:
    SH[n]=_s("PU",bool(pr),page=p,slide=(n=="RIDGE"))
for n,p in [("FIORE",267),("NOELLE",270),("SERENA",273),("BIANCO",276)]: SH[n]=_s("Leather",lock=False,page=p)
for n,p in [("NOVA",281),("EPONA",284),("OLYMPUS",287),("MU011",290),("MU012",293)]: SH[n]=_s("Aluminium/glass",lock=False,h=(2000,2940),page=p)
SH["DESEO"]=_s("Aluminium/glass",lock=False,h=(1800,2800),w=(400,597),page=296)
SH["LUXOR"]=_s("Aluminium/glass",lock=False,h=(2000,2940),w=(800,1200),slide=True,page=300)
for n,p in [("EIRA",304),("TESSERA",307),("AVELINE",310),("AMELIE",313),("LINO",316)]: SH[n]=_s("Veneer",page=p)
