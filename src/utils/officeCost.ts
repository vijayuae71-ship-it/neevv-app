import { estimateLayoutBOQ } from './projectEstimate';
import type { BOQ, BOQLineItem, InteriorDesignData, Layout, OfficeRequirements, ProjectRequirements, RoomInterior } from '../types';
import { calculateOfficeBOQ, type OfficeBOQLineItem } from './officeBoqCalculator';
import { finalRooms, fitInterior, startInterior, type InteriorChoices } from './interiorChoices';
import { generateInteriorDesign } from './interiorCalculator';
import { roomClearM } from './drawingEngine';
import { desksThatFit, fitOffice } from './fitOffice';
import { computeOfficeLayout } from './computeOfficeLayout';
import type { Takeoff } from './quantityTakeoff';

/**
 * neevv studio: one cost for an office. Three lists price parts of the same work: the building BOQ, the office fit-out
 * estimate and the interior cost of the rooms. Here each job is counted once, and what was left out is listed with the reason.
 * Every quantity and rate is the engines' own; only the choice of list is made here.
 */
export interface CostRow { name: string; quantity: number; unit: string; rate: number; amount: number; note?: string }
export interface OfficePart { id: string; name: string; items: CostRow[]; sum: number }
export interface OfficeCost {
  /** the building BOQ without the jobs that the rooms and the fit-out already hold */
  building: BOQ;
  parts: OfficePart[];
  /** the rooms are the architect's own choices, not the estimate */
  chosen: boolean;
  leftOut: { from: string; why: string; name: string; amount: number }[];
  total: number;
  /** the building's allowance for the unexpected, in percent */
  reservePct: number;
  /** everything except the building */
  fitout: number; fitoutPerSqFt: number;
}

const SQFT = 10.7639;
/** The office brief in the shape the drawing, structure and BOQ engines take. */
export const officeAsProject = (o: OfficeRequirements): ProjectRequirements => ({
  city: o.city, state: o.state, plotWidthFt: o.plotWidthFt, plotDepthFt: o.plotDepthFt, facing: o.facing,
  vastuCompliance: false, parkingType: o.parkingType, budget: o.budget, architecturalStyle: 'modern_minimalist',
  floors: o.floors.map((f) => ({ floorLabel: f.floorLabel, desks: f.workstations, bedrooms: 0, halls: 0, kitchens: 0, hasDining: false, hasPuja: false })),
});
/** The office as the plan has it. The brief can ask for more rooms and desks than fit the plot. */
export function planProgram(layout: Layout, o: OfficeRequirements): OfficeRequirements {
  const floors = o.floors.map((f, i) => {
    const n = (...types: string[]) => (layout.floors[i]?.rooms ?? []).filter((r) => types.includes(r.type as string)).length;
    return { ...f, workstations: seatsOn(layout, o, i),
      managerCabins: n('cabin_manager'), directorCabins: n('cabin_director'), mdCabin: n('cabin_md') > 0,
      conferenceSmall: n('conference_small'), conferenceLarge: n('conference_large'), boardRoom: n('board_room') > 0,
      hasReception: n('reception') > 0, hasPantry: n('pantry') > 0, hasCafeteria: n('cafeteria') > 0, hasServerRoom: n('server_room') > 0, hasBreakRoom: n('break_room') > 0 };
  });
  return { ...o, floors, employeeCount: floors.reduce((s, f) => s + f.workstations + f.managerCabins + f.directorCabins + (f.mdCabin ? 1 : 0), 0) };
}
const seats = new WeakMap<Layout, Map<string, number>>();
/** Desks as the furniture sheet draws them, not an estimate from the floor area. */
function seatsOn(layout: Layout, o: OfficeRequirements, floor: number): number {
  const known = seats.get(layout) ?? new Map<string, number>(), asked = o.floors[floor].workstations, key = `${floor} ${asked}`;
  if (!known.has(key)) known.set(key, desksThatFit(layout, officeAsProject(o), floor, asked));
  seats.set(layout, known);
  return known.get(key)!;
}

/** Rooms and desks of the brief that this plan has no space for, in the client's words. */
export function notFitted(layout: Layout, o: OfficeRequirements): string[] {
  const fit = planProgram(layout, o).floors;
  return o.floors.flatMap((f, i) => {
    const p = fit[i], short = (asked: number, got: number, one: string, many = `${one}s`) => (asked > got ? [asked - got === 1 ? (asked === 1 ? one : `1 of ${asked} ${many}`) : asked - got === asked ? `${asked} ${many}` : `${asked - got} of ${asked} ${many}`] : []);
    const lost = (asked: boolean, got: boolean, name: string) => (asked && !got ? [name] : []);
    const list = [
      ...short(f.workstations, p.workstations, 'desk'), ...lost(f.mdCabin, p.mdCabin, 'MD cabin'), ...short(f.directorCabins, p.directorCabins, 'director cabin'), ...short(f.managerCabins, p.managerCabins, 'manager cabin'),
      ...lost(f.boardRoom, p.boardRoom, 'board room'), ...short(f.conferenceSmall, p.conferenceSmall, 'small meeting room'), ...short(f.conferenceLarge, p.conferenceLarge, 'large meeting room'),
      ...lost(f.hasReception, p.hasReception, 'reception'), ...lost(f.hasPantry, p.hasPantry, 'pantry'), ...lost(f.hasCafeteria, p.hasCafeteria, 'cafeteria'), ...lost(f.hasServerRoom, p.hasServerRoom, 'server room'), ...lost(f.hasBreakRoom, p.hasBreakRoom, 'break room'),
    ];
    return list.length && o.floors.length > 1 ? [`${f.floorLabel}: ${list.join(', ')}`] : list;
  });
}
export const planSeats = (layout: Layout, o: OfficeRequirements) => planProgram(layout, o).floors.reduce((s, f) => s + f.workstations, 0);

/** The furnished rooms: the architect's choices, or the standard ones until then. `data` is their cost, once they are chosen. */
export function officeRooms(choices: InteriorChoices | null, layout: Layout, req: ProjectRequirements): { rooms: RoomInterior[]; data: InteriorDesignData | null } {
  const own = fitInterior(choices, layout, 'office_design'), kept = fitOffice(own ?? startInterior(layout, 'office_design', 'modern_minimalist'), layout, req);
  const rooms = finalRooms(kept);
  return { rooms, data: own?.done ? generateInteriorDesign(rooms, layout, roomClearM(layout, req), req.budget, true) : null };
}

/** The plans for a brief. On a narrow plot the three ways of planning can come out the same, and then it is shown once. */
export function officePlans(o: OfficeRequirements): Layout[] {
  const seen = new Set<string>();
  return computeOfficeLayout(o).layouts.filter((l) => {
    const key = JSON.stringify(l.floors.map((f) => f.rooms.map((r) => [r.name, r.x, r.y, r.width, r.depth])));
    const usable = planProgram(l, o).floors.some((f) => f.workstations + f.managerCabins + f.directorCabins + f.conferenceSmall + f.conferenceLarge > 0 || f.mdCabin || f.boardRoom);
    return usable && !seen.has(key) && !!seen.add(key);
  });
}

const CABINS = ['cabin_md', 'cabin_director', 'cabin_manager'], MEETING = ['conference_small', 'conference_large', 'board_room'];
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What sets each plan apart, read from the plans themselves. */
export function officeFacts(layouts: Layout[], o: OfficeRequirements): { letter: string; title: string; why: string; notFitted: string[] }[] {
  const area = (l: Layout, types: string[]) => l.floors.reduce((s, f) => s + f.rooms.filter((r) => types.includes(r.type as string)).reduce((a, r) => a + r.width * r.depth, 0), 0);
  const count = (l: Layout, types: string[]) => l.floors.reduce((s, f) => s + f.rooms.filter((r) => types.includes(r.type as string)).length, 0);
  const tests: [string, (l: Layout) => number][] = [['Most desks', (l) => planSeats(l, o)], ['Largest meeting rooms', (l) => area(l, MEETING)], ['Largest cabins', (l) => area(l, CABINS)], ['Largest work area', (l) => area(l, ['workstation_open'])]];
  const taken = new Set<string>();
  return layouts.map((l, i) => {
    // a clear lead only: 5% more than every other plan
    const lead = tests.find(([name, of]) => layouts.length > 1 && !taken.has(name) && of(l) > 0 && layouts.every((x) => x === l || of(l) > of(x) * 1.05));
    const title = lead?.[0] ?? (layouts.length === 1 ? 'The plan that fits' : taken.has('Balanced') ? 'Another arrangement' : 'Balanced');
    taken.add(title);
    const has = [many(planSeats(l, o), 'desk'), ...([[CABINS, 'cabin'], [MEETING, 'meeting room']] as [string[], string][]).filter(([t]) => count(l, t)).map(([t, n]) => many(count(l, t), n))];
    return { letter: String.fromCharCode(65 + i), title, why: `${has.join(', ')}.`, notFitted: notFitted(l, o) };
  });
}

/** The office cost of a plan before it is chosen. */
export function estimateOffice(layout: Layout, o: OfficeRequirements): number | null {
  const boq = estimateLayoutBOQ(layout, officeAsProject(o));
  return boq && officeCost(layout, o, boq, null).total;
}

const PARTS: [string, string, OfficeBOQLineItem['category'][]][] = [
  ['rooms', 'Rooms: finishes and furniture', ['furniture', 'ceiling', 'flooring', 'painting']],
  ['hvac', 'Air conditioning', ['hvac']], ['electrical', 'Power and lights', ['electrical']],
  ['data', 'Data and network', ['data_network']], ['fire', 'Fire safety', ['fire_safety']], ['plumbing', 'Pantry and washroom fittings', ['plumbing']],
  ['signage', 'Signs', ['signage']], ['other', 'Site preparation and handover', ['civil', 'misc']],
];
// fit-out jobs for doing up an existing building; here the building is new
const OLD_BUILDING = /^(Demolition|Wall Levelling|Core Cutting|Ceiling Tile Replacement)/;
// fit-out jobs that the room choices hold in detail
const IN_ROOMS = /^(CP Fixtures|Pantry Sink|Wall Putty|Ceiling Paint)/;
// building jobs that an office does in its fit-out
const FLOORS = /^(Vitrified Tile Flooring|Anti-?Skid)/i, SKIRTING = /^Skirting/, INSIDE_PAINT = /^Interior (Putty|Primer|Emulsion)/;
const FITOUT_HAS = /^(Electrical Wiring|Electrical Switches|LED Ceiling Lights|MCB|RCCB|Earthing|AC Points|Exhaust Fans|EWC|Wash Basin|Shower|CP Fittings|Kitchen Sink)/;

export function officeCost(layout: Layout, o: OfficeRequirements, boq: BOQ, rooms: InteriorDesignData | null): OfficeCost {
  const leftOut: OfficeCost['leftOut'] = [];
  const fit = calculateOfficeBOQ(layout, planProgram(layout, o)).lineItems.filter((l) => l.amount > 0 && !/^Contingency/.test(l.description));
  const count = (test: (d: string) => boolean) => (rooms?.boqItems ?? []).filter((i) => test(i.description)).reduce((s, i) => s + i.quantity, 0);

  const kept: OfficeBOQLineItem[] = [];
  for (const l of fit) {
    const out = (why: string, amount = l.amount) => leftOut.push({ from: 'Fit-out', why, name: l.description, amount });
    if (OLD_BUILDING.test(l.description)) { out('Only for doing up an old building'); continue; }
    if (rooms && (['furniture', 'ceiling', 'flooring'].includes(l.category) || IN_ROOMS.test(l.description))) { out('In your room choices'); continue; }
    if (l.category === 'partitions') { out('The plan has brick walls and doors here'); continue; }
    // points in the rooms are already priced there; the rest stay here
    const points = rooms && /^Electrical Wiring per Point/.test(l.description) ? count((d) => /^(Switch|Socket|Light|Fan|AC) points$/.test(d))
      : rooms && /Cabling per Point$/.test(l.description) ? count((d) => d === 'Data points') : 0;
    if (points > 0) {
      const quantity = Math.max(0, l.quantity - points), amount = Math.round(quantity * l.rate);
      out(`${Math.min(points, l.quantity)} points are in your room choices`, l.amount - amount);
      if (quantity > 0) kept.push({ ...l, quantity, amount });
    } else kept.push(l);
  }
  const reserve = Math.round(kept.reduce((s, l) => s + l.amount, 0) * 0.05);

  // the building keeps its floor and paint where neither the rooms nor the fit-out lay their own
  const inside = (test: RegExp) => fit.filter((l) => test.test(l.description)).reduce((s, l) => s + l.quantity, 0) / SQFT;
  const floorM2 = rooms ? rooms.boqItems.filter((i) => i.category === 'flooring' && i.unit === 'sqft' && !/^Wall tiles/.test(i.description)).reduce((s, i) => s + i.quantity, 0) / SQFT : inside(/^(Carpet Tiles|Vitrified Tile|Vinyl)/);
  const paintM2 = rooms ? rooms.boqItems.filter((i) => (i.category === 'painting' && i.unit === 'sqft') || /^Wall tiles/.test(i.description)).reduce((s, i) => s + i.quantity, 0) / SQFT : inside(/^(Wall Putty|Ceiling Paint)/);
  const laid = boq.lineItems.filter((l) => FLOORS.test(l.description)).reduce((s, l) => s + l.quantity, 0);
  const floorLeft = laid > 0 ? Math.max(0, 1 - floorM2 / laid) : 1;
  const where = rooms ? 'In your room choices' : 'In the fit-out';
  const lineItems: BOQLineItem[] = [];
  for (const l of boq.lineItems) {
    const share = FITOUT_HAS.test(l.description) ? 0 : FLOORS.test(l.description) || SKIRTING.test(l.description) ? floorLeft : INSIDE_PAINT.test(l.description) ? Math.max(0, 1 - paintM2 / l.quantity) : 1;
    if (share === 1) { lineItems.push(l); continue; }
    const quantity = Math.round(l.quantity * share * 100) / 100, amount = Math.round(quantity * l.rate);
    leftOut.push({ from: 'Building', why: FITOUT_HAS.test(l.description) ? 'In the fit-out' : where, name: l.description, amount: l.amount - amount });
    if (quantity > 0) lineItems.push({ ...l, quantity, amount });
  }
  const sum = (list: { amount: number }[]) => list.reduce((s, l) => s + l.amount, 0);
  const before = sum(boq.lineItems), after = sum(lineItems), unexpected = (boq.totalCost - before) * (before > 0 ? after / before : 1);
  const totalCost = Math.round(after + unexpected);
  // the list of materials to buy follows the same shares
  const t = (boq as BOQ & { takeoff?: Takeoff }).takeoff, paint = boq.lineItems.find((l) => INSIDE_PAINT.test(l.description)), paintLeft = paint ? Math.max(0, 1 - paintM2 / paint.quantity) : 1;
  const takeoff = t && { ...t, internalPlasterSqM: t.internalPlasterSqM * paintLeft, ceilingSqM: t.ceilingSqM * paintLeft, floorFinish: { ...t.floorFinish, vitrifiedSqM: t.floorFinish.vitrifiedSqM * floorLeft, antiSkidSqM: t.floorFinish.antiSkidSqM * floorLeft } };
  const building: BOQ = { ...boq, ...(takeoff ? { takeoff } : {}), electricalPoints: 0, lineItems, totalCost, costPerSqFt: Math.round(totalCost / boq.totalBuiltUpAreaSqFt) };

  const row = (l: OfficeBOQLineItem): CostRow => ({ name: l.description, quantity: l.quantity, unit: l.unit, rate: l.rate, amount: l.amount, note: l.remark });
  const parts: OfficePart[] = PARTS.map(([id, name, cats]) => {
    const items = kept.filter((l) => cats.includes(l.category)).map(row);
    if (id === 'rooms' && rooms) items.unshift(...rooms.boqItems.map((i) => ({ name: i.description, quantity: i.quantity, unit: i.unit === 'lot' ? 'LS' : i.unit, rate: i.rate, amount: i.amount, note: i.room })));
    return { id, name, items, sum: sum(items) };
  }).filter((p) => p.items.length);
  if (reserve > 0) parts.push({ id: 'reserve', name: 'For the unexpected, fit-out 5%', items: [{ name: 'For the unexpected', quantity: 1, unit: 'LS', rate: reserve, amount: reserve }], sum: reserve });
  const fitout = parts.reduce((s, p) => s + p.sum, 0);
  return { building, parts, chosen: !!rooms, leftOut: leftOut.filter((l) => l.amount > 0), total: totalCost + fitout, reservePct: Math.round(before > 0 ? ((boq.totalCost - before) / before) * 100 : 0), fitout, fitoutPerSqFt: Math.round(fitout / boq.totalBuiltUpAreaSqFt) };
}
