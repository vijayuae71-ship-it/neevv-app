'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import type { BudgetRange, Facing, Layout, OfficeFloorProgram, OfficeRequirements } from '../types';
import { downloadBOQExcel } from '../utils/boqExcel';
import { estimateOffice, officeFacts, officePlans, type OfficeCost } from '../utils/officeCost';
import { formatCostRange } from '../utils/projectEstimate';
import { cityToday, studioProjectName } from '../utils/projectName';
import { RATE_COVERS } from '../utils/studioPricing';
import { sameLayout } from '../utils/layoutFacts';
import { STATES } from './OfficeRequirementForm';
import { FrameAction, FrameTitle } from './StudioFrame';
import { Choices, FINISH, FloorPlans, LineField, LineSelect, ScreenTitle } from './StudioFields';
import { Block, Facts, Fold, rupeeRange, rupees } from './StudioTables';

const FACINGS: Facing[] = ['North', 'South', 'East', 'West'];
const EXAMPLE: OfficeFloorProgram = {
  floorLabel: 'Ground Floor', workstations: 16, managerCabins: 1, directorCabins: 0, mdCabin: true, conferenceSmall: 1, conferenceLarge: 0,
  boardRoom: false, hasReception: true, hasPantry: true, hasCafeteria: false, hasServerRoom: false, hasBreakRoom: false,
};
const FIRST_FLOOR: OfficeFloorProgram = { ...EXAMPLE, floorLabel: 'First Floor', mdCabin: false, hasReception: false };
const COUNTS: [keyof OfficeFloorProgram & ('managerCabins' | 'directorCabins' | 'conferenceSmall' | 'conferenceLarge'), string, number][] = [
  ['managerCabins', 'Manager cabins', 6], ['directorCabins', 'Director cabins', 3], ['conferenceSmall', 'Small meeting rooms', 4], ['conferenceLarge', 'Large meeting rooms', 2],
];
const ROOMS: [keyof OfficeFloorProgram & ('mdCabin' | 'boardRoom' | 'hasReception' | 'hasPantry' | 'hasCafeteria' | 'hasServerRoom' | 'hasBreakRoom'), string][] = [
  ['mdCabin', 'MD cabin'], ['hasReception', 'Reception'], ['hasPantry', 'Pantry'], ['boardRoom', 'Board room'], ['hasServerRoom', 'Server room'], ['hasBreakRoom', 'Break room'], ['hasCafeteria', 'Cafeteria'],
];
const floorsLine = (l: Layout) => `${l.builtUpAreaSqFt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} sq ft built-up on ${l.floors.length === 1 ? 'one floor' : 'two floors'}`;
/** What the plot has no space for. Never hidden: it was asked for. */
const NoSpace = ({ list }: { list: string[] }) => (list.length ? <p className="font-semibold text-[#7A4A0C]">No space on this plot for: {list.join(list.some((x) => x.includes(':')) ? '. ' : ', ')}.</p> : null);

/** The office brief, with the plan drawn again as the client answers. */
export function StudioOfficeBrief({ initialValues: was, onSubmit }: { initialValues: OfficeRequirements | null; onSubmit: (o: OfficeRequirements) => void }) {
  const [o, setO] = useState<OfficeRequirements>(() => (was ? { ...was, city: cityToday(was.city) } : {
    projectType: 'office', city: 'Bengaluru', state: 'Karnataka', plotWidthFt: 60, plotDepthFt: 90, facing: 'North', budget: 'standard', officeStyle: 'corporate', parkingType: 'Open', employeeCount: 0, floors: [EXAMPLE],
  }));
  const [answered, setAnswered] = useState(!!was);
  const set = (part: Partial<OfficeRequirements>) => { setAnswered(true); setO((x) => ({ ...x, ...part })); };
  const setFloor = (at: number, part: Partial<OfficeFloorProgram>) => set({ floors: o.floors.map((f, i) => (i === at ? { ...f, ...part } : f)) });

  const plotInvalid = !(o.plotWidthFt > 0 && o.plotWidthFt <= 300 && o.plotDepthFt > 0 && o.plotDepthFt <= 300);
  const desksInvalid = o.floors.some((f) => !(f.workstations >= 0 && f.workstations <= 200)), invalid = plotInvalid || desksInvalid;
  const full = useMemo<OfficeRequirements>(() => ({ ...o, employeeCount: o.floors.reduce((s, f) => s + f.workstations + f.managerCabins + f.directorCabins + (f.mdCabin ? 1 : 0), 0) }), [o]);
  // the name does not change the plan, so typing it does not plan again
  const key = useDeferredValue(invalid ? '' : JSON.stringify({ ...full, companyName: undefined }));
  const live = useMemo(() => {
    if (!key) return null;
    try {
      const r = JSON.parse(key) as OfficeRequirements, plans = officePlans(r);
      return plans.length ? { count: plans.length, layout: plans[0], cost: estimateOffice(plans[0], r), facts: officeFacts(plans, r)[0], facing: r.facing } : null;
    } catch (e) { console.error('Office plan failed:', e); return null; }
  }, [key]);
  const name = (o.companyName ?? '').trim();

  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={live?.cost ? formatCostRange(live.cost) : undefined} tag={answered || !live?.cost ? undefined : 'Example'} note={live ? `${live.count} layout${live.count === 1 ? '' : 's'}` : 'No plan yet'}
        label="See the layouts" onClick={() => onSubmit({ ...full, companyName: name || undefined, city: cityToday(o.city) })} disabled={invalid || !live} />
      <FrameTitle name={studioProjectName({ companyName: name, plotWidthFt: o.plotWidthFt, plotDepthFt: o.plotDepthFt }, 'office_design')} />
      <ScreenTitle title="What does this office need?"><p>Ask them, tap the answer, and watch the plan together.</p></ScreenTitle>
      <div className="flex flex-1 flex-col lg:flex-row">
        <form className="flex min-w-0 flex-col gap-7 border-b border-studio-ink px-4 py-6 md:px-7 lg:w-[40%] lg:shrink-0 lg:border-b-0 lg:border-r" onSubmit={(e) => e.preventDefault()}>
          <Choices legend="Floors" value={o.floors.length} onPick={(n) => set({ floors: n === 2 ? [o.floors[0], o.floors[1] ?? FIRST_FLOOR] : [o.floors[0]] })} options={[{ value: 1, label: 'One floor' }, { value: 2, label: 'Two floors' }]} />
          {o.floors.map((f, i) => (
            <fieldset key={f.floorLabel} className="min-w-0">
              <legend className="mb-2 p-0 font-bold">{o.floors.length === 1 ? 'They need' : `On the ${f.floorLabel.toLowerCase()}`}</legend>
              <div className="grid grid-cols-2 gap-x-7 gap-y-4">
                <LineField wide label="Desks in the open office" type="number" inputMode="numeric" min={0} max={200} value={Number.isFinite(f.workstations) ? f.workstations : ''} onChange={(e) => setFloor(i, { workstations: e.target.value === '' ? NaN : Math.round(Number(e.target.value)) })} />
                {COUNTS.map(([k, label, max]) => <LineSelect key={k} label={label} value={String(f[k])} onChange={(e) => setFloor(i, { [k]: Number(e.target.value) })} options={Array.from({ length: max + 1 }, (_, n) => ({ value: String(n), label: n ? String(n) : 'None' }))} />)}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-7">
                {ROOMS.map(([k, label]) => (
                  <label key={k} className="flex min-h-[50px] cursor-pointer items-center gap-3 border-t border-studio-line py-2 font-medium">
                    <input type="checkbox" checked={f[k]} onChange={(e) => setFloor(i, { [k]: e.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--color-studio-brand)]" />{label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {desksInvalid && <p role="alert" className="font-semibold text-[#9E2F22]">Enter the desks, from 0 to 200 on each floor.</p>}
          <Choices legend="With a" value={o.budget} onPick={(budget: BudgetRange) => set({ budget })} options={(Object.keys(FINISH) as BudgetRange[]).map((b) => ({ value: b, label: FINISH[b] }))} />
          <fieldset className="min-w-0">
            <legend className="mb-2 p-0 font-bold">On this plot</legend>
            <div className="grid grid-cols-2 gap-x-7 gap-y-4">
              <LineField label="Width in feet" type="number" inputMode="numeric" value={o.plotWidthFt || ''} onChange={(e) => set({ plotWidthFt: Number(e.target.value) })} />
              <LineField label="Depth in feet" type="number" inputMode="numeric" value={o.plotDepthFt || ''} onChange={(e) => set({ plotDepthFt: Number(e.target.value) })} />
              <LineSelect label="The road is on the" value={o.facing} onChange={(e) => set({ facing: e.target.value as Facing })} options={FACINGS.map((f) => ({ value: f, label: f }))} />
              <LineField label="City" value={o.city} onChange={(e) => set({ city: e.target.value })} onBlur={() => setO((x) => ({ ...x, city: cityToday(x.city) }))} />
              <LineSelect wide label="State" value={o.state} onChange={(e) => set({ state: e.target.value })} options={STATES.map((v) => ({ value: v, label: v }))} />
              <LineField wide label="Company name" value={o.companyName ?? ''} maxLength={60} placeholder="Name of the company" onChange={(e) => setO((x) => ({ ...x, companyName: e.target.value }))} />
            </div>
            {plotInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">Enter the plot width and depth, up to 300 ft each.</p>}
          </fieldset>
        </form>
        <section aria-label="Live plan" className="min-w-0 flex-1 px-4 py-6 md:px-7 lg:sticky lg:top-0 lg:self-start">
          {live ? (<>
            <FloorPlans layout={live.layout} facing={live.facing} />
            <div className="mt-5 space-y-2 border-t border-studio-line pt-4" aria-live="polite"><p>{floorsLine(live.layout)}. {live.facts.why}</p><NoSpace list={live.facts.notFitted} /></div>
          </>) : (<>
            <h2 className="text-xl font-bold">No plan for this brief yet</h2>
            <p className="mt-1 text-studio-body">{invalid ? 'Check the plot size and the desks.' : 'The plot is too small for an office. Try a larger plot.'}</p>
          </>)}
        </section>
      </div>
    </div>
  );
}

/** The office plans side by side. */
export function StudioOfficeLayouts({ layouts, chosen, office: o, cost, onChoose, onNext }: { layouts: Layout[]; chosen: Layout | null; office: OfficeRequirements; /** of the chosen plan, with its rooms */ cost?: number; onChoose: (l: Layout) => void; onNext: () => void }) {
  const costs = useMemo(() => layouts.map((l) => estimateOffice(l, o)), [layouts, o]), facts = useMemo(() => officeFacts(layouts, o), [layouts, o]);
  const at = chosen ? layouts.findIndex((l) => sameLayout(l, chosen)) : -1, one = layouts.length === 1, asked = o.floors.reduce((s, f) => s + f.workstations, 0);
  const costOf = (i: number) => (i === at && cost ? cost : costs[i]);
  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={at >= 0 && costOf(at) ? formatCostRange(costOf(at)!) : undefined} note={at >= 0 ? facts[at].title : `${layouts.length} layout${one ? '' : 's'}`} label={at >= 0 ? 'See the drawings' : 'Choose a layout'} onClick={onNext} disabled={at < 0} goesNext />
      <ScreenTitle title={one ? 'Does this work for the team?' : 'Which one works for the team?'}>{one ? 'The drawings, interiors and BOQ follow this layout.' : 'The drawings, interiors and BOQ follow the one you choose.'}</ScreenTitle>
      <div className={`grid flex-1 gap-px bg-studio-ink ${one ? '' : layouts.length === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-2 min-[1500px]:grid-cols-3'}`}>
        {layouts.map((l, i) => {
          const on = i === at, f = facts[i], c = costOf(i), people = (l.plannerChecks ?? []).filter((x) => /NBC/.test(x.item));
          const rows: [string, string, boolean?][] = [...(c ? [['Whole office', formatCostRange(c), true] as [string, string, boolean]] : []), ['Built-up area', `${l.builtUpAreaSqFt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} sq ft`], ['Desks', `${f.why.match(/^\d+/)?.[0] ?? 0} of ${asked}`]];
          return (
            <article key={l.id} aria-label={`Layout ${f.letter}`} className="flex min-w-0 flex-col gap-[18px] bg-sand px-4 py-6 md:px-7" style={{ boxShadow: on ? 'inset 0 4px 0 var(--color-studio-brand)' : undefined }}>
              <div><h2 className="text-2xl font-bold leading-tight">{f.letter}. {f.title}</h2><p className="mt-1.5 text-studio-body">{f.why}</p></div>
              <div className={one ? 'max-w-[640px]' : ''}><FloorPlans layout={l} facing={o.facing} compact={!one} /></div>
              <dl className="tabular-nums">
                {rows.map(([k, v, big]) => <div key={k} className="flex items-baseline justify-between gap-3.5 border-t border-studio-line py-2"><dt>{k}</dt><dd className={`text-right ${big ? 'whitespace-nowrap text-[21px] font-extrabold tracking-[-0.02em]' : 'font-bold'}`}>{v}</dd></div>)}
              </dl>
              <NoSpace list={f.notFitted} />
              {people.length > 0 && <p className="text-[15px] text-studio-body">The team you asked for needs more floor area than this plot gives. We plan 9.3 m² for each person.</p>}
              <button type="button" aria-pressed={on} aria-label={on ? `Layout ${f.letter} is chosen` : `Choose layout ${f.letter}`} onClick={() => { if (!on) onChoose(l); }}
                className={`mt-auto min-h-[50px] w-full border-[1.5px] border-studio-brand font-semibold ${on ? 'bg-studio-brand text-white' : 'bg-white hover:text-studio-brand'}`}>{on ? 'They chose this one' : 'Choose this one'}</button>
            </article>
          );
        })}
      </div>
      <p className="border-t border-studio-ink px-4 py-3.5 text-[15px] text-studio-body md:px-7">These plans are drafts. They do not replace your own review.</p>
    </div>
  );
}

/** The cost tab of an office: the building, the rooms and the services, each job once. */
export function OfficeCostPart({ office: c, areaSqFt, notPriced }: { office: OfficeCost; areaSqFt: number; notPriced: string[] }) {
  const shell = c.building.lineItems.reduce((s, l) => s + l.amount, 0), reserve = c.parts.find((p) => p.id === 'reserve')?.sum ?? 0;
  const work = c.parts.filter((p) => p.id !== 'reserve'), unexpected = c.building.totalCost - shell + reserve;
  const roomNote = c.chosen ? 'From your choices in Interiors, with the standard work around them' : 'A standard estimate until you choose the rooms in Interiors';
  const reasons = [...new Set(c.leftOut.map((l) => `${l.from}|${l.why}`))].map((key) => { const [from, why] = key.split('|'), list = c.leftOut.filter((l) => l.from === from && l.why === why); return { from, why, list, sum: list.reduce((s, l) => s + l.amount, 0) }; });
  return (<>
    <Block title="Where the money goes" note="One cost for the whole office. Each job is counted once.">
      <Facts rows={[
        { label: 'Building', value: rupees(shell), share: shell / c.total },
        ...work.map((p) => ({ label: p.name, value: rupees(p.sum), share: p.sum / c.total, note: p.id === 'rooms' ? roomNote : undefined })),
        { label: 'For the unexpected', value: rupees(unexpected), share: unexpected / c.total, note: `${c.reservePct}% on the building and 5% on the fit-out` },
        { label: 'Whole office', value: rupees(c.total), note: `${formatCostRange(c.total)} as a range`, strong: true },
      ]} />
    </Block>
    <Block title="Cost per sq ft">
      <Facts rows={[
        { label: 'Whole office', value: rupeeRange(c.total / areaSqFt) },
        { label: 'Building', value: rupeeRange(c.building.totalCost / areaSqFt), note: `${formatCostRange(c.building.totalCost)} in all` },
        { label: 'Fit-out and interiors', value: rupeeRange(c.fitoutPerSqFt), note: `${formatCostRange(c.fitout)} in all` },
      ]} />
    </Block>
    <Block title="Not in the total">
      <Facts rows={[
        ...(notPriced.length ? [{ label: 'Asked for, but not on this plan', value: 'Not priced', note: `${notPriced.join(', ')}.` }] : []),
        { label: "Architect's fee, if 5%", value: rupees(c.total * 0.05) },
        { label: 'GST', value: 'Extra' },
      ]} />
    </Block>
    <Fold title="Left out, so nothing is counted twice" note="Check this list if you price the work your own way.">
      {reasons.map((r) => (
        <div key={r.from + r.why} className="mb-5">
          <h3 className="flex justify-between gap-5 border-t border-studio-ink pt-2.5 font-bold"><span>{r.from}: {r.why.charAt(0).toLowerCase() + r.why.slice(1)}</span><span className="tabular-nums">{rupees(r.sum)}</span></h3>
          <Facts rows={r.list.map((l) => ({ label: l.name, value: rupees(l.amount) }))} />
        </div>
      ))}
    </Fold>
  </>);
}

/** Every line of the office cost in one workbook. Its total is the total on screen. */
export function downloadOfficeBOQ(c: OfficeCost, priceYear?: number) {
  const lines = [
    ...c.building.lineItems.map((l) => ({ category: 'Building', area: undefined as string | undefined, description: l.description, quantity: l.quantity, unit: l.unit as string, rate: l.rate, amount: l.amount, remark: l.remark })),
    ...c.parts.filter((p) => p.id !== 'reserve').flatMap((p) => p.items.map((i) => ({ category: p.name, area: undefined as string | undefined, description: i.name, quantity: i.quantity, unit: i.unit, rate: i.rate, amount: i.amount, remark: i.note }))),
  ];
  const reserve = c.total - lines.reduce((s, l) => s + l.amount, 0);
  if (reserve > 0) lines.push({ category: 'Contingency', area: undefined, description: `For the unexpected: ${c.reservePct}% on the building and 5% on the fit-out`, quantity: 1, unit: 'LS', rate: reserve, amount: reserve, remark: undefined });
  return downloadBOQExcel(lines.map((l, i) => ({ ...l, sno: i + 1 })), 'neevv-office-boq.xlsx', 'Office BOQ', undefined, priceYear ? `Building prices for ${priceYear}. ${RATE_COVERS}` : undefined);
}
