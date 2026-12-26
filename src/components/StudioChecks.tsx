'use client';

import React, { useEffect, useMemo } from 'react';
import type { BOQ, Layout, ProjectRequirements } from '../types';
import { runVerification, type VerificationReport } from '../utils/verificationEngine';
import { formatCostRange } from '../utils/projectEstimate';
import { countLine, drawingChecks, planChecks } from '../utils/studioWords';
import { FrameAction } from './StudioFrame';
import { studioProjectName } from '@/utils/projectName';
import { ScreenTitle } from './StudioFields';

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  boq: BOQ | null;
  generatedDrawingTypes: string[];
  onValidationResult?: (report: VerificationReport) => void;
  onDrawings: () => void;
}
const GROUPS: Record<string, string> = {
  locked_design_validation: 'Plan and plot', architectural_validation: 'Rooms and stairs', structural_validation: 'Structure', electrical_validation: 'Electrical',
  plumbing_validation: 'Plumbing', elevation_section_validation: 'Elevations and sections', boq_validation: 'Quantities and cost',
  cross_discipline_coordination: 'Drawings agree with each other', visual_qa: 'Sheet set is complete',
};

/** What needs attention first; what passed is folded away. Same checks and counts as the engine. */
export default function StudioChecks({ layout, requirements: r, boq, generatedDrawingTypes, onValidationResult, onDrawings }: Props) {
  const report = useMemo(() => runVerification(layout, r, boq, generatedDrawingTypes), [layout, r, boq, generatedDrawingTypes]);
  useEffect(() => { onValidationResult?.(report); }, [report, onValidationResult]);
  const plan = useMemo(() => planChecks(layout), [layout]), drawing = useMemo(() => drawingChecks(report), [report]);
  const undrawn = generatedDrawingTypes.length === 0;
  const look = [...plan.toLookAt.map((text) => ({ title: '', text })), ...drawing.toLookAt], confirm = [...plan.toConfirm.map((text) => ({ title: '', text })), ...drawing.toConfirm];
  const list = (notes: typeof look) => (
    <ol className="mt-2 max-w-[72ch]">
      {notes.map((n, i) => <li key={i} className="border-t border-studio-line py-3.5">{n.title && <b className="block">{n.title}</b>}<span className={n.title ? 'text-studio-body' : ''}>{n.text}</span></li>)}
    </ol>
  );
  const save = () => {
    const lines = (h: string, notes: typeof look) => (notes.length ? [h, ...notes.map((n) => `- ${[n.title && `${n.title}.`, n.text].filter(Boolean).join(' ')}`), ''] : []);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[`Checks: ${studioProjectName(r)}`, `Rooms and plot: ${countLine(plan.passed, plan.toLookAt.length, plan.toConfirm.length)}`, `Drawings and quantities: ${countLine(drawing.passed, drawing.toLookAt.length, drawing.toConfirm.length)}`, '', ...lines('To look at', look), ...lines('To confirm on every project', confirm), report.disclaimer].join('\n')], { type: 'text/plain;charset=utf-8' }));
    a.download = 'neevv-checks.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const pad = 'border-t border-studio-ink px-4 py-6 md:px-7', h2 = '!text-[21px] font-bold !tracking-[-0.01em]';
  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={boq ? formatCostRange(boq.totalCost) : undefined} label="See the drawings" onClick={onDrawings} />
      <ScreenTitle title={look.length ? `${look.length} ${look.length === 1 ? 'thing' : 'things'} to look at` : 'Nothing stands out'}>
        <p>These are automated checks. They do not replace your own review.</p>
      </ScreenTitle>
      <dl className="grid sm:grid-cols-2">
        {layout.plannerChecks?.length ? <div className="px-4 py-4 md:px-7"><dt className="text-[15px] text-studio-body">Rooms and plot, the count on Layouts</dt><dd className="font-bold">{countLine(plan.passed, plan.toLookAt.length, plan.toConfirm.length)}</dd></div> : null}
        <div className="border-t border-studio-ink px-4 py-4 sm:border-l sm:border-t-0 md:px-7"><dt className="text-[15px] text-studio-body">Drawings and quantities</dt><dd className="font-bold">{countLine(drawing.passed, drawing.toLookAt.length, drawing.toConfirm.length)}</dd></div>
      </dl>
      {undrawn && <p className="border-t border-studio-ink px-4 py-4 font-semibold md:px-7">The sheets are not drawn yet, so most drawing checks have not run. Open Drawings first.</p>}
      {look.length > 0 && <section className={pad}><h2 className={h2}>To look at</h2>{list(look)}</section>}
      <section className={pad}><h2 className={h2}>To confirm on every project</h2>{list(confirm)}</section>
      <section className={pad}>
        <h2 className={h2}>What was checked</h2>
        <ul className="mt-2 max-w-[72ch] tabular-nums">
          {plan.passed > 0 && <li className="border-t border-studio-line"><details><summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2"><span>Rooms and plot</span><b className="whitespace-nowrap">{plan.passed} of {layout.plannerChecks!.length} passed</b></summary><p className="pb-3 text-[15px] text-studio-body">Room sizes, light and air, doors, stair position, setbacks and floor area.</p></details></li>}
          {report.categories.map((c) => (
            <li key={c.category} className="border-t border-studio-line"><details>
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2"><span>{GROUPS[c.category]}</span><b className="whitespace-nowrap">{c.checksPerformed ? `${c.passCount} of ${c.checksPerformed} passed` : 'Not run yet'}</b></summary>
              <p className="pb-3 text-[15px] text-studio-body">{c.issues.length ? 'The rest are listed above.' : c.checksPerformed ? 'Nothing to look at.' : 'These run once the sheets are drawn.'}</p>
            </details></li>
          ))}
        </ul>
        <button type="button" onClick={save} className="mt-4 min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand">Download this list</button>
      </section>
    </div>
  );
}
