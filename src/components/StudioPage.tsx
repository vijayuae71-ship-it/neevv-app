'use client';

import React, { useMemo, useState } from 'react';
import type { ProjectRequirements } from '@/types';
import { ARCHITECT_COPY } from '@/utils/edition';
import { CONTACT } from '@/utils/brand';
import { DEFAULT_PRICING } from '@/utils/studioPricing';
import { costParts, estimateLayoutBOQ, formatCostRange } from '@/utils/projectEstimate';
import { inWords, layoutFacts } from '@/utils/layoutFacts';
import { meetingTurns, plotLine } from '@/utils/meetingDemo';
import { planFloor, shortName } from '@/utils/planSketch';
import { sheetIndex } from '@/utils/drawingEngine';
import { PlanSketch } from './PlanSketch';
import { FINISH } from './StudioFields';
import { CAD_RULE } from '@/utils/studioWords';

// Every line here describes what the app does today.
const NOTES = [
  'Layout, details and materials stay your call.',
  'You confirm local bylaws and approvals.',
  'You choose what is signed and issued.',
  `Every rate is yours to change. Ours are estimates at ${DEFAULT_PRICING.year} prices.`,
  CAD_RULE,
];
const QUESTIONS = [
  ['Can I start from a plan I already have?', 'Yes. Upload the drawing, correct what was read from it and carry on.'],
  ['Can I build from these drawings?', 'No, they are preliminary drafts. A licensed architect and engineer must review and complete them.'],
  ['What does it cost?', 'It is free during beta. Sign in to claim 50 credits for AI room pictures.'],
];
const PAD = 'px-5 md:px-7';
const H2 = 'studio-title !text-[clamp(32px,4.2vw,56px)] !leading-[1.02]';
const H3 = '!text-[21px] font-bold !tracking-[-0.01em]';
const FLOOR = ['Ground floor', 'First floor', 'Second floor'];

/** A first client meeting to try: tap what the client says, and the plan and the cost follow. */
function Meeting({ tried, onTry }: { tried?: ProjectRequirements | null; onTry: (req: ProjectRequirements) => void }) {
  const turns = meetingTurns();
  const [at, setAt] = useState(() => Math.max(0, turns.findIndex((t) => t.req === tried)));
  const turn = turns[at];
  if (!turn) return null;
  const { req, layout, cost } = turn;
  const change = at > 0 ? (cost - turns[at - 1].cost) / 100000 : 0;
  const fact = (label: string, value: string, cls: string) => <div className={`border-studio-ink px-5 py-3.5 md:px-7 ${cls}`}><span className="text-sm text-studio-body">{label}</span><br /><b>{value}</b></div>;
  return (
    <div id="try" className="scroll-mt-16">
      <div className={`${PAD} flex flex-wrap items-end justify-between gap-x-12 gap-y-3 border-t border-studio-ink pb-7 pt-9 md:pt-12`}>
        <h2 className={H2}>Try a first meeting</h2>
        <p className="mb-1.5 max-w-[40ch] text-studio-body">Tap what your client says. The plan and the cost are drawn again.</p>
      </div>
      <div className="border-t border-studio-ink lg:flex">
        <div className={`${PAD} border-b border-studio-ink py-6 lg:w-[312px] lg:shrink-0 lg:border-b-0 lg:border-r`}>
          <h3 className={`mb-2 ${H3}`}>Your client says</h3>
          {turns.map((t, i) => (
            <button key={t.says} type="button" aria-pressed={i === at} onClick={() => { setAt(i); onTry(t.req); }}
              className={`block min-h-12 w-full py-[11px] text-left text-xl leading-[1.35] ${i === at ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand'}`}><span className={i === at ? 'studio-picked !underline-offset-[6px]' : ''}>“{t.says}”</span></button>
          ))}
          {/* on a phone the plans are long, so the cost is also shown right under the lines */}
          <div aria-hidden="true" className="mt-4 border-t border-studio-line pt-4 md:hidden">
            <p className="text-[21px] font-bold tracking-[-0.01em]">What it should cost</p>
            <p className="mt-1 whitespace-nowrap text-[29px] font-extrabold leading-tight tracking-[-0.03em]">{formatCostRange(cost)}</p>
            <p className="mt-1 text-[15px] text-studio-body">To build this house in Bengaluru, at {DEFAULT_PRICING.year} prices.</p>
          </div>
        </div>
        <div className={`${PAD} min-w-0 flex-1 py-6`}>
          <h3 className={`mb-4 ${H3}`}>The plan you show them</h3>
          <div className="flex flex-wrap justify-center gap-x-9 gap-y-6">
            {layout.floors.map((f, i) => <div key={f.floor} className="min-w-0 max-w-[430px] flex-[1_1_270px]"><p className="mb-2 font-semibold">{FLOOR[i]}</p><PlanSketch layout={layout} facing={req.facing} floorIndex={f.floor} sheet bare /></div>)}
          </div>
        </div>
      </div>
      <div aria-live="polite" className="grid grid-cols-2 border-t border-studio-ink md:grid-cols-3 lg:grid-cols-[1.2fr_1fr_.8fr_2.6fr]">
        {fact('Plot', plotLine(turn), 'border-r')}
        {fact('Built-up', `${layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft`, 'md:border-r')}
        {fact('Vastu', `${layout.vastuScore}%`, 'max-md:col-span-2 max-md:border-t lg:border-r')}
        <div className={`${PAD} col-span-full flex flex-wrap items-end justify-between gap-x-6 gap-y-0.5 border-t border-studio-ink py-3 lg:col-span-1 lg:border-t-0`}>
          <div><span className="text-sm text-studio-body">Estimated cost, Bengaluru, {DEFAULT_PRICING.year} prices</span><br /><b className="whitespace-nowrap text-[clamp(27px,2.7vw,36px)] leading-[1.15] tracking-[-0.03em] tabular-nums">{formatCostRange(cost)}</b></div>
          <span className="text-[15px] font-semibold text-[#7A4A0C]">{at === 0 ? FINISH[req.budget] : Math.abs(change) < 0.1 ? 'About the same as before' : `About ₹${Math.abs(change).toFixed(1)} lakh ${change > 0 ? 'more' : 'less'}`}</span>
        </div>
      </div>
    </div>
  );
}

/** The first house of the meeting, from its brief to its first sheet. */
function OneHouse() {
  const first = meetingTurns()[0];
  const ways = useMemo(() => {
    if (!first) return [];
    const some = first.layouts.slice(0, 2), boqs = some.map((l) => estimateLayoutBOQ(l, first.req));
    const facts = layoutFacts(some, boqs.map((b) => b?.totalCost ?? null), !!first.req.vastuCompliance);
    return some.map((layout, i) => ({ layout, boq: boqs[i], fact: facts[i] }));
  }, [first]);
  if (!first || !ways[0]?.boq) return null;
  const { req, layout } = first, a = ways[0].boq;
  const brief = [['Plot', `${req.plotWidthFt} × ${req.plotDepthFt} ft`], ['Road side', req.facing], ['Bedrooms', String(req.bedroomsTotal)], ['Finish', FINISH[req.budget].replace(/ finish$/, '')]];
  const rooms = planFloor(layout, 0, 0.06).rooms.map((r) => ({ ...r, area: r.clear.w * r.clear.h })).sort((x, y) => y.area - x.area);
  return (
    <section id="house" className="scroll-mt-16 border-b border-studio-ink">
      <div className={`${PAD} flex flex-wrap items-end justify-between gap-x-12 gap-y-3.5 pb-8 pt-12 md:pt-16`}>
        <h2 className={H2}>One house, start to finish</h2>
        <p className="mb-1.5 max-w-[40ch] text-studio-body">The sample house above, from the first conversation to a sheet you can develop.</p>
      </div>
      <div className="border-t border-studio-ink lg:flex">
        <div className={`${PAD} border-b border-studio-ink pb-8 pt-6 lg:w-[342px] lg:shrink-0 lg:border-b-0 lg:border-r`}>
          <h3 className={`mb-3.5 ${H3}`}>The brief</h3>
          <dl>{brief.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-t border-studio-line py-[9px]"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        </div>
        <div className={`${PAD} min-w-0 flex-1 pb-8 pt-6`}>
          <h3 className={`mb-3.5 ${H3}`}>{ways.length === 1 ? 'The layout' : `${inWords(ways.length).replace(/^./, (c) => c.toUpperCase())} ways to build it`}</h3>
          <div className="flex flex-wrap gap-x-11 gap-y-6">
            {ways.map(({ layout: l, boq, fact }) => (
              <div key={fact.letter} className="min-w-0 flex-[1_1_270px]">
                <div className="flex gap-3.5">{l.floors.map((f) => <div key={f.floor} className="min-w-0 flex-1"><PlanSketch layout={l} facing={req.facing} floorIndex={f.floor} compact bare /></div>)}</div>
                <p className="mt-3"><b>{fact.letter}. {fact.title}.</b><br />{boq && `${formatCostRange(boq.totalCost)}, `}Vastu {l.vastuScore}%</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-studio-ink lg:flex">
        <div className={`${PAD} flex min-w-0 flex-1 flex-wrap gap-x-11 gap-y-5 border-b border-studio-ink py-6 lg:border-b-0 lg:border-r`}>
          <div className="min-w-0 flex-[3_1_330px]">
            <h3 className={H3}>The draft sheet</h3>
            <p className="mb-3.5 mt-0.5 text-studio-body">Ground floor working plan, layout A</p>
            <PlanSketch layout={layout} facing={req.facing} floorIndex={0} sheet bare />
          </div>
          <div className="flex flex-[1_1_230px] flex-col justify-between gap-6">
            <table className="w-full border-collapse text-[15px] tabular-nums">
              <caption className="pb-2 text-left font-bold">Clear room sizes in mm</caption>
              <tbody>{rooms.map((r) => <tr key={r.id} className="border-t border-studio-line"><th scope="row" className="py-[7px] text-left font-normal">{shortName(r.name)}</th><td className="whitespace-nowrap py-[7px] text-right">{r.clear.w} × {r.clear.h}</td></tr>)}</tbody>
            </table>
            <div className="flex flex-col gap-3.5">
              <p>One of {sheetIndex(layout.floors.length).length} draft sheets. All of them follow the layout your client chose.</p>
              <p className="text-studio-body">Preliminary. An architect and engineer must review and complete it before anyone builds.</p>
              <a href="/studio/working-plan.webp" target="_blank" rel="noopener" className="self-start py-2.5 font-bold underline underline-offset-4 hover:text-studio-brand">Open the sheet</a>
            </div>
          </div>
        </div>
        <div className={`${PAD} py-6 lg:w-[302px] lg:shrink-0`}>
          <h3 className={H3}>Cost of layout A</h3>
          <p className="mb-4 mt-2 whitespace-nowrap text-[30px] font-extrabold leading-[1.15] tracking-[-0.03em]">{formatCostRange(a.totalCost)}</p>
          <dl className="tabular-nums">{costParts(a).map((p) => <div key={p.label} className="flex justify-between gap-3 border-t border-studio-line py-[9px]"><dt>{p.label}</dt><dd className="font-bold">{p.percent}%</dd></div>)}</dl>
          <p className="mt-4 text-[15px] text-studio-body">Itemised in Excel. Change any rate to your own.</p>
        </div>
      </div>
    </section>
  );
}

/** The neevv studio front page, one drawing-sheet frame. The plans and figures on it come from the real planner. */
export default function StudioPage({ onStart, tried, onTry, header }: { onStart: () => void; /** the answer tapped in the sample meeting, which a new brief starts from */ tried?: ProjectRequirements | null; onTry: (req: ProjectRequirements) => void; header: React.ReactNode }) {
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4 hover:text-studio-brand';
  return (
    <div className="studio-landing flex-1 bg-sand text-[17px] leading-normal text-studio-ink md:p-[22px]">
      <div className="border-studio-ink md:border-[1.5px]">
        {header}
        <main>
          <section aria-label="Try a client meeting" className="border-b border-studio-ink">
            <div className="md:grid md:grid-cols-[1.25fr_1fr]">
              <h1 className={`studio-title ${PAD} self-center py-7 !text-[clamp(38px,5.4vw,78px)] !leading-[0.98] md:py-11`}>{ARCHITECT_COPY.headline}</h1>
              <div className="relative hidden aspect-[4/3] border-t border-studio-ink min-[760px]:block md:aspect-auto md:min-h-[340px] md:border-l md:border-t-0 lg:min-h-[400px]">
                <picture>
                  <source media="(max-width: 759px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />{/* not shown on phones, so not downloaded there */}
                  <img src="/studio/hero-meeting.webp" width={1600} height={1397} fetchPriority="high" alt="An architect shows a client a floor plan on a tablet at a studio desk" className="absolute inset-0 h-full w-full object-cover object-[60%_30%]" />
                </picture>
              </div>
            </div>
            <Meeting tried={tried} onTry={onTry} />
          </section>
          <OneHouse />
          <section id="notes" className={`${PAD} grid scroll-mt-16 gap-x-[72px] gap-y-8 border-b border-studio-ink py-12 md:py-16 lg:grid-cols-[1fr_1.2fr]`}>
            <h2 className={H2}>neevv drafts. You decide, review and sign.</h2>
            <div>
              <p className="mb-3 font-bold">Notes</p>
              <ol className="list-decimal space-y-3.5 pl-[26px] text-lg">{NOTES.map((n) => <li key={n} className="pl-2">{n}</li>)}</ol>
            </div>
          </section>
          <section id="questions" className={`${PAD} grid scroll-mt-16 gap-x-[72px] gap-y-6 border-b border-studio-ink py-12 md:py-14 lg:grid-cols-[1fr_1.2fr]`}>
            <h2 className="studio-title !text-[34px] !leading-[1.1]">Questions</h2>
            <div className="text-lg">
              <div className="border-b border-studio-line">
                {QUESTIONS.map(([q, a], i) => (
                  <details key={q} open={i === 0} className="border-t border-studio-line py-2">
                    <summary className="min-h-11 cursor-pointer py-2 font-bold">{q}</summary>
                    <p className="mb-2.5 mt-0.5 text-studio-body">{a}</p>
                  </details>
                ))}
              </div>
              {/* phones keep this button fixed at the bottom of the screen */}
              <button data-cta type="button" onClick={onStart} className="mt-8 hidden min-h-[54px] bg-studio-brand px-[26px] font-semibold text-white hover:bg-studio-ink md:block">{ARCHITECT_COPY.cta}</button>
            </div>
          </section>
        </main>
        <footer className={`${PAD} flex flex-wrap items-center gap-x-6 pb-24 pt-3 text-[15px] md:pb-3`}>
          <span className="mr-auto py-2.5 max-md:basis-full">Free while we are in beta</span>
          <a className={link} href="/feedback">Feedback</a><a className={link} href="/blog">Blog</a><a className={link} href="/privacy">Privacy</a><a className={link} href="/terms">Terms</a>
          <a className={link} href="https://neevv.in/?role=Homeowner">For homeowners</a>
          {CONTACT.email && <a className={link} href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>}
        </footer>
      </div>
    </div>
  );
}
