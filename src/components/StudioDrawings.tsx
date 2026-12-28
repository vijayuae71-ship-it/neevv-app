'use client';

import { CAD_RULE } from '@/utils/studioWords';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BOQ, Layout, ProjectRequirements, RoomInterior } from '../types';
import { useSheetStyle } from '@/hooks/useSheetStyle';
import { authFetch } from '@/utils/authFetch';
import { useAuth } from '@/hooks/useAuth';
import { designKey, sheetVersion, versionDay, type SheetVersion, type Version } from '@/utils/versions';
import { tagToProject } from '@/utils/projectAssetsClient';
import { formatCostRange } from '@/utils/projectEstimate';
import { generatePhoneDrawing, generateVectorDrawing, sheetIndex } from '../utils/drawingEngine';
import { downloadCADSet, downloadVectorPDF } from '../utils/drawingSetExport';
import type { DesignSeed } from '../utils/drawingPrompts';
import type { VectorSheet } from '../utils/vectorCanvas';
import { drawingArea, paintSheet } from '../utils/sheetStyle';
import { planFloor } from '../utils/planSketch';
import ElevationLookPicker from './ElevationLookPicker';
import { PlanSketch } from './PlanSketch';
import { FrameAction } from './StudioFrame';
import { cityToday, studioProjectName } from '@/utils/projectName';
import { LineSelect, ScreenTitle } from './StudioFields';
import { aiDrawingMap, sheetNotes, type DrawingType } from './WorkingDrawings';

/** Sheets that neevv studio draws in its own way, so the shared description does not fit. */
const OWN_NOTES: Partial<Record<DrawingType, string>> = {
  waterTank: 'Underground sump in section and plan, and the ready-made overhead tank on its stand, with pipes and valves. Sizes come from the number of people.',
  waterproofing: 'Roof edge and outlet, and the sunken bath floor, layer by layer: membrane, screed and tiles. The order of work includes the 48-hour water test.',
  officeFurniture: 'Every room with its furniture, the same pieces as in Interiors, and a count of each.',
  hvac: 'Cooling load of each room, ceiling and wall units, exhaust fans and pipe routes. The counts are the ones priced in the BOQ.',
  fireSafety: 'Sprinklers, smoke detectors, extinguishers, alarms, exit signs and escape routes. The counts are the ones priced in the BOQ.',
  stp: 'Order of the tanks in a sewage treatment plant. A diagram, not to scale; needed only where the authority asks for treatment on the plot.',
};

const NAMES: Partial<Record<DrawingType, string>> = {
  coverSheet: 'Cover and register', sitePlan: 'Site plan', workingPlan: 'Working plan', terracePlan: 'Terrace plan', doorWindow: 'Doors and windows',
  excavation: 'Excavation', foundation: 'Foundation layout', footingDetail: 'Foundation details', rccDetail: 'Beams and slabs', reinforcement: 'Column schedule',
  barBending: 'Bar bending schedule', section: 'Section 1-1', sectionBB: 'Section 2-2', wetAreas: 'Toilets and kitchen', typicalDetails: 'Typical details',
  elevation: 'Front elevation', sideElevation: 'Side and rear elevations', brickwork: 'Brickwork', electrical: 'Electrical', plumbing: 'Plumbing', tiling: 'Tiling',
  officeFurniture: 'Furniture', hvac: 'Air conditioning', fireSafety: 'Fire safety and escape',
  staircase: 'Staircase', waterTank: 'Water tanks', waterproofing: 'Waterproofing', stp: 'Sewage treatment',
};
/** sheets with one large drawing and the notes in a column at the right */
const ONE_DRAWING: DrawingType[] = ['sitePlan', 'workingPlan', 'terracePlan', 'elevation', 'section', 'sectionBB', 'excavation', 'foundation', 'rccDetail', 'brickwork', 'electrical', 'plumbing', 'tiling', 'officeFurniture', 'hvac', 'fireSafety'];
const LOOKS: DrawingType[] = ['elevation', 'sideElevation'];
const FLOORS = ['Ground floor', 'First floor'];

interface Props {
  layout: Layout;
  /** the letter this layout had on the Layouts screen */
  letter?: string;
  requirements: ProjectRequirements;
  boq: BOQ | null;
  structuralResult?: any;
  bbsResult?: any;
  /** sheets already counted for this layout */
  drawn: string[];
  onDrawn: (key: string) => void;
  onLookChange?: (seed: DesignSeed) => void;
  /** an office: its furnished rooms, and the cost of the whole office */
  office?: { rooms: RoomInterior[]; total: number };
  onBusiness: () => void;
  projectId: string | null;
}

/** Every sheet of the draft set. The engine draws them from the chosen plan, so there is nothing to generate first. */
export default function StudioDrawings({ layout, letter, requirements: r, boq, structuralResult, bbsResult, drawn, onDrawn, onLookChange, onBusiness, projectId, office }: Props) {
  const furnished = office?.rooms, isOffice = !!office;
  const structure = useMemo(() => (structuralResult ? { ...structuralResult, ...(bbsResult?.entries ? { bbsEntries: bbsResult.entries, bbsSummary: bbsResult.summary } : {}) } : undefined), [structuralResult, bbsResult]);
  const sheets = useMemo(() => {
    const all = sheetIndex(Math.max(1, r.floors?.length || layout.floors.length), isOffice);
    return all.map((s) => {
      const id = (Object.keys(aiDrawingMap) as DrawingType[]).find((k) => aiDrawingMap[k] === s.type)!;
      const perFloor = all.filter((o) => o.type === s.type).length > 1 || ['workingPlan', 'electrical', 'plumbing', 'tiling', 'brickwork', 'officeFurniture', 'hvac', 'fireSafety'].includes(id);
      const twoFloors = all.filter((o) => o.type === s.type).length > 1;
      return { ...s, id, key: perFloor ? `${id}-${s.level ? 'FF' : 'GF'}` : id, floor: (s.level ? 'FF' : 'GF') as 'GF' | 'FF', twoFloors, name: `${NAMES[id] ?? s.title}${twoFloors ? `, ${FLOORS[s.level].toLowerCase()}` : ''}` };
    });
  }, [r.floors, layout.floors.length, isOffice]);

  const [at, setAt] = useState(() => Math.max(0, sheets.findIndex((s) => s.id === 'workingPlan')));
  const sheet = sheets[Math.min(at, sheets.length - 1)];
  const [full, setFull] = useState(false);
  // a phone opens on the drawing itself, a wide screen on the whole sheet
  const [narrow] = useState(() => window.innerWidth < 1000);
  const [whole, setWhole] = useState(!narrow);
  const startZoom = (i: number, all: boolean) => narrow && !all && !ONE_DRAWING.includes(sheets[i].id) ? 200 : 100;
  const [zoom, setZoom] = useState(100);
  const [picture, setPicture] = useState<{ of: string; uri: string } | null>(null);
  const [vectors, setVectors] = useState<VectorSheet[]>([]);
  const [undrawn, setUndrawn] = useState<string[]>([]);
  const [busy, setBusy] = useState<'pdf' | 'dxf' | null>(null);
  const [failed, setFailed] = useState(false);
  const readable = sheet.id === 'workingPlan' && !full;
  const show = (i: number) => { setAt(i); setZoom(startZoom(i, whole)); };
  const cropped = !whole && sheet.id !== 'workingPlan';

  // the sheets carry the number and time of the version they belong to; a design that was never sent has none
  const { user, loading } = useAuth();
  const signedIn = !!user && !user.isAnonymous;
  const [last, setLast] = useState<Version | null | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    if (!signedIn || !projectId) { setLast(null); return; }
    let here = true;
    authFetch(`/api/share?projectId=${encodeURIComponent(projectId)}&versions=1`).then((x) => x.json()).then((d) => { if (here) setLast(d.versions?.[0] ?? null); }).catch(() => { if (here) setLast(null); });
    return () => { here = false; };
  }, [loading, signedIn, projectId]);
  const design = useMemo(() => designKey(layout, r), [layout, r]);
  const version = useMemo<SheetVersion | null | undefined>(() => last && { no: last.no, at: last.at, request: last.request, sent: last.key === design, signedAt: last.signed?.at }, [last, design]);
  const { key: look, practice } = useSheetStyle(version);
  // draw the whole set in the background, one sheet at a time, so the screen stays quick
  const latest = useRef({ drawn, onDrawn }); latest.current = { drawn, onDrawn };
  useEffect(() => {
    if (!look) return;
    let live = true; const done: VectorSheet[] = [], missing: string[] = [];
    setVectors([]); setUndrawn([]);
    (async () => {
      for (const s of sheets) {
        await new Promise((next) => setTimeout(next, 0));
        if (!live) return;
        try { done.push(generateVectorDrawing(s.type, layout, r, structure, boq, s.floor, undefined, furnished)); } catch (e) { console.error('Sheet failed:', s.no, e); missing.push(s.no); }
      }
      if (!live) return;
      setVectors(done); setUndrawn(missing);
      for (const s of sheets) if (!missing.includes(s.no) && !latest.current.drawn.includes(s.key)) latest.current.onDrawn(s.key);
    })();
    return () => { live = false; };
  }, [sheets, layout, r, structure, boq, look, furnished]);
  const ready = vectors.length > 0;
  useEffect(() => {
    if (!projectId || !ready) return;
    tagToProject(...sheets.filter((s) => !undrawn.includes(s.no)).map((s) => ({ kind: 'drawing' as const, key: s.key === s.id ? s.no : `${s.no}-${s.floor}`, sheetNo: s.no, title: NAMES[s.id] ?? s.title, floor: s.key === s.id ? 'All floors' : s.level ? 'First Floor' : 'Ground Floor' })));
  }, [projectId, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // the sheet on show, as a picture
  useEffect(() => {
    if (readable || !look) return;
    setPicture(null);
    const t = setTimeout(() => {
      try { const one = ONE_DRAWING.includes(sheet.id), v = (cropped && narrow && one ? generatePhoneDrawing : generateVectorDrawing)(sheet.type, layout, r, structure, boq, sheet.floor, undefined, furnished); setPicture({ of: sheet.key, uri: paintSheet(v, cropped || !narrow ? 2 : 1.5, cropped ? drawingArea(v, one) : undefined).toDataURL('image/png') }); } catch { setPicture({ of: sheet.key, uri: '' }); }
    }, 20);
    return () => clearTimeout(t);
  }, [readable, sheet, layout, r, structure, boq, look, cropped, narrow, furnished]);

  const project = studioProjectName(r, isOffice ? 'office_design' : undefined), tag = version?.sent ? `version ${version.no} ` : 'draft ';
  async function download(kind: 'pdf' | 'dxf') {
    setBusy(kind); setFailed(false);
    try {
      await new Promise((next) => setTimeout(next, 30)); // let the button show that it is working
      if (kind === 'pdf') await downloadVectorPDF(vectors, `${project} ${tag}drawings`, `${project}, ${tag}drawings`); else downloadCADSet(vectors, `${project} ${version?.sent ? `version ${version.no}` : 'draft'}`);
    } catch (e) { console.error('Download failed:', e); setFailed(true); }
    setBusy(null);
  }

  const rooms = useMemo(() => planFloor(layout, sheet.level, 0.06).rooms.map((x) => ({ ...x, area: (x.clear.w * x.clear.h) / 1e6 })).sort((a, b) => b.area - a.area), [layout, sheet.level]);
  const small = 'min-h-11 shrink-0 px-1 text-[15px] font-semibold underline underline-offset-4 hover:text-studio-brand disabled:text-[#667080] disabled:no-underline';
  const second = 'min-h-12 border-[1.5px] border-studio-brand px-[18px] text-base font-semibold hover:text-studio-brand disabled:text-[#667080]';

  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={office ? formatCostRange(office.total) : boq ? formatCostRange(boq.totalCost) : undefined} label={busy === 'pdf' ? 'Preparing…' : 'Download draft set'} onClick={() => download('pdf')} disabled={!ready || !!busy} />
      <ScreenTitle title={`${sheets.length} sheets, ready for your red pen`}><p>They all follow {letter ? `layout ${letter}` : 'the layout you chose'}. Review and complete each one before you issue it.</p>{version && <p className="mt-1 font-semibold">{version.sent ? `These are the drawings of ${sheetVersion(version).line.replace('Version', 'version')}${version.signedAt ? `, signed by your client on ${versionDay(version.signedAt)}` : ''}.` : `${sheetVersion(version).line}.`}</p>}</ScreenTitle>
      {failed && <p role="alert" className="border-b border-studio-ink px-4 py-3 font-semibold text-[#9E2F22] md:px-7">The files could not be made. Please try again.</p>}
      {undrawn.length > 0 && <p role="alert" className="border-b border-studio-ink px-4 py-3 font-semibold text-[#9E2F22] md:px-7">These sheets could not be drawn and are left out of the set: {undrawn.join(', ')}.</p>}
      <div className={`flex flex-1 flex-col ${readable ? 'lg:flex-row' : ''}`}>
        <section aria-label={sheet.name} className={`min-w-0 border-b border-studio-ink px-4 py-5 md:px-7 ${readable ? 'lg:flex-[2_1_440px] lg:border-b-0 lg:border-r' : ''}`}>
          <div className="flex flex-wrap items-end gap-x-5">
            <div className="min-w-0 flex-[1_1_100%] sm:flex-1"><LineSelect label="Sheet" value={String(at)} onChange={(e) => show(Number(e.target.value))} options={sheets.map((s, i) => ({ value: String(i), label: `${s.no}  ${s.name}` }))} /></div>
            <button type="button" className={small} disabled={at === 0} onClick={() => show(at - 1)}>Previous sheet</button>
            <button type="button" className={small} disabled={at === sheets.length - 1} onClick={() => show(at + 1)}>Next sheet</button>
          </div>
          {sheet.twoFloors && (
            <div role="group" aria-label="Floor" className="mt-3 flex flex-wrap gap-x-[30px]">
              {FLOORS.map((f, level) => {
                const on = sheet.level === level;
                return <button key={f} type="button" aria-pressed={on} onClick={() => show(sheets.findIndex((s) => s.type === sheet.type && s.level === level))} className={`min-h-[46px] py-2 text-[19px] md:text-[21px] ${on ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand'}`}><span className={on ? 'studio-picked' : ''}>{f}</span></button>;
              })}
            </div>
          )}
          <div className="mb-4 mt-2 flex flex-wrap items-center justify-between gap-x-6">
            <p className="text-studio-body">{sheet.id === 'workingPlan' ? `${FLOORS[sheet.level]} working plan. All dimensions in mm.` : cropped ? (zoom > 100 ? 'Swipe the drawing sideways to see the rest.' : 'The drawing only. Notes are on the full sheet.') : 'A3 sheet, as it prints.'}</p>
            <div className="flex flex-wrap items-center gap-x-4">
              {sheet.id === 'workingPlan' && <button type="button" className={small} onClick={() => { setFull(!full); setZoom(100); }}>{full ? 'See the plan' : 'See the full sheet'}</button>}
              {sheet.id !== 'workingPlan' && <button type="button" className={small} onClick={() => { setWhole(!whole); setZoom(startZoom(at, !whole)); }}>{whole ? 'See the drawing only' : 'See the full sheet'}</button>}
              {!readable && <>
                <button type="button" className={small} disabled={zoom <= 100} onClick={() => setZoom(zoom - 100)}>Smaller</button>
                <button type="button" className={small} disabled={zoom >= 400} onClick={() => setZoom(zoom + 100)}>Larger</button>
              </>}
            </div>
          </div>
          {readable ? <div className="max-w-[620px]"><PlanSketch layout={layout} facing={r.facing} floorIndex={sheet.level} sheet bare /></div>
            : picture?.of !== sheet.key ? <p role="status" className="py-16 text-center text-studio-body">Drawing the sheet…</p>
            : !picture.uri ? <p role="alert" className="py-16 text-center font-semibold text-[#9E2F22]">This sheet could not be drawn.</p>
            : <div tabIndex={0} role="group" aria-label={`${sheet.no}, scroll to see all of it`} className="overflow-x-auto border border-studio-line bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={picture.uri} alt={`${sheet.no} ${sheet.name}`} className="block h-auto max-w-none" style={{ width: `${zoom}%` }} />
              </div>}
        </section>
        <section aria-label="Sheet details" className={`flex min-w-0 flex-col ${readable ? 'lg:flex-[1_1_310px]' : 'lg:flex-1 lg:flex-row'}`}>
          <div className={`px-4 py-6 md:px-7 ${readable ? '' : 'lg:flex-[2_1_440px]'}`}>
            {sheet.id === 'workingPlan' ? (
              <table className="w-full border-collapse text-base tabular-nums">
                <caption className="pb-2 text-left font-bold">Clear room sizes in mm</caption>
                <thead><tr className="text-studio-body"><th scope="col" className="py-1.5 text-left font-medium">Room</th><th scope="col" className="py-1.5 text-right font-medium">Size</th><th scope="col" className="py-1.5 pl-3 text-right font-medium">m²</th></tr></thead>
                <tbody>{rooms.map((x) => <tr key={x.id} className="border-t border-studio-line"><td className="py-[7px] pr-2">{x.name}</td><td className="whitespace-nowrap py-[7px] text-right">{x.clear.w} × {x.clear.h}</td><td className="py-[7px] pl-3 text-right">{x.area.toFixed(1)}</td></tr>)}</tbody>
              </table>
            ) : (<><h2 className="!text-[17px] font-bold !tracking-normal">About this sheet</h2><p className="mt-2 text-base text-studio-body">{OWN_NOTES[sheet.id] ?? sheetNotes(r)[sheet.id]}</p></>)}
            {onLookChange && LOOKS.includes(sheet.id) && <div className="mt-5"><ElevationLookPicker seed={layout.designSeed} onChange={onLookChange} /></div>}
            <p className="mt-6 text-studio-body">{CAD_RULE} DXF opens at true size in AutoCAD, BricsCAD and LibreCAD, so you can set the final scale there.</p>
            <button type="button" className={`mt-3 ${second}`} onClick={() => download('dxf')} disabled={!ready || !!busy}>{busy === 'dxf' ? 'Preparing…' : 'Download DXF files'}</button>
          </div>
          <div className={`mt-auto border-t border-studio-ink ${readable ? '' : 'lg:mt-0 lg:flex-[1_1_310px] lg:border-l lg:border-t-0'}`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-studio-ink px-4 py-3.5 md:px-7">
              {practice ? <b className="min-w-0 break-words text-xl">{practice}</b> : <button type="button" onClick={onBusiness} className="min-h-6 text-left text-xl font-bold underline underline-offset-4 hover:text-studio-brand">Add your practice name</button>}<span>Draft</span>
            </div>
            <p className="border-b border-studio-ink px-4 py-3 md:px-7">{project}<br /><span className="text-studio-body">{r.plotWidthFt} × {r.plotDepthFt} ft plot, {cityToday(r.city)}</span></p>
            <div className="grid grid-cols-2"><p className="border-r border-studio-ink px-4 py-3 md:px-7">Sheet<br /><b>{sheet.no}</b></p><p className="px-4 py-3">Checked by<br /><b>Not yet</b></p></div>
          </div>
        </section>
      </div>
    </div>
  );
}
