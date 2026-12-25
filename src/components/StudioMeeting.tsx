'use client';

import React, { useMemo, useState } from 'react';
import type { ProjectRequirements } from '@/types';
import { generateLayoutsDetailed } from '@/utils/layoutGenerator';
import { estimateLayoutCost, formatCostRange } from '@/utils/projectEstimate';
import { PlanSketch } from './PlanSketch';

const START: ProjectRequirements = {
  city: 'Bangalore', state: 'Karnataka', country: 'IN', plotWidthFt: 30, plotDepthFt: 40, facing: 'North', fsi: 1,
  vastuCompliance: true, parkingType: 'Open', budget: 'standard', architecturalStyle: 'contemporary_indian',
  bedroomsTotal: 2, masterBath: 'attached', wantsPuja: true, wantsStudy: false, floorsPreference: 'auto',
  floors: [{ floorLabel: 'Ground Floor', bedrooms: 2, halls: 1, kitchens: 1, hasDining: true, hasPuja: true }],
};
/** What the client says, and what it changes. Each line adds to the ones before it. */
const SAID: { says: string; change: Partial<ProjectRequirements> }[] = [
  { says: 'Two bedrooms on our 30 by 40 plot.', change: {} },
  { says: 'Can we fit a third bedroom?', change: { bedroomsTotal: 3 } },
  { says: 'And better finishes?', change: { budget: 'premium' } },
  { says: 'What if we buy the 40 by 60 plot?', change: { plotWidthFt: 40, plotDepthFt: 60 } },
];

/** A first client meeting to try on the page. It runs the real planner and cost engine, not pictures. */
export default function StudioMeeting({ onStart }: { onStart: () => void }) {
  const [at, setAt] = useState(0);
  const turns = useMemo(() => {
    let req = START;
    return SAID.map(({ says, change }) => {
      req = { ...req, ...change };
      const layout = generateLayoutsDetailed(req).layouts[0] ?? null;
      return { says, req, layout, cost: layout ? estimateLayoutCost(layout, req) : null };
    }).filter((t) => t.layout && t.cost);
  }, []);
  const turn = turns[at];
  if (!turn?.layout || !turn.cost) return null;
  const { req, layout, cost } = turn;
  const before = at > 0 ? turns[at - 1].cost : null;
  const change = before ? (cost - before) / 100000 : 0;
  const floors = layout.numFloors ?? layout.floors.length;

  return (
    <section aria-label="Try a client meeting" className="overflow-hidden rounded-xl border border-studio-line bg-white text-base shadow-[0_18px_40px_rgba(22,35,59,0.12)]">
      <div className="p-4 pb-3">
        <p className="text-sm font-semibold text-studio-mute">The real planner. Tap what the client says:</p>
        <div className="mt-2.5 grid gap-2">
          {turns.map((t, i) => (
            <button key={t.says} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
              className={`min-h-11 w-fit max-w-full rounded-2xl rounded-bl-sm px-4 py-2 text-left text-[15px] font-medium leading-snug ${i === at ? 'bg-studio-brand text-white' : i < at ? 'bg-studio-sky text-studio-ink' : 'bg-studio-sand text-studio-ink hover:bg-studio-line'}`}>“{t.says}”</button>
          ))}
        </div>
      </div>
      <div className="flex items-end justify-between gap-4 border-t border-studio-line px-4 py-3" aria-live="polite">
        <div>
          <div className="text-sm text-studio-mute">Estimated cost</div>
          <div className="text-xl font-extrabold leading-tight text-studio-ink">{formatCostRange(cost)}</div>
          <div className="mt-0.5 text-sm text-studio-body">{!before ? 'Standard finish, Bengaluru rates' : Math.abs(change) < 0.1 ? 'About the same as before' : `About ₹${Math.abs(change).toFixed(1)} lakh ${change > 0 ? 'more' : 'less'} than before`}</div>
        </div>
        <div className="shrink-0 text-right text-sm leading-snug text-studio-body">{req.plotWidthFt} × {req.plotDepthFt} ft, {floors === 1 ? 'one floor' : `G+${floors - 1}`}<br />{layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft<br />Vastu {layout.vastuScore}%</div>
      </div>
      <div className="border-t border-studio-line px-3 pt-2"><PlanSketch layout={layout} facing={req.facing} compact /></div>
      <button type="button" onClick={onStart} className="hidden min-h-12 w-full border-t border-studio-line text-[15px] font-semibold text-studio-ink hover:bg-studio-cream md:block">Now try your own client’s plot</button>
    </section>
  );
}
