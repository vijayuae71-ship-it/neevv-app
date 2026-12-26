import type { BOQLineItem, ProjectRequirements, StudioPricing } from '../types';
import { cityToday } from './projectName';
import { cityRateFactor } from './marketRates';

/**
 * neevv studio only: how a project's rates are brought to the year of building and to its area.
 * The base rates in boqCalculator.ts are 2024-25 prices, so growth is counted from 2025.
 * The yearly growth is an assumption the architect can change: published reports put the rise in Indian
 * construction costs at 3 to 5% for 2026, and 4% is the middle of that.
 */
export const PRICE_BASE_YEAR = 2025;
export const PRICE_YEARS = [2026, 2027, 2028];
export const DEFAULT_PRICING: StudioPricing = { year: 2027, growthPct: 4, areaPct: null, rates: [] };
export const GROWTH_MAX = 20, AREA_MIN = -40, AREA_MAX = 80;
export const RATE_COVERS = "Every rate includes material, labour, wastage and contractor's profit. GST is extra.";

/** A door or window keeps its rate when the plan gives it another number, so the number is not part of the item. */
export const rateItem = (description: string) => description.replace(/^(Door|Window) [A-Z]+\d+:/, '$1:');

export const projectPricing = (req: Pick<ProjectRequirements, 'pricing'>): StudioPricing => ({ ...DEFAULT_PRICING, ...req.pricing });
export const growthFactor = (p: StudioPricing) => (1 + p.growthPct / 100) ** Math.max(0, p.year - PRICE_BASE_YEAR);
/** The area the architect set, or the one for the project's city. */
export const areaPct = (p: StudioPricing, city?: string) => p.areaPct ?? Math.round((cityRateFactor(city).factor - 1) * 100);
export const typedRate = (p: StudioPricing | undefined, description: string) => p?.rates.find((r) => r.item === rateItem(description))?.rate;

const UNITS: Record<string, string> = { 'm²': 'per m²', 'm³': 'per m³', Rmt: 'per running metre', MT: 'per tonne', nos: 'each', set: 'per set', points: 'per point', LS: 'lump sum' };
export const unitWords = (unit: string) => UNITS[unit] ?? `per ${unit}`;

export interface RateRow { item: string; unit: string; quantity: number; ours: number; category: BOQLineItem['category'] }
/** The items of a BOQ, each once, in the order they are listed. */
export function rateRows(lines: BOQLineItem[]): RateRow[] {
  const rows = new Map<string, RateRow>();
  for (const l of lines) {
    const item = rateItem(l.description), row = rows.get(item);
    if (row) row.quantity = +(row.quantity + l.quantity).toFixed(2);
    else rows.set(item, { item, unit: l.unit, quantity: l.quantity, ours: l.rate, category: l.category });
  }
  return [...rows.values()];
}

/** A changed brief keeps the project's rates. An area figure typed for one city is not carried to another. */
export const keepPricing = (brief: ProjectRequirements, before?: ProjectRequirements | null): ProjectRequirements =>
  before?.pricing ? { ...brief, pricing: cityToday(brief.city) === cityToday(before.city) ? before.pricing : { ...before.pricing, areaPct: null } } : brief;
