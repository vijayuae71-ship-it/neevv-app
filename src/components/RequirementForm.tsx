'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { supportedBedrooms, MAX_BEDROOMS } from '../utils/layoutGenerator';
import { ProjectRequirements, FloorProgram, Facing, ParkingType, BudgetRange, ArchitecturalStyle } from '../types';
import { keepPricing } from '../utils/studioPricing';
import StudioLivePlan, { useLivePlan } from './StudioLivePlan';
import { MapPin, Ruler, Home, Compass, Car, Star, IndianRupee, Palette, ArrowLeft, ArrowRight } from 'lucide-react';
import { BUILDING_TYPES, COUNTRIES, DESIGN_STYLES, REGIONS, type BuildingType, type DesignStyleId, type Region } from '../utils/designStyles';
import { useEdition } from '@/hooks/useEdition';
import { cityToday, studioProjectName } from '@/utils/projectName';
import { wordingFor } from '@/utils/wording';
import { formatCostRange } from '@/utils/projectEstimate';
import { FrameAction, FrameTitle } from './StudioFrame';
import { Choices, FINISH, LineField, LineSelect, ScreenTitle } from './StudioFields';

interface Props {
  onSubmit: (req: ProjectRequirements) => void;
  initialValues?: ProjectRequirements | null;
  /** neevv studio: answers a new brief starts from, tapped on the front page */
  starter?: ProjectRequirements | null;
}

const STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan',
  'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const FACINGS: Facing[] = ['North', 'South', 'East', 'West'];
const PARKING_TYPES: ParkingType[] = ['None', 'Open', 'Stilt'];

const BUDGET_OPTIONS: { value: BudgetRange; label: string; desc: string }[] = [
  { value: 'economy', label: '~₹1,600–2,000/sqft', desc: 'Economy' },
  { value: 'standard', label: '~₹1,900–2,500/sqft', desc: 'Standard' },
  { value: 'premium', label: '~₹2,500–3,400/sqft', desc: 'Premium' },
  { value: 'luxury', label: '₹3,400+/sqft', desc: 'Luxury' },
];

// legacy style list (older saved projects)
export const STYLE_OPTIONS: { value: ArchitecturalStyle; label: string; emoji: string }[] = [
  { value: 'modern_minimalist', label: 'Modern Minimalist', emoji: '🏢' },
  { value: 'contemporary_indian', label: 'Contemporary Indian', emoji: '🏠' },
  { value: 'traditional', label: 'Traditional', emoji: '🛕' },
  { value: 'tropical', label: 'Tropical / Kerala', emoji: '🌴' },
  { value: 'industrial', label: 'Industrial', emoji: '🏗️' },
];

const SOILS = ['Hard Rock', 'Medium/Stiff Soil', 'Soft Soil', 'Marine Clay', 'Black Cotton', 'Alluvial', 'Laterite', 'Sandy', 'Red Soil', 'Gravelly'];
const SETBACK_DEFAULTS = { front: 1.5, rear: 1.5, left: 1.0, right: 1.0 };
const MIN_W = 30, MIN_D = 40;

export const RequirementForm: React.FC<Props> = ({ onSubmit, initialValues: saved, starter }) => {
  const initialValues = saved ?? starter;
  const edition = useEdition();
  const studio = edition === 'architect';
  const [projectName, setProjectName] = useState(initialValues?.projectName ?? '');
  // Defaults keep the engine working, but the summary only shows answers the user has actually picked.
  const [picked, setPicked] = useState<Record<string, boolean>>(() => (initialValues ? { plot: true, building: true, look: true, bedrooms: true, floors: true, vastu: true, parking: true } as Record<string, boolean> : {} as Record<string, boolean>));
  // neevv studio: until an answer is given here, the plan and its cost are an example
  const [answered, setAnswered] = useState(!!saved);
  const pick = (k: string) => setPicked((p) => (p[k] ? p : { ...p, [k]: true }));
  const [plotW, setPlotW] = useState(initialValues?.plotWidthFt ?? 30);
  const [plotD, setPlotD] = useState(initialValues?.plotDepthFt ?? 40);
  const [facing, setFacing] = useState<Facing>(initialValues?.facing ?? 'East');
  const [city, setCity] = useState(initialValues?.city ?? 'Bangalore');
  useEffect(() => { if (studio) setCity(cityToday); }, [studio]);
  const [state, setState] = useState(initialValues?.state ?? 'Karnataka');
  const [vastu, setVastu] = useState(initialValues?.vastuCompliance ?? true);
  const [budget, setBudget] = useState<BudgetRange>(initialValues?.budget ?? 'standard');
  const [style, setStyle] = useState<ArchitecturalStyle>(initialValues?.architecturalStyle ?? 'contemporary_indian');
  const [fsi, setFsi] = useState(initialValues?.fsi ?? 1.0);
  const [parking, setParking] = useState<ParkingType>(initialValues?.parkingType ?? 'Open');
  const initialBeds = initialValues?.bedroomsTotal ?? ((initialValues?.floors ?? []).reduce((s, f) => s + (f.bedrooms || 0), 0) || 2);
  const [bedrooms, setBedrooms] = useState<number>(Math.max(1, Math.min(MAX_BEDROOMS, initialBeds)));
  const [masterBath, setMasterBath] = useState<'attached' | 'separate'>(initialValues?.masterBath ?? 'attached');
  const [pooja, setPooja] = useState<boolean>(initialValues?.wantsPuja ?? true);
  const [study, setStudy] = useState<boolean>(initialValues?.wantsStudy ?? false);
  const [floorsPref, setFloorsPref] = useState<'auto' | 1 | 2>(initialValues?.floorsPreference ?? 'auto');
  const [buildingType, setBuildingType] = useState<BuildingType>(initialValues?.buildingType ?? 'independent');
  const [designStyle, setDesignStyle] = useState<DesignStyleId | ''>((initialValues?.designStyle as DesignStyleId) ?? '');
  const [region, setRegion] = useState<Region>(DESIGN_STYLES.find((d) => d.id === initialValues?.designStyle)?.region ?? 'india');
  const [setbacks, setSetbacks] = useState(initialValues?.setbacks ?? SETBACK_DEFAULTS);
  // Optional soil test from a report. Off = city default, shown as assumed.
  const [siteSoilOn, setSiteSoilOn] = useState<boolean>(!!initialValues?.siteSoil);
  const [siteSbc, setSiteSbc] = useState<number>(initialValues?.siteSoil?.sbcKnm2 ?? 150);
  const [siteSoilType, setSiteSoilType] = useState<string>(initialValues?.siteSoil?.soilType ?? '');

  const pickBuilding = (id: BuildingType) => { pick('building'); setBuildingType(id); if (id === 'bungalow') setFloorsPref(1); else if (id === 'villa' || id === 'townhouse') setFloorsPref(2); };
  const pickLook = (id: DesignStyleId | '') => { pick('look'); setDesignStyle(id); setStyle(id === 'in_kerala' ? 'tropical' : !id || DESIGN_STYLES.find((d) => d.id === id)?.region === 'india' ? 'contemporary_indian' : 'modern_minimalist'); };

  const plotTooSmall = plotW > 0 && plotD > 0 && (plotW < MIN_W || plotD < MIN_D || plotW * plotD < MIN_W * MIN_D);
  const fsiInvalid = !(fsi >= 0.5 && fsi <= 5);
  const setbacksInvalid = Object.values(setbacks).some((v) => !(v >= 0 && v <= 10));
  const plotInvalid = !(plotW > 0 && plotD > 0 && plotW <= 300 && plotD <= 300);
  const soilInvalid = siteSoilOn && !(siteSbc >= 30 && siteSbc <= 600);
  const setbacksCustom = (Object.keys(SETBACK_DEFAULTS) as (keyof typeof SETBACK_DEFAULTS)[]).some((k) => Math.abs(setbacks[k] - SETBACK_DEFAULTS[k]) > 1e-9);
  const supported = useMemo(() => {
    if (plotTooSmall || plotInvalid) return [1, 2, 3, 4, 5, 6];
    try {
      return supportedBedrooms({ city, state, plotWidthFt: plotW, plotDepthFt: plotD, facing, vastuCompliance: vastu, parkingType: parking, fsi, masterBath, wantsPuja: pooja, wantsStudy: study,
        floorsPreference: floorsPref, setbacks: setbacksCustom ? setbacks : undefined, buildingType: buildingType === 'independent' ? undefined : buildingType, floors: [], country: 'IN' } as any);
    } catch { return [1, 2, 3, 4, 5, 6]; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotW, plotD, facing, vastu, parking, fsi, masterBath, pooja, study, floorsPref, setbacks, buildingType, plotTooSmall, plotInvalid]);
  useEffect(() => {
    if (supported.length && !supported.includes(bedrooms)) setBedrooms([...supported].reverse().find((n) => n <= bedrooms) ?? supported[0]);
  }, [supported, bedrooms]);

  const briefInvalid = plotInvalid || fsiInvalid || setbacksInvalid || soilInvalid || plotTooSmall;
  const buildRequirements = (): ProjectRequirements => {
    // Placeholder programme until a plan is chosen; the chosen plan then defines floors and rooms.
    const floors: FloorProgram[] = [{ floorLabel: 'Ground Floor', bedrooms, halls: 1, kitchens: 1, hasDining: true, hasPuja: pooja }];
    return {
      projectName: projectName.trim() || undefined,
      city: studio ? cityToday(city) : city,
      state,
      plotWidthFt: plotW,
      plotDepthFt: plotD,
      facing,
      vastuCompliance: vastu,
      parkingType: parking,
      budget,
      architecturalStyle: style,
      fsi,
      floors,
      bedroomsTotal: bedrooms,
      masterBath,
      wantsPuja: pooja,
      wantsStudy: study,
      floorsPreference: floorsPref,
      setbacks: setbacksCustom ? setbacks : undefined,
      siteSoil: siteSoilOn ? { sbcKnm2: siteSbc, soilType: siteSoilType || undefined } : undefined,
      buildingType: buildingType === 'independent' ? undefined : buildingType,
      designStyle: designStyle || undefined,
      country: 'IN',
      studioPlan: studio || undefined,
    };
  };
  const handleSubmit = () => { if (!briefInvalid) onSubmit(buildRequirements()); };
  // neevv studio: the plan and cost follow the brief as it is typed
  const live = useLivePlan(studio && !briefInvalid ? keepPricing(buildRequirements(), initialValues) : null);


  const plotAreaSqFt = plotW * plotD;
  const plotAreaSqM = plotAreaSqFt * 0.0929;

  // neevv studio: open the extra answers when the saved brief already has some of them
  const [startOpen] = useState(() => !!(initialValues?.setbacks || initialValues?.siteSoil || initialValues?.designStyle));

  // Step-by-step intake: one topic per screen, Back keeps every answer.
  const [step, setStep] = useState(0);
  const STEP_TITLES = ['Where you are building', 'Your plot', 'Preferences & budget', 'Building type & look', wordingFor(edition).intakeHomeStep, 'Soil test (optional)', 'Setbacks & review'];
  const plotProblem = plotTooSmall || plotInvalid || fsiInvalid;
  const stepInvalid = [false, plotProblem, false, false, false, soilInvalid, plotProblem || setbacksInvalid || soilInvalid][step];
  const isLastStep = step === STEP_TITLES.length - 1;
  const buildingLabel = BUILDING_TYPES.find((t) => t.id === buildingType)?.label;
  const styleLabel = DESIGN_STYLES.find((d) => d.id === designStyle)?.label;
  const summaryRows: [string, string | undefined][] = [
    ['Location', city && state ? `${city}, ${state}` : city || undefined],
    ['Plot', picked.plot && plotW && plotD ? `${plotW} × ${plotD} ft (${facing} facing)` : undefined],
    ['Building', picked.building ? buildingLabel : undefined],
    ['Look', picked.look ? styleLabel : undefined],
    ['Bedrooms', picked.bedrooms ? `${bedrooms} BHK` : undefined],
    ['Floors', !picked.floors ? undefined : floorsPref === 'auto' ? 'Recommend for me' : floorsPref === 1 ? 'Single storey' : 'G+1'],
    ['Soil', siteSoilOn ? `SBC ${siteSbc} kN/m² (soil test)` : undefined],
    ['Vastu', picked.vastu ? (vastu ? 'Yes' : 'No') : undefined],
    ['Parking', picked.parking ? parking : undefined],
  ];

  /* The brief, one section per topic. Homeowners see one at a time; neevv studio has its own one-page brief below. */
  const sections: React.ReactNode[] = [
    <React.Fragment key="0">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-2">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <MapPin size={16} className="text-blue-600" /> Where are you building?
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {COUNTRIES.map((c) => (
              <button key={c.id} disabled={!c.live} aria-pressed={c.id === 'IN'}
                className={`btn btn-sm h-auto py-2 flex-col gap-0 normal-case ${c.id === 'IN' ? 'btn-primary' : 'btn-outline'} disabled:!opacity-100 disabled:bg-gray-200 disabled:text-gray-700 disabled:border-gray-300`}>
                <span className="text-xs font-semibold">{c.flag} {c.label}</span>
                {!c.live && <span className="mt-0.5 rounded-full bg-gray-300 px-2 text-[9px] font-semibold text-gray-700">Coming soon</span>}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-gray-500">Building rules, room sizes, units, currency and rates follow the country. You can still pick any region&apos;s look below.</p>
        </div>
      </section>

      {/* Location */}
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <MapPin size={16} className="text-blue-600" /> Location
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600 mb-1 block">City</label>
              <input
                className="input input-bordered input-sm w-full"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bangalore"
              />
            </div>
            <div>
              <label className="text-xs text-gray-600 mb-1 block">State</label>
              <select
                className="select select-bordered select-sm w-full"
                value={state}
                onChange={(e) => setState(e.target.value)}
              >
                {STATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="1">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Ruler size={16} className="text-blue-600" /> Plot Dimensions
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Width (ft)</label>
              <input
                type="number"
                className="input input-bordered input-sm w-full"
                value={plotW || ""}
                onChange={(e) => { pick('plot'); setPlotW(e.target.value === '' ? 0 : Number(e.target.value)); }}
                min={15}
                max={200}
              />
            </div>
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Depth (ft)</label>
              <input
                type="number"
                className="input input-bordered input-sm w-full"
                value={plotD || ""}
                onChange={(e) => { pick('plot'); setPlotD(e.target.value === '' ? 0 : Number(e.target.value)); }}
                min={15}
                max={200}
              />
            </div>
          </div>
          <div className="text-xs text-gray-500">
            Plot Area: <span className="font-medium text-gray-700">{plotAreaSqFt} sq.ft</span> ({plotAreaSqM.toFixed(1)} m²)
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">FSI (Floor Space Index)</label>
            <input
              type="number"
              className="input input-bordered input-sm w-full"
              value={fsi || ""}
              onChange={(e) => setFsi(e.target.value === '' ? 0 : Number(e.target.value))}
              min={0.5}
              max={5}
              step={0.1}
            />
            <div className="text-[10px] text-gray-400 mt-0.5">Assumed 1.0 — enter your local permitted FSI if known (0.5–5). Total buildable = plot area × FSI.</div>
            {fsiInvalid && <div className="text-[11px] text-red-600">FSI must be between 0.5 and 5.</div>}
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Plot Facing</label>
            <div className="flex gap-2">
              {FACINGS.map((f) => (
                <button
                  key={f}
                  className={`btn btn-sm flex-1 px-1.5 ${facing === f ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => { pick('plot'); setFacing(f); }}
                >
                  <Compass size={14} /> {f}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="2">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Star size={16} className="text-blue-600" /> Preferences
          </h3>
          <div className="flex items-center justify-between">
            <span className="text-sm">Vastu Compliance</span>
            <input
              type="checkbox"
              className="toggle toggle-primary toggle-sm"
              checked={vastu}
              onChange={(e) => { pick('vastu'); setVastu(e.target.checked); }}
            />
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">
              <Car size={12} className="inline mr-1" />
              Parking
            </label>
            <div className="flex gap-2">
              {PARKING_TYPES.map((p) => (
                <button
                  key={p}
                  className={`btn btn-sm flex-1 ${parking === p ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => { pick('parking'); setParking(p); }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Budget */}
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <IndianRupee size={16} className="text-blue-600" /> Budget Range
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {BUDGET_OPTIONS.map((b) => (
              <button
                key={b.value}
                className={`btn btn-sm justify-start gap-2 ${budget === b.value ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setBudget(b.value)}
              >
                <span className="text-xs">{b.desc}</span>
                <span className="text-xs opacity-70">{b.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="3">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Palette size={16} className="text-blue-600" /> Building Type &amp; Exterior Style
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {BUILDING_TYPES.map((t) => (
              <button key={t.id} className={`btn btn-sm h-auto py-2 flex-col items-start gap-0 normal-case ${buildingType === t.id ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickBuilding(t.id)}>
                <span className="text-xs font-semibold">{t.label}</span>
                <span className="text-[10px] opacity-70 font-normal text-left">{t.blurb}</span>
              </button>
            ))}
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Exterior look — elevations, 3D model and photo render all follow it</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {REGIONS.map((r) => (
                <button key={r.id} className={`btn btn-xs ${region === r.id ? 'btn-neutral' : 'btn-ghost border border-gray-300'}`} onClick={() => setRegion(r.id)}>{r.label}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DESIGN_STYLES.filter((d) => d.region === region).map((d) => (
                <button key={d.id} className={`btn btn-sm h-auto py-2 flex-col items-start gap-1 normal-case ${designStyle === d.id ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => pickLook(d.id)}>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block w-3 h-3 rounded-sm border border-black/10" style={{ background: d.walls.color }} />
                    <span className="inline-block w-3 h-3 rounded-sm border border-black/10" style={{ background: d.roof.color }} />
                    <span className="text-xs font-semibold">{d.label}</span>
                  </span>
                  <span className="text-[10px] opacity-70 font-normal text-left">{d.blurb}</span>
                </button>
              ))}
            </div>
            {region !== 'india' && <p className="text-[11px] text-gray-500 mt-2">Look only: your house is still planned, engineered and costed to Indian rules (₹), as chosen above.</p>}
          </div>
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="4">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Home size={16} className="text-blue-600" /> {wordingFor(edition).intakeHomeCard}
          </h3>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Bedrooms (total, including master)</label>
            <div className="flex gap-2">
              {Array.from({ length: MAX_BEDROOMS }, (_, i) => i + 1).map((n) => (
                <button key={n} disabled={!plotTooSmall && !plotInvalid && !supported.includes(n)} title={!supported.includes(n) ? 'Not possible on this plot size yet' : undefined}
                  className={`btn btn-sm flex-1 px-1 ${bedrooms === n ? 'btn-primary' : 'btn-outline'}`} onClick={() => { pick('bedrooms'); setBedrooms(n); }}>
                  {n} BHK
                </button>
              ))}
            </div>
            {!plotTooSmall && !plotInvalid && supported.length > 0 && supported.length < MAX_BEDROOMS && (
              <p className="mt-1 text-[11px] text-gray-500">This plot fits up to {Math.max(...supported)} bedrooms. Greyed options need a bigger or wider plot.</p>
            )}
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Master bedroom bathroom</label>
            <div className="flex gap-2">
              <button className={`btn btn-sm flex-1 ${masterBath === 'attached' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMasterBath('attached')}>Attached</button>
              <button className={`btn btn-sm flex-1 ${masterBath === 'separate' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMasterBath('separate')}>Separate (common)</button>
            </div>
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" className="checkbox checkbox-primary checkbox-xs" checked={pooja} onChange={(e) => setPooja(e.target.checked)} />
              Pooja
            </label>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" className="checkbox checkbox-primary checkbox-xs" checked={study} onChange={(e) => setStudy(e.target.checked)} />
              Study / home office
            </label>
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Floors</label>
            <div className="flex gap-2">
              {([['auto', 'Recommend for me'], [1, 'Single storey'], [2, 'G+1']] as const).map(([v, l]) => (
                <button key={String(v)} className={`btn btn-sm flex-1 ${floorsPref === v ? 'btn-primary' : 'btn-outline'}`} onClick={() => { pick('floors'); setFloorsPref(v); }}>
                  <span className="text-xs">{l}</span>
                </button>
              ))}
            </div>
            {buildingType === 'townhouse' && <div className="text-[10px] text-amber-700 mt-0.5">Townhouse: side walls are shared with the neighbours (no side setbacks).</div>}
            <div className="text-[10px] text-gray-400 mt-0.5">neevv plans the number of floors from your rooms and plot. If the brief does not fit, we explain why and suggest options — we never drop rooms without asking.</div>
          </div>
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="5">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Ruler size={16} className="text-blue-600" /> Soil test (optional)
          </h3>
          <p className="text-[11px] text-gray-600">If you have a soil test report, enter its safe bearing capacity. The foundation and steel are then designed for your soil. If not, leave this off: we use the typical value for your city and mark it as assumed.</p>
          <div className="flex gap-2">
            <button className={`btn btn-sm flex-1 ${!siteSoilOn ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSiteSoilOn(false)}>No report yet</button>
            <button className={`btn btn-sm flex-1 ${siteSoilOn ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSiteSoilOn(true)}>I have a report</button>
          </div>
          {siteSoilOn && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-600 mb-1 block">Safe bearing capacity (kN/m²)</label>
                <input type="number" className="input input-bordered input-sm w-full" value={Number.isFinite(siteSbc) ? siteSbc : ''} min={30} max={600} step={5}
                  onChange={(e) => setSiteSbc(e.target.value === '' ? NaN : Number(e.target.value))} />
                <div className="text-[10px] text-gray-400 mt-0.5">Usually 100–300 kN/m² for Indian soils. Take it from the report.</div>
                {soilInvalid && <div className="text-[11px] text-red-600">Enter a value between 30 and 600 kN/m².</div>}
              </div>
              <div>
                <label className="text-xs text-gray-600 mb-1 block">Soil type (optional)</label>
                <select className="select select-bordered select-sm w-full" value={siteSoilType} onChange={(e) => setSiteSoilType(e.target.value)}>
                  <option value="">Not stated</option>
                  {SOILS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>
      </section>
    </React.Fragment>,
    <React.Fragment key="6">
      <section className="card bg-gray-100">
        <div className="card-body p-4 space-y-3">
          <h3 className="font-semibold flex items-center gap-2 text-sm">
            <Ruler size={16} className="text-blue-600" /> Setbacks (metres)
          </h3>
          <div className="grid grid-cols-4 gap-2">
            {(['front', 'rear', 'left', 'right'] as const).map((k) => (
              <div key={k}>
                <label className="text-[10px] text-gray-600 block capitalize">{k}</label>
                <input
                  type="number"
                  className="input input-bordered input-xs w-full"
                  value={Number.isFinite(setbacks[k]) ? setbacks[k] : ''}
                  min={0}
                  max={10}
                  step={0.1}
                  onChange={(e) => setSetbacks((p) => ({ ...p, [k]: e.target.value === '' ? NaN : Number(e.target.value) }))}
                />
              </div>
            ))}
          </div>
          <div className="text-[10px] text-gray-500">Assumed setback — confirm with applicable local building regulations.</div>
          {setbacksInvalid && <div className="text-[11px] text-red-600">Each setback must be between 0 and 10 m.</div>}
        </div>
      </section>
    </React.Fragment>,
  ];

  const smallPlotNote = plotTooSmall && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Compact plot designs (below {MIN_W}×{MIN_D} ft) are coming soon. Meanwhile you can{' '}
          <a href="/interiors" className="underline font-medium">design your home interiors</a>,{' '}
          <a href="/room" className="underline font-medium">design a single room</a> or{' '}
          <a href="/upload" className="underline font-medium">upload your existing plan</a>.
        </div>
      );

  if (studio) {
    const count = live.layouts.length;
    return (
      <div className="flex min-h-full flex-col text-[17px] leading-normal">
        <FrameAction cost={live.cost ? formatCostRange(live.cost) : undefined} tag={answered || !live.cost ? undefined : 'Example'} label="See the layouts" onClick={handleSubmit} disabled={briefInvalid}
          note={count === 1 ? '1 layout fits' : count ? `${count} layouts fit` : 'No plan yet'} />
        <FrameTitle name={studioProjectName({ projectName, plotWidthFt: plotW, plotDepthFt: plotD })} />
        <ScreenTitle title="What does your client want?"><p>Ask them, tap the answer, and watch the plan together.</p></ScreenTitle>
        <div className="flex flex-1 flex-col lg:flex-row">
          <form className="flex min-w-0 flex-col gap-7 border-b border-studio-ink px-4 py-6 md:px-7 lg:w-[40%] lg:shrink-0 lg:border-b-0 lg:border-r" onChangeCapture={(e) => { if (!(e.target as HTMLElement).hasAttribute('data-name')) setAnswered(true); }} onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button')) setAnswered(true); }} onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
            <div>
              <Choices legend="They need" value={bedrooms} onPick={(n) => { pick('bedrooms'); setBedrooms(n); }}
                options={(supported.length ? supported : [bedrooms]).map((n) => ({ value: n, label: `${n} bedroom${n === 1 ? '' : 's'}` }))} />
              {!plotTooSmall && !plotInvalid && supported.length > 0 && supported.length < MAX_BEDROOMS && <p className="mt-1 text-[15px] text-studio-body">This plot fits up to {Math.max(...supported)} bedrooms.</p>}
            </div>
            <Choices legend="With a" value={budget} onPick={setBudget} options={BUDGET_OPTIONS.map((b) => ({ value: b.value, label: FINISH[b.value] }))} />
            <fieldset className="min-w-0">
              <legend className="mb-2 p-0 font-bold">On this plot</legend>
              <div className="grid grid-cols-2 gap-x-7 gap-y-4">
                <LineField label="Width in feet" type="number" inputMode="numeric" value={plotW || ''} onChange={(e) => { pick('plot'); setPlotW(Number(e.target.value)); }} />
                <LineField label="Depth in feet" type="number" inputMode="numeric" value={plotD || ''} onChange={(e) => { pick('plot'); setPlotD(Number(e.target.value)); }} />
                <LineSelect label="The road is on the" value={facing} onChange={(e) => { pick('plot'); setFacing(e.target.value as Facing); }} options={FACINGS.map((f) => ({ value: f, label: f }))} />
                <LineField label="City" value={city} onChange={(e) => setCity(e.target.value)} onBlur={() => setCity(cityToday)} />
                <LineField label="FSI your authority permits" type="number" inputMode="decimal" step={0.1} value={fsi || ''} onChange={(e) => setFsi(Number(e.target.value))} />
                <LineSelect label="State" value={state} onChange={(e) => setState(e.target.value)} options={STATES.map((v) => ({ value: v, label: v }))} />
                <LineField wide data-name="" label="Project name" value={projectName} maxLength={60} placeholder="Residence, Whitefield" onChange={(e) => setProjectName(e.target.value)} />
              </div>
              <p className="mt-2.5 text-[15px] text-studio-body">Not sure of the FSI yet? Leave it at 1 and change it later.</p>
              {plotInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">Enter the plot width and depth, up to 300 ft each.</p>}
              {fsiInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">FSI must be between 0.5 and 5.</p>}
              {plotTooSmall && !plotInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">Plots below {MIN_W} × {MIN_D} ft are not supported yet.</p>}
            </fieldset>
            <details className="border-t border-studio-ink" open={startOpen}>
              <summary className="cursor-pointer py-3 font-bold">More details</summary>
              <div className="flex flex-col gap-6 pt-2">
                <Choices small legend="Floors" value={String(floorsPref)} onPick={(v) => { pick('floors'); setFloorsPref(v === 'auto' ? 'auto' : v === '1' ? 1 : 2); }} options={[{ value: 'auto', label: 'What fits best' }, { value: '1', label: 'One floor' }, { value: '2', label: 'Two floors' }]} />
                <Choices small legend="Follow Vastu" value={vastu ? 'yes' : 'no'} onPick={(v) => { pick('vastu'); setVastu(v === 'yes'); }} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
                <Choices small legend="Pooja room" value={pooja ? 'yes' : 'no'} onPick={(v) => setPooja(v === 'yes')} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
                <Choices small legend="Study or home office" value={study ? 'yes' : 'no'} onPick={(v) => setStudy(v === 'yes')} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
                <Choices small legend="Master bathroom" value={masterBath} onPick={setMasterBath} options={[{ value: 'attached', label: 'Attached' }, { value: 'separate', label: 'Separate' }]} />
                <Choices small legend="Parking" value={parking} onPick={(p) => { pick('parking'); setParking(p); }} options={PARKING_TYPES.map((p) => ({ value: p, label: p }))} />
                <Choices small legend="Building type" value={buildingType} onPick={pickBuilding} options={BUILDING_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
                <LineSelect label="Outside look, used for the elevations and 3D" value={designStyle} onChange={(e) => pickLook(e.target.value as DesignStyleId | '')}
                  options={[{ value: '', label: 'Not chosen yet' }, ...REGIONS.flatMap((g) => DESIGN_STYLES.filter((d) => d.region === g.id).map((d) => ({ value: d.id, label: `${d.label} (${g.label})` })))]} />
                <div>
                  <Choices small legend="Soil test report" value={siteSoilOn ? 'yes' : 'no'} onPick={(v) => setSiteSoilOn(v === 'yes')} options={[{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'We have one' }]} />
                  {siteSoilOn && (
                    <div className="mt-3 grid grid-cols-2 gap-x-7">
                      <LineField label="Safe bearing capacity, kN/m²" type="number" value={Number.isFinite(siteSbc) ? siteSbc : ''} onChange={(e) => setSiteSbc(e.target.value === '' ? NaN : Number(e.target.value))} />
                      <LineSelect label="Soil type" value={siteSoilType} onChange={(e) => setSiteSoilType(e.target.value)} options={['', ...SOILS].map((v) => ({ value: v, label: v || 'Not stated' }))} />
                    </div>
                  )}
                  {soilInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">Enter a value between 30 and 600 kN/m².</p>}
                </div>
                <fieldset className="min-w-0">
                  <legend className="mb-1 p-0 text-[15px] text-studio-body">Setbacks in metres</legend>
                  <div className="grid grid-cols-4 gap-x-4">
                    {(['front', 'rear', 'left', 'right'] as const).map((k) => <LineField key={k} label={k[0].toUpperCase() + k.slice(1)} type="number" inputMode="decimal" step={0.1} value={Number.isFinite(setbacks[k]) ? setbacks[k] : ''} onChange={(e) => setSetbacks((p) => ({ ...p, [k]: e.target.value === '' ? NaN : Number(e.target.value) }))} />)}
                  </div>
                  <p className="mt-2 text-[15px] text-studio-body">These are assumed. Confirm them with the local building rules.</p>
                  {setbacksInvalid && <p role="alert" className="mt-2 font-semibold text-[#9E2F22]">Each setback must be between 0 and 10 m.</p>}
                </fieldset>
              </div>
            </details>
          </form>
          <StudioLivePlan live={live} facing={facing} vastu={vastu} />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-5 max-w-2xl mx-auto">
      <div className="text-sm font-semibold text-gray-700">{STEP_TITLES[step]}</div>

      {sections[step]}

      {smallPlotNote}

      {/* Live summary: what the plan is based on so far (hidden rows are skipped) */}
      <section className="card bg-white border border-gray-200">
        <div className="card-body p-3 space-y-1">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Your project so far</h4>
          {summaryRows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 text-xs">
              <span className="text-gray-500">{k}</span>
              <span className="text-right text-gray-800">{v}</span>
            </div>
          ))}
          <p className="text-[10px] text-gray-400 pt-1">You can change any answer with Back. Nothing is lost.</p>
        </div>
      </section>

      <div className="sticky bottom-0 z-20 -mx-4 px-4 py-3 bg-white/95 backdrop-blur border-t border-gray-100 sm:static sm:mx-0 sm:px-0 sm:py-0 sm:bg-transparent sm:border-0 flex items-center gap-2">
        <button className="btn btn-outline gap-1 press" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ArrowLeft size={14} /> Back
        </button>
        {isLastStep ? (
          <button className="btn btn-primary flex-1 press" onClick={handleSubmit} disabled={plotTooSmall || plotInvalid || fsiInvalid || setbacksInvalid}>
            Generate Design Options →
          </button>
        ) : (
          <button className="btn btn-primary flex-1 gap-1 press" onClick={() => setStep((s) => Math.min(STEP_TITLES.length - 1, s + 1))} disabled={stepInvalid}>
            Next <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
};
