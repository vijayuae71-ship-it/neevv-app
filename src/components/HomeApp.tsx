'use client';

import dynamic from 'next/dynamic';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AppStep, ProjectRequirements, Layout, BOQ, CustomRateSheet, OfficeRequirements, InteriorStyle } from '@/types';
import type { InteriorChoices } from '@/utils/interiorChoices';
import { studioProjectName } from '@/utils/projectName';
import { STEPS, STUDIO_STEPS, STAGES, stageOf } from '@/components/StepIndicator';
import { RoleGate, useRoleGate } from '@/components/RoleQuestion';
import { useEdition } from '@/hooks/useEdition';
import AppNav, { type NavItem, type NavMove } from '@/components/AppNav';
import StudioFrame, { type MenuLink } from '@/components/StudioFrame';
import { sameLayout } from '@/utils/layoutFacts';
import { prepareLayout } from '@/utils/prepareLayout';

import { setActiveProjectId } from '@/utils/activeProject';
import { notFitted, officeAsProject, officeCost, officePlans, officeRooms } from '@/utils/officeCost';
import { INTERIOR_TABS, STUDIO_INTERIOR_TABS, type InteriorTab } from '@/utils/interiorTabs';
import { generateLayoutsDetailed, requirementsForLayout } from '@/utils/layoutGenerator';
import { buildSingleRoom, type Wall } from '@/utils/singleRoom';
import type { PlannerSummary } from '@/components/LayoutSelector';
import { calculateBOQ } from '@/utils/boqCalculator';
import { BRAND_LOGO_URL } from '@/utils/brand';
import { useAuth } from '@/hooks/useAuth';
import { computeOfficeLayout } from '@/utils/computeOfficeLayout';
import { LandingPage } from '@/components/LandingPage';
import WelcomeBanner from '@/components/WelcomeBanner';
import type { VerificationReport as VerificationResult } from '@/utils/verificationEngine';
import type { SavedProject } from '@/components/Dashboard';
import { useProjectAutoSave, type ToolBrief } from '@/hooks/useProjectAutoSave';
import { Home, Palette, Upload, ArrowRight, CheckCircle, Zap, Users, Clock, Building, Hammer, Compass, Star, FileText, Eye, Building2, ShieldCheck, ClipboardList, Layers, FileStack, Lock, Sparkles, ChevronLeft, ChevronRight, Boxes, Wrench, HardHat, CheckCircle2, Award, Briefcase, Ruler, LayoutDashboard } from 'lucide-react';
import { SHOWCASE_FLOORPLAN, SHOWCASE_ELEVATION, SHOWCASE_3DRENDER, SHOWCASE_ELECTRICAL, SHOWCASE_PLUMBING, SHOWCASE_STRUCTURAL, SHOWCASE_INTERIOR_PLAN, SHOWCASE_INTERIOR_ELEVATION, SHOWCASE_INTERIOR_3D } from '@/utils/showcaseImages';
import { analytics } from '@/utils/analytics';
import type { StructuralDesignResult } from '@/utils/structuralEngine';
import type { BBSResult } from '@/utils/bbsGenerator';
import { designProject, formatCostRange, studioBOQ } from '@/utils/projectEstimate';
import { keepPricing } from '@/utils/studioPricing';
import { editionForHost, type Edition } from '@/utils/edition';
import { doneResuming, replayEarlyTap, withRetry } from '@/utils/firstPaint';
import { StudioLogo } from '@/components/StudioLogo';

/** The screens behind the front page. They are fetched when a project starts, so the front page does not wait for them. */
const SCREENS = {
  StudioRoom: () => import('@/components/StudioRoom'),
  StudioDrawings: () => import('@/components/StudioDrawings'),
  StudioCompare: () => import('@/components/StudioCompare'),
  RequirementForm: () => import('@/components/RequirementForm').then((m) => m.RequirementForm),
  IsometricView: () => import('@/components/IsometricView').then((m) => m.IsometricView),
  WorkingDrawings: () => import('@/components/WorkingDrawings').then((m) => m.WorkingDrawings),
  StudioBOQ: () => import('@/components/StudioBOQ'),
  BOQReport: () => import('@/components/BOQReport').then((m) => m.BOQReport),
  VerificationReport: () => import('@/components/VerificationReport').then((m) => m.VerificationReport),
  StudioChecks: () => import('@/components/StudioChecks'),
  ApartmentForm: () => import('@/components/ApartmentForm'),
  DrawingUpload: () => import('@/components/DrawingUpload'),
  OfficeRequirementForm: () => import('@/components/OfficeRequirementForm').then((m) => m.OfficeRequirementForm),
  OfficeBOQReport: () => import('@/components/OfficeBOQReport').then((m) => m.OfficeBOQReport),
  RateSheet: () => import('@/components/RateSheet').then((m) => m.RateSheet),
  StudioRates: () => import('@/components/StudioRates'),
  StudioPresent: () => import('@/components/StudioPresent'),
  LayoutSelector: () => import('@/components/LayoutSelector').then((m) => m.LayoutSelector),
  InteriorDesign: () => import('@/components/InteriorDesign').then((m) => m.InteriorDesign),
  Dashboard: () => import('@/components/Dashboard').then((m) => m.Dashboard),
  StudioOfficeBrief: () => import('@/components/StudioOffice').then((m) => m.StudioOfficeBrief),
  StudioOfficeLayouts: () => import('@/components/StudioOffice').then((m) => m.StudioOfficeLayouts),
};
function Opening() { return <p role="status" className="p-6 text-center">Opening…</p>; }
const StudioRoom = dynamic(() => withRetry(SCREENS.StudioRoom), { ssr: false, loading: Opening });
const StudioDrawings = dynamic(() => withRetry(SCREENS.StudioDrawings), { ssr: false, loading: Opening });
const StudioCompare = dynamic(() => withRetry(SCREENS.StudioCompare), { ssr: false, loading: Opening });
const RequirementForm = dynamic(() => withRetry(SCREENS.RequirementForm), { ssr: false, loading: Opening });
const IsometricView = dynamic(() => withRetry(SCREENS.IsometricView), { ssr: false, loading: Opening });
const WorkingDrawings = dynamic(() => withRetry(SCREENS.WorkingDrawings), { ssr: false, loading: Opening });
const StudioBOQ = dynamic(() => withRetry(SCREENS.StudioBOQ), { ssr: false, loading: Opening });
const BOQReport = dynamic(() => withRetry(SCREENS.BOQReport), { ssr: false, loading: Opening });
const VerificationReport = dynamic(() => withRetry(SCREENS.VerificationReport), { ssr: false, loading: Opening });
const StudioChecks = dynamic(() => withRetry(SCREENS.StudioChecks), { ssr: false, loading: Opening });
const ApartmentForm = dynamic(() => withRetry(SCREENS.ApartmentForm), { ssr: false, loading: Opening });
const DrawingUpload = dynamic(() => withRetry(SCREENS.DrawingUpload), { ssr: false, loading: Opening });
const OfficeRequirementForm = dynamic(() => withRetry(SCREENS.OfficeRequirementForm), { ssr: false, loading: Opening });
const OfficeBOQReport = dynamic(() => withRetry(SCREENS.OfficeBOQReport), { ssr: false, loading: Opening });
const RateSheet = dynamic(() => withRetry(SCREENS.RateSheet), { ssr: false, loading: Opening });
const StudioRates = dynamic(() => withRetry(SCREENS.StudioRates), { ssr: false, loading: Opening });
const StudioPresent = dynamic(() => withRetry(SCREENS.StudioPresent), { ssr: false, loading: Opening });
const LayoutSelector = dynamic(() => withRetry(SCREENS.LayoutSelector), { ssr: false, loading: Opening });
const InteriorDesign = dynamic(() => withRetry(SCREENS.InteriorDesign), { ssr: false, loading: Opening });
const Dashboard = dynamic(() => withRetry(SCREENS.Dashboard), { ssr: false, loading: Opening });
const StudioOfficeBrief = dynamic(() => withRetry(SCREENS.StudioOfficeBrief), { ssr: false, loading: Opening });
const StudioOfficeLayouts = dynamic(() => withRetry(SCREENS.StudioOfficeLayouts), { ssr: false, loading: Opening });

/** What the framework keeps in this history entry. Written back with our own state, or Back would reload the page. */
const frameworkState = () => { const { __NA, __PRIVATE_NEXTJS_INTERNALS_TREE } = window.history.state ?? {}; return __NA ? { __NA, __PRIVATE_NEXTJS_INTERNALS_TREE } : {}; };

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

/** Asks "Who are you?" before the site shows, then shows the site. */
/** Read from the address, for code that runs before the edition is known. */
const inStudio = () => editionForHost(window.location.host, window.location.search) === 'architect';

/** `front`: this is the front page of that site, so its first screen is already in the page the server sends. */
export default function HomeApp({ front }: { front?: Edition }) {
  const gate = useRoleGate(front);
  useEffect(replayEarlyTap, []);
  if (gate.status !== 'ready') return <RoleGate gate={gate} />;
  return <HomePageInner />;
}

function HomePageInner() {
  const { user, loading: authLoading, signInWithGoogle, signOut } = useAuth();
  const edition = useEdition();
  const studio = edition === 'architect';
  const interiorTabs = studio ? STUDIO_INTERIOR_TABS : INTERIOR_TABS;
  const stepAreaRef = useRef<HTMLDivElement>(null);
  const [tried, setTried] = useState<ProjectRequirements | null>(null); // neevv studio: the answer tapped on the front page, which a new brief starts from
  const [chooseOnLanding, setChooseOnLanding] = useState(false); // "Start a project" in the project list opens the chooser

  const [mode, setModeRaw] = useState<AppMode>('landing');
  const modeRef = useRef<AppMode>('landing');
  modeRef.current = mode;
  const [interiorTab, setInteriorTab] = useState<InteriorTab>('moodboard'); // the Interior tab chosen in the left menu

  // A project is open: fetch its other screens now, so that each step opens at once.
  useEffect(() => {
    if (mode === 'landing') { const t = setTimeout(doneResuming, 300); return () => clearTimeout(t); }
    doneResuming();
    const t = setTimeout(() => { Object.values(SCREENS).forEach((load) => { void load().catch(() => { /* asked for again when the screen opens */ }); }); }, 1500);
    return () => clearTimeout(t);
  }, [mode]);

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
    const newPath = modePathMap[newMode] || '/';
    // history is changed here, not inside the state updater (React may run an updater twice)
    if (newMode !== 'landing' && modeRef.current === 'landing') {
      window.history.pushState({ mode: newMode }, '', newPath + window.location.search);
    } else if (newMode === 'landing') {
      window.history.replaceState({ mode: 'landing' }, '', '/' + window.location.search);
    }
    setModeRaw(newMode);
  }, []);

  // neevv studio: a refresh in the middle of a design comes back to it (the browser keeps the step of the page it reloads)
  const refreshedIn = useRef<string | null>(typeof window !== 'undefined' && window.history.state?.step ? String(window.history.state.mode) : null);

  // Read URL path on mount to support direct navigation (e.g., /interiors, /office)
  useEffect(() => {
    const pathModeMap: Record<string, AppMode> = {
      '/interiors': 'interior_only',
      '/office': 'office_design',
      '/room': 'room_design',
      '/upload': 'upload_drawing',
    };
    const initialMode = pathModeMap[window.location.pathname.replace(/\/$/, '')];
    if (initialMode) {
      setModeRaw(initialMode);
      window.history.replaceState({ ...frameworkState(), mode: initialMode }, '', window.location.pathname + window.location.search);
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
  const [clientNote, setClientNote] = useState(''); // neevv studio: the note on Present
  const [interior, setInterior] = useState<InteriorChoices | null>(null); // neevv studio: the interior choices, kept with the project
  const [dashSection, setDashSection] = useState<'overview' | 'business'>('overview');
  const [structuralResult, setStructuralResult] = useState<StructuralDesignResult | null>(null);
  const [bbsResult, setBBSResult] = useState<BBSResult | null>(null);
  const [validationPassed, setValidationPassed] = useState(false);
  const designStatus: DesignStatus = !motherLayoutLocked ? 'concept' : validationPassed ? 'validated' : 'draft';
  const statusBadge = <DesignStatusBadge status={designStatus} />;
  const handleValidationResult = useCallback((report: VerificationResult) => {
    setValidationPassed(report.errorCount === 0 && report.blockedCount === 0);
  }, []);

  // neevv studio: an office has one cost, for the building, the rooms and the services together
  const officeProject = useMemo(() => (officeRequirements ? { ...officeAsProject(officeRequirements), ...(studio && officeRequirements.companyName ? { projectName: officeRequirements.companyName } : {}) } : null), [officeRequirements, studio]);
  const officeWork = useMemo(() => {
    if (!studio || mode !== 'office_design' || !officeRequirements || !officeProject || !selectedLayout || !boq) return null;
    try {
      const { rooms, data } = officeRooms(interior, selectedLayout, officeProject), cost = officeCost(selectedLayout, officeRequirements, boq, data);
      return { rooms, cost, total: cost.total, notPriced: notFitted(selectedLayout, officeRequirements) };
    } catch (e) { console.error('Office cost failed:', e); return null; }
  }, [studio, mode, officeRequirements, officeProject, selectedLayout, boq, interior]);
  const officeTotal = officeWork?.total;

  // neevv studio: the office and single room tools have their own brief, saved so that they reopen as they were
  const toolBrief = useMemo<ToolBrief | undefined>(() => {
    if (!studio) return undefined;
    if (mode === 'office_design' && officeRequirements) return { office: officeRequirements, officeStep, ...(officeTotal ? { officeTotal } : {}) };
    if (mode === 'room_design' && roomDesignType) return { room: { type: roomDesignType, width: roomDesignWidth, depth: roomDesignDepth, style: roomDesignStyle, door: roomDoorWall, window: roomWindowWall } };
    return undefined;
  }, [studio, mode, officeRequirements, officeStep, officeTotal, roomDesignType, roomDesignWidth, roomDesignDepth, roomDesignStyle, roomDoorWall, roomWindowWall]);
  const projectFacts = mode === 'office_design' ? officeRequirements : requirements;
  const { projectId: autoSaveProjectId, saving: autoSaving, lastSaved, saveNow, setCloudProjectId, resetCloudProject } = useProjectAutoSave({
    mode,
    step,
    requirements: requirements ?? undefined,
    selectedLayout: selectedLayout ?? undefined,
    boq: boq ?? undefined,
    drawingsGenerated,
    generatedDrawingTypes,
    clientNote: studio ? clientNote : undefined,
    interior: studio ? interior : undefined,
    toolBrief,
    displayName: studio ? studioProjectName(projectFacts, mode) : undefined,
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


  // The design tool last used. The home page and the project list are places to visit, never the place to return to.
  const workModeRef = useRef<AppMode>('new_build');
  if (mode !== 'landing' && mode !== 'dashboard' && mode !== 'upload_drawing') workModeRef.current = mode;

  // Auto-save to localStorage
  useEffect(() => {
    if (requirements || selectedLayout || boq) {
      const saveData = {
        mode: workModeRef.current,
        officeRequirements,
        officeStep,
        room: { type: roomDesignType, width: roomDesignWidth, depth: roomDesignDepth, style: roomDesignStyle, door: roomDoorWall, window: roomWindowWall },
        step,
        requirements,
        layouts,
        selectedLayout,
        boq,
        customRates,
        drawingsGenerated,
        generatedDrawingTypes,
        clientNote,
        interior,
        interiorTab,
        savedAt: Date.now(),
      };
      try {
        localStorage.setItem('neevv_project_autosave', JSON.stringify(saveData));
      } catch (e) {
        console.warn('Auto-save failed:', e);
      }
    }
  }, [mode, step, requirements, layouts, selectedLayout, boq, customRates, drawingsGenerated, generatedDrawingTypes, clientNote, interior, interiorTab, officeRequirements, officeStep, roomDesignType, roomDesignWidth, roomDesignDepth, roomDesignStyle, roomDoorWall, roomWindowWall]);

  // "Continue your project" on the home page: the saved project is offered, and restored only when the user asks.
  const [resumeRequested, setResumeRequested] = useState(false);
  const [hasSavedProject, setHasSavedProject] = useState(false);

  // Restore from localStorage on mount
  useEffect(() => {
    // When the user navigated directly to a sub-route (e.g. /interiors, /office),
    // the URL-path useEffect above already set the correct mode. Skip restoring
    // a stale localStorage snapshot so it doesn't override the URL-based mode.
    const subRoutePaths = ['/interiors', '/office', '/room', '/upload'];
    const isSubRoute = subRoutePaths.includes(window.location.pathname.replace(/\/$/, ''));
    const refreshed = inStudio() && refreshedIn.current;
    if (isSubRoute && !refreshed) return; // URL route takes priority — don't restore saved project

    try {
      const saved = localStorage.getItem('neevv_project_autosave');
      if (saved) {
        const data = JSON.parse(saved);
        // Only restore if saved within last 24 hours
        if (data.savedAt && Date.now() - data.savedAt < 24 * 60 * 60 * 1000) {
          // On the home page, offer the saved project as a "Continue your project" banner instead of reopening it.
          const isHome = window.location.pathname.replace(/\/$/, '') === '';
          if (refreshed && !resumeRequested && data.mode !== refreshed) { if (isHome) setHasSavedProject(true); return; }
          if (isHome && !resumeRequested && !refreshed) { setHasSavedProject(true); return; }
          if (data.requirements) setRequirements(data.requirements);
          if (data.layouts?.length) setLayouts(data.layouts);
          if (data.selectedLayout) setSelectedLayout(data.selectedLayout);
          if (data.selectedLayout) setMotherLayoutLocked(true);
          if (data.boq) setBOQ(data.boq);
          if (data.customRates) setCustomRates(data.customRates);
          if (data.officeRequirements) setOfficeRequirements(data.officeRequirements);
          if (data.officeRequirements && data.officeStep) setOfficeStep(data.officeStep);
          if (data.room?.type) {
            setRoomDesignType(data.room.type); setRoomDesignWidth(data.room.width); setRoomDesignDepth(data.room.depth);
            setRoomDesignStyle(data.room.style); setRoomDoorWall(data.room.door); setRoomWindowWall(data.room.window);
          }
          // saves made before this was fixed can say "dashboard" or "landing": those were home designs
          setMode(['interior_only', 'office_design', 'room_design'].includes(data.mode) ? data.mode : 'new_build');
          if (data.step) setStep(data.step);
          if (typeof data.drawingsGenerated === 'number') setDrawingsGenerated(data.drawingsGenerated);
          if (data.generatedDrawingTypes?.length) setGeneratedDrawingTypes(data.generatedDrawingTypes);
          if (typeof data.clientNote === 'string') setClientNote(data.clientNote);
          if (data.interior) setInterior(data.interior);
          if (inStudio() && data.interiorTab) setInteriorTab(data.interiorTab);

          // an office has its own brief; its sheets need the structure too
          if (inStudio() && data.mode === 'office_design' && data.selectedLayout && data.officeRequirements) runStructuralDesign(data.selectedLayout, officeAsProject(data.officeRequirements));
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
              const b = inStudio() ? studioBOQ(data.selectedLayout, data.requirements, sr, br) : calculateBOQ(data.selectedLayout, materialRates, data.requirements.floors?.length || 1, sr, br, { city: data.requirements.city, budget: data.requirements.budget, designStyle: data.requirements.designStyle });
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
        const urlMode = pathModeMap[window.location.pathname.replace(/\/$/, '')];
        setModeRaw(urlMode || 'landing');
      }
    };
    window.addEventListener('popstate', handlePopState);
    // Set initial state for landing
    if (window.location.pathname === '/' || !window.history.state?.mode) window.history.replaceState({ ...frameworkState(), mode: 'landing' }, '', window.location.pathname + window.location.search);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Record each step the customer reaches, so Back returns to the previous step.
  useEffect(() => {
    if (mode === 'landing' || mode === 'dashboard') return;
    const cur = window.history.state;
    if (cur?.mode === mode && cur?.step === step && cur?.officeStep === officeStep) return;
    const next = { mode, step, officeStep };
    // the entry made when the flow was opened has no step yet: fill it in rather than adding a second entry
    if (cur?.mode === mode && cur?.step === undefined) window.history.replaceState({ ...frameworkState(), ...next }, '', window.location.pathname + window.location.search);
    else window.history.pushState(next, '', window.location.pathname + window.location.search);
  }, [mode, step, officeStep]);

  // Each step opens at its top, not where the last one was scrolled to.
  useEffect(() => { stepAreaRef.current?.scrollTo(0, 0); }, [step, officeStep, interiorTab]);

  // The Present screen belongs to neevv studio; a project saved on it opens at 3D View on the homeowner site.
  useEffect(() => { if (step === 'present' && !studio) setStep('isometric'); }, [step, studio]);

  const canNavigate = (target: AppStep): boolean => {
    if (mode === 'interior_only') {
      return target === 'interior' && selectedLayout !== null;
    }
    switch (target) {
      case 'requirements': return true;
      case 'layouts': return layouts.length > 0 || (plannerSummary !== null && plannerSummary.status !== 'OK');
      case 'present': return motherLayoutLocked && selectedLayout !== null && boq !== null;
      case 'isometric': return motherLayoutLocked && selectedLayout !== null;
      case 'working': return motherLayoutLocked && selectedLayout !== null;
      case 'rates': return motherLayoutLocked && selectedLayout !== null;
      case 'boq': return motherLayoutLocked && boq !== null;
      case 'verification': return motherLayoutLocked && selectedLayout !== null && boq !== null;
      case 'interior': return motherLayoutLocked && selectedLayout !== null;
      default: return false;
    }
  };

  const handleRequirements = (brief: ProjectRequirements) => {
    setValidationPassed(false);
    const req = studio ? keepPricing(brief, requirements) : brief;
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
      const { structuralResult: result, bbsResult: bbs } = designProject(layout, req, inStudio());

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
      const b = studio ? studioBOQ(layout, req, sr, br) : sr ? calculateBOQ(layout, materialRates, req.floors.length, sr, br, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates);
      setBOQ(b);
    }
    analytics.layoutSelected(layout.id);
    // studio: the choice is marked on the same screen; drawings made for another layout no longer count
    if (!studio) { setStep('isometric'); return; }
    if (selectedLayout && !sameLayout(selectedLayout, layout)) { setGeneratedDrawingTypes([]); setDrawingsGenerated(0); }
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

  // No question asked: the design stays as it is, and the browser's Back returns to it.
  const handleLogoClick = () => {
    window.history.pushState({ mode: 'landing' }, '', '/' + window.location.search); // its own entry, so Back opens this same screen
    setChooseOnLanding(false);
    setMode('landing');
  };

  const handleNewProject = () => {
    if (studio) void saveNow(); // the work of the last seconds
    setMode('landing');
    setTried(null);
    clearProject();
  };
  /** Opens a tool from the home page. neevv studio: another tool starts clean, and the project left behind stays in My projects. */
  const openTool = (tool: AppMode) => {
    analytics.modeSelected(tool);
    if (studio && tool !== 'upload_drawing' && workModeRef.current !== tool && (requirements || selectedLayout || officeRequirements)) { void saveNow(); clearProject(); }
    setMode(tool);
  };

  const clearProject = () => {
    setValidationPassed(false);
    setStep('requirements');
    setRequirements(null);
    setPlannerSummary(null);
    setLayouts([]);
    setSelectedLayout(null);
    setBOQ(null);
    localStorage.removeItem('neevv_project_autosave');
    resetCloudProject();
    setGeneratedDrawingTypes([]);
    setClientNote('');
    setInterior(null);
    setInteriorTab('moodboard');
    setDrawingsGenerated(0);
    setOfficeStep('requirements');
    setOfficeRequirements(null);
    setRoomDesignType('');
    setStructuralResult(null);
    setBBSResult(null);
  };



  const handleUploadConversion = (layout: Layout, req: ProjectRequirements) => {
    setInterior(null); // another building
    if (studio) { void saveNow(); resetCloudProject(); }
    setValidationPassed(false);
    setRequirements(req);
    setSelectedLayout(layout);
    setLayouts([layout]);
    const engineResult = runStructuralDesign(layout, req);
    const materialRates = customRates?.materials ?? [];
    const sr = engineResult?.structuralResult ?? null;
    const br = engineResult?.bbsResult ?? undefined;
    const b = studio ? studioBOQ(layout, req, sr, br) : sr ? calculateBOQ(layout, materialRates, req.floors.length, sr, br, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates);
    setBOQ(b);
    setMotherLayoutLocked(true);
    setMode('new_build');
    setStep('isometric');
  };

  const handleOfficeSubmit = (req: OfficeRequirements) => {
    setOfficeRequirements(req);
    const plans = studio ? officePlans(req) : computeOfficeLayout(req).layouts;
    setLayouts(plans);
    // the same plan again keeps what was chosen
    if (!(studio && selectedLayout && officeRequirements && JSON.stringify(req) === JSON.stringify(officeRequirements))) {
      setSelectedLayout(null);
      setBOQ(null);
      setMotherLayoutLocked(false);
    }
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

  const openToolBrief = (b?: ToolBrief) => {
    if (b?.office) { setOfficeRequirements(b.office); setOfficeStep((b.officeStep as typeof officeStep) ?? 'requirements'); }
    if (b?.room) {
      setRoomDesignType(b.room.type); setRoomDesignWidth(b.room.width); setRoomDesignDepth(b.room.depth);
      setRoomDesignStyle(b.room.style); setRoomDoorWall(b.room.door as Wall); setRoomWindowWall(b.room.window as Wall | 'none');
    }
  };

  const handleOfficeLayoutSelect = (layout: Layout) => {
    setSelectedLayout(layout);
    setMotherLayoutLocked(true);
    // same engines as a home: structure, bar bending, BOQ — all from the locked plan
    if (officeRequirements) {
      const req = officeAsProject(officeRequirements);
      const engineResult = runStructuralDesign(layout, req);
      const sr = engineResult?.structuralResult ?? null;
      setBOQ(studio ? studioBOQ(layout, req, sr, engineResult?.bbsResult) : sr ? calculateBOQ(layout, customRates?.materials ?? [], req.floors.length, sr, engineResult?.bbsResult ?? undefined, { city: req.city, budget: req.budget, designStyle: req.designStyle }) : calculateBOQ(layout, req.floors.length, customRates));
    }
    if (!studio) setOfficeStep('drawings'); // studio: the choice is marked first, as for a home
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
      <div className="bg-sand shadow-sm border-b border-gray-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            onClick={handleLogoClick}
            className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
            title="Back to Home"
          >
            <Home size={18} className="shrink-0 text-gray-500" aria-hidden />
            {studio ? <StudioLogo /> : <img src={BRAND_LOGO_URL} alt="neevv" className="h-7 sm:h-8" />}
          </button>
          <div className="h-6 w-px bg-gray-300 hidden sm:block" />
          <span className="text-xs opacity-80 tracking-wide uppercase hidden sm:inline">
            {mode === 'interior_only' ? 'Interior Design Studio' : mode === 'office_design' ? 'Office Design Studio' : 'Architecture • Structure • MEP • Interiors'}
          </span>
          <span className={`min-w-0 max-w-[8.5rem] sm:max-w-none overflow-hidden whitespace-nowrap ${studio ? 'hidden sm:inline' : ''}`}>{statusBadge}</span>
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

  /* neevv studio: everything besides the steps, listed under them */
  const studioLinks: MenuLink[] = [
    { label: 'My projects', onSelect: () => { setDashSection('overview'); setMode('dashboard'); } },
    ...(user ? [{ label: autoSaving ? 'Saving…' : 'Save', onSelect: () => { handleSave(); }, disabled: autoSaving }] : []),
    ...(!authLoading && (!user || user.isAnonymous) ? [{ label: 'Sign in with Google', onSelect: () => { signInWithGoogle().catch(() => {}); } }] : []),
    { label: 'New project', onSelect: () => { if (window.confirm('Start a new project? Current progress will be saved until you begin a new one.')) handleNewProject(); } },
    ...(selectedLayout ? [{ label: 'Print this page', onSelect: () => { analytics.pdfExported('full_project'); setTimeout(() => window.print(), 100); } }] : []),
    { label: 'Send feedback', onSelect: () => { window.location.href = '/feedback'; } },
    ...(user && !user.isAnonymous ? [{ label: 'Sign out', onSelect: () => { signOut(); } }] : []),
  ];

  const accountLinks = studioLinks.filter((l) => ['Sign in with Google', 'Send feedback', 'Sign out'].includes(l.label));
  const startLinks = studioLinks.filter((l) => l.label === 'My projects' || accountLinks.includes(l)); // a screen with nothing to save yet

  const BRAND_GREEN = '#4f6f52';
  const BRAND_ACCENT = '#E86C2C';

  /* ============ LANDING PAGE ============ */
  if (mode === 'landing') {
    const heroCards = [
      { icon: <Home className="w-6 h-6" />, title: 'Design My Home', subtitle: 'For homeowners & builders', desc: 'Your plot. Your layout. 21+ preliminary drawings — plans, structure, electrical, plumbing — ready for professional review in minutes.', onClick: () => openTool('new_build') },
      { icon: <Palette className="w-6 h-6" />, title: 'Home Interiors', subtitle: 'For homeowners & designers', desc: 'Pick your style, materials, and finishes. See every room come to life in 3D with coordinated plan, elevation, and renders.', onClick: () => openTool('interior_only') },
      { icon: <Building2 className="w-6 h-6" />, title: 'Office Interiors', subtitle: 'For businesses & teams', desc: 'Plan your office layout with MEP points and NBC-guided checks, ready for professional review.', onClick: () => openTool('office_design') },
      { icon: <Sparkles className="w-6 h-6" />, title: 'Design a Room', subtitle: 'Quick start — most shareable', desc: 'Design any single room in minutes. Perfect for trying ideas fast.', onClick: () => openTool('room_design') },
      { icon: <Upload className="w-6 h-6" />, title: 'Upload Your Plan', subtitle: 'For professionals', desc: 'Have an existing drawing? Upload it and get 3D renders, BOQ, and analysis.', onClick: () => openTool('upload_drawing') },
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
    return <><WelcomeBanner /><LandingPage
      edition={edition}
      startWithChooser={chooseOnLanding}
      heroCards={cardsForEdition}
      featureItems={featureItems}
      showcaseItems={showcaseItems}
      howSteps={howSteps}
      tabData={tabData}
      brandGreen={BRAND_GREEN}
      brandAccent={BRAND_ACCENT}
      onUploadClick={() => openTool('upload_drawing')}
      onRoomDesignClick={() => openTool('room_design')}
      onGetStarted={() => openTool('new_build')}
      tried={tried}
      onTry={setTried}
      onDashboardClick={() => { setChooseOnLanding(false); setDashSection('overview'); setMode('dashboard'); }}
    /></>;
  }

  /* ============ DASHBOARD MODE ============ */
  if (mode === 'dashboard') {
    const dashboard = (
      <Dashboard
        initialSection={dashSection}
        frame={studio ? {
          links: accountLinks, onHome: handleLogoClick,
          resume: requirements || officeRequirements ? { label: `Back to ${studioProjectName(workModeRef.current === 'office_design' ? officeRequirements : requirements, workModeRef.current)}`, go: () => setMode(workModeRef.current as AppMode) }
            : hasSavedProject && !resumeRequested ? { label: 'Continue your last project', go: () => setResumeRequested(true) } : undefined,
        } : undefined}
        onNewProject={() => {
          handleNewProject();
          setChooseOnLanding(studio);
        }}
        onOpenProject={(project: SavedProject) => {
          // neevv studio: the project that is still open is newer here than in the list, unless it was changed on another device
          if (studio && project.id === autoSaveProjectId && (requirements || selectedLayout) && !(lastSaved && Date.parse(project.updatedAt) > lastSaved.getTime() + 10000)) { setMode(workModeRef.current); return; }
          if (studio) { void saveNow(); clearProject(); }
          setValidationPassed(false);
          setCloudProjectId(project.id);
          if (project.requirements) setRequirements(project.requirements);
          if (studio && (project.mode || 'new_build') === 'new_build' && project.requirements) {
            // bring back this project's own options, so Layouts never shows another project's plans
            const { result, layouts: options } = generateLayoutsDetailed(project.requirements);
            const saved = project.selectedLayout;
            setLayouts(!saved || options.some((l) => sameLayout(l, saved)) ? options : [saved]);
            setPlannerSummary({ status: result.status, verdict: result.verdict, reasons: result.reasons, alternatives: result.alternatives as PlannerSummary['alternatives'] });
            if (!saved) { setSelectedLayout(null); setBOQ(null); setMotherLayoutLocked(false); }
          }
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
            const office = studio && project.mode === 'office_design' ? project.toolBrief?.office : undefined;
            const brief = office ? officeAsProject(office) : project.requirements;
            if (brief && project.selectedLayout) {
              const engineResult = runStructuralDesign(project.selectedLayout, brief);
              sr = engineResult?.structuralResult ?? null;
              br = engineResult?.bbsResult ?? undefined;
            }
            if (project.requirements) {
              const materialRates = customRates?.materials ?? [];
              const b = studio ? studioBOQ(project.selectedLayout, project.requirements, sr, br) : sr
                ? calculateBOQ(project.selectedLayout, materialRates, project.requirements.floors?.length || 1, sr, br, { city: project.requirements.city, budget: project.requirements.budget, designStyle: project.requirements.designStyle })
                : calculateBOQ(project.selectedLayout, project.requirements.floors?.length || 1, customRates);
              setBOQ(b);
              recalculatedBOQ = true;
            }
          }
          if (project.boq && !recalculatedBOQ) setBOQ(project.boq);
          setDrawingsGenerated(project.drawingsGenerated ?? 0);
          setGeneratedDrawingTypes(project.generatedDrawingTypes ?? []);
          setClientNote(project.clientNote ?? '');
          setInterior(project.interior ?? null);
          if (studio) { setInteriorTab('moodboard'); openToolBrief(project.toolBrief); if (project.mode === 'office_design' && project.toolBrief?.office) setLayouts(officePlans(project.toolBrief.office)); }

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
    );
    if (studio) return dashboard;
    return (
      <div className="flex flex-col h-screen bg-sand">
        <Navbar showBack />
        <div className="flex-1 overflow-auto">
          {hasSavedProject && !resumeRequested && (
            <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
              <span className="text-sm text-gray-800">You have a project from the last 24 hours.</span>
              <button onClick={() => setResumeRequested(true)} className="btn btn-sm btn-primary">Continue your project</button>
            </div>
          )}
          {dashboard}
        </div>
      </div>
    );
  }

  /* Back and Next inside Interior go through its tabs one by one. */
  const tabMove = (dir: 1 | -1): NavMove | undefined => {
    const t = interiorTabs[interiorTabs.findIndex(x => x.id === interiorTab) + dir];
    return t && { label: t.label, go: () => setInteriorTab(t.id) };
  };

  /* ============ ROOM DESIGN MODE ============ */
  if (mode === 'room_design') {
    const designing = step === 'interior' && !!selectedLayout && !!requirements;
    const roomItems: NavItem[] = [
      { id: 'room', label: 'Room and size', state: designing ? 'done' : 'current' },
      { id: 'design', label: 'Design your room', state: designing ? 'current' : 'locked', children: interiorTabs.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) },
    ];
    const roomSelect = (id: string, childId?: string) => { if (childId) setInteriorTab(childId as InteriorTab); if (id === 'room') setStep('requirements'); };
    if (designing && selectedLayout && requirements) {
      const roomInterior = <InteriorDesign tab={interiorTab} onTabChange={setInteriorTab} layout={selectedLayout} requirements={requirements} roomLabel={`${roomDesignType.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} Design • ${roomDesignWidth}×${roomDesignDepth} ft`} choices={interior} onChoices={setInterior} flow="room_design" look={roomDesignStyle as InteriorStyle} />;
      if (studio) return (
        <StudioFrame title={studioProjectName(requirements, 'room_design')} items={roomItems} onSelect={roomSelect} links={studioLinks} onHome={handleLogoClick}
          back={tabMove(-1) ?? { label: 'Room and size', go: () => setStep('requirements') }} next={tabMove(1)}>
          <div ref={stepAreaRef} className="flex-1 overflow-y-auto">{roomInterior}</div>
        </StudioFrame>
      );
      return (
        <div className="flex flex-col h-screen bg-sand">
          <Navbar showBack />
          <AppNav
            items={roomItems}
            onSelect={roomSelect}
            here={interiorTabs.find(t => t.id === interiorTab)?.label ?? 'Design'}
            context={`Step 2 of 2 • ${roomDesignWidth}×${roomDesignDepth} ft`}
            back={tabMove(-1) ?? { label: 'Room and size', go: () => setStep('requirements') }}
            next={tabMove(1)}
          >
          <div ref={stepAreaRef} className="flex-1 overflow-y-auto">
            {roomInterior}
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

    if (studio) return (
      <StudioFrame title="Design a room" items={roomItems} onSelect={roomSelect} links={startLinks} onHome={handleLogoClick} back={{ label: 'Home', go: handleLogoClick }}
        hint="The rest opens once the room is set.">
        <div className="flex-1 overflow-y-auto">
          <StudioRoom rooms={roomTypes} looks={styles} onDone={handleRoomDesignSubmit}
            value={{ type: roomDesignType, width: roomDesignWidth, depth: roomDesignDepth, style: roomDesignStyle, door: roomDoorWall, window: roomWindowWall }}
            onChange={(v) => {
              if (v.type !== undefined) setRoomDesignType(v.type);
              if (v.width !== undefined) setRoomDesignWidth(v.width);
              if (v.depth !== undefined) setRoomDesignDepth(v.depth);
              if (v.style !== undefined) setRoomDesignStyle(v.style);
              if (v.door !== undefined) setRoomDoorWall(v.door);
              if (v.window !== undefined) setRoomWindowWall(v.window);
            }} />
        </div>
      </StudioFrame>
    );
    return (
      <div className="flex flex-col h-screen bg-sand">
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
    if (studio) return <DrawingUpload onConversionComplete={handleUploadConversion} onBack={handleNewProject} frame={{ links: startLinks, onHome: handleLogoClick }} />;
    return (
      <div className="flex flex-col h-screen bg-sand">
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

    const officeName = (x: string) => (studio && x === 'requirements' ? 'Brief' : officeStepLabels[x].replace(/^\S+\s/, ''));
    /* the left menu, the same as in a home design */
    const officeIdx = officeSteps.indexOf(officeStep);
    // neevv studio: Layouts needs the brief, and the steps after it need a chosen plan
    const officeOpen = (i: number) => !studio || (i < 1 || (layouts.length > 0 && (i < 2 || !!selectedLayout)));
    const officeNavItems: NavItem[] = officeSteps.map((x, i) => ({
      id: x,
      label: officeName(x),
      state: x === officeStep ? 'current' : (!studio && i > officeIdx + 1) || !officeOpen(i) ? 'locked' : i < officeIdx && (!studio || i < 2) ? 'done' : 'open',
      children: x === 'interior' ? interiorTabs.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) : undefined,
    }));
    const handleOfficeNav = (id: string, childId?: string) => {
      if (!officeOpen(officeSteps.indexOf(id as typeof officeSteps[number]))) return;
      if (childId) setInteriorTab(childId as InteriorTab);
      if (studio || officeSteps.indexOf(id as typeof officeSteps[number]) <= officeIdx + 1) setOfficeStep(id as typeof officeSteps[number]);
    };
    const officeHere = officeStep === 'interior' ? (interiorTabs.find(t => t.id === interiorTab)?.label ?? 'Interiors') : officeName(officeStep);
    const officeMove = (dir: 1 | -1): NavMove | undefined => {
      if (officeStep === 'interior') { const t = tabMove(dir); if (t) return t; }
      const to = officeSteps[officeIdx + dir];
      // the form has its own button; the steps after Layouts need a chosen layout
      if (!to || officeStep === 'requirements' || (studio && officeStep === 'layouts' && dir > 0) || (officeIdx + dir > 1 && !selectedLayout)) return undefined;
      return { label: officeName(to), go: () => { if (to === 'interior') setInteriorTab(interiorTabs[dir > 0 ? 0 : interiorTabs.length - 1].id); setOfficeStep(to); } };
    };

    const officeScreen = (
        <div ref={stepAreaRef} className="flex-1 overflow-y-auto">
          {officeStep === 'requirements' && (
            studio ? <StudioOfficeBrief initialValues={officeRequirements} onSubmit={handleOfficeSubmit} /> : <OfficeRequirementForm
              onSubmit={handleOfficeSubmit}
              onBack={handleNewProject}
              initialValues={officeRequirements}
            />
          )}

          {officeStep === 'layouts' && layouts.length > 0 && officeRequirements && (
            studio ? <StudioOfficeLayouts layouts={layouts} chosen={selectedLayout} office={officeRequirements} cost={officeTotal} onChoose={handleOfficeLayoutSelect} onNext={() => setOfficeStep('drawings')} /> : <LayoutSelector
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

          {officeStep === 'drawings' && selectedLayout && officeProject && officeWork && (
            <StudioDrawings layout={selectedLayout} letter={layouts.length > 1 ? 'ABC'[layouts.findIndex((l) => sameLayout(l, selectedLayout))] : undefined} requirements={officeProject} boq={boq} structuralResult={structuralResult} bbsResult={bbsResult} drawn={generatedDrawingTypes} onDrawn={handleDrawingGenerated}
              projectId={autoSaveProjectId} office={officeWork} onBusiness={() => { setDashSection('business'); setMode('dashboard'); }} />
          )}
          {!studio && officeStep === 'drawings' && selectedLayout && officeRequirements && (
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
            <InteriorDesign layout={selectedLayout} requirements={officeProject!} cost={officeTotal ? formatCostRange(officeTotal) : undefined} tab={interiorTab} onTabChange={setInteriorTab} choices={interior} onChoices={setInterior} flow="office_design" />
          )}

          {officeStep === 'boq' && selectedLayout && boq && officeWork && (
            <StudioBOQ boq={boq} layout={selectedLayout} office={officeWork.cost} notPriced={officeWork.notPriced} steelByDia={(bbsResult as unknown as { summary?: { byDiameter?: { diaMm: number; totalWeightKg: number }[] } } | null)?.summary?.byDiameter} />
          )}
          {!studio && officeStep === 'boq' && selectedLayout && officeRequirements && (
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
    );
    if (studio) return (
      <StudioFrame title={officeRequirements ? studioProjectName(officeRequirements, 'office_design') : 'New office'} items={officeNavItems} onSelect={handleOfficeNav} back={officeMove(-1)} next={officeMove(1)} links={studioLinks} onHome={handleLogoClick}>
        {officeScreen}
      </StudioFrame>
    );
    return (
      <div className="flex flex-col h-screen bg-sand">
        <Navbar showBack />

        {/* Office Project Context Bar */}
        {officeRequirements && officeStep !== 'requirements' && (
          <div className="bg-gray-50 border-b border-gray-200 px-4 py-1.5 text-center">
            <span className="text-xs text-gray-500">
              🏢 {officeRequirements.companyName || 'Office'} • {officeRequirements.plotWidthFt}×{officeRequirements.plotDepthFt} ft • {officeRequirements.facing}-Facing • {officeRequirements.employeeCount} employees • {officeRequirements.floors.length === 1 ? 'Single Floor' : `${officeRequirements.floors.length} Floors`}
            </span>
          </div>
        )}

        <AppNav items={officeNavItems} onSelect={handleOfficeNav} here={officeHere} context={`Step ${officeIdx + 1} of ${officeSteps.length}`} back={officeMove(-1)} next={officeMove(1)}>
        {officeScreen}
        </AppNav>
      </div>
    );
  }

  const projectLineText = requirements ? `${requirements.plotWidthFt}×${requirements.plotDepthFt} ft • ${requirements.facing}-Facing • ${requirements.bedroomsTotal ?? (requirements.floors.reduce((s: number, f: any) => s + (f.bedrooms || 0), 0) || 2)} BHK` : undefined;
  /* the left menu: one entry per step, with the Interior tabs under Interior */
  const steps: { id: AppStep; label: string; group?: string }[] = studio ? STUDIO_STEPS : STEPS;
  const stepIndex = Math.max(0, steps.findIndex(x => x.id === step));
  const navItems: NavItem[] = steps.map((x, i) => ({
    id: x.id,
    label: x.label,
    group: x.group,
    // studio: only the brief and the layout are ever finished; the other screens are opened as needed
    state: x.id === step ? 'current' : !canNavigate(x.id) ? 'locked' : i < stepIndex && (!studio || i < 2) ? 'done' : 'open',
    children: x.id === 'interior' ? interiorTabs.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) : undefined,
  }));
  const handleNavSelect = (id: string, childId?: string) => {
    if (childId) setInteriorTab(childId as InteriorTab);
    if (canNavigate(id as AppStep) || id === step) setStep(id as AppStep);
  };
  const navHere = step === 'interior' ? (interiorTabs.find(t => t.id === interiorTab)?.label ?? 'Interior') : (steps[stepIndex]?.label ?? '');
  const navContext = [`Stage ${stageOf(step) + 1} of ${STAGES.length}`, projectLineText].filter(Boolean).join(' • ');
  const stepMove = (dir: 1 | -1): NavMove | undefined => {
    if (step === 'interior') { const t = tabMove(dir); if (t) return t; }
    const to = steps[stepIndex + dir];
    // the brief and the rates have their own button, which also saves what was typed
    if (!to || !canNavigate(to.id) || step === 'requirements' || (step === 'rates' && dir > 0) || (studio && step === 'isometric' && dir > 0)) return undefined;
    return { label: to.label, go: () => { if (to.id === 'interior') setInteriorTab(interiorTabs[0].id); setStep(to.id); } };
  };
  const chosenAt = selectedLayout ? layouts.findIndex((l) => sameLayout(l, selectedLayout)) : -1;
  const layoutLetter = chosenAt >= 0 ? String.fromCharCode(65 + chosenAt) : undefined;
  const flat = mode === 'interior_only' && selectedLayout !== null;
  const flatDesign = flat && step === 'interior'; // otherwise the flat's form, reopened

  const shellItems: NavItem[] = flat ? [
    { id: 'flat', label: 'Flat and rooms', state: flatDesign ? 'done' : 'current' },
    { id: 'interior', label: 'Design your flat', state: flatDesign ? 'current' : 'open', children: interiorTabs.map(t => ({ id: t.id, label: t.label, active: t.id === interiorTab })) },
  ] : mode === 'new_build' ? navItems : [];
  const shellSelect = flat ? (id: string, childId?: string) => { if (childId) setInteriorTab(childId as InteriorTab); setStep(id === 'flat' ? 'requirements' : 'interior'); } : handleNavSelect;
  const shellBack = flat ? flatDesign ? (tabMove(-1) ?? { label: 'Flat and rooms', go: () => setStep('requirements') }) : undefined : stepMove(-1);
  const shellNext = flat ? (flatDesign ? tabMove(1) : undefined /* the form has its own button */) : stepMove(1);

  const screen = (
      <div ref={stepAreaRef} className="flex-1 overflow-y-auto">
        {/* NEW BUILD MODE */}
        {mode === 'new_build' && (
          <>
            {step === 'requirements' && <RequirementForm onSubmit={handleRequirements} initialValues={requirements} starter={studio ? tried : null} />}
            {step === 'layouts' && requirements && (
              <div>
                {studio && layouts.every((l) => l.plannerVersion) ? (
                  <StudioCompare layouts={layouts} chosen={motherLayoutLocked ? selectedLayout : null} requirements={requirements} planner={plannerSummary}
                    onChoose={(l) => handleLayoutSelect(prepareLayout(l))} onPresent={() => setStep('present')} onApplyAlternative={handleApplyAlternative} onEditBrief={() => setStep('requirements')} />
                ) : (
                <LayoutSelector layouts={layouts} onSelect={handleLayoutSelect} vastuEnabled={requirements.vastuCompliance} requirements={requirements} layoutLocked={motherLayoutLocked} planner={plannerSummary} onApplyAlternative={handleApplyAlternative} onEditRequirements={() => setStep('requirements')} />
                )}
              </div>
            )}

            {step === 'present' && selectedLayout && requirements && boq && (
              <StudioPresent layout={selectedLayout} requirements={requirements} boq={boq} projectId={autoSaveProjectId} saving={autoSaving} onSave={saveNow} onOpen={setStep}
                note={clientNote} onNote={setClientNote} onBusiness={() => { setDashSection('business'); setMode('dashboard'); }} />
            )}
            {step === 'isometric' && selectedLayout && requirements && (
              <IsometricView layout={selectedLayout} requirements={requirements} structuralResult={structuralResult} cost={boq ? formatCostRange(boq.totalCost) : undefined} onDrawings={() => setStep('working')} />
            )}
            {studio && step === 'working' && selectedLayout && requirements && (
              <StudioDrawings layout={selectedLayout} letter={layoutLetter} requirements={requirements} boq={boq} structuralResult={structuralResult} bbsResult={bbsResult} drawn={generatedDrawingTypes} onDrawn={handleDrawingGenerated}
                projectId={autoSaveProjectId} onLookChange={(seed) => setSelectedLayout((l) => (l ? { ...l, designSeed: seed } : l))} onBusiness={() => { setDashSection('business'); setMode('dashboard'); }} />
            )}
            {!studio && step === 'working' && selectedLayout && requirements && (
              <WorkingDrawings layout={selectedLayout} requirements={requirements} boq={boq} onDrawingGenerated={handleDrawingGenerated} structuralResult={structuralResult} bbsResult={bbsResult} statusBadge={statusBadge} onLookChange={(seed) => setSelectedLayout((l) => (l ? { ...l, designSeed: seed } : l))} />
            )}
            {studio && step === 'rates' && selectedLayout && requirements && (
              <StudioRates requirements={requirements} price={(r) => studioBOQ(selectedLayout, r, structuralResult, bbsResult)} onBOQ={() => setStep('boq')}
                onSave={(pricing) => { const r = { ...requirements, pricing }; setValidationPassed(false); setRequirements(r); setBOQ(studioBOQ(selectedLayout, r, structuralResult, bbsResult)); }} />
            )}
            {!studio && step === 'rates' && selectedLayout && requirements && (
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
              studio ? <StudioBOQ boq={boq} layout={selectedLayout} steelByDia={(bbsResult as unknown as { summary?: { byDiameter?: { diaMm: number; totalWeightKg: number }[] } } | null)?.summary?.byDiameter} />
              : <BOQReport boq={boq} layout={selectedLayout} steelByDia={(bbsResult as unknown as { summary?: { byDiameter?: { diaMm: number; totalWeightKg: number }[] } } | null)?.summary?.byDiameter} />
            )}
            {step === 'verification' && selectedLayout && requirements && (
              studio ? <StudioChecks layout={selectedLayout} requirements={requirements} boq={boq} generatedDrawingTypes={generatedDrawingTypes} onValidationResult={handleValidationResult} onDrawings={() => setStep('working')} />
                : <VerificationReport layout={selectedLayout} requirements={requirements} boq={boq} generatedDrawingTypes={generatedDrawingTypes} onValidationResult={handleValidationResult} />
            )}
            {step === 'interior' && selectedLayout && requirements && (
              <InteriorDesign layout={selectedLayout} requirements={requirements} tab={interiorTab} onTabChange={setInteriorTab} cost={boq ? formatCostRange(boq.totalCost) : undefined} choices={interior} onChoices={setInterior} />
            )}
          </>
        )}

        {/* INTERIOR ONLY MODE */}
        {mode === 'interior_only' && step !== 'interior' && (
          <ApartmentForm key={studio ? `studio-${!!selectedLayout}` : 'home'} onSubmit={handleApartmentSubmit} onBack={handleNewProject} kept={studio ? { layout: selectedLayout, requirements } : undefined} />
        )}
        {mode === 'interior_only' && step === 'interior' && selectedLayout && requirements && (
          <InteriorDesign layout={selectedLayout} requirements={requirements} tab={interiorTab} onTabChange={setInteriorTab} choices={interior} onChoices={setInterior} flow="interior_only" />
        )}
      </div>
  );

  /* ============ MAIN APP ============ */
  if (studio) return (
    <StudioFrame
      title={studioProjectName(requirements, mode)}
      items={shellItems} onSelect={shellSelect} back={shellBack} next={shellNext}
      hint={mode === 'new_build' && !motherLayoutLocked ? 'The rest opens once a layout is chosen.' : undefined}
      links={studioLinks} onHome={handleLogoClick}
    >
      {screen}
    </StudioFrame>
  );
  return (
    <div className="flex flex-col h-screen bg-sand">
      <Navbar showBack />

      {/* Steps: a left panel on laptops, a menu on phones (new build only) */}
      <AppNav
        enabled={mode === 'new_build' || flat}
        items={shellItems}
        onSelect={shellSelect}
        here={flat && !flatDesign ? 'Flat and rooms' : navHere}
        context={flat ? `Step ${flatDesign ? 2 : 1} of 2` : navContext}
        back={shellBack}
        next={shellNext}
      >
        {screen}
      </AppNav>
    </div>
  );
}

