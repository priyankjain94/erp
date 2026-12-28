#!/usr/bin/env python3
"""Helpers the ERP's design agent calls (Make My Space). All plan coordinates are px on the 130 dpi page image, from the top left.
  prep   <plan file> <outdir>                 -> page-N.png, page-N.pdf, page-N.json (text with boxes, PDFs only); prints JSON summary
  view   <page.png> <x0> <y0> <x1> <y1> <out.png> [maxpx] [step]  -> crop with a labelled grid in plan px
  lines  <page.pdf> <x0> <y0> <x1> <y1>       -> straight vector segments inside the box (PDFs only), JSON
  render <proposal.pdf> <outdir> [dpi]        -> out-N.png for every page"""
import sys, os, json, math
DPI = 130
def prep(src, out):
    import pymupdf as fitz
    from PIL import Image, ImageOps
    os.makedirs(out, exist_ok=True); pages = []
    if src.lower().endswith('.pdf'):
        doc = fitz.open(src)
        for i, pg in enumerate(doc, 1):
            one = fitz.open(); one.insert_pdf(doc, from_page=i - 1, to_page=i - 1); one.save(f'{out}/page-{i}.pdf')
            pix = pg.get_pixmap(dpi=DPI); pix.save(f'{out}/page-{i}.png')
            M = pg.rotation_matrix * fitz.Matrix(DPI / 72, DPI / 72); words = []
            for b in pg.get_text('dict')['blocks']:
                for l in b.get('lines', []):
                    t = ''.join(s['text'] for s in l['spans']).strip()
                    if not t: continue
                    r = fitz.Rect(l['bbox']) * M; words.append([t, round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)])
            json.dump(words, open(f'{out}/page-{i}.json', 'w'))
            pages.append(dict(page=i, w=pix.width, h=pix.height, texts=len(words), vector=True))
            if i >= 12: break
    else:
        im = ImageOps.exif_transpose(Image.open(src)).convert('L')
        if max(im.size) > 4000: im.thumbnail((4000, 4000))
        im.save(f'{out}/page-1.png')
        from reportlab.pdfgen import canvas; from reportlab.lib.utils import ImageReader
        w, h = [q * 72 / DPI for q in im.size]; C = canvas.Canvas(f'{out}/page-1.pdf', pagesize=(w, h)); C.drawImage(ImageReader(im), 0, 0, w, h); C.save()
        json.dump([], open(f'{out}/page-1.json', 'w')); pages.append(dict(page=1, w=im.size[0], h=im.size[1], texts=0, vector=False))
    print(json.dumps(dict(pages=pages)))
def nice(v):
    for s in (10, 20, 25, 50, 100, 200, 250, 500, 1000):
        if v / s <= 14: return s
    return 2000
def view(png, x0, y0, x1, y1, out, maxpx=1400, step=0):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.open(png).convert('RGB'); W, H = im.size
    x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(W, int(math.ceil(x1))), min(H, int(math.ceil(y1)))
    if x1 - x0 < 8 or y1 - y0 < 8: raise SystemExit('box too small or outside the page (page is %dx%d)' % (W, H))
    c = im.crop((x0, y0, x1, y1)); k = min(maxpx / c.width, maxpx / c.height, 8); c = c.resize((max(1, int(c.width * k)), max(1, int(c.height * k))), Image.LANCZOS)
    d = ImageDraw.Draw(c, 'RGBA'); st = int(step) or nice(max(x1 - x0, y1 - y0))
    try: f = ImageFont.truetype(os.path.join(os.path.dirname(__file__), '..', 'assets', 'Inter_500Medium.ttf'), 13)
    except Exception: f = ImageFont.load_default()
    for gx in range((x0 // st + 1) * st, x1, st):
        X = (gx - x0) * k; d.line([(X, 0), (X, c.height)], fill=(230, 40, 40, 110), width=1); d.text((X + 2, 2), str(gx), fill=(200, 0, 0, 255), font=f)
    for gy in range((y0 // st + 1) * st, y1, st):
        Y = (gy - y0) * k; d.line([(0, Y), (c.width, Y)], fill=(40, 90, 230, 110), width=1); d.text((2, Y + 1), str(gy), fill=(0, 50, 200, 255), font=f)
    c.save(out); print(json.dumps(dict(box=[x0, y0, x1, y1], scale=round(k, 3), grid=st, size=list(c.size))))
def lines(pdf, x0, y0, x1, y1):
    import pymupdf as fitz
    pg = fitz.open(pdf)[0]; M = pg.rotation_matrix * fitz.Matrix(DPI / 72, DPI / 72); seg = []
    box = fitz.Rect(x0, y0, x1, y1)
    for dr in pg.get_drawings():
        for it in dr['items']:
            pts = []
            if it[0] == 'l': pts = [(it[1], it[2])]
            elif it[0] == 're': r = it[1]; pts = [(r.tl, r.tr), (r.tr, r.br), (r.br, r.bl), (r.bl, r.tl)]
            elif it[0] == 'qu': q = it[1]; pts = [(q.ul, q.ur), (q.ur, q.lr), (q.lr, q.ll), (q.ll, q.ul)]
            for a, b in pts:
                a = fitz.Point(a) * M; b = fitz.Point(b) * M
                if abs(a.x - b.x) > 1.5 and abs(a.y - b.y) > 1.5: continue      # straight lines only
                L = math.hypot(b.x - a.x, b.y - a.y)
                if L < 15: continue
                if not (box.contains(a) or box.contains(b) or fitz.Rect(min(a.x, b.x), min(a.y, b.y), max(a.x, b.x) + .1, max(a.y, b.y) + .1).intersects(box)): continue
                seg.append([round(a.x, 1), round(a.y, 1), round(b.x, 1), round(b.y, 1)])
    seg = sorted({tuple(s) for s in seg}, key=lambda s: -math.hypot(s[2] - s[0], s[3] - s[1]))[:300]
    print(json.dumps(dict(count=len(seg), segments=seg)))
def sheet(folder, out, width=1560):
    from PIL import Image, ImageDraw, ImageFont
    files = sorted([f for f in os.listdir(folder) if f.startswith('out-') and f.endswith('.png')], key=lambda f: int(f[4:-4]))
    ims = [Image.open(os.path.join(folder, f)).convert('RGB') for f in files]
    n = len(ims); cols = 2 if n <= 4 else 3 if n <= 9 else 4; rows = -(-n // cols)
    cw = width // cols; ch = int(cw * ims[0].height / ims[0].width)
    S = Image.new('RGB', (cw * cols, ch * rows), 'white'); d = ImageDraw.Draw(S)
    try: f = ImageFont.truetype(os.path.join(os.path.dirname(__file__), '..', 'assets', 'Inter_500Medium.ttf'), 22)
    except Exception: f = ImageFont.load_default()
    for i, im in enumerate(ims):
        x, y = (i % cols) * cw, (i // cols) * ch; S.paste(im.resize((cw - 6, ch - 6), Image.LANCZOS), (x + 3, y + 3))
        d.rectangle([x + 3, y + 3, x + 40, y + 32], fill=(244, 0, 9)); d.text((x + 8, y + 5), str(i + 1), fill='white', font=f)
    S.save(out); print(json.dumps(dict(pages=n, size=list(S.size))))
def render(pdf, out, dpi=60):
    import pymupdf as fitz
    os.makedirs(out, exist_ok=True); d = fitz.open(pdf)
    for i, p in enumerate(d, 1): p.get_pixmap(dpi=int(dpi)).save(f'{out}/out-{i}.png')
    print(json.dumps(dict(pages=len(d))))
if __name__ == '__main__':
    a = sys.argv[1:]; cmd = a.pop(0)
    if cmd == 'prep': prep(a[0], a[1])
    elif cmd == 'view': view(a[0], *map(float, a[1:5]), a[5], *(map(float, a[6:8])))
    elif cmd == 'lines': lines(a[0], *map(float, a[1:5]))
    elif cmd == 'render': render(a[0], a[1], *(a[2:3]))
    elif cmd == 'sheet': sheet(a[0], a[1])
    else: raise SystemExit('unknown command ' + cmd)
