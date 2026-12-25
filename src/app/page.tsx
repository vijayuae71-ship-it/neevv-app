'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AppStep, ProjectRequirements, Layout, Column, BOQ, CustomRateSheet, OfficeRequirements } from '@/types';
import { STEPS, STAGES, stageOf } from '@/components/StepIndicator';
import RoleQuestion from '@/components/RoleQuestion';
import { useEdition } from '@/hooks/useEdition';
import { isArchitectPath, stripArchitectPath, ARCHITECT_PREFIX } from '@/utils/edition';
import AppNav, { type NavItem } from '@/components/AppNav';
import { RequirementForm } from '@/components/RequirementForm';
import { LayoutSelector } from '@/components/LayoutSelector';

import { IsometricView } from '@/components/IsometricView';
import { setActiveProjectId } from '@/utils/activeProject';
import { WorkingDrawings } from '@/components/WorkingDrawings';
import { BOQReport } from '@/components/BOQReport';
import { INTERIOR_TABS, type InteriorTab, InteriorDesign } from '@/components/InteriorDesign';
import { VerificationReport } from '@/components/VerificationReport';
import ApartmentForm from '@/components/ApartmentForm';
import { generateLayoutsDetailed, requirementsForLayout } from '@/utils/layoutGenerator';
import { buildSingleRoom, type Wall } from '@/utils/singleRoom';
import type { PlannerSummary } from '@/components/LayoutSelector';
import { calculateBOQ } from '@/utils/boqCalculator';
import { BRAND_LOGO_URL } from '@/utils/brand';
import { useAuth } from '@/hooks/useAuth';
import DrawingUpload from '@/components/DrawingUpload';
import { OfficeRequirementForm } from '@/components/OfficeRequirementForm';
import { computeOfficeLayout } from '@/utils/computeOfficeLayout';
import { OfficeBOQReport } from '@/components/OfficeBOQReport';
import { RateSheet } from '@/components/RateSheet';
import { LandingPage } from '@/components/LandingPage';
import WelcomeBanner from '@/components/WelcomeBanner';
import type { VerificationReport as VerificationResult } from '@/utils/verificationEngine';
import { Dashboard, SavedProject } from '@/components/Dashboard';
import { useProjectAutoSave } from '@/hooks/useProjectAutoSave';
import { Home, Palette, Upload, ArrowRight, CheckCircle, Zap, Users, Clock, Building, Hammer, Compass, Star, FileText, Eye, Building2, ShieldCheck, ClipboardList, Layers, FileStack, Lock, Sparkles, ChevronLeft, ChevronRight, Boxes, Wrench, HardHat, CheckCircle2, Award, Briefcase, Ruler, LayoutDashboard } from 'lucide-react';
import { SHOWCASE_FLOORPLAN, SHOWCASE_ELEVATION, SHOWCASE_3DRENDER, SHOWCASE_ELECTRICAL, SHOWCASE_PLUMBING, SHOWCASE_STRUCTURAL, SHOWCASE_INTERIOR_PLAN, SHOWCASE_INTERIOR_ELEVATION, SHOWCASE_INTERIOR_3D } from '@/utils/showcaseImages';
import { analytics } from '@/utils/analytics';
import { designStructure, type StructuralDesignResult } from '@/utils/structuralEngine';
import { generateBBS, type BBSResult } from '@/utils/bbsGenerator';
import { getDefaultCityData } from '@/utils/indianCityData';

type AppMode = 'landing' | 'new_build' | 'interior_only' | 'upload_drawing' | 'office_design' | 'room_design' | 'dashboard';

type DesignStatus = 'concept' | 'draft' | 'validated';

function DesignStatusBadge({ status }: { status: DesignStatus }) {
  const label = status === 'concept'
    ? 'Concept Design'
    : status === 'validated'
      ? 'Draft Design — internally checked'
      : 'Draft Design';
  const short = status === 'concept' ? 'Concept' : 'Draft';
  return <span role="status" title={label} className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${status === 'concept' ? 'border-yellow-300 bg-yellow-50 text-yellow-900' : 'border-orange-300 bg-orange-50 text-orange-900'}`}>
    <span className="hidden sm:inline">{label}</span><span className="sm:hidden">{short}</span>
  </span>;
}

/** The app's path with the /architects prefix removed, so the same screens work on both editions. */
const appPath = () => stripArchitectPath(window.location.pathname);
/** Keeps the /architects prefix when the app writes its own URLs. */
const archPrefix = () => (isArchitectPath(window.location.pathname) ? ARCHITECT_PREFIX : '');

export default function HomePage() {
  const { user, loading: authLoading, signInWithGoogle, signOut } = useAuth();
  const edition = useEdition();

  const [mode, setModeRaw] = useState<AppMode>('landing');
  const modeRef = useRef<AppMode>('landing');
  modeRef.current = mode;
  const [interiorTab, setInteriorTab] = useState<InteriorTab>('moodboard'); // the Interior tab chosen in the left menu

  // Wrap setMode to push browser history — back button returns to landing
  const setMode = useCallback((newMode: AppMode) => {
    const modePathMap: Record<string, string> = {
      'interior_only': '/interiors',
      'office_design': '/office',
      'room_design': '/room',
      'upload_drawing': '/upload',
      'new_build': '/',
      'landing': '/',
      'dashboard': '/',
    };
    const newPath = archPrefix() + (modePathMap[newMode] || '/');
    // history is changed here, not inside the state updater (React may run an updater twice)
    if (newMode !== 'landing' && modeRef.current === 'landing') {
      window.history.pushState({ mode: newMode }, '', newPath);
    } else if (newMode === 'landing') {
      window.history.replaceState({ mode: 'landing' }, '', archPrefix() + '/' + window.location.search);
    }
    setModeRaw(newMode);
  }, []);

  // Read URL path on mount to support direct navigation (e.g., /interiors, /office)
  useEffect(() => {
    const pathModeMap: Record<string, AppMode> = {
      '/interiors': 'interior_only',
      '/office': 'office_design',
      '/room': 'room_design',
      '/upload': 'upload_drawing',
    };
    const initialMode = pathModeMap[appPath().replace(/\/$/, '')];
    if (initialMode) {
      setModeRaw(initialMode);
      window.history.replaceState({ mode: initialMode }, '', window.location.pathname + window.location.search);
    }
  }, []);
  const [step, setStep] = useState<AppStep>('requirements');
  const [requirements, setRequirements] = useState<ProjectRequirements | null>(null);
  const [plannerSummary, setPlannerSummary] = useState<PlannerSummary | null>(null);
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const [selectedLayout, setSelectedLayout] = useState<Layout | null>(null);
  const [boq, setBOQ] = useState<BOQ | null>(null);
  const [customRates, setCustomRates] = useState<CustomRateSheet | null>(null);
  const [motherLayoutLocked, setMotherLayoutLocked] = useState(false);
  const [officeRequirements, setOfficeRequirements] = useState<OfficeRequirements | null>(null);
  const [officeStep, setOfficeStep] = useState<'requirements' | 'layouts' | 'drawings' | 'interior' | 'boq'>('requirements');
  const [roomDesignType, setRoomDesignType] = useState<string>('');
  const [roomDesignWidth, setRoomDesignWidth] = useState<number>(12);
  const [roomDesignDepth, setRoomDesignDepth] = useState<number>(12);
  const [roomDesignStyle, setRoomDesignStyle] = useState<string>('modern_minimalist');
  const [roomDoorWall, setRoomDoorWall] = useState<Wall>('front');
  const [roomWindowWall, setRoomWindowWall] = useState<Wall | 'none'>('rear');
  const [drawingsGenerated, setDrawingsGenerated] = useState<number>(0);
  const [generatedDrawingTypes, setGeneratedDrawingTypes] = useState<string[]>([]);
  const [structuralResult, setStructuralResult] = useState<StructuralDesignResult | null>(null);
  const [bbsResult, setBBSResult] = useState<BBSResult | null>(null);
  const [validationPassed, setValidationPassed] = useState(false);
  const designStatus: DesignStatus = !motherLayoutLocked ? 'concept' : validationPassed ? 'validated' : 'draft';
  const statusBadge = <DesignStatusBadge status={designStatus} />;
  const handleValidationResult = useCallback((report: VerificationResult) => {
    setValidationPassed(report.errorCount === 0 && report.blockedCount === 0);
  }, []);

  const { projectId: autoSaveProjectId, saving: autoSaving, lastSaved, saveNow, setCloudProjectId, resetCloudProject } = useProjectAutoSave({
    mode,
    step,
    requirements: requirements ?? undefined,
    selectedLayout: selectedLayout ?? undefined,
    boq: boq ?? undefined,
    drawingsGenerated,
    generatedDrawingTypes,
  });

  // every drawing, render and AR model is filed under this saved project (and drawings print its reference)
  useEffect(() => { setActiveProjectId(autoSaveProjectId); }, [autoSaveProjectId]);
  const handleDrawingGenerated = useCallback((drawingType: string) => {
    setValidationPassed(false);
    setGeneratedDrawingTypes(prev => {
      if (prev.includes(drawingType)) return prev;
      return [...prev, drawingType];
    });
  }, []);
  useEffect(() => { setDrawingsGenerated(generatedDrawingTypes.length); }, [generatedDrawingTypes]);


  // Auto-save to localStorage
  useEffect(() => {
    if (requirements || selectedLayout || boq) {
      const saveData = {
        mode,
        step,
        requirements,
        layouts,
        selectedLayout,
        boq,
        customRates,
        drawingsGenerated,
        generatedDrawingTypes,
        savedAt: Date.now(),
      };
      try {
        localStorage.setItem('neevv_project_autosave', JSON.stringify(saveData));
      } catch (e) {
        console.warn('Auto-save failed:', e);
      }
    }
  }, [mode, step, requirements, layouts, selectedLayout, boq, customRates, drawingsGenerated, generatedDrawingTypes]);

  // "Continue your project" on the home page: the saved project is offered, and restored only when the user asks.
  const [resumeRequested, setResumeRequested] = useState(false);
  const [hasSavedProject, setHasSavedProject] = useState(false);

  // Restore from localStorage on mount
  useEffect(() => {
    // When the user navigated directly to a sub-route (e.g. /interiors, /office),
    // the URL-path useEffect above already set the correct mode. Skip restoring
    // a stale localStorage snapshot so it doesn't override the URL-based mode.
    const subRoutePaths = ['/interiors', '/office', '/room', '/upload'];
    const isSubRoute = subRoutePaths.includes(appPath().replace(/\/$/, ''));
    if (isSubRoute) return; // URL route takes priority — don't restore saved project

    try {
      const saved = localStorage.getItem('neevv_project_autosave');
      if (saved) {
        const data = JSON.parse(saved);
        // Only restore if saved within last 24 hours
        if (data.savedAt && Date.now() - data.savedAt < 24 * 60 * 60 * 1000) {
          // On the home page, offer the saved project as a "Continue your project" banner instead of reopening it.
          const isHome = appPath().replace(/\/$/, '') === '';
          if (isHome && !resumeRequested) { setHasSavedProject(true); return; }
          if (data.requirements) setRequirements(data.requirements);
          if (data.layouts?.length) setLayouts(data.layouts);
          if (data.selectedLayout) setSelectedLayout(data.selectedLayout);
          if (data.selectedLayout) setMotherLayoutLocked(true);
          if (data.boq) setBOQ(data.boq);
          if (data.customRates) setCustomRates(data.customRates);
          if (data.mode && data.mode !== 'landing') {
            // Only restore sub-route modes if the URL matches; at root '/', only restore 'new_build' or 'dashboard'
            const restorable = ['new_build', 'dashboard'];
            if (restorable.includes(data.mode) || appPath() !== '/') {
              setMode(data.mode);
            }
          }
          if (data.step) setStep(data.step);
          if (typeof data.drawingsGenerated === 'number') setDrawingsGenerated(data.drawingsGenerated);
          if (data.generatedDrawingTypes?.length) setGeneratedDrawingTypes(data.generatedDrawingTypes);

          // A saved project with a locked layout and city/state data was designed with
          // the structural engine's numbers (columns, slab thickness, BOQ steel/concrete).
          // Re-run it on restore instead of leaving structuralResult/bbsResult null,
          // and recompute BOQ from the fresh structural result so figures stay consistent.
          if (data.selectedLayout && data.requirements?.city && data.requirements?.state) {
            const engineResult = runStructuralDesign(data.selectedLayout, data.requirements);
            const sr = engineResult?.structuralResult ?? null;
            const br = engineResult?.bbsResult ?? undefined;
            if (sr) {
              const materialRates = data.customRates?.materials ?? [];
              const b = calculateBOQ(data.selectedLayout, materialRates, data.requirements.floors?.length || 1, sr, br, { city: data.requirements.city, budget: data.requirements.budget, designStyle: data.requirements.designStyle });
              setBOQ(b);
            }
          }
        }
      }
    } catch (e) {
      console.warn('Restore failed:', e);
    }
  }, [resumeRequested]);

  // Browser Back / Forward: every step of the design is its own history entry, so Back goes to the step before, not out of the app.
  const flowRef = useRef({ selectedLayout, layouts });
  flowRef.current = { selectedLayout, layouts };
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const st = event.state;
      if (st?.mode) {
        setModeRaw(st.mode);
        const f = flowRef.current;
        if (st.step) {
          // a step whose data is gone (page was reloaded) falls back to the first step instead of showing a blank screen
          const needsLayout = st.step !== 'requirements' && st.step !== 'layouts';
          setStep(needsLayout && !f.selectedLayout ? (f.layouts.length ? 'layouts' : 'requirements') : st.step);
        }
        if (st.officeStep) setOfficeStep(!f.selectedLayout && st.officeStep !== 'requirements' && st.officeStep !== 'layouts' ? 'requirements' : st.officeStep);
      } else {
        const pathModeMap: Record<string, AppMode> = {
          '/interiors': 'interior_only',
          '/office': 'office_design',
          '/room': 'room_design',
          '/upload': 'upload_drawing',
        };
        const urlMode = pathModeMap[appPath().replace(/\/$/, '')];
        setModeRaw(urlMode || 'landing');
      }
    };
    window.addEventListener('popstate', handlePopState);
    // Set initial state for landing
    if (window.location.pathname === '/' || !window.history.state?.mode) window.history.replaceState({ mode: 'landing' }, '', window.location.pathname + window.location.search);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Record each step the customer reaches, so Back returns to the previous step.
  useEffect(() => {
    if (mode === 'landing' || mode === 'dashboard') return;
    const cur = window.history.state;
    if (cur?.mode === mode && cur?.step === step && cur?.officeStep === officeStep) return;
    const next = { mode, step, officeStep };
    // the entry made when the flow was opened has no step yet: fill it in rather than adding a second entry
    if (cur?.mode === mode && cur?.step === undefined) window.history.replaceState(next, '', window.location.pathname + window.location.search);
    else window.history.pushState(next, '', window.location.pathname + window.location.search);
  }, [mode, step, officeStep]);

  const canNavigate = (target: AppStep): boolean => {
    if (mode === 'interior_only') {
      return target === 'interior' && selectedLayout !== null;
    }
    switch (target) {
      case 'requirements': return true;
      case 'layouts': return layouts.length > 0 || (plannerSummary !== null && plannerSummary.status !== 'OK');
      case 'isometric': return motherLayoutLocked && selectedLayout !== null;
      case 'working': return motherLayoutLocked && selectedLayout !== null;
      case 'rates': return motherLayoutLocked && selectedLayout !== null;
      case 'boq': return motherLayoutLocked && boq !== null;
      case 'verification': return motherLayoutLocked && selectedLayout !== null && boq !== null;
      case 'interior': return motherLayoutLocked && selectedLayout !== null;
      default: return false;
    }
  };

  const handleRequirements = (req: ProjectRequirements) => {
    setValidationPassed(false);
    setRequirements(req);
    const { result, layouts: generated } = generateLayoutsDetailed(req);
    setPlannerSummary({ status: result.status, verdict: result.verdict, reasons: result.reasons, alternatives: result.alternatives as PlannerSummary['alternatives'] });
    setLayouts(generated);
    setSelectedLayout(null);
    setBOQ(null);
    analytics.requirementsSubmitted({
      plotSize: `${req.plotWidthFt}x${req.plotDepthFt}`,
      facing: req.facing,
      floors: req.floors.length,
    });
    setMotherLayoutLocked(false);
    setStructuralResult(null);
    setBBSResult(null);
    setStep('layouts');
  };

  const runStructuralDesign = useCallback((layout: Layout, req: ProjectRequirements) => {
    try {
      const defaultCity = getDefaultCityData(req.city, req.state);
      // A soil test from the intake replaces the city default; its soil type (if given) replaces the city's.
      const cityData = req.siteSoil?.soilType ? { ...defaultCity, soilType: req.siteSoil.soilType as typeof defaultCity.soilType } : defaultCity;
      const numFloors = req.floors.length;
      
      const result = designStructure({
        layout: layout as any,
        cityData,
        numFloors,
        floorHeightM: 3.0,
        concreteGrade: 'M25',
        steelGrade: 'Fe500D',
        roofAccessible: true,
        soilSBC: req.siteSoil?.sbcKnm2,
      });

      const bbs = generateBBS(result, numFloors);

      // Reconcile the headline steel total: the bar bending schedule is the
      // authoritative procurement quantity (it includes development length, laps,
      // and cutting-waste allowances per IS 2502/IS 456 that the structural
      // engine's theoretical design total intentionally omits). Reconciling here,
      // in the one place both are generated together, means every downstream
      // consumer that reads structuralResult.summary.totalSteelKg (BOQ, working
      // drawings, verification) automatically reports the same number as the BBS
      // grand total — instead of two different "total steel" figures in the app.
      if (Number.isFinite(bbs.totalSteelKg) && bbs.totalSteelKg > 0 && result.summary.totalSteelKg > 0) {
        const steelScale = bbs.totalSteelKg / result.summary.totalSteelKg;
        result.summary.totalSteelKg = bbs.totalSteelKg;
        (result.summary as typeof result.summary & { bbsReconciledSteelKg?: number }).bbsReconciledSteelKg = bbs.totalSteelKg;
        result.summary.steelBreakdown = {
          foundation: result.summary.steelBreakdown.foundation * steelScale,
          columns: result.summary.steelBreakdown.columns * steelScale,
          beams: result.summary.steelBreakdown.beams * steelScale,
          slabs: result.summary.steelBreakdown.slabs * steelScale,
          staircase: result.summary.steelBreakdown.staircase * steelScale,
        };
      }

      // === SINGLE SOURCE OF TRUTH: sync structural column grid to layout ===
      // The structural engine produces the authoritative column grid (rational ~5m spacing).
      // The layout generator's placeColumns() placed columns at every wall junction (~39),
      // but those are architectural markers, not structural members. Overwrite with the
      // engineered grid so every consumer (verification, drawings, BOQ) sees the same columns.
      const engineColumns: Column[] = result.columns.map((c: any) => ({
        x: c.x,
        y: c.y,
        widthMM: c.widthMm,
        depthMM: c.depthMm,
      }));
      for (const floor of layout.floors) {
        floor.columns = engineColumns;
      }

      setStructuralResult(result);
      setBBSResult(bbs);
      
      return { structuralResult: result, bbsResult: bbs };
    } catch (e) {
      console.error('Structural engine error:', e);
      setStructuralResult(null);
      setBBSResult(null);
      return null;
    }
  }, []);

  const handleLayoutSelect = (layout: Layout) => {
    // Lock is never allowed while the plan carries an ERROR / INFEASIBLE check.
    if (layout.plannerChecks?.some((c) => c.status === 'ERROR' || c.status === 'INFEASIBLE')) return;
    setValidationPassed(false);
    setSelectedLayout(layout);
    setMotherLayoutLocked(true);
    // The chosen plan defines floors and room programme for every downstream output.
    const req = requirements && layout.plannerVersion ? requirementsForLayout(requirements, layout) : requirements;
    if (req && req !== requirements) setRequirements(req);

    if (req) {
      const engineResult = runStructuralDesign(layout, req);
      const materialRates = customRates?.materials ?? [];
      const sr = engineResult?.structuralResult ?? null;
      const br = engineResult?.bbsResult ?? undefined;
      const b = sr ? calculateBOQ(layout, materialRates, req.floors.length, sr, br, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates);
      setBOQ(b);
    }
    analytics.layoutSelected(layout.id);
    setStep('isometric');
  };

  const handleApplyAlternative = (brief: Record<string, unknown>) => {
    if (!requirements) return;
    const next: ProjectRequirements = { ...requirements };
    if (typeof brief.bedrooms === 'number') next.bedroomsTotal = brief.bedrooms;
    if (typeof brief.study === 'boolean') next.wantsStudy = brief.study;
    if (brief.parking === 'None' || brief.parking === 'Open' || brief.parking === 'Stilt') next.parkingType = brief.parking;
    if (typeof brief.fsi === 'number') next.fsi = brief.fsi;
    handleRequirements(next);
  };

  const handleApartmentSubmit = (layout: Layout, req: ProjectRequirements) => {
    setRequirements(req);
    setSelectedLayout(layout);
    setLayouts([layout]);
    setStep('interior');
  };

  const handleLogoClick = () => {
    if (requirements !== null) {
      if (window.confirm('Return to home page? Your current project will be saved.')) {
        setMode('landing');
      }
    } else {
      setMode('landing');
    }
  };

  const handleNewProject = () => {
    setValidationPassed(false);
    setMode('landing');
    setStep('requirements');
    setRequirements(null);
    setPlannerSummary(null);
    setLayouts([]);
    setSelectedLayout(null);
    setBOQ(null);
    localStorage.removeItem('neevv_project_autosave');
    resetCloudProject();
    setGeneratedDrawingTypes([]);
    setDrawingsGenerated(0);
    setOfficeStep('requirements');
    setOfficeRequirements(null);
    setRoomDesignType('');
    setStructuralResult(null);
    setBBSResult(null);
  };



  const handleUploadConversion = (layout: Layout, req: ProjectRequirements) => {
    setValidationPassed(false);
    setRequirements(req);
    setSelectedLayout(layout);
    setLayouts([layout]);
    const engineResult = runStructuralDesign(layout, req);
    const materialRates = customRates?.materials ?? [];
    const sr = engineResult?.structuralResult ?? null;
    const br = engineResult?.bbsResult ?? undefined;
    const b = sr ? calculateBOQ(layout, materialRates, req.floors.length, sr, br, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates);
    setBOQ(b);
    setMotherLayoutLocked(true);
    setMode('new_build');
    setStep('isometric');
  };

  const handleOfficeSubmit = (req: OfficeRequirements) => {
    setOfficeRequirements(req);
    const result = computeOfficeLayout(req);
    setLayouts(result.layouts);
    setSelectedLayout(null);
    setBOQ(null);
    setMotherLayoutLocked(false);
    setOfficeStep('layouts');
  };

  
  const handleRoomDesignSubmit = () => {
    const { layout: singleRoomLayout, requirements: singleRoomReqs } = buildSingleRoom({
      roomType: roomDesignType, widthFt: roomDesignWidth, depthFt: roomDesignDepth, style: roomDesignStyle,
      doorWall: roomDoorWall, windowWall: roomWindowWall,
    });
    setRequirements(singleRoomReqs);
    setSelectedLayout(singleRoomLayout);
    setLayouts([singleRoomLayout]);
    setStep('interior');
  };

  /** The office brief in the shape the drawing, structure and BOQ engines take. */
  const officeAsProject = (o: OfficeRequirements): ProjectRequirements => ({
    city: o.city, state: o.state, plotWidthFt: o.plotWidthFt, plotDepthFt: o.plotDepthFt, facing: o.facing,
    vastuCompliance: false, parkingType: o.parkingType, budget: o.budget, architecturalStyle: 'modern_minimalist',
    floors: o.floors.map(f => ({ floorLabel: f.floorLabel, bedrooms: 0, halls: 0, kitchens: 0, hasDining: false, hasPuja: false })),
  });

  const handleOfficeLayoutSelect = (layout: Layout) => {
    setSelectedLayout(layout);
    setMotherLayoutLocked(true);
    // same engines as a home: structure, bar bending, BOQ — all from the locked plan
    if (officeRequirements) {
      const req = officeAsProject(officeRequirements);
      const engineResult = runStructuralDesign(layout, req);
      const sr = engineResult?.structuralResult ?? null;
      setBOQ(sr ? calculateBOQ(layout, customRates?.materials ?? [], req.floors.length, sr, engineResult?.bbsResult ?? undefined, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates));
    }
    setOfficeStep('drawings');
  };

  // One save path only: the same cloud record the auto-save keeps (no duplicate projects,
  // no forced Google sign-in).
  const handleSave = async () => {
    await saveNow();
  };

  /* ============ NAVBAR (shared) ============ */
  const Navbar = ({ showBack = false }: { showBack?: boolean }) => {
    if (!showBack) {
      // Landing page light navbar
      return (
        <nav className="fixed top-0 left-0 right-0 z-50 px-4 md:px-8 py-3 flex items-center justify-between shrink-0" style={{ backgroundColor: '#fff', borderBottom: '1px solid #e5e5e5' }}>
          <div className="flex items-center gap-3">
            <img src={BRAND_LOGO_URL} alt="neevv" className="h-8" />
            <div className="h-6 w-px" style={{ backgroundColor: '#e5e5e5' }} />
            <span className="text-xs tracking-wide uppercase hidden sm:inline" style={{ color: '#4f6f52' }}>
              Architecture • Structure • MEP • Interiors
            </span>
          </div>
          <div className="flex items-center gap-1 md:gap-4">
            <a href="#why-neevv" className="text-xs md:text-sm px-2 py-1 rounded transition-colors hidden md:inline" style={{ color: '#555' }} onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#4f6f52'; }} onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#555'; }}>Why neevv?</a>
            <a href="#deliverables" className="text-xs md:text-sm px-2 py-1 rounded transition-colors hidden md:inline" style={{ color: '#555' }} onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#4f6f52'; }} onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#555'; }}>Deliverables</a>
            <a href="#how-it-works" className="text-xs md:text-sm px-2 py-1 rounded transition-colors hidden md:inline" style={{ color: '#555' }} onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#4f6f52'; }} onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#555'; }}>How It Works</a>
            <a href="#get-started" className="text-xs md:text-sm font-semibold px-4 py-1.5 rounded-lg transition-all hover:shadow-lg text-white" style={{ backgroundColor: '#4f6f52', color: '#fff' }}>
              Beta Access: FREE
            </a>
          </div>
        </nav>
      );
    }
    // App mode light navbar
    return (
      <div className="bg-white shadow-sm border-b border-gray-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            onClick={handleLogoClick}
            className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
            title="Back to Home"
          >
            <span className="text-gray-400 text-lg">←</span>
            <img src={BRAND_LOGO_URL} alt="neevv" className="h-7 sm:h-8" />
          </button>
          <div className="h-6 w-px bg-gray-300 hidden sm:block" />
          <span className="text-xs opacity-80 tracking-wide uppercase hidden sm:inline">
            {mode === 'interior_only' ? 'Interior Design Studio' : mode === 'office_design' ? 'Office Design Studio' : 'Architecture • Structure • MEP • Interiors'}
          </span>
          <span className="min-w-0 max-w-[8.5rem] sm:max-w-none overflow-hidden whitespace-nowrap">{statusBadge}</span>
          <button
            onClick={() => setMode('dashboard')}
            title="My Projects"
            className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <LayoutDashboard size={18} className="text-gray-500" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {user && (
            <button
              onClick={handleSave}
              disabled={autoSaving}
              className="text-xs sm:text-sm bg-blue-100 text-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-200 transition-colors disabled:opacity-80"
            >
              {autoSaving ? 'Saving...' : (<>💾 Save</>)}
            </button>
          )}
          {!authLoading && !user && (
            <span className="hidden sm:flex items-center gap-2">
              <span className="text-xs sm:text-sm opacity-70">Guest</span>
              <button onClick={signInWithGoogle} className="btn btn-sm btn-outline text-xs sm:text-sm">Sign in to save</button>
            </span>
          )}
          <details className="relative">
            <summary className="list-none cursor-pointer px-2 py-1 rounded-lg text-gray-600 hover:bg-gray-100 text-lg leading-none" aria-label="More actions">⋯</summary>
            <div className="absolute right-0 z-[60] mt-2 w-52 rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl text-sm text-gray-800">
              {requirements !== null && (
                <button
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100"
                  onClick={() => {
                    if (window.confirm('Start a new project? Current progress will be saved until you begin a new one.')) {
                      handleNewProject();
                    }
                  }}
                >
                  🔄 New project
                </button>
              )}
              {selectedLayout && (
                <button
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100"
                  onClick={() => {
                    analytics.pdfExported('full_project');
                    window.print();
                  }}
                >
                  📄 Export summary
                </button>
              )}
              <a href="/feedback" className="block px-3 py-2 rounded-lg hover:bg-gray-100">💬 Send feedback</a>
              {!authLoading && !user && (
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100 sm:hidden" onClick={signInWithGoogle}>Sign in to save</button>
              )}
              {user && (
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100" onClick={signOut}>Sign out</button>
              )}
            </div>
          </details>
        </div>
      </div>
    );
  };

const BRAND_GREEN = '#4f6f52';
  const BRAND_ACCENT = '#E86C2C';

  /* ============ LANDING PAGE ============ */
  if (mode === 'landing') {
    const heroCards = [
      { icon: <Home className="w-6 h-6" />, title: 'Design My Home', subtitle: 'For homeowners & builders', desc: 'Your plot. Your layout. 21+ preliminary drawings — plans, structure, electrical, plumbing — ready for professional review in minutes.', onClick: () => { analytics.modeSelected('new_build'); setMode('new_build'); } },
      { icon: <Palette className="w-6 h-6" />, title: 'Home Interiors', subtitle: 'For homeowners & designers', desc: 'Pick your style, materials, and finishes. See every room come to life in 3D with coordinated plan, elevation, and renders.', onClick: () => { analytics.modeSelected('interior_only'); setMode('interior_only'); } },
      { icon: <Building2 className="w-6 h-6" />, title: 'Office Interiors', subtitle: 'For businesses & teams', desc: 'Plan your office layout with MEP points and NBC-guided checks, ready for professional review.', onClick: () => { analytics.modeSelected('office_design'); setMode('office_design'); } },
      { icon: <Sparkles className="w-6 h-6" />, title: 'Design a Room', subtitle: 'Quick start — most shareable', desc: 'Design any single room in minutes. Perfect for trying ideas fast.', onClick: () => { analytics.modeSelected('room_design'); setMode('room_design'); } },
      { icon: <Upload className="w-6 h-6" />, title: 'Upload Your Plan', subtitle: 'For professionals', desc: 'Have an existing drawing? Upload it and get 3D renders, BOQ, and analysis.', onClick: () => { analytics.modeSelected('upload_drawing'); setMode('upload_drawing'); } },
    ];

    const featureItems = [
      { icon: <FileStack className="w-5 h-5" />, value: '21+', label: 'Construction Drawings' },
      { icon: <Clock className="w-5 h-5" />, value: '< 5 min', label: 'Ready in Minutes' },
      { icon: <ShieldCheck className="w-5 h-5" />, value: 'NBC 2016', label: 'Guideline-Based Preliminary Checks' },
      { icon: <Layers className="w-5 h-5" />, value: 'IS 962', label: 'Drawing Standards' },
      { icon: <Lock className="w-5 h-5" />, value: '1 Layout', label: 'All Drawings Follow' },
    ];

    const showcaseItems = [
      { title: 'Floor Plan', src: SHOWCASE_FLOORPLAN, category: 'Design' },
      { title: 'Front Elevation', src: SHOWCASE_ELEVATION, category: 'Design' },
      { title: '3D Exterior Render', src: SHOWCASE_3DRENDER, category: 'Visualization' },
      { title: 'Electrical Layout', src: SHOWCASE_ELECTRICAL, category: 'MEP' },
      { title: 'Plumbing Layout', src: SHOWCASE_PLUMBING, category: 'MEP' },
      { title: 'Structural Drawing', src: SHOWCASE_STRUCTURAL, category: 'Structural' },
      { title: 'Interior — Plan', src: SHOWCASE_INTERIOR_PLAN, category: 'Interior' },
      { title: 'Interior — Wall Elevation', src: SHOWCASE_INTERIOR_ELEVATION, category: 'Interior' },
      { title: 'Interior — 3D Render', src: SHOWCASE_INTERIOR_3D, category: 'Interior' },
    ];

    const howSteps = [
      { icon: <ClipboardList className="w-5 h-5" />, title: 'Enter your plot details', desc: 'Plot size, facing, floors, rooms' },
      { icon: <Layers className="w-5 h-5" />, title: 'Pick from 3 layouts', desc: 'AI-generated preliminary layouts guided by NBC 2016 and Vastu' },
      { icon: <Lock className="w-5 h-5" />, title: 'Review & lock', desc: 'Walk it in 3D and run the checks. Locking makes it your single source of truth' },
      { icon: <FileStack className="w-5 h-5" />, title: 'Download everything', desc: '21+ preliminary drawings, renders, and BOQ — ready for professional review' },
    ];

    const tabData = [
      { label: 'Structural', items: ['Floor Plan', 'Foundation Plan', 'RCC Layout', 'Structural Drawing', 'Column Detail', 'Bar Bending Schedule', 'Section & Elevation'] },
      { label: 'MEP & Finishes', items: ['Electrical Layout', 'Plumbing Layout', 'Water Tank Design', 'Waterproofing Plan', 'STP Design', 'Tiling Plan', 'Brickwork Layout'] },
      { label: 'Visualization', items: ['3D Isometric View', 'Interior Renders', 'Material Schedule', 'BOQ Sheet'] },
    ];

    const cardsForEdition = heroCards;
    return <><WelcomeBanner /><RoleQuestion /><LandingPage
      edition={edition}
      heroCards={cardsForEdition}
      featureItems={featureItems}
      showcaseItems={showcaseItems}
      howSteps={howSteps}
      tabData={tabData}
      brandGreen={BRAND_GREEN}
      brandAccent={BRAND_ACCENT}
      onUploadClick={() => { analytics.modeSelected('upload_drawing'); setMode('upload_drawing'); }}
      onRoomDesignClick={() => { analytics.modeSelected('room_design'); setMode('room_design'); }}
      onGetStarted={() => { analytics.modeSelected('new_build'); setMode('new_build'); }}
      onDashboardClick={() => setMode('dashboard')}
    /></>;
  }

  /* ============ DASHBOARD MODE ============ */
  if (mode === 'dashboard') {
    return (
      <div className="flex flex-col h-screen bg-gray-50">
        <RoleQuestion />
        <Navbar showBack />
        <div className="flex-1 overflow-auto">
          {hasSavedProject && !resumeRequested && (
            <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
              <span className="text-sm text-gray-800">You have a project from the last 24 hours.</span>
              <button onClick={() => setResumeRequested(true)} className="btn btn-sm btn-primary">Continue your project</button>
            </div>
          )}
          <Dashboard
            onNewProject={() => {
              handleNewProject();
            }}
            onOpenProject={(project: SavedProject) => {
              setValidationPassed(false);
              setCloudProjectId(project.id);
              if (project.requirements) setRequirements(project.requirements);
              // Track whether we recomputed BOQ from a freshly re-run structural design
              // below — if so, that number (consistent with the new structural/BBS
              // result) must win over the stale `project.boq` that was saved before,
              // instead of being silently overwritten by it.
              let recalculatedBOQ = false;
              if (project.selectedLayout) {
                setSelectedLayout(project.selectedLayout);
                setMotherLayoutLocked(true);
                let sr: StructuralDesignResult | null = null;
                let br: BBSResult | undefined;
                if (project.requirements && project.selectedLayout) {
                  const engineResult = runStructuralDesign(project.selectedLayout, project.requirements);
                  sr = engineResult?.structuralResult ?? null;
                  br = engineResult?.bbsResult ?? undefined;
                }
                if (project.requirements) {
                  const materialRates = customRates?.materials ?? [];
                  const b = sr
                    ? calculateBOQ(project.selectedLayout, materialRates, project.requirements.floors?.length || 1, sr, br, { city: project.requirements.city, budget: project.requirements.budget, designStyle: project.requirements.designStyle })
                    : calculateBOQ(project.selectedLayout, project.requirements.floors?.length || 1, customRates);
                  setBOQ(b);
                  recalculatedBOQ = true;
                }
              }
              if (project.boq && !recalculatedBOQ) setBOQ(project.boq);
              setDrawingsGenerated(project.drawingsGenerated ?? 0);
              setGeneratedDrawingTypes(project.generatedDrawingTypes ?? []);

              const restoredMode = (project.mode || 'new_build') as AppMode;
              setMode(restoredMode === 'dashboard' ? 'new_build' : restoredMode);

              const restoredStep =
                (project.step as AppStep) ||
                (project.drawingsGenerated && project.drawingsGenerated > 0
                  ? 'working'
                  : project.selectedLayout
                  ? 'isometric'
                  : 'requirements');
              setStep(restoredStep);
            }}
          />
        </div>
      </div>
    );
  }

  /* ============ ROOM DESIGN MODE ============ */
  if (mode === 'room_design') {
    if (step === 'interior' && selectedLayout && requirements) {
      return (
        <div className="flex flex-col h-screen bg-white">
          <Navbar showBack />
          <AppNav
            items={[
              { id: 'room', label: 'Room and size', state: 'done' },
              { id: 'design', label: 'Design your room', state: 'current', children: INTERIOR_TABS.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) },
            ]}
            onSelect={(id, childId) => { if (childId) setInteriorTab(childId as InteriorTab); if (id === 'room') setStep('requirements'); }}
            here={`Step 2 of 2 · ${INTERIOR_TABS.find(t => t.id === interiorTab)?.label ?? 'Design'}`}
          >
          <div className="flex-1 overflow-y-auto">
            <InteriorDesign tab={interiorTab} onTabChange={setInteriorTab} layout={selectedLayout} requirements={requirements} roomLabel={`${roomDesignType.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} Design • ${roomDesignWidth}×${roomDesignDepth} ft`} />
          </div>
          </AppNav>
        </div>
      );
    }

    const roomTypes = [
      { id: 'living_room', name: 'Living Room', icon: '🛋️', defaultW: 15, defaultD: 12 },
      { id: 'bedroom', name: 'Bedroom', icon: '🛏️', defaultW: 12, defaultD: 12 },
      { id: 'master_bedroom', name: 'Master Bedroom', icon: '🛌', defaultW: 14, defaultD: 14 },
      { id: 'kitchen', name: 'Kitchen', icon: '🍳', defaultW: 10, defaultD: 8 },
      { id: 'bathroom', name: 'Bathroom', icon: '🚿', defaultW: 7, defaultD: 5 },
      { id: 'dining', name: 'Dining Room', icon: '🍽️', defaultW: 12, defaultD: 10 },
      { id: 'puja', name: 'Pooja Room', icon: '🕉️', defaultW: 6, defaultD: 6 },
      { id: 'study', name: 'Study Room', icon: '📚', defaultW: 10, defaultD: 8 },
      { id: 'balcony', name: 'Balcony', icon: '🌿', defaultW: 10, defaultD: 4 },
    ];

    const styles = [
      { id: 'modern_minimalist', name: 'Modern Minimalist' },
      { id: 'contemporary_indian', name: 'Contemporary Indian' },
      { id: 'traditional', name: 'Traditional' },
      { id: 'industrial', name: 'Industrial' },
      { id: 'scandinavian', name: 'Scandinavian' },
    ];

    return (
      <div className="flex flex-col h-screen bg-white">
        <Navbar showBack />
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-8">
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold text-gray-800">Design a Single Room</h2>
              <p className="text-sm text-gray-500 mt-2">Pick a room, set dimensions, choose a style — get complete interior drawings & renders</p>
            </div>

            {/* Room Type Selection */}
            <div className="mb-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">Select Room Type</label>
              <div className="grid grid-cols-3 gap-3">
                {roomTypes.map(rt => (
                  <button
                    key={rt.id}
                    onClick={() => { setRoomDesignType(rt.id); setRoomDesignWidth(rt.defaultW); setRoomDesignDepth(rt.defaultD); }}
                    className={'rounded-xl p-4 text-center border-2 transition-all ' + (roomDesignType === rt.id ? 'border-green-600 bg-green-50 shadow-md' : 'border-gray-200 hover:border-gray-300 bg-white')}
                  >
                    <div className="text-2xl mb-1">{rt.icon}</div>
                    <div className="text-xs font-semibold text-gray-800">{rt.name}</div>
                  </button>
                ))}
              </div>
            </div>

            {roomDesignType && (
              <>
                {/* Dimensions */}
                <div className="mb-6 grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Carpet width, clear inside (ft)</label>
                    <input type="number" min={4} max={30} value={roomDesignWidth || ''} onChange={(e) => setRoomDesignWidth(e.target.value === '' ? 0 : Number(e.target.value))} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Carpet depth, clear inside (ft)</label>
                    <input type="number" min={4} max={30} value={roomDesignDepth || ''} onChange={(e) => setRoomDesignDepth(e.target.value === '' ? 0 : Number(e.target.value))} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                  </div>
                </div>
                <div className="mb-6 text-center text-sm text-gray-500">
                  Carpet area: <strong>{roomDesignWidth * roomDesignDepth} sqft</strong> ({(roomDesignWidth * roomDesignDepth * 0.0929).toFixed(1)} sqm)
                </div>

                {/* Door and window walls (front = top of the drawing) */}
                <div className="mb-6 grid grid-cols-2 gap-4">
                  {([['Door on', roomDoorWall, (v: string) => setRoomDoorWall(v as Wall), false], ['Window on', roomWindowWall, (v: string) => setRoomWindowWall(v as Wall | 'none'), true]] as const).map(([lbl, val, set, allowNone]) => (
                    <div key={lbl}>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">{lbl}</label>
                      <select value={val} onChange={(e) => set(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
                        <option value="front">Front wall (top of plan)</option>
                        <option value="rear">Back wall</option>
                        <option value="left">Left wall</option>
                        <option value="right">Right wall</option>
                        {allowNone && <option value="none">No window</option>}
                      </select>
                    </div>
                  ))}
                </div>
                <p className="-mt-4 mb-6 text-xs text-gray-500">Width runs along the front and back walls. Furniture is arranged around the door and window — you get up to 3 arrangements to choose from.</p>

                {/* Style */}
                <div className="mb-8">
                  <label className="block text-sm font-semibold text-gray-700 mb-3">Design Style</label>
                  <div className="flex flex-wrap gap-2">
                    {styles.map(s => (
                      <button
                        key={s.id}
                        onClick={() => setRoomDesignStyle(s.id)}
                        className={'px-4 py-2 rounded-full text-sm font-medium border transition-all ' + (roomDesignStyle === s.id ? 'border-green-600 bg-green-600 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400')}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Submit */}
                <button
                  onClick={handleRoomDesignSubmit}
                  className="w-full py-3 rounded-xl text-white font-bold text-base transition-all hover:shadow-lg"
                  style={{ backgroundColor: '#4f6f52' }}
                >
                  🎨 Design This Room →
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ============ UPLOAD DRAWING MODE ============ */
  if (mode === 'upload_drawing') {
    return (
      <div className="flex flex-col h-screen bg-white">
        <Navbar showBack />
        <div className="flex-1 overflow-auto">
          <DrawingUpload onConversionComplete={handleUploadConversion} onBack={handleNewProject} />
        </div>
      </div>
    );
  }

  /* ============ OFFICE DESIGN MODE ============ */
  if (mode === 'office_design') {
    const officeSteps = ['requirements', 'layouts', 'drawings', 'interior', 'boq'] as const;
    const officeStepLabels: Record<string, string> = {
      requirements: '📋 Requirements',
      layouts: '🏗️ Layouts',
      drawings: '📐 Drawings',
      interior: '🎨 Interiors',
      boq: '💰 BOQ',
    };

    /* the left menu, the same as in a home design */
    const officeIdx = officeSteps.indexOf(officeStep);
    const officeNavItems: NavItem[] = officeSteps.map((x, i) => ({
      id: x,
      label: officeStepLabels[x].replace(/^\S+\s/, ''),
      state: x === officeStep ? 'current' : i > officeIdx + 1 ? 'locked' : i < officeIdx ? 'done' : 'open',
      children: x === 'interior' ? INTERIOR_TABS.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) : undefined,
    }));
    const handleOfficeNav = (id: string, childId?: string) => {
      if (childId) setInteriorTab(childId as InteriorTab);
      if (officeSteps.indexOf(id as typeof officeSteps[number]) <= officeIdx + 1) setOfficeStep(id as typeof officeSteps[number]);
    };
    const officeHere = `Step ${officeIdx + 1} of ${officeSteps.length} · ${officeStepLabels[officeStep].replace(/^\S+\s/, '')}${officeStep === 'interior' ? ` · ${INTERIOR_TABS.find(t => t.id === interiorTab)?.label ?? ''}` : ''}`;

    return (
      <div className="flex flex-col h-screen bg-white">
        <Navbar showBack />

        {/* Office Project Context Bar */}
        {officeRequirements && officeStep !== 'requirements' && (
          <div className="bg-gray-50 border-b border-gray-200 px-4 py-1.5 text-center">
            <span className="text-xs text-gray-500">
              🏢 {officeRequirements.companyName || 'Office'} • {officeRequirements.plotWidthFt}×{officeRequirements.plotDepthFt} ft • {officeRequirements.facing}-Facing • {officeRequirements.employeeCount} employees • {officeRequirements.floors.length === 1 ? 'Single Floor' : `${officeRequirements.floors.length} Floors`}
            </span>
          </div>
        )}

        <AppNav items={officeNavItems} onSelect={handleOfficeNav} here={officeHere}>
        <div className="flex-1 overflow-y-auto">
          {officeStep === 'requirements' && (
            <OfficeRequirementForm
              onSubmit={handleOfficeSubmit}
              onBack={handleNewProject}
              initialValues={officeRequirements}
            />
          )}

          {officeStep === 'layouts' && layouts.length > 0 && officeRequirements && (
            <LayoutSelector
              layouts={layouts}
              onSelect={handleOfficeLayoutSelect}
              vastuEnabled={false}
              layoutLocked={motherLayoutLocked}
              requirements={{
                city: officeRequirements.city,
                state: officeRequirements.state,
                plotWidthFt: officeRequirements.plotWidthFt,
                plotDepthFt: officeRequirements.plotDepthFt,
                facing: officeRequirements.facing,
                vastuCompliance: false,
                parkingType: officeRequirements.parkingType,
                budget: officeRequirements.budget,
                architecturalStyle: 'modern_minimalist',
                floors: officeRequirements.floors.map(f => ({
                  floorLabel: f.floorLabel,
                  bedrooms: 0,
                  halls: 0,
                  kitchens: 0,
                  hasDining: false,
                  hasPuja: false,
                })),
              }}
            />
          )}

          {officeStep === 'drawings' && selectedLayout && officeRequirements && (
            <div>
              <WorkingDrawings layout={selectedLayout} requirements={officeAsProject(officeRequirements)} boq={boq} structuralResult={structuralResult} bbsResult={bbsResult} />
              <div className="p-4 text-center border-t border-gray-200 bg-gray-50">
                <button
                  className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium"
                  onClick={() => setOfficeStep('interior')}
                >
                  Continue to Interiors →
                </button>
              </div>
            </div>
          )}

          {officeStep === 'interior' && selectedLayout && officeRequirements && (
            <InteriorDesign layout={selectedLayout} requirements={officeAsProject(officeRequirements)} tab={interiorTab} onTabChange={setInteriorTab} />
          )}

          {officeStep === 'boq' && selectedLayout && officeRequirements && (
            <div>
              {boq && <>
                <div className="px-4 pt-4 text-sm font-semibold text-gray-700">Building construction BOQ — quantities from the drawings (structure, masonry, finishes, MEP)</div>
                <BOQReport boq={boq} layout={selectedLayout} />
              </>}
              <div className="px-4 pt-6 text-sm font-semibold text-gray-700 border-t border-gray-200 mt-4">Office fit-out estimate — furniture, partitions, HVAC, data, fire safety, signage (in addition to construction)</div>
              <OfficeBOQReport layout={selectedLayout} officeReq={officeRequirements} />
            </div>
          )}
        </div>
        </AppNav>
      </div>
    );
  }

  const projectLine = requirements ? (<>{requirements.plotWidthFt}×{requirements.plotDepthFt} ft • {requirements.facing}-Facing • {selectedLayout || requirements.floorsPreference === undefined ? (requirements.floors.length === 1 ? 'Single storey' : `G+${requirements.floors.length - 1}`) : requirements.floorsPreference === 'auto' ? 'Floors: recommended' : requirements.floorsPreference === 1 ? 'Single storey' : 'G+1'} • {requirements.bedroomsTotal ?? (requirements.floors.reduce((s: number, f: any) => s + (f.bedrooms || 0), 0) || 2)} BHK</>) : null;
  const projectLineText = requirements ? `${requirements.plotWidthFt}×${requirements.plotDepthFt} ft • ${requirements.facing}-Facing • ${requirements.bedroomsTotal ?? (requirements.floors.reduce((s: number, f: any) => s + (f.bedrooms || 0), 0) || 2)} BHK` : undefined;
  /* the left menu: one entry per step, with the Interior tabs under Interior */
  const stepIndex = Math.max(0, STEPS.findIndex(x => x.id === step));
  const navItems: NavItem[] = STEPS.map((x, i) => ({
    id: x.id,
    label: x.label,
    state: x.id === step ? 'current' : !canNavigate(x.id) ? 'locked' : i < stepIndex ? 'done' : 'open',
    children: x.id === 'interior' ? INTERIOR_TABS.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) : undefined,
  }));
  const handleNavSelect = (id: string, childId?: string) => {
    if (childId) setInteriorTab(childId as InteriorTab);
    if (canNavigate(id as AppStep) || id === step) setStep(id as AppStep);
  };
  const navHere = `Stage ${stageOf(step) + 1} of ${STAGES.length} · ${step === 'interior' ? (INTERIOR_TABS.find(t => t.id === interiorTab)?.label ?? 'Interior') : (STEPS[stepIndex]?.label ?? '')}`;

  /* ============ MAIN APP ============ */
  return (
    <div className="flex flex-col h-screen bg-white">
      <RoleQuestion />
      <Navbar showBack />


      {/* Steps: a left panel on laptops, a menu on phones (new build only) */}
      <AppNav enabled={mode === 'new_build'} items={navItems} onSelect={handleNavSelect} here={navHere} context={projectLineText}>
        {mode === 'new_build' && projectLine && (
          <div className="hidden md:block bg-gray-50 border-b border-gray-200 px-4 py-1.5 text-center"><span className="text-xs text-gray-500">{projectLine}</span></div>
        )}
      <div className="flex-1 overflow-y-auto">
        {/* NEW BUILD MODE */}
        {mode === 'new_build' && (
          <>
            {step === 'requirements' && <RequirementForm onSubmit={handleRequirements} initialValues={requirements} />}
            {step === 'layouts' && requirements && (
              <div>
                <LayoutSelector layouts={layouts} onSelect={handleLayoutSelect} vastuEnabled={requirements.vastuCompliance} requirements={requirements} layoutLocked={motherLayoutLocked} planner={plannerSummary} onApplyAlternative={handleApplyAlternative} onEditRequirements={() => setStep('requirements')} />
              </div>
            )}

            {step === 'isometric' && selectedLayout && requirements && (
              <IsometricView layout={selectedLayout} requirements={requirements} structuralResult={structuralResult} />
            )}
            {step === 'working' && selectedLayout && requirements && (
              <WorkingDrawings layout={selectedLayout} requirements={requirements} boq={boq} onDrawingGenerated={handleDrawingGenerated} structuralResult={structuralResult} bbsResult={bbsResult} statusBadge={statusBadge} onLookChange={(seed) => setSelectedLayout((l) => (l ? { ...l, designSeed: seed } : l))} />
            )}
            {step === 'rates' && selectedLayout && requirements && (
              <RateSheet
                onSave={(rates: any) => {
                  setValidationPassed(false);
                  setCustomRates(rates);
                  // Recalculate BOQ with new rates — keep using the already-computed
                  // structural/BBS result so steel & concrete stay consistent instead of
                  // reverting to area-based estimates.
                  const materialRates = rates?.materials ?? [];
                  const b = structuralResult
                    ? calculateBOQ(selectedLayout, materialRates, requirements.floors.length, structuralResult, bbsResult ?? undefined, { city: requirements.city, budget: requirements.budget, designStyle: requirements.designStyle })
                    : calculateBOQ(selectedLayout, requirements.floors.length, rates);
                  setBOQ(b);
                  setStep('boq');
                }}
                onSkip={() => {
                  setValidationPassed(false);
                  // Use default rates
                  setCustomRates(null);
                  const b = structuralResult
                    ? calculateBOQ(selectedLayout, [], requirements.floors.length, structuralResult, bbsResult ?? undefined, { city: requirements.city, budget: requirements.budget, designStyle: requirements.designStyle })
                    : calculateBOQ(selectedLayout, requirements.floors.length, null);
                  setBOQ(b);
                  setStep('boq');
                }}
                initialRateSheet={customRates || undefined}
              />
            )}
            {step === 'boq' && boq && selectedLayout && (
              <BOQReport boq={boq} layout={selectedLayout} steelByDia={(bbsResult as unknown as { summary?: { byDiameter?: { diaMm: number; totalWeightKg: number }[] } } | null)?.summary?.byDiameter} />
            )}
            {step === 'verification' && selectedLayout && requirements && (
              <VerificationReport layout={selectedLayout} requirements={requirements} boq={boq} generatedDrawingTypes={generatedDrawingTypes} onValidationResult={handleValidationResult} />
            )}
            {step === 'interior' && selectedLayout && requirements && (
              <InteriorDesign layout={selectedLayout} requirements={requirements} tab={interiorTab} onTabChange={setInteriorTab} />
            )}
          </>
        )}

        {/* INTERIOR ONLY MODE */}
        {mode === 'interior_only' && step !== 'interior' && (
          <ApartmentForm onSubmit={handleApartmentSubmit} onBack={handleNewProject} />
        )}
        {mode === 'interior_only' && step === 'interior' && selectedLayout && requirements && (
          <InteriorDesign layout={selectedLayout} requirements={requirements} />
        )}
      </div>
      </AppNav>
    </div>
  );
}

