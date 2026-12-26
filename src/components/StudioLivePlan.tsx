'use client';

import React, { useDeferredValue, useMemo } from 'react';
import type { CustomRateSheet, Layout, ProjectRequirements } from '@/types';
import { generateLayoutsDetailed } from '@/utils/layoutGenerator';
import { estimateLayoutCost } from '@/utils/projectEstimate';
import { FloorPlans } from './StudioFields';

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

/** The first plan that fits the brief, drawn again as the client answers. */
export default function StudioLivePlan({ live, facing, vastu }: { live: LivePlan; facing: string; vastu: boolean }) {
  const layout = live.layouts[0];
  if (!layout) {
    return (
      <section aria-label="Live plan" className="min-w-0 flex-1 px-4 py-6 md:px-7 lg:sticky lg:top-0 lg:self-start">
        <h2 className="text-xl font-bold">No plan for this brief yet</h2>
        <p className="mt-1 text-studio-body">{live.verdict || 'Check the plot size, FSI and setbacks.'}</p>
        {live.reasons.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{live.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </section>
    );
  }
  const floors = layout.floors.length;
  return (
    <section aria-label="Live plan" className="min-w-0 flex-1 px-4 py-6 md:px-7 lg:sticky lg:top-0 lg:self-start">
      <FloorPlans layout={layout} facing={facing} />
      <p className="mt-5 border-t border-studio-line pt-4" aria-live="polite">{layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft built-up on {floors === 1 ? 'one floor' : floors === 2 ? 'two floors' : `${floors} floors`}.{vastu && ` Vastu ${layout.vastuScore}%.`}</p>
    </section>
  );
}
