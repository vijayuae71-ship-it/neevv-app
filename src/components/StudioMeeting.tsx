'use client';

import React, { useState } from 'react';
import { formatCostRange } from '@/utils/projectEstimate';
import { meetingTurns, plotLine } from '@/utils/meetingDemo';
import { PlanSketch } from './PlanSketch';

/** A first client meeting to try on the page: tap what the client says, and the plan and the cost follow. */
export default function StudioMeeting({ onStart }: { onStart: () => void }) {
  const [at, setAt] = useState(0);
  const turns = meetingTurns(), turn = turns[at];
  if (!turn) return null;
  const { req, layout, cost } = turn;
  const change = at > 0 ? (cost - turns[at - 1].cost) / 100000 : 0;

  return (
    <section id="try" aria-label="Try a client meeting" className="scroll-mt-20">
      <div className="overflow-hidden rounded-2xl bg-white lg:flex">
        <div className="flex flex-col bg-studio-ink p-5 text-white md:p-8 lg:w-[38%] lg:shrink-0">
          <p className="text-[15px] text-[#C9D6E4]">Tap what your client says</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 md:gap-2.5 lg:grid-cols-1">
            {turns.map((t, i) => (
              <button key={t.says} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
                className={`min-h-12 rounded-[14px] rounded-bl-[3px] px-4 py-2.5 text-left text-base font-semibold leading-snug md:text-lg lg:min-h-[60px] ${i === at ? 'bg-white text-studio-ink' : 'bg-[#34506F] text-white hover:bg-studio-brand'}`}>“{t.says}”</button>
            ))}
          </div>
          <div className="mt-auto pt-5 md:pt-7" aria-live="polite">
            <p className="text-[15px] text-[#C9D6E4]">Estimated cost</p>
            <p className="mt-0.5 whitespace-nowrap text-[30px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums md:text-[36px]">{formatCostRange(cost)}</p>
            <p className="mt-0.5 text-base text-[#F0C987]">{at === 0 ? 'Standard finish' : Math.abs(change) < 0.1 ? 'About the same as before' : `About ₹${Math.abs(change).toFixed(1)} lakh ${change > 0 ? 'more' : 'less'} than before`}</p>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-4 md:p-8 md:pb-5">
          <div className="md:hidden"><PlanSketch layout={layout} facing={req.facing} compact /></div>
          <div className="hidden md:block"><PlanSketch layout={layout} facing={req.facing} /></div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-studio-line pt-4 text-base text-studio-ink">
            <span>{plotLine(turn)}</span><span>{layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft</span><span>Vastu {layout.vastuScore}%</span>
            <button type="button" onClick={onStart} className="min-h-11 font-bold underline underline-offset-4 hover:text-studio-brand md:ml-auto">Try your own client’s plot</button>
          </div>
        </div>
      </div>
      <p className="mt-3 text-sm text-studio-mute">North-facing plot, room sizes in mm. Costs use Bengaluru rates and are a range of 10% either side.</p>
    </section>
  );
}
