'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ARCHITECT_COPY } from '@/utils/edition';

/** The professional site's name. Text, not an image, so it stays sharp and is read out as "neevv studio". */
export const StudioLogo: React.FC = () => (
  <span className="inline-flex items-center gap-3 whitespace-nowrap leading-none">
    <span className="text-[25px] font-extrabold tracking-tight text-[#16233b]">neevv</span>
    <span className="border-l border-gray-300 py-0.5 pl-3 text-[15px] font-medium uppercase tracking-[0.12em] text-[#a97716]">Studio</span>
  </span>
);

const Panel: React.FC<{ title: string; aside?: string; className?: string; children: React.ReactNode }> = ({ title, aside, className = '', children }) => (
  <div className={`min-w-0 overflow-hidden rounded-lg border border-[#dfe3ea] bg-white ${className}`}>
    <div className="flex justify-between border-b border-[#dfe3ea] bg-[#fafbfc] px-3 py-2 text-[13px] font-bold">
      {title}{aside && <span className="font-semibold text-[#1b7a43]">{aside}</span>}
    </div>
    {children}
  </div>
);

const BRIEF = [['Plot', '30 × 40 ft'], ['Facing', 'North'], ['Floors', 'G+1'], ['Vastu', 'On']];
const BOQ_ROWS = ['Concrete and steel', 'Brickwork and plaster'];
// Only what the app does today. Firm details appear on the shared client page, not on the drawings.
const POINTS = [
  ['Layouts with a Vastu score', 'Up to three options, checked against NBC 2016 guidance.'],
  ['3D views', 'Walk the client through the plan you locked.'],
  ['BOQ in Excel', 'Itemised, with rates you can change.'],
  ['Client link with your logo', "Your firm's name, colour and phone on the page they open."],
];

/** An illustration of the four steps, using the sample drawings. Not interactive. */
const StepsPanel: React.FC = () => (
  <div role="img" aria-label="The four steps: brief, layout, 3D views and BOQ" className="grid grid-cols-1 gap-3 rounded-xl border border-[#cdd4df] bg-white p-2.5 shadow-[0_18px_40px_rgba(22,35,59,0.13)] sm:grid-cols-[150px_1.25fr_1fr] sm:p-3.5">
    <Panel title="1. Brief">
      <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-1">
        {BRIEF.map(([label, value]) => (
          <div key={label} className="text-xs text-[#5b6678]">{label}
            <div className="mt-1 rounded-md border border-[#dfe3ea] px-2 py-1.5 text-[13px] font-medium text-[#16233b]">{value}</div>
          </div>
        ))}
      </div>
    </Panel>
    <Panel title="2. Layout" className="flex flex-col">
      <img src="/showcase/floorplan.jpg" alt="" className="m-auto w-full p-1.5" />
    </Panel>
    <Panel title="3. 3D views">
      <div className="grid grid-cols-2 sm:grid-cols-1">
        <img src="/showcase/3drender.jpg" alt="" className="w-full" />
        <img src="/showcase/interior-3d.jpg" alt="" className="w-full" />
      </div>
    </Panel>
    <Panel title="4. BOQ" aside="Excel download" className="sm:col-span-3">
      <div className="grid grid-cols-[1.6fr_1fr_1fr_1fr] items-center text-[13px]">
        {['Item', 'Quantity', 'Rate', 'Amount'].map((h, i) => (
          <div key={h} className={`border-b border-[#eef1f5] px-3 py-1.5 font-semibold text-[#5b6678] ${i ? 'text-right' : ''}`}>{h}</div>
        ))}
        {BOQ_ROWS.map(row => (
          <React.Fragment key={row}>
            <div className="px-3 py-1.5">{row}</div>
            {[0, 1, 2].map(i => <div key={i} className="px-3"><div className="ml-auto h-[7px] w-full max-w-[52px] rounded bg-[#e2e7ee]" /></div>)}
          </React.Fragment>
        ))}
      </div>
    </Panel>
  </div>
);

/** Opening of the professional site: who it is for, what it does, and the four steps. */
export default function StudioHero({ onStart }: { onStart: () => void }) {
  return (
    <>
      <section className="relative border-b border-[#dfe3ea] bg-[#f7f6f2] text-[#16233b]">
        <div aria-hidden="true" className="absolute inset-y-0 left-1/2 right-0 hidden lg:block" style={{
          backgroundImage: 'linear-gradient(#e4e1d7 1px, transparent 1px), linear-gradient(90deg, #e4e1d7 1px, transparent 1px)', backgroundSize: '64px 64px',
          maskImage: 'linear-gradient(90deg, transparent, #000 35%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 35%)',
        }} />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-5 py-8 md:px-10 lg:grid-cols-[1fr_1.12fr] lg:gap-14 lg:py-16">
          <div>
            <p className="mb-3.5 text-[15px] font-semibold text-[#8f6410]">For architects, interior designers and design-build firms</p>
            <h1 className="text-balance text-[34px] font-extrabold leading-[1.12] lg:text-[48px]">{ARCHITECT_COPY.headline}</h1>
            <p className="mt-5 max-w-[34em] text-[17px] leading-relaxed text-[#334155] lg:text-lg">{ARCHITECT_COPY.sub}</p>
            <div className="mt-6 flex flex-col gap-3.5 sm:flex-row">
              <button data-cta onClick={onStart} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#2b3a55] px-6 text-base font-semibold text-white hover:bg-[#16233b]">
                {ARCHITECT_COPY.cta} <ArrowRight className="h-4 w-4" />
              </button>
              <a href="#showcase" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[#b9c1ce] bg-white px-6 text-base font-semibold hover:border-[#2b3a55]">See sample drawings</a>
            </div>
            <p className="mt-4 text-sm text-[#5b6678]">Free during beta. About 15 minutes for a first draft.</p>
          </div>
          <StepsPanel />
        </div>
      </section>
      <section className="bg-white text-[#16233b]">
        <div className="mx-auto grid max-w-7xl gap-x-7 gap-y-5 px-5 py-7 sm:grid-cols-2 md:px-10 lg:grid-cols-4">
          {POINTS.map(([title, text]) => (
            <div key={title}><h2 className="text-[17px] font-bold">{title}</h2><p className="mt-1 text-[15px] leading-normal text-[#5b6678]">{text}</p></div>
          ))}
        </div>
      </section>
    </>
  );
}
