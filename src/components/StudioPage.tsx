'use client';

import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ARCHITECT_COPY } from '@/utils/edition';
import StudioMeeting from './StudioMeeting';

// Every line here describes what the app does today. Firm details appear on the client link, not on the drawings.
const WHY = [
  ['Settle the brief in the first meeting', 'Type the plot and rooms while the client watches. The plan and the cost change as they decide.'],
  ['Talk about cost before you draw', 'Every layout shows a cost range from its own quantities. If the budget and the brief do not match, you find out on day one.'],
  ['Spend drafting hours on work that is agreed', 'Compare up to three layouts with the client first. Detail only the one they choose.'],
  ['Look prepared under your own name', 'Send a link with your logo, colour and phone number. The client sees the plan, cost and pictures without an account.'],
];
const SCREENS = [
  { id: 'brief', name: 'Brief', text: 'Plot, rooms and finish on one page. The plan and cost stay in view while you fill it in.', alt: 'The client brief with the live plan, Vastu score and cost beside it' },
  { id: 'compare', name: 'Compare', text: 'Put the layouts side by side: area, Vastu score, checks and cost. Let the client choose.', alt: 'Two layouts side by side, each with its cost range, Vastu score and checks' },
  { id: 'present', name: 'Present', text: 'The chosen plan and its cost on one screen, with 3D, interiors, drawings, Excel and the client link one tap away.', alt: 'The chosen plan beside its cost range and the share of each part of the work' },
];
const TAKE_AWAY = [
  ['Architecture', 'Working plan, site plan, elevations, sections, door and window schedule'],
  ['Structure', 'Foundation, columns, beams and slab, staircase, bar bending schedule'],
  ['Services and finishes', 'Electrical, plumbing, water tank, tiling, waterproofing'],
  ['BOQ in Excel', 'Itemised, with rates you can change'],
  ['CAD files', 'DXF and IFC, once we have checked your registration'],
];
const SPLIT = [
  { title: 'neevv does the first pass', items: ['Fits rooms to the plot and setbacks', 'Checks room sizes against NBC 2016 guidance', 'Scores Vastu', 'Counts quantities and applies rates'] },
  { title: 'You decide', items: ['Which layout is right for this client', 'Local bylaws, site conditions and approvals', 'The design, the details and the materials', 'What is signed and issued'] },
];
const QUESTIONS = [
  ['Can I build from these drawings?', 'No. They are preliminary drafts. A licensed architect and engineer must review and complete them before construction.'],
  ['Can I use my own rates?', 'Yes. Change any material or labour rate and the BOQ follows. The starting rates are indicative market prices.'],
  ['Can I start from a plan I already have?', 'Yes. Upload the drawing, correct what was read from it, and carry on from there.'],
  ['Does it replace my CAD work?', 'No. It covers the stage before it. Approved professionals can download DXF and IFC and carry on in their own software.'],
  ['What does it cost?', 'It is free during beta.'],
];

const WRAP = 'mx-auto max-w-6xl px-5 md:px-10';
const SECTION = 'scroll-mt-14 py-14 md:py-20';
const H2 = 'text-balance text-[28px] font-extrabold leading-tight md:text-[38px]';
const FRAME = 'overflow-hidden rounded-xl border border-[#cdd4df] bg-white';

/** One real screen at a time: the laptop view on wide screens, the phone view on phones, so the text stays readable. */
function Screens() {
  const [at, setAt] = useState(0);
  const s = SCREENS[at];
  return (
    <div className="mt-6">
      <div role="group" aria-label="Choose a screen" className="grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1 md:max-w-md">
        {SCREENS.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
            className={`min-h-11 rounded-lg text-base font-semibold ${i === at ? 'bg-white text-[#16233b]' : 'text-white hover:bg-white/10'}`}>{x.name}</button>
        ))}
      </div>
      <p className="mt-4 max-w-[40em] md:min-h-14" aria-live="polite">{s.text}</p>
      <div className={`${FRAME} mx-auto mt-5 max-w-[390px] md:max-w-none`}>
        <picture key={s.id}>
          <source media="(min-width: 768px)" srcSet={`/studio/${s.id}-wide.webp`} width={1920} height={1125} />
          <img src={`/studio/${s.id}.webp`} width={780} height={1688} alt={s.alt} className="block h-auto w-full" />
        </picture>
      </div>
    </div>
  );
}

/** The neevv studio front page, written for architects and designers: why to use it, how it goes, what they get. */
export default function StudioPage({ onStart }: { onStart: () => void }) {
  return (
    <div className="text-[17px] leading-relaxed text-[#334155] [&_h1]:text-[#16233b] [&_h2]:text-[#16233b] [&_h3]:text-[#16233b]">
      <section className="relative overflow-hidden bg-[#0b1530] text-[#dfe5ee] [&_h1]:!text-white">
        {/* phones: the house sits above the words, uncovered; wide screens: it fills the right and fades into the navy */}
        <div className="relative h-48 sm:h-80 lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[66%]">
          <img src="/hero-poster.jpg" width={1364} height={768} fetchPriority="high" alt="A two-storey house at dusk with its lights on" className="h-full w-full object-cover object-center" />
          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(0deg,#0b1530_0%,rgba(11,21,48,0)_30%)] lg:bg-[linear-gradient(90deg,#0b1530_0%,rgba(11,21,48,0.75)_22%,rgba(11,21,48,0)_50%)]" />
        </div>
        <div className={`${WRAP} relative pb-11 pt-5 lg:flex lg:min-h-[620px] lg:items-center lg:py-16`}>
          <div className="lg:max-w-[540px]">
            <h1 className="text-balance text-[35px] font-extrabold leading-[1.12] lg:text-[50px]">{ARCHITECT_COPY.headline}</h1>
            <p className="mt-4 max-w-[34em]">{ARCHITECT_COPY.sub}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button data-cta onClick={onStart} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 text-base font-semibold text-[#16233b] hover:bg-[#e8ecf3]">
                {ARCHITECT_COPY.cta} <ArrowRight className="h-4 w-4" />
              </button>
              <a href="#try" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/50 bg-[#0b1530]/60 px-6 text-base font-semibold text-white hover:border-white">Try a client meeting</a>
            </div>
            <p className="mt-4 text-sm text-[#c3ccdb]">For architects, interior designers and design-build firms. Free during beta.</p>
          </div>
        </div>
      </section>

      <section id="try" className={`${SECTION} bg-[#f7f6f2]`}>
        <div className={`${WRAP} grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:items-center lg:gap-14`}>
          <div>
            <h2 className={H2}>The client asks. The plan answers.</h2>
            <p className="mt-2.5 max-w-[34em]">This is the real planner, not a picture. Tap what a client might say and watch the plan and the cost change.</p>
          </div>
          <StudioMeeting onStart={onStart} />
        </div>
      </section>

      <section id="why" className={SECTION}>
        <div className={WRAP}>
          <h2 className={H2}>Why use neevv in your practice</h2>
          <div className="mt-6 grid md:grid-cols-2 md:gap-x-14">
            {WHY.map(([title, text]) => (
              <div key={title} className="border-t border-[#dfe3ea] py-5"><h3 className="text-[19px] font-bold leading-snug">{title}</h3><p className="mt-1.5">{text}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className={`${SECTION} bg-[#16233b] text-[#d5dbe6] [&_h2]:!text-white [&_h3]:!text-white`}>
        <div className={WRAP}>
          <h2 className={H2}>Three screens take you from brief to client</h2>
          <Screens />
        </div>
      </section>

      <section id="take-away" className={SECTION}>
        <div className={`${WRAP} grid gap-7 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-14`}>
          <div>
            <h2 className={H2}>What you take away</h2>
            <p className="mt-2.5">25 sheets for a home, all from the layout your client chose. Every one is a draft for your review.</p>
            <dl className="mt-5">
              {TAKE_AWAY.map(([title, text]) => (
                <div key={title} className="border-t border-[#dfe3ea] py-3.5"><dt className="font-bold text-[#16233b]">{title}</dt><dd>{text}</dd></div>
              ))}
            </dl>
          </div>
          <div className={FRAME}><img src="/studio/working-plan.webp" width={780} height={528} loading="lazy" alt="A dimensioned ground floor working plan with room area schedule and title block" className="block h-auto w-full" /></div>
        </div>
      </section>

      <section className={`${SECTION} bg-[#f7f6f2]`}>
        <div className={WRAP}>
          <h2 className={H2}>You stay the architect</h2>
          <div className="mt-6 grid gap-7 md:grid-cols-2 md:gap-14">
            {SPLIT.map((col) => (
              <div key={col.title}><h3 className="text-[19px] font-bold">{col.title}</h3><ul className="mt-2 list-disc space-y-2 pl-5">{col.items.map((x) => <li key={x}>{x}</li>)}</ul></div>
            ))}
          </div>
        </div>
      </section>

      <section className={SECTION}>
        <div className={WRAP}>
          <h2 className={H2}>Before you try it</h2>
          <div className="mt-5 border-b border-[#dfe3ea]">
            {QUESTIONS.map(([q, a], i) => (
              <details key={q} open={i === 0} className="border-t border-[#dfe3ea]">
                <summary className="cursor-pointer py-4 font-bold text-[#16233b]">{q}</summary>
                <p className="max-w-[44em] pb-5">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className={`${SECTION} bg-[#16233b] text-center text-[#d5dbe6] [&_h2]:!text-white`}>
        <div className={WRAP}>
          <h2 className={H2}>Try it on your next client’s plot</h2>
          <p className="mx-auto mb-6 mt-2.5 max-w-[34em]">Built by a construction professional with 25+ years on sites, in materials and in project supervision.</p>
          <button onClick={onStart} className="inline-flex min-h-12 items-center rounded-lg bg-white px-6 text-base font-semibold text-[#16233b]">{ARCHITECT_COPY.cta}</button>
        </div>
      </section>
    </div>
  );
}
