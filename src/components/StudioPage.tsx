'use client';

import React from 'react';
import { ARCHITECT_COPY } from '@/utils/edition';
import { formatCostRange } from '@/utils/projectEstimate';
import { meetingTurns, plotLine } from '@/utils/meetingDemo';
import { PlanSketch } from './PlanSketch';
import StudioMeeting from './StudioMeeting';

// Every line here describes what the app does today.
const YOURS = [
  ['The design is yours', 'Layout, details and materials stay your call.'],
  ['The rates are yours', 'Change any material or labour rate. Ours are only a starting point.'],
  ['Approvals are yours', 'You confirm local bylaws and choose what is signed and issued.'],
  ['CAD goes to professionals', 'CAD files open after a registration check.'],
];
const QUESTIONS = [
  ['Can I start from a plan I already have?', 'Yes. Upload the drawing, correct what was read from it and carry on.'],
  ['Can I build from these drawings?', 'No, they are preliminary drafts. A licensed architect and engineer must review and complete them.'],
  ['Can I use my own rates?', 'Yes, change any material or labour rate. Starting rates are indicative market prices.'],
  ['What does it cost?', 'It is free during beta. Sign in to claim 50 credits for AI room pictures.'],
];

const WRAP = 'mx-auto max-w-[1240px] px-5 md:px-6';
const H2 = 'text-balance font-extrabold !tracking-[-0.03em]';
const CARD = 'h-[190px] overflow-hidden rounded-xl md:h-[210px]';

function Step({ n, name, text, children }: { n: number; name: string; text: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3">
      {children}
      <div><h3 className="text-xl font-bold md:text-[21px]">{n}. {name}</h3><p className="mt-0.5 text-studio-body">{text}</p></div>
    </li>
  );
}

/** The neevv studio front page, written for architects and designers. The plans and figures on it come from the real planner. */
export default function StudioPage({ onStart }: { onStart: () => void }) {
  const first = meetingTurns()[0];
  const cta = (cls: string) => <button data-cta type="button" onClick={onStart} className={`min-h-[52px] rounded-lg bg-studio-brand px-7 text-[17px] font-semibold text-white hover:bg-studio-ink ${cls}`}>{ARCHITECT_COPY.cta}</button>;
  const brief = first && [
    ['Plot', `${first.req.plotWidthFt} × ${first.req.plotDepthFt} ft`], ['Facing', first.req.facing], ['Bedrooms', String(first.req.bedroomsTotal)], ['Finish', 'Standard'],
  ];
  const upper = first ? first.layout.floors.length - 1 : 0;

  return (
    <div className="studio-display bg-sand text-[17px] leading-normal text-studio-ink">
      <section className={`${WRAP} flex flex-wrap items-end gap-x-16 gap-y-4 pb-6 pt-8 md:pb-9 md:pt-12`}>
        <h1 className="flex-[999_1_560px] text-balance text-[clamp(38px,5.8vw,78px)] font-extrabold !leading-[1] !tracking-[-0.03em] max-md:basis-full">{ARCHITECT_COPY.headline}</h1>
        <p className="flex-[1_1_300px] text-[17px] text-studio-body md:mb-1.5 md:text-[19px]">{ARCHITECT_COPY.sub} Free during beta.</p>
      </section>
      <div className={WRAP}><StudioMeeting onStart={onStart} /></div>

      {first && (<>
        <section aria-label="Draft sheet" className="mt-12 bg-white md:mt-24">
          <div className={`${WRAP} grid gap-8 py-12 md:py-20 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-center lg:gap-16`}>
            <div>
              <h2 className={`${H2} text-[clamp(30px,4vw,52px)] !leading-[1.05]`}>A plan your client can read and you can develop</h2>
              <p className="mt-4 max-w-[38ch] text-studio-body md:text-lg">The layout they choose drives everything after it: 25 draft sheets and the BOQ in Excel.</p>
              <a href="/studio/working-plan.webp" target="_blank" rel="noopener" className="mt-5 inline-flex min-h-12 items-center rounded-lg border-[1.5px] border-studio-brand px-5 font-semibold hover:bg-studio-sky">Open a draft sheet</a>
            </div>
            <div className="hidden md:block"><PlanSketch layout={first.layout} facing={first.req.facing} sheet /></div>
            <div className="md:hidden"><PlanSketch layout={first.layout} facing={first.req.facing} floorIndex={0} sheet /></div>
          </div>
        </section>

        <section id="how-it-works" className={`${WRAP} scroll-mt-14 pt-12 md:pt-24`}>
          <h2 className={`${H2} text-[clamp(28px,3.4vw,44px)] !leading-[1.1]`}>From brief to drawings, in four screens</h2>
          <ol className="mt-6 grid gap-x-6 gap-y-8 sm:grid-cols-2 md:mt-9 lg:grid-cols-4">
            <Step n={1} name="Brief" text="The plan changes as the client talks.">
              <dl className={`${CARD} flex flex-col justify-between bg-white px-5 py-3.5 text-sm`}>
                {brief!.map(([k, v]) => <div key={k} className="flex flex-1 items-center justify-between border-b border-studio-line last:border-0"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}
              </dl>
            </Step>
            <Step n={2} name="Compare" text="Area, Vastu, checks and cost, side by side.">
              <div className={`${CARD} flex items-center justify-center gap-3 bg-white px-4`} aria-hidden="true">
                {first.layouts.slice(0, 2).map((l) => <div key={l.id} className="w-[124px]"><PlanSketch layout={l} facing={first.req.facing} floorIndex={l.floors.length - 1} compact bare /></div>)}
              </div>
            </Step>
            <Step n={3} name="Present" text="Send a client link with your own logo.">
              <div className={`${CARD} flex flex-col justify-between bg-studio-brand p-5 text-white`}>
                <span className="text-sm font-semibold">Your logo here</span>
                <span><span className="block text-sm">{plotLine(first)}</span><b className="text-[25px] tracking-[-0.02em]">{formatCostRange(first.cost)}</b></span>
              </div>
            </Step>
            <Step n={4} name="Drawings" text="25 draft sheets, and the BOQ in Excel.">
              <div className={`${CARD} bg-white p-4`} aria-hidden="true">
                <div className="flex h-full items-start justify-between gap-2 border-[1.5px] border-studio-ink p-2.5">
                  <div className="w-[122px]"><PlanSketch layout={first.layout} facing={first.req.facing} floorIndex={0} compact bare /></div>
                  <p className="self-end border border-studio-ink px-2 py-1.5 text-xs leading-snug"><b>A-101</b><br />Working plan<br />Draft</p>
                </div>
              </div>
            </Step>
          </ol>
        </section>
      </>)}

      <section id="control" className="mt-14 scroll-mt-14 bg-studio-ink text-white md:mt-24">
        <div className={`${WRAP} grid gap-8 py-12 md:grid-cols-2 md:gap-16 md:py-20`}>
          <div>
            <h2 className={`${H2} text-[clamp(30px,4vw,52px)] !leading-[1.05]`}>neevv drafts. You decide, review and sign.</h2>
            <p className="mt-4 max-w-[44ch] text-[#C9D6E4] md:text-lg">Every sheet is a preliminary draft. A licensed architect and engineer must review and complete it before anyone builds.</p>
          </div>
          <dl className="md:text-lg">
            {YOURS.map(([t, d]) => <div key={t} className="border-b border-[#4A6280] py-4 first:pt-0 last:border-0 last:pb-0 md:py-5"><dt className="font-bold">{t}</dt><dd className="mt-1 text-[#C9D6E4]">{d}</dd></div>)}
          </dl>
        </div>
      </section>

      <section id="questions" className={`${WRAP} grid scroll-mt-14 gap-6 py-12 md:grid-cols-[1fr_2fr] md:gap-16 md:py-20`}>
        <div>
          <h2 className={`${H2} text-[clamp(28px,3.4vw,44px)] !leading-[1.1]`}>Common questions</h2>
          <p className="mt-2 text-studio-body">Built by a construction professional with 25+ years’ experience.</p>
        </div>
        <div className="border-b border-[#CDBFA6] md:text-lg">
          {QUESTIONS.map(([q, a], i) => (
            <details key={q} open={i === 0} className="border-t border-[#CDBFA6]">
              <summary className="cursor-pointer py-4 font-bold">{q}</summary>
              <p className="pb-4 text-studio-body">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* phones keep "Start a project" fixed at the bottom of the screen, so this block is for wider screens */}
      <section className={`${WRAP} hidden pb-16 md:block`}>
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-white p-10">
          <h2 className={`${H2} text-[32px] !leading-tight`}>Have the plot size? Start there.</h2>
          {cta('')}
        </div>
      </section>
    </div>
  );
}
