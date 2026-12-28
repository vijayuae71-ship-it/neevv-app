'use client';

import { fitOffice, fitRoom } from '@/utils/fitOffice';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Layout, ProjectRequirements, RoomInterior, InteriorDesignData, InteriorStyle } from '../types';
import { generateInteriorDesign } from '../utils/interiorCalculator';
import { roomClearM } from '../utils/drawingEngine';
import { finalRooms, fitInterior, startInterior, withRooms, type InteriorChoices } from '../utils/interiorChoices';
import { STYLE_TEMPLATES } from '../utils/interiorTemplates';
import InteriorMoodBoard from './InteriorMoodBoard';
import InteriorDrawings from './InteriorDrawings';
import InteriorAIDrawings from './InteriorAIDrawings';
import InteriorTimeline from './InteriorTimeline';
import RoomRestyle from './RoomRestyle';
import { useEdition } from '@/hooks/useEdition';
import { FrameAction } from './StudioFrame';
import { ScreenTitle, Tabs } from './StudioFields';
import { rupeeRange } from './StudioTables';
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
  /** neevv studio: the cost of the whole project, shown on every screen */
  cost?: string;
  /** neevv studio: the interior choices, kept in the project by the page */
  choices?: InteriorChoices | null;
  onChoices?: React.Dispatch<React.SetStateAction<InteriorChoices | null>>;
  /** neevv studio: the tool this is part of, and the look already picked in its brief */
  flow?: string;
  look?: InteriorStyle;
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

/** the same tabs as neevv studio names them */
export const STUDIO_INTERIOR_TABS: { id: InteriorTab; label: string }[] = [
  { id: 'moodboard', label: 'Styles and rooms' }, { id: 'drawings', label: 'Room drawings' }, { id: 'ai_renders', label: 'AI pictures' },
  { id: 'restyle', label: 'Restyle a photo' }, { id: 'timeline', label: 'Work plan' }, { id: 'cost', label: 'Interior cost' },
];
const STUDIO_ABOUT: Partial<Record<InteriorTab, string>> = {
  drawings: 'Six sheets for each room, drawn from the plan and your choices. They are drafts for your review.',
  ai_renders: 'A picture of a room as you set it. It shows the look only.',
  restyle: 'Upload a photo of a real room and see it in another style.',
  timeline: 'The order of work and the days for each trade.',
  cost: 'Finishes, furniture and labour inside the rooms.',
};
const COST_ABOUT: Record<string, string> = {
  new_build: ' This is on top of the building cost.',
  office_design: ' It is part of the whole office cost, so do not add it again.',
};

export const InteriorDesign: React.FC<Props> = ({ layout, requirements, roomLabel, tab, onTabChange, cost, choices, onChoices, flow = 'new_build', look }) => {
  const studio = useEdition() === 'architect';
  const [ownRooms, setOwnRooms] = useState<RoomInterior[] | null>(null);
  // neevv studio: one record in the project feeds the rooms, the drawings and the cost
  const kept = useMemo(() => {
    const c = studio ? fitInterior(choices, layout, flow, look) ?? (look ? startInterior(layout, flow, look, look) : null) : null;
    return c && flow === 'office_design' ? fitOffice(c, layout, requirements) : c;
  }, [studio, choices, layout, flow, look, requirements]);
  useEffect(() => { if (studio && kept && kept !== choices) onChoices?.(kept); }, [studio, kept, choices, onChoices]);
  const keptRooms = useMemo(() => (kept?.done ? finalRooms(kept) : null), [kept]);
  const rooms = studio ? keptRooms : ownRooms;
  const setRooms = (next: RoomInterior[] | null | ((prev: RoomInterior[] | null) => RoomInterior[] | null)) => {
    if (!studio) { setOwnRooms(next); return; }
    onChoices?.((c) => { const now = c && (typeof next === 'function' ? next(finalRooms(c)) : next); return c && now ? withRooms(c, now) : c; });
  };
  const [localTab, setLocalTab] = useState<InteriorTab>('moodboard');
  // The budget is chosen once, on the first page, and carried here.
  const budget = requirements?.budget ?? 'standard';
  const activeTab = tab ?? localTab;
  const setActiveTab = (t: InteriorTab) => { setLocalTab(t); onTabChange?.(t); };

  const clearDims = useMemo(() => roomClearM(layout, requirements), [layout, requirements]);
  const interiorData = useMemo<InteriorDesignData | null>(() => {
    if (!rooms) return null;
    // quantities on the finished (clear) room size — the same figures the interior sheets show
    return generateInteriorDesign(rooms, layout, clearDims, budget, studio);
  }, [rooms, layout, clearDims, budget, studio]);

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
    if (studio) onChoices?.((c) => (c ? { ...c, done: true, check: [] } : c));
    else setRooms(configuredRooms);
    setActiveTab('drawings');
  };

  // keep the active tab visible when the row scrolls on a phone (a hook, so it must run before the early return below)
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activeTab]);

  const parts = <div className="border-b border-studio-ink px-4 py-2 md:px-7"><Tabs label="Parts of the interior" options={STUDIO_INTERIOR_TABS.map((t) => ({ value: t.id, label: t.label }))} value={activeTab} onPick={setActiveTab} /></div>;
  const total = interiorData && <p className="text-[15px] text-studio-body">Interiors, {((n) => `${n} room${n === 1 ? '' : 's'}`)(interiorData.rooms?.length ?? rooms!.length)}<b className="block text-[19px] tabular-nums text-studio-ink">{rupeeRange(interiorData.totalCost)}</b></p>;
  const changed = kept?.check.length ? `The plan changed, so these rooms start from the style again: ${kept.check.join(', ')}.` : '';
  if (studio && (activeTab === 'moodboard' || (!rooms && activeTab !== 'restyle')))
    return <InteriorMoodBoard key="studio" layout={layout} onComplete={handleMoodBoardComplete} cost={cost} kept={kept} fit={flow === 'office_design' ? (r) => fitRoom(r, layout, requirements) : undefined} look={look} tabs={rooms ? parts : undefined} side={rooms ? total : undefined}
      onKeep={(now) => onChoices?.((c) => {
        const base = fitInterior(c, layout, flow, look) ?? startInterior(layout, flow, now.style, look);
        // sample prices are set on the pictures, not here
        return { ...base, style: now.style, step: now.step, rooms: base.rooms.map((k) => { const n = now.rooms.find((x) => x.room.roomId === k.room.roomId); return n ? { ...k, off: n.off, room: { ...n.room, samples: k.room.samples } } : k; }) };
      })}
      note={changed || (activeTab === 'moodboard' ? undefined : kept ? `Review the rooms first. ${STUDIO_INTERIOR_TABS.find((t) => t.id === activeTab)?.label} opens after that.` : `Choose a style first. ${STUDIO_INTERIOR_TABS.find((t) => t.id === activeTab)?.label} opens after that.`)} />;
  if (studio) {
    const selections: Record<string, RoomInterior> = {};
    rooms?.forEach((r) => { selections[r.roomId] = r; });
    const change = (next: RoomInterior) => setRooms((prev) => (prev ?? []).map((r) => (r.roomId === next.roomId ? next : r)));
    return (
      <div className="pb-10 text-[17px] leading-normal">
        {activeTab !== 'drawings' && activeTab !== 'cost' && <FrameAction cost={cost} label={rooms ? 'Interior cost' : 'Choose a style'} goesNext={!!rooms && STUDIO_INTERIOR_TABS[STUDIO_INTERIOR_TABS.findIndex((t) => t.id === activeTab) + 1]?.id === 'cost'} onClick={() => setActiveTab(rooms ? 'cost' : 'moodboard')} />}
        <ScreenTitle title={STUDIO_INTERIOR_TABS.find((t) => t.id === activeTab)!.label}
          side={activeTab !== 'restyle' ? total : undefined}>{STUDIO_ABOUT[activeTab]}{activeTab === 'cost' && COST_ABOUT[flow]}</ScreenTitle>
        {parts}
        {changed && activeTab !== 'restyle' && <p role="status" className="border-b border-studio-ink px-4 py-3 font-semibold md:px-7">{changed} <button type="button" onClick={() => setActiveTab('moodboard')} className="min-h-11 underline underline-offset-4 hover:text-studio-brand">Check them</button></p>}
        {activeTab === 'drawings' && rooms && <InteriorDrawings layout={layout} rooms={rooms} requirements={requirements} onRoomChange={change} cost={cost} />}
        {activeTab === 'ai_renders' && rooms && <div className="studio-plain"><InteriorAIDrawings layout={layout} interiorSelections={selections} moodBoard={STYLE_TEMPLATES[rooms[0]?.style || 'modern_minimalist']} clearDims={clearDims} onRoomChange={change} /></div>}
        {activeTab === 'restyle' && <div className="studio-plain px-4 py-6 md:px-7"><div className="max-w-[760px]"><RoomRestyle /></div></div>}
        {activeTab === 'timeline' && interiorData && <InteriorTimeline phases={interiorData.executionPlan} totalDays={interiorData.totalDurationDays} />}
        {activeTab === 'cost' && interiorData && <InteriorCostReport data={interiorData} rooms={rooms!} layout={layout} clear={clearDims} cost={cost} />}
      </div>
    );
  }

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
      {/* Summary: one line. Not on the Restyle tab, which is about the customer's own photos */}
      {interiorData && activeTab !== 'restyle' && (
        <div className="bg-gray-100 px-3 py-2 flex items-center gap-2 text-xs text-gray-700 border-b border-gray-200 shrink-0 min-w-0">
          <span className="truncate">{rooms.length} rooms · <span className="font-semibold text-green-700">{fmt(Math.round(interiorData.totalCost * 0.9))}–{fmt(Math.round(interiorData.totalCost * 1.1))}</span> · {interiorData.totalDurationDays} days</span>
          <button className="ml-auto shrink-0 btn btn-xs btn-outline btn-warning" onClick={() => { setRooms(null); setActiveTab('moodboard'); }}>Re-configure</button>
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
            <p className="text-xs text-gray-500 mb-3">
              Budget: <span className="font-semibold capitalize">{budget}</span> (set on the first page). Applies to interior finishes and furniture; building BOQ rates are unchanged.
            </p>
            <InteriorCostReport data={interiorData} rooms={rooms} layout={layout} clear={clearDims} />
          </>
        )}
      </div>
    </div>
  );
};
