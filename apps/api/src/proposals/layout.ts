/* The cabinet-layout program: designs wardrobes from marked walls by the house rules, with no AI.
   Input: for each room, the walls a person marked on the plan (two ends, typed length, a point inside the room),
          and, if they want, the cabinets they picked by code for a wall.
   It finds where two marked walls meet, puts an L corner unit or a blind corner there, divides what is left of each wall,
   and picks the internals from the wardrobe library (mms/library.json, built from the skill's own catalogue).
   Output: the same job file the wardrobe-proposal skill's scripts draw from. The skill's script still checks every rule. */
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_DIR } from './engine.js';

export type Style = 'balanced' | 'hanging' | 'storage';
export type Side = 'L' | 'R';
export type CabCode = number | 'LC' | 'BL' | 'BR';
export interface Cab { m: CabCode; w: number; glass?: boolean; open?: boolean; hinge?: Side; door?: number; corner?: Side; lead?: boolean; pair?: number }
export interface MarkWall { p1: [number, number]; p2: [number, number]; inside: [number, number]; length: number; open1?: boolean; open2?: boolean; cabs?: Cab[]; fill?: [number, number] }
/** what to put where two marked walls meet: one shared L corner unit, or a blind corner on one wall (the other wall then starts 600 in front of it) */
export interface MarkCorner { walls: [number, number]; type: 'L' | 'blind'; blind?: number; w?: number; door?: number }
export interface MarkRoom { name: string; page: number; finish: string; style: Style; walls: MarkWall[]; masks?: [number, number, number, number][]; corners?: MarkCorner[]; trays?: number }
/** body = the wardrobe height chosen by hand (2100, 2400 or 2743); without it the height follows the ceiling */
export interface Marks { ceiling: number; body?: number; rooms: MarkRoom[] }
export const FINISHES = ['walnut', 'light oak', 'sage green', 'white', 'greige', 'charcoal', 'blue grey', 'terracotta'] as const;

/* ---- the wardrobe library: every internal module by code, with where it may be used ---- */
export interface LibModule { code: number; name: string; label: string; use: string; doors: string; page: number; trays: number; drawers: number; ext: number; tags: string[];
  ok: Record<string, Record<string, { plain: boolean; glass: boolean }>> }
export interface Library { version: number; bodies: number[]; rules: Record<string, any>; modules: (LibModule & Record<string, any>)[]; corners: Record<string, any>[] }
let LIB: Library | null = null; const BY = new Map<number, LibModule>();
export function library(): Library {
  if (!LIB) { LIB = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, 'mms/library.json'), 'utf8')) as Library; for (const m of LIB.modules) BY.set(m.code, m); }
  return LIB;
}
const mod = (m: number) => { library(); return BY.get(m); };
const isCorner = (m: CabCode) => m === 'LC' || m === 'BL' || m === 'BR';
/** may module m be used with this body height, as a single or double door, plain or glass? (worked out by the skill's own validation) */
const fits = (m: number, body: number, single: boolean, glass = false) => { const o = mod(m)?.ok?.[String(body)]?.[single ? 'S' : 'D']; return !!o && (glass ? o.glass : o.plain); };
const traysOf = (m: CabCode) => typeof m === 'number' ? (mod(m)?.trays || 0) : 0;
export const useOf = (m: CabCode) => m === 'LC' ? 'L corner unit' : m === 'BL' || m === 'BR' ? 'blind corner' : (mod(m)?.use || 'hanging + storage').toLowerCase();
const codeOf = (c: Cab) => c.m === 'LC' ? `L corner ${c.w}` : c.m === 'BL' || c.m === 'BR' ? `Blind corner ${c.w} (door ${c.door})` : `HW ${String(c.m).padStart(2, '0')} ${c.w}${c.glass ? ' glass' : ''}${c.open ? ' open' : ''}`;

/* ---- what the automatic designer prefers (the hand-picking screen offers the whole library) ---- */
// modules for a single door (599 or less; never drawers), in order of preference
const SINGLE: Record<Style, number[]> = { balanced: [59, 1, 5, 3, 26, 2, 27, 25], hanging: [3, 59, 2, 5, 1, 26, 27, 25], storage: [59, 1, 26, 5, 27, 3, 25, 2] };
// double-door modules in order of preference
const DOUBLE: Record<Style, number[]> = {
  balanced: [21, 31, 20, 10, 59, 29, 50, 4, 11, 19, 46, 3, 53, 8, 7, 6, 9, 48, 30, 58, 62, 55, 5, 2, 1],
  hanging: [21, 4, 3, 20, 46, 2, 10, 31, 59, 52, 51, 57, 19, 11, 29, 8, 7, 9, 6, 53, 55, 62, 5, 50, 1],
  storage: [21, 50, 20, 31, 11, 29, 59, 10, 58, 19, 28, 1, 48, 30, 53, 55, 8, 7, 6, 9, 62, 4, 3, 5, 2]
};
const GLASS_OK = new Set([21, 20, 29, 59, 10, 11, 4, 3, 19, 46, 2, 8, 7, 6, 9, 48, 5]);   // hanging and drawers; never lockers or shoes
const LC_W = [1100, 1050, 1150];                                                           // L corner unit: a door of (width - 600) on each wall
// blind corner [width, door]: the blind part (width - door) is 600 to 700, so it covers the other wall's 600 depth and leaves a strip to clear the handles
const BLIND: [number, number][] = [[1150, 500], [1100, 450], [1200, 550], [1100, 500], [1150, 550], [1050, 450], [1200, 500], [1050, 400], [1000, 400]];
const DEPTH = 600, TRAYS = 4, FALLBACK = 100000;   // FALLBACK: the cost that keeps a blind corner behind every L corner when nobody chose

/* ---- heights ---- */
export const BODIES = [2100, 2400, 2743];
export function heights(ceiling: number, body?: number): { body: number; lofts: number[]; note: string } {
  if (!(ceiling >= 2400 && ceiling <= 4000)) throw new Error('Ceiling height must be between 2400 and 4000 mm.');
  if (body) {   // chosen by hand: one loft of 300 to 900 on top
    if (!BODIES.includes(body)) throw new Error('The wardrobe height can be 2100, 2400 or 2743 mm.');
    const loft = ceiling - body;
    if (loft < 300) throw new Error(`A ${body} mm wardrobe needs a ceiling of at least ${body + 300} mm, because the loft on top is 300 to 900 mm.`);
    return { body, lofts: [Math.min(900, loft)], note: loft > 900 ? `Ceiling ${ceiling}: ${body} wardrobe + 900 loft, ${loft - 900} left open above.` : '' };
  }
  if (ceiling >= 3043) { const loft = Math.min(900, ceiling - 2743); return { body: 2743, lofts: [loft], note: ceiling - 2743 > 900 ? `Ceiling ${ceiling}: 2743 wardrobe + 900 loft, ${ceiling - 3643} left open above.` : '' }; }
  const loft = Math.max(300, Math.min(900, ceiling - 2100));
  return { body: 2100, lofts: [loft], note: '' };
}

/* ---- widths: as many 900s as fit, one or two narrower cabinets, fillers of up to 100 at each end that can take one ---- */
const ODD: number[] = []; for (let w = 400; w <= 599; w++) ODD.push(w); for (let w = 800; w < 900; w++) ODD.push(w);
interface Fit { cabs: number[]; fill: number; score: number }
const memo = new Map<string, Fit | null>();
/** divide `rest` mm into cabinets + up to 100 of filler at each of `ends` ends. none = the wall may hold no ordinary cabinet (a corner unit fills it). */
function fit(rest: number, ends: number, none = false): Fit | null {
  rest = Math.round(rest); const key = `${rest}|${ends}|${none ? 1 : 0}`;
  if (memo.has(key)) return memo.get(key)!;
  if (memo.size > 4000) memo.clear();
  const maxFill = ends * 100, want = ends * 40;   // a scribing filler of about 40 at each closed end
  let best: Fit | null = null;
  if (rest >= 0) {
    if (none && rest <= maxFill) best = { cabs: [], fill: rest, score: -400 - Math.abs(rest - want) * 2 };
    const kMax = Math.floor(rest / 900);
    for (let k = kMax; k >= Math.max(0, kMax - 2); k--) for (const c of [0, 400, 450, 500, 550, 590]) for (const a of [0, ...ODD]) {
      if (c && !a) continue;
      const left = rest - 900 * k - a - c; if (left < 0) break;
      for (const b of left <= maxFill ? [0] : ODD) {
        if (b > a) break;
        const fill = left - b; if (fill < 0) break; if (fill > maxFill) continue;
        const n = k + (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0); if (!n) continue;
        const score = k * 1000 - n * 300 - Math.abs(fill - want) * 2 - (a % 50 ? 6 : 0) - (b % 50 ? 6 : 0) - (a % 10 ? 30 : 0) - (b % 10 ? 30 : 0) - (a && a < 450 ? 40 : 0) - (b && b < 450 ? 40 : 0) + (a >= 500 && a <= 599 ? 15 : 0);
        if (!best || score > best.score) best = { cabs: [...Array(k).fill(900), ...(a ? [a] : []), ...(b ? [b] : []), ...(c ? [c] : [])], fill, score };
      }
    }
  }
  memo.set(key, best); return best;
}
const cannot = (wall: number, hint = '') => `A wall of ${wall} mm cannot be divided by the rules (cabinets 400 to 599 or 800 to 900 wide, fillers up to 100 at each closed end).${hint} Check the length.`;
/** a straight wall with no corner: cabinet widths and the two fillers */
export function widths(wall: number, openL: boolean, openR: boolean): { cabs: number[]; fill: [number, number] } {
  const ends = (openL ? 0 : 1) + (openR ? 0 : 1), f = fit(wall, ends);
  if (!f) throw new Error(cannot(Math.round(wall), openL || openR ? ' Try it without the open end.' : ''));
  return { cabs: order(f.cabs, false, false), fill: split(f.fill, !openL, !openR) };
}
/** narrow cabinets go to the ends away from a corner, 900s sit next to the corner unit */
function order(ws: number[], cornerL: boolean, cornerR: boolean): number[] {
  const nine = ws.filter(w => w === 900), odd = ws.filter(w => w !== 900);
  if (cornerL && cornerR) { const h = Math.ceil(nine.length / 2); return [...nine.slice(0, h), ...odd, ...nine.slice(h)]; }
  if (cornerL) return [...nine, ...odd];
  if (cornerR) return [...odd, ...nine];
  return odd.length >= 2 ? [odd[1], ...nine, ...odd.slice(2), odd[0]] : odd.length === 1 ? [...nine, odd[0]] : nine;
}
const split = (fill: number, canL: boolean, canR: boolean): [number, number] => { const l = !canL ? 0 : !canR ? fill : Math.floor(fill / 2); return [l, fill - l]; };

/* ---- modules: mixed internals, none repeated on a wall, the room's tray count exact ---- */
interface Slot { run: number; w: number; fixed?: Cab }
function assign(slots: Slot[], style: Style, target: number, body: number): number[] | null {
  const runs = Math.max(0, ...slots.map(s => s.run)) + 1;
  const usedRun = Array.from({ length: runs }, () => new Set<number>()), usedRoom = new Map<number, number>();
  let base = 0;
  for (const s of slots) if (s.fixed && typeof s.fixed.m === 'number') { base += traysOf(s.fixed.m); usedRun[s.run].add(s.fixed.m); usedRoom.set(s.fixed.m, (usedRoom.get(s.fixed.m) || 0) + 1); }
  const free = slots.filter(s => !s.fixed), out: number[] = []; let nodes = 0;
  if (base > target) return null;
  const go = (i: number, trays: number): boolean => {
    if (++nodes > 60000) return false;
    if (i === free.length) return trays === target;
    const remaining = free.length - i - 1, need = target - trays;
    if (need < 0 || need > (remaining + 1) * 2) return false;
    const c = free[i], single = c.w < 600, list = (single ? SINGLE[style] : DOUBLE[style]).filter(m => fits(m, body, single));
    // first the modules not yet used in the room, then those used on another wall
    const ord = [...list.filter(m => !usedRoom.get(m)), ...list.filter(m => usedRoom.get(m))];
    for (const m of ord) {
      if (usedRun[c.run].has(m)) continue;
      const t = traysOf(m); if (t > need) continue;
      if (need - t > remaining * 2) continue;
      usedRun[c.run].add(m); usedRoom.set(m, (usedRoom.get(m) || 0) + 1); out[i] = m;
      if (go(i + 1, trays + t)) return true;
      usedRun[c.run].delete(m); usedRoom.set(m, usedRoom.get(m)! - 1);
    }
    return false;
  };
  return go(0, base) ? out : null;
}

/* ---- geometry: marked points → the wall's line, its two ends and the room side ---- */
interface Geo { horiz: boolean; side: 'T' | 'D' | 'L' | 'R'; c: number; lo: number; hi: number; px: number; inn: number; leftIsLo: boolean; p1Left: boolean; openL: boolean; openR: boolean; box: number[]; depth: number }
function geo(w: MarkWall): Geo {
  const [x1, y1] = w.p1, [x2, y2] = w.p2, [ix, iy] = w.inside;
  const horiz = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
  const px = horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
  if (px < 20) throw new Error('The two ends of a wall are too close together. Mark them again.');
  if (horiz) {
    const y = (y1 + y2) / 2, side = iy > y ? 'T' : 'D', xl = Math.min(x1, x2), xr = Math.max(x1, x2);
    const p1Left = (side === 'T') === (x1 <= x2);   // facing a top wall, left is plan left; facing a bottom wall, left is plan right
    return { horiz, side, c: y, lo: xl, hi: xr, px, inn: iy > y ? 1 : -1, leftIsLo: side === 'T', p1Left, openL: !!(p1Left ? w.open1 : w.open2), openR: !!(p1Left ? w.open2 : w.open1), box: [xl, Math.min(y, iy), xr, Math.max(y, iy)], depth: Math.abs(iy - y) };
  }
  const x = (x1 + x2) / 2, side = ix > x ? 'L' : 'R', yt = Math.min(y1, y2), yb = Math.max(y1, y2);
  const p1Left = (side === 'R') === (y1 <= y2);     // facing a right wall, left is plan top; facing a left wall, left is plan bottom
  return { horiz, side, c: x, lo: yt, hi: yb, px, inn: ix > x ? 1 : -1, leftIsLo: side === 'R', p1Left, openL: !!(p1Left ? w.open1 : w.open2), openR: !!(p1Left ? w.open2 : w.open1), box: [Math.min(x, ix), yt, Math.max(x, ix), yb], depth: Math.abs(ix - x) };
}
/** where two marked walls meet in an inside corner: [wall i, wall j, the end of i, the end of j] (ends as seen facing each wall) */
export function findCorners(gs: Geo[], mmpp: number): { i: number; j: number; ei: Side; ej: Side }[] {
  const out: { i: number; j: number; ei: Side; ej: Side }[] = [], taken = new Set<string>();
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i], b = gs[j]; if (a.horiz === b.horiz) continue;
    const dA = [Math.abs(a.lo - b.c), Math.abs(a.hi - b.c)], dB = [Math.abs(b.lo - a.c), Math.abs(b.hi - a.c)];
    const tol = Math.min(500 / mmpp, 0.3 * Math.min(a.px, b.px));
    if (Math.min(...dA) > tol || Math.min(...dB) > tol) continue;
    // an inside corner: each wall lies on the room side of the other
    if (Math.sign((a.lo + a.hi) / 2 - b.c) !== b.inn || Math.sign((b.lo + b.hi) / 2 - a.c) !== a.inn) continue;
    const ei: Side = (dA[0] <= dA[1]) === a.leftIsLo ? 'L' : 'R', ej: Side = (dB[0] <= dB[1]) === b.leftIsLo ? 'L' : 'R';
    if (taken.has(i + ei) || taken.has(j + ej)) continue;
    taken.add(i + ei); taken.add(j + ej); out.push({ i, j, ei, ej });
  }
  return out;
}

/* ---- one room ---- */
type End = 'wall' | 'open' | 'LC' | 'blind' | 'butt';
const canFill = (e: End) => e === 'wall' || e === 'butt';
interface Opt { type: 'L' | 'blind'; blind?: number; w: number; door?: number; cost: number }
/** ends = what stands at the left and right end (facing the wall). p1 = which of those two is the first point the person clicked (0 or 1).
    foot = where the run stands on the plan page, in page px: [x0, y0, x1, y1], 600 deep on the room side. rev = its left end is the high-coordinate end. */
export interface LayoutWall { name: string; length: number; run: number; ends: [End, End]; p1: 0 | 1; fill: [number, number]; cabs: Cab[]; manual: boolean; error?: string; foot: number[]; horiz: boolean; rev: boolean }
export interface LayoutCorner { walls: [number, number]; ends: [Side, Side]; type: 'L' | 'blind'; blind?: number; w: number; door?: number; chosen: boolean }
export interface LayoutRoom { name: string; body: number; loft: number; trays: number; traysWanted: number; glass: number; walls: LayoutWall[]; corners: LayoutCorner[]; problems: string[] }
export interface Designed { job: any; walls: { room: string; wall: string; length: number; cabinets: string; fillers: string }[]; notes: string[]; problems: string[]; layout: LayoutRoom[] }

/** the rules for one hand-picked wall, in words a person can act on. Returns the cleaned cabinets, or throws. */
function checkManual(name: string, w: MarkWall, runLen: number, ends: [End, End], body: number): { cabs: Cab[]; fill: [number, number] } {
  const cabs: Cab[] = [], n = w.cabs!.length;
  w.cabs!.forEach((c, k) => {
    const at = `${name}, cabinet ${k + 1}`, W = Math.round(Number(c.w));
    if (c.m === 'LC' || c.m === 'BL' || c.m === 'BR') {
      const end: Side | null = k === 0 && (c.m === 'LC' ? ends[0] === 'LC' : c.m === 'BL') ? 'L' : k === n - 1 && (c.m === 'LC' ? ends[1] === 'LC' : c.m === 'BR') ? 'R' : null;
      if (!end) throw new Error(c.m === 'LC' ? `${at}: an L corner unit can only stand at the end where two marked walls meet.` : `${at}: a blind corner stands at an end of the wall (BL at the left end, BR at the right end).`);
      if (c.m === 'LC') { if (!LC_W.includes(W)) throw new Error(`${at}: an L corner unit is 1050, 1100 or 1150 wide.`); cabs.push({ m: 'LC', w: W }); return; }
      if (ends[end === 'L' ? 0 : 1] === 'open' || ends[end === 'L' ? 0 : 1] === 'butt') throw new Error(`${at}: a blind corner needs a wall at that end.`);
      const door = Math.round(Number(c.door || 0));
      if (!(W >= 1000 && W <= 1200)) throw new Error(`${at}: a blind corner is 1000 to 1200 wide.`);
      if (!(door >= 400 && door <= 599)) throw new Error(`${at}: the blind corner's door must be 400 to 599 wide.`);
      if (ends[end === 'L' ? 0 : 1] === 'blind' && W - door < DEPTH) throw new Error(`${at}: the blind part is ${W - door} mm; it must be at least 600 to cover the other wall's cabinets.`);
      cabs.push({ m: c.m, w: W, door }); return;
    }
    const m = Number(c.m), lib = mod(m);
    if (!lib) throw new Error(`${at}: there is no module HW ${c.m} in the library.`);
    const open = !!c.open, single = W <= 600;
    if (!(W >= 400 && W <= 900) || (W > (open ? 600 : 599) && W < 800)) throw new Error(`${at}: ${W} mm is not a cabinet width. Use 400 to 599 (one door) or 800 to 900 (two doors).`);
    if (!fits(m, body, single)) throw new Error(single ? `${at}: ${lib.name} cannot be a one-door cabinet${lib.drawers || lib.ext ? ' (no drawers at 600 or less)' : ''}. Pick a one-door module or make it 800 to 900 wide.` : `${at}: ${lib.name} does not fit a ${body} mm high wardrobe.`);
    if (c.glass && !open && !fits(m, body, single, true)) throw new Error(`${at}: ${lib.name} cannot have a glass shutter at this height.`);
    cabs.push({ m, w: W, ...(c.glass && !open ? { glass: true } : {}), ...(open ? { open: true } : {}), ...(single && !open && (c.hinge === 'L' || c.hinge === 'R') ? { hinge: c.hinge } : {}) });
  });
  for (const [e, side] of [[0, 'L'], [1, 'R']] as const) {
    const first = cabs[e === 0 ? 0 : cabs.length - 1];
    if (ends[e] === 'LC' && first?.m !== 'LC') throw new Error(`${name}: the ${side === 'L' ? 'left' : 'right'} end meets another wall with an L corner unit; the corner unit is missing there.`);
    if (ends[e] === 'blind' && first?.m !== (side === 'L' ? 'BL' : 'BR')) throw new Error(`${name}: the ${side === 'L' ? 'left' : 'right'} end needs the blind corner unit.`);
  }
  if (!cabs.length) throw new Error(`${name}: add at least one cabinet.`);
  const sum = cabs.reduce((s, c) => s + c.w, 0), canL = canFill(ends[0]), canR = canFill(ends[1]), room = (canL ? 100 : 0) + (canR ? 100 : 0);
  let fill: [number, number];
  if (w.fill) {
    fill = [Math.round(w.fill[0]), Math.round(w.fill[1])];
    if ((!canL && fill[0]) || (!canR && fill[1])) throw new Error(`${name}: there is no filler at an open end or next to a corner unit.`);
    if (fill[0] > 100 || fill[1] > 100 || fill[0] < 0 || fill[1] < 0) throw new Error(`${name}: a filler can be at most 100 mm.`);
    if (sum + fill[0] + fill[1] !== runLen) throw new Error(`${name}: cabinets and fillers add to ${sum + fill[0] + fill[1]} mm, the wall is ${runLen} mm.`);
  } else {
    const left = runLen - sum;
    if (left < 0) throw new Error(`${name}: the cabinets add to ${sum} mm, ${-left} mm more than the wall (${runLen} mm).`);
    if (left > room) throw new Error(`${name}: the cabinets add to ${sum} mm, ${left} mm short of the wall (${runLen} mm). ${room ? `Fillers can take up to ${room} mm.` : 'There is no filler at these ends.'}`);
    fill = split(left, canL, canR);
  }
  return { cabs, fill };
}

export function designFromMarks(marks: Marks, head: { client: string; project: string; pageSize: (page: number) => { w: number; h: number } }, opt: { preview?: boolean } = {}): Designed {
  if (!marks.rooms?.length) throw new Error('Mark at least one wall.');
  library();
  const h = heights(Math.round(marks.ceiling), marks.body ? Math.round(marks.body) : undefined); const notes: string[] = h.note ? [h.note] : [];
  const rooms: any[] = [], table: Designed['walls'] = [], layout: LayoutRoom[] = [], problems: string[] = [];
  for (const r of marks.rooms) {
    if (!r.walls?.length) throw new Error(`${r.name}: mark at least one wall.`);
    if (r.walls.length > 4) throw new Error(`${r.name}: at most 4 walls in one room.`);
    const N = r.walls.length, L = (i: number) => 'ABCD'[i], nm = (i: number) => `${r.name}, wall ${L(i)}`, body = h.body, prob: string[] = [];
    const gs = r.walls.map(geo);
    // one scale per room: the longest marked wall is the most accurate
    const k = gs.reduce((b, g, i) => g.px > gs[b].px ? i : b, 0), mmpp = r.walls[k].length / gs[k].px;
    r.walls.forEach((w, i) => { const byScale = gs[i].px * mmpp; if (Math.abs(byScale - w.length) / w.length > 0.08) notes.push(`${nm(i)}: typed ${w.length} mm but it measures about ${Math.round(byScale / 10) * 10} mm on the plan. Check the length.`); });
    const len = r.walls.map(w => Math.round(w.length)), man = r.walls.map(w => w.cabs?.length ? w.cabs : null);

    /* corners: what the walls' ends are */
    const found = findCorners(gs, mmpp);
    // the hand-picked cabinet standing at that end of a wall (a blind unit belongs to its own end only; so does a corner unit that says which end it is)
    const endCab = (i: number, e: Side): Cab | null => { const cs = man[i]; if (!cs) return null; const c = cs[e === 'L' ? 0 : cs.length - 1];
      return (c.m === 'BL' && e !== 'L') || (c.m === 'BR' && e !== 'R') || (c.m === 'LC' && c.corner && c.corner !== e) ? { m: 0, w: 0 } : c; };
    const opts: Opt[][] = found.map(c => {
      const pick = (r.corners || []).find(x => (x.walls[0] === c.i && x.walls[1] === c.j) || (x.walls[0] === c.j && x.walls[1] === c.i));
      const ci = endCab(c.i, c.ei), cj = endCab(c.j, c.ej);
      const lc = [ci, cj].find(x => x?.m === 'LC'), bi = ci && (ci.m === 'BL' || ci.m === 'BR') ? ci : null, bj = cj && (cj.m === 'BL' || cj.m === 'BR') ? cj : null;
      const Lo = (w?: number): Opt[] => (LC_W.includes(w!) ? [w!] : LC_W).map((x, n) => ({ type: 'L', w: x, cost: n }));
      const Bo = (blind: number, w?: number, door?: number, cost = 0): Opt[] => {
        const exact = !!w && !!door && w >= 1000 && w <= 1200 && door >= 400 && door <= 599 && w - door >= DEPTH, some = BLIND.filter(x => (!w || x[0] === w) && (!door || x[1] === door));
        return (exact ? [[w!, door!] as [number, number]] : some.length ? some : BLIND).map((x, n) => ({ type: 'blind', blind, w: x[0], door: x[1], cost: cost + n }));
      };
      // hand-picked cabinets at the corner decide it
      if (lc) {
        if ((ci && ci.m !== 'LC') || (cj && cj.m !== 'LC') || (ci && cj && Number(ci.w) !== Number(cj.w))) prob.push(`${r.name}: walls ${L(c.i)} and ${L(c.j)} share one L corner unit; put the same unit (same width) at the corner end of both.`);
        return [{ type: 'L', w: Math.round(Number(lc.w)), cost: 0 }];
      }
      if (bi && bj) { prob.push(`${r.name}: only one of walls ${L(c.i)} and ${L(c.j)} can have the blind corner; the other one starts in front of it.`); return Bo(c.i, Math.round(Number(bi.w)), Math.round(Number(bi.door))); }
      if (bi) return Bo(c.i, Math.round(Number(bi.w)), Math.round(Number(bi.door)));
      if (bj) return Bo(c.j, Math.round(Number(bj.w)), Math.round(Number(bj.door)));
      if (ci && cj) { prob.push(`${r.name}: walls ${L(c.i)} and ${L(c.j)} meet in a corner. One of them needs a corner unit at that end (L corner on both, or a blind corner on one).`); return Lo(); }
      if (ci) return Bo(c.j, pick?.type === 'blind' ? pick.w : undefined, pick?.type === 'blind' ? pick.door : undefined);   // wall i was filled by hand with ordinary cabinets: the other wall takes the blind unit
      if (cj) return Bo(c.i, pick?.type === 'blind' ? pick.w : undefined, pick?.type === 'blind' ? pick.door : undefined);
      if (pick?.type === 'L') return Lo(pick.w);
      if (pick?.type === 'blind') return Bo(pick.blind === c.j ? c.j : c.i, pick.w, pick.door);
      // nothing chosen: an L corner unit if the walls allow it, else a blind corner on the longer wall
      const [first, second] = len[c.i] >= len[c.j] ? [c.i, c.j] : [c.j, c.i];
      return [...Lo(), ...Bo(first, undefined, undefined, FALLBACK), ...Bo(second, undefined, undefined, FALLBACK + 200)];
    });
    const endsOf = (combo: Opt[]) => {
      const ends: [End, End][] = gs.map(g => [g.openL ? 'open' : 'wall', g.openR ? 'open' : 'wall']);
      const res: (number | undefined)[][] = gs.map(() => [undefined, undefined]);   // the corner unit's width at each end
      found.forEach((c, n) => { const o = combo[n];
        for (const [i, e] of [[c.i, c.ei], [c.j, c.ej]] as [number, Side][]) { const x = e === 'L' ? 0 : 1;
          if (o.type === 'L') { ends[i][x] = 'LC'; res[i][x] = o.w; } else if (o.blind === i) { ends[i][x] = 'blind'; res[i][x] = o.w; } else ends[i][x] = 'butt'; } });
      return { ends, res };
    };
    const runLen = (i: number, ends: [End, End][]) => len[i] - DEPTH * ends[i].filter(e => e === 'butt').length;
    const solve = (i: number, ends: [End, End][], res: (number | undefined)[][]) => fit(runLen(i, ends) - (res[i][0] || 0) - (res[i][1] || 0), ends[i].filter(canFill).length, !!(res[i][0] || res[i][1]));
    // every combination of corner choices; the best total wins
    const win: { combo: Opt[] | null; score: number } = { combo: null, score: -Infinity }, combo: Opt[] = [];
    const walk = (n: number) => {
      if (n === found.length) {
        const { ends, res } = endsOf(combo); let score = -combo.reduce((s, o) => s + o.cost, 0) - 400 * Math.max(0, new Set(combo.filter(o => o.type === 'L').map(o => o.w)).size - 1);   // one size of corner unit in a room, unless another size saves a cabinet
        for (let i = 0; i < N; i++) { if (man[i]) continue; const f = solve(i, ends, res); if (!f) return; score += f.score; }
        if (score > win.score) { win.combo = [...combo]; win.score = score; }
        return;
      }
      for (const o of opts[n]) { combo[n] = o; walk(n + 1); }
    };
    walk(0);
    const chosen: Opt[] = win.combo || opts.map(o => o[0]);
    const { ends, res } = endsOf(chosen);

    /* each wall: cabinets and fillers */
    const wallCabs: (Cab[] | null)[] = [], fills: [number, number][] = [], errs: (string | undefined)[] = [];
    for (let i = 0; i < N; i++) {
      const run = runLen(i, ends), cornerAt = (x: 0 | 1): Cab | null => ends[i][x] === 'LC' ? { m: 'LC', w: res[i][x]! } : ends[i][x] === 'blind' ? { m: x === 0 ? 'BL' : 'BR', w: res[i][x]!, door: chosen[found.findIndex(c => (c.i === i && (c.ei === 'L' ? 0 : 1) === x) || (c.j === i && (c.ej === 'L' ? 0 : 1) === x))].door } : null;
      if (man[i]) {
        try { const m = checkManual(nm(i), r.walls[i], run, ends[i], body); wallCabs.push(m.cabs); fills.push(m.fill); errs.push(undefined); }
        catch (e: any) { wallCabs.push(null); fills.push([0, 0]); errs.push(e.message); prob.push(e.message); }
        continue;
      }
      const f = run >= 0 ? solve(i, ends, res) : null;
      if (!f) {
        const hint = ends[i].includes('LC') || ends[i].includes('blind') ? ' Try the other kind of corner here, or leave this short wall out.' : ends[i].includes('butt') ? ` It starts 600 mm in front of the other wall's blind corner, so ${run} mm is left for cabinets.` : gs[i].openL || gs[i].openR ? ' Try it without the open end.' : '';
        const msg = `${nm(i)}: ${cannot(len[i], hint).replace('A wall', 'a wall')}`;
        wallCabs.push(null); fills.push([0, 0]); errs.push(msg); prob.push(msg); continue;
      }
      const inner: Cab[] = order(f.cabs, !!res[i][0], !!res[i][1]).map(w => ({ m: 0, w }));
      wallCabs.push([...(cornerAt(0) ? [cornerAt(0)!] : []), ...inner, ...(cornerAt(1) ? [cornerAt(1)!] : [])]);
      fills.push(split(f.fill, canFill(ends[i][0]), canFill(ends[i][1]))); errs.push(undefined);
    }

    /* internals: the hand-picked ones stay; the rest are chosen so the room has its trays, mixed and not repeated on a wall */
    const slots: Slot[] = []; wallCabs.forEach((cs, i) => (cs || []).forEach(c => slots.push({ run: i, w: c.w, fixed: man[i] || isCorner(c.m) ? c : undefined })));
    const fixedTrays = slots.reduce((s, x) => s + (x.fixed ? traysOf(x.fixed.m) : 0), 0), anyFree = slots.some(s => !s.fixed);
    const wanted = Number.isInteger(r.trays) ? Number(r.trays) : TRAYS;
    let picked: number[] | null = null, trays = fixedTrays;
    if (anyFree) {
      for (const t of Number.isInteger(r.trays) ? [wanted] : [TRAYS, 3, 2, 1, 0, fixedTrays]) { picked = assign(slots, r.style || 'balanced', t, body); if (picked) { trays = t; break; } }
      if (!picked) { const msg = Number.isInteger(r.trays) ? `${r.name}: ${wanted} accessory trays do not fit these cabinets.` : `${r.name}: no cabinet combination fits these walls.`; prob.push(msg);
        picked = assign(slots, r.style || 'balanced', fixedTrays, body) || slots.filter(s => !s.fixed).map(s => (s.w < 600 ? SINGLE : DOUBLE)[r.style || 'balanced'][0]); }
      let n = 0; wallCabs.forEach((cs, i) => { if (!man[i]) (cs || []).forEach(c => { if (!isCorner(c.m)) c.m = picked![n++]; }); });
    }
    const hand = man.some(Boolean);
    if (trays !== TRAYS && !Number.isInteger(r.trays)) {
      if (hand) prob.push(`${r.name}: ${trays} accessory tray${trays === 1 ? '' : 's'} in the picked modules; the house rule is ${TRAYS} in a room. Change a module, or tick "keep ${trays}" to go ahead.`);
      else notes.push(`${r.name}: only ${trays} accessory tray${trays === 1 ? '' : 's'} fit (house rule is ${TRAYS}), because the walls are short.`);
    } else if (Number.isInteger(r.trays) && trays !== TRAYS) notes.push(`${r.name}: ${trays} accessory tray${trays === 1 ? '' : 's'}, kept by hand (house rule is ${TRAYS}).`);
    if (hand && Number.isInteger(r.trays) && !anyFree && fixedTrays !== wanted) prob.push(`${r.name}: the picked modules have ${fixedTrays} accessory tray${fixedTrays === 1 ? '' : 's'}, not ${wanted}.`);

    /* glass: on up to two hanging/drawer cabinets of each wall the program filled (the wide ones first); at least one in the room */
    wallCabs.forEach((cs, i) => { if (man[i] || !cs) return; const reg = cs.filter(c => !isCorner(c.m)); let n = 0;
      for (const c of [...reg].sort((a, b) => b.w - a.w)) if (n < (reg.length >= 4 ? 2 : 1) && GLASS_OK.has(c.m as number) && fits(c.m as number, body, c.w < 600, true)) { c.glass = true; n++; } });
    const all = wallCabs.flatMap(cs => cs || []);
    if (!all.some(c => c.glass)) {
      const c = wallCabs.flatMap((cs, i) => man[i] || !cs ? [] : cs).filter(c => !isCorner(c.m) && fits(c.m as number, body, c.w < 600, true)).sort((a, b) => Number(GLASS_OK.has(b.m as number)) - Number(GLASS_OK.has(a.m as number)))[0];
      if (c) c.glass = true; else if (all.length) prob.push(`${r.name}: give at least one cabinet a glass shutter (house rule: one glass shutter in every room).`);
    }
    // a single door is hinged on the side nearer its end of the wall (a hand-picked cabinet keeps the hinge it was given)
    wallCabs.forEach((cs, i) => { if (!cs) return; let x = fills[i][0]; const run = runLen(i, ends);
      for (const c of cs) { if (!isCorner(c.m) && c.w <= 600 && !c.open && !(man[i] && c.hinge)) c.hinge = x + c.w / 2 > run / 2 ? 'R' : 'L'; x += c.w; } });

    /* where each run sits on the plan: walls that meet are anchored at their corner, by the typed lengths */
    const dir = gs.map(g => g.leftIsLo ? 1 : -1), pl = gs.map(g => ({ c: g.c, left: g.leftIsLo ? g.lo : g.hi })), placed = new Set<number>();
    const anchor = (i: number, e: Side, at: number) => { pl[i].left = e === 'L' ? at : at - dir[i] * len[i] / mmpp; placed.add(i); };
    const endAt = (i: number, e: Side) => e === 'L' ? pl[i].left : pl[i].left + dir[i] * len[i] / mmpp;   // where that end of the wall is, along its own line
    for (const c0 of found) {
      if (placed.has(c0.i) || placed.has(c0.j)) continue;
      anchor(c0.i, c0.ei, pl[c0.j].c); anchor(c0.j, c0.ej, pl[c0.i].c);
      const queue = [c0.i, c0.j];
      while (queue.length) { const a = queue.shift()!;
        for (const c of found) { const mine = c.i === a ? c.ei : c.j === a ? c.ej : null, b = c.i === a ? c.j : c.i, eb = c.i === a ? c.ej : c.ei;
          if (!mine || placed.has(b)) continue;
          pl[b].c = endAt(a, mine); anchor(b, eb, pl[a].c); queue.push(b); } }
    }

    /* the crop: the walls, out to about twice the clicked depth (the click is taken as the middle of the room), with a margin */
    const pad = 1200 / mmpp, pg = head.pageSize(r.page); let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
    for (const g of gs) {
      const d = Math.max(g.depth * 2, 1500 / mmpp); const b = [...g.box];
      if (g.side === 'T') b[3] = b[1] + d; if (g.side === 'D') b[1] = b[3] - d; if (g.side === 'L') b[2] = b[0] + d; if (g.side === 'R') b[0] = b[2] - d;
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    for (const m of r.masks || []) { x0 = Math.min(x0, m[0]); y0 = Math.min(y0, m[1]); x1 = Math.max(x1, m[2]); y1 = Math.max(y1, m[3]); }
    const crop = [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(pg.w, x1 + pad), Math.min(pg.h, y1 + pad)].map(v => Math.round(v));

    /* the job's runs */
    const feet: number[][] = [];
    const runs = r.walls.map((_, i) => {
      const g = gs[i], cs = wallCabs[i] || [], run = runLen(i, ends);
      const left = pl[i].left + (ends[i][0] === 'butt' ? dir[i] * DEPTH / mmpp : 0), at = (g.horiz ? [left, pl[i].c] : [pl[i].c, left]).map(v => Math.round(v * 10) / 10);
      const cabs = cs.map((c, n) => { if (c.m !== 'LC') return c;
        const e: Side = n === 0 && ends[i][0] === 'LC' ? 'L' : 'R', ci = found.findIndex(f => (f.i === i && f.ei === e) || (f.j === i && f.ej === e));
        return { ...c, corner: e, pair: ci + 1, lead: found[ci].i === i }; });
      const lc = cabs.find(c => c.m === 'LC');
      table.push({ room: r.name, wall: L(i), length: len[i], cabinets: cabs.map(c => isCorner(c.m) ? codeOf(c) : `${codeOf(c)} (${useOf(c.m)})`).join(', ') || '—',
        fillers: `${fills[i][0]} + ${fills[i][1]}${ends[i].includes('butt') ? `, starts ${DEPTH} from the corner` : ''}` });
      const d = DEPTH / mmpp, a0 = Math.min(left, left + dir[i] * run / mmpp), a1 = Math.max(left, left + dir[i] * run / mmpp), b0 = Math.min(pl[i].c, pl[i].c + g.inn * d), b1 = Math.max(pl[i].c, pl[i].c + g.inn * d);
      feet.push((g.horiz ? [a0, b0, a1, b1] : [b0, a0, b1, a1]).map(v => Math.round(v * 10) / 10));
      return { name: L(i), wall: run, fill: fills[i], side: g.side, at, walls: ends[i].map((e, x) => e === 'open' || e === 'butt' ? '' : 'LR'[x]).join(''), open_end: ends[i].map((e, x) => e === 'open' ? 'LR'[x] : '').join(''),
        ...(lc ? { corner: lc.corner } : {}), cabs };
    });
    const trayCount = all.reduce((s, c) => s + traysOf(c.m), 0);
    layout.push({ name: r.name, body, loft: h.lofts[0], trays: trayCount, traysWanted: wanted, glass: all.filter(c => c.glass).length, problems: prob,
      walls: runs.map((q, i) => ({ name: q.name, length: len[i], run: q.wall, ends: ends[i], fill: q.fill, cabs: q.cabs.map(c => ({ m: c.m, w: c.w, ...(c.glass ? { glass: true } : {}), ...(c.open ? { open: true } : {}), ...(c.hinge ? { hinge: c.hinge } : {}), ...(c.door ? { door: c.door } : {}), ...(c.m === 'LC' ? { corner: c.corner } : {}) })), manual: !!man[i], ...(errs[i] ? { error: errs[i] } : {}), foot: feet[i], horiz: gs[i].horiz, rev: !gs[i].leftIsLo, p1: (gs[i].p1Left ? 0 : 1) as 0 | 1 })),
      corners: found.map((c, n) => ({ walls: [c.i, c.j], ends: [c.ei, c.ej], type: chosen[n].type, ...(chosen[n].type === 'blind' ? { blind: chosen[n].blind, door: chosen[n].door } : {}), w: chosen[n].w,
        chosen: !!(r.corners || []).find(x => (x.walls[0] === c.i && x.walls[1] === c.j) || (x.walls[0] === c.j && x.walls[1] === c.i)) })) });
    found.forEach((c, n) => { const o = chosen[n]; if (o.type === 'blind' && o.cost >= 4000) notes.push(`${r.name}: walls ${L(c.i)} and ${L(c.j)} meet; an L corner unit does not fit these lengths, so wall ${L(o.blind!)} has a blind corner and wall ${L(o.blind === c.i ? c.j : c.i)} starts 600 mm in front of it.`); });
    problems.push(...prob);
    rooms.push({ name: r.name, short: r.name.split(/\s+/)[0].slice(0, 12), page: r.page, mm_per_px: Math.round(mmpp * 1000) / 1000, crop, finish: (FINISHES as readonly string[]).includes(r.finish) ? r.finish : 'walnut',
      body: h.body, lofts: h.lofts, masks: (r.masks || []).map(m => m.map(v => Math.round(v))), runs, ...(trayCount !== TRAYS ? { trays: trayCount } : {}) });
  }
  if (problems.length && !opt.preview) throw new Error(problems[0]);
  const first = head.client.trim().split(/\s+/)[0];
  const job = { project: head.project, client: head.client, greeting: `Dear ${first}`, headline: ['Wardrobes made', 'for the way', 'you live'],
    message: `Here is the design for your ${rooms.length === 1 ? 'wardrobe' : 'wardrobes'}, drawn to your floor plan. We will confirm every size at site before production.`, rooms };
  return { job, walls: table, notes, problems, layout };
}
