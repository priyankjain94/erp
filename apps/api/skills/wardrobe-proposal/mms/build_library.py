#!/usr/bin/env python3
"""Builds the wardrobe library (library.json, next to this file) from the skill's own catalogue (scripts/modules.py)
and drawing code (scripts/wardrobe.py).

For every internal module (HW 01 to HW 62) and the two corner units it records
  - the code and what is inside (hanging, drawers, trays, shoes ...),
  - where it may be used: single door / double door, 2100 or 2743 body, plain or glass shutter
    (worked out by running the skill's own validation, so the picker never offers what the drawing script rejects),
  - the internal drawing, as plain rectangles and labels, for the previews on screen.

The ERP reads library.json for the hand-picking screen and for the code-only designer. No AI is involved.
Run again whenever modules.py changes:   python3 apps/api/skills/wardrobe-proposal/mms/build_library.py
"""
import json, os, sys

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(SKILL, "scripts"))
import wardrobe as W                      # noqa: E402
from modules import M, LC, BC              # noqa: E402

BODIES = (2100, 2400, 2743)   # the wardrobe (carcass) heights the designer offers
FORMS = (("S", 500), ("D", 900))          # single door drawn at 500, double door at 900
LAYER = {"CARCASS": 0, "SHELF": 1, "DRAWER": 2, "HANGER": 3}
r0 = lambda v: int(round(v))


def drawing(c, body, open_side=None, t=None):
    """the internal elevation of one cabinet as [layer, x, y, w, h] rectangles + [x, y, text] labels + hanging zones"""
    D = W.Draw()
    log = W.cabinet(D, dict(c), 0, body, 0, open_side, t)
    rects, labels = [], []
    for q in D.p:
        if q[0] == "pl" and q[1] in LAYER and len(q[2]) == 5:
            (x0, y0), (x1, y1) = q[2][0], q[2][2]
            if x1 - x0 >= 1 and y1 - y0 >= 1:
                rects.append([LAYER[q[1]], r0(x0), r0(y0), r0(x1 - x0), r0(y1 - y0)])
        elif q[0] == "t" and any(ch.isalpha() for ch in q[4]):
            labels.append([r0(q[2]), r0(q[3]), q[4]])
    hang = [[r0(x), r0(z), r0(w), r0(h)] for k, x, z, w, h in D.z if k in ("H", "h")]
    return log, dict(r=rects, t=labels, h=hang)


def valid(k, w, body, shutter, single):
    """True when the skill's own checks accept this module at this size (same code path as the proposal script)"""
    c = dict(m=str(k), w=w, shutter=shutter, id="A")
    if single:
        c["doors"] = 1
    run = dict(name="A", wall=w, fill=[0, 0], cabs=[c], body=body, loft=600, lofts=[600], tall=True)
    try:
        W.validate(run, {})
        log = W.cabinet(W.Draw(), dict(c), 0, body, 600)
    except W.Bad:
        return False
    if single and any(x[0] in "de" for x in log):      # house rule: no drawers at 600 or less
        return False
    return True


def contents(log):
    n = lambda *ks: sum(1 for x in log if x[0] in ks)
    return dict(trays=n("a"), jewel=n("j"), drawers=n("d"), ext=n("e"), shoes=n("r"), lockers=n("L"), trouser=n("t"),
                hangLong=n("H"), hangShort=n("h"), bays=n("open"))


def tags(c, use):
    t = []
    if c["hangLong"] or c["hangShort"]: t.append("hanging")
    if c["drawers"] or c["ext"]: t.append("drawers")
    if c["trays"] or c["jewel"]: t.append("trays")
    if c["shoes"]: t.append("shoes")
    if c["lockers"]: t.append("locker")
    if c["trouser"]: t.append("trouser")
    if c["bays"] >= 3 or "helves" in use or "pigeon" in use: t.append("shelves")
    return t


mods = []
for k in sorted(M):
    m = M[k]
    log0, _ = drawing(dict(m=str(k), w=900, shutter="PLAIN"), 2100)
    c = contents(log0)
    ok, draw = {}, {}
    for body in BODIES:
        ok[str(body)] = {}
        draw[str(body)] = {}
        for form, w in FORMS:
            single = form == "S"
            if form not in m["doors"]:
                continue
            plain, glass = valid(k, w, body, "PLAIN", single), valid(k, w, body, "EPONA", single)
            if not plain and not glass:
                continue
            ok[str(body)][form] = dict(plain=plain, glass=glass)
            draw[str(body)][form] = drawing(dict(m=str(k), w=w, shutter="PLAIN", **({"doors": 1} if single else {})), body)[1]
    mods.append(dict(code=k, name=f"HW {k:02d}", label=f"EP HW {k:02d}", use=m["use"], doors=m["doors"], page=m["page"], grow=bool(m["grow"]),
                     **c, tags=tags(c, m["use"]), ok=ok, draw=draw))

# corner units
corner = []
lcd = {}
for body in BODIES:
    lcd[str(body)] = {str(w): drawing(dict(m="LC", w=w - 600), body, "R", W.tk(w))[1] for w in (1050, 1100, 1150)}
corner.append(dict(code="LC", name="L corner", label="L CORNER UNIT", use=LC["use"], page=LC["page"], widths=[1050, 1100, 1150], leaf="width - 600",
                   note="One unit shared by the two walls that meet. Each wall gets a door of (width - 600); the corner itself is hanging above and below.",
                   draw=lcd, **contents(drawing(dict(m="LC", w=500), 2100, "R", 25)[0])))
bcd = {}
for body in BODIES:
    bcd[str(body)] = {"BR": drawing(dict(m="BR", w=1150, door=500, shutter="PLAIN"), body)[1], "BL": drawing(dict(m="BL", w=1150, door=500, shutter="PLAIN"), body)[1]}
corner.append(dict(code="BL/BR", name="Blind corner", label="BLIND CORNER", use=BC["use"], page=BC["page"], widths=[1000, 1200], door=[400, 599],
                   note="One wall runs into the corner with a blind panel; the other wall starts 600 in front of it. BL = blind part on the left, BR = on the right.",
                   draw=bcd, **contents(drawing(dict(m="BR", w=1150, door=500, shutter="PLAIN"), 2100)[0])))

out = dict(version=1, source="scripts/modules.py", bodies=list(BODIES), forms={f: w for f, w in FORMS},
           rules=dict(single=[400, 599], singleOpen=[400, 600], double=[800, 900], filler=100, trays=4, lc=[1050, 1100, 1150], blind=[1000, 1200], blindDoor=[400, 599], depth=600),
           modules=mods, corners=corner)
path = os.path.join(SKILL, "mms/library.json")
json.dump(out, open(path, "w"), separators=(",", ":"))
print(f"{path}: {len(mods)} modules + {len(corner)} corner units, {os.path.getsize(path) // 1024} KB")
single_ok = [m["code"] for m in mods if m["ok"]["2100"].get("S", {}).get("plain")]
print("single-door modules at 2100:", single_ok)
print("not valid at 2100 (double, plain):", [m["code"] for m in mods if not m["ok"]["2100"].get("D", {}).get("plain")])
print("not valid at 2743 (double, plain):", [m["code"] for m in mods if not m["ok"]["2743"].get("D", {}).get("plain")])
print("glass not allowed at 2100 (double):", [m["code"] for m in mods if not m["ok"]["2100"].get("D", {}).get("glass")])
print("glass not allowed at 2743 (double):", [m["code"] for m in mods if not m["ok"]["2743"].get("D", {}).get("glass")])
print("trays:", {m["code"]: m["trays"] for m in mods if m["trays"]})
