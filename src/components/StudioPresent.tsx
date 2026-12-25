'use client';

import React, { useState } from 'react';
import type { AppStep, BOQ, Layout, ProjectRequirements } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { formatCostRange } from '@/utils/projectEstimate';
import { downloadBuildingBOQ } from '@/utils/boqExcel';
import { PlanSketch } from './PlanSketch';
import ShareDialog from './ShareDialog';

const PARTS: [string, string][] = [
  ['structural', 'Structure'], ['masonry', 'Masonry and plaster'], ['finishing', 'Finishes'],
  ['mep', 'Plumbing and electrical'], ['doors_windows', 'Doors and windows'], ['misc', 'Other works'],
];

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  boq: BOQ;
  projectId: string | null;
  saving: boolean;
  onSave: () => Promise<void>;
  onOpen: (step: AppStep) => void;
}

/** One screen to talk a client through: the chosen plan, what it costs, and what to hand over. */
export default function StudioPresent({ layout, requirements: r, boq, projectId, saving, onSave, onOpen }: Props) {
  const { user, signInWithGoogle } = useAuth();
  const [sharing, setSharing] = useState(false);
  const signedIn = !!user && !user.isAnonymous;
  const name = r.projectName || `${r.plotWidthFt} × ${r.plotDepthFt} ft home`;
  const floors = layout.numFloors ?? layout.floors.length;
  const sums = PARTS.map(([id, label]) => [label, boq.lineItems.filter((li) => li.category === id).reduce((s, li) => s + li.amount, 0)] as const).filter(([, n]) => n > 0);
  const listed = sums.reduce((s, [, n]) => s + n, 0);

  async function share() {
    if (!signedIn) { signInWithGoogle(); return; }
    await onSave(); // the link shows the saved project, so save the latest first
    setSharing(true);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-2xl font-bold text-studio-ink">{name}</h1>
      <p className="mt-1 text-sm text-gray-600">{r.city}. {r.plotWidthFt} × {r.plotDepthFt} ft, {r.facing} facing, {r.bedroomsTotal} bedrooms, {floors === 1 ? 'single storey' : `G+${floors - 1}`}.</p>

      <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className="rounded-lg border border-gray-300 bg-white" aria-label="Plan">
          <div className="p-3"><PlanSketch layout={layout} facing={r.facing} /></div>
          <div className="grid grid-cols-2 gap-3 border-t border-gray-200 p-3 sm:grid-cols-4">
            {([['isometric', '3D view'], ['interior', 'Interiors'], ['working', 'Drawings'], ['verification', 'Checks']] as [AppStep, string][]).map(([id, label]) => (
              <button key={id} className="btn btn-outline" onClick={() => onOpen(id)}>{label}</button>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-gray-300 bg-white" aria-label="Cost">
          <div className="border-b border-gray-200 px-4 py-4">
            <div className="text-sm text-gray-600">Estimated cost</div>
            <div className="text-[28px] font-bold leading-tight text-studio-ink">{formatCostRange(boq.totalCost)}</div>
            <div className="mt-1 text-sm text-gray-600">{boq.totalBuiltUpAreaSqFt.toLocaleString('en-IN')} sq ft built-up, {r.budget} finish.</div>
          </div>
          <table className="w-full text-sm">
            <caption className="sr-only">Share of the cost by part of the work</caption>
            <tbody>
              {sums.map(([label, n]) => (
                <tr key={label} className="border-b border-gray-100">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal text-gray-700">{label}</th>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{Math.round((n / listed) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid gap-3 p-4">
            <button className="btn btn-primary" onClick={share} disabled={saving}>{!signedIn ? 'Sign in to share with client' : saving ? 'Saving…' : 'Share with client'}</button>
            <div className="grid grid-cols-2 gap-3">
              <button className="btn btn-outline" onClick={() => downloadBuildingBOQ(boq)}>BOQ in Excel</button>
              <button className="btn btn-outline" onClick={() => onOpen('rates')}>Change rates</button>
            </div>
            {sharing && !projectId && <p role="alert" className="text-sm text-red-700">The project could not be saved, so there is nothing to share yet. Please try again.</p>}
          </div>
        </section>
      </div>
      <p className="mt-4 text-sm text-gray-600">The cost is a range of 10% either side, from current market prices. Every drawing is a draft for your review.</p>
      {sharing && projectId && <ShareDialog projectId={projectId} projectName={name} onClose={() => setSharing(false)} />}
    </div>
  );
}
