'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Layout, ProjectRequirements, BOQ } from '../types';
import {
  Layers, Grid3x3, ArrowUpDown, Building, Shovel, Columns3,
  BarChart3, BrickWall, Zap, Droplets, Grid2x2, Ruler, Download,
  Footprints, Container, ShieldCheck, Pipette, Sparkles, Loader2, Map as MapIcon,
  CheckCircle2, PlayCircle, ZoomIn, ZoomOut, RotateCcw
} from 'lucide-react';
import { applyTextOverlay, OVERLAY_DRAWING_TYPES } from '../utils/textOverlay';
import { toOverlayData, type StructuralOverlayData } from '../utils/textOverlay';
import { authFetch } from '@/utils/authFetch';
import { getCachedDrawing, setCachedDrawing, getAllCachedDrawings, clearCachedDrawings, migrateFromLocalStorage } from '../utils/drawingCache';
import { buildDrawingPrompt, DrawingType as ApiDrawingType, StructuralPromptData, type DesignSeed } from '../utils/drawingPrompts';
import ElevationLookPicker from './ElevationLookPicker';
import { generateProgrammaticDrawing, PROGRAMMATIC_TYPES, sheetNumber } from '../utils/drawingEngine';
import { tagToProject } from '@/utils/projectAssetsClient';
import { useActiveProjectId } from '@/utils/activeProject';
import { useSheetStyle } from '@/hooks/useSheetStyle';
import { buildingSheets, downloadVectorPDF, downloadCADSet } from '../utils/drawingSetExport';
import { isOfficeLayout } from '../utils/officeServices';

interface Props {
  onDrawingGenerated?: (drawingType: string) => void;
  layout: Layout;
  requirements: ProjectRequirements;
  boq?: BOQ | null;
  structuralResult?: any;
  bbsResult?: any;
  statusBadge?: React.ReactNode;
  /** Called when the customer picks a different elevation look; the parent stores it on the layout. */
  onLookChange?: (seed: DesignSeed) => void;
}

export type DrawingType =
  | 'workingPlan'
  | 'doorWindow'
  | 'excavation'
  | 'foundation'
  | 'rccDetail'
  | 'section'
  | 'elevation'
  | 'reinforcement'
  | 'barBending'
  | 'brickwork'
  | 'electrical'
  | 'plumbing'
  | 'tiling'
  | 'footingDetail'
  | 'staircase'
  | 'waterTank'
  | 'waterproofing'
  | 'stp'
  | 'sitePlan'
  | 'terracePlan'
  | 'sideElevation'
  | 'coverSheet'
  | 'sectionBB'
  | 'wetAreas'
  | 'typicalDetails'
  | 'officeFurniture'
  | 'hvac'
  | 'fireSafety';

/* Map internal drawing types to API drawing types */
export const aiDrawingMap: Record<DrawingType, string> = {
  workingPlan: 'working_plan',
  doorWindow: 'door_window_schedule',
  excavation: 'excavation',
  foundation: 'column_layout',
  footingDetail: 'footing_detail',
  rccDetail: 'beam_slab',
  reinforcement: 'column_detail',
  barBending: 'bar_bending',
  section: 'section_aa',
  elevation: 'front_elevation',
  brickwork: 'brickwork_detail',
  electrical: 'electrical',
  plumbing: 'plumbing',
  staircase: 'staircase_detail',
  waterTank: 'water_tank',
  waterproofing: 'waterproofing',
  stp: 'stp_detail',
  tiling: 'tiling_layout',
  sitePlan: 'site_plan',
  terracePlan: 'terrace_plan',
  sideElevation: 'side_elevation',
  coverSheet: 'cover_sheet',
  sectionBB: 'section_bb',
  wetAreas: 'wet_areas',
  typicalDetails: 'typical_details',
  officeFurniture: 'office_furniture',
  hvac: 'hvac',
  fireSafety: 'fire_safety',
};

/* Drawing types that differ between Ground Floor and First Floor and need separate generation/caching */
const FLOOR_SPECIFIC: DrawingType[] = ['workingPlan', 'electrical', 'plumbing', 'tiling', 'brickwork', 'officeFurniture', 'hvac', 'fireSafety'];
/** Shown only for office buildings. */
const OFFICE_ONLY: DrawingType[] = ['officeFurniture', 'hvac', 'fireSafety'];

/** What each sheet shows. */
export const sheetNotes = (requirements: ProjectRequirements): Record<DrawingType, string> => ({
    excavation: 'Trench excavation layout with depths, bench mark, center line pegs, and earth removal volume. Trench width: 1800mm (1200mm footing + 300mm working space each side).',
    foundation: 'Foundation layout: the adopted system (isolated pads, combined footings or raft — chosen from footing overlap, SBC and soil type), column marks, plinth beams and a foundation schedule.',
    footingDetail: 'Foundation details for the adopted system: section and plan with bottom/top mesh, PCC bed, column starters, founding level and the soil caution where it applies.',
    rccDetail: 'RCC beam & slab layout: every beam marked (FB/RB) on its real line with a beam schedule — size, bottom, continuous top and extra top bars over supports, stirrups — and slab marks with thickness and span type.',
    workingPlan: 'Dimensioned working plan from the locked plan: wall-face, opening and overall dimension strings, column grid, door/window marks, room sizes and areas, floor levels and section marker.',
    doorWindow: 'Door, window and ventilator schedule: marks, sizes, sills, lintel levels, materials and counts per floor (matching the BOQ), with type elevations at 1:50.',
    reinforcement: 'Column schedule by type for each storey with sections at 1:10, and the typical continuous beam detail with bar zones and sections at support and mid-span.',
    barBending: 'Bar Bending Schedule per IS 2502. All members quantified with bar mark, diameter, shape code, cutting length, and total weight.',
    section: `Cross-section through the stair: foundation at the assumed founding depth, RCC frame, slabs, stair flights, parapet and stair head room. Plinth 450 mm; floor-to-floor 3000 mm.`,
    elevation: `Front elevation as seen from the road (${requirements.facing} facing): openings, sills and chajjas from the locked plan, plinth, slab bands, parapet, stair head room and overhead tank.`,
    coverSheet: 'Cover sheet: project data, drawing register (every sheet with number and revision), general notes, codes and abbreviations.',
    sectionBB: 'Section 2–2 from the road to the rear through the largest room: foundations cut, plinth, walls and openings cut, slabs and beams, levels and room depths.',
    wetAreas: 'Toilet and kitchen enlargements at 1:25 / 1:50: fixture set-out from the plumbing layout, counter, sink and hob, and the toilet service-wall elevation with tile height.',
    officeFurniture: 'Whole-floor furniture: every room furnished with the same placement as its interior sheets — workstation clusters, cabins, meeting rooms, reception, toilet cubicles — with a furniture count.',
    hvac: 'HVAC: cooling load room by room (TR), ceiling cassettes and wall units, exhaust fans, refrigerant routes to the riser and VRV outdoor units on the terrace. Counts equal the fit-out BOQ.',
    fireSafety: 'Fire safety and escape: sprinklers, smoke detectors, extinguishers, call points, hooters, exit signs, emergency lights, hose reel, escape routes and the NBC travel-distance check. Counts equal the fit-out BOQ.',
    typicalDetails: 'Typical details: lintel & chajja (1:10), plinth / DPC / plinth protection, stair railing and parapet coping with roof upstand (1:20).',
    sideElevation: 'Left, right and rear elevations at one common scale, each as seen from outside that side: openings from the locked plan, levels, stair head room and overhead tank.',
    sitePlan: 'Site plan: plot, setbacks (required vs provided), building footprint, main gate, parking, sump, manhole, rain-water pipes and an area statement (coverage, built-up, FSI) matching the planner and BOQ.',
    terracePlan: 'Terrace / roof plan: parapet, stair head room with door, overhead tank(s) sized as in the BOQ, falls to the four rain-water pipes and a terrace schedule.',
    brickwork: 'Masonry layout from the locked plan: 230 mm external and 115 mm internal walls, balcony railings, openings with lintels, wall lengths and masonry quantities matching the BOQ.',
    electrical: 'Electrical layout from the locked plan: room-wise light, fan, exhaust, socket, 16A and AC points, switch boards, DB and circuit runs, with a point schedule matching the BOQ.',
    plumbing: 'Plumbing layout from the locked plan: WC, basin, shower, sink and floor traps in each wet room, supply from the OHT, SWR drainage, stacks, inspection chambers, sump and RWPs, with a fixture schedule matching the BOQ.',
    tiling: 'Tiling layout from the locked plan: room-wise floor tiles, bath wall tiles, kitchen counter and dado, stair granite, with areas matching the BOQ.',
    staircase: 'Dog-leg staircase detail: section and plan views with tread/riser dimensions, waist slab, handrail, landing, reinforcement per IS 456 / NBC 2016.',
    waterTank: 'Underground sump and overhead tank details: section views with reinforcement, inlet/outlet pipes, waterproof coating, capacity calculations per IS 3370.',
    waterproofing: 'Waterproofing details for roof terrace (APP membrane + brick bat coba) and bathroom (sunken floor + membrane) per IS 3067 / NBC Part 7.',
    stp: 'Sewage Treatment Plant layout: bar screen, settling tank, anaerobic baffled reactor, filter media, chlorination chamber with flow direction per CPCB / NBC Part 9.',
});

export const WorkingDrawings: React.FC<Props> = ({ layout, requirements, boq, onDrawingGenerated, structuralResult, bbsResult, statusBadge, onLookChange }) => {
  const structuralOverlay = useMemo(() => {
    if (!structuralResult) return undefined;
    try {
      return toOverlayData(structuralResult);
    } catch {
      return undefined;
    }
  }, [structuralResult]);

  const structuralPromptData = useMemo<StructuralPromptData | undefined>(() => {
    if (!structuralResult) return undefined;
    try {
      const col = structuralResult.columns?.[0];
      const beam = structuralResult.beams?.[0];
      const slab = structuralResult.slabs?.[0];
      const ftg = structuralResult.foundations?.[0];
      return {
        columnWidthMm: col?.widthMm ?? 230,
        columnDepthMm: col?.depthMm ?? 300,
        beamWidthMm: beam?.widthMm ?? 230,
        beamDepthMm: beam?.depthMm ?? 400,
        slabThicknessMm: slab?.thicknessMm ?? 150,
        concreteGrade: structuralResult.parameters?.concreteGrade ?? 'M25',
        steelGrade: structuralResult.parameters?.steelGrade ?? 'Fe500D',
        footingSizeMm: ftg?.widthMm ?? 1200,
        footingDepthMm: ftg?.depthMm ?? 1500,
        sbc: structuralResult.parameters?.sbc ?? structuralResult.cityData?.defaultSBC_kNm2 ?? 150,
        seismicZone: structuralResult.cityData?.seismicZone ?? 'III',
        soilType: structuralResult.cityData?.soilType ?? 'Medium',
        waistSlabThicknessMm: structuralResult.staircase?.waistSlabThicknessMm ?? 150,
        totalSteelMT: (structuralResult.summary?.totalSteelKg ?? 2800) / 1000,
      };
    } catch { return undefined; }
  }, [structuralResult]);

  const mergedStructuralData = useMemo(() => {
    if (!structuralResult) return undefined;
    const merged = { ...structuralResult };
    if (bbsResult?.entries) {
      merged.bbsEntries = bbsResult.entries;
      merged.bbsSummary = bbsResult.summary;
    }
    return merged;
  }, [structuralResult, bbsResult]);

  const [activeDrawing, setActiveDrawing] = useState<DrawingType>('workingPlan');
  const [zoom, setZoom] = useState(100);
  const [selectedFloor, setSelectedFloor] = useState<'GF' | 'FF'>('GF');
  // The full grouped sheet list is shown until something is generated, then tucked behind 'All sheets'.
  const [showAllSheets, setShowAllSheets] = useState(false);
  const [aiImages, setAiImages] = useState<Record<string, string>>({});
  const [aiLoading, setAiLoading] = useState<string | null>(null);
  // Every sheet that is being generated right now, so each one shows its own status.
  const [loadingSheets, setLoadingSheets] = useState<Set<string>>(new Set());
  const markLoading = useCallback((t: string) => {
    setLoadingSheets(prev => (prev.has(t) ? prev : new Set(prev).add(t)));
    setAiLoading(t);
  }, []);
  const markDone = useCallback((t: string) => {
    setLoadingSheets(prev => { if (!prev.has(t)) return prev; const n = new Set(prev); n.delete(t); return n; });
    setAiLoading(cur => (cur === t ? null : cur));
  }, []);
  const [aiError, setAiError] = useState<string | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const { key: look } = useSheetStyle();
  const drawingsStorageKey = `neevv-drawings-v4-${requirements.plotWidthFt}x${requirements.plotDepthFt}-${layout.designSeed?.seedId || layout.id || 'default'}-${requirements.city || 'city'}${look.startsWith('studio') ? `-${look}` : ''}`; // a new logo is a new picture of every sheet

  const saveDrawingToCache = useCallback(async (cacheKey: string, imageData: string) => {
    try {
      await setCachedDrawing(drawingsStorageKey + ':' + cacheKey, imageData);
    } catch (e) {
      console.warn('Failed to save drawing to cache:', e);
    }
  }, [drawingsStorageKey]);

  /* Load cached drawings for this project on mount */
  useEffect(() => {
    const loadCache = async () => {
      setAiImages({}); // a different look is a different set of drawings
      // One-time migration from localStorage to IndexedDB
      await migrateFromLocalStorage('neevv-drawings-');
      try {
        const cached = await getAllCachedDrawings(drawingsStorageKey + ':');
        if (Object.keys(cached).length > 0) {
          // Strip the storage prefix from keys for internal state
          const cleaned: Record<string, string> = {};
          for (const [k, v] of Object.entries(cached)) {
            cleaned[k.replace(drawingsStorageKey + ':', '')] = v as string;
          }
          setAiImages(cleaned);
          // Notify parent about cached drawings so verification tracks them
          Object.keys(cleaned).forEach(key => onDrawingGenerated?.(key));
        }
      } catch (e) {
        console.warn('Failed to load drawings from cache:', e);
      }
    };
    loadCache();
  }, [drawingsStorageKey]);

  const isMultiFloor = (requirements?.floors?.length || layout?.floors?.length || 1) > 1;
  const office = useMemo(() => isOfficeLayout(layout), [layout]);

  /* Cache key: floor-specific drawings get a separate key per floor, shared drawings don't */
  const getCacheKey = useCallback((dt: DrawingType, floor: 'GF' | 'FF') => {
    return FLOOR_SPECIFIC.includes(dt) ? `${dt}-${floor}` : dt;
  }, []);

  /* ---------- Single drawing generation ---------- */
  const generateSingle = useCallback(async (drawingType: DrawingType) => {
    const aiType = aiDrawingMap[drawingType];
    if (!aiType) return;

    const cacheKey = getCacheKey(drawingType, selectedFloor);

    markLoading(drawingType);
    setAiError(null);
    try {
      // Use programmatic engine for coordinated drawing types (no AI, instant, accurate)
      const apiType = aiDrawingMap[drawingType];
      if (apiType && (PROGRAMMATIC_TYPES as readonly string[]).includes(apiType)) {
        const dataUri = generateProgrammaticDrawing(apiType, layout, requirements, mergedStructuralData, boq || null, FLOOR_SPECIFIC.includes(drawingType) ? selectedFloor : undefined);
        if (dataUri) {
          setAiImages(prev => ({ ...prev, [cacheKey]: dataUri }));
          saveDrawingToCache(cacheKey, dataUri);
          onDrawingGenerated?.(cacheKey);
          markDone(drawingType);
          return;
        }
      }
      const res = await authFetch('/api/generate-drawing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: buildDrawingPrompt(aiType as ApiDrawingType, layout, requirements, FLOOR_SPECIFIC.includes(drawingType) ? selectedFloor : undefined, layout.designSeed, structuralPromptData),
          drawingType: aiType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `neevv Generation Pro: Drawing generation failed (${res.status})`);
      }
      const img = data.imageDataUri;
      if (img) {
        // Apply programmatic text overlay for numeric drawings
        let finalImg = img;
        if ((OVERLAY_DRAWING_TYPES as readonly string[]).includes(drawingType) && boq) {
          try {
            finalImg = await applyTextOverlay(img, drawingType, layout, boq, selectedFloor, structuralOverlay);
          } catch (e) {
            console.warn('Text overlay failed, using raw AI image:', e);
          }
        }
        setAiImages(prev => {
          const updated = { ...prev, [cacheKey]: finalImg };
          return updated;
        });
        saveDrawingToCache(cacheKey, finalImg);
        // Report the floor-qualified cache key (e.g. "electrical-FF"), not the bare
        // drawing type, so verification can tell Ground Floor and First Floor
        // generations of the same floor-specific drawing type apart.
        onDrawingGenerated?.(cacheKey);
      } else {
        throw new Error('No image in response from neevv Generation Pro');
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Generation failed';
      console.error('AI generation error:', e);
      setAiError(msg);
    } finally {
      markDone(drawingType);
    }
  }, [markLoading, markDone, layout, requirements, boq, selectedFloor, mergedStructuralData, structuralOverlay, structuralPromptData, getCacheKey, saveDrawingToCache, onDrawingGenerated]);

  /* ---------- Click handler for generate button ---------- */
  const handleGenerate = useCallback((drawingType: DrawingType) => {
    const cacheKey = getCacheKey(drawingType, selectedFloor);
    // If already cached, just view it
    if (aiImages[cacheKey]) {
      setActiveDrawing(drawingType);
      return;
    }
    generateSingle(drawingType);
  }, [aiImages, generateSingle, getCacheKey, selectedFloor]);

  /* ---------- Generate All ---------- */
  const generateAll = useCallback(async () => {
    setGeneratingAll(true);
    setAiError(null);
    const allTypes = (Object.keys(aiDrawingMap) as DrawingType[]).filter(t => office || !OFFICE_ONLY.includes(t));

    const genOne = async (dt: DrawingType, floor: 'GF' | 'FF') => {
      setSelectedFloor(floor);
      const cacheKey = getCacheKey(dt, floor);
      if (aiImages[cacheKey]) return; // Skip cached

      markLoading(dt);
      setActiveDrawing(dt);
      try {
        // Use programmatic engine for coordinated drawing types
        const apiTypeForGen = aiDrawingMap[dt];
        if (apiTypeForGen && (PROGRAMMATIC_TYPES as readonly string[]).includes(apiTypeForGen)) {
          const dataUri = generateProgrammaticDrawing(apiTypeForGen, layout, requirements, mergedStructuralData, boq || null, FLOOR_SPECIFIC.includes(dt) ? floor : undefined);
          if (dataUri) {
            setAiImages(prev => ({ ...prev, [cacheKey]: dataUri }));
            saveDrawingToCache(cacheKey, dataUri);
            onDrawingGenerated?.(cacheKey);
            markDone(dt);
            return;
          }
        }
        const res = await authFetch('/api/generate-drawing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: buildDrawingPrompt(aiDrawingMap[dt] as ApiDrawingType, layout, requirements, FLOOR_SPECIFIC.includes(dt) ? floor : undefined, layout.designSeed, structuralPromptData),
            drawingType: aiDrawingMap[dt],
          }),
        });
        const data = await res.json();
        if (data.success && data.imageDataUri) {
          let finalImg = data.imageDataUri;
          if ((OVERLAY_DRAWING_TYPES as readonly string[]).includes(dt) && boq) {
            try {
              finalImg = await applyTextOverlay(finalImg, dt, layout, boq, floor, structuralOverlay);
            } catch (e) {
              console.warn('Text overlay failed, using raw AI image:', e);
            }
          }
          setAiImages(prev => {
            const updated = { ...prev, [cacheKey]: finalImg };
            return updated;
          });
          saveDrawingToCache(cacheKey, finalImg);
          onDrawingGenerated?.(cacheKey);
        }
      } catch {
        // Continue to next drawing
      } finally {
        markDone(dt);
      }
    };

    for (const dt of allTypes) {
      await genOne(dt, 'GF');
    }
    if (isMultiFloor) {
      for (const dt of FLOOR_SPECIFIC.filter(t => office || !OFFICE_ONLY.includes(t))) {
        await genOne(dt, 'FF');
      }
    }

    setAiLoading(null);
    setSelectedFloor('GF');
    setGeneratingAll(false);
  }, [aiImages, layout, requirements, boq, mergedStructuralData, structuralOverlay, structuralPromptData, isMultiFloor, getCacheKey, saveDrawingToCache, onDrawingGenerated]);

  /* ---------- Vector PDF and CAD (DXF) of the whole set, straight from the engine ---------- */
  const [vecBusy, setVecBusy] = useState<null | 'pdf' | 'cad'>(null);
  const exportVector = async (kind: 'pdf' | 'cad') => {
    setVecBusy(kind); setExportError(null);
    try {
      await new Promise(r => setTimeout(r, 30)); // let the button show its busy state
      const sheets = buildingSheets(layout, requirements, mergedStructuralData, boq || null);
      const name = `neevv-${requirements.plotWidthFt}x${requirements.plotDepthFt}-${layout.name || 'plan'}`;
      if (kind === 'pdf') await downloadVectorPDF(sheets, name, `${layout.name || 'neevv'} — working drawings`);
      else downloadCADSet(sheets, name);
    } catch (e: unknown) {
      setExportError(e instanceof Error ? e.message : 'Export failed');
    } finally { setVecBusy(null); }
  };

  /* ---------- Download single image ---------- */
  const downloadImage = (drawingType: DrawingType) => {
    const cacheKey = getCacheKey(drawingType, selectedFloor);
    const dataUri = aiImages[cacheKey];
    if (!dataUri) return;
    const link = document.createElement('a');
    link.href = dataUri;
    link.download = `neevv-${cacheKey.replace(/([A-Z])/g, '-$1').toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const generatedCount = Object.keys(aiImages).length;
  const shownTypes = (Object.keys(aiDrawingMap) as DrawingType[]).filter(t => office || !OFFICE_ONLY.includes(t));
  const totalDrawings = shownTypes.length + (isMultiFloor ? FLOOR_SPECIFIC.filter(t => office || !OFFICE_ONLY.includes(t)).length : 0);

  const tabs: { id: DrawingType; label: string; icon: React.ReactNode; group: string }[] = [
    { id: 'coverSheet', label: 'Cover & Register', icon: <Layers size={12} />, group: 'Architecture' },
    { id: 'sitePlan', label: 'Site Plan', icon: <MapIcon size={12} />, group: 'Architecture' },
    { id: 'workingPlan', label: 'Working Plan', icon: <Ruler size={12} />, group: 'Architecture' },
    { id: 'terracePlan', label: 'Terrace Plan', icon: <Layers size={12} />, group: 'Architecture' },
    { id: 'doorWindow', label: 'Door & Window Schedule', icon: <Columns3 size={12} />, group: 'Architecture' },
    { id: 'excavation', label: 'Excavation', icon: <Shovel size={12} />, group: 'Site' },
    { id: 'foundation', label: 'Foundation Layout', icon: <Grid3x3 size={12} />, group: 'Structure' },
    { id: 'footingDetail', label: 'Foundation Detail', icon: <Layers size={12} />, group: 'Structure' },
    { id: 'rccDetail', label: 'RCC Slab/Beam', icon: <Layers size={12} />, group: 'Structure' },
    { id: 'reinforcement', label: 'Column Schedule', icon: <Ruler size={12} />, group: 'Structure' },
    { id: 'barBending', label: 'BBS', icon: <BarChart3 size={12} />, group: 'Structure' },
    { id: 'section', label: 'Section 1-1', icon: <ArrowUpDown size={12} />, group: 'Architecture' },
    { id: 'sectionBB', label: 'Section 2-2', icon: <ArrowUpDown size={12} />, group: 'Architecture' },
    { id: 'wetAreas', label: 'Toilet & Kitchen', icon: <Droplets size={12} />, group: 'Architecture' },
    { id: 'typicalDetails', label: 'Typical Details', icon: <Ruler size={12} />, group: 'Finishes' },
    { id: 'elevation', label: 'Front Elevation', icon: <Building size={12} />, group: 'Architecture' },
    { id: 'sideElevation', label: 'Side & Rear Elevations', icon: <Building size={12} />, group: 'Architecture' },
    { id: 'brickwork', label: 'Brickwork', icon: <BrickWall size={12} />, group: 'Finishes' },
    { id: 'electrical', label: 'Electrical', icon: <Zap size={12} />, group: 'MEP' },
    { id: 'plumbing', label: 'Plumbing', icon: <Droplets size={12} />, group: 'MEP' },
    { id: 'tiling', label: 'Tiling', icon: <Grid2x2 size={12} />, group: 'Finishes' },
    { id: 'staircase', label: 'Staircase', icon: <Footprints size={12} />, group: 'Structure' },
    { id: 'waterTank', label: 'Water Tank', icon: <Container size={12} />, group: 'MEP' },
    { id: 'waterproofing', label: 'Waterproofing', icon: <ShieldCheck size={12} />, group: 'Finishes' },
    { id: 'stp', label: 'STP', icon: <Pipette size={12} />, group: 'MEP' },
    ...(office ? [
      { id: 'officeFurniture' as DrawingType, label: 'Office Furniture', icon: <Columns3 size={12} />, group: 'Office' },
      { id: 'hvac' as DrawingType, label: 'HVAC', icon: <Container size={12} />, group: 'Office' },
      { id: 'fireSafety' as DrawingType, label: 'Fire Safety & Escape', icon: <ShieldCheck size={12} />, group: 'Office' },
    ] : []),
  ];

  /* every sheet produced is filed in the project's drawing register (number, title, floor) */
  const projectId = useActiveProjectId();
  const taggedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!projectId) return;
    const fresh = Object.keys(aiImages).filter(k => !taggedRef.current.has(`${projectId}|${k}`));
    if (!fresh.length) return;
    tagToProject(...fresh.map(k => {
      taggedRef.current.add(`${projectId}|${k}`);
      const [dt, fl] = k.split('-') as [DrawingType, string | undefined];
      const engineType = aiDrawingMap[dt] ?? dt, level = fl === 'FF' ? 1 : 0;
      let no = ''; try { no = sheetNumber(engineType, level); } catch { /* unknown type */ }
      const title = tabs.find(t => t.id === dt)?.label ?? dt;
      return { kind: 'drawing' as const, key: no ? `${no}${fl ? `-${fl}` : ''}` : k, sheetNo: no || undefined, title, floor: fl === 'FF' ? 'First Floor' : fl === 'GF' ? 'Ground Floor' : 'All floors' };
    }));
  }, [aiImages, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = ['Architecture', 'Site', 'Structure', 'Finishes', 'MEP', ...(office ? ['Office'] : [])];
  // Presentation only: one colour per discipline so the sheet groups are easy to tell apart.
  const GROUP_TEXT: Record<string, string> = {
    Architecture: 'text-amber-700',
    Site: 'text-emerald-700',
    Structure: 'text-sky-700',
    Finishes: 'text-rose-700',
    MEP: 'text-teal-700',
    Office: 'text-gray-700',
  };

  const descriptions = sheetNotes(requirements);

  const cacheKey = getCacheKey(activeDrawing, selectedFloor);
  const activeImage = aiImages[cacheKey];
  const isLoadingCurrent = aiLoading === activeDrawing;
  const isLoadingOther = !!aiLoading && aiLoading !== activeDrawing;
  const activeTab = tabs.find(t => t.id === activeDrawing);
  const loadingTab = aiLoading ? tabs.find(t => t.id === aiLoading) : null;

  // Sheet order as the sheet list shows it, used by the previous and next buttons.
  const orderedTabs = groups.flatMap(g => tabs.filter(t => t.group === g));
  const sheetIndex = Math.max(0, orderedTabs.findIndex(t => t.id === activeDrawing));
  const stepSheet = (dir: 1 | -1) => setActiveDrawing(orderedTabs[(sheetIndex + dir + orderedTabs.length) % orderedTabs.length].id);

  return (
    <div className="flex flex-col h-full bg-sand relative">
      {/* Top bar: current sheet, status and everything else behind the menu */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 bg-white">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-900 truncate">{activeTab?.label || activeDrawing}</div>
          <div className="text-[11px] text-gray-500 truncate">
            {generatedCount} of {totalDrawings} ready
            {isMultiFloor && FLOOR_SPECIFIC.includes(activeDrawing) && ` · ${selectedFloor === 'GF' ? 'Ground floor' : 'First floor'}`}
          </div>
        </div>
        {statusBadge}
        <button className={`btn btn-sm ${showAllSheets ? 'btn-primary' : 'btn-outline'}`} onClick={() => setShowAllSheets(v => !v)}>
          {showAllSheets ? 'Close sheets' : 'All sheets'}
        </button>
        <details className="relative">
          <summary className="list-none cursor-pointer btn btn-sm btn-ghost px-3" aria-label="Drawing actions">⋯</summary>
          <div className="absolute right-0 z-30 mt-1 w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg space-y-3 text-xs text-gray-700">
            <button className={`btn btn-sm btn-accent w-full gap-1 ${generatingAll ? 'btn-disabled' : ''}`} onClick={generateAll} disabled={generatingAll}>
              {generatingAll ? (<><Loader2 size={12} className="animate-spin" /> Generating All...</>) : (<><PlayCircle size={12} /> Generate All</>)}
            </button>
            <div className="flex items-center gap-1">
              <span className="mr-auto">Zoom</span>
              <button className="btn btn-xs btn-ghost" onClick={() => setZoom(z => Math.max(50, z - 25))}><ZoomOut size={12} /></button>
              <span className="font-mono w-10 text-center">{zoom}%</span>
              <button className="btn btn-xs btn-ghost" onClick={() => setZoom(z => Math.min(200, z + 25))}><ZoomIn size={12} /></button>
              <button className="btn btn-xs btn-ghost" onClick={() => setZoom(100)}><RotateCcw size={10} /></button>
            </div>
            {activeImage && (
              <button className="btn btn-sm btn-outline w-full gap-1" onClick={() => downloadImage(activeDrawing)}>
                <Download size={12} /> Save this image
              </button>
            )}
            {onLookChange && !office && (
              <div>
                <div className="mb-1 text-[11px] text-gray-500">Outside look</div>
                <ElevationLookPicker seed={layout.designSeed} onChange={onLookChange} />
              </div>
            )}
            <div className="border-t border-gray-200 pt-3 space-y-2">
              {exportError && <div className="text-[10px] font-mono text-red-600">{exportError}</div>}
              <button className={`btn btn-sm w-full gap-1 ${vecBusy ? 'btn-disabled' : 'btn-primary'}`} onClick={() => exportVector('pdf')} disabled={!!vecBusy}
                title="All sheets in one PDF, sharp at any zoom, prints to scale on A3">
                {vecBusy === 'pdf' ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} Download PDF
              </button>
              <p className="text-[11px] text-gray-500">For architects and engineers: CAD files of every sheet (DXF). Open in AutoCAD, BricsCAD or LibreCAD.</p>
              <button className={`btn btn-sm w-full gap-1 ${vecBusy ? 'btn-disabled' : 'btn-outline'}`} onClick={() => exportVector('cad')} disabled={!!vecBusy}>
                {vecBusy === 'cad' ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} Download CAD files (.zip)
              </button>
            </div>
          </div>
        </details>
      </div>

      {/* Floor switch, only for sheets that differ per floor */}
      {isMultiFloor && FLOOR_SPECIFIC.includes(activeDrawing) && (
        <div className="flex gap-2 px-3 py-2 border-b border-gray-200 bg-gray-50" role="group" aria-label="Floor">
          {(['GF', 'FF'] as const).map(f => (
            <button key={f} className={`btn btn-sm flex-1 ${selectedFloor === f ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSelectedFloor(f)}>
              {f === 'GF' ? 'Ground floor' : 'First floor'}
            </button>
          ))}
        </div>
      )}

      {/* Generated sheets, one tap away */}
      {generatedCount > 0 && !showAllSheets && (
        <div className="flex gap-2 overflow-x-auto px-3 py-2 border-b border-gray-200 bg-white">
          {orderedTabs.filter(t => !!aiImages[getCacheKey(t.id, selectedFloor)]).map(t => (
            <button
              key={t.id}
              className={`btn btn-xs shrink-0 gap-1 ${activeDrawing === t.id ? 'btn-primary' : 'btn-success btn-outline'}`}
              onClick={() => setActiveDrawing(t.id)}
            >
              <CheckCircle2 size={10} /> {t.label}
            </button>
          ))}
        </div>
      )}

      {/* All drawings: a popup above the sheet navigator, so ‹ and › still work while it is open */}
      {showAllSheets && (
        <>
          <div className="absolute inset-x-0 top-0 bottom-16 z-30 bg-black/20" onClick={() => setShowAllSheets(false)} />
          <div className="absolute inset-x-0 bottom-16 z-40 max-h-[62%] flex flex-col bg-white rounded-t-2xl shadow-2xl border-t border-gray-200">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900">All drawings</div>
                <div className="text-[11px] text-gray-500">{generatedCount} of {totalDrawings} ready{loadingSheets.size > 0 ? ` · ${loadingSheets.size} in progress` : ''}</div>
              </div>
              <button className="btn btn-sm btn-ghost btn-square" onClick={() => setShowAllSheets(false)} aria-label="Close">✕</button>
            </div>
            <div className="overflow-y-auto pb-2">
              {groups.map(g => {
                const groupTabs = tabs.filter(t => t.group === g);
                return (
                  <div key={g}>
                    <div className={`px-4 pt-3 pb-1 text-[10px] font-bold uppercase tracking-widest ${GROUP_TEXT[g] ?? 'text-gray-400'}`}>{g}</div>
                    {groupTabs.map(t => {
                      const isReady = !!aiImages[getCacheKey(t.id, selectedFloor)];
                      const isBusy = loadingSheets.has(t.id);
                      const isCurrent = activeDrawing === t.id;
                      return (
                        <div key={t.id} className={`flex items-center gap-2 px-4 py-2 border-b border-gray-100 ${isCurrent ? 'bg-emerald-50' : ''}`}>
                          <button className="flex-1 min-w-0 text-left" onClick={() => { setActiveDrawing(t.id); setShowAllSheets(false); }}>
                            <div className="text-sm font-medium text-gray-900 truncate">{t.label}</div>
                            <div className="text-[11px] text-gray-500 truncate">{isCurrent ? 'Open now' : 'Tap to open'}</div>
                          </button>
                          {isBusy ? (
                            <span className="badge badge-info gap-1 text-[11px] whitespace-nowrap"><Loader2 size={10} className="animate-spin" /> Generating…</span>
                          ) : isReady ? (
                            <>
                              <span className="badge badge-success gap-1 text-[11px] whitespace-nowrap"><CheckCircle2 size={10} /> Ready</span>
                              <button className="btn btn-xs btn-outline whitespace-nowrap" onClick={() => generateSingle(t.id)}>Regenerate</button>
                            </>
                          ) : (
                            <>
                              <span className="badge badge-ghost text-[11px] whitespace-nowrap">Not made</span>
                              <button className="btn btn-xs btn-primary whitespace-nowrap" onClick={() => generateSingle(t.id)}>Generate</button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {aiError && !aiLoading && (
        <div className="px-3 py-1 text-[11px] text-red-600 bg-red-50 flex items-center gap-2">
          {aiError}
          <button className="btn btn-xs btn-error btn-outline ml-auto" onClick={() => generateSingle(activeDrawing)}>Retry</button>
        </div>
      )}

      {/* Canvas area */}
      <div className="flex-1 overflow-auto min-h-0 bg-sand p-2">
        {isLoadingCurrent ? (
          /* Loading state — this drawing is being generated */
          <div className="flex flex-col items-center justify-center h-full gap-4">
            <div className="relative">
              <Loader2 size={48} className="animate-spin text-primary" />
              <Sparkles size={16} className="absolute -top-1 -right-1 text-amber-500" />
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold text-gray-700">neevv drawing engine</p>
              <p className="text-sm text-gray-500 mt-1">
                Generating {activeTab?.label || activeDrawing}...
              </p>
              <p className="text-xs text-gray-400 mt-2">
                Drawn from your locked plan
              </p>
            </div>
          </div>
        ) : activeImage ? (
          /* Generated image */
          <div className="flex justify-center">
            <img
              src={activeImage}
              alt={activeTab?.label || activeDrawing}
              className="rounded shadow-lg bg-white"
              style={{ width: zoom === 100 ? '100%' : `${zoom}%`, maxWidth: zoom === 100 ? '100%' : 'none', height: 'auto' }}
            />
          </div>
        ) : (
          /* Placeholder — Generate prompt */
          <div className="flex flex-col items-center justify-center h-full gap-4">
            <div className="w-24 h-24 rounded-2xl bg-gray-200 flex items-center justify-center">
              {activeTab?.icon ? React.cloneElement(activeTab.icon as React.ReactElement, { size: 40, className: 'text-gray-400' }) : <Layers size={40} className="text-gray-400" />}
            </div>
            <div className="text-center max-w-md">
              <h3 className="text-lg font-semibold text-gray-700">{activeTab?.label || activeDrawing}</h3>
              <p className="text-sm text-gray-500 mt-1">{descriptions[activeDrawing]}</p>
            </div>

            {/* Show status banner when another drawing is being generated in background */}
            {isLoadingOther && (
              <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 rounded-lg border border-blue-200">
                <Loader2 size={14} className="animate-spin text-blue-500" />
                <span className="text-xs text-blue-700">
                  Generating {loadingTab?.label || aiLoading} in background...
                </span>
              </div>
            )}

            <button
              className="btn btn-primary gap-2"
              onClick={() => handleGenerate(activeDrawing)}
              disabled={isLoadingCurrent}
            >
              <Sparkles size={16} /> Generate drawing
            </button>
          </div>
        )}
      </div>

      {/* Sheet navigation: always at the bottom, easy to reach with one thumb */}
      <div className="flex items-center gap-2 px-2 py-2 border-t border-gray-200 bg-white">
        <button className="btn btn-md btn-ghost px-4 text-xl" onClick={() => stepSheet(-1)} aria-label="Previous sheet">‹</button>
        <button className="flex-1 min-w-0 text-center" onClick={() => setShowAllSheets(v => !v)}>
          <div className="text-xs font-semibold text-gray-900 truncate">{activeTab?.label || activeDrawing}</div>
          <div className="text-[10px] text-gray-500">Sheet {sheetIndex + 1} of {orderedTabs.length} · tap to pick</div>
        </button>
        <button className="btn btn-md btn-ghost px-4 text-xl" onClick={() => stepSheet(1)} aria-label="Next sheet">›</button>
      </div>
      <details className="border-t border-gray-200 bg-gray-50 px-3 py-2 text-xs">
        <summary className="cursor-pointer text-gray-600">About this sheet</summary>
        <p className="mt-1 text-[10px] text-gray-500 font-mono leading-relaxed">{descriptions[activeDrawing]}</p>
      </details>
    </div>
  );
};
