/**
 * Items a customer can replace with their own sample (photo + quoted price), shared by the render
 * editor (what to change in the picture) and the interior BOQ (how the price is applied).
 */
export type SampleUnit = 'sqft' | 'rft' | 'nos' | 'set';
export interface SampleItem {
  key: string; label: string;
  /** what the image model replaces */
  change: string;
  unit: SampleUnit;
  /** words for the price box */
  priceLabel: string;
  /** how the BOQ uses the price, shown under the box */
  boqNote: string;
  /** default quantity for per-piece items */
  defaultQty?: number;
  /** neevv studio: a stricter wording of `change` */
  studioChange?: string;
  /** neevv studio only: a piece of loose furniture. Its price replaces the chosen pieces that match */
  replaces?: (f: Piece) => boolean;
  /** offered in office rooms only */
  office?: true;
  /** the words used in an office room, where they differ */
  inOffice?: { label?: string; change?: string };
  studioNote?: string;
}
type Piece = { name: string; category: string };

export const SAMPLE_ITEMS: SampleItem[] = [
  { key: 'floor', label: 'Floor tiles', change: 'the floor tiles / flooring on the whole floor', unit: 'sqft', priceLabel: '₹ per sq ft (supplied & laid)', boqNote: 'Replaces the flooring rate for the whole floor area.' },
  { key: 'wall_tiles', label: 'Wall tiles', change: 'the wall tiles (dado / bathroom / kitchen backsplash tiles) wherever walls are tiled', unit: 'sqft', priceLabel: '₹ per sq ft (supplied & laid)', boqNote: 'Replaces the wall-tile rate over the tiled wall area.' },
  { key: 'feature_wall', label: 'Feature wall / wallpaper', change: 'the finish of the main feature wall (behind the bed / TV / sofa)', unit: 'sqft', priceLabel: '₹ per sq ft (supplied & fixed)', boqNote: 'Adds the feature wall: one long wall of the room × ceiling height.' },
  { key: 'paint', label: 'Wall paint colour', change: 'the paint colour of the painted walls (match the colour shade in the photo)', unit: 'sqft', priceLabel: '₹ per sq ft (paint + labour)', boqNote: 'Replaces the wall paint rate over the painted wall area.' },
  { key: 'ceiling', label: 'False ceiling', change: 'the false ceiling design (shape, profile, cove and finish)', unit: 'sqft', priceLabel: '₹ per sq ft (supplied & fixed)', boqNote: 'Replaces the false-ceiling rate (adds a full ceiling if the room had none).' },
  { key: 'lights', label: 'Lights / chandelier', change: 'the decorative light fittings (pendant, chandelier, wall lights) — same positions', unit: 'nos', priceLabel: '₹ per piece', boqNote: 'Adds the fittings at this price × quantity.', defaultQty: 1, studioChange: 'the main hanging light (pendant or chandelier), one for one at the same place. Do not add any light: image 2 may show several bulbs or globes, and that is ONE fitting. Wall lights, downlights, cove light and lamps stay exactly as they are' },
  { key: 'cp', label: 'Taps & shower (CP fittings)', change: 'the taps, mixers and shower fittings (match the design and finish: chrome, matte black, gold…)', unit: 'set', priceLabel: '₹ per set (all taps + shower)', boqNote: 'Replaces the CP fittings set price.', studioNote: 'Replaces the standard taps and shower set in this room’s cost.' },
  { key: 'sanitary', label: 'WC / basin (sanitaryware)', change: 'the WC and wash basin (match the product design and colour)', unit: 'set', priceLabel: '₹ per set (WC + basin)', boqNote: 'Adds WC + basin at this price × quantity.', defaultQty: 1, studioChange: 'the WC and the wash basin. The counter the basin sits on, the vanity unit, the taps and the flush plate keep their own material and colour', studioNote: 'Replaces the standard WC and basin in this room’s cost.' },
  { key: 'wood', label: 'Wood / laminate', change: 'the wood or laminate finish of wardrobes, cabinets and panelling', unit: 'sqft', priceLabel: '₹ per sq ft of finish', boqNote: 'Adds the finish over the front faces of the selected furniture.', studioChange: 'the finish of surfaces that are ALREADY wood or laminate on built-in wardrobes, cabinets, shelves, TV units and wall panels. A painted wall stays painted in its own colour. Doors, door frames, the floor, tables and chairs keep their own finish' },
  { key: 'counter', label: 'Countertop / stone', change: 'the countertop / vanity top stone', unit: 'rft', priceLabel: '₹ per running ft', boqNote: 'Adds the counter at this price × length.', defaultQty: 10 },
  { key: 'fabric', label: 'Curtains / fabric', change: 'the curtains and soft-furnishing fabric', unit: 'sqft', priceLabel: '₹ per sq ft (stitched & fixed)', boqNote: 'Replaces the curtain rate.' },
  { key: 'sofa', label: 'Sofa', change: 'the sofa. If image 1 has no sofa, leave the room as it is', unit: 'nos', priceLabel: '₹ per sofa', boqNote: 'Replaces the sofa in this room’s cost.', defaultQty: 1, replaces: (f) => /sofa/i.test(f.name) },
  { key: 'bed', label: 'Bed', change: 'the bed (frame, headboard and size). Side tables and the wall behind it stay as they are', unit: 'nos', priceLabel: '₹ per bed', boqNote: 'Replaces the bed in this room’s cost.', defaultQty: 1, replaces: (f) => f.category === 'bed' },
  { key: 'dining_table', label: 'Dining table', change: 'the dining table only. The chairs around it stay as they are', inOffice: { label: 'Table', change: 'the conference, meeting or pantry table only. The chairs around it stay as they are' }, unit: 'nos', priceLabel: '₹ per table', boqNote: 'Replaces the table in this room’s cost. Chairs are priced on their own.', defaultQty: 1, replaces: (f) => f.category === 'dining_table' },
  { key: 'chairs', label: 'Chairs', change: 'every dining, study or loose chair, one for one in the same places. Tables and sofas stay as they are', inOffice: { change: 'every office, meeting or visitor chair, one for one in the same places. Desks, tables and sofas stay as they are' }, unit: 'nos', priceLabel: '₹ per chair', boqNote: 'Replaces the chairs in this room’s cost.', defaultQty: 6, replaces: (f) => f.category === 'chair' },
  { key: 'rug', label: 'Rug', change: 'the rug on the floor, at the same place and size (if there is none, lay one under the main seating or the bed)', unit: 'nos', priceLabel: '₹ per rug', boqNote: 'Adds the rug to this room’s cost.', defaultQty: 1, replaces: () => false },
  { key: 'desk', label: 'Desk / workstation', change: 'the desks or workstations, one for one in the same places. Chairs, screens on the desks and storage stay as they are', unit: 'nos', priceLabel: '₹ per desk or desk cluster', boqNote: 'Replaces the desks in this room’s cost.', defaultQty: 1, office: true, replaces: (f) => f.category === 'study_table' && !/reception|printer/i.test(f.name) },
  { key: 'reception_counter', label: 'Reception counter', change: 'the reception counter only. The wall behind it, the logo and the chairs stay as they are', unit: 'nos', priceLabel: '₹ per counter', boqNote: 'Replaces the reception counter in this room’s cost.', defaultQty: 1, office: true, replaces: (f) => /reception counter/i.test(f.name) },
  { key: 'storage', label: 'Storage', change: 'the storage units (credenza, lockers, pedestals or filing cabinets), at the same places', unit: 'nos', priceLabel: '₹ per unit', boqNote: 'Replaces the storage units in this room’s cost.', defaultQty: 1, office: true, replaces: (f) => /credenza|locker|pedestal|filing cabinet/i.test(f.name) },
];

/** How many pieces a line of furniture stands for: "Task Chair ×16", "Dining Chairs (Set of 6)". */
const pieces = (f: Piece) => Number((/×\s*(\d+)\s*$/.exec(f.name) ?? /set of (\d+)/i.exec(f.name))?.[1] ?? 1);
/** The quantity to start from: what the room has now. */
export const startQty = (item: SampleItem, furniture: Piece[] = []) =>
  (item.key === 'sanitary' ? furniture.filter((f) => /^Toilet \/ WC ×/.test(f.name)).reduce((n, f) => n + pieces(f), 0) : item.replaces ? furniture.filter(item.replaces).reduce((n, f) => n + pieces(f), 0) : 0) || (item.defaultQty ?? 1);

const OFFICE_ROOM = /^(workstation|cabin|conference|board|reception|waiting|pantry|cafeteria|break_room|server|electrical|ahu|washroom)/;
/** neevv studio: the samples that make sense in a room, in the words of a home or an office. */
export function samplesFor(roomType: string, furniture: Piece[] = []): SampleItem[] {
  if (!OFFICE_ROOM.test(roomType)) return SAMPLE_ITEMS.filter((s) => !s.office);
  const wet = /washroom|pantry|cafeteria/.test(roomType);
  return SAMPLE_ITEMS.filter((s) =>
    s.key === 'rug' ? /reception|waiting|cabin/.test(roomType)
      : s.replaces ? furniture.some(s.replaces)
      : ['cp', 'wall_tiles', 'counter'].includes(s.key) ? wet
      : s.key === 'sanitary' ? /washroom/.test(roomType) : true)
    .map((s) => (s.inOffice ? { ...s, ...s.inOffice } : s));
}

/** neevv studio: standard bathroom pieces that a WC, basin or tap sample takes the place of. */
const FIXTURE: Record<string, RegExp> = { sanitary: /toilet|\bwc\b|wash basin/i, cp: /shower set/i };
export const fixtureReplaced = (samples: Record<string, { rate: number }> | undefined, f: Piece) =>
  f.category === 'bathroom_fixture' && Object.entries(FIXTURE).some(([k, re]) => (samples?.[k]?.rate ?? 0) > 0 && re.test(f.name));

/** The furniture samples of a room that have a price, and whether a standard piece is replaced by one. */
export function ownFurniture(samples?: Record<string, { label: string; rate: number; qty?: number }>) {
  const own = SAMPLE_ITEMS.filter((s) => s.replaces && (samples?.[s.key]?.rate ?? 0) > 0);
  return {
    replaced: (f: { name: string; category: string }) => own.some((s) => s.replaces!(f)),
    lines: own.map((s) => ({ item: s, label: samples![s.key].label, rate: samples![s.key].rate, qty: samples![s.key].qty ?? s.defaultQty ?? 1 })),
  };
}

export const sampleItem = (key: string) => SAMPLE_ITEMS.find((s) => s.key === key);
export const UNIT_LABEL: Record<SampleUnit, string> = { sqft: 'sq ft', rft: 'rft', nos: 'pcs', set: 'sets' };
