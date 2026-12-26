/**
 * neevv Architect Planner — brief-first residential planning.
 *
 * The design logic is fixed and architect-defined; the computer only sizes, places and checks.
 *   1. Plot → setbacks → buildable envelope → FSI cap (all assumptions labelled).
 *   2. Brief → how much area the family actually needs → number of floors (1 if it fits, G+1 only if needed).
 *   3. Zoning in three bands from the road:  FRONT (public: kitchen | dining | living)
 *                                            MIDDLE (stair spine | family lobby | pooja)
 *                                            REAR (private: bedrooms + bath columns)
 *   4. Service column (kitchen, utility, stair) on one side; the stair is placed first and repeats on every floor.
 *   5. Rooms grow with the plot up to sensible caps; unused FSI is reported, never forced into the design.
 *   6. Vastu decides which side the service column goes (ranking preference only).
 *   7. Every option is checked; anything with an ERROR is never offered. If nothing fits, the brief is
 *      reported as not fitting with verified alternatives — rooms are never silently dropped.
 *
 * Coordinates returned in the app frame: metres, building-relative, x = left→right as seen from inside
 * the house looking at the road (vastuEngine convention), y = 0 at the front (road) wall → rear.
 */
import type { Facing, Room, RoomType } from '../../types';
import { calculateVastuScore } from '../vastuEngine';
import { MAX_COLUMN_SPAN_M } from '../quantityRules';

export const ARCHITECT_PLANNER_VERSION = 'neevv-architect-planner v1.1 (2026-11-01, distinct schemes)';
const FT = 0.3048;
const SQFT = 10.7639;
const EXT = 0.23; // external wall (full thickness inside the footprint)
const INT = 0.075; // half of a 150 mm internal wall
const r2 = (n: number) => Math.round(n * 100) / 100;
const snap = (n: number) => Math.round(n * 20) / 20;
const snapDown = (n: number) => Math.floor(n * 20 + 1e-6) / 20;

export type Status = 'PASS' | 'WARNING' | 'ERROR' | 'INFEASIBLE' | 'UNVERIFIED';
export interface PlanCheck { item: string; status: Status; detail: string; suggestion?: string }

export interface Brief {
  plotWidthFt: number; plotDepthFt: number; facing: Facing;
  bedrooms: number;                       // total incl. master (1–5)
  masterBath: 'attached' | 'separate';
  pooja: boolean; study: boolean;
  /** 'Side': car in a side yard beside the house, so the house keeps the full plot depth (planner-internal) */
  parking: 'Open' | 'Stilt' | 'None' | 'Side';
  vastu: boolean;
  fsi?: number;                           // assumed 1.0
  setbacks?: { front: number; rear: number; left: number; right: number }; // metres; assumed defaults
  floorsPreference?: 'auto' | 1 | 2;
  /** Townhouse / row house: build wall to wall across the full buildable width (party walls). */
  fullWidth?: boolean;
  /** neevv studio: kitchen door away from the entrance, and a shallow pooja niche in a small hall */
  studio?: boolean;
}

export const DEFAULT_SETBACKS = { front: 1.5, rear: 1.5, left: 1.0, right: 1.0 };
export const MIN_PLOT = { widthFt: 30, depthFt: 40, areaSqft: 1200 };
const CAR_FRONT_M = 5.0; // open depth in front of the building for one car
const SIDE_CAR_LANE_M = 2.6; // width of a side yard lane for one car (about 2.5 m + clearance)

// ───────── Size table (centre-line metres) by plot band — architect's incremental sizes ─────────
type Band = 0 | 1 | 2 | 3;
const BAND_NAME = ['Small', 'Medium', 'Large', 'Extra large'];
const bandOf = (plotSqm: number): Band => (plotSqm <= 140 ? 0 : plotSqm <= 250 ? 1 : plotSqm <= 450 ? 2 : 3);
const SZ = {
  kitchenW: [3.1, 3.2, 3.5, 3.9], kitchenD: [2.7, 3.1, 3.4, 3.7],
  utilD: [1.2, 1.3, 1.4, 1.6],
  bathW: [1.6, 1.65, 1.75, 1.9], bathD: [2.65, 2.7, 2.8, 3.0],
  masterW: [3.9, 4.2, 4.6, 5.1], bedW: [3.3, 3.5, 3.8, 4.1], rearD: [3.6, 3.9, 4.3, 4.7],
  livingD: [4.4, 4.4, 4.8, 5.4], livingCapW: 7.6, diningW: [0, 3.1, 3.5, 3.9], diningCapW: 4.3,
  poojaW: [0, 1.6, 1.9, 2.2],
  stairBoxL: 3.1, stairBoxD: 2.3, // dog-leg 2 × 1.0 m flights: 2.1 × 2.75 m clear + walls
  midD: [2.3, 2.5, 2.8, 3.1],
  min: { living: 3.4, bedW: 3.0, masterW: 3.4, rearD: 3.35, rearDCompact: 3.1, frontD: 3.45, dining: 2.6, kitchenDCompact: 2.4 },
};

// ───────── Envelope ─────────
export interface SiteEnvelope {
  plotWm: number; plotDm: number; plotSqm: number; band: Band; bandName: string;
  setbacks: { front: number; rear: number; left: number; right: number }; setbackSource: 'assumed' | 'customer';
  envW: number; envD: number; fsi: number; fsiSource: 'assumed' | 'customer'; fsiCapSqm: number;
  carInFront: boolean; maxDepthWithCar: number;
}
export function siteEnvelope(b: Brief): SiteEnvelope {
  const pw = b.plotWidthFt * FT, pd = b.plotDepthFt * FT, sb = b.setbacks ?? DEFAULT_SETBACKS;
  // a side car bay takes a lane beside the house (width, not depth)
  const sbEff = b.parking === 'Side' ? { ...sb, left: r2(sb.left + SIDE_CAR_LANE_M) } : sb;
  const envW = snapDown(pw - sbEff.left - sbEff.right), envD = snapDown(pd - sbEff.front - sbEff.rear);
  const fsi = b.fsi ?? 1.0;
  const carInFront = b.parking === 'Open' && b.plotWidthFt >= 40 && b.plotDepthFt >= 50;
  return {
    plotWm: r2(pw), plotDm: r2(pd), plotSqm: r2(pw * pd), band: bandOf(pw * pd), bandName: BAND_NAME[bandOf(pw * pd)],
    setbacks: sbEff, setbackSource: b.setbacks ? 'customer' : 'assumed', envW, envD, fsi, fsiSource: b.fsi !== undefined ? 'customer' : 'assumed',
    fsiCapSqm: r2(pw * pd * fsi), carInFront, maxDepthWithCar: snapDown(pd - sbEff.rear - CAR_FRONT_M),
  };
}

// ───────── Geometry types (canonical frame: x from service side, y from front) ─────────
type Kind = 'kitchen' | 'utility' | 'stair' | 'living' | 'dining' | 'hall' | 'lobby' | 'lounge' | 'pooja' | 'pooja_niche'
  | 'master' | 'mbath' | 'dress' | 'bedroom' | 'bath' | 'wash' | 'study' | 'store' | 'balcony';
interface Cell { name: string; kind: Kind; x0: number; x1: number; y0: number; y1: number; open?: ('S' | 'N' | 'F' | 'R')[] }
interface FloorGeo { label: string; cells: Cell[] }
/** Arrangement patterns an architect would actually offer as different schemes (mirrors are not separate schemes). */
export interface Variant { storeys: 1 | 2; serviceSide: 'left' | 'right'; compact?: boolean; rbMax?: number;
  /** living + dining as one open hall even where a separate dining room fits */
  openHall?: boolean;
  /** G+1 only: every bedroom upstairs; ground floor = living, dining, kitchen + guest room / study */
  bedsUp?: boolean;
  /** narrow or deep plots: ladder of rooms down a central passage (see buildLong) */
  long?: boolean;
  /** long plan without an internal stair (terrace reached by an external stair) */
  noStair?: boolean;
  /** single storey with rooms round an open court and a covered verandah (see buildCourt) */
  courtyard?: boolean }

const KIND_TO_TYPE: Record<Kind, RoomType> = {
  kitchen: 'kitchen', utility: 'utility', stair: 'staircase', living: 'hall', dining: 'dining', hall: 'hall', lobby: 'passage',
  lounge: 'hall', pooja: 'puja', pooja_niche: 'puja', master: 'master_bedroom', mbath: 'toilet', dress: 'store', bedroom: 'bedroom',
  bath: 'toilet', wash: 'utility', study: 'study', store: 'store', balcony: 'balcony',
};

interface Need { masterAttached: boolean; commonBaths: number }
function bathNeed(b: Brief, storeys: number): Need {
  const B = b.bedrooms;
  if (B === 1) return { masterAttached: false, commonBaths: 1 }; // 1BHK: one common bath
  const masterAttached = b.masterBath === 'attached';
  const others = masterAttached ? B - 1 : B;
  let commonBaths = Math.max(1, Math.ceil(others / 2));
  if (storeys === 2) commonBaths = Math.max(commonBaths, masterAttached ? 1 : 2); // a bath on each floor
  return { masterAttached, commonBaths };
}

/** Distribute `total` width across cells with [min, target, cap]; returns widths or null if mins don't fit. */
function distribute(total: number, cells: { min: number; target: number; cap: number; weight: number }[]): number[] | null {
  const sumMin = cells.reduce((s, c) => s + c.min, 0);
  if (sumMin > total + 1e-6) return null;
  const sumT = cells.reduce((s, c) => s + c.target, 0);
  let w: number[];
  if (sumT >= total) {
    // compress from target toward min proportionally to the slack
    const slack = sumT - sumMin, k = slack > 0 ? (sumT - total) / slack : 0;
    w = cells.map((c) => c.target - (c.target - c.min) * k);
  } else {
    w = cells.map((c) => c.target);
    let left = total - sumT;
    for (let it = 0; it < 6 && left > 1e-6; it++) {
      const open = cells.map((c, i) => (w[i] < c.cap - 1e-6 ? c.weight : 0));
      const ws = open.reduce((s, v) => s + v, 0);
      if (ws === 0) break;
      let used = 0;
      w = w.map((v, i) => { const add = Math.min(cells[i].cap - v, (left * open[i]) / ws); used += add; return v + add; });
      left -= used;
    }
    if (left > 1e-6) return null; // cannot absorb — caller decides (narrower building)
  }
  // snap to 50 mm keeping the total exact
  const out = w.map(snap); const diff = r2(total - out.reduce((s, v) => s + v, 0));
  out[out.length - 1] = r2(out[out.length - 1] + diff);
  return out;
}

interface Built { W: number; D: number; floors: FloorGeo[]; notes: string[]; failures: string[]; frontOpen: number; studio?: boolean }

/** Front open space: car bay when planned, else the front setback + a sit-out; any extra depth becomes a rear garden. */
function placeFront(env: SiteEnvelope, D: number): number {
  const avail = env.plotDm - env.setbacks.rear - D;           // maximum possible front open depth
  const want = env.carInFront ? Math.max(CAR_FRONT_M + 0.5, env.setbacks.front) : env.setbacks.front + 1.5;
  return r2(Math.max(env.setbacks.front, Math.min(avail, want)));
}

function build(b: Brief, env: SiteEnvelope, v: Variant): Built {
  const bt = arrange(b, env, v);
  return b.studio ? { ...bt, studio: true } : bt;
}
function arrange(b: Brief, env: SiteEnvelope, v: Variant): Built {
  if (v.long) return buildLong(b, env, v);
  if (v.courtyard) return buildCourt(b, env, v);
  const k = env.band, B = b.bedrooms, notes: string[] = [];
  const fail = (m: string): Built => ({ W: 0, D: 0, floors: [], notes, failures: [m], frontOpen: 0 });
  const two = v.storeys === 2;
  const compact = !!v.compact;
  const Ws = snap(Math.max(SZ.kitchenW[k], SZ.stairBoxL));
  const bathW = SZ.bathW[k];
  const attached = B >= 2 && b.masterBath === 'attached';
  const minBed = SZ.min.bedW;
  const c0Min = snap(Math.max(SZ.min.masterW, Ws + 0.95));
  const masterT = Math.max(SZ.masterW[k], c0Min), bedT = SZ.bedW[k];

  // ── Wet columns in the rear row; they repeat on every floor so plumbing stacks ──
  const ffOthers = two ? B - (v.bedsUp ? 1 : 2) : 0;
  const ffWet = two ? (attached ? 1 : 0) + (ffOthers > 0 || !attached ? 1 : 0) : 0;
  const gfCommons = two ? 1 : Math.max(1, Math.ceil((attached ? B - 1 : B) / 2));
  const wetCols = two ? Math.max(1, ffWet) : (attached ? 1 : 0) + gfCommons;

  // ── How many bedrooms the rear row holds; the rest go to the front band (architect's overflow order) ──
  const rowWant = two ? ffOthers : B - 1;
  const fixedMin = c0Min + wetCols * 1.5;
  if (fixedMin > env.envW + 1e-6) return fail(`Bedroom + bath row needs ${r2(fixedMin)} m width; only ${env.envW} m is buildable`);
  const rb = Math.min(rowWant, v.rbMax ?? 99, Math.max(0, Math.floor((env.envW - fixedMin + 1e-6) / minBed)));
  let overflow = rowWant - rb;
  const gfFrontBed = !two && overflow >= 1 ? 1 : 0;
  const midBed = !two && overflow >= 2 ? 1 : 0;
  if (!two && overflow > 2) return fail(`${overflow} bedrooms do not fit the bedroom zone of a single storey`);
  if (compact && !two && overflow > 0) return fail('Compact pattern keeps all bedrooms in the rear row');
  const ffFrontCap = two ? Math.min(2, Math.floor((env.envW - Ws + 1e-6) / minBed)) : 0;
  const ffFrontBeds = two ? Math.min(overflow, ffFrontCap) : 0;
  const gfExtraBed = two ? overflow - ffFrontBeds : 0;
  if (v.bedsUp && gfExtraBed > 0) return fail('Not every bedroom fits on the upper floor');
  if (gfExtraBed > 1) return fail('Too many bedrooms for two floors of this plot');
  let hasPoojaRoom = b.pooja && k >= 1 && !midBed && !compact;

  // ── Width: sized to the brief (big plots keep side gardens), capped by the envelope ──
  const livingT = Math.min(SZ.livingCapW, 3.6 + 0.5 * B + 0.5 * k);
  const splitDiningWanted = B >= 2 && k >= 1 && !v.openHall;
  const frontTarget = Ws + (splitDiningWanted ? SZ.diningW[k] : 0) + livingT + gfFrontBed * bedT;
  const rearTarget = masterT + wetCols * bathW + rb * bedT + (two && rb === 0 ? 2.8 : 0);
  let W = b.fullWidth ? env.envW : Math.min(env.envW, snap(Math.max(frontTarget, rearTarget)));
  const frontMin = Ws + SZ.min.living + gfFrontBed * minBed;
  if (frontMin > W) W = env.envW;
  if (frontMin > W + 1e-6) return fail(`Front rooms need ${r2(frontMin)} m width; only ${env.envW} m is buildable`);

  // ── Depths ──
  // compact pattern (narrow plots): no middle band — the stair sits behind the kitchen and the hall reaches the bedrooms directly
  const kdC = compact ? Math.max(SZ.min.kitchenDCompact, Math.min(SZ.kitchenD[k], 2.7)) : 0;
  let Df = compact ? r2(kdC + SZ.stairBoxD) : Math.max(SZ.livingD[k], SZ.kitchenD[k] + SZ.utilD[k] * (k >= 1 ? 1 : 0));
  let Dr = SZ.rearD[k];
  let Dm = compact ? 0 : snap(midBed ? Math.max(SZ.midD[k], 3.45) : SZ.midD[k]);
  const DmMin = compact ? 0 : midBed ? 3.45 : SZ.stairBoxD;
  const frontDMin = compact ? r2(SZ.min.kitchenDCompact + SZ.stairBoxD) : SZ.min.frontD, rearDMin = compact ? SZ.min.rearDCompact : SZ.min.rearD;
  let Dcap = env.envD;
  if (env.carInFront) Dcap = Math.min(Dcap, env.maxDepthWithCar);
  const perFloorCap = env.fsiCapSqm / v.storeys;
  const shrinkTo = (cap: number): string | null => {
    let over = Df + Dm + Dr - cap;
    if (over <= 1e-6) return null;
    const fCut = Math.max(0, Math.min(over, Df - frontDMin)); Df -= fCut; over -= fCut;
    const rCut = Math.max(0, Math.min(over, Dr - rearDMin)); Dr -= rCut; over -= rCut;
    const mCut = Math.max(0, Math.min(over, Dm - DmMin)); Dm = r2(Dm - mCut); over -= mCut;
    return over > 1e-6 ? `needs ${r2(Df + Dm + Dr)} m depth; only ${r2(cap)} m available${env.carInFront && cap === env.maxDepthWithCar ? ' after keeping car space in front' : ''}` : null;
  };
  let e = shrinkTo(Dcap); if (e) return fail(`Plan ${e}`);
  const rearMinW = c0Min + wetCols * 1.5 + rb * minBed;
  if (W * (Df + Dm + Dr) > perFloorCap + 0.05) {
    const wFit = snapDown(perFloorCap / (Df + Dm + Dr));
    const wFloor = Math.max(rearMinW, frontMin, Ws + Math.min(livingT, 4.2) + gfFrontBed * minBed);
    if (wFit >= wFloor && !b.fullWidth) W = wFit; // narrower house, same rooms, wider side open space
    // otherwise keep the width and take the cut in depth (rooms keep usable proportions)
  }
  if (W * (Df + Dm + Dr) > perFloorCap + 0.05) { e = shrinkTo(snapDown(perFloorCap / W)); if (e && two && rb > 0) return build(b, env, { ...v, rbMax: rb - 1 }); if (e) return fail(`FSI ${env.fsi}: each of ${v.storeys} floor(s) may be ${r2(perFloorCap)} m²; the plan ${e}`); }
  Df = snapDown(Df); Dr = snapDown(Dr);
  const D = r2(Df + Dm + Dr), yF = Df, yM = r2(Df + Dm);
  if (W * D > perFloorCap + 0.05) return fail(`Each floor would be ${r2(W * D)} m²; FSI ${env.fsi} allows ${r2(perFloorCap)} m² per floor`);

  // ── Rear row ──
  const spec: { key: string; min: number; target: number; cap: number; weight: number }[] = [
    { key: 'c0', min: c0Min, target: masterT, cap: 5.6, weight: 1.3 },
    ...Array.from({ length: wetCols }, (_, i) => ({ key: `w${i}`, min: 1.5, target: bathW, cap: bathW + 0.25, weight: 0.1 })),
    // bedrooms-upstairs: the master sits over the GF guest room, so other upper bedrooms are capped below it
    ...Array.from({ length: rb }, (_, i) => ({ key: `b${i}`, min: minBed, target: v.bedsUp ? Math.min(bedT, masterT - 0.45) : bedT, cap: v.bedsUp ? Math.max(minBed, masterT - 0.45) : 4.6, weight: 1 })),
  ];
  if (two && rb === 0) spec.push({ key: 'x', min: 0, target: 2.8, cap: 99, weight: 1 });
  let rw = distribute(W, spec);
  if (!rw) { spec.push({ key: 'x', min: 0, target: 0, cap: 99, weight: 0.01 }); rw = distribute(W, spec); }
  if (!rw) return fail('Rear row does not fit');
  // a sliver end cell (< 1.2 m) is merged into its neighbour
  // a sliver end cell (< 1.2 m) goes to the nearest bedroom (the master/parents column if only baths sit next to it)
  if (spec[spec.length - 1].key === 'x' && rw[rw.length - 1] < 1.2 && spec.length > 1) {
    const sl = rw.pop()!; spec.pop();
    let j = spec.length - 1; while (j > 0 && spec[j].key.startsWith('w')) j--;
    rw[j] = r2(rw[j] + sl);
  }
  const rx: Record<string, [number, number]> = {}; let acc = 0;
  spec.forEach((c, i) => { rx[c.key] = [r2(acc), r2(acc + rw![i])]; acc += rw![i]; });
  const restKeys = spec.filter((s) => s.key.startsWith('b') || s.key === 'x').map((s) => s.key);
  // A pooja room in the middle band must not cut a ground-floor wash/bath column off from the lobby (its only door wall);
  // when it would, the pooja becomes a niche in the living room instead.
  if (hasPoojaRoom) {
    const lobbyEnd = r2(W - SZ.poojaW[k]);
    const gfWet = Array.from({ length: wetCols }, (_, i) => rx[`w${i}`]).filter((_, i) => two || !(attached && i === 0));
    if (gfWet.some(([a, z]) => Math.min(z, lobbyEnd) - Math.max(a, Ws) < 0.9 - 1e-6)) hasPoojaRoom = false;
  }

  const bathColumn = (x0: number, x1: number, top: Kind, topName: string, bathKind: Kind, bathName: string): Cell[] => {
    const bd = SZ.bathD[k];
    if (Dr - bd >= 0.9 - 1e-6) return [
      { name: topName, kind: top, x0, x1, y0: yM, y1: r2(D - bd) },
      { name: bathName, kind: bathKind, x0, x1, y0: r2(D - bd), y1: D },
    ];
    return [{ name: bathName, kind: bathKind, x0, x1, y0: yM, y1: D }];
  };
  const restCell = (name: string, kind: Kind): Cell | null => {
    if (!restKeys.length) return null;
    return { name, kind, x0: rx[restKeys[0]][0], x1: rx[restKeys[restKeys.length - 1]][1], y0: yM, y1: D };
  };

  // ── Front band (ground floor): kitchen + utility | dining | living | front bedroom ──
  const gf: Cell[] = [];
  const kd = Math.min(SZ.kitchenD[k], Df);
  const stairName = !two ? 'Stair (terrace / future floor)' : 'Stair';
  const compactStair: Cell = { name: stairName, kind: 'stair', x0: 0, x1: Ws, y0: r2(Df - SZ.stairBoxD), y1: Df };
  if (compact) { gf.push({ name: 'Kitchen', kind: 'kitchen', x0: 0, x1: Ws, y0: 0, y1: r2(Df - SZ.stairBoxD) }); gf.push({ ...compactStair }); }
  else if (Df - kd >= 1.1) { gf.push({ name: 'Kitchen', kind: 'kitchen', x0: 0, x1: Ws, y0: 0, y1: kd }); gf.push({ name: 'Utility', kind: 'utility', x0: 0, x1: Ws, y0: kd, y1: Df }); }
  else gf.push({ name: 'Kitchen', kind: 'kitchen', x0: 0, x1: Ws, y0: 0, y1: Df });
  const fRest = r2(W - Ws);
  const split = splitDiningWanted && fRest - gfFrontBed * bedT >= 4.2 + 2.9;
  const fSpec = [
    ...(split ? [{ n: 'Dining', kd: 'dining' as Kind, min: SZ.min.dining, target: SZ.diningW[k], cap: SZ.diningCapW, weight: 0.5 }] : []),
    { n: split ? 'Living' : 'Living + dining hall', kd: (split ? 'living' : 'hall') as Kind, min: SZ.min.living, target: livingT, cap: SZ.livingCapW, weight: 1 },
    ...(gfFrontBed ? [{ n: `Bedroom ${B - midBed}`, kd: 'bedroom' as Kind, min: minBed, target: bedT, cap: 4.4, weight: 0.6 }] : []),
  ];
  let fw = distribute(fRest, fSpec);
  if (!fw) { fSpec.push({ n: 'Study', kd: 'study', min: 0, target: 0, cap: 99, weight: 0.01 }); fw = distribute(fRest, fSpec); }
  if (!fw) return fail('Front rooms do not fit');
  if (fSpec[fSpec.length - 1].kd === 'study' && fw[fw.length - 1] < 2.6) { const li = fSpec.findIndex((s) => s.kd === 'living' || s.kd === 'hall'); fw[li] = r2(fw[li] + fw[fw.length - 1]); fw.pop(); fSpec.pop(); }
  let fx = Ws; let livingCell: Cell | null = null;
  fSpec.forEach((s, i) => {
    const c: Cell = { name: s.n, kind: s.kd, x0: r2(fx), x1: r2(fx + fw![i]), y0: 0, y1: Df };
    if (s.kd === 'dining') c.open = ['N']; if (s.kd === 'living' && split) c.open = ['S'];
    if (s.kd === 'living' || s.kd === 'hall') livingCell = c;
    gf.push(c); fx += fw![i];
  });
  if (gf[gf.length - 1].x1 !== W) gf[gf.length - 1].x1 = W;
  if (b.pooja && !hasPoojaRoom && livingCell) { const lc = livingCell as Cell; const shallow = b.studio && compact && Df < 5; gf.push({ name: 'Pooja niche', kind: 'pooja_niche', x0: r2(lc.x1 - (shallow ? 0.9 : 0.8)), x1: lc.x1, y0: 0, y1: shallow ? 0.6 : 0.8 }); }

  // ── Middle band: stair spine | lobby | pooja room or bedroom ──
  const midRow = (fi: number): Cell[] => {
    const cells: Cell[] = [];
    if (compact) return cells;
    const sd = Dm - SZ.stairBoxD >= 0.9 ? SZ.stairBoxD : Dm;
    cells.push({ name: !two ? 'Stair (terrace / future floor)' : 'Stair', kind: 'stair', x0: 0, x1: Ws, y0: yF, y1: r2(yF + sd) });
    if (sd < Dm) cells.push({ name: 'Store', kind: 'store', x0: 0, x1: Ws, y0: r2(yF + sd), y1: yM });
    let xEnd = W;
    if (fi === 0 && hasPoojaRoom) { const pw = SZ.poojaW[k]; cells.push({ name: 'Pooja room', kind: 'pooja', x0: r2(W - pw), x1: W, y0: yF, y1: yM }); xEnd = r2(W - pw); }
    if (fi === 0 && midBed) { const bw = snap(Math.min(bedT, W - Ws - 1.8)); cells.push({ name: `Bedroom ${B}`, kind: 'bedroom', x0: r2(W - bw), x1: W, y0: yF, y1: yM }); xEnd = r2(W - bw); }
    // a long middle band is split: lobby + family lounge, so no corridor-like strip
    const lobbyLen = xEnd - Ws, maxLobby = snap(Math.max(3.0, 2.6 * Dm));
    if (lobbyLen > 3.5 * (Dm - 0.15) && lobbyLen - maxLobby >= 2.6) {
      cells.push({ name: fi === 0 ? 'Lobby' : 'Upper lobby', kind: 'lobby', x0: Ws, x1: r2(Ws + maxLobby), y0: yF, y1: yM, open: ['N'] });
      cells.push({ name: 'Family lounge / TV', kind: 'lounge', x0: r2(Ws + maxLobby), x1: xEnd, y0: yF, y1: yM, open: ['S', 'F'] });
    } else cells.push({ name: fi === 0 ? (two ? 'Lobby' : 'Family lobby / TV') : 'Upper lobby', kind: 'lobby', x0: Ws, x1: xEnd, y0: yF, y1: yM, open: fi === 0 ? ['F'] : [] });
    return cells;
  };
  gf.push(...midRow(0));

  if (!two) {
    gf.push({ name: B === 1 ? 'Bedroom' : 'Master bedroom', kind: B === 1 ? 'bedroom' : 'master', x0: rx.c0[0], x1: rx.c0[1], y0: yM, y1: D });
    let w = 0;
    if (attached) { const [a, z] = rx[`w${w++}`]; gf.push(...bathColumn(a, z, 'dress', 'Dress', 'mbath', 'Master bath')); }
    for (let i = 0; i < gfCommons; i++) { const [a, z] = rx[`w${w++}`]; gf.push(...bathColumn(a, z, 'wash', 'Wash', 'bath', gfCommons > 1 ? `Common bath ${i + 1}` : 'Common bath')); }
    for (let i = 0; i < rb; i++) gf.push({ name: `Bedroom ${i + 2}`, kind: 'bedroom', x0: rx[`b${i}`][0], x1: rx[`b${i}`][1], y0: yM, y1: D });
    if (rx.x) { const wx = rx.x[1] - rx.x[0]; gf.push({ name: wx >= 2.6 ? 'Study' : 'Linen store', kind: wx >= 2.6 ? 'study' : 'store', x0: rx.x[0], x1: rx.x[1], y0: yM, y1: D }); }
    notes.push(`Single storey: all ${B} bedroom${B > 1 ? 's' : ''} on one level — no stair climbing; the stair is kept for terrace / water-tank access and a future floor.`);
    if (gfFrontBed) notes.push('One bedroom sits at the front, opening off the living room (guest / elders).');
    if (midBed) notes.push('One bedroom sits beside the family lobby with its own outside wall.');
    return { W, D, floors: [{ label: 'GROUND FLOOR', cells: gf }], notes, failures: [], frontOpen: placeFront(env, D) };
  }

  // ── G+1 ──
  // GF rear: parents' bedroom · common bath (under the FF master bath) · utility under the FF common bath · guest/study
  const [w0a, w0z] = rx.w0;
  if (v.bedsUp) gf.push({ name: 'Guest room / study', kind: 'study', x0: rx.c0[0], x1: rx.c0[1], y0: yM, y1: D });
  else gf.push({ name: 'Bedroom 2 (parents)', kind: 'bedroom', x0: rx.c0[0], x1: rx.c0[1], y0: yM, y1: D });
  gf.push(...bathColumn(w0a, w0z, 'wash', 'Wash', 'bath', 'Common bath'));
  for (let i = 1; i < wetCols; i++) { const [a, z] = rx[`w${i}`]; gf.push(...bathColumn(a, z, 'wash', 'Wash', 'utility', 'Laundry')); }
  const restW = restKeys.length ? rx[restKeys[restKeys.length - 1]][1] - rx[restKeys[0]][0] : 0;
  let bedNo = v.bedsUp ? 2 : 3;
  const ff: Cell[] = [...midRow(1)];
  // the master is made larger than the parents' room by taking δ from the master-bath column above the GF bath
  const bathMinW = 1.2 + INT + (Math.abs(w0z - W) < 1e-6 ? EXT : INT) + 0.05;
  const delta = r2(Math.max(0, Math.min(0.45, w0z - w0a - bathMinW)));
  ff.push({ name: 'Master bedroom', kind: 'master', x0: rx.c0[0], x1: r2(rx.c0[1] + delta), y0: yM, y1: D });
  if (attached) ff.push(...bathColumn(r2(w0a + delta), w0z, 'dress', 'Dress', 'mbath', 'Master bath'));
  else ff.push(...bathColumn(r2(w0a + delta), w0z, 'wash', 'Wash', 'bath', 'Common bath'));
  for (let i = 1; i < wetCols; i++) { const [a, z] = rx[`w${i}`]; ff.push(...bathColumn(a, z, 'wash', 'Wash', 'bath', 'Common bath')); }
  for (let i = 0; i < rb; i++) ff.push({ name: `Bedroom ${bedNo++}`, kind: 'bedroom', x0: rx[`b${i}`][0], x1: rx[`b${i}`][1], y0: yM, y1: D });
  if (rx.x) { const wx = rx.x[1] - rx.x[0]; ff.push({ name: wx >= 2.6 ? (b.study ? 'Study' : 'Study / hobby') : 'Linen store', kind: wx >= 2.6 ? 'study' : 'store', x0: rx.x[0], x1: rx.x[1], y0: yM, y1: D }); }
  // FF front band: over the kitchen → balcony/study; over dining + living → bedrooms first, then the family lounge
  const kEnd = compact ? r2(Df - SZ.stairBoxD) : Df;          // K column above the kitchen
  const kTop = Math.min(kEnd, 2.6);
  // a study over the kitchen needs a door to circulation: not possible when front bedrooms flank it
  const studyTop = b.study && !rx.x && ffFrontBeds === 0;
  ff.push({ name: studyTop ? 'Study' : 'Balcony (open)', kind: studyTop ? 'study' : 'balcony', x0: 0, x1: Ws, y0: 0, y1: kEnd - kTop >= 0.9 ? kTop : kEnd });
  if (kEnd - kTop >= 0.9) ff.push({ name: 'Linen / store', kind: 'store', x0: 0, x1: Ws, y0: kTop, y1: kEnd });
  if (compact) ff.push({ ...compactStair });
  // master clear area — no other bedroom may be as large
  const masterClearA = (rx.c0[1] + delta - rx.c0[0] - EXT - INT) * (Dr - EXT - INT);
  if (ffFrontBeds > 0) {
    const lobbyD = compact ? 1.3 : 0;                         // compact: a lobby strip behind the front bedrooms reaches the rear rooms
    const bedD = r2(Df - lobbyD);
    const capW = Math.min(4.6, (masterClearA * (v.bedsUp ? 0.88 : 0.95)) / Math.max(1, bedD - EXT - INT) + INT * 2);
    const s2 = [...Array.from({ length: ffFrontBeds }, () => ({ min: minBed, target: Math.min(bedT, capW), cap: capW, weight: 1 })), { min: 0, target: 0, cap: 99, weight: 0.01 }];
    const ww = distribute(fRest, s2);
    if (!ww) return fail('Upper-floor front bedrooms do not fit');
    let xx = Ws;
    for (let i = 0; i < ffFrontBeds; i++) { ff.push({ name: `Bedroom ${bedNo++}`, kind: 'bedroom', x0: r2(xx), x1: r2(xx + ww[i]), y0: 0, y1: bedD }); xx += ww[i]; }
    let left = r2(W - xx);
    const lastBed = ff[ff.length - 1];
    // a sliver under 1 m is not merged into the bedroom (it would outgrow the master): the bedroom gives up
    // the difference so a usable 1 m balcony remains, if the bedroom stays at its minimum width
    if (left > 0.01 && left < 1.0 && lastBed.x1 - lastBed.x0 - (1.0 - left) >= minBed - 1e-6) { lastBed.x1 = r2(W - 1.0); xx = lastBed.x1; left = 1.0; }
    if (left >= 2.6) ff.push({ name: 'Family lounge', kind: 'lounge', x0: r2(xx), x1: W, y0: 0, y1: bedD, open: compact ? ['R'] : [] });
    else if (left >= 1.0) ff.push({ name: 'Balcony (open)', kind: 'balcony', x0: r2(xx), x1: W, y0: 0, y1: bedD });
    else lastBed.x1 = W; // rounding: never past (or short of) the outer wall
    if (lobbyD) ff.push({ name: 'Upper lobby', kind: 'lobby', x0: Ws, x1: W, y0: bedD, y1: Df });
  } else ff.push({ name: 'Family lounge', kind: 'lounge', x0: Ws, x1: W, y0: 0, y1: Df, open: ['R'] });
  if (gfExtraBed) {
    if (restW < minBed) return fail('Fourth bedroom does not fit on either floor');
    gf.push(restCell(`Bedroom ${bedNo++}`, 'bedroom')!);
  } else if (restW > 0.05) {
    gf.push(restCell(restW >= 2.6 ? (v.bedsUp ? 'Home office' : b.study ? 'Study' : 'Guest / study') : 'Store', restW >= 2.6 ? 'study' : 'store')!);
  }
  notes.push(v.bedsUp
    ? 'G+1, bedrooms upstairs: the ground floor is kept for living, dining, kitchen and a guest room / study; all bedrooms are private on the upper floor; upstairs baths sit over the ground-floor bath/utility.'
    : 'G+1: parents\u2019 bedroom on the ground floor so elders avoid the stairs; master suite directly above; upstairs baths sit over the ground-floor bath/utility.');
  if (ffFrontBeds) notes.push(`${ffFrontBeds} upper bedroom${ffFrontBeds > 1 ? 's' : ''} at the front, over the living area.`);
  return { W, D, floors: [{ label: 'GROUND FLOOR', cells: gf }, { label: 'FIRST FLOOR', cells: ff }], notes, failures: [], frontOpen: placeFront(env, D) };
}


// ───────── Long-plot ladder plan (narrow or deep plots) ─────────
// Front band (kitchen | living) → a ladder of rooms down both sides of a 1.1 m passage → rear master suite across the full width.
// Used only when the regular zoned/compact plans do not fit, so plots they already serve are unchanged.
type Slot = { name: string; kind: Kind; min: number; target: number; cap: number; weight: number };
function buildLong(b: Brief, env: SiteEnvelope, v: Variant): Built {
  const k = env.band, B = b.bedrooms, notes: string[] = [];
  const fail = (m: string): Built => ({ W: 0, D: 0, floors: [], notes, failures: [m], frontOpen: 0 });
  const two = v.storeys === 2;
  if (B < 2) return fail('Long-plot plan is for two or more bedrooms');
  const P = 1.1, MINW = SZ.min.bedW;
  if (env.envW < MINW * 2 + P - 1e-6) return fail(`Long-plot plan needs ${r2(MINW * 2 + P)} m width; only ${env.envW} m is buildable`);
  // two columns either side of the passage; wider plots get wider rooms (bedroom width cap 4.6 m)
  const col = Math.min(4.6, snapDown((env.envW - P) / 2));
  const wL = Math.max(MINW, Math.min(col, Math.max(SZ.kitchenW[k], MINW))), wR = Math.min(4.6, snapDown(env.envW - P - wL));
  const W = r2(wL + P + wR), xP0 = wL, xP1 = r2(wL + P);
  const masterBathW = 1.9;
  const bedD = [3.5, 3.6, 3.8, 4.0][k], bathD = 2.4, dineD = [3.0, 3.1, 3.3, 3.5][k], stairD = SZ.stairBoxD + 0.7;
  const Df = Math.max(SZ.livingD[k], SZ.kitchenD[k] + SZ.utilD[k]), Dmaster = [3.6, 3.7, 3.9, 4.2][k];
  const nb = B - 1;                                   // bedrooms besides the master
  const cb = Math.max(1, Math.ceil(nb / 2));          // common baths; the master has its own
  const slot = (name: string, kind: Kind, min: number, target: number, cap = target, weight = 1): Slot => ({ name, kind, min, target, cap, weight });
  const bed = () => slot('Bedroom', 'bedroom', 3.1, bedD, 4.6, 1);
  const bath = () => slot('Common bath', 'bath', bathD, bathD, bathD);
  const useStair = two || !v.noStair;
  const stair = () => slot(two ? 'Stair' : 'Stair (terrace / future floor)', 'stair', stairD, stairD, stairD);
  const L: Slot[][] = [[], []], R: Slot[][] = [[], []];
  let frontBeds = 0;
  if (!two) {
    if (useStair) L[0].push(stair());
    L[0].push(slot('Dining', 'dining', 2.6, dineD, 4.2, 0.6));
    R[0].push(bath());
    for (let i = 0; i < nb; i++) (i % 2 === 0 ? L[0] : R[0]).push(bed());
    if (cb > 1) R[0].splice(Math.min(R[0].length, 3), 0, bath());
    if (b.study) L[0].push(slot('Study', 'study', 2.6, 3.0, 4.0, 0.5));
  } else {
    // GF: stair | bath, then fill rooms, and the parents' room at the rear.
    // FF: two bedrooms over the kitchen and living (reached by the passage, which runs to the front), stair | bath over it, more bedrooms below them.
    const upper = nb - 1;                              // one bedroom (parents') stays on the ground floor
    frontBeds = Math.min(2, upper);
    L[0].push(stair()); R[0].push(bath()); L[1].push(stair()); R[1].push(bath());
    for (let i = 0; i < upper - frontBeds; i++) (i % 2 === 0 ? L[1] : R[1]).push(bed());
    if (upper > 2) { R[0].push(bath()); R[1].splice(Math.min(R[1].length, 3), 0, bath()); }
  }
  const floorsN = two ? 2 : 1;
  // common passage depth = the busiest column (stair and first bath keep their position on every floor)
  const colSum = (s: Slot[]) => s.reduce((t, c) => t + c.target, 0);
  let H = 0; for (let f = 0; f < floorsN; f++) H = Math.max(H, colSum(L[f]), colSum(R[f]));
  // a column whose rooms cannot stretch (stair, bath) must not be left with a sliver: under 0.9 m a store cannot have a door
  for (let f = 0; f < floorsN; f++) for (const c of [L[f], R[f]]) {
    if (c.length && c.every((x) => x.cap === x.target)) { const lft = H - colSum(c); if (lft > 1e-6 && lft < 0.9) H += 0.9 - lft; }
  }
  H = snap(H);
  const D = r2(Df + H + Dmaster);
  let Dcap = env.envD; if (env.carInFront) Dcap = Math.min(Dcap, env.maxDepthWithCar);
  if (D > Dcap + 1e-6) return fail(`Long-plot plan needs ${D} m depth; only ${r2(Dcap)} m available${env.carInFront && Dcap === env.maxDepthWithCar ? ' after keeping car space in front' : ''}`);
  const perFloorCap = env.fsiCapSqm / v.storeys;
  if (W * D > perFloorCap + 0.05) return fail(`FSI ${env.fsi}: each of ${v.storeys} floor(s) may be ${r2(perFloorCap)} m²; the long-plot plan needs ${r2(W * D)} m²`);

  const floors: FloorGeo[] = [];
  for (let f = 0; f < floorsN; f++) {
    const cells: Cell[] = [];
    const kd = Math.min(SZ.kitchenD[k], Df);
    if (f === 0) {
      if (Df - kd >= 1.1) cells.push({ name: 'Kitchen', kind: 'kitchen', x0: 0, x1: wL, y0: 0, y1: kd }, { name: 'Utility', kind: 'utility', x0: 0, x1: wL, y0: kd, y1: Df });
      else cells.push({ name: 'Kitchen', kind: 'kitchen', x0: 0, x1: wL, y0: 0, y1: Df });
      cells.push({ name: 'Living + dining hall', kind: 'hall', x0: wL, x1: W, y0: 0, y1: Df });
      if (b.pooja) cells.push({ name: 'Pooja niche', kind: 'pooja_niche', x0: r2(W - 0.8), x1: W, y0: 0, y1: 0.8 });
    } else {
      if (frontBeds >= 1) cells.push({ name: 'Bedroom', kind: 'bedroom', x0: 0, x1: wL, y0: 0, y1: Df });
      else cells.push({ name: 'Balcony (open)', kind: 'balcony', x0: 0, x1: wL, y0: 0, y1: Df });
      if (frontBeds >= 2) cells.push({ name: 'Bedroom', kind: 'bedroom', x0: xP1, x1: W, y0: 0, y1: Df });
      else cells.push({ name: 'Family lounge', kind: 'lounge', x0: xP1, x1: W, y0: 0, y1: Df, open: ['S'] });
    }
    const frontPass = f === 1 && frontBeds >= 1;
    cells.push({ name: f === 0 ? 'Passage' : 'Upper passage', kind: 'lobby', x0: xP0, x1: xP1, y0: frontPass ? 0 : Df, y1: r2(Df + H) });
    const lay = (slots: Slot[], x0: number, x1: number, fillName: string, fillKind: Kind): string | null => {
      if (!slots.length) { cells.push({ name: fillName, kind: fillKind, x0, x1, y0: Df, y1: r2(Df + H) }); return null; }
      let sl = slots;
      let d = distribute(H, sl);
      let fill = false;
      if (!d) { sl = [...slots, slot(fillName, fillKind, 0, 0, 99, 0.01)]; d = distribute(H, sl); fill = true; }
      if (!d) return 'A column of the long-plot plan does not fit';
      let y = Df;
      sl.forEach((s0, i) => {
        const y1 = i === sl.length - 1 ? r2(Df + H) : r2(y + d![i]);
        const small = fill && i === sl.length - 1 && y1 - y < 2.6;
        // a leftover too small for a room becomes a store; a stair or bath is never resized (they stack on every floor)
        if (small && y1 - y < 0.5) { if (cells.length) { const prev = [...cells].reverse().find((c) => c.x0 === x0 && c.x1 === x1 && c.kind !== 'stair' && c.kind !== 'bath'); if (prev) { prev.y1 = y1; return; } } }
        cells.push({ name: small ? 'Store' : s0.name, kind: small ? 'store' : s0.kind, x0, x1, y0: r2(y), y1 });
        y = y1;
      });
      return null;
    };
    let e = lay(L[f], 0, wL, two && f === 0 ? 'Dining' : 'Study', two && f === 0 ? 'dining' : 'study'); if (e) return fail(e);
    e = lay(R[f], xP1, W, 'Study', 'study'); if (e) return fail(e);
    // rear band: master suite; on a G+1 the ground floor has the parents' room and an attached bath that the master bath stacks over
    const gfParents = two && f === 0;
    const y0 = r2(Df + H);
    const mbw = two && f === 1 ? masterBathW - 0.3 : masterBathW;   // upstairs the master takes 0.3 m from its bath: it stays the largest bedroom
    cells.push({ name: gfParents ? 'Bedroom (parents)' : 'Master bedroom', kind: 'master', x0: 0, x1: r2(W - mbw), y0, y1: D });
    cells.push({ name: gfParents ? 'Attached bath' : 'Master bath', kind: 'mbath', x0: r2(W - mbw), x1: W, y0, y1: D });
    floors.push({ label: f === 0 ? 'GROUND FLOOR' : 'FIRST FLOOR', cells });
  }
  // number the bedrooms front to back (the master and the parents' room are named already)
  let n = 2;
  for (const fl of floors) for (const c of fl.cells.filter((x) => x.kind === 'bedroom' && x.name === 'Bedroom').sort((a, c) => a.y0 - c.y0 || a.x0 - c.x0)) c.name = `Bedroom ${n++}`;
  notes.push(`Long-plot plan: kitchen and living at the front; a ${P} m passage serves bedrooms on both sides; the master suite sits across the rear${two ? '; bedrooms upstairs, parents’ room on the ground floor' : ''}.`);
  if (!useStair) notes.push('No internal stair: terrace access needs an external steel stair (add it before building).');
  return { W, D, floors, notes, failures: [], frontOpen: placeFront(env, D) };
}

// ───────── Courtyard plan (single storey, wider plots) ─────────
// Rooms ring an open-to-sky court. A covered verandah (lobby) runs round the court: full-width strips at the front and rear
// and side strips between the columns. Every room opens onto the verandah, so no corridor is needed.
// Front band: living + dining. Rear band: master suite, attached bath, common bath, store.
// Side columns: bedrooms on the right; kitchen, common bath(s) and any remaining bedrooms on the left.
const VERANDAH_M = 1.2;
const COURT_MIN_M = 3.0;
function buildCourt(b: Brief, env: SiteEnvelope, v: Variant): Built {
  const k = env.band, B = b.bedrooms, notes: string[] = [];
  const fail = (m: string): Built => ({ W: 0, D: 0, floors: [], notes, failures: [m], frontOpen: 0 });
  if (v.storeys !== 1) return fail('Courtyard plan is single storey for now');
  if (B < 2) return fail('Courtyard plan is for two or more bedrooms');
  const V = VERANDAH_M;
  const W = snapDown(env.envW);
  if (W < 11.4 - 1e-6) return fail(`Courtyard plan needs ${11.4} m buildable width; only ${env.envW} m is buildable`);
  if (W > 18.5 + 1e-6) return fail("Courtyard plan is designed for plots up to about 18 m buildable width");
  // side columns wide enough for a bedroom; the court keeps at least COURT_MIN_M
  const Lw = snap(Math.max(3.0, Math.min(4.2, (W - 2 * V - COURT_MIN_M) / 2)));
  const Cw = r2(W - 2 * Lw - 2 * V);
  if (Cw < COURT_MIN_M - 1e-6) return fail(`Court of ${Cw} m is too narrow; the plot needs a wider frontage`);
  const Fd = SZ.livingD[k], Rd = [3.6, 3.7, 3.9, 4.2][k];
  const Dcap = env.carInFront ? Math.min(env.envD, env.maxDepthWithCar) : env.envD;
  const H = snapDown(Dcap - Fd - Rd);              // front verandah, columns + court, rear verandah
  const Hc = r2(H - 2 * V);                        // the court and side columns
  if (Hc < COURT_MIN_M - 1e-6) return fail(`Court of ${r2(Hc)} m deep is too short; the plot needs more depth`);
  const D = r2(Fd + H + Rd);
  if (W * D - Cw * Hc > env.fsiCapSqm + 0.05) return fail(`FSI ${env.fsi}: the courtyard plan needs ${r2(W * D - Cw * Hc)} m² built-up; FSI allows ${r2(env.fsiCapSqm)} m²`);

  // ── What goes where ──
  const nb = B - 1;                                  // bedrooms besides the master
  const cb = Math.max(1, Math.ceil(nb / 2));         // common baths (the master has its own)
  const Mw = snap(Math.min(W - 2.0, 5.6)), MB = 2.0, CB = 2.0;
  const cbRear = W - Mw - MB >= CB + 1.0 - 1e-6 ? 1 : 0;   // one common bath in the rear band when it fits
  const cbSide = cb - cbRear;
  const bedMin = SZ.min.bedW, bedT = 3.5, kd = SZ.kitchenD[k];
  const nbRight = Math.min(nb, Math.floor(Hc / bedT + 1e-6));
  const nbLeft = nb - nbRight;
  if (kd + cbSide * 2.4 + nbLeft * bedMin > Hc + 1e-6) return fail(`The side columns need ${r2(kd + cbSide * 2.4 + nbLeft * bedMin)} m depth; only ${r2(Hc)} m is available`);
  type Sl = { name: string; kind: Kind; min: number; target: number; cap: number; weight: number };
  const bedSl = (): Sl => ({ name: 'Bedroom', kind: 'bedroom', min: bedMin, target: bedT, cap: 4.4, weight: 1 });
  const leftSlots: Sl[] = [{ name: 'Kitchen', kind: 'kitchen', min: 2.4, target: kd, cap: Math.max(kd + 0.4, 5.0), weight: 1 }];
  for (let i = 0; i < cbSide; i++) leftSlots.push({ name: 'Common bath', kind: 'bath', min: 2.4, target: 2.4, cap: 2.6, weight: 0.1 });
  for (let i = 0; i < nbLeft; i++) leftSlots.push(bedSl());
  const rightSlots: Sl[] = Array.from({ length: nbRight }, bedSl);

  const yc0 = r2(Fd + V), yc1 = r2(Fd + H - V);    // the columns and court run between the two verandah strips
  const column = (slots: Sl[], x0: number, x1: number): Cell[] | string => {
    const out: Cell[] = [];
    const sl: Sl[] = [...slots, { name: 'Store', kind: 'store', min: 0, target: 0, cap: 99, weight: 0.01 }];
    const d = distribute(Hc, sl);
    if (!d) return 'A side column of the courtyard plan does not fit';
    let y = yc0;
    sl.forEach((s, i) => {
      const y1 = i === sl.length - 1 ? yc1 : r2(y + d[i]);
      if (y1 - y < 0.05) return;
      if (s.kind === 'store' && y1 - y < 1.0 && out.length) { out[out.length - 1].y1 = y1; }
      else out.push({ name: s.name, kind: s.kind, x0, x1, y0: r2(y), y1 });
      y = y1;
    });
    if (out.length) out[out.length - 1].y1 = yc1;      // the column ends exactly on the verandah line
    return out;
  };
  const leftCol = column(leftSlots, 0, Lw), rightCol = column(rightSlots, r2(W - Lw), W);
  if (typeof leftCol === 'string') return fail(leftCol);
  if (typeof rightCol === 'string') return fail(rightCol);

  const cells: Cell[] = [];
  // front band
  const Lf = snap(Math.min(W - 2.6, Math.max(4.0, W * 0.55)));
  cells.push({ name: 'Living', kind: 'living', x0: 0, x1: Lf, y0: 0, y1: Fd });
  cells.push({ name: 'Dining', kind: 'dining', x0: Lf, x1: W, y0: 0, y1: Fd });
  if (b.pooja) cells.push({ name: 'Pooja niche', kind: 'pooja_niche', x0: r2(Lf - 0.8), x1: Lf, y0: 0, y1: 0.8 });
  // rear band
  const yR = r2(Fd + H);
  cells.push({ name: 'Master bedroom', kind: 'master', x0: 0, x1: Mw, y0: yR, y1: D });
  cells.push({ name: 'Master bath', kind: 'mbath', x0: Mw, x1: r2(Mw + MB), y0: yR, y1: D });
  let xr0 = r2(Mw + MB);
  if (cbRear) { cells.push({ name: 'Common bath', kind: 'bath', x0: xr0, x1: r2(xr0 + CB), y0: yR, y1: D }); xr0 = r2(xr0 + CB); }
  if (W - xr0 >= 1.0) cells.push({ name: 'Store', kind: 'store', x0: xr0, x1: W, y0: yR, y1: D });
  else cells[cells.length - 1].x1 = W;
  // verandah: full-width front and rear strips, side strips between the columns
  cells.push({ name: 'Verandah', kind: 'lobby', x0: 0, x1: W, y0: Fd, y1: yc0, open: ['F', 'R'] });
  cells.push({ name: 'Verandah', kind: 'lobby', x0: 0, x1: W, y0: yc1, y1: r2(Fd + H), open: ['F', 'R'] });
  cells.push({ name: 'Verandah', kind: 'lobby', x0: Lw, x1: r2(Lw + V), y0: yc0, y1: yc1, open: ['S', 'N', 'F', 'R'] });
  cells.push({ name: 'Verandah', kind: 'lobby', x0: r2(W - Lw - V), x1: r2(W - Lw), y0: yc0, y1: yc1, open: ['S', 'N', 'F', 'R'] });
  cells.push({ name: 'Court (open to sky)', kind: 'balcony', x0: r2(Lw + V), x1: r2(W - Lw - V), y0: yc0, y1: yc1, open: ['S', 'N', 'F', 'R'] });
  cells.push(...(leftCol as Cell[]), ...(rightCol as Cell[]));
  // number the bedrooms front to back
  let n = 2;
  for (const c of cells.filter((x) => x.kind === 'bedroom').sort((a, c) => a.y0 - c.y0 || a.x0 - c.x0)) c.name = `Bedroom ${n++}`;
  notes.push(`Courtyard plan: rooms ring an open court of about ${r2(Cw)} × ${r2(Hc)} m. A ${V} m covered verandah runs round it and every room opens onto it, so there are no corridors and every room has light from the court.`);
  notes.push('Single storey. The court gives daylight and air to the centre of the house and keeps the Brahmasthan open (Vastu).');
  return { W, D, floors: [{ label: 'GROUND FLOOR', cells }], notes, failures: [], frontOpen: placeFront(env, D) };
}

// ───────── Checks (computer) ─────────
function clearOf(c: Cell, W: number, D: number, cells: Cell[] = []) {
  // a side that is all balcony is an outside wall, 230 mm on the line between the two
  const onBalcony = (side: 'S' | 'N' | 'F' | 'R') => c.kind !== 'balcony' && cells.some((o) => {
    if (o.kind !== 'balcony' || o.open?.length) return false;
    const e = 1e-6, x = side === 'S' ? Math.abs(o.x1 - c.x0) < e : side === 'N' ? Math.abs(o.x0 - c.x1) < e : false, y = side === 'F' ? Math.abs(o.y1 - c.y0) < e : side === 'R' ? Math.abs(o.y0 - c.y1) < e : false;
    return (x && o.y0 <= c.y0 + e && o.y1 >= c.y1 - e) || (y && o.x0 <= c.x0 + e && o.x1 >= c.x1 - e);
  });
  const ded = (side: 'S' | 'N' | 'F' | 'R', edge: boolean) => (c.kind === 'balcony' ? 0 : edge ? EXT : c.open?.includes(side) ? 0 : onBalcony(side) ? EXT / 2 : INT);
  const w = c.x1 - c.x0 - ded('S', c.x0 < 1e-6) - ded('N', Math.abs(c.x1 - W) < 1e-6);
  const d = c.y1 - c.y0 - ded('F', c.y0 < 1e-6) - ded('R', Math.abs(c.y1 - D) < 1e-6);
  return { w: r2(w), d: r2(d), a: r2(w * d) };
}
function shared(a: Cell, b: Cell) {
  const e = 1e-6; let L = 0;
  if (Math.abs(a.x1 - b.x0) < e || Math.abs(b.x1 - a.x0) < e) L = Math.max(L, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  if (Math.abs(a.y1 - b.y0) < e || Math.abs(b.y1 - a.y0) < e) L = Math.max(L, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  return L;
}
const overlaps = (a: Cell, b: Cell) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;

function checkPlan(bt: Built, env: SiteEnvelope, b: Brief): PlanCheck[] {
  const out: PlanCheck[] = []; const { W, D, floors } = bt;
  const add = (item: string, ok: boolean, detail: string, soft = false, suggestion?: string) => out.push({ item, status: ok ? 'PASS' : soft ? 'WARNING' : 'ERROR', detail, suggestion });
  add('Building inside setback envelope', W <= env.envW + 1e-6 && D <= env.envD + 1e-6, `${W} × ${D} m vs ${env.envW} × ${env.envD} m`);
  let total = 0;
  for (const f of floors) {
    const open = f.cells.filter((c) => c.kind === 'balcony').reduce((s, c) => s + (c.x1 - c.x0) * (c.y1 - c.y0), 0);
    total += W * D - open;
    // tiling: cells must cover the footprint without overlap
    const area = f.cells.filter((c) => c.kind !== 'pooja_niche').reduce((s, c) => s + (c.x1 - c.x0) * (c.y1 - c.y0), 0);
    add(`${f.label}: rooms tile the footprint`, Math.abs(area - W * D) < 0.05, `${r2(area)} of ${r2(W * D)} m²`);
    const cs = f.cells.filter((c) => c.kind !== 'pooja_niche');
    let ov = false; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (overlaps(cs[i], cs[j])) ov = true;
    add(`${f.label}: no overlapping rooms`, !ov, ov ? 'overlap found' : 'none');
  }
  add('Total built-up within FSI', total <= env.fsiCapSqm + 0.05, `${r2(total)} m² (${Math.round(total * SQFT)} sqft) vs ${env.fsiCapSqm} m² (FSI ${env.fsi}); balconies counted open, staircase counted`);
  const all = floors.flatMap((f, fi) => f.cells.map((c) => ({ f, fi, c, cl: clearOf(c, W, D, f.cells) })));
  // bedroom count preservation (Test A)
  const beds = all.filter((o) => o.c.kind === 'bedroom' || o.c.kind === 'master');
  add('All requested bedrooms present', beds.length === b.bedrooms, `${beds.length} of ${b.bedrooms}`);
  const tag = (o: { f: FloorGeo; c: Cell }) => `${o.f.label === 'GROUND FLOOR' ? 'GF' : 'FF'} ${o.c.name}`;
  for (const o of all) {
    const { c, cl } = o; const mn = Math.min(cl.w, cl.d), ratio = Math.max(cl.w, cl.d) / Math.max(mn, 0.01);
    if (c.kind === 'master') add(`${tag(o)}: habitable room min (≥9.5 m², ≥2.4 m)`, cl.a >= 9.5 && mn >= 2.4, `${cl.a} m², ${cl.w}×${cl.d} m`);
    if (c.kind === 'bedroom') add(`${tag(o)}: habitable room min (≥7.5 m², ≥2.4 m)`, cl.a >= 7.5 && mn >= 2.4, `${cl.a} m², ${cl.w}×${cl.d} m`);
    if (c.kind === 'hall' || c.kind === 'living') add(`${tag(o)}: living min (≥9.5 m², ≥3.0 m)`, cl.a >= 9.5 && mn >= 3.0, `${cl.a} m², ${cl.w}×${cl.d} m`);
    if (c.kind === 'kitchen') add(`${tag(o)}: kitchen min (≥5.0 m², ≥1.8 m)`, cl.a >= 5 && mn >= 1.8, `${cl.a} m², ${cl.w}×${cl.d} m`);
    if (c.kind === 'bath' || c.kind === 'mbath') add(`${tag(o)}: bath + WC min (≥2.8 m², ≥1.2 m)`, cl.a >= 2.8 && mn >= 1.2, `${cl.a} m², ${cl.w}×${cl.d} m`);
    if (c.kind === 'stair') add(`${tag(o)}: dog-leg stair fits (2.1 × 2.75 m clear)`, Math.min(cl.w, cl.d) >= 2.1 - 1e-6 && Math.max(cl.w, cl.d) >= 2.75 - 1e-6, `${cl.w}×${cl.d} m clear`);
    if (['master', 'bedroom', 'kitchen', 'study'].includes(c.kind) || ((c.kind === 'hall' || c.kind === 'living') && !c.open?.length)) add(`${tag(o)}: proportion ≤ 1.7`, ratio <= 1.7, ratio.toFixed(2), true);
    if (c.kind === 'bath' || c.kind === 'mbath') add(`${tag(o)}: bath not a long strip (≤ 2.1)`, ratio <= 2.1, ratio.toFixed(2), true);
    if (c.kind === 'lobby' && o.fi === 0) add(`${tag(o)}: lobby not a corridor (≤ 3.5 : 1)`, Math.max(cl.w, cl.d) / Math.max(0.01, mn) <= 3.5, `${cl.w}×${cl.d} m`, true);
    if (['store', 'wash', 'dress', 'utility'].includes(c.kind) && cl.a < 1.0) add(`${tag(o)}: usable size (≥1.0 m²)`, false, `${cl.a} m²`, true);
    if (['master', 'bedroom', 'hall', 'living', 'kitchen', 'study', 'lounge'].includes(c.kind) && !(c.kind === 'lounge' && c.open?.length)) {
      const ext = c.x0 < 1e-6 || Math.abs(c.x1 - W) < 1e-6 || c.y0 < 1e-6 || Math.abs(c.y1 - D) < 1e-6;
      add(`${tag(o)}: has an external wall for light/ventilation`, ext, ext ? 'yes' : 'internal room');
    }
    if (c.kind === 'bath' || c.kind === 'mbath') {
      const ext = c.x0 < 1e-6 || Math.abs(c.x1 - W) < 1e-6 || c.y0 < 1e-6 || Math.abs(c.y1 - D) < 1e-6;
      add(`${tag(o)}: ventilator on external wall`, ext, ext ? 'yes' : 'needs duct', true);
    }
  }
  // access: every room opens off circulation (or its parent), never through another bedroom
  const CIRC: Kind[] = ['living', 'dining', 'hall', 'lobby', 'lounge'];
  for (const f of floors) for (const c of f.cells) {
    if (CIRC.includes(c.kind) || c.kind === 'pooja_niche' || c.kind === 'balcony') continue;
    const parents: Kind[] = c.kind === 'mbath' ? ['dress', 'master'] : c.kind === 'dress' ? ['master'] : c.kind === 'bath' ? ['wash', ...CIRC]
      : c.kind === 'utility' ? ['kitchen', 'wash', ...CIRC] : c.kind === 'store' ? [...CIRC, 'kitchen', 'utility', 'stair', 'wash'] : c.kind === 'stair' ? [...CIRC] : CIRC;
    const best = Math.max(0, ...f.cells.filter((o) => o !== c && parents.includes(o.kind)).map((o) => shared(c, o)));
    add(`${f.label === 'GROUND FLOOR' ? 'GF' : 'FF'} ${c.name}: door off ${parents[0] === 'dress' ? 'master suite' : 'circulation'}`, best >= 0.9 - 1e-6, `${r2(best)} m shared wall`);
  }
  if (beds.length > 1) {
    const masters = beds.filter((o) => o.c.kind === 'master'); const m = masters.length ? masters.reduce((a, c) => (c.cl.a > a.cl.a ? c : a)) : undefined; const other = Math.max(...beds.filter((o) => o !== m).map((o) => o.cl.a));
    if (m) add('Master is the largest bedroom', m.cl.a > other, `${m.cl.a} vs ${other} m²`);
  }
  if (floors.length > 1) {
    const st = (f: FloorGeo) => f.cells.find((c) => c.kind === 'stair')!;
    const a = st(floors[0]), s = st(floors[1]);
    add('Stair in the same position on every floor', a.x0 === s.x0 && a.x1 === s.x1 && a.y0 === s.y0 && a.y1 === s.y1, `${a.x0}–${a.x1} × ${a.y0}–${a.y1} m`);
    for (const bth of floors[1].cells.filter((c) => c.kind === 'bath' || c.kind === 'mbath')) {
      const below = floors[0].cells.filter((g) => overlaps(g, bth) && g.kind !== 'pooja_niche').map((g) => g.kind);
      add(`FF ${bth.name} stacks over a wet area`, below.every((t) => ['bath', 'mbath', 'utility', 'wash', 'kitchen'].includes(t)), `below: ${below.join(', ')}`, true);
      add(`FF ${bth.name} not above pooja or kitchen hob`, !below.includes('pooja'), below.join(', '));
    }
  }
  out.push({ item: 'NBC minimum values', status: 'UNVERIFIED', detail: 'from neevv rule set; verify against the NBC 2016 text' });
  out.push({ item: 'Setbacks and FSI', status: 'UNVERIFIED', detail: `${env.setbackSource} setbacks F${env.setbacks.front}/R${env.setbacks.rear}/S${env.setbacks.left}–${env.setbacks.right} m, FSI ${env.fsi} (${env.fsiSource}) — confirm with local building regulations` });
  return out;
}

// ───────── Area the brief needs (for the verdict) ─────────
export function briefAreaSqm(b: Brief, env: SiteEnvelope, storeys: number): number {
  const k = env.band, need = bathNeed(b, storeys);
  const net = 12 + (b.bedrooms - 1) * 2 + 7.5 + SZ.kitchenW[k] * SZ.kitchenD[k] * 0.85 + 11 + (b.bedrooms - 1) * 9.5
    + ((need.masterAttached ? 1 : 0) + need.commonBaths) * 3.6 + (b.pooja ? 1.5 : 0);
  return r2(net * 1.3 + storeys * 7.5);
}

// ───────── Public API ─────────
export interface PlanOption {
  id: string; title: string; storeys: 1 | 2; serviceSide: 'left' | 'right';
  widthM: number; depthM: number; floors: { floor: number; label: string; rooms: Room[] }[];
  builtUpSqm: number; builtUpSqft: number; fsiUsed: number; frontOpenM: number; parkingNote: string; parkingMode: Brief['parking'];
  vastuScore: number; checks: PlanCheck[]; notes: string[]; recommended: boolean;
  openings: PlanOpening[]; structuralGrid: { xs: number[]; ys: number[] };
}
export interface PlanOpening {
  id: string; floor: number; roomId: string; room: string; type: 'door' | 'window' | 'ventilator';
  wall: 'front' | 'rear' | 'left' | 'right' | 'internal';   // building wall for exterior openings
  face: 'front' | 'rear' | 'left' | 'right';                // side of the room the opening sits on
  positionMm: number;                                        // centre, measured along that side from the room's origin corner
  widthMm: number; heightMm: number; sillHeightMm: number; material: string; quantity: 1; main?: boolean;
}
export interface PlanResult {
  status: 'OK' | 'INFEASIBLE' | 'UNSUPPORTED';
  version: string; envelope: SiteEnvelope; verdict: string; options: PlanOption[];
  reasons: string[]; alternatives: { label: string; brief: Partial<Brief>; verified: boolean; note: string }[];
  checks: PlanCheck[];
}

// ───────── Openings (doors on the real shared wall with the room's access, windows on real external walls) ─────────
const CIRC_KINDS: Kind[] = ['living', 'dining', 'hall', 'lobby', 'lounge'];
function accessParents(c: Cell): Kind[] {
  return c.kind === 'mbath' ? ['dress', 'master'] : c.kind === 'dress' ? ['master'] : c.kind === 'bath' ? ['wash', ...CIRC_KINDS]
    : c.kind === 'utility' ? ['kitchen', 'wash', ...CIRC_KINDS] : c.kind === 'store' ? [...CIRC_KINDS, 'kitchen', 'utility', 'wash']
    : c.kind === 'balcony' ? ['lounge', 'bedroom', 'master', 'study', 'lobby'] : CIRC_KINDS;
}
type Side = 'S' | 'N' | 'F' | 'R';
function sharedEdge(a: Cell, b: Cell): { side: Side; from: number; to: number } | null {
  const e = 1e-6;
  if (Math.abs(a.x0 - b.x1) < e || Math.abs(a.x1 - b.x0) < e) {
    const from = Math.max(a.y0, b.y0), to = Math.min(a.y1, b.y1);
    if (to - from > e) return { side: Math.abs(a.x0 - b.x1) < e ? 'S' : 'N', from, to };
  }
  if (Math.abs(a.y0 - b.y1) < e || Math.abs(a.y1 - b.y0) < e) {
    const from = Math.max(a.x0, b.x0), to = Math.min(a.x1, b.x1);
    if (to - from > e) return { side: Math.abs(a.y0 - b.y1) < e ? 'F' : 'R', from, to };
  }
  return null;
}
interface RawOpening { cell: Cell; fi: number; type: PlanOpening['type']; side: Side; centre: number; widthMm: number; heightMm: number; sill: number; material: string; exterior: boolean; main?: boolean }
/** neevv studio: a kitchen door on a hall at least this deep moves in from the front wall; in a shallower hall it would take the dining table's place. */
const KITCHEN_DOOR_HALL_M = 3.6, KITCHEN_DOOR_BACK_M = 0.5;
function makeOpenings(bt: Built): RawOpening[] {
  const out: RawOpening[] = [];
  const { W, D } = bt;
  bt.floors.forEach((f, fi) => {
    for (const c of f.cells) {
      if (c.kind === 'pooja_niche') continue;
      // door
      if (!CIRC_KINDS.includes(c.kind) && c.kind !== 'stair') {
        let best: { side: Side; from: number; to: number } | null = null;
        for (const o of f.cells) {
          if (o === c || !accessParents(c).includes(o.kind)) continue;
          const se = sharedEdge(c, o); if (se && (!best || se.to - se.from > best.to - best.from)) best = se;
        }
        if (best) {
          const isBath = c.kind === 'bath' || c.kind === 'mbath';
          // the frame sits in the clear length between the cross walls: 230 mm at an outer wall, half a partition elsewhere
          const span = best.side === 'F' || best.side === 'R' ? W : D;
          const lo = best.from + (best.from < 1e-6 ? EXT : INT), hi = best.to - (Math.abs(best.to - span) < 1e-6 ? EXT : INT);
          const most = Math.floor(((hi - lo) * 1000 + 1e-6) / 50) * 50;
          const want = c.kind === 'balcony' ? Math.min(1800, most - 100) : isBath ? 750 : c.kind === 'store' || c.kind === 'wash' || c.kind === 'dress' ? 750 : c.kind === 'pooja' ? 750 : 900;
          const w = Math.min(want, most);
          const setBack = bt.studio && c.kind === 'kitchen' && best.from < 1e-6 && (best.side === 'S' || best.side === 'N')
            && f.cells.some((o) => ['hall', 'living', 'dining'].includes(o.kind) && o.y1 - o.y0 >= KITCHEN_DOOR_HALL_M && sharedEdge(c, o));
          if (w >= 600 && !(c.kind === 'balcony' && c.open?.length)) out.push({ cell: c, fi, type: 'door', side: best.side, centre: setBack ? Math.max(lo + INT + w / 2000, hi - w / 2000 - KITCHEN_DOOR_BACK_M) : lo + Math.min((hi - lo) / 2, INT + w / 2000), widthMm: w, heightMm: 2100, sill: 0,
            material: isBath ? 'WPC frame, PVC shutter' : c.kind === 'balcony' ? 'UPVC sliding door, clear glass' : 'Sal wood frame, flush door shutter', exterior: false });
        }
      }
      // exterior edges of this cell
      const ext: { side: Side; len: number; from: number; to: number }[] = [];
      if (c.y0 < 1e-6) ext.push({ side: 'F', len: c.x1 - c.x0, from: c.x0, to: c.x1 });
      if (Math.abs(c.y1 - D) < 1e-6) ext.push({ side: 'R', len: c.x1 - c.x0, from: c.x0, to: c.x1 });
      if (c.x0 < 1e-6) ext.push({ side: 'S', len: c.y1 - c.y0, from: c.y0, to: c.y1 });
      if (Math.abs(c.x1 - W) < 1e-6) ext.push({ side: 'N', len: c.y1 - c.y0, from: c.y0, to: c.y1 });
      ext.sort((a, b) => b.len - a.len);
      // main entrance: front wall of the GF living / hall
      if (fi === 0 && (c.kind === 'living' || c.kind === 'hall') && c.y0 < 1e-6) {
        const centre = c.kind === 'hall' ? c.x0 + Math.min(1.2, (c.x1 - c.x0) / 3) : (c.x0 + c.x1) / 2 - 0.6;
        out.push({ cell: c, fi, type: 'door', side: 'F', centre, widthMm: 1050, heightMm: 2100, sill: 0, material: 'Teak wood frame, panelled main door', exterior: true, main: true });
      }
      if (!ext.length || ['store', 'dress', 'wash', 'balcony', 'lobby', 'pooja'].includes(c.kind)) continue;
      const isWet = c.kind === 'bath' || c.kind === 'mbath';
      const spec = isWet ? { w: 600, h: 450, sill: 2100, t: 'ventilator' as const, m: 'Aluminium frame, frosted glass louvres' }
        : c.kind === 'kitchen' ? { w: 1200, h: 1050, sill: 1050, t: 'window' as const, m: 'UPVC frame, clear glass, MS grille' }
        : c.kind === 'stair' ? { w: 900, h: 900, sill: 1500, t: 'window' as const, m: 'UPVC frame, clear glass, MS grille' }
        : c.kind === 'utility' ? { w: 900, h: 900, sill: 1200, t: 'window' as const, m: 'UPVC frame, clear glass, MS grille' }
        : (c.kind === 'living' || c.kind === 'hall' || c.kind === 'lounge') ? { w: 1800, h: 1500, sill: 750, t: 'window' as const, m: 'UPVC frame, clear glass, MS grille' }
        : { w: 1500, h: 1200, sill: 900, t: 'window' as const, m: 'UPVC frame, clear glass, MS grille' };
      const edges = ['master', 'living', 'hall', 'lounge'].includes(c.kind) || (c.kind === 'bedroom' && ext.length > 1) ? ext.slice(0, 2) : ext.slice(0, 1);
      for (const e of edges) {
        const w = Math.min(spec.w, Math.round(e.len * 1000) - 600);
        if (w < 450) continue;
        let centre = (e.from + e.to) / 2;
        // keep the living-room window clear of the main door
        if (fi === 0 && e.side === 'F' && (c.kind === 'living' || c.kind === 'hall')) centre = Math.min(e.to - w / 2000 - 0.3, centre + 0.9);
        out.push({ cell: c, fi, type: spec.t, side: e.side, centre, widthMm: w, heightMm: spec.h, sill: spec.sill, material: spec.m, exterior: true });
      }
    }
  });
  return out;
}

/** Column lines chosen from real wall lines (≤ 5 m spans) so columns sit in walls, not in the middle of rooms. */
function structuralGrid(bt: Built): { xs: number[]; ys: number[] } {
  const pick = (len: number, cands: number[], coverage: (v: number) => number): number[] => {
    const cs = Array.from(new Set(cands.map((v) => r2(v)))).filter((v) => v > 0.6 && v < len - 0.6).sort((a, b) => a - b);
    const out = [0]; let prev = 0;
    while (len - prev > 5.0 + 1e-6) {
      const opts = cs.filter((v) => v > prev + 1.2 && v <= prev + 5.0 + 1e-6);
      if (!opts.length) {
        // a last bay just over 5 m (≤ 5.1 m) stays on the outer wall — never a sliver bay 50 mm from the wall
        if (len - prev <= MAX_COLUMN_SPAN_M + 1e-6) break;
        // otherwise split what is left evenly rather than leaving a short end bay
        const n = Math.ceil((len - prev) / 5.0 - 1e-6);
        prev = r2(prev + (len - prev) / n); out.push(prev); continue;
      }
      const best = opts.reduce((a, b) => (coverage(b) + (b - prev) / 25 > coverage(a) + (a - prev) / 25 ? b : a));
      out.push(best); prev = best;
    }
    out.push(r2(len));
    return out;
  };
  const cells = bt.floors.flatMap((f) => f.cells.filter((c) => c.kind !== 'pooja_niche'));
  const total = bt.floors.length;
  const covX = (x: number) => cells.filter((c) => Math.abs(c.x0 - x) < 1e-6 || Math.abs(c.x1 - x) < 1e-6).reduce((s, c) => s + (c.y1 - c.y0), 0) / (2 * bt.D * total);
  const covY = (y: number) => cells.filter((c) => Math.abs(c.y0 - y) < 1e-6 || Math.abs(c.y1 - y) < 1e-6).reduce((s, c) => s + (c.x1 - c.x0), 0) / (2 * bt.W * total);
  return { xs: pick(bt.W, cells.flatMap((c) => [c.x0, c.x1]), covX), ys: pick(bt.D, cells.flatMap((c) => [c.y0, c.y1]), covY) };
}

/** The end of the stair that meets the hall or lobby. The stair is open there, without a wall. */
function stairMouthSide(c: Cell, cells: Cell[]): Side | null {
  const ends: Side[] = c.x1 - c.x0 >= c.y1 - c.y0 ? ['S', 'N'] : ['F', 'R'];
  const run = (s: Side) => cells.reduce((n, o) => { const e = o !== c && CIRC_KINDS.includes(o.kind) ? sharedEdge(c, o) : null; return e?.side === s ? n + e.to - e.from : n; }, 0);
  const best = ends.reduce((a, b) => (run(b) > run(a) ? b : a));
  return run(best) >= 0.9 ? best : null;
}

function toApp(bt: Built, side: 'left' | 'right'): { floor: number; label: string; rooms: Room[] }[] {
  return bt.floors.map((f, fi) => ({
    floor: fi, label: f.label,
    rooms: f.cells.map((c, i) => {
      const w = r2(c.x1 - c.x0), x = side === 'left' ? c.x0 : r2(bt.W - c.x1);
      const mouth = c.kind === 'stair' ? stairMouthSide(c, f.cells) : null;
      const openTo = (mouth ? [mouth] : c.open ?? []).map((o) => o === 'F' ? 'front' as const : o === 'R' ? 'rear' as const
        : (o === 'S') === (side === 'left') ? 'left' as const : 'right' as const);
      return { id: `f${fi}_${c.kind}_${i}`, name: c.name, type: KIND_TO_TYPE[c.kind], x, y: c.y0, width: w, depth: r2(c.y1 - c.y0), floor: fi, ...(openTo.length ? { openTo } : {}) };
    }),
  }));
}

function appOpeningsAndGrid(bt: Built, side: 'left' | 'right', floors: { floor: number; rooms: Room[] }[]): { openings: PlanOpening[]; structuralGrid: { xs: number[]; ys: number[] } } {
  const mirror = side === 'right';
  const raw = makeOpenings(bt);
  const sideToApp = (s: Side): PlanOpening['face'] => s === 'F' ? 'front' : s === 'R' ? 'rear' : s === 'S' ? (mirror ? 'right' : 'left') : (mirror ? 'left' : 'right');
  const openings: PlanOpening[] = raw.map((o, i) => {
    const idx = bt.floors[o.fi].cells.indexOf(o.cell);
    const room = floors[o.fi].rooms[idx];
    const face = sideToApp(o.side);
    // position along the room side, from the room's app-frame origin corner
    let pos = (o.side === 'F' || o.side === 'R') ? o.centre - o.cell.x0 : o.centre - o.cell.y0;
    if (mirror && (o.side === 'F' || o.side === 'R')) pos = (o.cell.x1 - o.cell.x0) - pos;
    return { id: `${o.type === 'door' ? 'D' : o.type === 'window' ? 'W' : 'V'}${o.fi}${String(i + 1).padStart(2, '0')}`, floor: o.fi, roomId: room.id, room: room.name, type: o.type,
      wall: o.exterior ? face : 'internal', face, positionMm: Math.round(pos * 1000), widthMm: o.widthMm, heightMm: o.heightMm, sillHeightMm: o.sill, material: o.material, quantity: 1, main: o.main };
  });
  const g = structuralGrid(bt);
  const xs = mirror ? g.xs.map((x) => r2(bt.W - x)).sort((a, b) => a - b) : g.xs;
  return { openings, structuralGrid: { xs, ys: g.ys } };
}

export function isSupportedPlot(b: Pick<Brief, 'plotWidthFt' | 'plotDepthFt'>) {
  return b.plotWidthFt >= MIN_PLOT.widthFt && b.plotDepthFt >= MIN_PLOT.depthFt && b.plotWidthFt * b.plotDepthFt >= MIN_PLOT.areaSqft;
}

function planHomeCore(b: Brief, opts: { alternatives?: boolean } = {}): PlanResult {
  const env = siteEnvelope(b);
  const base = { version: ARCHITECT_PLANNER_VERSION, envelope: env };
  if (!isSupportedPlot(b)) {
    return { ...base, status: 'UNSUPPORTED', options: [], checks: [], alternatives: [],
      verdict: 'Compact plot designs are coming soon.',
      reasons: [`Full home design currently needs a plot of at least ${MIN_PLOT.widthFt}×${MIN_PLOT.depthFt} ft (${MIN_PLOT.areaSqft} sqft). Your plot is ${b.plotWidthFt}×${b.plotDepthFt} ft.`] };
  }
  type Cand = { bt: Built; v: Variant; checks: PlanCheck[]; vastu: number; sig: string; geo: string };
  const cands: Cand[] = [];
  const fails: string[] = [];
  const storeyList: (1 | 2)[] = b.floorsPreference === 1 ? [1] : b.floorsPreference === 2 ? [2] : [1, 2];
  const seenGeo = new Set<string>();
  for (const storeys of storeyList) {
    if (storeys === 2 && b.bedrooms === 1) continue;
    for (const compact of [false, true]) for (const openHall of [false, true]) for (const bedsUp of (storeys === 2 ? [false, true] : [false])) for (const serviceSide of ['left', 'right'] as const) {
      const v: Variant = { storeys, serviceSide, compact, openHall, bedsUp };
      const bt = build(b, env, v);
      if (bt.failures.length) { fails.push(`${storeys === 1 ? 'Single storey' : 'G+1'}: ${bt.failures[0]}`); continue; }
      // the same geometry reached by two pattern flags (e.g. open hall where dining never fitted) is one scheme, not two
      const geo = `${serviceSide}|${bt.W}x${bt.D}|` + bt.floors.map((f) => f.cells.map((c) => `${c.kind}:${c.x0},${c.x1},${c.y0},${c.y1}`).join(';')).join('/');
      if (seenGeo.has(geo)) continue; seenGeo.add(geo);
      const checks = checkPlan(bt, env, b);
      if (checks.some((c) => c.status === 'ERROR')) { fails.push(`${storeys === 1 ? 'Single storey' : 'G+1'}: ${checks.find((c) => c.status === 'ERROR')!.item} (${checks.find((c) => c.status === 'ERROR')!.detail})`); continue; }
      if (openHall && !bt.floors[0].cells.some((c) => c.kind === 'hall')) continue;
      const rooms = toApp(bt, serviceSide).flatMap((f) => f.rooms);
      const vastu = b.vastu ? calculateVastuScore(rooms, bt.W, bt.D, b.facing).score : 0;
      const sig = `${storeys}|${compact ? 'C' : 'Z'}|${openHall ? 'O' : 'S'}|${bedsUp ? 'U' : 'P'}`;
      cands.push({ bt, v, checks, vastu, sig, geo: geo.slice(geo.indexOf('|') + 1) });
    }
  }
  // Courtyard house: offered alongside the zoned plans on wider plots (it does not replace them)
  if (storeyList.includes(1)) {
    const v: Variant = { storeys: 1, serviceSide: 'left', courtyard: true };
    const bt = build(b, env, v);
    if (bt.failures.length) fails.push(`Courtyard: ${bt.failures[0]}`);
    else {
      const checks = checkPlan(bt, env, b);
      const err = checks.find((c) => c.status === 'ERROR');
      if (err) fails.push(`Courtyard: ${err.item} (${err.detail})`);
      else {
        const rooms = toApp(bt, 'left').flatMap((f) => f.rooms);
        const vastu = b.vastu ? calculateVastuScore(rooms, bt.W, bt.D, b.facing).score : 0;
        cands.push({ bt, v, checks, vastu, sig: '1|Y|C|P', geo: `court|${bt.W}x${bt.D}` });
      }
    }
  }
  // Nothing in the regular schemes fits (typically a narrow or deep plot): try the long-plot ladder plan
  if (!cands.length) {
    for (const storeys of storeyList) for (const noStair of (storeys === 1 ? [false, true] : [false])) for (const serviceSide of ['left', 'right'] as const) {
      const v: Variant = { storeys, serviceSide, long: true, noStair };
      const bt = build(b, env, v);
      if (bt.failures.length) { fails.push(`Long plot, ${storeys === 1 ? 'single storey' : 'G+1'}: ${bt.failures[0]}`); continue; }
      const geo = `${serviceSide}|${bt.W}x${bt.D}|` + bt.floors.map((f) => f.cells.map((c) => `${c.kind}:${c.x0},${c.x1},${c.y0},${c.y1}`).join(';')).join('/');
      if (seenGeo.has(geo)) continue; seenGeo.add(geo);
      const checks = checkPlan(bt, env, b);
      const err = checks.find((c) => c.status === 'ERROR');
      if (err) { fails.push(`Long plot, ${storeys === 1 ? 'single storey' : 'G+1'}: ${err.item} (${err.detail})`); continue; }
      const rooms = toApp(bt, serviceSide).flatMap((f) => f.rooms);
      const vastu = b.vastu ? calculateVastuScore(rooms, bt.W, bt.D, b.facing).score : 0;
      cands.push({ bt, v, checks, vastu, sig: `${storeys}|L|${noStair ? 'N' : 'S'}|P`, geo: geo.slice(geo.indexOf('|') + 1) });
    }
  }
  // ranking: Vastu (preference only) − warnings; the zoned plan is preferred over the compact one when both pass on wider plots
  const q = (c: Cand) => (b.vastu ? c.vastu : 50) - 6 * c.checks.filter((x) => x.status === 'WARNING').length - (c.v.compact && c.bt.W > 8.5 ? (c.bt.W > 10.5 ? 15 : 8) : 0)
    - (c.v.openHall ? 3 : 0) - (c.v.bedsUp ? 2 : 0);
  // a mirror image is the same scheme: per pattern keep only the better-oriented side (Vastu decides)
  const bestPerSig = new Map<string, Cand>();
  for (const c of cands) { const cur = bestPerSig.get(c.sig); if (!cur || q(c) > q(cur)) bestPerSig.set(c.sig, c); }
  const schemes = [...bestPerSig.values()];
  const singles = schemes.filter((c) => c.v.storeys === 1).sort((a, b2) => q(b2) - q(a));
  const doubles = schemes.filter((c) => c.v.storeys === 2).sort((a, b2) => q(b2) - q(a));
  // with Vastu on, a scheme that scores far below the best is not offered
  const bestV = cands.length ? Math.max(...schemes.map((c) => c.vastu)) : 0;
  const vastuOk = (c: Cand) => !b.vastu || c.vastu >= bestV - 20;
  const coverage = (c: { bt: Built }) => (c.bt.W * c.bt.D) / env.plotSqm;
  let verdict = '';
  const singleComfortable = !!singles[0] && coverage(singles[0]) <= 0.5;
  let primary: Cand[]; let secondary: Cand[];
  if (singles.length && (singleComfortable || !doubles.length)) {
    primary = singles; secondary = doubles;
    verdict = singleComfortable
      ? `Single storey recommended — your ${b.bedrooms}BHK fits on one level with open space left, so no stair climbing and lower cost.${doubles.length ? ' A G+1 option is also shown if you prefer a larger garden.' : ''}`
      : `Single storey fits${doubles.length ? '' : ' (the only arrangement offered)'}.`;
  } else if (singles.length && doubles.length) {
    primary = singles; secondary = doubles;
    verdict = `Your choice: a compact single storey or a roomier G+1 — both pass the automated checks (counts are on each card).`;
  } else {
    primary = doubles; secondary = [];
    if (doubles.length) verdict = `G+1 needed — your ${b.bedrooms}BHK does not fit on one floor of this plot${env.carInFront ? ' while keeping car parking in front' : ''}.`;
  }
  // pick up to three genuinely different schemes: best primary, best of the other storey count, then the most different remaining scheme
  const chosen: Cand[] = [];
  const diff = (a: Cand, c: Cand) => a.sig.split('|').filter((x, i) => x !== c.sig.split('|')[i]).length;
  if (primary[0]) chosen.push(primary[0]);
  if (secondary[0] && vastuOk(secondary[0])) chosen.push(secondary[0]);
  const pool = [...primary, ...secondary].filter((c) => !chosen.includes(c) && vastuOk(c));
  while (chosen.length < 3 && pool.length) {
    pool.sort((a, c) => (Math.min(...chosen.map((x) => diff(x, c))) * 10 + q(c) / 10) - (Math.min(...chosen.map((x) => diff(x, a))) * 10 + q(a) / 10));
    chosen.push(pool.shift()!);
  }
  // The three options are the customer's choice. When fewer than three genuinely different schemes pass, the list is
  // topped up with the mirrored version of a passing scheme (kitchen + stair on the other side): a real alternative on
  // the plot — Vastu zones, morning sun and the neighbour each room faces all change — clearly labelled as such.
  const distinct = chosen.length;
  if (distinct && distinct < 3) {
    const mirrorOf = (c: Cand) => cands.find((o) => o.sig === c.sig && o.v.serviceSide !== c.v.serviceSide);
    const pool2: Cand[] = [];
    for (const c of [...chosen, ...pool]) { const m = mirrorOf(c); if (m && !chosen.includes(m) && !pool2.includes(m)) pool2.push(m); }
    // A mirror that fails the Vastu threshold is not offered, so it never sits beside a passing plan with no warning.
    for (const m of pool2.filter(vastuOk)) if (chosen.length < 3) chosen.push(m);
    const added = chosen.length - distinct;
    verdict += ` ${distinct === 1 ? 'One arrangement passes' : `${distinct} genuinely different arrangements pass`} the automated checks on this plot (counts are on each card)`
      + (added ? `; ${added === 1 ? 'the other option shows' : `the other ${added} options show`} the same plan mirrored — kitchen and stair on the other side — so you can choose the orientation that suits your Vastu, sunlight and neighbours.` : '.');
  }
  const sigCount = (sig: string) => chosen.filter((c) => c.sig === sig).length;
  // serviceSide 'left' = kitchen at x = 0 in the app frame (seen from inside, facing the road) → on the RIGHT seen from the road
  const sideNote = (v: Variant) => `kitchen & stair on the ${v.serviceSide === 'left' ? 'right' : 'left'} (seen from the road)`;
  const schemeName = (v: Variant) => v.courtyard ? 'Courtyard plan' : v.long ? `Long-plot plan${v.noStair ? ' · external terrace stair' : ''}` : [v.compact ? 'Compact hall plan' : 'Zoned plan', v.openHall && !v.compact ? 'open living-dining' : '', v.bedsUp ? 'all bedrooms upstairs' : (v.storeys === 2 ? 'parents\u2019 room on ground floor' : '')].filter(Boolean).join(' · ');
  const schemeNote = (v: Variant) => v.courtyard ? 'Courtyard plan: rooms ring an open court with a covered verandah on all sides, so every room has light and air from the court and no corridor is needed.' : v.long ? 'Long-plot plan: for narrow or deep plots. Kitchen and living at the front, a central passage with bedrooms on both sides, the master suite across the rear.' : (v.compact ? 'Compact hall plan: no middle band — the stair sits behind the kitchen and the hall leads straight to the bedrooms (least circulation).'
    : v.openHall ? 'Zoned plan with one open living-dining hall instead of separate living and dining rooms.'
    : 'Zoned plan: living and dining at the front, stair and lobby in the middle, bedrooms at the rear.')
    + (v.bedsUp ? ' All bedrooms are on the upper floor; the ground floor keeps a guest room / study.' : '');
  const options: PlanOption[] = chosen.slice(0, 3).map((c, i) => {
    const floors = toApp(c.bt, c.v.serviceSide);
    const open = c.bt.floors.flatMap((f) => f.cells.filter((x) => x.kind === 'balcony')).reduce((s, x) => s + (x.x1 - x.x0) * (x.y1 - x.y0), 0);
    const bua = r2(c.bt.W * c.bt.D * c.v.storeys - open);
    const parkingNote = b.parking === 'Side' ? `Car parked in a ${SIDE_CAR_LANE_M} m side yard beside the house; the house keeps the full plot depth`
      : b.parking === 'None' ? `No car parking requested (${c.bt.frontOpen} m open in front)`
      : env.carInFront && c.bt.frontOpen >= CAR_FRONT_M - 1e-6 ? `Car + two-wheeler in front (${c.bt.frontOpen} m open)`
      : `Two-wheeler only in front (${c.bt.frontOpen} m open) — a car needs a plot at least 40 ft wide and 50 ft deep, or stilt parking with higher FSI`;
    return {
      id: `${c.v.storeys === 1 ? 'G' : 'G1'}-${c.v.courtyard ? 'courtyard' : c.v.long ? (c.v.noStair ? 'long-nostair' : 'long') : c.v.compact ? 'compact' : c.v.bedsUp ? 'bedsup' : c.v.openHall ? 'openhall' : 'zoned'}-${c.v.serviceSide}`,
      title: `${c.v.storeys === 1 ? 'Single storey' : 'G+1'} · ${schemeName(c.v)}${sigCount(c.sig) > 1 ? ` · ${sideNote(c.v)}` : ''}`,
      storeys: c.v.storeys, serviceSide: c.v.serviceSide, widthM: c.bt.W, depthM: c.bt.D, floors,
      builtUpSqm: bua, builtUpSqft: Math.round(bua * SQFT), fsiUsed: r2(bua / env.plotSqm), frontOpenM: c.bt.frontOpen, parkingNote, parkingMode: b.parking,
      vastuScore: b.vastu ? c.vastu : -1, checks: c.checks, notes: [schemeNote(c.v), ...(sigCount(c.sig) > 1 ? [`Orientation: ${sideNote(c.v)}.`] : []), ...c.bt.notes], recommended: i === 0,
      ...appOpeningsAndGrid(c.bt, c.v.serviceSide, floors),
    };
  });
  if (options.length) return { ...base, status: 'OK', verdict, options, reasons: [], alternatives: [], checks: options[0].checks };

  // ── Does not fit: explain and offer verified alternatives ──
  const needG1 = briefAreaSqm(b, env, 2);
  const reasons: string[] = [];
  if (needG1 > env.fsiCapSqm) reasons.push(`A ${b.bedrooms}BHK needs about ${Math.round(needG1 * SQFT)} sqft of built-up area (rooms at minimum comfortable sizes plus walls, circulation and staircase). FSI ${env.fsi} on this plot allows ${Math.round(env.fsiCapSqm * SQFT)} sqft in total (area definition: all covered floor area incl. staircase and walls).`);
  else reasons.push(`The total area is within FSI ${env.fsi}, but the ${b.bedrooms} bedrooms, baths, kitchen and staircase cannot be arranged at NBC minimum sizes inside the ${env.envW} m × ${env.envD} m buildable area (after assumed setbacks) without going over the per-floor FSI limit.`);
  reasons.push(...Array.from(new Set(fails)).slice(0, 3));
  const alternatives: PlanResult['alternatives'] = [];
  if (opts.alternatives !== false) {
    for (let nb = b.bedrooms - 1; nb >= 1; nb--) {
      const r = planHome({ ...b, bedrooms: nb, study: true }, { alternatives: false });
      if (r.status !== 'OK') continue;
      const hasStudy = r.options[0].floors.some((f) => f.rooms.some((x) => x.type === 'study'));
      alternatives.push({ label: `${nb}BHK${hasStudy ? ' + study' : ''}`, brief: { bedrooms: nb, study: true }, verified: true, note: `Fits: ${r.options[0].title}, ${r.options[0].builtUpSqft} sqft.` });
      break;
    }
    if (b.parking === 'Open') {
      const r = planHome({ ...b, parking: 'None' }, { alternatives: false });
      if (r.status === 'OK') alternatives.push({ label: 'Without car parking in front', brief: { parking: 'None' }, verified: true, note: `Fits: ${r.options[0].title}.` });
    }
    for (const fsi of [1.25, 1.5, 1.75, 2.0]) {
      if (fsi <= env.fsi) continue;
      const r = planHome({ ...b, fsi }, { alternatives: false });
      if (r.status === 'OK') { alternatives.push({ label: `${b.bedrooms}BHK if your local rules allow FSI ${fsi}`, brief: { fsi }, verified: true, note: 'Only if your local authority permits this FSI — please confirm before choosing.' }); break; }
    }
    const STD: [number, number][] = [[30, 50], [40, 40], [40, 60], [50, 60], [50, 80], [60, 80], [80, 100]];
    const bigger = STD.find(([w, d]) => w * d > b.plotWidthFt * b.plotDepthFt && planHome({ ...b, plotWidthFt: w, plotDepthFt: d }, { alternatives: false }).status === 'OK');
    if (bigger) alternatives.push({ label: 'A larger plot', brief: {}, verified: true, note: `The same ${b.bedrooms}BHK fits on a ${bigger[0]}×${bigger[1]} ft plot under the same assumptions.` });
  }
  return { ...base, status: 'INFEASIBLE', options: [], checks: [], reasons, alternatives,
    verdict: `Your ${b.bedrooms}BHK does not fit this plot under the current assumptions. Nothing has been removed — please choose one of the options below.` };
}

/** Plans the home. A car bay in front takes house depth, so when the car can sit in a side yard instead, that arrangement is offered. The front-bay plan is the fallback. */
export function planHome(b: Brief, opts: { alternatives?: boolean } = {}): PlanResult {
  const main = planHomeCore(b, opts);
  if (b.parking !== 'Open' || !siteEnvelope(b).carInFront) return main;
  const side = planHomeCore({ ...b, parking: 'Side' }, { alternatives: false });
  if (side.status !== 'OK') return main;
    // the car stays out of the house: the side-yard arrangement is offered whenever it passes every check
  const note = 'Car parking is in a side yard beside the house, so the house keeps its full depth.';
  return { ...side, verdict: side.verdict ? `${side.verdict} ${note}` : note };
}

/** @internal test hook */
export function __debugBuild(b: Brief, v: Variant) { const env = siteEnvelope(b); const bt = build(b, env, v); return { env, bt, checks: bt.failures.length ? [] : checkPlan(bt, env, b) }; }
