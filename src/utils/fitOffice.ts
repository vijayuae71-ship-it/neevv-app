import type { FurnitureItem, Layout, ProjectRequirements, RoomInterior } from '../types';
import type { InteriorChoices, KeptRoom } from './interiorChoices';
import { buildRoomInterior } from './interiorChoices';
import { interiorOptions } from './drawingEngine';

/** Counters are made to measure: the longest that fits, at the price of the standard one. */
const COUNTER = /^(Reception Counter|Pantry Counter|Service Counter)/, LENGTHS = [2400, 2100, 1800, 1500, 1200];
const NONE_FIT = /^(\d+) of (\d+) workstation clusters/;

export type RoomSet = Pick<KeptRoom, 'room' | 'off'>;

/**
 * neevv studio: the standard furniture of an office room, fitted to the plan, so the drawing, the picture and the cost
 * hold the same pieces. A counter gets shorter, desks go in one row or fewer clusters, and a toilet block gets all its WCs.
 * It happens once for each room: what the architect changes later stays. Returns the same object when every room was fitted before.
 */
export function fitOffice(c: InteriorChoices, layout: Layout, req: ProjectRequirements): InteriorChoices {
  return c.rooms.every((k) => k.room.fitted) ? c : { ...c, rooms: c.rooms.map((k) => ({ ...k, ...fitRoom(k, layout, req) })) };
}

export function fitRoom({ room, off }: RoomSet, layout: Layout, req: ProjectRequirements): RoomSet {
  if (room.fitted) return { room, off };
  const change = (test: (f: FurnitureItem) => boolean, to: (f: FurnitureItem) => FurnitureItem): RoomInterior => ({ ...room, furniture: room.furniture.map((f) => (test(f) ? to(f) : f)) });
  const omitted = (r: RoomInterior) => interiorOptions(layout, req, r.roomId, { ...r, fitted: true, furniture: r.furniture.filter((f) => !off.includes(f.id)) })[0]?.omitted ?? [];

  const wcs = Number(/\((\d+) WC/.exec(room.roomName)?.[1] ?? 0);
  if (wcs > 0 && room.furniture.some((f) => f.name === 'Toilet / WC')) {
    const basins = Math.ceil(wcs / 2) + 1;
    room = change((f) => f.name === 'Toilet / WC', (f) => ({ ...f, name: wcs > 1 ? `Toilet / WC ×${wcs}` : 'WC', estimatedCost: f.estimatedCost * wcs }));
    room = change((f) => f.name === 'Wash Basin', (f) => ({ ...f, name: `Wash Basin ×${basins}`, estimatedCost: f.estimatedCost * basins }));
    off = [...new Set([...off, ...room.furniture.filter((f) => /^Shower Set/.test(f.name)).map((f) => f.id)])]; // office toilets have no shower
  }

  let left = omitted(room);
  // a small pantry holds a table for two beside its counter
  if (left.some((n) => /^Pantry/.test(n)) && room.furniture.some((f) => f.name === 'Pantry Table (4-seat)')) {
    const four = room;
    room = change((f) => f.name === 'Pantry Table (4-seat)', (f) => ({ ...f, name: 'Pantry Table (2-seat)', widthMM: 700, depthMM: 600 }));
    room = change((f) => f.name === 'Pantry Chairs ×4', (f) => ({ ...f, name: 'Pantry Chairs ×2', estimatedCost: f.estimatedCost / 2 }));
    const l = omitted(room);
    if (l.length < left.length || l.every((n) => COUNTER.test(n))) left = l; else room = four;
  }
  const counter = room.furniture.find((f) => COUNTER.test(f.name) && f.widthMM === 2400 && !off.includes(f.id));
  if (counter && left.some((n) => COUNTER.test(n))) {
    for (const widthMM of LENGTHS) {
      const next = change((f) => f.id === counter.id, (f) => ({ ...f, widthMM, heightMM: Math.min(f.heightMM, /^Reception/.test(f.name) ? f.heightMM : 850) })); // a worktop goes under the window sill
      if (!omitted(next).some((n) => COUNTER.test(n))) { room = next; left = omitted(next); break; }
    }
  }

  // a pantry too narrow for both keeps the counter; the table can be added back under Styles and rooms
  if (left.some((n) => /^Pantry Counter/.test(n)) && room.furniture.some((f) => /^Pantry (Table|Chairs)/.test(f.name) && !off.includes(f.id))) {
    off = [...off, ...room.furniture.filter((f) => /^Pantry (Table|Chairs)/.test(f.name) && !off.includes(f.id)).map((f) => f.id)];
    left = omitted(room);
  }

  const DESK = /^Bench Desk Cluster/, short = (l: string[]) => l.map((n) => NONE_FIT.exec(n)).find(Boolean);
  const clusters = Number(/×(\d+)$/.exec(room.furniture.find((f) => DESK.test(f.name))?.name ?? '')?.[1] ?? 0);
  // desks, chairs and pedestals together, for this many groups of four
  const setClusters = (n: number, of: number) => change((f) => /×\d+$/.test(f.name), (f) => ({ ...f, name: f.name.replace(/×(\d+)$/, (_, q) => `×${Math.round((Number(q) * n) / of)}`), estimatedCost: Math.round((f.estimatedCost * n) / of) }));
  const asked = clusters ? req.floors?.[layout.floors.findIndex((f) => f.rooms.some((r) => r.id === room.roomId))]?.desks : undefined;
  const want = asked ? Math.ceil(asked / 4) : clusters;
  if (want !== clusters) { room = setClusters(want, clusters); left = omitted(room); }

  if (short(left) && room.furniture.some((f) => DESK.test(f.name) && !f.oneRow)) {
    const next = change((f) => DESK.test(f.name), (f) => ({ ...f, oneRow: true })), l = omitted(next);
    if (Number(short(l)?.[1] ?? 0) < Number(short(left)![1])) { room = next; left = l; }
  }
  const still = short(left);
  if (still && Number(still[1]) < Number(still[2])) { // as many desks, chairs and pedestals as the room holds
    const n = Number(still[2]);
    room = setClusters(n - Number(still[1]), n);
  }
  // no desk asked for, or none fits: the desk pieces are left out, not priced
  if (clusters && (asked === 0 || (still && still[1] === still[2]))) off = [...new Set([...off, ...room.furniture.filter((f) => /×\d+$/.test(f.name)).map((f) => f.id)])];
  return { room: { ...room, fitted: true }, off };
}

/** Desks that can be drawn in the open office of a floor, up to the number asked for. */
export function desksThatFit(layout: Layout, req: ProjectRequirements, floor: number, asked: number): number {
  const open = layout.floors[floor]?.rooms.find((r) => ['workstation_open', 'open_office'].includes(r.type as string));
  if (!open || !(asked > 0)) return 0;
  const { room } = fitRoom({ room: buildRoomInterior(open, 'modern_minimalist'), off: [] }, layout, req);
  const plan = interiorOptions(layout, req, open.id, room)[0];
  return Math.min(asked, (plan?.items.filter((i) => /^Workstation cluster/.test(i.name)).length ?? 0) * 4);
}
