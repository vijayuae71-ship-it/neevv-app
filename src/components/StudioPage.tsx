'use client';

import React, { useState } from 'react';
import { ArrowRight, Check, IndianRupee, MessagesSquare, PencilRuler, Send } from 'lucide-react';
import { ARCHITECT_COPY } from '@/utils/edition';
import StudioMeeting from './StudioMeeting';

// Every line here describes what the app does today. Firm details appear on the client link, not on the drawings.
const WHY = [
  { Icon: MessagesSquare, title: 'Settle the brief', text: 'The plan changes as the client talks' },
  { Icon: IndianRupee, title: 'Agree the budget', text: 'A cost range on every layout' },
  { Icon: PencilRuler, title: 'Draft what is agreed', text: 'Detail only the layout they choose' },
  { Icon: Send, title: 'Look prepared', text: 'A client link with your own logo' },
];
const MAKES = ['Layouts', '3D', 'Itemised BOQ'];
const SCREENS = [
  { id: 'brief', name: 'Brief', text: 'One page, with the cost in view.', alt: 'The client brief with the live plan, Vastu score and cost beside it' },
  { id: 'compare', name: 'Compare', text: 'Area, Vastu, checks and cost.', alt: 'Two layouts side by side, each with its cost range, Vastu score and checks' },
  { id: 'present', name: 'Present', text: 'Plan and cost, ready to share.', alt: 'The chosen plan beside its cost range and the share of each part of the work' },
  { id: 'working-plan', name: 'Drawings', text: '25 draft sheets and the BOQ in Excel. CAD files after a registration check.', alt: 'A dimensioned ground floor working plan with room area schedule and title block' },
];
const QUESTIONS: [string, string[]][] = [
  ['What stays my decision?', ['The layout, design, details and materials', 'Local bylaws and approvals', 'What is signed and issued']],
  ['Can I build from these drawings?', ['No, they are preliminary drafts', 'A licensed architect and engineer must review and complete them']],
  ['Can I use my own rates?', ['Yes, change any material or labour rate', 'Starting rates are indicative market prices']],
  ['Can I start from a plan I already have?', ['Yes, upload the drawing', 'Correct what was read from it and carry on']],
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
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-semibold text-studio-ink">
              {MAKES.map((x) => <li key={x} className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="h-4 w-4 text-studio-brass" />{x}</li>)}
            </ul>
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
          <ul className="mt-5 grid gap-5 md:mt-8 md:grid-cols-4 md:gap-8">
            {WHY.map(({ Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4 md:flex-col md:gap-3">
                <Icon aria-hidden="true" strokeWidth={1.75} className="mt-0.5 h-7 w-7 shrink-0 text-studio-brass" />
                <div><h3 className="text-lg font-bold leading-snug">{title}</h3><p className="text-base leading-snug">{text}</p></div>
              </li>
            ))}
          </ul>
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
                <ul className="list-disc space-y-1 pb-4 pl-9 text-base">{a.map((x) => <li key={x}>{x}</li>)}</ul>
              </details>
            ))}
          </div>
          <p className="mt-6">Built by a construction professional with 25+ years’ experience.</p>
        </div>
      </section>
    </div>
  );
}
