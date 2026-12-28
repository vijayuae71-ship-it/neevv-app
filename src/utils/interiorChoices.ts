/**
 * neevv studio: the interior choices as they are kept in the project, so they stay when the architect
 * leaves Interior, refreshes, or reopens the project. One record serves the rooms, the drawings and the cost.
 */
import type { FurnitureItem, InteriorStyle, Layout, Room, RoomInterior, RoomFinishType } from '../types';
import { STYLE_TEMPLATES, getDefaultFurniture, getDefaultMaterials, mapRoomTypeToFinish } from './interiorTemplates';

export type InteriorStep = 'style' | 'customize' | 'preview';
export interface KeptRoom {
  room: RoomInterior; // with every furniture item offered, chosen or not
  off: string[]; // furniture ids left out
  size: string; // room type and size when these choices were made
}
export interface InteriorChoices {
  flow: string; // which tool they were made in: a flat's choices are not used for an office
  look?: InteriorStyle; // the look picked in the brief, when the flow has one
  style: InteriorStyle;
  step: InteriorStep;
  done: boolean; // the rooms were reviewed once: drawings and cost are open
  rooms: KeptRoom[];
  check: string[]; // rooms that started again because the plan changed
}

function getElectricalDefaults(roomType: RoomFinishType) {
  switch (roomType) {
    case 'bedroom':
    case 'master_bedroom':
      return { switches: 3, sockets: 4, dataPoints: 1, lightPoints: 3, fanPoints: 1, acPoints: 1 };
    case 'living':
      return { switches: 4, sockets: 6, dataPoints: 2, lightPoints: 5, fanPoints: 2, acPoints: 1 };
    case 'kitchen':
      return { switches: 3, sockets: 5, dataPoints: 0, lightPoints: 3, fanPoints: 0, acPoints: 0 };
    case 'bathroom':
      return { switches: 2, sockets: 1, dataPoints: 0, lightPoints: 2, fanPoints: 0, acPoints: 0 };
    default:
      return { switches: 2, sockets: 3, dataPoints: 1, lightPoints: 2, fanPoints: 1, acPoints: 0 };
  }
}

function getDefaultCeiling(roomType: RoomFinishType): RoomInterior['ceilingType'] {
  switch (roomType) {
    case 'bedroom':
    case 'master_bedroom':
    case 'living':
      return 'false_ceiling_peripheral';
    default:
      return 'plain';
  }
}

export function extractDesignableRooms(layout: Layout): Room[] {
  const allRooms = layout.floors.flatMap(f => f.rooms);
  return allRooms.filter(r =>
    !['staircase', 'passage', 'parking', 'store', 'utility'].includes(r.type)
  );
}

export function buildRoomInterior(room: Room, style: InteriorStyle): RoomInterior {
  const finishType = mapRoomTypeToFinish(room.type);
  const furniture = getDefaultFurniture(finishType, style, room.type as string, room.width * room.depth > 2000 ? room.width * room.depth / 1e6 : room.width * room.depth);
  const materials = getDefaultMaterials(finishType, style);
  const palette = { ...STYLE_TEMPLATES[style].palette };

  return {
    roomId: room.id,
    roomName: room.name,
    roomType: finishType,
    style,
    palette,
    flooring: materials.flooring,
    wallFinish: materials.wallFinish,
    ceilingType: getDefaultCeiling(finishType),
    ceilingHeight: getDefaultCeiling(finishType) === 'plain' ? 3000 : 2900,
    furniture,
    electricalPoints: getElectricalDefaults(finishType),
    specialFeatures: [],
  };
}

const sizeOf = (r: Room) => `${r.type} ${r.width.toFixed(2)} x ${r.depth.toFixed(2)}`;
const offAtFirst = (r: RoomInterior) => r.furniture.filter((f) => f.defaultSelected === false).map((f) => f.id);
const freshRoom = (r: Room, style: InteriorStyle): KeptRoom => { const room = buildRoomInterior(r, style); return { room, off: offAtFirst(room), size: sizeOf(r) }; };

export function startInterior(layout: Layout, flow: string, style: InteriorStyle, look?: InteriorStyle): InteriorChoices {
  return { flow, ...(look ? { look } : {}), style, step: 'customize', done: false, rooms: extractDesignableRooms(layout).map((r) => freshRoom(r, style)), check: [] };
}

/**
 * The kept choices for the plan on screen. A room of the same name, type and size keeps everything.
 * A new or resized room starts from its style again and is named in `check`. Returns the same object when nothing changed,
 * and null when the choices belong to other work (another tool, another look in the brief, or no room in common).
 */
export function fitInterior(c: InteriorChoices | null | undefined, layout: Layout, flow: string, look?: InteriorStyle): InteriorChoices | null {
  if (!c || !Array.isArray(c.rooms) || !c.rooms.length || c.flow !== flow || (c.look ?? '') !== (look ?? '') || !STYLE_TEMPLATES[c.style]) return null;
  const rooms = extractDesignableRooms(layout), left = [...c.rooms], check: string[] = [];
  const type = (k: KeptRoom) => k.size.split(' ')[0];
  const take = (test: (k: KeptRoom) => boolean) => { const i = left.findIndex(test); return i < 0 ? undefined : left.splice(i, 1)[0]; };
  // exact matches first, so a resized room never takes the choices of one that did not change
  const found = rooms.map((r) => take((k) => k.room.roomId === r.id && k.room.roomName === r.name && k.size === sizeOf(r)));
  rooms.forEach((r, i) => { found[i] ??= take((k) => k.room.roomName === r.name && k.size === sizeOf(r)); });
  const near = rooms.map((r, i) => found[i] ?? take((k) => k.room.roomName === r.name && type(k) === r.type));
  if (!near.some(Boolean)) return null;
  const next = rooms.map((r, i): KeptRoom => {
    const same = found[i];
    if (same) return same.room.roomId === r.id ? same : { ...same, room: { ...same.room, roomId: r.id } };
    check.push(r.name);
    return freshRoom(r, near[i]?.room.style ?? c.style);
  });
  if (!check.length && next.length === c.rooms.length && next.every((k, i) => k === c.rooms[i])) return c;
  return { ...c, rooms: next, check: [...new Set([...c.check.filter((n) => rooms.some((r) => r.name === n)), ...check])] };
}

/** What a piece is made of when it is not joinery (short enough for the sheets' schedule). Wooden pieces keep the style's finish. */
export function realMaterial(f: { name: string; category: string }): string | undefined {
  const n = f.name;
  if (f.category === 'bathroom_fixture') return /toilet|\bwc\b|basin|bidet/i.test(n) ? 'Ceramic' : /tub/i.test(n) ? 'Acrylic' : /mirror/i.test(n) ? 'Glass' : /towel rack/i.test(n) ? 'Stainless steel' : 'Chrome-plated brass';
  if (f.category === 'sofa') return /balcony/i.test(n) ? 'Outdoor frame, cushion' : 'Fabric on wood frame';
  if (f.category === 'chair') return /ergonomic|executive|receptionist|study/i.test(n) ? 'Mesh or fabric, metal' : 'Cushion seat, frame';
  if (/server rack|network rack|lt panel|air handling/i.test(n)) return 'Steel, factory-made';
  if (/^(hob|auto-clean chimney|refrigerator)/i.test(n)) return 'Factory appliance';
  if (/^sink/i.test(n)) return 'Stainless steel';
  if (/acoustic screen/i.test(n)) return 'Acoustic fabric panel';
  if (/mirror$/i.test(n)) return 'Glass';
}
const real = (f: FurnitureItem): FurnitureItem => { const m = f.was ? undefined : realMaterial(f); return m ? { ...f, material: m, was: f.material } : f; };

/** The rooms as the drawings and the cost take them: only the furniture that was kept. */
export const finalRooms = (c: InteriorChoices): RoomInterior[] =>
  c.rooms.map(({ room, off }) => ({ ...room, furniture: room.furniture.filter((f) => !off.includes(f.id)).map((f) => real({ ...f, defaultSelected: true })) }));

/** Puts rooms changed on the drawings or pictures back into the record, without losing the furniture left out. */
export function withRooms(c: InteriorChoices, changed: RoomInterior[]): InteriorChoices {
  const rooms = c.rooms.map((k): KeptRoom => {
    const n = changed.find((r) => r.roomId === k.room.roomId);
    if (!n) return k;
    const now = new Map(n.furniture.map((f) => [f.id, f]));
    const furniture = k.room.furniture.map((f) => (now.has(f.id) ? { ...now.get(f.id)!, defaultSelected: f.defaultSelected } : f));
    return { ...k, room: { ...n, furniture }, off: k.room.furniture.filter((f) => !now.has(f.id)).map((f) => f.id) };
  });
  return { ...c, rooms };
}

/** For the cloud copy of the project. Sample prices and their photos have their own store. */
export const interiorForCloud = (c: InteriorChoices | null): InteriorChoices | null =>
  c && { ...c, rooms: c.rooms.map((k) => { const { samples: _own, ...room } = k.room; return { ...k, room }; }) };
