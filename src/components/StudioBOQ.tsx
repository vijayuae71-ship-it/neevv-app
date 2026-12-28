'use client';

import React, { useMemo, useState } from 'react';
import type { BOQ, BOQLineItem, Layout } from '../types';
import { buildingMaterialList } from '../utils/materialList';
import { downloadBuildingBOQ } from '../utils/boqExcel';
import { formatCostRange } from '../utils/projectEstimate';
import { RATE_COVERS } from '../utils/studioPricing';
import MaterialListTable from './MaterialListTable';
import { FrameAction } from './StudioFrame';
import { ScreenTitle, Tabs } from './StudioFields';
import { downloadOfficeBOQ, OfficeCostPart } from './StudioOffice';
import type { OfficeCost } from '../utils/officeCost';
import { Block, CostItems, Facts, Fold, rupeeRange, rupees } from './StudioTables';

type Pricing = { cityLabel: string; specLabel: string; contingencyPct: number; buildingCost: number; siteAndServicesCost: number; buildingCostPerSqFt: number; priceYear?: number };
type Part = 'cost' | 'items' | 'materials' | 'quantities' | 'openings' | 'basis';
const PARTS: { value: Part; label: string }[] = [
  { value: 'cost', label: 'Cost' }, { value: 'items', label: 'All items' }, { value: 'materials', label: 'Materials to buy' },
  { value: 'quantities', label: 'Quantities' }, { value: 'openings', label: 'Doors and windows' }, { value: 'basis', label: 'What it assumes' },
];
const GROUPS: [BOQLineItem['category'], string][] = [['structural', 'Structure'], ['masonry', 'Masonry and plaster'], ['finishing', 'Finishes'], ['doors_windows', 'Doors and windows'], ['mep', 'Plumbing and electrical'], ['misc', 'Other works']];
const num = (v: number | string, digits = 1) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits });

/** BOQ and cost in neevv studio. Every figure is the engine's; this screen only lays it out. */
export default function StudioBOQ({ boq, layout, steelByDia, office, notPriced = [] }: { boq: BOQ; layout: Layout; steelByDia?: { diaMm: number; totalWeightKg: number }[]; /** an office: one cost for the building and the fit-out */ office?: OfficeCost; notPriced?: string[] }) {
  const [part, setPart] = useState<Part>('cost');
  const materials = useMemo(() => buildingMaterialList(office?.building ?? boq, steelByDia), [boq, office, steelByDia]);
  const pricing = (boq as BOQ & { pricing?: Pricing }).pricing;
  const groups = GROUPS.map(([id, name]) => { const items = (office?.building ?? boq).lineItems.filter((l) => l.category === id); return { id, name: office ? `Building: ${name.toLowerCase()}` : name, items, sum: items.reduce((s, l) => s + l.amount, 0) }; }).filter((g) => g.items.length);
  const unexpected = boq.totalCost - groups.reduce((s, g) => s + g.sum, 0);
  const floors = `${boq.numFloors} ${boq.numFloors === 1 ? 'floor' : 'floors'}`;
  const openings = (list: BOQ['doorSchedule'] | BOQ['windowSchedule']) => (
    <ul className="max-w-[760px]">
      {list.map((d) => (
        <li key={d.mark} className="grid grid-cols-[62px_1fr_auto] gap-x-3 border-t border-studio-line py-2.5">
          <b>{d.mark}</b><span className="min-w-0">{d.location}<span className="block text-[15px] text-studio-body">{d.type}, {d.material}</span></span>
          <span className="text-right tabular-nums">{d.widthMM} × {d.heightMM}{d.qty > 1 && <span className="block text-[15px] text-studio-body">{d.qty} of these</span>}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="pb-10 text-[17px] leading-normal">
      <FrameAction cost={formatCostRange(office?.total ?? boq.totalCost)} note={pricing?.priceYear ? `At ${pricing.priceYear} prices` : undefined} label="Download Excel" onClick={() => (office ? downloadOfficeBOQ(office, pricing?.priceYear) : downloadBuildingBOQ(boq))} />
      <ScreenTitle title="BOQ and cost">{boq.totalBuiltUpAreaSqFt.toLocaleString('en-IN', office ? { maximumFractionDigits: 0 } : undefined)} sq ft on {floors}{pricing?.priceYear ? `, at ${pricing.priceYear} prices in ${pricing.cityLabel}` : ''}. {RATE_COVERS}</ScreenTitle>
      <div className="border-b border-studio-ink px-4 py-2 md:px-7"><Tabs label="Parts of the BOQ" options={PARTS} value={part} onPick={setPart} /></div>

      {part === 'cost' && office && <OfficeCostPart office={office} areaSqFt={boq.totalBuiltUpAreaSqFt} notPriced={notPriced} />}
      {part === 'cost' && !office && (<>
        <Block title="Where the money goes" note="The total is an estimate, so it is shown 10% either side.">
          <Facts rows={[
            ...groups.map((g) => ({ label: g.name, value: rupees(g.sum), share: g.sum / boq.totalCost })),
            ...(unexpected >= 1 ? [{ label: `For the unexpected${pricing ? `, ${pricing.contingencyPct}%` : ''}`, value: rupees(unexpected), share: unexpected / boq.totalCost }] : []),
            { label: 'Total', value: rupees(boq.totalCost), note: `${formatCostRange(boq.totalCost)} as a range`, strong: true },
          ]} />
        </Block>
        <Block title="Cost per sq ft">
          <Facts rows={[
            { label: 'Whole project', value: rupeeRange(boq.costPerSqFt) },
            ...(pricing ? [
              { label: 'The building alone', value: rupeeRange(pricing.buildingCostPerSqFt), note: `${formatCostRange(pricing.buildingCost)} in all, ${pricing.specLabel.toLowerCase()}` },
              { label: 'Site works and services', value: formatCostRange(pricing.siteAndServicesCost) }] : []),
          ]} />
        </Block>
        <Block title="Not in the total">
          <Facts rows={[
            { label: "Architect's fee, if 5%", value: rupees(boq.totalCost * 0.05) },
            ...(boq.numFloors >= 3 ? [{ label: 'Lift', value: rupees(350000) }] : []),
            { label: 'Furniture, modular kitchen, air conditioning and interiors', value: 'Extra' },
            { label: 'GST', value: 'Extra' },
          ]} />
        </Block>
      </>)}

      {part === 'items' && (<>
        {groups.map((g, i) => (
          <Fold key={g.id} open={i === 0} title={g.name} note={`${g.items.length} items`} sum={rupees(g.sum)}>
            <CostItems items={g.items.map((l) => ({ name: l.description, quantity: l.quantity, unit: l.unit, rate: l.rate, amount: l.amount, note: l.remark || undefined }))} />
          </Fold>
        ))}
        {office?.parts.map((p) => <Fold key={p.id} title={p.name} note={`${p.items.length} item${p.items.length === 1 ? '' : 's'}`} sum={rupees(p.sum)}><CostItems items={p.items} /></Fold>)}
        {!office && <p className="px-4 py-5 text-[15px] text-studio-body md:px-7">To use your own rates, change them on Rates.</p>}
      </>)}

      {part === 'materials' && <MaterialListTable lines={materials} title={office ? 'Materials for the building' : 'Materials to buy'} compareTotal={(office?.building ?? boq).totalCost} compareLabel={office ? 'Building cost' : 'BOQ total'} fileName={`neevv-materials-${layout.plotWidthM ? Math.round(layout.plotWidthM * 3.281) : 'plan'}`} />}

      {part === 'quantities' && (<>
        <Block title="Main quantities">
          <Facts rows={[
            { label: 'Built-up area', value: `${num(boq.totalBuiltUpAreaSqFt)} sq ft`, note: `${num(boq.totalBuiltUpAreaSqM, 2)} m² on ${floors}` },
            { label: 'Concrete', value: `${num(boq.concreteVolumeM3)} m³`, note: `${boq.concreteGrade ?? 'M25'}, about ${Math.ceil(boq.concreteVolumeM3 / 6)} truck loads of 6 m³` },
            { label: 'Steel', value: `${num(boq.steelWeightMT, 2)} tonnes`, note: `${boq.steelGrade ?? 'Fe500D'}, ${boq.steelKgPerSqFt ?? 4.5} kg per sq ft` },
            { label: 'Brickwork', value: `${num(boq.brickCount / 480)} m³` },
            { label: 'Cement', value: `${num(boq.cementBags)} bags` },
            { label: 'Sand', value: `${num(boq.sandCuM)} m³` },
            { label: 'Aggregate, 20 mm', value: `${num(boq.aggregateCuM)} m³` },
            { label: 'Plaster', value: `${num(boq.plasteringAreaSqM)} m²` },
            { label: 'Paint', value: `${num(boq.paintAreaSqM)} m²` },
            { label: 'Flooring', value: `${num(boq.flooringAreaSqM)} m²` },
            { label: 'Waterproofing', value: `${num(boq.waterproofingAreaSqM)} m²` },
            { label: 'Plumbing points', value: boq.plumbingPoints },
            { label: 'Electrical points', value: boq.electricalPoints },
          ]} />
        </Block>
        <Block title="Where the concrete goes">
          <Facts rows={Object.entries(boq.concreteBreakdown).map(([k, v]) => ({ label: k.charAt(0).toUpperCase() + k.slice(1), value: `${num(v as number, 2)} m³`, share: (v as number) / boq.concreteVolumeM3 }))} />
        </Block>
      </>)}

      {part === 'openings' && (<>
        <Block title={`${boq.doorSchedule.reduce((s, d) => s + d.qty, 0)} doors`} note="Sizes are width by height, in mm.">{openings(boq.doorSchedule)}</Block>
        <Block title={`${boq.windowSchedule.reduce((s, w) => s + w.qty, 0)} windows`} note="Windows start 900 mm above the floor and toilet ventilators 2,100 mm. UPVC windows have 5 mm toughened glass.">{openings(boq.windowSchedule)}</Block>
      </>)}

      {part === 'basis' && (
        <Block title="What it assumes" note="A structural engineer must design and sign the structure before construction.">
          <Facts rows={[
            { label: 'Columns', value: boq.columnSizeMm ?? '230 × 300 mm' },
            { label: 'Slabs', value: `${(boq.slabThicknessesMm ?? [150]).join(', ')} mm`, note: `${boq.concreteGrade ?? 'M25'} concrete, ${boq.steelGrade ?? 'Fe500D'} steel` },
            { label: 'Walls', value: '230 and 115 mm', note: '230 mm outside, 115 mm inside' },
            { label: 'Floor to floor', value: '3.0 m' },
            { label: 'Foundation', value: boq.foundationBasis?.type ?? 'Isolated footings', note: `Soil taken as ${boq.foundationBasis?.sbcKnm2 ?? 150} kN/m² (${boq.foundationBasis?.sbcSource ?? 'city default, assumed'}). Test it on site.` },
            { label: 'Rates', value: pricing?.priceYear ? `${pricing.priceYear} prices` : 'Market prices', note: pricing ? `${pricing.cityLabel}, ${pricing.specLabel.toLowerCase()}` : undefined },
          ]} />
        </Block>
      )}
    </div>
  );
}
