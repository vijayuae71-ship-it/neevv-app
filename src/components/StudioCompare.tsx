'use client';

import React, { useMemo } from 'react';
import type { CustomRateSheet, Layout, ProjectRequirements } from '../types';
import { estimateLayoutCost, formatCostRange } from '../utils/projectEstimate';
import { layoutFacts, sameLayout, upperFloorLine } from '../utils/layoutFacts';
import type { PlannerSummary } from './LayoutSelector';
import { FrameAction } from './StudioFrame';
import { FloorPlans, ScreenTitle } from './StudioFields';
import { countLine, planChecks } from '../utils/studioWords';

interface Props {
  layouts: Layout[];
  chosen: Layout | null;
  requirements: ProjectRequirements;
  customRates?: CustomRateSheet | null;
  planner?: PlannerSummary | null;
  onChoose: (layout: Layout) => void;
  onPresent: () => void;
  onApplyAlternative: (brief: Record<string, unknown>) => void;
  onEditBrief: () => void;
}

/** The layouts side by side. The client points at one; the architect marks it and moves on to Present. */
export default function StudioCompare({ layouts, chosen, requirements: r, customRates, planner, onChoose, onPresent, onApplyAlternative, onEditBrief }: Props) {
  const costs = useMemo(() => layouts.map((l) => estimateLayoutCost(l, r, customRates)), [layouts, r, customRates]);
  const facts = useMemo(() => layoutFacts(layouts, costs, r.vastuCompliance), [layouts, costs, r.vastuCompliance]);
  const upper = useMemo(() => upperFloorLine(layouts, r, planner?.verdict), [layouts, r, planner]);
  const at = chosen ? layouts.findIndex((l) => sameLayout(l, chosen)) : -1;

  if (!layouts.length) {
    return (
      <div className="text-[17px] leading-normal">
        <FrameAction label="Change the brief" onClick={onEditBrief} />
        <ScreenTitle title="No layout fits this brief yet"><p>{planner?.verdict}</p></ScreenTitle>
        <div className="max-w-[72ch] px-4 py-6 md:px-7">
          {!!planner?.reasons.length && <ul className="list-disc space-y-1 pl-5">{planner.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
          {!!planner?.alternatives.length && (<>
            <h2 className="mt-7 text-xl font-bold">What would fit</h2>
            <ul className="mt-2">
              {planner.alternatives.map((a) => (
                <li key={a.label} className="flex items-center justify-between gap-4 border-t border-studio-line py-3">
                  <div><p className="font-semibold">{a.label}</p><p className="text-[15px] text-studio-body">{a.note}</p></div>
                  {Object.keys(a.brief).length > 0 && <button type="button" onClick={() => onApplyAlternative(a.brief)} className="min-h-12 shrink-0 border-[1.5px] border-studio-brand px-4 font-semibold hover:text-studio-brand">Use this</button>}
                </li>
              ))}
            </ul>
          </>)}
        </div>
      </div>
    );
  }

  const one = layouts.length === 1;
  const downgrade = layouts.find((l) => l.downgradeNote)?.downgradeNote;
  const noted = layouts.some((l) => l.plannerChecks?.some((c) => c.status === 'WARNING'));
  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={at >= 0 && costs[at] ? formatCostRange(costs[at]!) : undefined} note={at >= 0 ? facts[at].title : one ? '1 layout fits' : `${layouts.length} layouts fit`}
        label={at >= 0 ? `Present layout ${facts[at].letter}` : 'Choose a layout'} onClick={onPresent} disabled={at < 0} />
      <ScreenTitle title={one ? 'Does this feel like home?' : 'Which one feels like home?'}>
        <p>{[upper, one ? 'The drawings and BOQ follow this layout.' : 'The drawings and BOQ follow the one you choose.'].filter(Boolean).join(' ')}</p>
        {downgrade && <p className="mt-2 font-semibold text-[#7A4A0C]">{downgrade}</p>}
      </ScreenTitle>
      <div className={`grid flex-1 gap-px bg-studio-ink ${one ? '' : layouts.length === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-2 min-[1500px]:grid-cols-3'}`}>
        {layouts.map((l, i) => {
          const on = i === at, { letter, title, why } = facts[i];
          const checks = planChecks(l);
          const rows: [string, string, boolean?][] = [
            ...(costs[i] ? [['Cost range', formatCostRange(costs[i]!), true] as [string, string, boolean]] : []),
            ['Built-up area', `${l.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft`],
            ...(r.vastuCompliance ? [['Vastu score', `${l.vastuScore}%`] as [string, string]] : []),
            ...(l.fsiValue ? [['FSI used', `${l.fsiUsed} of ${l.fsiValue}${l.fsiSource === 'assumed' ? ', assumed' : ''}`] as [string, string]] : []),
            ...(l.plannerChecks?.length ? [['Room and plot checks', countLine(checks.passed, checks.toLookAt.length, checks.toConfirm.length)] as [string, string]] : []),
          ];
          return (
            <article key={`${i}-${l.id}`} aria-label={`Layout ${letter}`} className="flex min-w-0 flex-col gap-[18px] bg-sand px-4 py-6 md:px-7" style={{ boxShadow: on ? 'inset 0 4px 0 var(--color-studio-brand)' : undefined }}>
              <div>
                <h2 className="text-2xl font-bold leading-tight">{letter}. {title}</h2>
                {why && <p className="mt-1.5 text-studio-body">{why}</p>}
              </div>
              <div className={one ? 'max-w-[640px]' : ''}><FloorPlans layout={l} facing={r.facing} compact /></div>
              <dl className="tabular-nums">
                {rows.map(([k, v, big]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3.5 border-t border-studio-line py-2">
                    <dt>{k}</dt><dd className={`text-right ${big ? 'whitespace-nowrap text-[21px] font-extrabold tracking-[-0.02em]' : 'font-bold'}`}>{v}</dd>
                  </div>
                ))}
                {(checks.toLookAt.length > 0 || checks.toConfirm.length > 0 || l.parkingNote) && (
                  <details className="border-t border-studio-line text-[15px]">
                    <summary className="min-h-11 cursor-pointer py-2.5">Notes on this layout</summary>
                    {([['To look at', checks.toLookAt], ['To confirm', checks.toConfirm], ['Good to know', l.parkingNote ? [`${l.parkingNote}.`] : []]] as [string, string[]][]).map(([name, lines]) => lines.length > 0 && (
                      <div key={name} className="pb-3"><b>{name}</b><ul className="list-disc space-y-1 pl-5 text-studio-body">{lines.map((x) => <li key={x}>{x}</li>)}</ul></div>
                    ))}
                  </details>
                )}
              </dl>
              <button type="button" aria-pressed={on} aria-label={on ? `Layout ${letter} is chosen` : `Choose layout ${letter}`} onClick={() => { if (!on) onChoose(l); }}
                className={`mt-auto min-h-[50px] w-full border-[1.5px] border-studio-brand font-semibold ${on ? 'bg-studio-brand text-white' : 'bg-white hover:text-studio-brand'}`}>{on ? 'They chose this one' : 'Choose this one'}</button>
            </article>
          );
        })}
      </div>
      <p className="border-t border-studio-ink px-4 py-3.5 text-[15px] text-studio-body md:px-7">{noted ? 'Some checks carry notes. Read them under each layout before you present. ' : ''}These are automated checks. They do not replace your own review.</p>
    </div>
  );
}
