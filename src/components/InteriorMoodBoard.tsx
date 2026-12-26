'use client';

import React, { useState } from 'react';
import { Room, Layout, InteriorStyle, RoomInterior, RoomFinishType, ColorPalette, InteriorMoodBoard as MoodBoardType } from '../types';
import { STYLE_TEMPLATES, getDefaultFurniture, getDefaultMaterials, mapRoomTypeToFinish } from '../utils/interiorTemplates';
import { RoomPhotoStyle } from './RoomPhotoStyle';
import { useEdition } from '@/hooks/useEdition';
import { FrameAction } from './StudioFrame';
import { Choices, LineField, LineSelect, ScreenTitle, Tabs } from './StudioFields';
import { Block, Facts, rupees } from './StudioTables';

interface Props {
  layout: Layout;
  onComplete: (rooms: RoomInterior[]) => void;
  /** neevv studio: the project cost, and a line when this opened in place of another part */
  cost?: string;
  note?: string;
}

type SubStep = 'style' | 'customize' | 'preview';

const ALL_STYLES: InteriorStyle[] = ['modern_minimalist', 'contemporary_indian', 'traditional', 'industrial', 'scandinavian'];

const FLOORING_OPTIONS = ['Vitrified Tiles', 'Marble', 'Wooden Laminate', 'Concrete Tiles', 'Anti-skid Tiles'];
const WALL_FINISH_OPTIONS = ['Emulsion Paint', 'Texture Paint', 'Wallpaper', 'POP Punning'];
const CEILING_OPTIONS: { label: string; value: RoomInterior['ceilingType'] }[] = [
  { label: 'Plain', value: 'plain' },
  { label: 'Peripheral False Ceiling', value: 'false_ceiling_peripheral' },
  { label: 'Full False Ceiling', value: 'false_ceiling_full' },
  { label: 'Wooden Ceiling', value: 'wooden_ceiling' },
];
const SPECIAL_FEATURE_OPTIONS = ['Accent Wall', 'Wall Niche', 'Mirror Panel', 'LED Profile Lights', 'Cove Lighting'];

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

function getElectricalDefaults(roomType: RoomFinishType) {
  switch (roomType) {
    case 'bedroom':
    case 'master_bedroom':
      return { switches: 3, sockets: 4, dataPoints: 1, lightPoints: 3, fanPoints: 1, acPoints: 1 };
    case 'living':
      return { switches: 4, sockets: 6, dataPoints: 2, lightPoints: 5, fanPoints: 2, acPoints: 1 };
    case 'kitchen':
      return { switches: 3, sockets: 5, dataPoints: 0, lightPoints: 3, fanPoints: 0, acPoints: 0 };
    case 'bathroom':
      return { switches: 2, sockets: 1, dataPoints: 0, lightPoints: 2, fanPoints: 0, acPoints: 0 };
    default:
      return { switches: 2, sockets: 3, dataPoints: 1, lightPoints: 2, fanPoints: 1, acPoints: 0 };
  }
}

function getDefaultCeiling(roomType: RoomFinishType): RoomInterior['ceilingType'] {
  switch (roomType) {
    case 'bedroom':
    case 'master_bedroom':
    case 'living':
      return 'false_ceiling_peripheral';
    default:
      return 'plain';
  }
}

/** Photo shown on each style card. A style without an entry shows no photo. */
const STYLE_PHOTOS: Partial<Record<InteriorStyle, string>> = {
  modern_minimalist: '/style-photos/modern_minimalist.jpg',
  contemporary_indian: '/style-photos/contemporary_indian.jpg',
  traditional: '/style-photos/traditional.jpg',
  industrial: '/style-photos/industrial.jpg',
};

function extractDesignableRooms(layout: Layout): Room[] {
  const allRooms = layout.floors.flatMap(f => f.rooms);
  return allRooms.filter(r =>
    !['staircase', 'passage', 'parking', 'store', 'utility'].includes(r.type)
  );
}

function buildRoomInterior(room: Room, style: InteriorStyle): RoomInterior {
  const finishType = mapRoomTypeToFinish(room.type);
  const furniture = getDefaultFurniture(finishType, style, room.type as string, room.width * room.depth > 2000 ? room.width * room.depth / 1e6 : room.width * room.depth);
  const materials = getDefaultMaterials(finishType, style);
  const palette = { ...STYLE_TEMPLATES[style].palette };

  return {
    roomId: room.id,
    roomName: room.name,
    roomType: finishType,
    style,
    palette,
    flooring: materials.flooring,
    wallFinish: materials.wallFinish,
    ceilingType: getDefaultCeiling(finishType),
    ceilingHeight: getDefaultCeiling(finishType) === 'plain' ? 3000 : 2900,
    furniture,
    electricalPoints: getElectricalDefaults(finishType),
    specialFeatures: [],
  };
}

function initialExclusions(interiors: RoomInterior[]): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  interiors.forEach(ri => {
    out[ri.roomId] = new Set(ri.furniture.filter(fu => fu.defaultSelected === false).map(fu => fu.id));
  });
  return out;
}

function ColorSwatch({ color, size = 24, onClick }: { color: string; size?: number; onClick?: () => void }) {
  return (
    <div
      className="rounded-full border border-gray-200content/20 inline-block cursor-pointer"
      style={{ backgroundColor: color, width: size, height: size, minWidth: size }}
      onClick={onClick}
    />
  );
}

/* ================================================================
   MAIN COMPONENT
   ================================================================ */

export default function InteriorMoodBoard({ layout, onComplete, cost, note }: Props) {
  const studio = useEdition() === 'architect';
  const [subStep, setSubStep] = useState<SubStep>('style');
  const [globalStyle, setGlobalStyle] = useState<InteriorStyle | null>(null);
  const [roomInteriors, setRoomInteriors] = useState<RoomInterior[]>([]);
  const [selectedRoomIdx, setSelectedRoomIdx] = useState(0);
  const [configuredSet, setConfiguredSet] = useState<Set<string>>(new Set());
  // Track excluded furniture per room (by furniture id)
  const [excludedFurniture, setExcludedFurniture] = useState<Record<string, Set<string>>>({});

  const designableRooms = extractDesignableRooms(layout);

  /* ---------- Sub-step 1 handlers ---------- */

  const handleApplyGlobalStyle = () => {
    if (!globalStyle) return;
    const interiors = designableRooms.map(r => buildRoomInterior(r, globalStyle));
    setRoomInteriors(interiors);
    setSelectedRoomIdx(0);
    setConfiguredSet(new Set());
    setExcludedFurniture(initialExclusions(interiors));
    setSubStep('customize');
  };

  /* ---------- Sub-step 2 handlers ---------- */

  const currentRoom = roomInteriors[selectedRoomIdx] as RoomInterior | undefined;

  const updateCurrentRoom = (patch: Partial<RoomInterior>) => {
    setRoomInteriors(prev => {
      const next = [...prev];
      next[selectedRoomIdx] = { ...next[selectedRoomIdx], ...patch };
      return next;
    });
  };

  const handleStyleOverride = (style: InteriorStyle) => {
    if (!currentRoom) return;
    const room = designableRooms[selectedRoomIdx];
    const rebuilt = buildRoomInterior(room, style);
    // keep special features
    rebuilt.specialFeatures = currentRoom.specialFeatures;
    setExcludedFurniture(prev => ({ ...prev, ...initialExclusions([rebuilt]) }));
    setRoomInteriors(prev => {
      const next = [...prev];
      next[selectedRoomIdx] = rebuilt;
      return next;
    });
  };

  const handlePaletteChange = (key: keyof ColorPalette, value: string) => {
    if (!currentRoom) return;
    if (key === 'name') return;
    updateCurrentRoom({ palette: { ...currentRoom.palette, [key]: value } });
  };

  const handleFlooringChange = (name: string) => {
    if (!currentRoom) return;
    updateCurrentRoom({ flooring: { ...currentRoom.flooring, name } });
  };

  const handleWallFinishChange = (name: string) => {
    if (!currentRoom) return;
    updateCurrentRoom({ wallFinish: { ...currentRoom.wallFinish, name } });
  };

  const handleCeilingChange = (val: RoomInterior['ceilingType']) => {
    if (!currentRoom) return;
    updateCurrentRoom({ ceilingType: val, ceilingHeight: val === 'plain' ? 3000 : 2900 });
  };

  const toggleFeature = (feat: string) => {
    if (!currentRoom) return;
    const features = currentRoom.specialFeatures.includes(feat)
      ? currentRoom.specialFeatures.filter(f => f !== feat)
      : [...currentRoom.specialFeatures, feat];
    updateCurrentRoom({ specialFeatures: features });
  };

  const toggleFurnitureItem = (furnId: string) => {
    if (!currentRoom) return;
    const roomId = currentRoom.roomId;
    setExcludedFurniture(prev => {
      const set = new Set(prev[roomId] ?? []);
      if (set.has(furnId)) set.delete(furnId);
      else set.add(furnId);
      return { ...prev, [roomId]: set };
    });
  };

  const [justSaved, setJustSaved] = useState<string | null>(null);

  const saveRoom = () => {
    if (!currentRoom) return;
    const roomId = currentRoom.roomId;
    setConfiguredSet(prev => new Set(prev).add(roomId));
    setJustSaved(roomId);
    setTimeout(() => setJustSaved(null), 1500);

    // Auto-advance to next unconfigured room
    const nextUnconfigured = roomInteriors.findIndex(
      (ri, idx) => idx !== selectedRoomIdx && !configuredSet.has(ri.roomId)
    );
    if (nextUnconfigured >= 0) {
      setTimeout(() => setSelectedRoomIdx(nextUnconfigured), 600);
    }
  };

  const allConfigured = configuredSet.size >= roomInteriors.length;
  const anyConfigured = configuredSet.size > 0;

  const getFloorLabel = (room: Room): string => {
    const fl = layout.floors.find(f => f.floor === room.floor);
    return fl?.floorLabel ?? `Floor ${room.floor}`;
  };

  /* ---------- Sub-step 3 ---------- */

  // Everything the customer keeps is "selected": the BOQ bills exactly these items and the drawings place exactly these
  // (an optional item opted into here used to be drawn and costed on this screen but left out of the BOQ).
  const getFinalRooms = (): RoomInterior[] =>
    roomInteriors.map(ri => {
      const excluded = excludedFurniture[ri.roomId];
      return { ...ri, furniture: ri.furniture.filter(f => !(excluded && excluded.has(f.id))).map(f => ({ ...f, defaultSelected: true })) };
    });

  const roomFurnitureCost = (ri: RoomInterior): number => {
    const excluded = excludedFurniture[ri.roomId];
    return ri.furniture
      .filter(f => !(excluded && excluded.has(f.id)))
      .reduce((s, f) => s + f.estimatedCost, 0);
  };

  const totalEstimatedCost = roomInteriors.reduce((s, ri) => s + roomFurnitureCost(ri), 0);

  /* ================================================================
     RENDER
     ================================================================ */

  if (studio) {
    const steps: { value: SubStep; label: string }[] = [{ value: 'style', label: '1. Style' }, { value: 'customize', label: '2. Rooms' }, { value: 'preview', label: '3. Review' }];
    const started = roomInteriors.length > 0;
    const go = (to: SubStep) => { setSubStep(to); window.setTimeout(() => document.getElementById('interior-top')?.scrollIntoView({ block: 'start' }), 0); };
    const swatches = (p: ColorPalette) => <span className="flex gap-1.5" aria-hidden>{[p.primary, p.secondary, p.accent, p.wall, p.ceiling].map((c, i) => <span key={i} className="h-5 w-5 border border-studio-ink" style={{ backgroundColor: c }} />)}</span>;
    const titles: Record<SubStep, [string, string]> = {
      style: ['Choose a style', 'It fills in the finishes and furniture for every room. You can change each room next.'],
      customize: ['Set each room', 'Every room starts from the style. Change only what you want to.'],
      preview: ['Review the rooms', 'Next come the interior drawings and the interior cost.'],
    };
    const room = currentRoom, bath = room && mapRoomTypeToFinish(designableRooms[selectedRoomIdx]?.type) === 'bathroom';
    const withOwn = (list: string[], own: string) => (list.includes(own) ? list : [own, ...list]).map((v) => ({ value: v, label: v }));
    const rateField = (label: string, m: RoomInterior['flooring'], save: (rate: number) => void) => (
      <LineField label={`${label}, ₹ per ${m.unit === 'sqft' ? 'sq ft' : m.unit}`} type="number" inputMode="decimal" min={0} value={m.ratePerUnit} onChange={(e) => save(Math.max(0, Number(e.target.value) || 0))} />
    );
    return (
      <div id="interior-top" className="pb-10 text-[17px] leading-normal">
        {subStep === 'style' && <FrameAction cost={cost} label="Set the rooms" disabled={!globalStyle} onClick={() => { if (!started || roomInteriors[0].style !== globalStyle) handleApplyGlobalStyle(); go('customize'); }} />}
        {subStep === 'customize' && <FrameAction cost={cost} label="Review the rooms" onClick={() => go('preview')} />}
        {subStep === 'preview' && <FrameAction cost={cost} label="Draw the rooms" onClick={() => onComplete(getFinalRooms())} />}
        <ScreenTitle title={titles[subStep][0]}>{note && <p className="mb-1 font-semibold text-studio-ink">{note}</p>}<p>{titles[subStep][1]}</p></ScreenTitle>
        {started && <div className="border-b border-studio-ink px-4 py-2 md:px-7"><Tabs label="Interior steps" options={steps} value={subStep} onPick={go} /></div>}

        {subStep === 'style' && (<>
          <ul className="grid md:grid-cols-2 xl:grid-cols-3">
            {ALL_STYLES.map((k) => {
              const t = STYLE_TEMPLATES[k], on = globalStyle === k;
              return (
                <li key={k} className="border-b border-studio-line md:border-r">
                  <button type="button" aria-pressed={on} onClick={() => setGlobalStyle(k)} className="group flex h-full w-full flex-col px-4 py-5 text-left md:px-7">
                    {STYLE_PHOTOS[k] && <img src={STYLE_PHOTOS[k]} alt={`${t.styleName} living room`} className="mb-3 aspect-[16/9] w-full object-cover" loading="lazy" />}
                    <span className={`text-[21px] font-bold ${on ? 'studio-picked text-studio-brand' : 'group-hover:text-studio-brand'}`}>{t.styleName}</span>
                    <span className="mb-3 mt-2 text-studio-body">{t.keyMaterials.slice(0, 3).join(', ')}</span>
                    {swatches(t.palette)}
                  </button>
                </li>
              );
            })}
          </ul>
          {started && globalStyle && roomInteriors[0].style !== globalStyle && <p role="status" className="px-4 py-4 font-semibold md:px-7">A new style replaces the changes you made to the rooms.</p>}
          <Block title="Or start from a photo" note="Upload a photo of an existing room to see which styles suit it."><div className="studio-plain"><RoomPhotoStyle chosen={globalStyle} onChoose={(st) => setGlobalStyle(st)} /></div></Block>
        </>)}

        {subStep === 'customize' && room && (<>
          <div className="border-b border-studio-ink px-4 py-2 md:px-7"><div className="py-2 md:hidden"><LineSelect label="Room" value={String(selectedRoomIdx)} onChange={(e) => setSelectedRoomIdx(Number(e.target.value))} options={roomInteriors.map((ri, i) => ({ value: String(i), label: ri.roomName }))} /></div><Tabs className="hidden md:flex" label="Rooms" options={roomInteriors.map((ri, i) => ({ value: i, label: ri.roomName }))} value={selectedRoomIdx} onPick={setSelectedRoomIdx} /></div>
          <Block title={room.roomName}>
            <div className="grid max-w-[760px] grid-cols-2 gap-x-6 gap-y-5">
              <LineSelect wide label="Style of this room" value={room.style} onChange={(e) => handleStyleOverride(e.target.value as InteriorStyle)} options={ALL_STYLES.map((s) => ({ value: s, label: STYLE_TEMPLATES[s].styleName }))} />
              <LineSelect label="Floor" value={room.flooring.name} onChange={(e) => handleFlooringChange(e.target.value)} options={withOwn(FLOORING_OPTIONS, room.flooring.name)} />
              {rateField('Floor rate', room.flooring, (ratePerUnit) => updateCurrentRoom({ flooring: { ...room.flooring, ratePerUnit } }))}
              <LineSelect label={bath ? 'Wall tiles' : 'Walls'} value={room.wallFinish.name} onChange={(e) => handleWallFinishChange(e.target.value)}
                options={bath ? withOwn(['Ceramic Wall Tiles — Skirting (150mm)', 'Ceramic Wall Tiles — Dado (900mm)', 'Ceramic Wall Tiles — Half Wall (1200mm)', 'Ceramic Wall Tiles (up to 7 ft)', 'Ceramic Wall Tiles — Floor to Ceiling'], room.wallFinish.name).map((o) => ({ ...o, label: o.label.replace('Ceramic Wall Tiles — ', '').replace('Ceramic Wall Tiles (up to 7 ft)', 'Up to 7 ft') })) : withOwn(WALL_FINISH_OPTIONS, room.wallFinish.name)} />
              {rateField('Wall rate', room.wallFinish, (ratePerUnit) => updateCurrentRoom({ wallFinish: { ...room.wallFinish, ratePerUnit } }))}
            </div>
            <p className="mt-3 max-w-[72ch] text-[15px] text-studio-body">A rate stays the same when you change the material, so check it.</p>
          </Block>
          <Block><div className="max-w-[760px]"><Choices small legend="Ceiling" options={CEILING_OPTIONS.map((o) => ({ value: o.value, label: o.label.charAt(0) + o.label.slice(1).toLowerCase() }))} value={room.ceilingType} onPick={handleCeilingChange} /></div></Block>
          <Block title="Colours"><div className="flex flex-wrap gap-x-6 gap-y-3">
            {(['primary', 'secondary', 'accent', 'wall', 'ceiling'] as const).map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-2.5 capitalize"><input type="color" value={room.palette[k]} onChange={(e) => handlePaletteChange(k, e.target.value)} className="h-11 w-11 cursor-pointer border border-studio-ink bg-transparent p-0" />{k === 'primary' ? 'Main' : k === 'secondary' ? 'Second' : k}</label>
            ))}</div></Block>
          <Block title="Furniture" note="Untick what the room does not need. Sizes are width, depth and height in mm.">
            <ul className="max-w-[760px]">
              {room.furniture.map((f) => (
                <li key={f.id} className="border-t border-studio-line"><label className="grid cursor-pointer grid-cols-[22px_1fr_auto] items-start gap-x-3 py-2.5">
                  <input type="checkbox" checked={!excludedFurniture[room.roomId]?.has(f.id)} onChange={() => toggleFurnitureItem(f.id)} className="mt-1 h-5 w-5 accent-[var(--color-studio-brand)]" />
                  <span className="min-w-0"><b className="font-semibold">{f.name}</b><span className="block text-[15px] text-studio-body">{f.widthMM} × {f.depthMM} × {f.heightMM}, {f.material}</span></span>
                  <span className="tabular-nums">{rupees(f.estimatedCost)}</span></label></li>
              ))}
              <li className="flex justify-between border-t border-studio-ink py-2.5 font-bold tabular-nums"><span>Furniture in this room</span><span>{rupees(roomFurnitureCost(room))}</span></li>
            </ul>
          </Block>
          <Block title="Extras"><div className="grid max-w-[760px] sm:grid-cols-2">
            {SPECIAL_FEATURE_OPTIONS.map((f) => <label key={f} className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-studio-line"><input type="checkbox" checked={room.specialFeatures.includes(f)} onChange={() => toggleFeature(f)} className="h-5 w-5 accent-[var(--color-studio-brand)]" />{f.charAt(0) + f.slice(1).toLowerCase().replace('led', 'LED')}</label>)}
          </div></Block>
          {selectedRoomIdx < roomInteriors.length - 1 && <p className="px-4 py-5 md:px-7"><button type="button" onClick={() => { setSelectedRoomIdx(selectedRoomIdx + 1); go('customize'); }} className="min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand">Go to {roomInteriors[selectedRoomIdx + 1].roomName}</button></p>}
        </>)}

        {subStep === 'preview' && (<>
          <Block><Facts rows={[{ label: 'Rooms', value: roomInteriors.length }, { label: 'Furniture in all rooms', value: rupees(totalEstimatedCost), note: 'Finishes and labour are added in the interior cost.' }]} /></Block>
          {getFinalRooms().map((ri, i) => (
            <Block key={ri.roomId} title={ri.roomName} note={`${designableRooms[i] ? `${getFloorLabel(designableRooms[i]).charAt(0)}${getFloorLabel(designableRooms[i]).slice(1).toLowerCase()}, ` : ''}${STYLE_TEMPLATES[ri.style].styleName}`}>
              {swatches(ri.palette)}
              <div className="mt-3"><Facts rows={[
                { label: 'Floor', value: ri.flooring.name }, { label: 'Walls', value: ri.wallFinish.name },
                { label: 'Ceiling', value: CEILING_OPTIONS.find((o) => o.value === ri.ceilingType)?.label ?? ri.ceilingType },
                { label: `Furniture, ${ri.furniture.length} ${ri.furniture.length === 1 ? 'item' : 'items'}`, value: rupees(roomFurnitureCost(roomInteriors[i])) },
                ...(ri.specialFeatures.length ? [{ label: 'Extras', value: ri.specialFeatures.join(', ') }] : []),
              ]} /></div>
              <button type="button" onClick={() => { setSelectedRoomIdx(i); go('customize'); }} className="mt-2 min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand">Change this room</button>
            </Block>
          ))}
        </>)}
      </div>
    );
  }

  return (
    <div className="relative w-full px-4 pb-4 pt-1">

      {/* ---------- STEP INDICATOR ---------- */}
      <div className="flex items-center gap-2 mb-6 overflow-x-auto" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
        {(['style', 'customize', 'preview'] as SubStep[]).map((step, i) => {
          const labels = ['Style Selection', 'Room Customization', 'Mood Board Preview'];
          const shortLabels = ['Style', 'Rooms', 'Preview'];
          const active = step === subStep;
          return (
            <React.Fragment key={step}>
              {i > 0 && <div className="hidden sm:block flex-1 h-px bg-gray-300" />}
              <span className={`badge ${active ? 'badge-primary' : 'badge-ghost'} text-xs whitespace-nowrap flex-shrink-0`}>
                {i + 1}. <span className="hidden sm:inline">{labels[i]}</span><span className="sm:hidden">{shortLabels[i]}</span>
              </span>
            </React.Fragment>
          );
        })}
      </div>

      {/* ================================================================
         SUB-STEP 1 — GLOBAL STYLE SELECTION
         ================================================================ */}
      {subStep === 'style' && (
        <div>
          <h2 className="text-xl font-bold mb-4">Choose a Base Interior Style</h2>
          <RoomPhotoStyle chosen={globalStyle} onChoose={(st) => setGlobalStyle(st)} />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ALL_STYLES.map(styleKey => {
              const tpl = STYLE_TEMPLATES[styleKey];
              const selected = globalStyle === styleKey;
              return (
                <div
                  key={styleKey}
                  className={`card bg-gray-100 cursor-pointer transition-all ${selected ? 'ring-2 ring-primary' : 'hover:ring-1 hover:ring-gray-300'}`}
                  onClick={() => setGlobalStyle(styleKey)}
                >
                  {STYLE_PHOTOS[styleKey] && (
                    <img
                      src={STYLE_PHOTOS[styleKey]}
                      alt={`${tpl.styleName} living room`}
                      className="w-full h-40 object-cover rounded-t-2xl"
                      loading="lazy"
                    />
                  )}
                  <div className="card-body p-4">
                    <h3 className="text-lg font-bold">{tpl.styleName}</h3>
                    <p className="text-sm opacity-80 mb-3">{tpl.description}</p>

                    {/* palette swatches */}
                    <div className="flex gap-2 mb-3">
                      {[tpl.palette.primary, tpl.palette.secondary, tpl.palette.accent, tpl.palette.wall, tpl.palette.ceiling].map((c, ci) => (
                        <span key={ci}><ColorSwatch color={c} /></span>
                      ))}
                    </div>

                    {/* key materials */}
                    <div className="flex flex-wrap gap-1 mb-2">
                      {tpl.keyMaterials.slice(0, 4).map((m, mi) => (
                        <span key={mi} className="badge badge-sm badge-outline text-xs">{m}</span>
                      ))}
                    </div>

                    {/* key furniture */}
                    <div className="text-xs opacity-70">
                      {tpl.keyFurniture.slice(0, 3).join(' • ')}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 text-right">
            <button
              className="btn btn-primary"
              disabled={!globalStyle}
              onClick={handleApplyGlobalStyle}
            >
              Apply &amp; Customize Rooms
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
         SUB-STEP 2 — ROOM-BY-ROOM CUSTOMIZATION
         ================================================================ */}
      {subStep === 'customize' && currentRoom && (
        <div className="flex flex-col lg:flex-row gap-4">
          {/* --- Left sidebar: room list --- */}
          <div className="lg:w-56 shrink-0">
            <div className="text-sm font-semibold mb-2">
              Rooms ({configuredSet.size}/{roomInteriors.length} configured)
            </div>
            <ul className="menu bg-gray-100 rounded-box w-full max-h-[60vh] overflow-y-auto">
              {roomInteriors.map((ri, idx) => {
                const done = configuredSet.has(ri.roomId);
                const active = idx === selectedRoomIdx;
                return (
                  <li key={ri.roomId}>
                    <button
                      className={`text-sm justify-between ${active ? 'active' : ''}`}
                      onClick={() => setSelectedRoomIdx(idx)}
                    >
                      <span className="truncate">{ri.roomName}</span>
                      {done && <span className="text-green-600 text-xs">✓</span>}
                    </button>
                  </li>
                );
              })}
            </ul>

            <button
              className="btn btn-primary btn-sm w-full mt-3"
              disabled={!anyConfigured}
              onClick={() => setSubStep('preview')}
            >
              Review Mood Board ({configuredSet.size}/{roomInteriors.length} rooms)
            </button>
            <button
              className="btn btn-ghost btn-xs w-full mt-1"
              onClick={() => setSubStep('style')}
            >
              ← Back to Style
            </button>
          </div>

          {/* --- Right panel: room editor --- */}
          <div className="flex-1 bg-gray-100 rounded-xl p-4 space-y-5 overflow-y-auto max-h-[75vh]">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{currentRoom.roomName}</h3>
              <span className="badge badge-sm">{currentRoom.roomType}</span>
            </div>

            {/* Style Override */}
            <div>
              <label className="text-sm font-semibold block mb-1">Style Override</label>
              <select
                className="select select-bordered select-sm w-full max-w-xs"
                value={currentRoom.style}
                onChange={e => handleStyleOverride(e.target.value as InteriorStyle)}
              >
                {ALL_STYLES.map(s => (
                  <option key={s} value={s}>{STYLE_TEMPLATES[s].styleName}</option>
                ))}
              </select>
            </div>

            {/* Color Palette */}
            <div>
              <label className="text-sm font-semibold block mb-1">Color Palette — {currentRoom.palette.name}</label>
              <div className="flex gap-3 flex-wrap">
                {(['primary', 'secondary', 'accent', 'wall', 'ceiling'] as const).map(key => (
                  <label key={key} className="flex flex-col items-center gap-1">
                    <div className="relative">
                      <ColorSwatch color={currentRoom.palette[key]} />
                      <input
                        type="color"
                        className="absolute inset-0 opacity-0 cursor-pointer w-6 h-6"
                        value={currentRoom.palette[key]}
                        onChange={e => handlePaletteChange(key, e.target.value)}
                      />
                    </div>
                    <span className="text-xs opacity-80 capitalize">{key}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Flooring */}
            <div>
              <label className="text-sm font-semibold block mb-1">Flooring</label>
              <div className="flex items-center gap-3 flex-wrap">
                <select
                  className="select select-bordered select-sm"
                  value={currentRoom.flooring.name}
                  onChange={e => handleFlooringChange(e.target.value)}
                >
                  {FLOORING_OPTIONS.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                  {/* keep current if not in list */}
                  {!FLOORING_OPTIONS.includes(currentRoom.flooring.name) && (
                    <option value={currentRoom.flooring.name}>{currentRoom.flooring.name}</option>
                  )}
                </select>
                <span className="text-xs opacity-80">
                  {currentRoom.flooring.finish} • {fmt(currentRoom.flooring.ratePerUnit)}/{currentRoom.flooring.unit}
                </span>
              </div>
            </div>

            {/* Wall Finish */}
            <div>
              <label className="text-sm font-semibold block mb-1">Wall Finish</label>
              <div className="flex items-center gap-3 flex-wrap">
                <select
                  className="select select-bordered select-sm"
                  value={currentRoom.wallFinish.name}
                  onChange={e => handleWallFinishChange(e.target.value)}
                >
                  {WALL_FINISH_OPTIONS.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                  {!WALL_FINISH_OPTIONS.includes(currentRoom.wallFinish.name) && (
                    <option value={currentRoom.wallFinish.name}>{currentRoom.wallFinish.name}</option>
                  )}
                </select>
                <span className="text-xs opacity-80">
                  {currentRoom.wallFinish.finish} • {fmt(currentRoom.wallFinish.ratePerUnit)}/{currentRoom.wallFinish.unit}
                </span>
              </div>
            </div>

            {/* Tile Height — only for bathrooms */}
            {mapRoomTypeToFinish(designableRooms[selectedRoomIdx]?.type) === 'bathroom' && (
              <div>
                <label className="text-sm font-semibold block mb-1">Tile Height</label>
                <select
                  className="select select-bordered select-sm w-full max-w-xs"
                  value={currentRoom.wallFinish.name}
                  onChange={e => updateCurrentRoom({ wallFinish: { ...currentRoom.wallFinish, name: e.target.value } })}
                >
                  <option value="Ceramic Wall Tiles — Skirting (150mm)">Skirting (150mm)</option>
                  <option value="Ceramic Wall Tiles — Dado (900mm)">Dado (900mm)</option>
                  <option value="Ceramic Wall Tiles — Half Wall (1200mm)">Half Wall (1200mm)</option>
                  <option value="Ceramic Wall Tiles (up to 7 ft)">Up to 7 ft (2100mm)</option>
                  <option value="Ceramic Wall Tiles — Floor to Ceiling">Floor to Ceiling</option>
                  {![ 'Ceramic Wall Tiles — Skirting (150mm)','Ceramic Wall Tiles — Dado (900mm)','Ceramic Wall Tiles — Half Wall (1200mm)','Ceramic Wall Tiles (up to 7 ft)','Ceramic Wall Tiles — Floor to Ceiling'].includes(currentRoom.wallFinish.name) && (
                    <option value={currentRoom.wallFinish.name}>{currentRoom.wallFinish.name}</option>
                  )}
                </select>
              </div>
            )}

            {/* Ceiling Type */}
            <div>
              <label className="text-sm font-semibold block mb-1">Ceiling Type</label>
              <div className="flex flex-wrap gap-3">
                {CEILING_OPTIONS.map(opt => (
                  <label key={opt.value} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      name="ceiling"
                      className="radio radio-sm radio-primary"
                      checked={currentRoom.ceilingType === opt.value}
                      onChange={() => handleCeilingChange(opt.value)}
                    />
                    <span className="text-sm">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Furniture List */}
            <div>
              <label className="text-sm font-semibold block mb-1">Furniture</label>
              <div className="overflow-x-auto">
                <table className="table table-xs w-full">
                  <thead>
                    <tr>
                      <th className="w-8">Inc.</th>
                      <th>Item</th>
                      <th>Dimensions (W×D×H)</th>
                      <th>Material</th>
                      <th className="text-right">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentRoom.furniture.map(f => {
                      const excluded = excludedFurniture[currentRoom.roomId];
                      const isExcluded = excluded ? excluded.has(f.id) : false;
                      return (
                        <tr key={f.id} className={isExcluded ? 'opacity-80' : ''}>
                          <td>
                            <input
                              type="checkbox"
                              className="checkbox checkbox-xs checkbox-primary"
                              checked={!isExcluded}
                              onChange={() => toggleFurnitureItem(f.id)}
                            />
                          </td>
                          <td className="text-xs">{f.name}</td>
                          <td className="text-xs">{f.widthMM}×{f.depthMM}×{f.heightMM}</td>
                          <td className="text-xs">{f.material}</td>
                          <td className="text-xs text-right">{fmt(f.estimatedCost)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="text-xs text-right mt-1 opacity-70">
                Room furniture total: {fmt(roomFurnitureCost(currentRoom))}
              </div>
            </div>

            {/* Special Features */}
            <div>
              <label className="text-sm font-semibold block mb-1">Special Features</label>
              <div className="flex flex-wrap gap-3">
                {SPECIAL_FEATURE_OPTIONS.map(feat => (
                  <label key={feat} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs checkbox-primary"
                      checked={currentRoom.specialFeatures.includes(feat)}
                      onChange={() => toggleFeature(feat)}
                    />
                    <span className="text-sm">{feat}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Save Room + Navigation */}
            <div className="pt-2 flex items-center gap-3">
              {justSaved === currentRoom.roomId ? (
                <button className="btn btn-success btn-sm gap-1" disabled>
                  ✓ Saved!
                </button>
              ) : configuredSet.has(currentRoom.roomId) ? (
                <button className="btn btn-outline btn-primary btn-sm gap-1" onClick={saveRoom}>
                  ✓ Update Room
                </button>
              ) : (
                <button className="btn btn-primary btn-sm gap-1" onClick={saveRoom}>
                  Save Room
                </button>
              )}

              {/* Quick nav buttons */}
              {selectedRoomIdx > 0 && (
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSelectedRoomIdx(selectedRoomIdx - 1)}
                >
                  ← Prev Room
                </button>
              )}
              {selectedRoomIdx < roomInteriors.length - 1 && (
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSelectedRoomIdx(selectedRoomIdx + 1)}
                >
                  Next Room →
                </button>
              )}

              {anyConfigured && (
                <button
                  className="btn btn-accent btn-sm ml-auto"
                  onClick={() => setSubStep('preview')}
                >
                  All Done → Review Mood Board
                </button>
              )}
            </div>

            {/* Progress hint */}
            {!allConfigured && (
              <div className="text-xs opacity-80 mt-1">
                {anyConfigured
                  ? `${configuredSet.size}/${roomInteriors.length} rooms configured — you can preview now or continue`
                  : `Save at least one room to unlock the Mood Board preview`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
         SUB-STEP 3 — MOOD BOARD PREVIEW
         ================================================================ */}
      {subStep === 'preview' && (
        <div>
          <h2 className="text-xl font-bold mb-4">Interior Mood Board Preview</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {roomInteriors.map((ri, idx) => {
              const room = designableRooms[idx];
              const floorLabel = room ? getFloorLabel(room) : '';
              const excluded = excludedFurniture[ri.roomId];
              const includedFurniture = ri.furniture.filter(f => !(excluded && excluded.has(f.id)));
              const furnCost = includedFurniture.reduce((s, f) => s + f.estimatedCost, 0);

              return (
                <div key={ri.roomId} className="card bg-gray-100">
                  <div className="card-body p-4">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-bold text-sm">{ri.roomName}</h4>
                      <span className="badge badge-xs badge-ghost">{floorLabel}</span>
                    </div>

                    <div className="text-xs opacity-70 mb-2">
                      {STYLE_TEMPLATES[ri.style].styleName}
                    </div>

                    {/* palette */}
                    <div className="flex gap-1 mb-2">
                      {[ri.palette.primary, ri.palette.secondary, ri.palette.accent, ri.palette.wall, ri.palette.ceiling].map((c, ci) => (
                        <span key={ci}><ColorSwatch color={c} size={18} /></span>
                      ))}
                    </div>

                    <div className="text-xs space-y-0.5">
                      <div><span className="opacity-80">Flooring:</span> {ri.flooring.name}</div>
                      <div><span className="opacity-80">Wall:</span> {ri.wallFinish.name}</div>
                      <div><span className="opacity-80">Ceiling:</span> {ri.ceilingType.replace(/_/g, ' ')}</div>
                      <div>
                        <span className="opacity-80">Furniture:</span> {includedFurniture.length} items — {fmt(furnCost)}
                      </div>
                    </div>

                    {ri.specialFeatures.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {ri.specialFeatures.map(f => (
                          <span key={f} className="badge badge-xs badge-outline">{f}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary bar */}
          <div className="bg-gray-100 rounded-xl p-4 mt-6 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm">
              <span className="font-semibold">{roomInteriors.length}</span> rooms &nbsp;•&nbsp;
              Total Estimated Furniture Cost: <span className="font-bold text-blue-600">{fmt(totalEstimatedCost)}</span>
            </div>
            <div className="flex gap-2">
              <button className="btn btn-ghost btn-sm" onClick={() => setSubStep('customize')}>
                ← Edit Rooms
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => onComplete(getFinalRooms())}
              >
                See drawings and cost
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
