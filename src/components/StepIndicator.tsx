'use client';

import React, { useEffect, useRef } from 'react';
import { AppStep } from '../types';
import { ClipboardList, LayoutGrid, Box, Ruler, Package, Palette, IndianRupee, ShieldCheck } from 'lucide-react';

interface Props {
  current: AppStep;
  onNavigate: (step: AppStep) => void;
  canNavigate: (step: AppStep) => boolean;
}

/** label on tablets / desktop, short label on phones (icons alone were not understood) */
export const STEPS: { id: AppStep; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'requirements', label: 'Requirements', short: 'Brief', icon: <ClipboardList size={14} /> },
  { id: 'layouts', label: 'Layouts', short: 'Plans', icon: <LayoutGrid size={14} /> },
  { id: 'isometric', label: '3D View', short: '3D', icon: <Box size={14} /> },
  { id: 'working', label: 'Drawings', short: 'Drawings', icon: <Ruler size={14} /> },
  { id: 'rates', label: 'Rates', short: 'Rates', icon: <IndianRupee size={14} /> },
  { id: 'boq', label: 'BOQ & Cost', short: 'Cost', icon: <Package size={14} /> },
  { id: 'verification', label: 'Validation', short: 'Checks', icon: <ShieldCheck size={14} /> },
  { id: 'interior', label: 'Interior', short: 'Interior', icon: <Palette size={14} /> },
];

/** neevv studio: the same steps with a client-ready Present screen, grouped by what the architect is doing. */
export const STUDIO_STEPS: { id: AppStep; label: string; group: string }[] = [
  { id: 'requirements', label: 'Brief', group: 'Agree with client' },
  { id: 'layouts', label: 'Layouts', group: 'Agree with client' },
  { id: 'present', label: 'Present', group: 'Agree with client' },
  { id: 'isometric', label: '3D view', group: 'Develop' },
  { id: 'working', label: 'Drawings', group: 'Develop' },
  { id: 'interior', label: 'Interior', group: 'Develop' },
  { id: 'rates', label: 'Rates', group: 'Cost and check' },
  { id: 'boq', label: 'BOQ and cost', group: 'Cost and check' },
  { id: 'verification', label: 'Checks', group: 'Cost and check' },
];

/** The four stages the landing page promises. Each stage groups app steps. */
export const STAGES: { label: string; steps: AppStep[] }[] = [
  { label: 'Plot details', steps: ['requirements'] },
  { label: 'Pick a layout', steps: ['layouts'] },
  { label: 'Review & lock', steps: ['present', 'isometric', 'verification'] },
  { label: 'Download everything', steps: ['working', 'rates', 'boq', 'interior'] },
];

export const stageOf = (id: AppStep) => STAGES.findIndex((g) => g.steps.includes(id));

export const StepIndicator: React.FC<Props> = ({ current, onNavigate, canNavigate }) => {
  const currentIndex = STEPS.findIndex((s) => s.id === current);
  const activeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeButtonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [current]);

  return (
    <>
      <div
        className="scrollbar-hide flex items-center gap-0.5 px-2 py-1.5 bg-gray-100 border-b border-gray-200 overflow-x-auto shrink-0"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' }}
      >
        {STEPS.map((s, i) => {
          const isActive = s.id === current;
          const isDone = i < currentIndex;
          const canNav = canNavigate(s.id);

          return (
            <React.Fragment key={s.id}>
              {i > 0 && (
                <div className={`hidden sm:block w-4 h-px flex-shrink-0 ${isDone ? 'bg-blue-600' : 'bg-gray-200'}`} />
              )}
              <button
                ref={isActive ? activeButtonRef : undefined}
                className={`btn btn-xs flex-shrink-0 gap-1 relative z-10 ${
                  isActive ? 'btn-primary' : isDone ? 'btn-ghost text-blue-600' : 'btn-ghost text-gray-400'
                } ${!canNav && !isActive ? 'btn-disabled' : ''}`}
                onClick={() => canNav && onNavigate(s.id)}
              >
                {s.icon}
                <span className="sm:hidden">{s.short}</span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>
      <div className="h-0.5 bg-gray-200 shrink-0" role="progressbar" aria-valuemin={1} aria-valuemax={STAGES.length} aria-valuenow={stageOf(current) + 1} aria-label={`Stage ${stageOf(current) + 1} of ${STAGES.length}`}>
        <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${((stageOf(current) + 1) / STAGES.length) * 100}%` }} />
      </div>
      <style>{`.scrollbar-hide::-webkit-scrollbar { display: none; }`}</style>
    </>
  );
};
