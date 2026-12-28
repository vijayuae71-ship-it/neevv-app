import { fixtureReplaced, ownFurniture, sampleItem } from './sampleSpecs';
import type {
  RoomInterior,
  Layout,
  InteriorDesignData,
  InteriorExecutionPhase,
  InteriorBOQItem,
  InteriorMoodBoard,
} from '../types';
import { STYLE_TEMPLATES } from './interiorTemplates';
import { wallTileBand, wallFinishIsTile, skirtingMm, cleanFinishName } from './interiorSpecs';

/* ================================================================
   CURRENCY FORMATTER
   ================================================================ */

const inrFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatINR(amount: number): string {
  return inrFormat.format(amount);
}

/* ================================================================
   ROOM AREA HELPERS
   ================================================================ */

/** Get room area in sqft from the layout. Falls back to estimate if room not found. */
function getRoomAreaSqFt(roomId: string, layout: Layout): number {
  for (const fl of layout.floors) {
    for (const room of fl.rooms) {
      if (room.id === roomId) {
        // room.width and room.depth are in metres (clear size when known: what gets tiled and painted)
        const dm = CLEAR?.[roomId] ?? room;
        const areaSqM = dm.width * dm.depth;
        return areaSqM * 10.7639; // convert to sqft
      }
    }
  }
  return 120; // default fallback ~11 sqm
}

/** Finished (clear) room sizes in metres, when the caller has them from the drawing engine. */
export type ClearDims = Record<string, { width: number; depth: number }>;
let CLEAR: ClearDims | undefined;

/** Interior budget levels. Applies to interior finishes and furniture only, never to the building BOQ. */
export type InteriorBudget = 'economy' | 'standard' | 'premium' | 'luxury';
/** Standard is the current rate list. Premium is 12% above Standard, Luxury is 15% above Premium, Economy is 10% below Standard. */
export const BUDGET_RATE_FACTOR: Record<InteriorBudget, number> = {
  economy: 0.9,
  standard: 1,
  premium: 1.12,
  luxury: 1.12 * 1.15,
};
let BUDGET: InteriorBudget = 'standard';

function getRoomDimensionsM(roomId: string, layout: Layout): { width: number; depth: number } {
  if (CLEAR?.[roomId]) return CLEAR[roomId];
  for (const fl of layout.floors) {
    for (const room of fl.rooms) {
      if (room.id === roomId) {
        return { width: room.width, depth: room.depth };
      }
    }
  }
  return { width: 3.5, depth: 3.2 };
}

function getRoomPerimeterFt(roomId: string, layout: Layout): number {
  const dim = getRoomDimensionsM(roomId, layout);
  return (2 * (dim.width + dim.depth)) * 3.28084;
}

/** Assume 10 ft (3.05 m) floor-to-floor height, deduct 1.5 ft for openings per running ft of wall */
function getWallAreaSqFt(roomId: string, layout: Layout, ceilingHeightMM: number): number {
  const perimeterFt = getRoomPerimeterFt(roomId, layout);
  const heightFt = (ceilingHeightMM / 304.8); // mm to ft
  const grossWallArea = perimeterFt * heightFt;
  // Deduct ~15% for doors/windows
  return grossWallArea * 0.85;
}

/* ================================================================
   EXECUTION PLAN
   ================================================================ */

interface PhaseTemplate {
  id: string;
  phase: string;
  description: string;
  trade: string;
  durationDays: number;
  dependencies: string[];
  materials: string[];
  costPctOfTotal: number; // rough % of total interior cost
}

const PHASE_TEMPLATES: PhaseTemplate[] = [
  {
    id: 'P1',
    phase: 'Site Preparation & Demolition',
    description: 'Remove existing finishes, debris clearance, site protection',
    trade: 'Civil',
    durationDays: 3,
    dependencies: [],
    materials: ['Demolition tools', 'Debris bags', 'Protective sheets'],
    costPctOfTotal: 0.03,
  },
  {
    id: 'P2',
    phase: 'Civil Modifications',
    description: 'Wall niches, platforms, partition walls, waterproofing',
    trade: 'Civil',
    durationDays: 5,
    dependencies: ['P1'],
    materials: ['Bricks', 'Cement', 'Sand', 'Waterproofing compound'],
    costPctOfTotal: 0.06,
  },
  {
    id: 'P3',
    phase: 'Electrical First Fix',
    description: 'Conduit laying, wiring, switch board boxes, AC points',
    trade: 'Electrician',
    durationDays: 7,
    dependencies: ['P2'],
    materials: ['PVC conduits', 'Copper wiring', 'MCBs', 'DB boxes'],
    costPctOfTotal: 0.07,
  },
  {
    id: 'P4',
    phase: 'Plumbing First Fix',
    description: 'Hot/cold water lines, drainage, gas pipeline rough-in',
    trade: 'Plumber',
    durationDays: 5,
    dependencies: ['P2'],
    materials: ['CPVC pipes', 'SWR pipes', 'Fittings', 'Valves'],
    costPctOfTotal: 0.05,
  },
  {
    id: 'P5',
    phase: 'False Ceiling Framework',
    description: 'GI channel framework, peripheral and full false-ceiling grids',
    trade: 'Carpenter',
    durationDays: 5,
    dependencies: ['P3', 'P4'],
    materials: ['GI channels', 'Screws', 'Hangers', 'Gypsum / POP boards'],
    costPctOfTotal: 0.06,
  },
  {
    id: 'P6',
    phase: 'False Ceiling Finishing',
    description: 'POP / gypsum board fixing, sanding, and cove detailing',
    trade: 'POP Worker',
    durationDays: 4,
    dependencies: ['P5'],
    materials: ['POP powder', 'Gypsum boards', 'Mesh tape', 'Sandpaper'],
    costPctOfTotal: 0.04,
  },
  {
    id: 'P7',
    phase: 'Wall Putty & Primer',
    description: 'Wall putty application (2 coats), sanding, primer coat',
    trade: 'Painter',
    durationDays: 5,
    dependencies: ['P6'],
    materials: ['Wall putty', 'Primer', 'Sandpaper', 'Rollers'],
    costPctOfTotal: 0.04,
  },
  {
    id: 'P8',
    phase: 'Flooring & Tiling',
    description: 'Floor tile / marble / laminate laying, bathroom wall tiling, kitchen dado',
    trade: 'Tiling',
    durationDays: 8,
    dependencies: ['P7'],
    materials: ['Tiles / Marble / Laminate', 'Tile adhesive', 'Grout', 'Spacers'],
    costPctOfTotal: 0.12,
  },
  {
    id: 'P9',
    phase: 'Woodwork Installation',
    description: 'Wardrobe, kitchen cabinets, TV units, shoe racks, all custom woodwork',
    trade: 'Carpenter',
    durationDays: 12,
    dependencies: ['P8'],
    materials: ['Plywood / MDF', 'Laminates', 'Edge bands', 'Hinges', 'Channels'],
    costPctOfTotal: 0.25,
  },
  {
    id: 'P10',
    phase: 'Countertop Installation',
    description: 'Kitchen countertop, vanity counters, window sills',
    trade: 'Mason',
    durationDays: 3,
    dependencies: ['P9'],
    materials: ['Granite / Quartz slab', 'Adhesive', 'Sealant'],
    costPctOfTotal: 0.04,
  },
  {
    id: 'P11',
    phase: 'Painting – 2 Coats',
    description: 'Final wall paint (2 coats), ceiling paint, accent walls, texture',
    trade: 'Painter',
    durationDays: 6,
    dependencies: ['P9'],
    materials: ['Premium emulsion paint', 'Texture paint', 'Brushes', 'Rollers'],
    costPctOfTotal: 0.06,
  },
  {
    id: 'P12',
    phase: 'Electrical Second Fix',
    description: 'Switch plates, light fixtures, fans, exhaust, AC indoor units',
    trade: 'Electrician',
    durationDays: 4,
    dependencies: ['P11'],
    materials: ['Switches', 'Light fixtures', 'Fans', 'AC brackets'],
    costPctOfTotal: 0.05,
  },
  {
    id: 'P13',
    phase: 'Plumbing Second Fix',
    description: 'CP fittings, taps, shower, WC installation, kitchen sink',
    trade: 'Plumber',
    durationDays: 3,
    dependencies: ['P11'],
    materials: ['CP fittings', 'Taps', 'Shower set', 'WC', 'Kitchen sink'],
    costPctOfTotal: 0.05,
  },
  {
    id: 'P14',
    phase: 'Hardware & Accessories',
    description: 'Handles, locks, soft-close fittings, curtain tracks, mirrors',
    trade: 'Carpenter',
    durationDays: 3,
    dependencies: ['P12', 'P13'],
    materials: ['Handles', 'Locks', 'Soft-close hinges', 'Curtain tracks', 'Mirrors'],
    costPctOfTotal: 0.05,
  },
  {
    id: 'P15',
    phase: 'Deep Cleaning & Handover',
    description: 'Professional deep cleaning, snagging, final inspection',
    trade: 'Housekeeping',
    durationDays: 2,
    dependencies: ['P14'],
    materials: ['Cleaning supplies'],
    costPctOfTotal: 0.03,
  },
];

const WET_WORK = new Set(['P4', 'P10', 'P13']);
const WET_ROOM = /kitchen|toilet|bath|wash|pantry|cafeteria|utility|laundry/;

function resolveStartDays(templates: PhaseTemplate[]): Map<string, number> {
  const starts = new Map<string, number>();

  function resolve(id: string): number {
    if (starts.has(id)) return starts.get(id)!;
    const tmpl = templates.find((t) => t.id === id)!;
    if (tmpl.dependencies.length === 0) {
      starts.set(id, 1);
      return 1;
    }
    let maxEnd = 0;
    for (const dep of tmpl.dependencies) {
      const depTmpl = templates.find((t) => t.id === dep)!;
      const depStart = resolve(dep);
      const depEnd = depStart + depTmpl.durationDays;
      if (depEnd > maxEnd) maxEnd = depEnd;
    }
    starts.set(id, maxEnd);
    return maxEnd;
  }

  for (const t of templates) resolve(t.id);
  return starts;
}

export function generateExecutionPlan(
  rooms: RoomInterior[],
  /** no kitchen, bathroom or pantry: leave out the countertop and plumbing work */
  dry = false,
): { phases: InteriorExecutionPhase[]; totalDays: number } {
  const roomCount = rooms.length;
  const hasBathroom = rooms.some(r => r.roomType === 'bathroom');
  const hasKitchen = rooms.some(r => r.roomType === 'kitchen');

  // Scale durations based on room count — base for 1 room, +increment per additional room
  // A single bathroom should be ~15-18 days, full house (8 rooms) ~45-55 days
  const scaledTemplates: PhaseTemplate[] = PHASE_TEMPLATES.map(tmpl => {
    let baseDays: number;
    let perRoomExtra: number;
    switch (tmpl.id) {
      case 'P1': baseDays = 1; perRoomExtra = 0.15; break; // Site prep: 1-2 days
      case 'P2': baseDays = 2; perRoomExtra = 0.2; break; // Civil mods: 2-4 days
      case 'P3': baseDays = 2; perRoomExtra = 0.4; break; // Electrical 1st: 2-5 days
      case 'P4': baseDays = hasBathroom || hasKitchen ? 2 : 1; perRoomExtra = 0.25; break; // Plumbing 1st: 1-3 days
      case 'P5': baseDays = 1; perRoomExtra = 0.3; break; // False ceiling frame: 1-3 days
      case 'P6': baseDays = 1; perRoomExtra = 0.2; break; // False ceiling finish: 1-3 days
      case 'P7': baseDays = 2; perRoomExtra = 0.25; break; // Putty & primer: 2-4 days
      case 'P8': baseDays = hasBathroom ? 3 : 2; perRoomExtra = 0.5; break; // Flooring: 2-6 days
      case 'P9': baseDays = hasKitchen ? 4 : 2; perRoomExtra = 0.7; break; // Woodwork: 2-7 days
      case 'P10': baseDays = hasKitchen ? 2 : 1; perRoomExtra = 0.1; break; // Countertop: 1-2 days
      case 'P11': baseDays = 2; perRoomExtra = 0.3; break; // Painting: 2-4 days
      case 'P12': baseDays = 1; perRoomExtra = 0.2; break; // Electrical 2nd: 1-3 days
      case 'P13': baseDays = hasBathroom || hasKitchen ? 2 : 1; perRoomExtra = 0.1; break; // Plumbing 2nd: 1-2 days
      case 'P14': baseDays = 1; perRoomExtra = 0.15; break; // Hardware: 1-2 days
      case 'P15': baseDays = 1; perRoomExtra = 0.05; break; // Cleaning: 1-1 days
      default: baseDays = tmpl.durationDays; perRoomExtra = 0; break;
    }
    const scaledDuration = Math.max(1, Math.round(baseDays + perRoomExtra * (roomCount - 1)));
    return { ...tmpl, durationDays: scaledDuration };
  }).filter((t) => !dry || !WET_WORK.has(t.id))
    .map((t) => (dry ? { ...t, dependencies: t.dependencies.filter((d) => !WET_WORK.has(d)) } : t));

  const starts = resolveStartDays(scaledTemplates);

  const roughTotalForProportions = rooms.length * 150000;

  const phases: InteriorExecutionPhase[] = scaledTemplates.map((tmpl) => ({
    id: tmpl.id,
    phase: tmpl.phase,
    description: tmpl.description,
    trade: tmpl.trade,
    durationDays: tmpl.durationDays,
    startDay: starts.get(tmpl.id)!,
    dependencies: tmpl.dependencies,
    materials: tmpl.materials,
    estimatedCost: Math.round(roughTotalForProportions * tmpl.costPctOfTotal),
  }));

  const totalDays = phases.reduce(
    (max, p) => Math.max(max, p.startDay + p.durationDays - 1),
    0,
  );

  return { phases, totalDays };
}

/* ================================================================
   INTERIOR BOQ GENERATION
   ================================================================ */

export function generateInteriorBOQ(
  rooms: RoomInterior[],
  layout: Layout,
  clear?: ClearDims,
  budget: InteriorBudget = 'standard',
  /** neevv studio: a WC, basin or tap sample takes the place of the standard pieces */
  studio = false,
): {
  items: InteriorBOQItem[];
  total: number;
  breakdown: InteriorDesignData['costBreakdown'];
} {
  CLEAR = clear;
  BUDGET = budget;
  try { return interiorBOQ(rooms, layout, studio); } finally { CLEAR = undefined; BUDGET = 'standard'; }
}
function interiorBOQ(
  rooms: RoomInterior[],
  layout: Layout,
  studio: boolean,
): {
  items: InteriorBOQItem[];
  total: number;
  breakdown: InteriorDesignData['costBreakdown'];
} {
  const items: InteriorBOQItem[] = [];
  let sno = 0;

  const breakdown: InteriorDesignData['costBreakdown'] = {
    civil: 0,
    falseCeiling: 0,
    flooring: 0,
    woodwork: 0,
    painting: 0,
    electrical: 0,
    plumbing: 0,
    hardware: 0,
    furnishing: 0,
    miscellaneous: 0,
  };

  function addItem(
    category: InteriorBOQItem['category'],
    description: string,
    room: string,
    quantity: number,
    unit: string,
    rate: number,
    remark?: string,
    fixedRate = false,
  ): void {
    sno += 1;
    // Customer sample prices are used exactly as entered; standard rates follow the budget multiplier.
    const appliedRate = fixedRate ? rate : rate * BUDGET_RATE_FACTOR[BUDGET];
    const amount = Math.round(quantity * appliedRate);
    items.push({ sno, category, description, room, quantity: Math.round(quantity * 100) / 100, unit, rate: Math.round(appliedRate * 100) / 100, amount, remark });

    // Accumulate in breakdown
    switch (category) {
      case 'civil': breakdown.civil += amount; break;
      case 'false_ceiling': breakdown.falseCeiling += amount; break;
      case 'flooring': breakdown.flooring += amount; break;
      case 'woodwork': breakdown.woodwork += amount; break;
      case 'painting': breakdown.painting += amount; break;
      case 'electrical': breakdown.electrical += amount; break;
      case 'plumbing': breakdown.plumbing += amount; break;
      case 'hardware': breakdown.hardware += amount; break;
      case 'furnishing': breakdown.furnishing += amount; break;
      case 'miscellaneous': breakdown.miscellaneous += amount; break;
    }
  }

  for (const room of rooms) {
    const areaSqFt = getRoomAreaSqFt(room.roomId, layout);
    const perimeterFt = getRoomPerimeterFt(room.roomId, layout);
    const wallArea = getWallAreaSqFt(room.roomId, layout, room.ceilingHeight);
    const roomLabel = room.roomName;
    // customer's own samples (photo + quoted price) override the default rates
    const smp = (k: string) => { const x = room.samples?.[k]; return x && x.rate > 0 ? x : undefined; };
    const smpName = (k: string, fallback: string) => `${fallback} — your sample: ${smp(k)!.label || sampleItem(k)?.label}`;

    /* ---------- 1. CIVIL ---------- */
    if (room.specialFeatures.length > 0) {
      const civilFeatures = room.specialFeatures.filter(
        (f) => f.includes('niche') || f.includes('platform') || f.includes('partition'),
      );
      if (civilFeatures.length > 0) {
        const civilRate = 1000; // ₹/sqft
        const civilArea = civilFeatures.length * 15; // ~15 sqft per feature
        addItem('civil', `Civil modifications — ${civilFeatures.join(', ')}`, roomLabel, civilArea, 'sqft', civilRate);
      }
    }

    /* ---------- 2. FALSE CEILING ---------- */
    if (smp('ceiling')) {
      const full = room.ceilingType === 'false_ceiling_full' || room.ceilingType === 'plain' || room.ceilingType === 'wooden_ceiling';
      addItem('false_ceiling', smpName('ceiling', 'False ceiling'), roomLabel, full ? areaSqFt : areaSqFt * 0.6, 'sqft', smp('ceiling')!.rate, 'Customer sample price', true);
    } else if (room.ceilingType !== 'plain') {
      let ceilingArea: number;
      let ceilingRate: number;
      let ceilingDesc: string;

      if (room.ceilingType === 'false_ceiling_peripheral') {
        ceilingArea = areaSqFt * 0.6;
        ceilingRate = 75;
        ceilingDesc = 'Peripheral false ceiling (POP/Gypsum)';
      } else if (room.ceilingType === 'false_ceiling_full') {
        ceilingArea = areaSqFt;
        ceilingRate = 85;
        ceilingDesc = 'Full false ceiling (POP/Gypsum)';
      } else {
        // wooden_ceiling
        ceilingArea = areaSqFt;
        ceilingRate = 150;
        ceilingDesc = 'Wooden panel false ceiling';
      }

      addItem('false_ceiling', ceilingDesc, roomLabel, ceilingArea, 'sqft', ceilingRate);
    }

    /* ---------- 3. FLOORING ---------- */
    if (smp('floor')) addItem('flooring', smpName('floor', 'Flooring'), roomLabel, areaSqFt, 'sqft', smp('floor')!.rate, 'Customer sample price', true);
    else addItem(
      'flooring',
      `${room.flooring.name} — ${room.flooring.finish}`,
      roomLabel,
      areaSqFt,
      'sqft',
      room.flooring.ratePerUnit,
    );
    // Skirting (none where the walls are tiled down to the floor)
    const skirtH = skirtingMm(room);
    if (skirtH > 0) addItem('flooring', `Skirting (${skirtH} mm)`, roomLabel, perimeterFt, 'rft', Math.round(65 * Math.max(0.75, skirtH / 100)), 'Matching skirting');

    /* ---------- 4. WOODWORK ---------- */
    const own = ownFurniture(room.samples);
    for (const furn of room.furniture) {
      // Only explicitly selected essentials enter the initial estimate.
      // A user can opt into any upgrade by setting defaultSelected to true.
      if (furn.defaultSelected !== true || own.replaced(furn) || (studio && fixtureReplaced(room.samples, furn))) continue;
      addItem('woodwork', furn.name, roomLabel, 1, 'nos', furn.estimatedCost, furn.material);
    }
    for (const o of own.lines) addItem('furnishing', `${o.label} (your sample)`, roomLabel, o.qty, 'nos', o.rate, 'Customer sample price', true);
    if (smp('wood')) {
      const faces = room.furniture.filter(f => f.defaultSelected === true && f.category !== 'bathroom_fixture')
        .reduce((sum, f) => sum + (f.widthMM * f.heightMM) / 92903, 0);
      if (faces > 0) addItem('woodwork', smpName('wood', 'Wood / laminate finish'), roomLabel, faces, 'sqft', smp('wood')!.rate, 'Front faces of the selected furniture', true);
    }
    if (smp('counter')) addItem('woodwork', smpName('counter', 'Countertop'), roomLabel, smp('counter')!.qty ?? 10, 'rft', smp('counter')!.rate, 'Customer sample price', true);

    /* ---------- 5. PAINTING ---------- */
    // Wall tiles to the chosen height (bath default 2100, kitchen dado counter→1500), paint on the rest of the wall
    const band = wallTileBand(room);
    const tileArea = band ? getWallAreaSqFt(room.roomId, layout, band.toMm) - getWallAreaSqFt(room.roomId, layout, band.fromMm) : 0;
    if (band && tileArea > 0) {
      const tileIsFinish = wallFinishIsTile(room);
      addItem('flooring', `Wall tiles ${band.full ? 'full height' : `to ${band.toMm} mm`}${band.fromMm ? ` (from counter ${band.fromMm} mm)` : ''} — ${tileIsFinish ? cleanFinishName(room.wallFinish.name) : 'ceramic 300×600'}`,
        roomLabel, tileArea, 'sqft', smp('wall_tiles')?.rate ?? (tileIsFinish ? room.wallFinish.ratePerUnit : 110), smp('wall_tiles') ? `Your sample: ${smp('wall_tiles')!.label}` : 'Tile, adhesive, grout and laying', !!smp('wall_tiles'));
    }
    const paintArea = Math.max(0, wallArea - tileArea);
    if (paintArea > 1) {
      const tileIsFinish = wallFinishIsTile(room);
      addItem('painting', smp('paint') ? smpName('paint', 'Wall paint') : tileIsFinish ? 'Wall paint above tiles (emulsion)' : `Wall finish — ${room.wallFinish.name}`, roomLabel, paintArea, 'sqft', smp('paint')?.rate ?? (tileIsFinish ? 22 : room.wallFinish.ratePerUnit), undefined, !!smp('paint'));
    }
    if (smp('feature_wall')) {
      const r0 = layout.floors.flatMap(f => f.rooms).find(r => r.id === room.roomId);
      const longFt = r0 ? Math.max(r0.width, r0.depth) * 3.281 : Math.sqrt(areaSqFt);
      addItem('painting', smpName('feature_wall', 'Feature wall'), roomLabel, longFt * (room.ceilingHeight > 1500 ? room.ceilingHeight / 304.8 : 9), 'sqft', smp('feature_wall')!.rate, 'One long wall × ceiling height', true);
    }
    // Ceiling paint (if plain ceiling or extra coat on false ceiling)
    const ceilingPaintRate = 18;
    addItem('painting', 'Ceiling paint', roomLabel, areaSqFt, 'sqft', ceilingPaintRate);

    /* ---------- 6. ELECTRICAL ---------- */
    const ep = room.electricalPoints;
    const elecItems: { desc: string; qty: number; rate: number }[] = [
      { desc: 'Switch points', qty: ep.switches, rate: 350 },
      { desc: 'Socket points', qty: ep.sockets, rate: 450 },
      { desc: 'Light points', qty: ep.lightPoints, rate: 650 },
      { desc: 'Fan points', qty: ep.fanPoints, rate: 550 },
      { desc: 'AC points', qty: ep.acPoints, rate: 2500 },
      { desc: 'Data points', qty: ep.dataPoints, rate: 850 },
    ];
    for (const ei of elecItems) {
      if (ei.qty > 0) {
        addItem('electrical', ei.desc, roomLabel, ei.qty, 'nos', ei.rate);
      }
    }
    if (smp('lights')) addItem('electrical', smpName('lights', 'Decorative light fittings'), roomLabel, smp('lights')!.qty ?? 1, 'nos', smp('lights')!.rate, 'Customer sample price', true);

    /* ---------- 7. PLUMBING ---------- */
    if (room.roomType === 'bathroom') {
      addItem('plumbing', smp('cp') ? smpName('cp', 'CP fittings') : 'CP fittings & fixtures (bathroom)', roomLabel, 1, 'set', smp('cp')?.rate ?? 25000, 'Includes taps, shower, diverter, health faucet', !!smp('cp'));
    } else if (room.roomType === 'kitchen') {
      addItem('plumbing', smp('cp') ? smpName('cp', 'Kitchen sink fittings') : 'Kitchen sink + fittings', roomLabel, 1, 'set', smp('cp')?.rate ?? 12000, 'SS sink with tap and accessories', !!smp('cp'));
    } else if (smp('cp')) addItem('plumbing', smpName('cp', 'CP fittings'), roomLabel, 1, 'set', smp('cp')!.rate, undefined, true);
    if (smp('sanitary')) addItem('plumbing', smpName('sanitary', 'WC + basin'), roomLabel, smp('sanitary')!.qty ?? 1, 'set', smp('sanitary')!.rate, 'Customer sample price', true);

    /* ---------- 8. HARDWARE ---------- */
    const hardwareCost =
      room.roomType === 'bathroom' ? 3500 :
      5000;
    addItem('hardware', 'Handles, hinges, soft-close channels, locks', roomLabel, 1, 'lot', hardwareCost);

    /* ---------- 9. FURNISHING ---------- */
    if (room.roomType === 'living' || room.roomType === 'bedroom' || room.roomType === 'master_bedroom') {
      // Curtains for bedrooms & living
      const curtainArea = perimeterFt * 0.25 * 8; // ~25% of perimeter has windows, 8 ft drop
      const curtainRate = smp('fabric')?.rate ?? 750;
      addItem('furnishing', smp('fabric') ? smpName('fabric', 'Curtains') : 'Curtains & blinds', roomLabel, curtainArea, 'sqft', curtainRate, undefined, !!smp('fabric'));
    }
  }

  /* ---------- 10. MISCELLANEOUS (5% contingency) ---------- */
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const contingency = Math.round(subtotal * 0.05);
  sno += 1;
  items.push({
    sno,
    category: 'miscellaneous',
    description: 'Contingency & miscellaneous (5%)',
    room: 'All',
    quantity: 1,
    unit: 'lot',
    rate: contingency,
    amount: contingency,
    remark: '5% of subtotal',
  });
  breakdown.miscellaneous += contingency;

  const total = subtotal + contingency;

  return { items, total, breakdown };
}

/* ================================================================
   MAIN FUNCTION
   ================================================================ */

export function generateInteriorDesign(
  rooms: RoomInterior[],
  layout: Layout,
  clear?: ClearDims,
  budget: InteriorBudget = 'standard',
  /** neevv studio: the work plan lists only the work these rooms need */
  onlyNeeded = false,
): InteriorDesignData {
  // Collect unique style moodboards
  const uniqueStyles = new Set(rooms.map((r) => r.style));
  const moodBoards: InteriorMoodBoard[] = Array.from(uniqueStyles).map(
    (s) => STYLE_TEMPLATES[s],
  );

  // Execution plan
  const typeOf = new Map(layout.floors.flatMap((f) => f.rooms).map((r) => [r.id, String(r.type)]));
  const dry = onlyNeeded && !rooms.some((r) => WET_ROOM.test(`${r.roomType} ${typeOf.get(r.roomId) ?? ''}`));
  const { phases, totalDays } = generateExecutionPlan(rooms, dry);

  // BOQ
  const { items: boqItems, total: totalCost, breakdown } = generateInteriorBOQ(rooms, layout, clear, budget, onlyNeeded);

  // Update execution plan costs proportionally based on actual total
  const pct = (id: string) => PHASE_TEMPLATES.find((t) => t.id === id)!.costPctOfTotal;
  const listed = dry ? phases.reduce((sum, p) => sum + pct(p.id), 0) : 1; // the jobs listed carry the whole cost
  for (const phase of phases) phase.estimatedCost = Math.round((totalCost * pct(phase.id)) / listed);

  return {
    rooms,
    moodBoards,
    executionPlan: phases,
    totalDurationDays: totalDays,
    boqItems,
    totalCost,
    costBreakdown: breakdown,
  };
}
