/* The cabinet-layout program: designs wardrobes from marked walls by the house rules, with no AI.
   Input: for each room, the walls a person marked on the plan (two ends, typed length, a point inside the room).
   Output: the same job file the wardrobe-proposal skill's scripts draw from. The skill's script still checks every rule. */
export const FINISHES = ['walnut', 'light oak', 'sage green', 'white', 'greige', 'charcoal', 'blue grey', 'terracotta'];
/* ---- catalogue facts used for choosing (the full catalogue is scripts/modules.py) ---- */
// modules that fit a single door (600 or less) and have no drawers
const SINGLE = { balanced: [59, 1, 5, 3, 26, 2, 27, 25], hanging: [3, 59, 2, 5, 1, 26, 27, 25], storage: [59, 1, 26, 5, 27, 3, 25, 2] };
// double-door modules in order of preference
const DOUBLE = {
    balanced: [21, 31, 20, 10, 59, 29, 50, 4, 11, 19, 46, 3, 53, 8, 7, 6, 9, 48, 30, 58, 62, 55, 5, 2, 1],
    hanging: [21, 4, 3, 20, 46, 2, 10, 31, 59, 52, 51, 57, 19, 11, 29, 8, 7, 9, 6, 53, 55, 62, 5, 50, 1],
    storage: [21, 50, 20, 31, 11, 29, 59, 10, 58, 19, 28, 1, 48, 30, 53, 55, 8, 7, 6, 9, 62, 4, 3, 5, 2]
};
const TRAYS = { 19: 1, 20: 1, 21: 1, 53: 1, 55: 1, 56: 1, 57: 1, 58: 2, 59: 2, 62: 2 };
const GLASS_OK = new Set([21, 20, 29, 59, 10, 11, 4, 3, 19, 46, 2, 8, 7, 6, 9, 48, 5]); // hanging and drawers; never lockers or shoes
const USE = { 1: 'all shelves', 2: 'double hanging', 3: 'long hanging + shelf', 4: 'long hanging + drawer', 5: 'hanging + 3 bays', 10: 'hanging + 3 drawers', 11: 'hanging + 4 drawers',
    19: 'hanging + tray + drawer', 20: 'hanging + tray + 2 drawers', 21: 'hanging + tray + 3 drawers', 25: 'shoe tower', 26: 'shelves + shoes', 27: 'shelves + shoes', 28: 'shelves + drawers + shoes', 29: 'hanging + 5 drawers',
    31: 'hanging + drawers + locker', 46: 'double hanging + shelves', 50: 'shelves + 4 drawers', 58: 'shelves + 2 trays', 59: 'hanging + 2 trays', 62: 'shoes + double hanging + 2 trays' };
export const useOf = (m) => USE[m] || 'hanging + storage';
/* ---- heights ---- */
export function heights(ceiling) {
    if (!(ceiling >= 2400 && ceiling <= 4000))
        throw new Error('Ceiling height must be between 2400 and 4000 mm.');
    if (ceiling >= 3043) {
        const loft = Math.min(900, ceiling - 2743);
        return { body: 2743, lofts: [loft], note: ceiling - 2743 > 900 ? `Ceiling ${ceiling}: 2743 wardrobe + 900 loft, ${ceiling - 3643} left open above.` : '' };
    }
    const loft = Math.max(300, Math.min(900, ceiling - 2100));
    return { body: 2100, lofts: [loft], note: ceiling < 2400 + 0 ? '' : '' };
}
/* ---- widths: as many 900s as fit, one or two narrower cabinets, fillers of up to 100 at each closed end ---- */
const ODD = [];
for (let w = 400; w <= 599; w++)
    ODD.push(w);
for (let w = 800; w < 900; w++)
    ODD.push(w);
export function widths(wall, openL, openR) {
    wall = Math.round(wall);
    const maxFill = (openL ? 0 : 100) + (openR ? 0 : 100), ends = (openL ? 0 : 1) + (openR ? 0 : 1);
    const want = ends * 40; // a scribing filler of about 40 at each closed end
    let best = null;
    const kMax = Math.floor(wall / 900);
    for (let k = kMax; k >= Math.max(0, kMax - 2); k--)
        for (const c of [0, 400, 450, 500, 550, 590])
            for (const a of [0, ...ODD]) {
                if (c && !a)
                    continue;
                const rest = wall - 900 * k - a - c;
                if (rest < 0)
                    break;
                for (const b of rest <= maxFill ? [0] : ODD) {
                    if (b > a)
                        break;
                    const fill = rest - b;
                    if (fill < 0)
                        break;
                    if (fill > maxFill)
                        continue;
                    const n = k + (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);
                    if (!n)
                        continue;
                    const score = k * 1000 - n * 300 - Math.abs(fill - want) * 2 - (a % 50 ? 6 : 0) - (b % 50 ? 6 : 0) - (a % 10 ? 30 : 0) - (b % 10 ? 30 : 0) - (a && a < 450 ? 40 : 0) - (b && b < 450 ? 40 : 0) + (a >= 500 && a <= 599 ? 15 : 0);
                    if (!best || score > best.score)
                        best = { cabs: [...Array(k).fill(900), ...(a ? [a] : []), ...(b ? [b] : []), ...(c ? [c] : [])], fill, score };
                }
            }
    if (!best)
        throw new Error(`A wall of ${wall} mm cannot be divided by the rules (cabinets 400 to 599 or 800 to 900 wide, fillers up to 100 at each closed end).${openL || openR ? ' Try it without the open end.' : ''} Check the length.`);
    // order: narrow cabinets go to the ends, 900s in the middle
    const nine = best.cabs.filter(w => w === 900), odd = best.cabs.filter(w => w !== 900);
    const cabs = odd.length >= 2 ? [odd[1], ...nine, ...odd.slice(2), odd[0]] : odd.length === 1 ? [...nine, odd[0]] : nine;
    const fl = openL ? 0 : openR ? best.fill : Math.floor(best.fill / 2);
    return { cabs, fill: [fl, best.fill - fl] };
}
function assign(runs, style, target) {
    const flat = [];
    runs.forEach((r, i) => r.forEach(w => flat.push({ run: i, w })));
    const out = [];
    let nodes = 0;
    const usedRun = runs.map(() => new Set()), usedRoom = new Map();
    const maxLeft = (i) => (flat.length - i) * 2;
    const go = (i, trays) => {
        if (++nodes > 60000)
            return false;
        if (i === flat.length)
            return trays === target;
        if (trays > target || trays + maxLeft(i) < target)
            return false;
        const c = flat[i], list = c.w < 600 ? SINGLE[style] : DOUBLE[style];
        // first the modules not yet used in the room, then those used on another wall
        const order = [...list.filter(m => !usedRoom.get(m)), ...list.filter(m => usedRoom.get(m))];
        const remaining = flat.length - i - 1, need = target - trays;
        for (const m of order) {
            if (usedRun[c.run].has(m))
                continue;
            const t = TRAYS[m] || 0;
            if (t > need)
                continue;
            if (need - t > remaining * 2)
                continue;
            if (need === 0 && t)
                continue;
            usedRun[c.run].add(m);
            usedRoom.set(m, (usedRoom.get(m) || 0) + 1);
            out[i] = m;
            if (go(i + 1, trays + t))
                return true;
            usedRun[c.run].delete(m);
            usedRoom.set(m, usedRoom.get(m) - 1);
        }
        return false;
    };
    if (!go(0, 0))
        return null;
    const res = runs.map(() => []);
    flat.forEach((c, i) => res[c.run].push({ m: out[i], w: c.w }));
    // glass: on up to two hanging/drawer cabinets per wall (the wide ones first), at least one in the room
    let any = false;
    for (const r of res) {
        let n = 0;
        for (const c of [...r].sort((a, b) => b.w - a.w))
            if (n < (r.length >= 4 ? 2 : 1) && GLASS_OK.has(c.m)) {
                c.glass = true;
                n++;
                any = true;
            }
    }
    if (!any) {
        const c = res.flat().find(x => x.m !== 31 && x.m !== 25) || res[0][0];
        c.glass = true;
    }
    return res;
}
/* ---- geometry: marked points → the job's side / at / crop ---- */
function geo(w) {
    const [x1, y1] = w.p1, [x2, y2] = w.p2, [ix, iy] = w.inside;
    const horiz = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
    const px = horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
    if (px < 20)
        throw new Error('The two ends of a wall are too close together. Mark them again.');
    if (horiz) {
        const y = (y1 + y2) / 2, side = iy > y ? 'T' : 'D', xl = Math.min(x1, x2), xr = Math.max(x1, x2);
        const p1Left = (side === 'T') === (x1 <= x2); // facing a top wall, left is plan left; facing a bottom wall, left is plan right
        return { side, at: side === 'T' ? [xl, y] : [xr, y], px, openL: !!(p1Left ? w.open1 : w.open2), openR: !!(p1Left ? w.open2 : w.open1), box: [xl, Math.min(y, iy), xr, Math.max(y, iy)], depth: Math.abs(iy - y), horiz };
    }
    const x = (x1 + x2) / 2, side = ix > x ? 'L' : 'R', yt = Math.min(y1, y2), yb = Math.max(y1, y2);
    const p1Left = (side === 'R') === (y1 <= y2); // facing a right wall, left is plan top; facing a left wall, left is plan bottom
    return { side, at: side === 'R' ? [x, yt] : [x, yb], px, openL: !!(p1Left ? w.open1 : w.open2), openR: !!(p1Left ? w.open2 : w.open1), box: [Math.min(x, ix), yt, Math.max(x, ix), yb], depth: Math.abs(ix - x), horiz };
}
export function designFromMarks(marks, head) {
    if (!marks.rooms?.length)
        throw new Error('Mark at least one wall.');
    const h = heights(Math.round(marks.ceiling));
    const notes = h.note ? [h.note] : [];
    const rooms = [], table = [];
    for (const r of marks.rooms) {
        if (!r.walls?.length)
            throw new Error(`${r.name}: mark at least one wall.`);
        if (r.walls.length > 4)
            throw new Error(`${r.name}: at most 4 walls in one room.`);
        const gs = r.walls.map(geo);
        // one scale per room: the longest marked wall is the most accurate
        const k = gs.reduce((b, g, i) => g.px > gs[b].px ? i : b, 0), mmpp = r.walls[k].length / gs[k].px;
        r.walls.forEach((w, i) => { const byScale = gs[i].px * mmpp; if (Math.abs(byScale - w.length) / w.length > 0.08)
            notes.push(`${r.name}, wall ${'ABCD'[i]}: typed ${w.length} mm but it measures about ${Math.round(byScale / 10) * 10} mm on the plan. Check the length.`); });
        const ws = r.walls.map((w, i) => widths(w.length, gs[i].openL, gs[i].openR));
        let cabs = null, trays = 4;
        for (const t of [4, 3, 2, 1, 0]) {
            cabs = assign(ws.map(x => x.cabs), r.style || 'balanced', t);
            if (cabs) {
                trays = t;
                break;
            }
        }
        if (!cabs)
            throw new Error(`${r.name}: no cabinet combination fits these walls.`);
        if (trays !== 4)
            notes.push(`${r.name}: only ${trays} accessory tray${trays === 1 ? '' : 's'} fit (house rule is 4), because the walls are short.`);
        // the crop: the walls, out to about twice the clicked depth (the click is taken as the middle of the room), with a margin
        const pad = 1200 / mmpp, pg = head.pageSize(r.page);
        let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
        for (const g of gs) {
            const d = Math.max(g.depth * 2, 1500 / mmpp);
            let b = [...g.box];
            if (g.side === 'T')
                b[3] = b[1] + d;
            if (g.side === 'D')
                b[1] = b[3] - d;
            if (g.side === 'L')
                b[2] = b[0] + d;
            if (g.side === 'R')
                b[0] = b[2] - d;
            x0 = Math.min(x0, b[0]);
            y0 = Math.min(y0, b[1]);
            x1 = Math.max(x1, b[2]);
            y1 = Math.max(y1, b[3]);
        }
        for (const m of r.masks || []) {
            x0 = Math.min(x0, m[0]);
            y0 = Math.min(y0, m[1]);
            x1 = Math.max(x1, m[2]);
            y1 = Math.max(y1, m[3]);
        }
        const crop = [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(pg.w, x1 + pad), Math.min(pg.h, y1 + pad)].map(v => Math.round(v));
        const runs = r.walls.map((w, i) => {
            const g = gs[i], name = 'ABCD'[i];
            table.push({ room: r.name, wall: name, length: Math.round(w.length), cabinets: cabs[i].map(c => `HW ${String(c.m).padStart(2, '0')} ${c.w}${c.glass ? ' glass' : ''} (${useOf(c.m)})`).join(', '), fillers: `${ws[i].fill[0]} + ${ws[i].fill[1]}` });
            return { name, wall: Math.round(w.length), fill: ws[i].fill, side: g.side, at: g.at.map(v => Math.round(v * 10) / 10), walls: (g.openL ? '' : 'L') + (g.openR ? '' : 'R'), open_end: g.openL ? 'L' : g.openR ? 'R' : '', cabs: cabs[i] };
        });
        rooms.push({ name: r.name, short: r.name.split(/\s+/)[0].slice(0, 12), page: r.page, mm_per_px: Math.round(mmpp * 1000) / 1000, crop, finish: FINISHES.includes(r.finish) ? r.finish : 'walnut',
            body: h.body, lofts: h.lofts, masks: (r.masks || []).map(m => m.map(v => Math.round(v))), runs, ...(trays !== 4 ? { trays } : {}) });
    }
    const first = head.client.trim().split(/\s+/)[0];
    const job = { project: head.project, client: head.client, greeting: `Dear ${first}`, headline: ['Wardrobes made', 'for the way', 'you live'],
        message: `Here is the design for your ${rooms.length === 1 ? 'wardrobe' : 'wardrobes'}, drawn to your floor plan. We will confirm every size at site before production.`, rooms };
    return { job, walls: table, notes };
}
