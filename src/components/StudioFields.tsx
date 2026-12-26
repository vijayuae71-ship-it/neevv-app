import React from 'react';
import type { BudgetRange, Layout } from '../types';
import { PlanSketch } from './PlanSketch';

/** What the four budgets are called with a client. */
export const FINISH: Record<BudgetRange, string> = { economy: 'Basic finish', standard: 'Standard finish', premium: 'Better finish', luxury: 'Luxury finish' };

/** The heading of a neevv studio project screen. */
export const ScreenTitle = ({ title, children, side }: { title: string; children?: React.ReactNode; side?: React.ReactNode }) => (
  <div className="border-b border-studio-ink px-4 py-6 md:px-7 md:pb-6 md:pt-7">
    <div className="flex flex-wrap items-center justify-between gap-x-7 gap-y-4">
      <div className="min-w-0"><h1 className="studio-title break-words">{title}</h1>
        {children && <div className="mt-2 max-w-[72ch] text-studio-body">{children}</div>}</div>
      {side}
    </div>
  </div>
);

/** One answer out of a few. Each has a thin line above it and is a full-width place to tap; the chosen one is underlined in blue. */
export function Choices<T extends string | number>({ legend, options, value, onPick, small }: {
  legend: string; options: { value: T; label: string; off?: boolean }[]; value: T | undefined; onPick: (v: T) => void; small?: boolean;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 p-0 text-[15px] text-studio-body">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-6">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button key={String(o.value)} type="button" aria-pressed={on} disabled={o.off} onClick={() => onPick(o.value)}
              className={`min-h-[50px] border-t border-studio-line py-2 text-left leading-tight ${small ? 'text-[17px]' : 'text-[19px] md:text-[21px]'} ${on ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand disabled:text-[#667080]'}`}>
              <span className={on ? 'studio-picked' : ''}>{o.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const LINE = 'mt-0.5 block h-[46px] w-full rounded-none border-0 border-b-[1.5px] border-studio-ink bg-transparent text-[19px] font-semibold text-studio-ink md:text-[21px]';
/** A label over a value written on a line, as on a drawing's title block. */
export function LineField({ label, wide, children, ...input }: { label: string; wide?: boolean; children?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className={`flex min-w-0 flex-col justify-end text-[15px] leading-snug text-studio-body ${wide ? 'col-span-2' : ''}`}>{label}<input {...input} className={`${LINE} px-1`} />{children}</label>;
}
export function LineSelect({ label, wide, options, ...select }: { label: string; wide?: boolean; options: { value: string; label: string }[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <label className={`flex min-w-0 flex-col justify-end text-[15px] leading-snug text-studio-body ${wide ? 'col-span-2' : ''}`}>{label}<select {...select} className={`${LINE} px-0`}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
}

/** Every floor of a layout, side by side. */
export const FloorPlans = ({ layout, facing, compact }: { layout: Layout; facing: string; compact?: boolean }) => (
  <div className="flex flex-wrap gap-x-5 gap-y-4">
    {layout.floors.map((f, i) => (
      <div key={f.floor ?? i} className="min-w-0" style={{ flex: `1 1 ${compact ? 140 : 220}px` }}>
        <p className="mb-1.5 text-[15px] font-semibold">{f.floorLabel.charAt(0) + f.floorLabel.slice(1).toLowerCase()}</p>
        <PlanSketch layout={layout} facing={facing} floorIndex={i} compact={compact} bare />
      </div>
    ))}
  </div>
);

/** The parts of a screen, in one row that wraps. The open one is underlined in blue. */
export function Tabs<T extends string | number>({ label, options, value, onPick, className = 'flex' }: { label: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`flex-wrap gap-x-6 gap-y-0.5 ${className}`}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}
          className={`min-h-11 text-left text-[17px] ${o.value === value ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand'}`}>
          <span className={o.value === value ? 'studio-picked' : ''}>{o.label}</span></button>
      ))}
    </div>
  );
}
