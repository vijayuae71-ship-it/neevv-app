'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Layout, ProjectRequirements, RoomInterior, InteriorDesignData } from '../types';
import { generateInteriorDesign, type InteriorBudget } from '../utils/interiorCalculator';

const BUDGET_OPTIONS: { value: InteriorBudget; label: string }[] = [
  { value: 'economy', label: 'Economy' },
  { value: 'standard', label: 'Standard' },
  { value: 'premium', label: 'Premium' },
  { value: 'luxury', label: 'Luxury' },
];
import { roomClearM } from '../utils/drawingEngine';
import { STYLE_TEMPLATES } from '../utils/interiorTemplates';
import InteriorMoodBoard from './InteriorMoodBoard';
import InteriorDrawings from './InteriorDrawings';
import InteriorAIDrawings from './InteriorAIDrawings';
import InteriorTimeline from './InteriorTimeline';
import RoomRestyle from './RoomRestyle';
import InteriorCostReport from './InteriorCostReport';
import { useActiveProjectId } from '@/utils/activeProject';
import { fetchProjectSamples, saveProjectSamples } from '@/utils/projectSamplesClient';

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  /** e.g. "Kitchen Design • 10×8 ft"; shown above the cost summary */
  roomLabel?: string;
  /** when the page's left menu shows the tabs, it controls the tab and the phone tab row is hidden */
  tab?: InteriorTab;
  onTabChange?: (t: InteriorTab) => void;
}

export type InteriorTab = 'moodboard' | 'drawings' | 'ai_renders' | 'restyle' | 'timeline' | 'cost';

/** the tabs, in order (the page's left menu lists the same ones) */
export const INTERIOR_TABS: { id: InteriorTab; label: string }[] = [
  { id: 'moodboard', label: 'Mood Board' },
  { id: 'drawings', label: 'Interior Drawings' },
  { id: 'ai_renders', label: 'Renders' },
  { id: 'restyle', label: 'Restyle My Rooms' },
  { id: 'timeline', label: 'Execution Plan' },
  { id: 'cost', label: 'Cost Estimation' },
];

export const InteriorDesign: React.FC<Props> = ({ layout, requirements, roomLabel, tab, onTabChange }) => {
  const [rooms, setRooms] = useState<RoomInterior[] | null>(null);
  const [localTab, setLocalTab] = useState<InteriorTab>('moodboard');
  const [budget, setBudget] = useState<InteriorBudget>('standard');
  const activeTab = tab ?? localTab;
  const setActiveTab = (t: InteriorTab) => { setLocalTab(t); onTabChange?.(t); };

  const clearDims = useMemo(() => roomClearM(layout, requirements), [layout, requirements]);
  const interiorData = useMemo<InteriorDesignData | null>(() => {
    if (!rooms) return null;
    // quantities on the finished (clear) room size — the same figures the interior sheets show
    return generateInteriorDesign(rooms, layout, clearDims, budget);
  }, [rooms, layout, clearDims, budget]);

  /* sample prices follow the saved project: loaded when it opens, saved after each change.
     Saving waits until the load has finished, so stored prices are never overwritten by an empty set. */
  const projectId = useActiveProjectId();
  const [samplesReady, setSamplesReady] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!projectId || !rooms || loadedFor.current === projectId) return;
    loadedFor.current = projectId;
    let cancelled = false;
    fetchProjectSamples(projectId).then((saved) => {
      if (cancelled || saved === null) return;
      setRooms((prev) => (prev ?? []).map((r) => {
        const s = saved[r.roomId];
        // only fill rooms that have no prices yet, and only when the room is the same one
        return s && !r.samples && s.roomName === r.roomName ? { ...r, samples: s.samples } : r;
      }));
      setSamplesReady(projectId);
    });
    return () => { cancelled = true; };
  }, [projectId, rooms]);
  const savedRef = useRef<string>('');
  useEffect(() => {
    if (!projectId || !rooms || samplesReady !== projectId) return;
    const snapshot = JSON.stringify(rooms.map((r) => [r.roomId, r.roomName, r.samples ?? null]));
    if (snapshot === savedRef.current) return;
    const t = setTimeout(() => {
      savedRef.current = snapshot;
      saveProjectSamples(projectId, rooms);
    }, 1500);
    return () => clearTimeout(t);
  }, [projectId, rooms, samplesReady]);

  const handleMoodBoardComplete = (configuredRooms: RoomInterior[]) => {
    setRooms(configuredRooms);
    setActiveTab('drawings');
  };

  // keep the active tab visible when the row scrolls on a phone (a hook, so it must run before the early return below)
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activeTab]);

  if (!rooms) {
    return <InteriorMoodBoard layout={layout} onComplete={handleMoodBoardComplete} />;
  }

  const tabs: { id: InteriorTab; label: string; shortLabel: string; icon: string }[] = [
    { id: 'moodboard', label: 'Mood Board', shortLabel: 'Mood', icon: '🎨' },
    { id: 'drawings', label: 'Interior Drawings', shortLabel: 'Drawings', icon: '📐' },
    { id: 'ai_renders', label: 'neevv Generation Pro Renders', shortLabel: 'Renders', icon: '✨' },
    { id: 'restyle', label: 'Restyle My Rooms', shortLabel: 'Restyle', icon: '📷' },
    { id: 'timeline', label: 'Execution Plan', shortLabel: 'Plan', icon: '📅' },
    { id: 'cost', label: 'Cost Estimation', shortLabel: 'Cost', icon: '💰' },
  ];

  const fmt = (n: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

  return (
    <div className="relative flex flex-col h-full">
      {/* Summary bar: not on the Restyle tab, which is about the customer's own photos, not this project */}
      {interiorData && activeTab !== 'restyle' && (
        <div className="bg-gray-100 px-4 py-2 flex flex-wrap items-center gap-4 text-sm border-b border-gray-200 shrink-0">
          {roomLabel && <span className="text-xs text-gray-500 w-full sm:w-auto">🎨 {roomLabel}</span>}
          <span className="font-semibold text-blue-600">{rooms.length} Rooms Configured</span>
          <span className="text-gray-700">|</span>
          <span>Estimated Cost: <span className="font-bold text-green-600">{fmt(Math.round(interiorData.totalCost * 0.9))} – {fmt(Math.round(interiorData.totalCost * 1.1))}</span> <span className="text-[10px] text-gray-400">(±10%, current market prices)</span></span>
          <span className="text-gray-700">|</span>
          <span>Duration: <span className="font-bold">{interiorData.totalDurationDays} Days</span></span>
          <div className="ml-auto">
            <button
              className="btn btn-xs btn-outline btn-warning"
              onClick={() => { setRooms(null); setActiveTab('moodboard'); }}
            >
              ✏️ Re-configure
            </button>
          </div>
        </div>
      )}

      {/* Tab navigation — scrollable on mobile */}
      <div className={`relative shrink-0 border-b border-gray-200 ${onTabChange ? 'hidden md:block' : ''}`}>
      <div className="pointer-events-none absolute right-0 top-0 h-full w-8 bg-gradient-to-l from-white to-transparent z-10 sm:hidden" aria-hidden="true" />
      <div
        className="scrollbar-hide overflow-x-auto"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        <div className="flex min-w-max px-2 py-2 gap-1">
          {tabs.map(t => (
            <button
              key={t.id}
              data-tab={t.id}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                activeTab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
              onClick={() => setActiveTab(t.id)}
            >
              <span>{t.icon}</span>
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.shortLabel}</span>
            </button>
          ))}
        </div>
      </div>
      </div>
      <style>{`.scrollbar-hide::-webkit-scrollbar { display: none; }`}</style>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-2">
        {activeTab === 'moodboard' && (
          <InteriorMoodBoard layout={layout} onComplete={handleMoodBoardComplete} />
        )}
        {activeTab === 'drawings' && (
          <InteriorDrawings layout={layout} rooms={rooms} requirements={requirements} onRoomChange={(next) => setRooms(prev => (prev ?? []).map(r => (r.roomId === next.roomId ? next : r)))} />
        )}
        {activeTab === 'ai_renders' && (() => {
          const selectionsMap: Record<string, RoomInterior> = {};
          rooms.forEach(r => { selectionsMap[r.roomId] = r; });
          const primaryStyle = rooms[0]?.style || 'modern_minimalist';
          const moodBoard = STYLE_TEMPLATES[primaryStyle];
          return (
            <InteriorAIDrawings
              layout={layout}
              interiorSelections={selectionsMap}
              moodBoard={moodBoard}
              clearDims={clearDims}
              onRoomChange={(next) => setRooms(prev => (prev ?? []).map(r => (r.roomId === next.roomId ? next : r)))}
            />
          );
        })()}
        {activeTab === 'restyle' && <RoomRestyle />}
        {activeTab === 'timeline' && interiorData && (
          <InteriorTimeline phases={interiorData.executionPlan} totalDays={interiorData.totalDurationDays} />
        )}
        {activeTab === 'cost' && interiorData && (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label="Budget level">
              <span className="text-sm font-semibold text-gray-700">Budget level:</span>
              {BUDGET_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setBudget(o.value)}
                  aria-pressed={budget === o.value}
                  className={`px-3 py-1.5 rounded-lg text-sm border ${budget === o.value ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300'}`}
                >
                  {o.label}
                </button>
              ))}
              <span className="text-xs text-gray-500">Applies to interior finishes and furniture. Building BOQ rates are unchanged.</span>
            </div>
            <InteriorCostReport data={interiorData} rooms={rooms} layout={layout} clear={clearDims} />
          </>
        )}
      </div>
    </div>
  );
};
