'use client';

import { useCallback, useRef, useEffect, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { Layout, ProjectRequirements, BOQ, OfficeRequirements } from '@/types';
import { interiorForCloud, type InteriorChoices } from '@/utils/interiorChoices';

const DEBOUNCE_MS = 3000;

interface UseProjectAutoSaveArgs {
  mode: string;
  step?: string;
  requirements?: ProjectRequirements;
  selectedLayout?: Layout;
  boq?: BOQ;
  drawingsGenerated?: number;
  generatedDrawingTypes?: string[];
  /** neevv studio: the note shown to the client. Left out of the save when undefined. */
  clientNote?: string;
  /** neevv studio: the interior choices, and what the office and single room tools need to reopen. Left out of the save when undefined. */
  interior?: InteriorChoices | null;
  toolBrief?: ToolBrief;
  /** neevv studio: the name shown on every screen */
  displayName?: string;
}

/** The brief of the office and single room tools, which is not a home brief. */
export interface ToolBrief {
  office?: OfficeRequirements;
  officeStep?: string;
  /** the cost of the whole office, for the list of projects */
  officeTotal?: number;
  room?: { type: string; width: number; depth: number; style: string; door: string; window: string };
}

interface UseProjectAutoSaveResult {
  projectId: string | null;
  saving: boolean;
  lastSaved: Date | null;
  /** Saves at once. True when the latest work is in the cloud. */
  saveNow: () => Promise<boolean>;
  /** Point auto-save at an existing cloud project (e.g. opened from My Projects). */
  setCloudProjectId: (id: string | null) => void;
  /** Forget the current cloud project so the next save creates a new one. */
  resetCloudProject: () => void;
}

const CLOUD_ID_KEY = 'neevv_cloud_project_id';

interface StoredCloudId { id: string; key: string }

/** Identity of the work in progress: same mode + same name (plot/floors) = same project. */
function projectKey(a: UseProjectAutoSaveArgs): string {
  return `${a.mode}|${generateProjectName(a)}`;
}
function readStoredId(): StoredCloudId | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(CLOUD_ID_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v.id === 'string' && typeof v.key === 'string' ? v : null;
  } catch { return null; }
}
function writeStoredId(v: StoredCloudId | null) {
  try {
    if (typeof window === 'undefined') return;
    if (v) window.localStorage.setItem(CLOUD_ID_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(CLOUD_ID_KEY);
  } catch { /* storage unavailable */ }
}

/**
 * Strip fields that shouldn't be persisted to Firestore (e.g. large base64
 * image payloads) from a Layout object before saving.
 */
function stripLayoutForSave(layout: Layout | undefined | null): Layout | undefined {
  if (!layout) return undefined;
  const { imageDataUri, ...rest } = layout as Layout & { imageDataUri?: string };
  return rest as Layout;
}

/**
 * Build a human-friendly project name from the current project data, e.g.
 * "30×40 G+1 Home" for a new build, or "Living Room 15×12" for a room design.
 */
const WORK_MODES = ['new_build', 'interior_only', 'office_design', 'room_design'];

function generateProjectName(args: UseProjectAutoSaveArgs): string {
  const { mode, requirements, selectedLayout } = args;
  if (requirements?.projectName?.trim()) return requirements.projectName.trim();

  const width = requirements?.plotWidthFt ?? selectedLayout?.plotWidthM;
  const depth = requirements?.plotDepthFt ?? selectedLayout?.plotDepthM;
  const floors = requirements?.floors ?? selectedLayout?.floors;

  const floorsLabel = (() => {
    if (floors === undefined || floors === null) return '';
    if (Array.isArray(floors)) {
      if (floors.length === 0) return '';
      return floors.length <= 1 ? 'G' : `G+${floors.length - 1}`;
    }
    if (typeof floors === 'number') {
      if (floors <= 1) return 'G';
      return `G+${floors - 1}`;
    }
    return String(floors);
  })();

  const dimsLabel = width && depth ? `${width}×${depth}` : '';

  switch (mode) {
    case 'new_build':
      return [dimsLabel, floorsLabel, requirements?.bedroomsTotal ? `${requirements.bedroomsTotal}BHK` : '', 'Home'].filter(Boolean).join(' ') || 'New Home Project';
    case 'interior_only':
      return [dimsLabel, 'Interior Design'].filter(Boolean).join(' ') || 'Interior Design Project';
    case 'office_design':
      return [dimsLabel, 'Office Design'].filter(Boolean).join(' ') || 'Office Design Project';
    case 'room_design':
      return dimsLabel ? `Room ${dimsLabel}` : 'Room Design Project';
    default:
      return 'Untitled Project';
  }
}

export function useProjectAutoSave(args: UseProjectAutoSaveArgs): UseProjectAutoSaveResult {
  const { mode, step, requirements, selectedLayout, boq, drawingsGenerated, generatedDrawingTypes, clientNote, interior, toolBrief, displayName } = args;

  const [projectId, setProjectId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const projectIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const generationRef = useRef(0);

  /* neevv studio: work left within the last seconds is still saved, and each tool keeps its own project */
  const workRef = useRef<UseProjectAutoSaveArgs | null>(null);
  const unsavedRef = useRef(false);
  const savedModeRef = useRef<string | null>(null);

  const setCloudProjectId = useCallback((id: string | null) => {
    generationRef.current += 1;
    unsavedRef.current = false;
    savedModeRef.current = null;
    projectIdRef.current = id;
    setProjectId(id);
    writeStoredId(id ? { id, key: projectKey(latestArgsRef.current) } : null);
  }, []);

  const resetCloudProject = useCallback(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    pendingRef.current = false;
    unsavedRef.current = false;
    savedModeRef.current = null;
    generationRef.current += 1;
    projectIdRef.current = null;
    setProjectId(null);
    writeStoredId(null);
  }, []);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestArgsRef = useRef(args);
  const performSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  latestArgsRef.current = args;

  // Only save while the user is inside a design flow. Landing/dashboard/upload screens must never
  // overwrite the saved project's mode or name ("Untitled Project" bug).
  const hasMeaningfulData = useCallback((a: UseProjectAutoSaveArgs) => {
    return WORK_MODES.includes(String(a.mode)) && Boolean(a.requirements || a.selectedLayout);
  }, []);

  const performSave = useCallback(async (): Promise<boolean> => {
    const live = latestArgsRef.current;
    const current = live.displayName !== undefined && !hasMeaningfulData(live) && unsavedRef.current && workRef.current ? workRef.current : live;
    if (!hasMeaningfulData(current)) return false;

    // Serialize saves: a second save while the first (which may be creating the
    // document) is in flight would otherwise create a duplicate project.
    if (inFlightRef.current) {
      pendingRef.current = true;
      return false;
    }
    inFlightRef.current = true;
    let generation = generationRef.current;
    if (current.displayName !== undefined && projectIdRef.current && savedModeRef.current && savedModeRef.current !== current.mode) {
      // a room or an office never writes over the home that was open before it
      projectIdRef.current = null;
      generation = generationRef.current += 1;
    }
    unsavedRef.current = false;

    // After a page reload, keep updating the same cloud project instead of creating a new one.
    if (!projectIdRef.current) {
      const stored = readStoredId();
      if (stored && stored.key === projectKey(current)) {
        projectIdRef.current = stored.id;
        setProjectId(stored.id);
      }
    }

    setSaving(true);
    try {
      const projectData = {
        name: current.displayName ?? generateProjectName(current),
        mode: current.mode,
        step: current.step,
        requirements: current.requirements,
        selectedLayout: stripLayoutForSave(current.selectedLayout),
        boq: current.boq,
        // Count distinct sheets, not generation events (was accumulating to 76+).
        drawingsGenerated: (current.generatedDrawingTypes ?? []).length,
        generatedDrawingTypes: current.generatedDrawingTypes ?? [],
        clientNote: current.clientNote,
        interior: current.interior === undefined ? undefined : interiorForCloud(current.interior),
        toolBrief: current.toolBrief,
      };

      const res = await authFetch('/api/save-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectData,
          projectId: projectIdRef.current || undefined,
        }),
      });

      if (!res.ok) throw new Error(`Auto-save failed (${res.status})`);

      const data = await res.json();
      // Ignore the id if the user started a new project / opened another one meanwhile.
      if (data?.success && data?.projectId && generation === generationRef.current) {
        projectIdRef.current = data.projectId;
        savedModeRef.current = current.mode;
        setProjectId(data.projectId);
        writeStoredId({ id: data.projectId, key: projectKey(current) });
      }
      setLastSaved(new Date());
      return !!data?.success;
    } catch (err) {
      // Swallow errors — auto-save should never interrupt the user's flow.
      // The next debounced attempt (or manual saveNow) will retry.
      if (generation === generationRef.current) unsavedRef.current = true;
      console.error('[useProjectAutoSave] save failed:', err);
      return false;
    } finally {
      setSaving(false);
      inFlightRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void performSaveRef.current?.();
      }
    }
  }, [hasMeaningfulData]);
  performSaveRef.current = performSave;

  const saveNow = useCallback(async () => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    // a save already on its way may hold older work: let it finish, then save again
    for (let i = 0; inFlightRef.current && i < 100; i++) await new Promise((r) => setTimeout(r, 100));
    return performSave();
  }, [performSave]);

  // Debounced auto-save whenever tracked data changes.
  useEffect(() => {
    if (!hasMeaningfulData({ mode, step, requirements, selectedLayout, boq, drawingsGenerated, generatedDrawingTypes, clientNote })) {
      if (displayName !== undefined && unsavedRef.current) void performSave();
      return;
    }

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    workRef.current = latestArgsRef.current;
    unsavedRef.current = true;
    debounceTimer.current = setTimeout(() => {
      performSave();
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
        debounceTimer.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    step,
    requirements,
    selectedLayout,
    boq,
    drawingsGenerated,
    generatedDrawingTypes,
    clientNote,
    interior,
    toolBrief,
    displayName,
    hasMeaningfulData,
    performSave,
  ]);

  // Flush any pending save on unmount.
  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
        performSave();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { projectId, saving, lastSaved, saveNow, setCloudProjectId, resetCloudProject };
}

export default useProjectAutoSave;
