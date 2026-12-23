/**
 * Dated, sourced city rates for key materials.
 *
 * Each rate says where it came from and when it was last checked. A rate with status 'unverified'
 * is the national default from RateSheet.tsx, copied here so the city table is complete; it has no
 * date because it was never checked for that city. Replace it with a verified figure (status
 * 'verified', with asOf and source) once a supplier quote or invoice is confirmed.
 */

export type RateStatus = 'verified' | 'unverified';

export interface CityRate {
  materialId: string;   // matches RateSheet.tsx ids
  name: string;
  unit: string;
  rate: number;         // INR per unit, before finish-level factors
  status: RateStatus;
  asOf?: string;        // YYYY-MM-DD, set only when verified
  source: string;       // who or what the figure came from
}

export const CITY_RATE_TABLE: Record<string, CityRate[]> = {
  bengaluru: [
    { materialId: 'cement_opc53', name: 'OPC 53-Grade Cement', unit: 'bag (50kg)', rate: 380, status: 'unverified', source: 'National default in RateSheet.tsx; not checked for Bengaluru' },
    { materialId: 'cement_ppc', name: 'PPC Cement', unit: 'bag (50kg)', rate: 360, status: 'unverified', source: 'National default in RateSheet.tsx; not checked for Bengaluru' },
    { materialId: 'steel_fe500d', name: 'TMT Steel Fe500D', unit: 'MT', rate: 72000, status: 'unverified', source: 'National default in RateSheet.tsx; not checked for Bengaluru' },
  ],
};

/** Returns the Bengaluru (or other city) rate for a material, or undefined if the table has none. */
export function getCityRate(city: string | undefined, materialId: string): CityRate | undefined {
  if (!city) return undefined;
  const key = city.trim().toLowerCase().replace(/\s+/g, '');
  const cityKey = /bengaluru|bangalore/.test(key) ? 'bengaluru' : key;
  return CITY_RATE_TABLE[cityKey]?.find((r) => r.materialId === materialId);
}

/** A short label for a BOQ or report line, e.g. "Verified 2026-12-23 · source" or "Unverified default". */
export function rateNote(r: CityRate): string {
  return r.status === 'verified' && r.asOf ? `Verified ${r.asOf} · ${r.source}` : 'Unverified national default';
}
