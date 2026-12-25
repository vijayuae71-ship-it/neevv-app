'use client';

import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ARCHITECT_COPY } from '@/utils/edition';
import StudioMeeting from './StudioMeeting';

// Every line here describes what the app does today. Firm details appear on the client link, not on the drawings.
const WHY = [
  ['Settle the brief in the first meeting', 'The plan and cost change while the client decides.'],
  ['Talk about cost before you draw', 'If budget and brief do not match, you know on day one.'],
  ['Draft only what is agreed', 'Compare up to three layouts, then detail the one they choose.'],
  ['Look prepared under your own name', 'Send a client link with your logo, colour and phone number.'],
];
const SCREENS = [
  { id: 'brief', name: 'Brief', text: 'Plot, rooms and finish on one page, with the cost in view.', alt: 'The client brief with the live plan, Vastu score and cost beside it' },
  { id: 'compare', name: 'Compare', text: 'Area, Vastu score, checks and cost for each layout.', alt: 'Two layouts side by side, each with its cost range, Vastu score and checks' },
  { id: 'present', name: 'Present', text: 'The chosen plan and its cost, ready to share.', alt: 'The chosen plan beside its cost range and the share of each part of the work' },
  { id: 'working-plan', name: 'Drawings', text: '25 draft sheets for your review, the BOQ in Excel, and CAD files (DXF and IFC) once we have checked your registration.', alt: 'A dimensioned ground floor working plan with room area schedule and title block' },
];
const QUESTIONS = [
  ['What stays my decision?', 'The layout, the design, the details and the materials, local bylaws and approvals, and what is signed and issued. neevv does the first pass: it fits rooms to the plot, checks sizes against NBC 2016 guidance, scores Vastu and counts quantities.'],
  ['Can I build from these drawings?', 'No. They are preliminary drafts. A licensed architect and engineer must review and complete them before construction.'],
  ['Can I use my own rates?', 'Yes. Change any material or labour rate and the BOQ follows. The starting rates are indicative market prices.'],
  ['Can I start from a plan I already have?', 'Yes. Upload the drawing, correct what was read from it, and carry on from there.'],
];

const WRAP = 'mx-auto max-w-6xl px-5 md:px-10';
const SECTION = 'scroll-mt-14 py-10 md:py-16';
const H2 = 'text-balance text-[27px] font-extrabold leading-tight md:text-[36px]';
const FRAME = 'overflow-hidden rounded-xl border border-studio-line bg-white';

/** One real screen at a time: the laptop view on wide screens, the phone view on phones, so the text stays readable. */
function Screens() {
  const [at, setAt] = useState(0);
  const s = SCREENS[at];
  return (
    <div className="mt-6">
      <div role="group" aria-label="Choose a screen" className="grid grid-cols-4 gap-1 rounded-xl bg-white/70 p-1 md:max-w-xl">
        {SCREENS.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
            className={`min-h-11 rounded-lg text-[15px] font-semibold ${i === at ? 'bg-studio-brand text-white' : 'text-studio-ink hover:bg-white'}`}>{x.name}</button>
        ))}
      </div>
      <p className="mt-3 max-w-[40em]" aria-live="polite">{s.text}</p>
      {s.id === 'working-plan' ? (
        <div className={`${FRAME} mx-auto mt-4 max-w-[780px]`}><img src="/studio/working-plan.webp" width={780} height={528} alt={s.alt} className="block h-auto w-full" /></div>
      ) : (
        <div className={`${FRAME} mx-auto mt-4 max-w-[390px] md:max-w-none`}>
          <picture key={s.id}>
            <source media="(min-width: 768px)" srcSet={`/studio/${s.id}-wide.webp`} width={1920} height={1125} />
            <img src={`/studio/${s.id}.webp`} width={780} height={1688} alt={s.alt} className="block aspect-square w-full object-cover object-bottom md:aspect-auto md:h-auto" />
          </picture>
        </div>
      )}
    </div>
  );
}

/** The neevv studio front page, written for architects and designers: why to use it, how it goes, what they get. */
export default function StudioPage({ onStart }: { onStart: () => void }) {
  return (
    <div className="text-[17px] leading-relaxed text-studio-body [&_h1]:text-studio-ink [&_h2]:text-studio-ink [&_h3]:text-studio-ink">
      <section className="relative overflow-hidden bg-studio-sand">
        {/* phones: the photo sits above the words; wide screens: it fills the right half */}
        <div className="aspect-[5/4] md:absolute md:inset-y-0 md:right-0 md:aspect-auto md:w-[48%]">
          <img src="/studio/hero-meeting.webp" width={1600} height={1397} fetchPriority="high" alt="An architect shows a client a floor plan on a tablet at a studio desk" className="h-full w-full object-cover object-[65%_30%]" />
        </div>
        <div className={`${WRAP} relative pb-11 pt-6 md:flex md:min-h-[560px] md:items-center md:py-14 lg:min-h-[620px]`}>
          <div className="md:max-w-[46%]">
            <h1 className="text-balance text-[35px] font-extrabold leading-[1.12] md:text-[32px] lg:text-[46px]">{ARCHITECT_COPY.headline}</h1>
            <p className="mt-4 max-w-[34em]">{ARCHITECT_COPY.sub}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
              <button data-cta onClick={onStart} className="hidden min-h-12 items-center justify-center gap-2 rounded-lg bg-studio-brand px-6 text-base font-semibold text-white hover:bg-studio-ink md:inline-flex">
                {ARCHITECT_COPY.cta} <ArrowRight className="h-4 w-4" />
              </button>
              <a href="#try" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-studio-brand bg-white px-6 text-base font-semibold text-studio-ink hover:border-studio-ink">Try a client meeting</a>
            </div>
            <p className="mt-4 text-sm">For architects, interior designers and design-build firms. Free during beta.</p>
          </div>
        </div>
      </section>

      <section id="try" className={`${SECTION} bg-studio-cream`}>
        <div className={`${WRAP} grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:items-center lg:gap-14`}>
          <div>
            <h2 className={H2}>The client asks. The plan answers.</h2>
          </div>
          <StudioMeeting onStart={onStart} />
        </div>
      </section>

      <section id="why" className={SECTION}>
        <div className={WRAP}>
          <h2 className={H2}>Why use neevv in your practice</h2>
          <div className="mt-4 grid md:grid-cols-2 md:gap-x-14">
            {WHY.map(([title, text]) => (
              <div key={title} className="border-t border-studio-line py-3"><h3 className="text-[18px] font-bold leading-snug">{title}</h3><p className="mt-0.5 text-base">{text}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className={`${SECTION} bg-studio-sky`}>
        <div className={WRAP}>
          <h2 className={H2}>From brief to drawings, in four screens</h2>
          <Screens />
        </div>
      </section>

      <section id="questions" className={`${SECTION} bg-studio-cream`}>
        <div className={WRAP}>
          <h2 className={H2}>Common questions</h2>
          <div className="mt-5 border-b border-studio-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="border-t border-studio-line">
                <summary className="cursor-pointer py-3 font-bold text-studio-ink">{q}</summary>
                <p className="max-w-[44em] pb-5">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6">Built by a construction professional with 25+ years on sites, in materials and in project supervision.</p>
        </div>
      </section>
    </div>
  );
}
