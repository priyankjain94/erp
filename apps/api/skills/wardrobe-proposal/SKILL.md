---
name: wardrobe-proposal
description: Use whenever the user sends a floor plan (PDF, photo or scan) and wants wardrobe or walk-in elevations drafted, a client proposal with cover, or board, laminate and cost quantities.
---
# Wardrobe proposal from a floor plan

Input: a floor plan (PDF, or a photo or scan). Output: one A3 PDF (cover, then for each room its plan and its internal and external elevations, plus the island if there is one) and a DXF at 1:1 mm. On request: a material sheet with cost, and cutting layouts.

Setup: `pip install --break-system-packages reportlab ezdxf pymupdf openpyxl pillow`. Poppler (`pdftoppm`, `pdftocairo`) and `g++` must be there. Write job files and results in the working directory, not in the skill folder.

A floor plan with only a client name, or even no message, is enough: start at step 1 and deliver the full proposal without waiting for a longer prompt.

## House rules (the user's own; follow without asking)
- Only catalogue modules (below). Mix internals; do not repeat a module on one wall.
- Straight cabinets 900 mm wherever they fit and never wider. Only L corners (1050, 1100, 1150, 1200) and blind corners (1000 to 1200) may be wider. Take up the rest with one narrower cabinet and with fillers of up to 100 mm at each end.
- All shutters openable, never sliding, each 400 to 599 mm wide.
- Flat laminate or glass only: no carving, grooves or mouldings. At least one glass cabinet in every room; put glass on hanging and drawers, and keep lockers and shoes behind laminate.
- No drawers in cabinets of 600 mm or less: shelves instead.
- 4 accessory trays in each room. Otherwise mostly drawers, with a locker where there is space.
- Heights: 9 ft (2743) wardrobe + 2.5 ft (762) loft when the ceiling is 11 ft 6 in. For another height keep one loft of 300 to 900 on top. For a 9 ft (2700) ceiling use 2100 + 600. Never use a carcass between 2101 and 2349.
- Solid colours only. No line hatching, wood grain or diagonal lines.
- Drawings only: no notes, tables or title block on the sheets. Notes go in the chat reply.
- Every change is a new file (V2, V3). Never overwrite an earlier version.
- Company logo on every page (`assets/ahf_logo.png`, Akshat Home Furnishing) unless the user names another company. Never redraw or recolour a logo.

## Steps
1. Read every page of the plan as an image. List for each wardrobe wall: room, written length, depth, which end is a wall and which is open, corner position, and anything in front of it (dressing table, column, bed, room door swing).
2. Get the scale: `pdftoppm -r 130 -png plan.pdf p`. All pixel values in the job are on this 130 dpi image, from the top left. `mm_per_px` = a written dimension / its length in px. For a PDF, take exact line positions from the vectors with `pymupdf` (apply `page.rotation_matrix`, times 130/72). For a photo, use the photo's own pixels. Use written sizes for wall lengths. If one is missing, scale it and say so in the reply.
3. Ask only for what blocks the work, in one message: client name, ceiling height if it is not on the plan, and finishes if the user cares. If nobody answers, use the client name on the plan, the default heights and finishes below, and say so.
4. Divide each wall by the house rules. Where something stands in front of a wall end, use a blind corner with its door clear of the obstruction, or an open shelf unit. Check that open shutters clear room doors and opposite shutters.
5. Write the job JSON (copy `examples/agrawal.json`) and run `python3 scripts/proposal.py job.json "Name wardrobe proposal V1"`. The tool stops with REJECTED and the reason when a rule is broken: change the design, not the limit. Change `limits` in the job only when the user asks for it.
6. Render the PDF and look at every page: old wardrobes fully masked on the plans, nothing of the room erased, labels clear of each other, handles on the opening side. Then send the PDF and the DXF.
7. Reply briefly: a table of walls with cabinets and fillers, what was changed from the architect's plan, and numbered questions. Always mention sizes scaled from the plan, room doors that clash, and heights above the catalogue limits. Ask for site measurement before cutting.
8. For quantities or cost: `python3 scripts/materials.py job.json "Name materials V1"`, about 8 minutes, so run it in the background or with `NEST_SECONDS=30`. Add `--loft-shutters-only` when there is no cabinet in the loft; the frame for the loft hinges is then not counted, so say so. Put the .xlsx in a Sheet if the session offers one.

## Job file
- Top level: `project` (line on the cover), `client`, optional `company`, `logo` (path), `greeting`, `headline` (list of 3 short lines), `message`, `rates` {`board18`, `board8`} in Rs per sq ft, `limits` {`cabinet`, `filler`, `trays_per_room`}.
- Room: `name`, `short`, `pdf` (path to a PDF page or an image), `mm_per_px`, `crop` [x0,y0,x1,y1] around the room, `finish`, `body`, `lofts` [one height], `masks` (boxes to white out: old wardrobes, their dimensions and labels), `redraw` (lines [x0,y0,x1,y1] to put back where a mask had to cross them), `runs`, optional `trays`, optional `island`. A multi-page plan: save the page as its own PDF first (`pdfseparate`).
- Run (one wall): `name` A or B, `wall` length, `fill` [left, right], `side` where the wall is on the plan (T top, D bottom, L left, R right), `at` [x,y] px of the back wall at the end that is on the LEFT when you face the wall, `walls` (L, R or LR: ends that meet a side wall), `open_end` (L or R: exposed end that needs a finished panel), `cabs` from left to right as you face it.
- Facing a wall: T, left end is plan left. R, left end is plan top. D, left end is plan right. L, left end is plan bottom.
- Cabinet: `m` module number, "LC" L corner, "BL" or "BR" blind on the left or right; `w`; `glass`, `open` (no shutter), `door` for blind corners, `hinge` L or R for a single door.
- L wardrobe: `corner` R or L on both runs, for the end where the corner is; put `LC` at that end of both. Run A must be the one named "A".
- Finishes: walnut, light oak, sage green, white, greige, charcoal, blue grey, terracotta, or {"name","base","draw"} with hex colours. Default: walnut for the master, light oak for parents, sage green for children, greige or white for guests.
- Island (optional, one per job): 2400 x 990, 900 high, with a 550 seat on the right. `right_px`, `bottom_px`, `masks`, `clear` {up, down, left, right} in mm. Keep 900 clear all round, better 1000. For another size edit `scripts/island.py` in a copy.

## Modules (EP HW)
S = single 400 to 600, D = double 800 to 1200. The full list with internals is in `scripts/modules.py`.
- Trays: 19, 20, 21, 53, 54, 55, 56, 57 have 1; 58, 59, 62 have 2.
- Drawers with hanging: 10, 11 (3 or 4), 21 (tray + 3), 20 (tray + 2), 29 (2 half + 3), 48. Shelves + 4 drawers: 50.
- Locker: 31. Long hanging: 3 (shelf), 4 (drawer), 43, 44. Double hanging: 2, 46, 51, 52, 57, 62.
- For 600 or less without drawers: 1 all shelves, 2, 3, 5 hanging + 3 bays, 26 and 27 shelves + shoes, 25 shoes, 59 trays + bays.
- Shoes: 25 to 28, 60 to 62. Good glass choices: 21, 20, 29, 59.

## Catalogue limits to mention when exceeded
Carcass 2100 to 2400 in one piece, total 3000, shutters 1500 to 2700 high (glass from 2000), so loft shutters always need production approval. A standard board and laminate sheet is 2440 long: taller sides and shutters need longer sheets or a joint at 2100.

## Cover
A client whose name starts with N gets the letter N built from two shutters and a sweep of silk. Every other name gets a large view of the first wall. If the user wants a monogram for another letter, draw it in a copy of `scripts/cover.py` in the same flat style. Keep the message short, warm and true: address the client by first name and do not invent facts about the family.
