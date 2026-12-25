'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import type { CustomRateSheet, Layout, ProjectRequirements } from '@/types';
import { generateLayoutsDetailed } from '@/utils/layoutGenerator';
import { estimateLayoutCost, formatCostRange } from '@/utils/projectEstimate';
import { PlanSketch } from './PlanSketch';

export type LivePlan = { layouts: Layout[]; costs: (number | null)[]; verdict: string; reasons: string[]; cost: number | null };
const NONE: LivePlan = { layouts: [], costs: [], verdict: '', reasons: [], cost: null };

/** Plans the brief while it is being filled in. The planner runs in the browser in a few milliseconds. */
export function useLivePlan(req: ProjectRequirements | null, customRates?: CustomRateSheet | null): LivePlan {
  // The name does not change the plan, so typing it does not plan again.
  const key = useDeferredValue(req ? JSON.stringify({ ...req, projectName: undefined }) : '');
  return useMemo(() => {
    if (!key) return NONE;
    try {
      const r = JSON.parse(key) as ProjectRequirements;
      const { result, layouts } = generateLayoutsDetailed(r);
      const costs = layouts.map((l) => estimateLayoutCost(l, r, customRates));
      return { layouts, costs, verdict: result.verdict, reasons: result.reasons, cost: costs[0] ?? null };
    } catch {
      return NONE;
    }
  }, [key, customRates]);
}

/** The first plan that fits the brief, with a switch to the others. */
export default function StudioLivePlan({ live, facing, vastu }: { live: LivePlan; facing: string; vastu: boolean }) {
  const [pick, setPick] = useState(0);
  const i = Math.min(pick, live.layouts.length - 1);
  const layout = live.layouts[i];
  if (!layout) {
    return (
      <div className="rounded-lg border border-gray-300 bg-white p-6 text-sm text-gray-700">
        <p className="font-semibold text-studio-ink">No plan for this brief yet</p>
        <p className="mt-1">{live.verdict || 'Check the plot size, FSI and setbacks.'}</p>
        {live.reasons.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{live.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>
    );
  }
  const cost = live.costs[i];
  const facts: [string, string][] = [
    ['Built-up', `${layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft`],
    ...(vastu ? [['Vastu', `${layout.vastuScore}%`] as [string, string]] : []),
    ['Estimated cost', cost ? formatCostRange(cost) : 'Not available'],
  ];
  return (
    <section aria-label="Live plan" className="overflow-hidden rounded-lg border border-gray-300 bg-white">
      {live.layouts.length > 1 && (
        <div className="flex border-b border-gray-200">
          {live.layouts.map((l, n) => (
            <button key={n} type="button" aria-pressed={n === i} onClick={() => setPick(n)}
              className={`min-h-11 flex-1 text-sm font-semibold ${n === i ? 'border-b-2 border-studio-brand text-studio-ink' : 'text-gray-600'}`}>Layout {String.fromCharCode(65 + n)}</button>
          ))}
        </div>
      )}
      <div className="p-3"><PlanSketch layout={layout} facing={facing} compact /></div>
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-3 border-t border-gray-200 px-4 py-3">
        {facts.map(([label, value]) => (
          <div key={label}><div className="text-xs text-gray-600">{label}</div><div className="font-bold text-studio-ink">{value}</div></div>
        ))}
      </div>
    </section>
  );
}
