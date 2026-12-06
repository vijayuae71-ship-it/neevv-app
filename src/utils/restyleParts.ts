/**
 * The parts of a room the customer can change in the restyle. Shared by the screen and the server.
 * Each choice is a plain material or type name; the server only accepts names from this list.
 */
export const RESTYLE_PARTS = {
  countertop: { label: 'Countertop', options: ['quartz', 'granite', 'marble', 'Kota stone'] },
  cabinet: { label: 'Cabinet finish', options: ['laminate', 'PU gloss', 'veneer', 'acrylic'] },
  drawers: { label: 'Drawers and hardware', options: ['tandem box drawers', 'soft-close hinges', 'plain drawers'] },
  backsplash: { label: 'Backsplash', options: ['ceramic tile', 'glass', 'stone'] },
  floor: { label: 'Floor', options: ['vitrified tile', 'marble', 'wood-look laminate', 'anti-skid tile'] },
  floorColour: { label: 'Floor colour', options: ['light beige', 'cream white', 'light grey', 'dark grey', 'warm brown', 'dark walnut', 'black'] },
  wallColour: { label: 'Wall colour', options: ['white', 'warm beige', 'light grey', 'sage green', 'soft blue', 'terracotta', 'deep navy', 'mustard'] },
  lighting: { label: 'Lighting and fixtures', options: ['warm cove lighting', 'recessed spotlights', 'pendant lights', 'chandelier', 'wall sconces', 'modern ceiling lights'] },
  wall: { label: 'Wall finish', options: ['plain paint', 'textured paint', 'wood panelling', 'wallpaper'] },
  curtains: { label: 'Curtains', options: ['sheer', 'blackout', 'heavy drape', 'blinds'] },
  upholstery: { label: 'Sofa and chair upholstery', options: ['fabric', 'leather', 'velvet'] },
  unitFinish: { label: 'Cabinet, wardrobe or unit finish', options: ['laminate', 'veneer', 'PU gloss', 'acrylic'] },
  tabletop: { label: 'Table top', options: ['solid wood', 'marble', 'glass'] },
  bedding: { label: 'Bedding', options: ['cotton', 'linen', 'silk'] },
  tiles: { label: 'Wall tiles', options: ['ceramic', 'stone-look', 'mosaic'] },
  fittings: { label: 'Taps and fittings', options: ['chrome', 'matte black', 'brass'] },
} as const;

export type RestylePartKey = keyof typeof RESTYLE_PARTS;
export type RestyleParts = Partial<Record<RestylePartKey, string>>;

/** Keeps only known parts with an allowed option. Anything else is dropped. */
export function cleanParts(input: unknown): RestyleParts {
  const out: RestyleParts = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of Object.keys(RESTYLE_PARTS) as RestylePartKey[]) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'string' && (RESTYLE_PARTS[key].options as readonly string[]).includes(v)) out[key] = v;
  }
  return out;
}

/** The change lines for the picture prompt, e.g. "countertop: quartz". */
export function partLines(parts: RestyleParts): string[] {
  return (Object.keys(RESTYLE_PARTS) as RestylePartKey[])
    .filter(k => parts[k])
    .map(k => `${RESTYLE_PARTS[k].label.toLowerCase()}: ${parts[k]}`);
}

/** Parts that are specific to a room type, shown first. Only finishes: nothing here changes a room's layout. */
const ROOM_PARTS: Record<string, RestylePartKey[]> = {
  kitchen: ['countertop', 'cabinet', 'drawers', 'backsplash'],
  living: ['upholstery', 'curtains', 'unitFinish'],
  bedroom: ['bedding', 'curtains', 'unitFinish'],
  dining: ['tabletop', 'upholstery', 'curtains'],
  bathroom: ['tiles', 'countertop', 'fittings'],
  study: ['unitFinish', 'curtains'],
};
ROOM_PARTS.master_bedroom = ROOM_PARTS.bedroom;

/** Every room can change its floor (type and colour), walls (finish and colour) and lighting; a bathroom's walls are tiled, so it has no wall finish. */
export function roomParts(type: string): RestylePartKey[] {
  const common: RestylePartKey[] = type === 'bathroom' ? ['floor', 'floorColour', 'wallColour', 'lighting'] : ['floor', 'floorColour', 'wall', 'wallColour', 'lighting'];
  return [...(ROOM_PARTS[type] ?? []), ...common];
}

/** Drops parts that do not belong to this room type (e.g. a countertop picked before the type was changed). */
export function partsForRoom(type: string, parts: RestyleParts | undefined): RestyleParts {
  const out: RestyleParts = {};
  for (const k of roomParts(type)) if (parts?.[k]) out[k] = parts[k];
  return out;
}

/** The parts shown in two folded groups, so the screen stays short: this room's own items, then floor, walls and lighting. */
export function partGroups(type: string): { title: string; keys: RestylePartKey[] }[] {
  const all = roomParts(type);
  const common = new Set<RestylePartKey>(['floor', 'floorColour', 'wall', 'wallColour', 'lighting', 'tiles']);
  const own = all.filter(k => !common.has(k) || (k === 'tiles'));
  const rest = all.filter(k => common.has(k) && k !== 'tiles');
  const title = type === 'kitchen' ? 'Kitchen units and counter' : type === 'bathroom' ? 'Tiles, vanity and fittings' : 'Furniture and soft furnishings';
  return [...(own.length ? [{ title, keys: own }] : []), { title: 'Floor, walls and lighting', keys: rest }];
}
