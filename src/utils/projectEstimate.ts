import type { BOQ, Column, Layout, ProjectRequirements } from '../types';
import { designStructure, type StructuralDesignResult } from './structuralEngine';
import { generateBBS, type BBSResult, type PlanSteel } from './bbsGenerator';
import { getDefaultCityData } from './indianCityData';
import { calculateBOQ } from './boqCalculator';
import { projectPricing } from './studioPricing';
import { requirementsForLayout } from './layoutGenerator';
import { extractOpeningsSchedule } from './openingsExtractor';

/** neevv studio: the stairs and slab openings that the plan shows, for the steel count. */
export function planSteel(layout: Layout, numFloors: number): PlanSteel {
  const openSlabIds: string[] = [], stairFloors: number[] = [];
  for (const f of layout.floors) {
    const inOther = (r: typeof f.rooms[number]) => f.rooms.some((o) => o !== r && o.width * o.depth > r.width * r.depth && r.x >= o.x - 0.02 && r.y >= o.y - 0.02 && r.x + r.width <= o.x + o.width + 0.02 && r.y + r.depth <= o.y + o.depth + 0.02);
    for (const r of f.rooms) {
      const stair = r.type === 'staircase';
      if (stair && !stairFloors.includes(f.floor)) stairFloors.push(f.floor); // from the top floor it climbs to the terrace, as in the sections
      if ((stair && f.floor < numFloors - 1) || inOther(r)) openSlabIds.push(`S-F${f.floor}-${r.id}`); // over the top flight there is the head room slab
    }
  }
  return { openSlabIds, stairFloors };
}

/** Structure and bar bending schedule for a plan. Writes the engineered column grid into the layout. studio: the steel is counted from the plan. */
export function designProject(layout: Layout, req: ProjectRequirements, studio = false): { structuralResult: StructuralDesignResult; bbsResult: BBSResult } {
  const defaultCity = getDefaultCityData(req.city, req.state);
  // A soil test from the intake replaces the city default; its soil type (if given) replaces the city's.
  const cityData = req.siteSoil?.soilType ? { ...defaultCity, soilType: req.siteSoil.soilType as typeof defaultCity.soilType } : defaultCity;
  const numFloors = req.floors.length;
  
  const result = designStructure({
    layout: layout as any,
    cityData,
    numFloors,
    floorHeightM: 3.0,
    concreteGrade: 'M25',
    steelGrade: 'Fe500D',
    roofAccessible: true,
    soilSBC: req.siteSoil?.sbcKnm2,
  });

  const bbs = generateBBS(result, numFloors, studio ? planSteel(layout, numFloors) : undefined);

  // Reconcile the headline steel total: the bar bending schedule is the
  // authoritative procurement quantity (it includes development length, laps,
  // and cutting-waste allowances per IS 2502/IS 456 that the structural
  // engine's theoretical design total intentionally omits). Reconciling here,
  // in the one place both are generated together, means every downstream
  // consumer that reads structuralResult.summary.totalSteelKg (BOQ, working
  // drawings, verification) automatically reports the same number as the BBS
  // grand total — instead of two different "total steel" figures in the app.
  if (Number.isFinite(bbs.totalSteelKg) && bbs.totalSteelKg > 0 && result.summary.totalSteelKg > 0) {
    const steelScale = bbs.totalSteelKg / result.summary.totalSteelKg;
    result.summary.totalSteelKg = bbs.totalSteelKg;
    (result.summary as typeof result.summary & { bbsReconciledSteelKg?: number }).bbsReconciledSteelKg = bbs.totalSteelKg;
    result.summary.steelBreakdown = {
      foundation: result.summary.steelBreakdown.foundation * steelScale,
      columns: result.summary.steelBreakdown.columns * steelScale,
      beams: result.summary.steelBreakdown.beams * steelScale,
      slabs: result.summary.steelBreakdown.slabs * steelScale,
      staircase: result.summary.steelBreakdown.staircase * steelScale,
    };
  }

  // === SINGLE SOURCE OF TRUTH: sync structural column grid to layout ===
  // The structural engine produces the authoritative column grid (rational ~5m spacing).
  // The layout generator's placeColumns() placed columns at every wall junction (~39),
  // but those are architectural markers, not structural members. Overwrite with the
  // engineered grid so every consumer (verification, drawings, BOQ) sees the same columns.
  const engineColumns: Column[] = result.columns.map((c: any) => ({
    x: c.x,
    y: c.y,
    widthMM: c.widthMm,
    depthMM: c.depthMm,
  }));
  for (const floor of layout.floors) {
    floor.columns = engineColumns;
  }

  return { structuralResult: result, bbsResult: bbs };
}

/** The BOQ of a neevv studio project: its price year, its area and the architect's own rates. */
export const studioBOQ = (layout: Layout, r: ProjectRequirements, sr?: StructuralDesignResult | null, bbs?: BBSResult | null) =>
  calculateBOQ(layout, [], r.floors?.length || 1, sr ?? undefined, bbs ?? undefined, { city: r.city, budget: r.budget, designStyle: r.designStyle, pricing: projectPricing(r) });

/**
 * neevv studio: the cost a layout will show once it is locked, worked out before it is locked.
 * Uses the same engines on a copy, so the plan passed in is not changed. Null when it cannot be costed.
 */
export function estimateLayoutBOQ(layout: Layout, req: ProjectRequirements): BOQ | null {
  try {
    const copy: Layout = { ...layout, floors: layout.floors.map((f) => ({ ...f })), openingsSchedule: layout.openingsSchedule ?? extractOpeningsSchedule(layout) };
    const r = layout.plannerVersion ? requirementsForLayout(req, copy) : req;
    const { structuralResult, bbsResult } = designProject(copy, r, true);
    const boq = studioBOQ(copy, r, structuralResult, bbsResult);
    return Number.isFinite(boq.totalCost) && boq.totalCost > 0 ? boq : null;
  } catch {
    return null;
  }
}

export const estimateLayoutCost = (layout: Layout, req: ProjectRequirements): number | null => estimateLayoutBOQ(layout, req)?.totalCost ?? null;

const PARTS: [string, string][] = [
  ['structural', 'Structure'], ['masonry', 'Masonry and plaster'], ['finishing', 'Finishes'],
  ['mep', 'Plumbing and electrical'], ['doors_windows', 'Doors and windows'], ['misc', 'Other works'],
];
/** Where the money goes, as shares of the listed items, largest first. */
export function costParts(boq: BOQ): { label: string; percent: number }[] {
  const sums = PARTS.map(([id, label]) => ({ label, n: boq.lineItems.filter((li) => li.category === id).reduce((s, li) => s + li.amount, 0) })).filter((p) => p.n > 0).sort((a, b) => b.n - a.n);
  const listed = sums.reduce((s, p) => s + p.n, 0);
  return sums.map(({ label, n }) => ({ label, percent: Math.round((n / listed) * 100) }));
}

/** Cost is always shown as a range of 10% either side. */
export const formatCostRange = (n: number) => `₹${((n * 0.9) / 100000).toFixed(1)} – ${((n * 1.1) / 100000).toFixed(1)} lakh`;
