import type { Layout, Room } from '../types';
import { clearSizeMm, openSpans, placeOpenings, stairMouth, type Face } from './buildingModel';
import { isNiche, WALL_EXTERNAL_MM, WALL_INTERNAL_MM } from './quantityRules';

/**
 * Geometry of the floor plan picture, in millimetres on the page: y grows down and the road side is at the bottom.
 * Rooms, walls, doors and windows come from the planner. Only the hinge end of a door and the furniture are chosen here,
 * by fixed rules, because the planner does not record them. Furniture never covers a door swing or a room name.
 */
export interface Box { x: number; y: number; w: number; h: number }
type Side = 'top' | 'bottom' | 'left' | 'right';
export interface PlanDoor { id: string; roomId: string; gap: Box; sliding: boolean; hinge: [number, number]; tip: [number, number]; free: [number, number]; sweep: 0 | 1; swing: Box | null }
export interface PlanWindow { id: string; roomId: string; gap: Box; across: 'h' | 'v' }
export interface PlanLabel { roomId: string; lines: string[]; size: string; x: number; y: number; font: number; box: Box; turn?: boolean }
export interface PlanPiece { kind: string; roomId: string; path: string; box: Box }
export interface PlanFloor {
  W: number; H: number;
  /** box: to the middle of the walls. clear: the size inside the finished walls, as printed on the sheets */
  rooms: { id: string; type: string; name: string; box: Box; clear: { w: number; h: number }; tone: 'dry' | 'wet' | 'deck' }[];
  outer: Box[]; inner: Box[]; parapet: [number, number, number, number][];
  doors: PlanDoor[]; windows: PlanWindow[]; niches: Box[]; planks: string; stairs: string;
  furniture: PlanPiece[]; labels: PlanLabel[]; unlabelled: string[];
  dimX: number[]; dimY: number[];
}

const WET = ['toilet', 'utility'];
const PARAPET = 100;
const EPS = 20;
/** Free floor behind a chair, so that a person can sit down and get up. */
const SEAT_ROOM = 450;
const mm = (m: number) => Math.round(m * 1000);
const hits = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (a: Box, b: Box) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
const R = (x: number, y: number, w: number, h: number) => `M${Math.round(x)} ${Math.round(y)}h${Math.round(w)}v${Math.round(h)}h${-Math.round(w)}z`;

/** Short names that fit on a plan. Anything else keeps the name it has. */
export function shortName(name: string): string {
  return name
    .replace(/^Master bedroom$/i, 'Master bed').replace(/^Bedroom\b/i, 'Bed').replace(/^(Common|Master|Attached) bath$/i, 'Bath')
    .replace(/^Living \+ dining hall$/i, 'Living + dining').replace(/^Guest room \/ study$/i, 'Guest, study').replace(/^Linen( \/)? store$/i, 'Linen')
    .replace(/^Pooja niche$/i, 'Pooja').replace(/\s*\(parents\)$/i, ', parents').replace(/\s*\([^)]*\)$/, '').trim();
}
/** Width of text set in semibold Inter, as a share of the font size. Rounded up so that a label is never cut off. */
export const textWidth = (s: string) => [...s].reduce((n, c) => n + (/[il.,'| ]/.test(c) ? 0.32 : /[mwMW×+]/.test(c) ? 0.92 : /[A-Z]/.test(c) ? 0.72 : 0.61), 0);

/** One floor of the plan. pxPerMm is the size it is shown at: names grow as the picture shrinks, and sizes go when it is small. */
export function planFloor(layout: Layout, floor: number, pxPerMm: number, showSizes = true, chairRoom = false): PlanFloor {
  const all = layout.floors.find((f) => f.floor === floor)?.rooms ?? [];
  const W = mm(layout.buildableWidthM), H = mm(layout.buildableDepthM);
  // Looking from the road, the planner's left-to-right runs right-to-left on the page.
  const onPage = (r: Room): Box => ({ x: W - mm(r.x + r.width), y: H - mm(r.y + r.depth), w: mm(r.width), h: mm(r.depth) });
  const src = all.filter((r) => !isNiche(r) && r.width > 0 && r.depth > 0);
  const rooms = src.map((r) => ({ id: r.id, type: r.type as string, name: r.name, box: onPage(r), clear: ((c) => ({ w: c.w, h: c.d }))(clearSizeMm(r, all, layout.buildableWidthM, layout.buildableDepthM)), tone: (r.type === 'balcony' ? 'deck' : WET.includes(r.type) ? 'wet' : 'dry') as 'dry' | 'wet' | 'deck' }));
  const niches = all.filter(isNiche).map((r) => ({ id: r.id, box: onPage(r) }));
  const at = (x: number, y: number) => rooms.findIndex(({ box: b }) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);

  // ── walls: every stretch of room edge, by what lies on each side of it ──
  const uniq = (v: number[]) => [...new Set(v)].sort((a, b) => a - b).filter((n, i, s) => !i || n - s[i - 1] > 1);
  const xs = uniq(rooms.flatMap(({ box: b }) => [b.x, b.x + b.w])), ys = uniq(rooms.flatMap(({ box: b }) => [b.y, b.y + b.h]));
  const outer: Box[] = [], inner: Box[] = [], parapet: PlanFloor['parapet'] = [];
  const PAGE: Record<string, Side> = { front: 'bottom', rear: 'top', left: 'right', right: 'left' };
  const edge = (o: 'h' | 'v', c: number, a: number, b: number) => {
    const m = (a + b) / 2, i = o === 'h' ? at(m, c - EPS) : at(c - EPS, m), j = o === 'h' ? at(m, c + EPS) : at(c + EPS, m); // i above/left, j below/right
    if (i === j) return;
    const put = (list: Box[], from: number, t: number, a0 = a, b0 = b) => list.push(o === 'h' ? { x: a0, y: from, w: b0 - a0, h: t } : { x: from, y: a0, w: t, h: b0 - a0 });
    if (i < 0 || j < 0) {
      const dir = i < 0 ? 1 : -1; // towards the room
      if (rooms[Math.max(i, j)].tone === 'deck') { const p = c + dir * PARAPET / 2; parapet.push(o === 'h' ? [a, p, b, p] : [p, a, p, b]); return; }
      put(outer, dir > 0 ? c : c - WALL_EXTERNAL_MM, WALL_EXTERNAL_MM);
      return;
    }
    // no wall where the planner opens rooms to each other (the rule shared with the sheets, the 3D and the quantities)
    const along = (o === 'h' ? W - m : H - m) / 1000;
    if (openSpans(src[i], src, o === 'h' ? 'front' : 'left').some(([s, t]) => along > s && along < t)) return;
    // the wall onto an open balcony is an outside wall, on the line between the two
    if ((rooms[i].tone === 'deck') !== (rooms[j].tone === 'deck')) { put(outer, c - WALL_EXTERNAL_MM / 2, WALL_EXTERNAL_MM); return; }
    // inner walls run half a wall further to close the corner, but never out through the face of the building
    const T = WALL_INTERNAL_MM / 2, within = (q: number) => [-EPS, EPS].every((k) => (o === 'h' ? at(q, c + k) : at(c + k, q)) >= 0);
    put(inner, c - T, WALL_INTERNAL_MM, within(a - EPS) ? a - T : a, within(b + EPS) ? b + T : b);
  };
  ys.forEach((y) => xs.slice(1).forEach((x, k) => edge('h', y, xs[k], x)));
  xs.forEach((x) => ys.slice(1).forEach((y, k) => edge('v', x, ys[k], y)));
  // an inward corner of the building leaves a square between two outer walls
  for (const x of xs) for (const y of ys) {
    const open = [[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([a, b]) => at(x + a * EPS, y + b * EPS) < 0);
    if (open.length !== 1) continue;
    const [a, b] = open[0], T = WALL_EXTERNAL_MM, r = at(x - a * EPS, y - b * EPS);
    if (rooms[r].tone !== 'deck') outer.push({ x: a > 0 ? x - T : x, y: b > 0 ? y - T : y, w: T, h: T });
  }

  /** Clear floor of a room, inside its walls. */
  const clear = (i: number): Box => {
    const b = rooms[i].box, deck = rooms[i].tone === 'deck';
    const inset = (side: Side) => {
      const p: [number, number] = side === 'top' ? [b.x + b.w / 2, b.y - EPS] : side === 'bottom' ? [b.x + b.w / 2, b.y + b.h + EPS] : side === 'left' ? [b.x - EPS, b.y + b.h / 2] : [b.x + b.w + EPS, b.y + b.h / 2];
      if (at(...p) < 0) return deck ? PARAPET : WALL_EXTERNAL_MM;
      const line = side === 'top' ? b.y : side === 'bottom' ? b.y + b.h : side === 'left' ? b.x : b.x + b.w, up = side === 'left' || side === 'right';
      const meetsDeck = rooms.some(({ box: q, tone }) => (tone === 'deck') !== deck && Math.abs((side === 'top' ? q.y + q.h : side === 'bottom' ? q.y : side === 'left' ? q.x + q.w : q.x) - line) < 2 && (up ? q.y < b.y + b.h && q.y + q.h > b.y : q.x < b.x + b.w && q.x + q.w > b.x));
      return (meetsDeck ? WALL_EXTERNAL_MM : WALL_INTERNAL_MM) / 2;
    };
    const l = inset('left'), t = inset('top');
    return { x: b.x + l, y: b.y + t, w: b.w - l - inset('right'), h: b.h - t - inset('bottom') };
  };
  const clears = rooms.map((_, i) => clear(i));

  niches.forEach((n) => {
    const c = clears[at(n.box.x + n.box.w / 2, n.box.y + n.box.h / 2)];
    if (!c) return;
    const x = Math.max(n.box.x, c.x), y = Math.max(n.box.y, c.y);
    n.box = { x, y, w: Math.min(n.box.x + n.box.w, c.x + c.w) - x, h: Math.min(n.box.y + n.box.h, c.y + c.h) - y };
  });

  // ── doors and windows, where the planner put them ──
  const doors: PlanDoor[] = [], windows: PlanWindow[] = [];
  const keep: Box[] = niches.map((n) => ({ x: n.box.x - 80, y: n.box.y - 80, w: n.box.w + 160, h: n.box.h + 160 })); // floor that furniture and names stay off
  const placed = placeOpenings(layout).filter((o) => o.floor === floor).sort((a, b) => Number(!!b.source.main) - Number(!!a.source.main));
  placed.forEach((o, n) => {
    const i = rooms.findIndex((r) => r.id === o.room.id);
    if (i < 0) return;
    const side = PAGE[o.face], h = o.axis === 'x', b = rooms[i].box, id = `${o.source.id}-${n}`;
    const a0 = h ? W - mm(o.b) : H - mm(o.b), len = mm(o.b - o.a), c = h ? H - mm(o.fixed) : W - mm(o.fixed);
    const into = side === 'top' || side === 'left' ? 1 : -1, mid = a0 + len / 2;
    const outside = h ? at(mid, c - into * EPS) < 0 : at(c - into * EPS, mid) < 0;
    const t = outside || rooms[i].tone === 'deck' ? WALL_EXTERNAL_MM : WALL_INTERNAL_MM, t0 = outside ? (into > 0 ? c : c - t) : c - t / 2;
    const band = (from: number, depth: number, a = a0, l = len): Box => (h ? { x: a, y: from, w: l, h: depth } : { x: from, y: a, w: depth, h: l });
    const gap = band(t0, t);
    if (o.source.type !== 'door') { windows.push({ id, roomId: rooms[i].id, gap, across: h ? 'h' : 'v' }); return; }
    const face = into > 0 ? t0 + t : t0, back = into > 0 ? t0 : t0 + t;
    const strip = (from: number, dir: number, depth: number) => band(dir > 0 ? from : from - depth, depth);
    keep.push(strip(back, -into, 650)); // room to walk up to the door
    const sliding = /sliding/i.test(o.source.material ?? '');
    if (sliding) { keep.push(strip(face, into, 650)); doors.push({ id, roomId: rooms[i].id, gap, sliding, hinge: [0, 0], tip: [0, 0], free: [0, 0], sweep: 0, swing: null }); return; }
    // The planner can start a door a little under a side wall. The leaf and its swing are drawn for the clear part.
    const c0 = clears[i], s0 = Math.max(a0, h ? c0.x : c0.y), s1 = Math.min(a0 + len, h ? c0.x + c0.w : c0.y + c0.h);
    const leaf = s1 - s0, swing = band(into > 0 ? face : face - leaf, leaf, s0, leaf);
    keep.push(swing);
    // hinge at the end nearer a side wall, so that the open door rests against it, unless that end is under the wall
    const start = a0 - (h ? b.x : b.y), end = (h ? b.x + b.w : b.y + b.h) - (a0 + len);
    const atEnd = s0 > a0 || (s1 === a0 + len && end < start);
    const hp = atEnd ? s1 : s0, fp = atEnd ? s0 : s1, tp = face + into * leaf;
    doors.push({ id, roomId: rooms[i].id, gap, sliding, swing, hinge: h ? [hp, face] : [face, hp], tip: h ? [hp, tp] : [tp, hp], free: h ? [fp, face] : [face, fp], sweep: ((h ? into < 0 : into > 0) !== atEnd ? 1 : 0) });
  });

  // ── stairs: two flights, starting from the lobby or hall end ──
  let stairs = '';
  src.forEach((r) => (['front', 'rear', 'left', 'right'] as Face[]).forEach((f) => { // the way onto the stair stays free
    if (r.type !== 'staircase') return;
    for (const [a, b] of openSpans(r, src, f)) keep.push(f === 'left' || f === 'right' ? { x: W - mm(f === 'left' ? r.x : r.x + r.width) - 650, y: H - mm(b), w: 1300, h: mm(b - a) } : { x: W - mm(b), y: H - mm(f === 'front' ? r.y : r.y + r.depth) - 650, w: mm(b - a), h: 1300 });
  }));
  rooms.forEach((r, i) => {
    if (r.type !== 'staircase') return;
    const c = clears[i], along = c.w >= c.h, L = along ? c.w : c.h, D = along ? c.h : c.w;
    const mouth = stairMouth(src[i]), low = mouth !== 'left' && mouth !== 'front'; // page left and top are the planner's right and rear
    const P = (u: number, v: number) => { const q = low ? u : L - u; return along ? `${Math.round(c.x + q)} ${Math.round(c.y + v)}` : `${Math.round(c.x + v)} ${Math.round(c.y + q)}`; };
    const landing = Math.min(1000, L * 0.38), run = Math.min(L - landing - 100, 2250), u0 = L - landing - run, u1 = L - landing;
    const n = Math.max(4, Math.round(run / 250));
    for (let k = 0; k <= n; k++) { const u = u0 + (run * k) / n; stairs += `M${P(u, 0)}L${P(u, D)}`; }
    stairs += `M${P(u0, D / 2)}L${P(u1, D / 2)}`;
    const e = u0 + 110;
    stairs += `M${P(e, D * 0.75)}L${P(L - landing / 2, D * 0.75)}L${P(L - landing / 2, D * 0.25)}L${P(e, D * 0.25)}M${P(e + 190, D * 0.25 - 110)}L${P(e, D * 0.25)}L${P(e + 190, D * 0.25 + 110)}`;
  });
  let planks = '';
  rooms.forEach((r, i) => { if (r.tone === 'deck') { const c = clears[i]; for (let y = c.y + 300; y < c.y + c.h - 50; y += 300) planks += `M${c.x} ${y}h${c.w}`; } });

  // ── furniture, then names: a piece that leaves no space for the name is taken out ──
  const furniture: PlanPiece[] = [], labels: PlanLabel[] = [], unlabelled: string[] = [];
  const sizesShown = showSizes && pxPerMm >= 0.03;
  rooms.forEach((r, i) => {
    if (r.type === 'staircase') return;
    const blocked = keep.filter((k) => hits(k, clears[i]));
    let set = furnish(r.type, r.name, r.id, clears[i], blocked, windows.filter((w) => w.roomId === r.id).map((w) => w.gap), chairRoom ? doors.flatMap((d) => d.swing ?? []) : null);
    const size = `${r.clear.w} × ${r.clear.h}`, name = shortName(r.name);
    let label: PlanLabel | null = null;
    for (const px of [11, 10, 9]) {
      for (let k = set.length; k >= 0 && !label; k--) {
        if (k < set.length && px > 9 && set.length - k > 1) break;
        label = nameSpot(r.id, name, sizesShown ? size : '', clears[i], [...blocked, ...set.slice(0, k).map((p) => p.box)], px / pxPerMm);
        if (label) set = set.slice(0, k);
      }
      if (label) break;
    }
    // narrow rooms: smaller, then turned to read upwards
    for (const [px, turn] of [[8, false], [10, true], [9, true], [8, true], [7, false], [7, true], [6, false]] as [number, boolean][]) for (let k = set.length; k >= 0 && !label; k--) {
      label = nameSpot(r.id, name, '', clears[i], [...blocked, ...set.slice(0, k).map((p) => p.box)], px / pxPerMm, turn);
      if (label) set = set.slice(0, k);
    }
    if (label) labels.push(label); else unlabelled.push(r.name);
    furniture.push(...set);
  });
  niches.forEach((n) => {
    const font = Math.min(9 / pxPerMm, (n.box.w - 90) / textWidth('Pooja'));
    if (font * pxPerMm < 5.5) { unlabelled.push('Pooja niche'); return; }
    const w = textWidth('Pooja') * font, x = n.box.x + n.box.w / 2, y = n.box.y + n.box.h / 2;
    labels.push({ roomId: n.id, lines: ['Pooja'], size: '', x, y, font, box: { x: x - w / 2, y: y - font * 0.6, w, h: font * 1.2 } });
  });

  const touching = (side: 'top' | 'left') => uniq(rooms.filter(({ box: b }) => (side === 'top' ? b.y : b.x) < 1).flatMap(({ box: b }) => (side === 'top' ? [b.x, b.x + b.w] : [b.y, b.y + b.h])));
  return { W, H, rooms, outer, inner, parapet, doors, windows, niches: niches.map((n) => n.box), planks, stairs, furniture, labels, unlabelled, dimX: touching('top'), dimY: touching('left') };
}

/** The free spot nearest the middle of the room that holds the name (on one or two lines) and, if it fits, the size. */
function nameSpot(roomId: string, name: string, size: string, c: Box, off: Box[], font: number, turn = false): PlanLabel | null {
  const words = name.split(' '), ways = [[name]];
  for (let k = 1; k < words.length; k++) ways.push([words.slice(0, k).join(' '), words.slice(k).join(' ')]);
  ways.sort((a, b) => a.length - b.length || Math.max(...a.map(textWidth)) - Math.max(...b.map(textWidth)));
  for (const s of size ? [size, ''] : ['']) for (const lines of ways) {
    const long = Math.max(...lines.map(textWidth), textWidth(s) * 0.88) * font, deep = (lines.length * 1.15 + (s ? 1.05 : 0)) * font, pad = 45;
    const [w, h] = turn ? [deep, long] : [long, deep];
    if (w + 2 * pad > c.w || h + 2 * pad > c.h) continue;
    let best: Box | null = null, score = Infinity;
    const nx = Math.max(1, Math.ceil((c.w - w - 2 * pad) / 60)), ny = Math.max(1, Math.ceil((c.h - h - 2 * pad) / 60));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      const b = { x: c.x + pad + ((c.w - w - 2 * pad) * i) / nx, y: c.y + pad + ((c.h - h - 2 * pad) * j) / ny, w, h };
      const d = Math.abs(b.x + w / 2 - c.x - c.w / 2) + Math.abs(b.y + h / 2 - c.y - c.h / 2);
      if (d < score && !off.some((o) => hits(b, o, 40))) { best = b; score = d; }
    }
    if (best) return { roomId, lines, size: s, x: best.x + w / 2, y: best.y + h / 2, font, box: best, turn };
  }
  return null;
}

/** Symbols only. Each piece stands against a wall, clear of doors, and is left out when it does not fit. */
function furnish(type: string, name: string, roomId: string, c: Box, blocked: Box[], wins: Box[], swings: Box[] | null): PlanPiece[] {
  const out: PlanPiece[] = [];
  const free = (b: Box, gap = 0) => inside(b, c) && !blocked.some((k) => hits(b, k)) && !out.some((p) => hits(b, p.box, gap));
  type Spot = { b: Box; side: Side };
  /** Best place for a w × d piece with its back to a wall. */
  const against = (w: number, d: number, score: (s: Spot) => number, gap = 60, ok: (s: Spot) => boolean = () => true): Spot | null => {
    let best: Spot | null = null, low = Infinity;
    for (const side of ['top', 'bottom', 'left', 'right'] as Side[]) {
      const h = side === 'top' || side === 'bottom', len = (h ? c.w : c.h) - w;
      if (len < 0) continue;
      const n = Math.max(1, Math.ceil(len / 100));
      for (let i = 0; i <= n; i++) {
        const a = (len * i) / n;
        const b = h ? { x: c.x + a, y: side === 'top' ? c.y : c.y + c.h - d, w, h: d } : { x: side === 'left' ? c.x : c.x + c.w - d, y: c.y + a, w: d, h: w };
        const s = { b, side };
        if (!free(b, gap) || !ok(s)) continue;
        const v = score(s);
        if (v < low - 0.5) { low = v; best = s; }
      }
    }
    return best;
  };
  const add = (kind: string, box: Box, path: string) => out.push({ kind, roomId, box, path });
  /** Draws in the piece's own axes: u along the wall, v away from it. */
  const local = ({ b, side }: Spot) => (u: number, v: number, w: number, d: number) =>
    side === 'top' ? R(b.x + u, b.y + v, w, d) : side === 'bottom' ? R(b.x + u, b.y + b.h - v - d, w, d) : side === 'left' ? R(b.x + v, b.y + u, d, w) : R(b.x + b.w - v - d, b.y + u, d, w);
  const mid = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
  const oval = (b: Box, k = 1) => { const [x, y] = mid(b), rx = (b.w / 2) * k, ry = (b.h / 2) * k; return `M${Math.round(x - rx)} ${Math.round(y)}a${Math.round(rx)} ${Math.round(ry)} 0 1 0 ${Math.round(2 * rx)} 0a${Math.round(rx)} ${Math.round(ry)} 0 1 0 ${-Math.round(2 * rx)} 0z`; };
  const nearWindow = (s: Spot) => wins.some((w) => hits(w, s.b, 60));
  const nearDoor = (s: Spot) => { const [x, y] = mid(s.b); return Math.min(4000, ...blocked.map((k) => { const [p, q] = mid(k); return Math.hypot(p - x, q - y); })); };
  const corner = (s: Spot) => Math.min(s.b.x - c.x + s.b.y - c.y, c.x + c.w - s.b.x - s.b.w + s.b.y - c.y, s.b.x - c.x + c.y + c.h - s.b.y - s.b.h, c.x + c.w - s.b.x - s.b.w + c.y + c.h - s.b.y - s.b.h);
  /** Fixed shelf or worktop along the longest free stretch of wall. */
  const along = (kind: string, d: number, min: number, max: number, score: (s: Spot, w: number) => number) => {
    let best: Spot | null = null, low = Infinity;
    for (let w = Math.min(max, Math.max(c.w, c.h)); w >= min; w -= 100) { const s = against(w, d, (q) => score(q, w)); if (s && score(s, w) < low) { low = score(s, w); best = s; } }
    if (best) add(kind, best.b, R(best.b.x, best.b.y, best.b.w, best.b.h));
    return best;
  };

  if (type === 'bedroom' || type === 'master_bedroom') {
    const w = Math.min(c.w, c.h) > 2900 || type === 'master_bedroom' ? 1700 : 1500;
    const s = against(w, 2000, (q) => (nearWindow(q) ? 600 : 0) + corner(q) * 0.05 - nearDoor(q) * 0.4);
    if (s) {
      const p = local(s);
      add('bed', s.b, p(0, 0, w, 2000) + p(120, 90, w / 2 - 180, 390) + p(w / 2 + 60, 90, w / 2 - 180, 390) + p(0, 800, w, 1200));
      const h = s.side === 'top' || s.side === 'bottom';
      for (const u of [-490, w + 60]) { const b = h ? { x: s.b.x + u, y: s.side === 'top' ? s.b.y : s.b.y + s.b.h - 400, w: 430, h: 400 } : { x: s.side === 'left' ? s.b.x : s.b.x + s.b.w - 400, y: s.b.y + u, w: 400, h: 430 }; if (free(b)) add('side table', b, R(b.x, b.y, b.w, b.h)); }
    }
  } else if (type === 'hall' || type === 'dining') {
    const eats = type === 'dining' || /dining/i.test(name);
    // studio: when the table does not fit beside the sofa, the sofa is tried on each other wall, and at each end of it, before the table is left out
    const walls = (['top', 'bottom', 'left', 'right'] as Side[]), tries: { wall: Side; half?: 0 | 1 }[] = [...walls.map((wall) => ({ wall })), ...walls.flatMap((wall) => ([0, 1] as const).map((half) => ({ wall, half })))];
    for (const at of swings && eats && type === 'hall' ? [null, ...tries, null] : [null]) {
    out.length = 0;
    let sofa: Spot | null = null;
    if (type === 'hall') {
      // a sofa with a coffee table in front of it
      const front = ({ b, side }: Spot): Box => (side === 'top' ? { x: b.x + 500, y: b.y + 1250, w: 1000, h: 500 } : side === 'bottom' ? { x: b.x + 500, y: b.y - 900, w: 1000, h: 500 } : side === 'left' ? { x: b.x + 1250, y: b.y + 500, w: 500, h: 1000 } : { x: b.x - 900, y: b.y + 500, w: 500, h: 1000 });
      sofa = against(2000, 850, (q) => corner(q) * 0.3 - nearDoor(q) * 0.2, 60, (q) => (!at || (q.side === at.wall && (at.half === undefined || Number(q.side === 'top' || q.side === 'bottom' ? mid(q.b)[0] > mid(c)[0] : mid(q.b)[1] > mid(c)[1]) === at.half))) && free(front(q)));
      if (at && !sofa) continue;
      if (sofa) {
        const p = local(sofa), t = front(sofa);
        add('sofa', sofa.b, p(0, 0, 2000, 850) + p(0, 0, 2000, 220) + p(0, 220, 1000, 630));
        add('coffee table', t, R(t.x, t.y, t.w, t.h));
      }
    }
    if (eats) {
      let best: { b: Box; tall: boolean } | null = null, low = Infinity;
      const [sx, sy] = sofa ? mid(sofa.b) : mid(c);
      for (const tall of [true, false]) {
        const w = tall ? 1460 : 1300, h = tall ? 1300 : 1460;
        for (let x = c.x + 150; x + w <= c.x + c.w - 150; x += 100) for (let y = c.y + 150; y + h <= c.y + c.h - 150; y += 100) {
          const b = { x, y, w, h }; if (!free(b, 250) || blocked.some((k) => hits(b, k, 150))) continue;
          // studio: a table is drawn only where a chair can be pulled out on both sides
          if (swings) { const s = SEAT_ROOM, pulled: Box = tall ? { x: x - s, y, w: w + 2 * s, h } : { x, y: y - s, w, h: h + 2 * s }; if (!inside(pulled, c) || [...swings, ...out.map((q) => q.box)].some((q) => hits(pulled, q))) continue; }
          const [mx, my] = mid(b), v = sofa ? -Math.hypot(mx - sx, my - sy) : Math.hypot(mx - sx, my - sy);
          if (v < low - 0.5) { low = v; best = { b, tall }; }
        }
      }
      if (best) {
        const { x, y, w, h } = best.b;
        const seats = best.tall ? [0.12, 0.6].map((k) => R(x, y + h * k, 420, 380) + R(x + w - 420, y + h * k, 420, 380)) : [0.12, 0.6].map((k) => R(x + w * k, y, 380, 420) + R(x + w * k, y + h - 420, 380, 420));
        add('dining table', best.b, seats.join('') + (best.tall ? R(x + 330, y, w - 660, h) : R(x, y + 330, w, h - 660)));
        break;
      }
    }
    }
  } else if (type === 'kitchen') {
    const s = along('worktop', 600, 1200, 6000, (q, w) => -w - (nearWindow(q) ? 1500 : 0));
    if (s) {
      const h = s.b.w > s.b.h, L = h ? s.b.w : s.b.h, put = (u: number, r: number) => { const x = h ? s.b.x + u : s.b.x + 300, y = h ? s.b.y + 300 : s.b.y + u; return oval({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }); };
      const o = out[out.length - 1];
      o.path += put(L * 0.72 - 150, 110) + put(L * 0.72 + 150, 110) + (h ? R(s.b.x + L * 0.28 - 260, s.b.y + 110, 520, 380) : R(s.b.x + 110, s.b.y + L * 0.28 - 260, 380, 520));
      const f = against(650, 650, (q) => corner(q));
      if (f) add('fridge', f.b, R(f.b.x, f.b.y, f.b.w, f.b.h) + local(f)(0, 0, 650, 570));
    }
  } else if (type === 'toilet') {
    const s = against(440, 660, (q) => (nearWindow(q) ? -300 : 0) + corner(q) * 0.2 - nearDoor(q) * 0.5, 250);
    if (s) {
      const bowl = s.side === 'top' ? { x: s.b.x + 30, y: s.b.y + 190, w: 380, h: 470 } : s.side === 'bottom' ? { x: s.b.x + 30, y: s.b.y, w: 380, h: 470 } : s.side === 'left' ? { x: s.b.x + 190, y: s.b.y + 30, w: 470, h: 380 } : { x: s.b.x, y: s.b.y + 30, w: 470, h: 380 };
      add('wc', s.b, oval(bowl) + local(s)(0, 0, 440, 190));
      const b = against(540, 420, (q) => nearDoor(q) * 0.3 + corner(q) * 0.2, 200);
      if (b) add('basin', b.b, R(b.b.x, b.b.y, b.b.w, b.b.h) + oval(b.b, 0.68));
    }
  } else if (type === 'utility') {
    if (/laundry|utility/i.test(name)) { const s = against(620, 620, corner); if (s) add('washing machine', s.b, R(s.b.x, s.b.y, 620, 620) + oval(s.b, 0.7)); }
    else { const s = against(500, 400, corner); if (s) add('basin', s.b, R(s.b.x, s.b.y, s.b.w, s.b.h) + oval(s.b, 0.68)); }
  } else if (type === 'store') {
    along('shelf', 400, 700, 4000, (_, w) => -w);
  } else if (type === 'study') {
    const s = against(1400, 600, (q) => (nearWindow(q) ? -500 : 0) + corner(q) * 0.1 - nearDoor(q) * 0.2);
    if (s) {
      add('desk', s.b, R(s.b.x, s.b.y, s.b.w, s.b.h));
      const [x, y] = mid(s.b), k = 520, ch = { x: x - 220 + (s.side === 'left' ? k : s.side === 'right' ? -k : 0), y: y - 220 + (s.side === 'top' ? k : s.side === 'bottom' ? -k : 0), w: 440, h: 440 };
      if (inside(ch, c) && !blocked.some((q) => hits(ch, q))) add('chair', ch, R(ch.x, ch.y, 440, 440));
    }
  } else if (type === 'puja') {
    const s = against(900, 450, corner); if (s) add('altar', s.b, R(s.b.x, s.b.y, s.b.w, s.b.h));
  } else if (type === 'balcony') {
    const s = against(1500, 480, corner);
    if (s) { const p = local(s); add('chairs', s.b, p(0, 0, 480, 480) + p(1020, 0, 480, 480) + oval(s.b.w > s.b.h ? { x: s.b.x + 590, y: s.b.y + 80, w: 320, h: 320 } : { x: s.b.x + 80, y: s.b.y + 590, w: 320, h: 320 })); }
  }
  return out;
}
