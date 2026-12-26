'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import type { BOQ, BOQLineItem, ProjectRequirements, StudioPricing } from '@/types';
import { formatCostRange } from '@/utils/projectEstimate';
import { AREA_MAX, AREA_MIN, DEFAULT_PRICING, GROWTH_MAX, PRICE_BASE_YEAR, PRICE_YEARS, RATE_COVERS, areaPct, growthFactor, projectPricing, rateRows, unitWords } from '@/utils/studioPricing';
import { FrameAction } from './StudioFrame';
import { cityToday } from '@/utils/projectName';
import { LineField, LineSelect, ScreenTitle } from './StudioFields';

interface Props {
  requirements: ProjectRequirements;
  /** the project's BOQ at other prices */
  price: (r: ProjectRequirements) => BOQ;
  onSave: (pricing: StudioPricing) => void;
  onBOQ: () => void;
}

const GROUPS: [BOQLineItem['category'], string][] = [
  ['structural', 'Structure'], ['masonry', 'Masonry and plaster'], ['finishing', 'Finishes'],
  ['doors_windows', 'Doors and windows'], ['mep', 'Plumbing and electrical'], ['misc', 'Other works'],
];
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const inRange = (text: string, min: number, max: number) => text.trim() !== '' && Number(text) >= min && Number(text) <= max;
const goodRate = (text: string) => inRange(text, 0, 1e8);
const signed = (n: number) => `${n < 0 ? 'takes off' : 'adds'} ${+Math.abs(n).toFixed(1)}%`;

/** neevv studio: the rate of every item in this project's BOQ, with the price year and the area they are for. */
export default function StudioRates({ requirements, price, onSave, onBOQ }: Props) {
  const saved = projectPricing(requirements);
  const cityPct = areaPct(DEFAULT_PRICING, requirements.city);
  const [year, setYear] = useState(saved.year);
  const [growth, setGrowth] = useState(String(saved.growthPct));
  const [area, setArea] = useState(String(areaPct(saved, requirements.city)));
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(saved.rates.map((r) => [r.item, String(r.rate)])));

  const growthOk = inRange(growth, 0, GROWTH_MAX), areaOk = inRange(area, AREA_MIN, AREA_MAX);
  const draft: StudioPricing = {
    year, growthPct: growthOk ? Number(growth) : saved.growthPct,
    areaPct: !areaOk ? saved.areaPct : Number(area) === cityPct ? null : Number(area),
    rates: Object.entries(typed).filter(([, t]) => goodRate(t)).map(([item, t]) => ({ item, rate: Number(t) })),
  };
  const sorted = (p: StudioPricing) => JSON.stringify([p.year, p.growthPct, p.areaPct, [...p.rates].sort((a, b) => a.item.localeCompare(b.item)).map((r) => [r.item, r.rate])]);
  const changed = sorted(draft) !== sorted(saved);
  const wrong = !growthOk || !areaOk || Object.values(typed).some((t) => t.trim() !== '' && !goodRate(t));

  const key = useDeferredValue(JSON.stringify(draft));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { boq, rows } = useMemo(() => {
    const p = JSON.parse(key) as StudioPricing;
    return { boq: price({ ...requirements, pricing: p }), rows: rateRows(price({ ...requirements, pricing: { ...p, rates: [] } }).lineItems) };
  }, [key, requirements]);
  const own = rows.filter((r) => goodRate(typed[r.item] ?? '')).length;

  return (
    <div className="pb-10">
      <ScreenTitle title="Rates">{RATE_COVERS} Type your own rate for any item. It is used exactly as typed.</ScreenTitle>
      <FrameAction cost={formatCostRange(boq.totalCost)} note={changed ? 'Not saved yet' : `At ${saved.year} prices`} label={changed ? 'Save rates' : 'See the BOQ'} disabled={changed && wrong} onClick={() => (changed ? onSave(draft) : onBOQ())} />

      <section aria-label="Price year and area" className="border-b border-studio-ink px-4 py-6 md:px-7">
        <div className="grid max-w-[760px] grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3">
          <LineSelect label="Prices for the year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))} options={PRICE_YEARS.map((y) => ({ value: String(y), label: String(y) }))} />
          <LineField label="Price rise each year, %" type="number" inputMode="decimal" min={0} max={GROWTH_MAX} step="0.5" value={growth} aria-invalid={!growthOk} onChange={(e) => setGrowth(e.target.value)} />
          <LineField label={`Area: ${cityToday(requirements.city)}, %`} type="number" min={AREA_MIN} max={AREA_MAX} step="1" value={area} aria-invalid={!areaOk} onChange={(e) => setArea(e.target.value)} />
        </div>
        {!growthOk && <p role="alert" className="mt-3 font-semibold text-[#9E2F22]">Type a price rise from 0 to {GROWTH_MAX}%.</p>}
        {!areaOk && <p role="alert" className="mt-3 font-semibold text-[#9E2F22]">Type an area figure from {AREA_MIN} to {AREA_MAX}%.</p>}
        <p className="mt-4 max-w-[72ch] text-[15px] text-studio-body">Our base rates are {PRICE_BASE_YEAR - 1}-{String(PRICE_BASE_YEAR).slice(2)} prices. The price rise {signed((growthFactor(draft) - 1) * 100)} by {year}, and the area {signed(areaPct(draft, requirements.city))}. Both are our estimates, so change them if you know better. Your own rates are not changed by them.</p>
      </section>

      {GROUPS.map(([id, name], g) => {
        const items = rows.filter((r) => r.category === id);
        if (!items.length) return null;
        const mine = items.filter((r) => goodRate(typed[r.item] ?? '')).length;
        const sum = boq.lineItems.filter((l) => l.category === id).reduce((s, l) => s + l.amount, 0);
        return (
          <details key={id} open={g === 0} className="group border-b border-studio-ink">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 hover:text-studio-brand md:px-7 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0"><b className="text-[19px]">{name}</b><span className="block text-[15px] text-studio-body">{items.length} items{mine > 0 && `, ${mine} at your rate`}</span></span>
              <span className="flex shrink-0 items-center gap-3 tabular-nums"><b>{rupees(sum)}</b><span aria-hidden className="w-10 text-right text-[15px] underline underline-offset-4"><span className="group-open:hidden">Open</span><span className="hidden group-open:inline">Close</span></span></span>
            </summary>
            <div className="px-4 pb-5 md:px-7">
              <div aria-hidden className="hidden grid-cols-[1fr_170px_130px_130px] gap-x-6 pb-2 text-[15px] text-studio-body md:grid"><span>Item</span><span>Quantity</span><span className="text-right">Our rate</span><span className="text-right">Your rate</span></div>
              <ul>
                {items.map((r) => {
                  const text = typed[r.item] ?? '', bad = text.trim() !== '' && !goodRate(text);
                  return (
                    <li key={r.item} className="grid grid-cols-[1fr_112px] items-center gap-x-4 border-t border-studio-line py-2.5 md:grid-cols-[1fr_170px_130px_130px] md:gap-x-6">
                      <span className="min-w-0 break-words font-semibold">{r.item}
                        <span className="block text-[15px] font-normal tabular-nums text-studio-body md:hidden">{rupees(r.ours)} {unitWords(r.unit)}{r.unit !== 'LS' && <><br />Quantity {r.quantity.toLocaleString('en-IN')}</>}</span></span>
                      <span className="hidden tabular-nums md:block">{r.unit === 'LS' ? 'Lump sum' : `${r.quantity.toLocaleString('en-IN')} ${r.unit}`}</span>
                      <span className="hidden text-right tabular-nums md:block">{rupees(r.ours)}<span className="block text-[13px] text-studio-body">{unitWords(r.unit)}</span></span>
                      <span className="flex items-center gap-1.5"><span aria-hidden>₹</span>
                        <input type="number" inputMode="decimal" min={0} value={text} placeholder="Same" aria-label={`Your rate for ${r.item}, ${unitWords(r.unit)}`} aria-invalid={bad}
                          onChange={(e) => setTyped((t) => ({ ...t, [r.item]: e.target.value }))}
                          className={`h-11 w-full min-w-0 rounded-none border-0 border-b-[1.5px] bg-transparent px-1 text-right text-[17px] font-semibold tabular-nums placeholder:font-normal placeholder:text-[#667080] ${bad ? 'border-[#9E2F22]' : text ? 'border-studio-brand text-studio-brand' : 'border-studio-ink'}`} /></span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </details>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 text-[15px] text-studio-body md:px-7">
        <span>The total also has 3% for the unexpected.</span>
        {own > 0 && <button type="button" onClick={() => setTyped({})} className="min-h-11 font-semibold text-studio-ink underline underline-offset-4 hover:text-studio-brand">Go back to our rates</button>}
      </div>
    </div>
  );
}
