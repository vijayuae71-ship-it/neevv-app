'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectRequirements } from '@/types';
import { ARCHITECT_COPY } from '@/utils/edition';
import { CONTACT } from '@/utils/brand';
import { DEFAULT_PRICING } from '@/utils/studioPricing';
import { estimateLayoutBOQ, formatCostRange } from '@/utils/projectEstimate';
import { inWords, layoutFacts } from '@/utils/layoutFacts';
import { meetingTurns, plotLine } from '@/utils/meetingDemo';
import { sheetIndex } from '@/utils/drawingEngine';
import { PlanSketch } from './PlanSketch';
import { FINISH } from './StudioFields';
import { Signature } from './SignoffForm';
import { CAD_RULE } from '@/utils/studioWords';
import { SHOWCASE_3DRENDER, SHOWCASE_INTERIOR_3D } from '@/utils/showcaseImages';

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

/** Four of the draft sheets, saved from the app for layout A of this house: the drawing, and the full sheet it opens. */
const SHEETS = [['Working plan', 'working-plan'], ['Front elevation', 'front-elevation'], ['Beams and slabs', 'beams-slabs'], ['Electrical', 'electrical']];
/** Pen strokes for the sample signature. */
const SAMPLE_SIGN = 'M70 170C95 70 130 50 128 105C126 160 88 200 100 150C112 108 150 100 156 130C160 156 172 160 190 128C200 108 214 112 212 138C210 164 232 160 250 126C262 104 276 114 270 140C266 164 292 158 312 124C330 96 338 60 326 58C312 58 306 150 322 158C344 166 372 120 392 122C410 126 396 160 420 154C446 146 478 128 520 118M92 206C210 190 360 184 500 178';

/** One numbered step of the sample house, a card in the row. */
const Step = ({ n, title, line, className = '', children }: { n: number; title: string; line?: React.ReactNode; className?: string; children?: React.ReactNode }) => (
  <li className={`w-[86%] shrink-0 snap-start border-r border-studio-ink px-5 pb-7 pt-5 md:w-[430px] md:px-7 md:pt-6 ${className}`}>
    <h3 className={H3}><span className="mr-2.5 text-studio-brand tabular-nums">{n}</span>{title}</h3>
    {line && <p className="mt-1 text-studio-body">{line}</p>}
    <div className="mt-4">{children}</div>
  </li>
);

/** The steps side by side: swipe, or tap a number to go to that step. */
function Flow({ names, children }: { names: string[]; children: React.ReactNode }) {
  const row = useRef<HTMLOListElement>(null), tapped = useRef(0);
  const [at, setAt] = useState(0);
  const go = (i: number) => {
    const el = row.current, card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    tapped.current = Date.now(); setAt(i);
    el.scrollTo({ left: card.offsetLeft, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const moved = () => {
    const el = row.current;
    if (!el || Date.now() - tapped.current < 900) return;
    const cards = [...el.children] as HTMLElement[], end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setAt(end ? cards.length - 1 : cards.reduce((b, c, i) => (Math.abs(c.offsetLeft - el.scrollLeft) < Math.abs(cards[b].offsetLeft - el.scrollLeft) ? i : b), 0));
  };
  const move = 'min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand disabled:text-studio-body disabled:no-underline';
  return (<>
    <div className={`${PAD} flex items-center justify-between gap-6 border-t border-studio-ink py-1.5`}>
      <div role="group" aria-label="Steps" className="flex flex-1 justify-between md:flex-none md:gap-3">
        {names.map((name, i) => (
          <button key={name} type="button" aria-label={`Step ${i + 1}, ${name}`} aria-current={i === at ? 'step' : undefined} onClick={() => go(i)}
            className={`min-h-11 min-w-9 text-lg md:min-w-11 tabular-nums ${i === at ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand'}`}><span className={i === at ? 'studio-picked' : ''}>{i + 1}</span></button>
        ))}
      </div>
      <div className="hidden gap-7 md:flex">
        <button type="button" className={move} disabled={at === 0} onClick={() => go(at - 1)}>Previous step</button>
        <button type="button" className={move} disabled={at === names.length - 1} onClick={() => go(at + 1)}>Next step</button>
      </div>
    </div>
    <ol ref={row} onScroll={moved} tabIndex={0} aria-label="The house, step by step" className="relative flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain border-t border-studio-ink">{children}</ol>
  </>);
}

/** The build film. It loads and plays only while it is on screen, and waits for a tap when less motion is asked for. */
function BuildFilm() {
  const film = useRef<HTMLVideoElement>(null);
  const [poster, setPoster] = useState<string>(); // far down the page, so it waits for the first screen
  useEffect(() => setPoster('/hero-poster.webp'), []);
  useEffect(() => {
    const v = film.current;
    if (!v || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let auto = false; // a film the visitor paused stays paused
    const see = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !auto) { auto = true; void v.play().catch(() => { auto = false; }); }
      else if (!e.isIntersecting && auto && !v.paused) { v.pause(); auto = false; }
    }, { threshold: 0.4 });
    see.observe(v);
    return () => see.disconnect();
  }, []);
  return (
    <figure className="min-w-0">
      <video ref={film} src="/landing/final-timelapse.mp4" poster={poster} muted loop playsInline controls preload="none" aria-label="A house being built, from the foundation to a furnished living room" className="block aspect-video w-full bg-studio-ink object-cover" />
      <figcaption className="mt-2 text-[15px] text-studio-body">An AI film of another house being built.</figcaption>
    </figure>
  );
}

/** A bright AI picture for the look, and under it what the app made for layout A. */
const LookAndReal = ({ look, lookAlt, real, realAlt, children }: { look: string; lookAlt: string; real: string; realAlt: string; children: React.ReactNode }) => (<>
  {/* eslint-disable-next-line @next/next/no-img-element */}
  <img src={look} width={560} height={420} loading="lazy" alt={lookAlt} className="block aspect-[8/5] w-full object-cover md:aspect-[4/3]" />
  <div className="mt-3 flex items-center gap-4">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={real} width={1000} height={750} loading="lazy" alt={realAlt} className="block aspect-[4/3] w-[38%] shrink-0 bg-white object-cover" />
    <p className="text-[15px] text-studio-body">{children}</p>
  </div>
</>);

/** The first house of the meeting, through every step of the app. */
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
  const top = [...a.lineItems].sort((x, y) => y.amount - x.amount).slice(0, 5);
  const brief = [['Plot', `${req.plotWidthFt} × ${req.plotDepthFt} ft`], ['Road side', req.facing], ['Bedrooms', String(req.bedroomsTotal)], ['Finish', FINISH[req.budget].replace(/ finish$/, '')]];
  return (
    <section id="house" className="scroll-mt-16 border-b border-studio-ink">
      <div className={`${PAD} flex flex-wrap items-end justify-between gap-x-12 gap-y-3.5 pb-8 pt-12 md:pt-16`}>
        <h2 className={H2}>One house, start to finish</h2>
        <p className="mb-1.5 max-w-[40ch] text-studio-body">The sample house above, from the client’s first words to the building site. Swipe to follow it.</p>
      </div>
      <Flow names={['Brief', 'Layouts', 'Client signs', '3D', 'Interiors', 'Draft sheets', 'BOQ', 'Site']}>
        <Step n={1} title="Take the brief" line="What your client says is enough to start.">
          <p className="mb-5 text-[25px] font-medium leading-[1.35]">“{first.says}”</p>
          <dl>{brief.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-t border-studio-line py-[9px]"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        </Step>
        <Step n={2} title={ways.length === 1 ? 'See the layout' : 'Compare the layouts'} line="Every plan comes with its cost and Vastu score." className="md:w-[760px]">
          <div className="flex flex-wrap gap-x-11 gap-y-6">
            {ways.map(({ layout: l, boq, fact }) => (
              <div key={fact.letter} className="min-w-0 flex-[1_1_270px]">
                <div className="flex gap-3.5">{l.floors.map((f) => <div key={f.floor} className="min-w-0 flex-1"><PlanSketch layout={l} facing={req.facing} floorIndex={f.floor} compact bare /></div>)}</div>
                <p className="mt-3"><b>{fact.letter}. {fact.title}.</b><br />{boq && `${formatCostRange(boq.totalCost)}, `}Vastu {l.vastuScore}%</p>
              </div>
            ))}
          </div>
        </Step>
        <Step n={3} title="Your client signs" line="Send layout A as a link. Your client asks for a change, or signs with a finger.">
          <div className="border border-studio-line bg-white px-4 py-3 md:px-5 md:py-4">
            <p className="font-bold">Version 1 is signed</p>
            <Signature path={SAMPLE_SIGN} className="my-1 block w-full max-w-[220px]" />
            <p className="text-[15px] text-studio-body">Sample signature</p>
          </div>
        </Step>
        <Step n={4} title="Show it in 3D" line="Turn the model, walk inside, or make an AI picture.">
          <LookAndReal look={SHOWCASE_3DRENDER} lookAlt="AI picture of a two-storey house at dusk, with a lit porch and a glass balcony" real="/studio/model-3d.webp" realAlt="3D model of layout A from the road side, with the gate, the porch and the first floor balcony">
            The 3D model of layout A. The big one is an AI picture of another house, for the look.
          </LookAndReal>
        </Step>
        <Step n={5} title="Set the interiors" line="Pick a style. Every room gets drawings and a cost.">
          <LookAndReal look={SHOWCASE_INTERIOR_3D} lookAlt="AI picture of a warm living and dining room with wood finishes" real="/studio/kitchen.webp" realAlt="Furniture layout of the kitchen in layout A, with sizes in mm">
            The kitchen drawing of layout A. The big one is an AI picture of another home.
          </LookAndReal>
        </Step>
        <Step n={6} title={`Get ${sheetIndex(layout.floors.length).length} draft sheets`} className="md:w-[760px]" line="PDF and DXF, all from the layout your client chose. Tap a sheet to open it.">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-4">
            {SHEETS.map(([name, file]) => (
              <li key={file}><a href={`/studio/${file}.webp`} target="_blank" rel="noopener" className="block font-semibold underline underline-offset-4 hover:text-studio-brand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/studio/${file}-small.webp`} width={640} height={608} loading="lazy" alt="" className="mb-2 block aspect-[4/3] w-full bg-white object-contain" />{name}</a></li>
            ))}
          </ul>
          <p className="mt-5 text-[15px] text-studio-body">Preliminary. An architect and engineer must review and complete them before anyone builds.</p>
        </Step>
        <Step n={7} title="Hand over the BOQ" line={`${a.lineItems.length} items in Excel. Change any rate to your own.`}>
          <p className="mb-3 whitespace-nowrap text-[30px] font-extrabold leading-[1.15] tracking-[-0.03em]">{formatCostRange(a.totalCost)}</p>
          <p className="border-t border-studio-line py-[9px] text-[15px] text-studio-body">The largest items</p>
          <dl className="tabular-nums">{top.map((l) => <div key={l.sno} className="flex justify-between gap-3 border-t border-studio-line py-[9px]"><dt className="min-w-0">{l.description}</dt><dd className="shrink-0 font-bold">₹{Math.round(l.amount).toLocaleString('en-IN')}</dd></div>)}</dl>
        </Step>
        <Step n={8} title="Then it gets built" line="Your team takes the reviewed drawings to site." className="md:w-[700px]">
          <BuildFilm />
        </Step>
      </Flow>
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
                  <img src="/studio/hero-meeting.webp" srcSet="/studio/hero-meeting-760.webp 760w, /studio/hero-meeting-1140.webp 1140w, /studio/hero-meeting.webp 1600w" sizes="(min-width: 760px) 45vw, 1px" width={1600} height={1397} fetchPriority="high" alt="An architect shows a client a floor plan on a tablet at a studio desk" className="absolute inset-0 h-full w-full object-cover object-[60%_30%]" />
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
